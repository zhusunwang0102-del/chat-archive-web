"use strict";function duplicateCandidates(run){const all=C.uniqueArticles(live()).filter(n=>!n.pdfPages);if(run.embedded){const ids=new Set(run.embedded.ids);return all.filter(n=>ids.has(n.id));}if(run.scope.all)return all;const folders=new Set([...run.scope.folders].filter(id=>availableLibraryFolder(id)));return all.filter(n=>C.ancestors(live(),n.id).slice(0,-1).some(p=>folders.has(p.id)))}function duplicateScopeLabel(run){return run.scope.all?"全库未回收文章":[...run.scope.folders].map(id=>{var _a;return((_a=node(id))==null?void 0:_a.title)||"已失效目录"}).join("、")}function duplicateScopeBar(run){if(run.embedded)return '<p class="muted">范围 · '+e(run.embedded.label)+'</p>';return`<div class="duplicate-scope-bar"><span>范围：${e(duplicateScopeLabel(run))}</span><button class="btn" id="duplicateScopeChange">调整范围</button></div>`}function bindDuplicateScopeBar(run){const b=run.host.querySelector("#duplicateScopeChange");b&&(b.onclick=()=>{run.scanToken=(run.scanToken||0)+1,duplicateStop(run),run.running=!1,paintDuplicateScope(run)})}function duplicateFolderRows(){
 const items=live(),byId=new Map(items.map(node=>[node.id,node]));
 return items.filter(node=>node.kind==='folder'&&!node.smart).map(node=>{
  const path=[],seen=new Set();for(let at=node;at&&!seen.has(at.id);at=byId.get(at.parent)){seen.add(at.id);path.unshift(at.title);}
  return {id:node.id,path:path.join(' › ')};
 });
}
function mountDuplicateScope(host,scope,rows,prefix,onChange){
 const search=host.querySelector('[data-duplicate-search]');
 const list=host.querySelector('[data-duplicate-folders]');
 const pane=host.querySelector('[data-duplicate-picker]');
 const choices=host.querySelectorAll('[name='+prefix+']');
 function paint(){
  const query=search.value.trim().toLocaleLowerCase();
  list.innerHTML=rows.filter(row=>!query||row.path.toLocaleLowerCase().includes(query)).map(row=>
   `<label class="duplicate-folder-choice"><input type="checkbox" data-scope-folder="${e(row.id)}" ${scope.folders.has(row.id)?'checked':''}><span>${e(row.path)}</span></label>`
  ).join('')||'<p class="muted">没有匹配的普通文件夹。</p>';
 }
 list.onchange=event=>{
  const item=event.target.closest('[data-scope-folder]');if(!item)return;
  if(item.checked)scope.folders.add(item.dataset.scopeFolder);else scope.folders.delete(item.dataset.scopeFolder);
  onChange();
 };
 search.oninput=paint;
 for(const radio of choices)radio.onchange=()=>{scope.all=radio.value==='all';pane.hidden=scope.all;onChange();};
 paint();onChange();
}
function duplicateScopeFields(scope,name){
 return `<div class="duplicate-scope-options">
  <label><input type="radio" name="${name}" value="all" ${scope.all?'checked':''}>全库文章</label>
  <label><input type="radio" name="${name}" value="folders" ${scope.all?'':'checked'}>选择文件夹</label></div>
  <div data-duplicate-picker ${scope.all?'hidden':''}><input data-duplicate-search type="search" aria-label="搜索查重文件夹" placeholder="搜索文件夹或完整路径"><div class="duplicate-folder-list" data-duplicate-folders></div></div>`;
}
function paintDuplicateScope(run,message=''){
 if(!duplicateAlive(run))return;
 run.result=null;run.preview=null;run.edit=null;
 run.host.closest('.modal').classList.remove('duplicate-editing');
 const paragraph=run.paragraph;
 run.host.innerHTML=`
  <section class="duplicate-scope-section" data-cross-scope>
   <h3>文章之间查重</h3>
   <p class="duplicate-help">比较选定范围内的文章正文，选择文件夹时包含子目录。</p>
   ${duplicateScopeFields(run.scope,'duplicateScope')}
   <p id="duplicateScopeCount" role="status"></p>
   <p class="muted" id="duplicateScopeMessage">${e(message)}</p>
   <button class="btn primary" id="duplicateStart">开始检索</button>
  </section>
  <section class="duplicate-scope-section" data-paragraph-scope>
   <h3>文章内查重</h3>
   ${duplicateScopeFields(paragraph,'paragraphScope')}
   <div class="audit-option-body">
    <label class="audit-min-control">${auditMinimumField(paragraph.minimum)}</label>
    <p class="muted audit-short-note">${auditWarning}</p>
   </div>
   <button class="btn primary" id="paragraphStart">开始检查</button>
  </section>`;
 const folders=duplicateFolderRows(), cross=run.host.querySelector('[data-cross-scope]'), local=run.host.querySelector('[data-paragraph-scope]');
 mountDuplicateScope(cross,run.scope,folders,'duplicateScope',()=>{
  cross.querySelector('#duplicateScopeCount').textContent='本次范围 '+duplicateCandidates(run).length+' 篇文章';
  cross.querySelector('#duplicateStart').disabled=!run.scope.all&&!run.scope.folders.size;
 });
 mountDuplicateScope(local,paragraph,folders,'paragraphScope',()=>{
  local.querySelector('#paragraphStart').disabled=!paragraph.all&&!paragraph.folders.size;
 });
 cross.querySelector('#duplicateStart').onclick=()=>void startDuplicateScan(run);
 const number=local.querySelector('[name=minimum]');
 number.oninput=()=>{paragraph.minimum=number.value;};
 local.querySelector('#paragraphStart').onclick=()=>{
  if(!auditMinimum(number.value)){toast('最少字数请输入大于 0 的整数。');return;}
  closeModal('paragraph');
 };
}
function handleDuplicateBack(){
 const run=duplicateRun;
 if(!run||!duplicateAlive(run))return false;
 if(run.committing)return true;
 if(run.edit){backDuplicateEditor(run);return true;}
 if(run.host.querySelector('#duplicatePreviewBack')||run.host.querySelector('#duplicateConfirm:not([hidden])')){
  paintDuplicateResults(run);return true;
 }
 if(!run.embedded&&run.running){run.host.querySelector('#duplicateStop')?.click();return true;}
 if(!run.embedded&&run.result){paintDuplicateScope(run);return true;}
 return false;
}
function backDuplicateEditor(run){if(!(!duplicateAlive(run)||!run.edit||run.edit.saving)){if(run.edit.dirty){const box=run.host.querySelector("#quickEditConfirm");box.hidden=!1,box.querySelector("[data-discard-edit]").onclick=()=>{run.edit=null,run.host.closest(".modal").classList.remove("duplicate-editing"),paintDuplicateResults(run)},box.querySelector("[data-continue-edit]").onclick=()=>box.hidden=!0;return}run.edit=null,run.host.closest(".modal").classList.remove("duplicate-editing"),paintDuplicateResults(run)}}async function editDuplicate(run,id){if(!duplicateAlive(run)||run.committing||run.running)return;const n=node(id);if(!n||n.trash||(await save(),!duplicateAlive(run)))return;run.host.innerHTML='<p role="status">正在打开快速编辑…</p>';const snapshot=await duplicateText(n),body=db.storage===2||n._lazy?await rpc("readArticle",{id}):{html:n.html,text:n.text,history:n.history};if(!duplicateAlive(run)||node(id)!==n||n.trash)return;const edit=run.edit={id,node:n,body,revision:snapshot.revision,updated:n.updated,originalHTML:n.html,dirty:!1,saving:!1};run.preview=null,run.host.closest(".modal").classList.add("duplicate-editing"),run.host.innerHTML=`<div class="duplicate-editor-head"><button class="btn" id="quickEditBack">返回选择</button><div><strong>${e(n.title)}</strong><small id="quickEditCount">${(n.words||0).toLocaleString()} 字 · 只编辑正文</small></div><button class="btn primary" id="quickEditSave">保存并重新检索</button></div><div id="quickEditConfirm" hidden><p>有尚未保存的修改。</p><button class="btn" data-continue-edit>继续编辑</button><button class="btn danger" data-discard-edit>放弃修改并返回</button></div><div id="duplicateQuickEditor" class="duplicate-quick-editor" contenteditable="plaintext-only" role="textbox" aria-label="查重快速编辑正文" aria-multiline="true" spellcheck="false"></div><p id="quickEditStatus" class="muted" role="status">支持输入、删除、粘贴纯文字。保存前保留历史版本；保存后按同一范围重新检索，结果默认全部保留。</p>`;const editor=$("#duplicateQuickEditor");editor.innerHTML=body.html||plainHTML(body.text||""),editor.oninput=()=>{edit.dirty=!0,clearTimeout(edit.countTimer),edit.countTimer=setTimeout(()=>{duplicateAlive(run)&&run.edit===edit&&($("#quickEditCount").textContent=C.count(editor.textContent).toLocaleString()+" 字 · 尚未保存")},160)},editor.onbeforeinput=ev=>{var _a;(_a=ev.inputType)!=null&&_a.startsWith("format")&&ev.preventDefault()},editor.onkeydown=ev=>{(ev.ctrlKey||ev.metaKey)&&["b","i","u"].includes(ev.key.toLowerCase())&&ev.preventDefault()},editor.onpaste=ev=>{var _a;ev.preventDefault(),document.execCommand("insertText",!1,((_a=ev.clipboardData)==null?void 0:_a.getData("text/plain"))||"")},$("#quickEditBack").onclick=()=>backDuplicateEditor(run),$("#quickEditSave").onclick=()=>{safe(()=>saveDuplicateEdit(run,edit))}}async function saveDuplicateEdit(run,edit){if(!duplicateAlive(run)||run.edit!==edit||edit.saving)return;if(!edit.dirty){backDuplicateEditor(run);return}const editor=$("#duplicateQuickEditor"),html=cleanHTML(editor.innerHTML),n=edit.node;if(clearTimeout(edit.countTimer),html===(edit.body.html||plainHTML(edit.body.text||""))){edit.dirty=!1,backDuplicateEditor(run);return}edit.saving=!0,$("#quickEditSave").disabled=!0,$("#quickEditBack").disabled=!0;try{if(node(edit.id)!==n||n.trash||n.updated!==edit.updated||n.html!==edit.originalHTML)throw Error("正文已在其他操作中变化，请返回后重新打开快速编辑。");const current=await duplicateText(n);if(!duplicateAlive(run))return;if(edit.revision&&current.revision!==edit.revision)throw Error("正文版本已变化，本次没有覆盖；请重新检索。");const before={};for(const key of["html","text","annotationText","words","history","chapters","updated","_lazy"])before[key]={has:Object.prototype.hasOwnProperty.call(n,key),value:n[key]};const draft={...n,...edit.body,history:[...edit.body.history||n.history||[]]};checkpoint(draft,"查重快速编辑前"),draft.html=html,articleMeta(draft),prepareChapters(draft);for(const key of["html","text","annotationText","words","history","chapters","updated"])draft[key]!==void 0&&(n[key]=draft[key]);n._lazy=!1,queueSave();try{await save()}catch(error){for(const[key,old]of Object.entries(before))old.has?n[key]=old.value:delete n[key];throw dirty=!0,error}if(!duplicateAlive(run))return;run.edit=null,run.host.closest(".modal").classList.remove("duplicate-editing"),evictLoaded(view.doc),render(),await startDuplicateScan(run)}catch(error){if(duplicateAlive(run)){const el=$("#quickEditStatus");el&&(el.textContent=error.message)}}finally{edit.saving=!1,duplicateAlive(run)&&run.edit===edit&&($("#quickEditSave").disabled=!1,$("#quickEditBack").disabled=!1)}}
