/* 页间 0.2.51 · additive article JSON import; never restores or replaces the vault */
'use strict';
const YJArticleJSON=(()=>{
 const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 function parse(raw){let data;try{data=JSON.parse(String(raw).replace(/^\uFEFF/,''));}catch{throw Error('文章 JSON 不完整，请重新导出。');}if(!object(data)||data.format!=='yejian-articles'||data.version!==1||!Array.isArray(data.articles)||!data.articles.length||data.articles.length>2000)throw Error('请选择记忆拆信室导出的页间文章 JSON（每份 1–2000 篇）。');let total=0;return data.articles.map((a,i)=>{if(!object(a)||typeof a.title!=='string'||!a.title.trim()||a.title.length>500||typeof a.text!=='string'||a.text.length>8*1024*1024||a.author!=null&&typeof a.author!=='string'||a.tags!=null&&(!Array.isArray(a.tags)||a.tags.length>50||a.tags.some(t=>typeof t!=='string'||t.length>200)))throw Error('第 '+(i+1)+' 篇文章结构无效，尚未导入任何内容。');total+=a.text.length;if(total>25*1024*1024)throw Error('文章包正文过大，请在拆信室减少所选内容后重试。');const part=x=>typeof x==='string'?x.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,120):'';
 const category=part(a.category)||'未分类',world=part(a.world)||(typeof a.sourceKey==='string'&&a.sourceKey.startsWith('owlpost:')?part(a.tags?.[2]):'')||'外部文章';
 const characters=Array.isArray(a.characters)?a.characters.slice(0,200).map(part).filter(Boolean):[];
 const line=part(a.folderWorld)||world;
 const role=part(a.folderRole)||(['私聊','群聊','剧场'].includes(category)?part(a.title).split(' / ').at(-1):characters.sort((x,y)=>x.localeCompare(y,'zh-CN')).join('、').slice(0,120))||'综合';
 const tags=[...new Set([category,...characters,world,...(a.tags||[]).map(part)].filter(Boolean))];
 const authoredAt=YJCreationTime.parse(a.authoredAt??a.createdAt);
 const writingOrder=category==='写作'&&['character','time'].includes(a.writingOrder)?a.writingOrder:null;
 const month=part(a.writingMonth);
 const writingMonth=category==='写作'&&(/^[0-9]{4}-(?:0[1-9]|1[0-2])$/.test(month)||month==='时间未记录')?month:'';
 return{authoredAt,writingOrder,writingMonth,worldKey:part(a.worldId)||world,title:a.title.trim(),text:a.text,author:a.author||'',category,world,line,role,characters,tags,sourceKey:typeof a.sourceKey==='string'?a.sourceKey.slice(0,1000):''};});}
 async function digest(a){const b=new TextEncoder().encode(a.text);if(!globalThis.crypto?.subtle)return'';const hash=await crypto.subtle.digest('SHA-256',b);return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');}
 const isFile=name=>typeof name==='string'&&/\.json(?:\s*(?:\(\d+\)|（\d+）))?\s*$/i.test(name);
 return{parse,digest,isFile};
})();
async function importArticleJSON(preselected){
 if(!OPFeatures.enabled)return;
 flushEditor();await save();const session=db;
 const file=preselected||await rpc('pick',{mode:window.YJWeb?'articleJSON':'import'});
 if(db!==session)return;
 const articles=YJArticleJSON.parse(decodeText(bytesFrom64(file.base64),'auto'));
 const folderLabels=a=>{
  const path=a.writingOrder==='time'?['写作',a.line]:
   a.category==='写作'&&!a.writingOrder?[a.line,'写作']:[a.line,a.role,a.category];
  if(a.writingMonth)path.push(a.writingMonth);
  return path;
 };
 let parent=node(view.folder)?.smart?null:view.folder;
 const selected=new Set(articles.map((_,i)=>i));
 const p=showModal('导入文章 JSON',`<p>《${e(file.name)}》 · ${articles.length} 篇</p><details><summary>存入位置 · 点此选择上级目录</summary>${folderField(parent)}</details><details id="yDirectories" style="margin-top:8px"><summary>修改世界线与角色文件夹名称</summary><input class="input" id="yFolderSearch" style="width:100%;margin:8px 0" type="search" placeholder="查找世界线或角色"><div id="yFolderList" style="max-height:26vh;overflow:auto"></div></details><p class="muted">沿用导出文件的目录。相同正文跳过，正文变化保留新副本。</p><label style="display:flex;gap:6px"><input type="checkbox" id="regroup">将重复的旧文章也移至新目录</label><input class="input" id="ySearch" style="width:100%;margin-top:10px" type="search" placeholder="搜索角色、世界线、标题或类型"><p id="yCount" class="muted"></p><div style="display:flex;gap:12px;margin:8px 0"><button class="btn" type="button" id="jsonAll">选中匹配</button><button class="btn" type="button" id="jsonNone">排除匹配</button></div><div style="max-height:30vh;overflow:auto">${articles.map((a,i)=>`<label style="display:flex;align-items:flex-start;gap:8px;margin:8px 0"><input type="checkbox" data-json-index="${i}" checked><span style="overflow-wrap:anywhere">${e(a.title)}<small class="muted" style="display:block"><span data-path-preview>${e(folderLabels(a).join(" / "))}</span><br>${a.text.length.toLocaleString()} 字符 · ${e(a.tags.join('、'))}${a.authoredAt?' · 创作于 '+e(new Date(a.authoredAt).toLocaleString()):''}</small></span></label>`).join('')}</div>`,[['cancel','取消'],['ok','确认导入','primary']]);
 $('.modal').classList.add('tall');mountFolderField();const controls=[...document.querySelectorAll('[data-json-index]')];
 const folders=new Map(),paths=[...document.querySelectorAll('[data-path-preview]')];
 for(const [i,a] of articles.entries()){
  for(const field of a.category==='写作'&&a.writingOrder!=='character'?['line']:['line','role']){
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
    for(const i of ids){const a=articles[i];a[field]=input.value.trim()||initial;paths[i].textContent=folderLabels(a).join(' / ')}
    refresh();
   };row.append(input);dirList.append(row);
  }
 }
 $('#yDirectories').ontoggle=()=>{if($('#yDirectories')?.open)editFields()};
 dirSearch.oninput=()=>{editFields();const q=dirSearch.value.trim().toLowerCase();for(const row of dirList.children)row.style.display=(row.textContent+' '+row.firstElementChild.value).toLowerCase().includes(q)?'block':'none'};
 let regroup=false;$('#regroup').onchange=e=>regroup=e.target.checked;
 const query=$('#ySearch'),note=$('#yCount');
 function refresh(){
  const q=query.value.trim().toLowerCase();let count=0;
  controls.forEach((n,i)=>{const a=articles[i],show=[a.line,a.role,a.title,...a.tags].join(' ').toLowerCase().includes(q);n.parentElement.style.display=show?'flex':'none';if(show)count++;n.checked=selected.has(i)});
  note.textContent='匹配 '+count+' 篇 · 已选 '+selected.size+' / '+controls.length+' 篇';
 }
 for(const [i,input] of controls.entries())input.onchange=()=>{input.checked?selected.add(i):selected.delete(i);refresh()};
 query.oninput=refresh;
 for(const [id,on] of [['jsonAll',true],['jsonNone',false]])$('#'+id).onclick=()=>{controls.forEach((n,i)=>{if(n.parentElement.style.display!=='none')on?selected.add(i):selected.delete(i)});refresh()};
 refresh();
 const result=await p;if(result.key!=='ok'||db!==session)return;if(!selected.size){toast('没有勾选文章，未导入。');return;}
 parent=result.values.parent||null;
 const needed=Math.max(...[...selected].map(i=>folderLabels(articles[i]).length));
 if(C.folderDepth(live(),parent)+needed>C.MAX_FOLDER_DEPTH)throw Error('所选位置还需要 '+needed+' 层子目录，请改选上层文件夹。');
 const review={rows:[],folder:parent||null,total:selected.size,finished:false};importReview=review;view.page='imports';view.doc=null;view.query='';view.selected.clear();view.selecting=false;render();
 let order=0;for(const index of selected){if(db!==session||importReview!==review)return;const a=articles[index];let row={name:a.title,status:'failed',error:''};busy(true,'正在导入 '+(++order)+' / '+selected.size+'：'+a.title);
 const made=[];let moved=null,updatedTime=null;
 function folder(parent,title,emoji){
  let f=live().find(x=>x.kind==='folder'&&!x.smart&&(x.parent||null)===(parent||null)&&x.title===title);
  if(!f){f={id:uid(),kind:'folder',parent:parent||null,title,emoji,tags:[],created:Date.now(),pos:Date.now()};made.push(f.id);db.nodes.push(f)}
  return f.id;
 }
 const route=()=>folderLabels(a).reduce((where,label,index)=>folder(where,label,index===0?'📚':'📂'),parent);
 try{const digest=await YJArticleJSON.digest(a);if(db!==session)return;let duplicate=false;for(const prior of live().filter(n=>n.kind==='article'&&a.sourceKey&&n.importJSONSourceKey===a.sourceKey)){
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
  else{const where=route();const n={id:uid(),kind:'article',parent:where,title:a.title,author:a.author,html:plainHTML(a.text),tags:owlKeys(a.tags),authoredAt:a.authoredAt,created:Date.now(),pos:Date.now(),source:{mode:'imported',name:a.title+'.json',size:new TextEncoder().encode(a.text).length},importJSONSourceKey:a.sourceKey,importJSONDigest:digest,_lazy:false};recordTags(n.tags);articleMeta(n);prepareChapters(n);db.nodes.push(n);queueSave();await persistImportedDocument(n);if(db!==session)return;row={name:folderLabels(a).join(' / '),status:'ok',id:n.id};evictLoaded();}
 }catch(error){if(db!==session)return;if(moved){moved.prior.parent=moved.parent;queueSave()}if(updatedTime){delete updatedTime.authoredAt;queueSave()}if(made.length){db.nodes=db.nodes.filter(x=>!made.includes(x.id));queueSave()}row.error=error.message||'导入失败';}finally{busy(false);}review.rows.push(row);if(order%15===0||order===1){renderImportReview();await new Promise(r=>setTimeout(r,0));}}
 review.finished=true;renderImportReview();const success=review.rows.filter(r=>r.status==='ok').length,failed=review.rows.filter(r=>r.status==='failed').length;toast('写入或整理 '+success+' · 跳过 '+(order-success-failed)+' · 失败 '+failed);
}

async function importJSONSelection(files){
 if(!OPFeatures.enabled)return;
 const session=db;
 for(const f of files){
  if(!db||db!==session)return;
  const raw=await rpc('readFile',{uri:f.uri,name:f.name});if(db!==session)return;
  await importArticleJSON({...raw,name:f.name});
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
