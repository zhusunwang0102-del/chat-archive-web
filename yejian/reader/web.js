'use strict';
window.YJWeb=(()=>{
const enc=new TextEncoder(), dec=new TextDecoder(), subtle=crypto.subtle, rand=n=>crypto.getRandomValues(new Uint8Array(n));
const b64=data=>{let a=new Uint8Array(data),s='';for(let i=0;i<a.length;i+=24576)s+=String.fromCharCode(...a.subarray(i,i+24576));return btoa(s)};
const un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
let key,salt,revision,conn,hiddenAt,screenLock,files=new Map(),pdf,parts=[],prefs={theme:'sage',timeout:300000,lockOnScreen:false};
const state=()=>({...prefs,exists:!!revision,version:'网页版 0.2.65'});
function connect() {
 if (conn) return conn;
 const pending = new Promise((resolve, reject) => {
  let settled = false;
  const timer = setTimeout(() => fail('读取本机文库超时，请关闭其他页间标签后重试。'), 8500);
  function fail(message) {
   if (settled) return;
   settled = true;
   clearTimeout(timer);
   reject(Error(message));
  }
  let request;
  try {
   request = indexedDB.open('yejian-web-v1', 1);
  } catch {
   fail('浏览器无法使用本机存储，请检查网站的存储权限。');
   return;
  }
  request.onupgradeneeded = () => {
   if (settled) request.transaction.abort();
   else request.result.createObjectStore('vault');
  };
  request.onblocked = () => fail('另一个页间标签页正在使用文库。关闭它后请重试。');
  request.onerror = () => fail('无法打开本机文库，请检查网站的存储权限。');
  request.onsuccess = () => {
   const database = request.result;
   if (settled) { database.close(); return; }
   settled = true;
   clearTimeout(timer);
   const forget = () => { if (conn === pending) conn = undefined; };
   database.onversionchange = () => { database.close(); forget(); };
   database.onclose = forget;
   resolve(database);
  };
 });
 conn = pending;
 pending.catch(() => { if (conn === pending) conn = undefined; });
 return pending;
}
async function access(value, expected, startupRead = false) {
 const database = await connect();
 return new Promise((resolve, reject) => {
  let problem, record;
  const transaction = database.transaction('vault', value ? 'readwrite' : 'readonly');
  const store = transaction.objectStore('vault');
  const query = store.get('current');
  const timer = startupRead ? setTimeout(() => {
   problem = '读取本机文库超时，请重新加载。';
   try { transaction.abort(); } catch {}
   reject(Error(problem));
  }, 6500) : undefined;
  query.onsuccess = () => {
   record = query.result;
   if (!value) return;
   if ((record?.revision || null) !== expected) {
    problem = '文库已在另一窗口更改。请先导出当前备份，再重新打开。';
    transaction.abort();
    return;
   }
   store.put(value, 'current');
  };
  transaction.oncomplete = () => { clearTimeout(timer); resolve(value || record); };
  transaction.onabort = () => {
   clearTimeout(timer);
   reject(Error(problem || (value ? '未能保存，请检查可用空间并导出备份。' : '未能读取本机文库，请重新加载。')));
  };
 });
}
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
 input.accept=mode==='articleJSON'?'':({image:'image/*',sticker:'image/*',bodyImage:'image/*',font:'.ttf,.otf',pdf:'.pdf,application/pdf',articleJSON:'',backup:'.yjweb,application/octet-stream'})[mode]||'.txt,.md,.markdown,.html,.htm,.epub,.docx,.pdf'+(window.OPFeatures?.enabled?',.json,.zip':'');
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
 case 'status':{if(!subtle||!window.indexedDB)throw Error('请在支持本机存储的浏览器中通过 HTTPS 打开。');const rec=await access(undefined, undefined, true);revision=rec?.revision||null;Object.assign(prefs,rec?.prefs);return state()}
 case 'create':return serial(async()=>{if(revision)throw Error('已有文库，请刷新页面');let s=rand(16);await persist(a.data,await derive(a.password,s),s);navigator.storage?.persist?.().catch(()=>{});return {...state(),data:a.data}});
 case 'unlock':return serial(async()=>{const rec=await access();if(!rec)throw Error('文库不存在，请刷新页面');let k=await derive(a.password,rec.salt);const data=await open(rec,k,'yj-web-v1');revision=rec.revision;salt=rec.salt;key=k;Object.assign(prefs,rec.prefs);return {...state(),data}});
 case 'save':return serial(()=>persist(a.data));
 case 'changePassword':await save();return serial(async()=>{let rec=await access(),data=await open(rec,await derive(a.old,rec.salt),'yj-web-v1');let s=rand(16);await persist(data,await derive(a.password,s),s);return true});
 case 'uiTheme':prefs.theme=a.theme;return;
 case 'config':Object.assign(prefs,a);queueSave();await save();return state();
 case 'lock':if(!key)return;await save();return serial(async()=>{key=salt=null;files.clear();parts=[];screenLock?.release();window.nativeEvent('locked',state())});
 case 'pick':return choose(a.mode);
 case 'readArticleInput':{const file=files.get(a.uri);files.delete(a.uri);if(!file)throw Error('请重新选择文件。');return file}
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
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>{});
return call
})();

;(()=>{
 const local={
  "app": "yejian-web",
  "version": "0.2.65",
  "code": 65,
  "announcements": [
    {
      "version": "0.2.65",
      "date": "2026-12-17",
      "title": "重复段落可以放在一起看了",
      "body": "查重的时候，一眼就能看出重复在哪儿。 同一篇里一模一样的段落会放在一组。展开就能看见原段和每处重复的段落编号。可以勾选要删掉或替换的位置，也可以把一处或整组标为正常。下次检查会记住，想重新核对时，可以在「已确认正常」里撤销。\n\n篇内、篇间，可以各查各的。 从「检索重复内容」进去，文章之间查重和文章内查重各有自己的范围，能查全库，也能挑文件夹，子文件夹会一起检查。篇内查重默认从 32 字起，字数可以自己调。字数设得越短，结果可能越多。\n\n想一起整理，就用文库自检。 到「个人 → 系统设置 → 文库自检」，可以勾选文章之间的重复正文、文章内重复段落、异常分隔符和疑似重复标签。结果按项目折叠，想看哪一类就展开哪一类。篇内字数设置收在「单篇文章内重复段落」下。\n\n一串符号和写法不同的标签，都能单独整理。 例如多出来的一长串井号，可以核对后删除或换成喜欢的分隔符。像「德拉科」和「德拉科·马尔福」这样的标签，可以从标签库直接查重，也可以手动选中合并。\n\n安卓版点「下载新版」会打开浏览器下载。\n\n请给竹笋和反馈的阿玛拉、饼、花猫、罐、夏至点赞！\n制作 · Mr.Q"
    },
    {
      "version": "0.2.61",
      "date": "2026-12-16",
      "title": "大文库查重复，能查得更多了",
      "body": "检索重复内容时，取消了累计 600 万有效字符的上限，也优化了长列表和文件夹统计。\n\n有创作时间的文章会在字数旁显示时间。删除后的撤回记录，重新打开应用也能找到。\n\n喜欢这次更新，请给竹笋点个赞！\n制作 · Mr.Q"
    },
    {
      "version": "0.2.60",
      "date": "2026-12-16",
      "title": "大文库排重与列表优化",
      "body": "排重分块比较，移除累计 600 万有效字符限制。优化长列表和目录统计，兼容拆信室的月份目录。"
    },
    {
      "version": "0.2.59",
      "date": "2026-12-16",
      "title": "文章旁边能看见创作时间了",
      "body": "文章字数旁显示创作时间，兼容系统重命名的文章 JSON。"
    },
    {
      "version": "0.2.58",
      "date": "2026-12-16",
      "title": "修复文库撤回记录保存",
      "body": "删除或恢复内容时同步保存撤回记录。写作导入沿用拆信室选择的目录。"
    },
    {
      "version": "0.2.57",
      "date": "2026-12-16",
      "title": "写作专包与文库撤回",
      "body": "导入拆信室的写作专包后，可以按创作时间排序。文库新增撤回记录，并能修复旧存档里的循环目录。更新公告移至设置的帮助区，安卓安装包可以直接下载。"
    },
    {
      "version": "0.2.56",
      "date": "2026-12-15",
      "title": "打开页间时，可以看见进度了",
      "body": "加载网页和读取本机文库时会分别提示。网络请求或本机存储卡住时，可以直接重新加载。已有文库和备份仍可使用。"
    },
    {
      "version": "0.2.55",
      "date": "2026-12-15",
      "title": "网页也能查看更新公告了",
      "body": "在「个人」右上角打开更新公告，点「检查更新」即可查看网页版新版本。离线时，仍然能翻看已保存的公告。\n\n在 iPhone 上用 Safari 打开页间，可以从分享菜单添加到主屏幕。文库保存在本机，请定期导出加密备份。\n\n喜欢这次更新，请给竹笋点个赞！\n制作 · Mr.Q"
    },
    {
      "version": "0.2.54",
      "date": "2026-12-15",
      "title": "回到刚才读到的地方",
      "body": "从文章返回文库时，保留阅读前的列表位置、筛选和排序。「＋」移到底栏中间，最后一篇的菜单也能点到了。\n给发现这两个问题的阿玛拉点个赞！"
    }
  ]
},version=local.version;
 let dialog;
 function dot(){
  try{document.documentElement.classList.toggle('yj-new',localStorage.getItem('yj.seenWeb')!==version)}catch{}
 }
 dot();
 document.addEventListener('click',ev=>{
  const btn=ev.target.closest('[data-web-announcements]');if(!btn)return;
  ev.preventDefault();ev.stopImmediatePropagation();if(dialog?.open)return;
  const panel=YJReleaseView.open(btn,'页间网页版',version),note=panel.status;
  dialog=panel.dialog;
  const check=panel.action('检查更新'),refresh=panel.action('保存并刷新',true);
  refresh.hidden=true;
  const draw=data=>panel.draw(data.announcements);
  draw(local);
  try{localStorage.setItem('yj.seenWeb',version);dot()}catch{}
  check.onclick=async()=>{
   if(check.disabled)return;check.disabled=true;note.textContent='正在检查网页版…';
   const control=new AbortController(),timeout=setTimeout(()=>control.abort(),12000);
   try{
    const res=await fetch('./web-updates.json',{cache:'no-store',signal:control.signal});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(data.app!=='yejian-web'||!Number.isSafeInteger(data.code)||!/^\d+\.\d+\.\d+$/.test(data.version)||!Array.isArray(data.announcements)||!data.announcements.length)throw Error();
    if(data.code>=local.code)draw(data);
    if(data.code<=local.code){note.textContent='当前已是最新网页版。';return}
    const reg=await navigator.serviceWorker?.getRegistration('./');
    if(reg?.scope===new URL('./',location.href).href){
     await reg.update();
     if(reg.installing)await new Promise((ok,no)=>{
       const worker=reg.installing;const handle=()=>{if(['activated','redundant'].includes(worker.state)){clearTimeout(t);worker.state==='activated'?ok():no()}};
       const t=setTimeout(no,90000);worker.addEventListener('statechange',handle);handle()
     });
    }
    note.textContent='网页版 '+data.version+' 已发布。保存后刷新即可使用，可能需要重新解锁。';
    refresh.hidden=false
   }catch{note.textContent='暂时无法检查更新，仍可阅读本机公告。'}finally{clearTimeout(timeout);check.disabled=false}
  };
  refresh.onclick=async()=>{
   refresh.disabled=true;try{flushEditor();await save();location.reload()}catch{note.textContent='未能保存，已取消刷新。请先备份文库。';refresh.disabled=false}
  }
 },true)
})();
