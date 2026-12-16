/* 页间 0.2.51 · additive article JSON import; never restores or replaces the vault */
'use strict';
function installArticlePackage(parseTime,decode){
 const maxBytes=96*1024*1024;
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 function parse(raw){let data;try{data=JSON.parse(String(raw).replace(/^\uFEFF/,''));}catch{throw Error('文章 JSON 不完整，请重新导出。');}if(!object(data)||data.format!=='yejian-articles'||data.version!==1||!Array.isArray(data.articles)||!data.articles.length||data.articles.length>2000)throw Error('请选择拆信室导出的页间文章 JSON 或文章分包 ZIP（每份 JSON 最多 2000 篇）。');let total=0;return data.articles.map((a,i)=>{if(!object(a)||typeof a.title!=='string'||!a.title.trim()||a.title.length>500||typeof a.text!=='string'||a.text.length>8*1024*1024||a.author!=null&&typeof a.author!=='string'||a.tags!=null&&(!Array.isArray(a.tags)||a.tags.length>50||a.tags.some(t=>typeof t!=='string'||t.length>200)))throw Error('第 '+(i+1)+' 篇文章结构无效，尚未导入任何内容。');total+=a.text.length;if(total>maxBytes)throw Error('单份 JSON 的正文总量过大，请在拆信室分包导出后重试。');const part=x=>typeof x==='string'?x.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,120):'';
 const category=part(a.category)||'未分类',world=part(a.world)||(typeof a.sourceKey==='string'&&a.sourceKey.startsWith('owlpost:')?part(a.tags?.[2]):'')||'外部文章';
 const characters=Array.isArray(a.characters)?a.characters.slice(0,200).map(part).filter(Boolean):[];
 const line=part(a.folderWorld)||world;
 const role=part(a.folderRole)||(['私聊','群聊','剧场'].includes(category)?part(a.title).split(' / ').at(-1):characters.sort((x,y)=>x.localeCompare(y,'zh-CN')).join('、').slice(0,120))||'综合';
 const tags=[...new Set([category,...characters,world,...(a.tags||[]).map(part)].filter(Boolean))];
 const authoredAt=parseTime(a.authoredAt??a.createdAt);
 const writingOrder=category==='写作'&&['character','time'].includes(a.writingOrder)?a.writingOrder:null;
 const month=part(a.writingMonth);
 const path=Array.isArray(a.folderPath)&&a.folderPath.length<=6&&a.folderPath.every(x=>part(x)&&!/^\.+$/.test(part(x)))?a.folderPath.map(part):null;
 const legacy=writingOrder==='time'?['类型','世界','月份']:
  category==='写作'&&!writingOrder?['世界','类型','月份']:['世界','角色','类型','月份'];
 const folderKinds=path&&(Array.isArray(a.folderKinds)&&a.folderKinds.length===path.length?
  a.folderKinds.map(x=>['世界','角色','类型','月份'].includes(x)?x:''):
  path.map((name,i)=>(legacy[i]==='世界'&&name===line||legacy[i]==='角色'&&name===role)?legacy[i]:''));
 const writingMonth=category==='写作'&&(/^[0-9]{4}-(?:0[1-9]|1[0-2])$/.test(month)||month==='时间未记录')?month:'';
 return{authoredAt,writingOrder,writingMonth,path,folderKinds,worldKey:part(a.worldId)||world,title:a.title.trim(),text:a.text,author:a.author||'',category,world,line,role,characters,tags,sourceKey:typeof a.sourceKey==='string'?a.sourceKey.slice(0,1000):''};});}
 async function digest(a){const b=new TextEncoder().encode(a.text);if(!globalThis.crypto?.subtle)return'';const hash=await crypto.subtle.digest('SHA-256',b);return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');}
 const isFile=name=>typeof name==='string'&&/\.(?:json|zip)(?:\s*(?:\(\d+\)|（\d+）))?\s*$/i.test(name);
 async function read(bytes){
  if(bytes.length>maxBytes)throw Error('单个文章包最大 96 MiB，请拆分后导入。');
  if(bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4)return parse(decode(bytes,'auto'));
  const zip=await JSZip.loadAsync(bytes),entries=Object.values(zip.files).filter(x=>!x.dir);
  if(!entries.length||entries.some(x=>!isFile(x.name)||!/\.json$/i.test(x.name)))throw Error('请选择拆信室的页间文章分包 ZIP。');
  let total=0;const articles=[];
  for(const entry of entries.sort((a,b)=>a.name.localeCompare(b.name,'zh-CN',{numeric:true}))){
   const size=entry._data.uncompressedSize;
   if(!Number.isSafeInteger(size)||size>maxBytes||(total+=size)>128*1024*1024)
    throw Error('ZIP 解压后太大。可先解压，再分批导入其中的 JSON。');
   for(const article of parse(await entry.async('string')))articles.push(article);
  }
  return articles;
 }
 return{parse,digest,isFile,read,maxBytes};
}
const YJArticleJSON=installArticlePackage(value=>YJCreationTime.parse(value),decodeText);

async function parseArticleSource(bytes){
 const progress=$('#busy p');
 if(progress)progress.textContent='读取完成，正在解析文章目录……';
 const zipped=bytes[0]===80&&bytes[1]===75&&bytes[2]===3&&bytes[3]===4;
 if(!window.Worker){await auditDeferred();return YJArticleJSON.read(bytes);}
 let worker,url;
 try{
  const imports=zipped?'importScripts('+JSON.stringify(new URL('vendor/jszip.min.js',location.href).href)+');':'';
  const code=imports+'const parser=('+installArticlePackage.toString()+')('+YJCreationTime.parse.toString().replace(/^parse\(/,'function parse(')+','+decodeText.toString()+');'+
   'self.onmessage=async ({data})=>{try{postMessage({articles:await parser.read(new Uint8Array(data))});}catch(error){postMessage({error:error.message});}};postMessage({ready:true});';
  url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
  try{worker=new Worker(url);}catch{await auditDeferred();return YJArticleJSON.read(bytes);}
  const ready=await new Promise(resolve=>{
   const timer=setTimeout(()=>resolve(false),3500);
   worker.onmessage=event=>{clearTimeout(timer);resolve(event.data.ready===true);};
   worker.onerror=event=>{event.preventDefault();clearTimeout(timer);resolve(false);};
  });
  if(!ready){await auditDeferred();return YJArticleJSON.read(bytes);}
  return await new Promise((resolve,reject)=>{
   worker.onmessage=event=>event.data.error?reject(Error(event.data.error)):resolve(event.data.articles);
   worker.onerror=event=>{event.preventDefault();reject(Error('文章包解析中断，请重新选择文件。'));};
   worker.postMessage(bytes.buffer,[bytes.buffer]);
  });
 }finally{worker?.terminate();if(url)URL.revokeObjectURL(url);}
}
async function readArticleSource(file,session){
 const limit=YJArticleJSON.maxBytes;
 const length=Number(file.size)||0;
 if(length>limit)throw Error('单个文章包最大 96 MiB，请拆分后导入。');
 if(file.base64!=null)return bytesFrom64(file.base64);
 if(window.YJWeb){
  const chosen=await rpc('readArticleInput',{uri:file.uri});
  if(chosen.size>limit)throw Error('单个文章包最大 96 MiB，请拆分后导入。');
  return new Uint8Array(await chosen.arrayBuffer());
 }
 const bridge=window.ReleaseBox;
 if(!bridge?.openArticleRead){
  const item=await rpc('readFile',{uri:file.uri,name:file.name});return bytesFrom64(item.base64);
 }
 if(!bridge.openArticleRead(file.uri))throw Error('无法读取选中的文件，请从系统文件选择器重新打开。');
 const buffer=length>0?new Uint8Array(length):null;
 const chunks=[];
 let read=0;
 try{
  while(db===session){
   const data=bridge.readArticleChunk();
   if(data==null)throw Error('文件读取失败或超过 96 MiB。');
   if(data==='')break;
   const chunk=bytesFrom64(data);read+=chunk.length;
   if(read>limit||buffer&&read>buffer.length)throw Error('文件大小有变化，请重新选择。');
   if(buffer)buffer.set(chunk,read-chunk.length);else chunks.push(chunk);
   const label=$('#busy p');
   if(label)label.textContent='正在读取文章包 '+(read/1048576).toFixed(1)+' MiB'+(length?' / '+(length/1048576).toFixed(1)+' MiB':'');
   if(buffer&&read===length)break;
   await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(db!==session)throw Error('已取消');
  if(buffer){if(read!==length)throw Error('文件没有读完整，请重新选择。');return buffer;}
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
 }finally{bridge.closeArticleRead();}
}
async function importArticleJSON(preselected){
 if(!OPFeatures.enabled)return;
 flushEditor();await save();const session=db;
 if(!preselected){
  const picked=await rpc('pick',{mode:'importBatch'});
  if(db!==session)return;
  return importJSONSelection(picked?.files||[]);
 }
 const file=preselected;
 if(db!==session)return;
 if(!YJArticleJSON.isFile(file.name))throw Error('请选择拆信室的 .json 或文章分包 .zip。');
 let articles;
 busy(true,'正在读取文章包……');
 try{articles=await parseArticleSource(await readArticleSource(file,session));}
 finally{busy(false);}
 if(db!==session)return;
 const folderLabels=a=>{
  if(a.path)return a.path.map((label,i)=>{
   const kind=a.folderKinds?.[i];
   return kind==='世界'?a.line:kind==='角色'?a.role:label;
  });
  const path=a.writingOrder==='time'?['写作',a.line]:
   a.category==='写作'&&!a.writingOrder?[a.line,'写作']:[a.line,a.role,a.category];
  if(a.writingMonth)path.push(a.writingMonth);
  return path;
 };
 let parent=node(view.folder)?.smart?null:view.folder;
 const selected=new Set(articles.map((_,i)=>i));
 const p=showModal('导入文章 JSON',`<p>《${e(file.name)}》 · ${articles.length} 篇</p><details><summary>存入位置 · 点此选择上级目录</summary>${folderField(parent)}</details><details id="yDirectories" style="margin-top:8px"><summary>修改世界线与角色文件夹名称</summary><input class="input" id="yFolderSearch" style="width:100%;margin:8px 0" type="search" placeholder="查找世界线或角色"><div id="yFolderList" style="max-height:26vh;overflow:auto"></div></details><p class="muted">沿用导出文件的目录。相同正文跳过，正文变化保留新副本。</p><label style="display:flex;gap:6px"><input type="checkbox" id="regroup">将重复的旧文章也移至新目录</label><input class="input" id="ySearch" style="width:100%;margin-top:10px" type="search" placeholder="搜索角色、世界线、标题或类型"><p id="yCount" class="muted"></p><div style="display:flex;gap:12px;margin:8px 0"><button class="btn" type="button" id="jsonAll">选中匹配</button><button class="btn" type="button" id="jsonNone">排除匹配</button></div><div id="yRows" style="max-height:30vh;overflow:auto"></div><div class="flex" id="yPages"></div>`,[['cancel','取消'],['ok','确认导入','primary']]);
 $('.modal').classList.add('tall');mountFolderField();
 const folders=new Map();
 for(const [i,a] of articles.entries()){
  for(const field of a.path?(a.folderKinds||[]).flatMap(x=>x==='世界'?['line']:x==='角色'?['role']:[]):
   a.category==='写作'&&a.writingOrder!=='character'?['line']:['line','role']){
   const key=JSON.stringify([a.worldKey,a.line,field,field==='role'?a.role:'']);
   if(!folders.has(key))folders.set(key,{field,ids:[],initial:a[field],label:field==='role'?a.line+' / '+a.role:'世界线 / '+a.line});
   folders.get(key).ids.push(i);
  }
 }
 const dirList=$('#yFolderList'),dirSearch=$('#yFolderSearch');
 function editFields(){
  if(dirList.children.length)return;
  for(const {ids,field,initial,label} of [...folders.values()].sort((a,b)=>a.field.localeCompare(b.field))){
   const row=document.createElement('label'),input=document.createElement('input');
   row.style.cssText='display:block;overflow-wrap:anywhere;margin:5px 0;font-size:13px';
   row.textContent=label;input.maxLength=100;input.className='input';input.style.width='100%';input.value=initial;input.placeholder=initial;input.dataset.pathField=field;
   input.oninput=()=>{
    for(const i of ids){const a=articles[i];a[field]=input.value.trim()||initial}
    refresh();
   };row.append(input);dirList.append(row);
  }
 }
 $('#yDirectories').ontoggle=()=>{if($('#yDirectories')?.open)editFields()};
 dirSearch.oninput=()=>{editFields();const q=dirSearch.value.trim().toLowerCase();for(const row of dirList.children)row.style.display=(row.textContent+' '+row.firstElementChild.value).toLowerCase().includes(q)?'block':'none'};
 let regroup=false;$('#regroup').onchange=e=>regroup=e.target.checked;
 const query=$('#ySearch'),note=$('#yCount'),list=$('#yRows'),pages=$('#yPages');
 const perPage=45;let page=0,matches=[];
 function count(){note.textContent='匹配 '+matches.length+' 篇 · 已选 '+selected.size+' / '+articles.length+' 篇';}
 function refresh(reset=false){
  const q=query.value.trim().toLowerCase();
  matches=articles.flatMap((a,i)=>[a.line,a.role,a.title,...a.tags].join(' ').toLowerCase().includes(q)?[i]:[]);
  if(reset)page=0;
  const max=Math.max(1,Math.ceil(matches.length/perPage));
  page=Math.min(page,max-1);
  list.innerHTML=matches.slice(page*perPage,(page+1)*perPage).map(i=>{
   const a=articles[i];
   return `<label style="display:flex;align-items:flex-start;gap:8px;margin:8px 0">
    <input type="checkbox" data-json-index="${i}" ${selected.has(i)?'checked':''}>
    <span style="overflow-wrap:anywhere">${e(a.title)}
    <small class="muted" style="display:block"><span data-path-preview>${e(folderLabels(a).join(' / '))}</span><br>
    ${a.text.length.toLocaleString()} 字符 · ${e(a.tags.join('、'))}${a.authoredAt?' · 创作于 '+e(new Date(a.authoredAt).toLocaleString()):''}</small>
    </span></label>`;
  }).join('');
  pages.innerHTML=max>1?`<button type="button" class="btn" data-y-page="-1" ${page===0?'disabled':''}>上一页</button>
   <small>${page+1} / ${max}</small><button type="button" class="btn" data-y-page="1" ${page+1===max?'disabled':''}>下一页</button>`:'';
  count();
 }
 pages.onclick=event=>{
  const button=event.target.closest('[data-y-page]');if(!button)return;
  page+=Number(button.dataset.yPage);list.scrollTop=0;refresh();
 };
 list.onchange=event=>{
  const input=event.target.closest('[data-json-index]');if(!input)return;
  input.checked?selected.add(+input.dataset.jsonIndex):selected.delete(+input.dataset.jsonIndex);count();
 };
 query.oninput=()=>{list.scrollTop=0;refresh(true);};
 for(const [id,on] of [['jsonAll',true],['jsonNone',false]])$('#'+id).onclick=()=>{matches.forEach(i=>on?selected.add(i):selected.delete(i));refresh();};
 refresh();
 const result=await p;if(result.key!=='ok'||db!==session)return;if(!selected.size){toast('没有勾选文章，未导入。');return;}
 parent=result.values.parent||null;
 const needed=[...selected].reduce((depth,i)=>Math.max(depth,folderLabels(articles[i]).length),0);
 if(C.folderDepth(live(),parent)+needed>C.MAX_FOLDER_DEPTH)throw Error('所选位置还需要 '+needed+' 层子目录，请改选上层文件夹。');
 const review={rows:[],folder:parent||null,total:selected.size,finished:false,articlePack:true};importReview=review;view.page='imports';view.doc=null;view.query='';view.selected.clear();view.selecting=false;render();
 const savedFolders=new Map(live().filter(n=>n.kind==='folder'&&!n.smart).map(n=>[JSON.stringify([n.parent||null,n.title]),n.id]));
 const sourceIndex=new Map();
 for(const n of live())if(n.kind==='article'&&n.importJSONSourceKey){
  if(!sourceIndex.has(n.importJSONSourceKey))sourceIndex.set(n.importJSONSourceKey,[]);
  sourceIndex.get(n.importJSONSourceKey).push(n);
 }
 let order=0;for(const index of selected){if(db!==session||importReview!==review)return;if(review.stopping)break;const a=articles[index];let row={name:a.title,status:'failed',error:''};order++;
 const made=[];let moved=null,updatedTime=null;
 function folder(parent,title,emoji){
  const key=JSON.stringify([parent||null,title]);
  if(savedFolders.has(key))return savedFolders.get(key);
  const f={id:uid(),kind:'folder',parent:parent||null,title,emoji,tags:[],created:Date.now(),pos:Date.now()};
  made.push({id:f.id,key});db.nodes.push(f);savedFolders.set(key,f.id);return f.id;
 }
 const route=()=>folderLabels(a).reduce((where,label,index)=>folder(where,label,index===0?'📚':'📂'),parent);
 try{const digest=await YJArticleJSON.digest(a);if(db!==session)return;
 const key=a.sourceKey||(digest?'article-package:'+JSON.stringify([a.worldKey,a.category,a.title,digest]):'');
 let duplicate=false;for(const prior of sourceIndex.get(key)||[]){
   {await hydrate(prior);if(db!==session)return;duplicate=(prior.text??textOf(prior.html))===textOf(plainHTML(a.text));evictLoaded();if(duplicate){
    if(regroup){const where=route();
      if(prior.parent!==where){moved={prior,parent:prior.parent};prior.parent=where;}
    }
    if(a.authoredAt&&!prior.authoredAt&&!prior.authoredAtEdited){updatedTime=prior;prior.authoredAt=a.authoredAt;}
    if(moved||updatedTime){queueSave();await save();if(db!==session)return;}
    break;
   }}
  }
  if(duplicate){if(moved||updatedTime)row={status:'ok',name:'已整理 · '+a.title,id:(moved?.prior||updatedTime).id};else row.status='skipped';}
  else{const where=route();const n={id:uid(),kind:'article',parent:where,title:a.title,author:a.author,html:plainHTML(a.text),tags:owlKeys(a.tags),authoredAt:a.authoredAt,created:Date.now(),pos:Date.now(),source:{mode:'imported',name:a.title+'.json',size:new TextEncoder().encode(a.text).length},importJSONSourceKey:key,importJSONDigest:digest,_lazy:false};recordTags(n.tags);articleMeta(n);prepareChapters(n);db.nodes.push(n);queueSave();await persistImportedDocument(n);if(db!==session)return;
    if(key){if(!sourceIndex.has(key))sourceIndex.set(key,[]);sourceIndex.get(key).push(n);}
    row={name:a.title,status:'ok',id:n.id};evictLoaded();}
 }catch(error){if(db!==session)return;if(moved){moved.prior.parent=moved.parent;queueSave()}if(updatedTime){delete updatedTime.authoredAt;queueSave()}if(made.length){const ids=new Set(made.map(x=>x.id));db.nodes=db.nodes.filter(x=>!ids.has(x.id));made.forEach(x=>savedFolders.delete(x.key));queueSave()}row.error=error.message||'导入失败';}review.rows.push(row);if(order%15===0||order===1){renderImportReview();await new Promise(r=>setTimeout(r,0));}}
 review.finished=true;review.paused=!!review.stopping&&order<selected.size;renderImportReview();const success=review.rows.filter(r=>r.status==='ok').length,failed=review.rows.filter(r=>r.status==='failed').length;toast('写入或整理 '+success+' · 跳过 '+(order-success-failed)+' · 失败 '+failed);
}

async function importJSONSelection(files){
 if(!OPFeatures.enabled)return;
 const session=db;
 for(const f of files){
  if(!db||db!==session)return;
  if(!YJArticleJSON.isFile(f.name))throw Error('请选择拆信室的 .json 或文章分包 .zip。');
  await importArticleJSON(f);
  if(importReview?.paused)return;
 }
}

let owlTagsFixed=false;
function owlKeys(tags){return [...new Set(tags.map(t=>typeof t==='string'&&t&&!t.includes(':')?'标签:'+t:t))]}
function repairOwlTags(){
 owlTagsFixed=false;
 for(const n of db.nodes){
  if(n.kind!=='article'||!Array.isArray(n.tags)||!('importJSONSourceKey' in n||n.importJSONDigest))continue;
  const keys=owlKeys(n.tags);
  if(keys.length!==n.tags.length||keys.some((v,i)=>v!==n.tags[i])){n.tags=keys;owlTagsFixed=true}
 }
}
