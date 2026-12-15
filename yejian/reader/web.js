'use strict';
window.YJWeb=(()=>{
const enc=new TextEncoder(), dec=new TextDecoder(), subtle=crypto.subtle, rand=n=>crypto.getRandomValues(new Uint8Array(n));
const b64=data=>{let a=new Uint8Array(data),s='';for(let i=0;i<a.length;i+=24576)s+=String.fromCharCode(...a.subarray(i,i+24576));return btoa(s)};
const un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
let key,salt,revision,conn,hiddenAt,screenLock,files=new Map(),pdf,parts=[],prefs={theme:'sage',timeout:300000,lockOnScreen:false};
const state=()=>({...prefs,exists:!!revision,version:'网页版 0.2.54'});
function connect(){return conn??=new Promise((resolve,reject)=>{
 const req=indexedDB.open('yejian-web-v1',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('vault');
 req.onerror=()=>reject(Error('无法打开本机文库，请使用普通浏览窗口并允许网站存储。'));
 req.onsuccess=()=>{const c=req.result;c.onversionchange=()=>c.close();resolve(c)}
})}
async function access(value,expected){
 const c=await connect();return new Promise((resolve,reject)=>{
 let problem,record;const tx=c.transaction('vault',value?'readwrite':'readonly'),store=tx.objectStore('vault'),q=store.get('current');
 q.onsuccess=()=>{record=q.result;if(!value)return;
 if((record?.revision||null)!==expected){problem='文库已在另一窗口更改。请先导出当前备份，再重新打开。';tx.abort();return}
 store.put(value,'current')};
 tx.oncomplete=()=>resolve(value||record);
 tx.onabort=()=>reject(Error(problem||'未能保存，请检查可用空间并导出备份。'))
 })}
async function derive(password,s){
 if(!password||password.length<8)throw Error('密码至少需要 8 个字符');
 let raw=await subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
 return subtle.deriveKey({name:'PBKDF2',salt:s,iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
async function seal(data,k,s,kind){
 const iv=rand(12),body=await subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(kind)},k,enc.encode(data));
 return {iv,salt:s,body,revision:b64(rand(16))}
}
async function open(v,k,kind){
 try{return dec.decode(await subtle.decrypt({name:'AES-GCM',iv:v.iv,additionalData:enc.encode(kind)},k,v.body))}
 catch{throw Error('密码不正确或数据已损坏。')}
}
async function persist(data,k=key,s=salt){
 if(!k)throw Error('请先解锁文库');
 let rec=await seal(data,k,s,'yj-web-v1');rec.prefs={...prefs};
 await access(rec,revision);revision=rec.revision;key=k;salt=s
}
function download(blob,name){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name.replace(/[\\/:*?"<>|]/g,'_');document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),120000)
}
function choose(mode){
 const input=document.createElement('input');input.type='file';input.multiple=mode==='importBatch';
 input.accept=({image:'image/*',sticker:'image/*',bodyImage:'image/*',font:'.ttf,.otf',pdf:'.pdf,application/pdf',backup:'.yjweb,application/octet-stream'})[mode]||'.txt,.md,.markdown,.html,.htm,.epub,.docx,.pdf'+(window.OPFeatures?.enabled?',.json':'');
 if(/iPhone|iPad|iPod/.test(navigator.userAgent)&&!['image','bodyImage','sticker'].includes(mode))input.removeAttribute('accept');
 return new Promise((resolve,reject)=>{
 input.oncancel=()=>reject(Error('已取消选择'));
 input.onchange=()=>{if(!input.files.length)return reject(Error('已取消选择'));if(input.files.length>200)return reject(Error('每批最多 200 个文件'));
 if(input.multiple){files.clear();resolve({files:Array.from(input.files,f=>{const uri=b64(rand(12));files.set(uri,f);return {name:f.name,size:f.size,uri}})})}
 else resolve(read(input.files[0],mode))};
 input.click()
 })
}
async function read(f,mode){
 if(!f)throw Error('请重新选择文件');
 if(mode==='backup')return {name:f.name,uri:f};
 if(f.size>32*1024*1024)throw Error('网页版单份文件上限为 32 MB，请拆分后再试。');
 const result={name:f.name,size:f.size,mime:f.type};
 if(['image','sticker'].includes(mode)){
 const image=new Image();image.src=URL.createObjectURL(f);
 try{await image.decode();let scale=Math.min(1,1280/Math.max(image.width,image.height));let canvas=document.createElement('canvas');result.width=canvas.width=Math.max(1,Math.round(image.width*scale));result.height=canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);result.base64=canvas.toDataURL(mode==='image'?'image/jpeg':'image/png',.9).split(',')[1];return result}finally{URL.revokeObjectURL(image.src)}
 }
 const data=await f.arrayBuffer();result.base64=b64(data);result.hash=Array.from(new Uint8Array(await subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');
 if(/\.pdf$/i.test(f.name)){
 if(!new TextDecoder().decode(data.slice(0,1024)).includes('%PDF-'))throw Error('无法识别此 PDF 文件');result.pdfPages=1;result.pdfTicket='web'
 }
 return result
}
let chain=Promise.resolve();
function serial(fn){let x=chain.then(fn);chain=x.catch(()=>{});return x}
async function call(action,a={}){
 switch(action){
 case 'status':{if(!subtle||!window.indexedDB)throw Error('请在支持本机存储的浏览器中通过 HTTPS 打开。');const rec=await access();revision=rec?.revision||null;Object.assign(prefs,rec?.prefs);return state()}
 case 'create':return serial(async()=>{if(revision)throw Error('已有文库，请刷新页面');let s=rand(16);await persist(a.data,await derive(a.password,s),s);navigator.storage?.persist?.().catch(()=>{});return {...state(),data:a.data}});
 case 'unlock':return serial(async()=>{const rec=await access();if(!rec)throw Error('文库不存在，请刷新页面');let k=await derive(a.password,rec.salt);const data=await open(rec,k,'yj-web-v1');revision=rec.revision;salt=rec.salt;key=k;Object.assign(prefs,rec.prefs);return {...state(),data}});
 case 'save':return serial(()=>persist(a.data));
 case 'changePassword':await save();return serial(async()=>{let rec=await access(),data=await open(rec,await derive(a.old,rec.salt),'yj-web-v1');let s=rand(16);await persist(data,await derive(a.password,s),s);return true});
 case 'uiTheme':prefs.theme=a.theme;return;
 case 'config':Object.assign(prefs,a);queueSave();await save();return state();
 case 'lock':if(!key)return;await save();return serial(async()=>{key=salt=null;files.clear();parts=[];screenLock?.release();window.nativeEvent('locked',state())});
 case 'pick':return choose(a.mode);
 case 'readFile':{let f=files.get(a.uri);files.delete(a.uri);return read(f)}
 case 'exportText':download(new Blob([a.text],{type:'text/plain;charset=utf-8'}),a.name+'.'+a.ext);return;
 case 'copy':return navigator.clipboard.writeText(a.text);
 case 'backup':{let s=rand(16);const v=await seal(a.data,await derive(a.password,s),s,'yj-backup-v1');download(new Blob(['YJWEB001',s,v.iv,v.body],{type:'application/octet-stream'}),'页间-'+new Date().toISOString().slice(0,10)+'.yjweb');return}
 case 'decryptBackup':{const buf=await a.uri.arrayBuffer();if(dec.decode(buf.slice(0,8))!=='YJWEB001')throw Error('请选择网页版导出的 .yjweb 完整备份。');let data=await open({iv:buf.slice(24,36),body:buf.slice(36)},await derive(a.password,buf.slice(8,24)),'yj-backup-v1');const parsed=JSON.parse(data);if(!Array.isArray(parsed.nodes)||parsed.storage===2)throw Error('不支持此存档');return {scope:'all',data}}
 
 case 'pdfClose':return;
 case 'studyAssetChunk':{const name=a.name.split('/').pop();if(!/^[\w-]+\.png$/.test(name))throw Error('素材名有误');const r=await fetch('study-2d/assets/'+name);if(!r.ok)throw Error('请联网加载书房素材');return {base64:b64(await r.arrayBuffer()),more:false}}
 case 'studyImageChunk':if(!a.offset)parts=[];parts.push(un(a.base64));if(a.offset+parts.at(-1).length===a.total){download(new Blob(parts,{type:'image/png'}),'我的书房.png');parts=[]}return;
 case 'studyImageAbort':parts=[];return;
 case 'quickNotes':return [];
 case 'positions':return {};
 case 'keepScreen':try{if(a.value&&!screenLock)screenLock=await navigator.wakeLock?.request('screen');else if(!a.value){await screenLock?.release();screenLock=null}}catch{}return;
 case 'openManual':window.open('./guide.html','_blank','noopener');return;
 case 'search':return live().filter(n=>n.text?.includes(a.query)).map(n=>({id:n.id,snippet:n.text.slice(Math.max(0,n.text.indexOf(a.query)-14),n.text.indexOf(a.query)+54)}));
 case 'previewImages':case 'exportImages':return window.webPoster(action,a,download);
 case 'storageStats':return {bytes:(await access())?.body.byteLength||0};
 case 'shared':case 'pdfDiscard':case 'floatingState':case 'brightness':return null;
 default:throw Error('此功能仅在安卓版提供。')
 }}
function hide(){
 if(!key||!db)return;hiddenAt=Date.now();document.documentElement.classList.add('covered');
 App.prepareLock();safe(save);if(prefs.lockOnScreen||prefs.timeout===0)safe(()=>call('lock'))
}
async function show(){
 if(hiddenAt&&key&&Date.now()-hiddenAt>=prefs.timeout)await safe(()=>call('lock'));
 hiddenAt=0;document.documentElement.classList.remove('covered')
}
document.addEventListener('visibilitychange',()=>document.hidden?hide():show());
window.addEventListener('pageshow',show);
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{});
return call
})();
