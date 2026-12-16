'use strict';

const YJUndo = (() => {
  const fields = ['parent','title','author','origin','state','note','tags','emoji','smart',
    'trash','trashReason','trashBatch','pinned','star','shortcut','readDone','readDoneAt','pos','authoredAt','authoredAtEdited'];
  const groups = new WeakMap();
  const limit = 20;
  let previous;
  let paused = false;
  const structured = value => value !== null && typeof value === 'object';
  const copy = value => structured(value) ? JSON.parse(JSON.stringify(value)) : value;
  const equal = (a,b) => a === b || structured(a) && structured(b) && JSON.stringify(a) === JSON.stringify(b);

  function snapshot(vault) {
    return {vault,nodes:new Map(vault.nodes.map(n => [n.id,Object.fromEntries(
      fields.filter(field => Object.hasOwn(n,field)).map(field => [field,copy(n[field])]))])),
      tags:copy(vault.tagLibrary)};
  }
  function records(vault) {
    if(!Array.isArray(vault.libraryUndo))return [];
    return vault.libraryUndo.filter(entry => entry && typeof entry.id==='string' &&
      typeof entry.label==='string' && Array.isArray(entry.changes)).slice(-limit);
  }
  function initialize(vault) {
    previous=snapshot(vault);
    vault.libraryUndo=records(vault);
  }
  function plan(vault,importSession,inFlight) {
    const next=snapshot(vault);
    const pending=inFlight?.next.vault===vault?inFlight:null;
    const baseline=pending?.next||previous;
    let history=paused?records(vault):pending?.history||records(vault);
    if(paused||baseline?.vault!==vault)return {next,history};
    const discarded=new Set([...baseline.nodes.keys()].filter(id=>!next.nodes.has(id)));
    if(discarded.size)history=history.filter(entry=>!entry.changes.some(change=>discarded.has(change.id)));
    let added=0,trashed=0,restored=0,moved=0;
    const changes=[];
    for(const [id,row] of next.nodes){
      const before=baseline.nodes.get(id);
      if(!before){changes.push({id,added:true});added++;continue;}
      const changed=fields.filter(field=>!equal(before[field],row[field]));
      if(!changed.length)continue;
      changes.push({id,fields:changed,before:Object.fromEntries(changed.filter(field=>Object.hasOwn(before,field)).map(field=>[field,before[field]]))});
      if(!before.trash&&row.trash)trashed++;
      if(before.trash&&!row.trash)restored++;
      if(before.parent!==row.parent)moved++;
    }
    const tagsChanged=!equal(baseline.tags,next.tags);
    if(!changes.length&&!tagsChanged)return {next,history};
    let group;
    if(importSession){
      group=groups.get(importSession)||uid();
      groups.set(importSession,group);
    }
    const label=group?'批量导入文章':added?'新增 '+added+' 项':trashed?'移到回收站 '+trashed+' 项':
      restored?'恢复 '+restored+' 项':moved?'移动 '+moved+' 项':changes.length?'修改 '+changes.length+' 项资料':'调整标签';
    const entry={id:uid(),at:Date.now(),label,changes,group,tagsChanged,tagsBefore:tagsChanged?(baseline.tags??null):null};
    const last=history.at(-1);
    if(group&&last?.group===group){
      const merged=new Map(last.changes.map(change=>[change.id,change]));
      for(const change of changes){
        const prior=merged.get(change.id);
        if(!prior){merged.set(change.id,change);continue;}
        if(prior.added)continue;
        const more=change.fields.filter(field=>!prior.fields.includes(field));
        merged.set(change.id,{id:change.id,fields:[...prior.fields,...more],
          before:{...prior.before,...Object.fromEntries(more.filter(field=>Object.hasOwn(change.before,field)).map(field=>[field,change.before[field]]))}});
      }
      entry.changes=[...merged.values()];
      if(last.tagsChanged){entry.tagsChanged=true;entry.tagsBefore=last.tagsBefore;}
      history=history.slice(0,-1);
    }
    history=[...history.slice(1-limit),entry];
    while(history.length>1&&JSON.stringify(history).length>2*1024*1024)history.shift();
    if(JSON.stringify(history).length>2*1024*1024)history=[];
    return {next,history};
  }
  function accept(vault,proposed) {
    previous=proposed.next;
    vault.libraryUndo=proposed.history;
  }
  function reverse(vault,entries) {
    const nodes=vault.nodes.map(n=>({...n}));
    const byId=new Map(nodes.map(n=>[n.id,n]));
    let tags=vault.tagLibrary;
    for(const entry of [...entries].reverse()){
      for(const change of entry.changes){
        const row=byId.get(change.id);
        if(!row)continue;
        if(change.added){
          row.trash=Date.now();row.trashReason='undo';delete row.pinned;
          continue;
        }
        for(const field of change.fields||[]){
          if(!fields.includes(field))continue;
          if(Object.hasOwn(change.before||{},field))row[field]=copy(change.before[field]);
          else delete row[field];
        }
      }
      if(entry.tagsChanged)tags=copy(entry.tagsBefore)||undefined;
    }
    return {nodes,tagLibrary:tags};
  }
  function setPaused(value){paused=value;}
  return {initialize,plan,accept,records,reverse,setPaused};
})();
async function showLibraryUndo(){
  await save();
  const session=db;
  if(!session)return;
  const history=YJUndo.records(session);
  const content=history.length?'<p class="muted">选择一条记录，可撤回该次及之后的文库操作。撤回新增项时会移入回收站。</p>'+
    history.slice().reverse().map((row,index)=>'<button class="btn full" data-undo-index="'+(history.length-1-index)+'">'+
      e(row.label)+' · '+e(new Date(row.at).toLocaleString())+'</button>').join(''):
    '<p class="muted">这里会记录新增、导入、移动、改名、标签和回收站操作。正文可在文章内查看历史版本。</p>';
  const pending=showModal('撤回记录',content,[['cancel','关闭']]);
  const modal=$('.modal');
  modal.querySelectorAll('[data-undo-index]').forEach(button=>button.onclick=async()=>{
    const index=Number(button.dataset.undoIndex),tail=history.slice(index);
    const confirmation=await showModal('确认撤回',
      '<p>将撤回 '+tail.length+' 次文库操作。</p><ul>'+tail.map(x=>'<li>'+e(x.label)+'</li>').join('')+'</ul>',
      [['cancel','取消'],['undo','确认撤回','danger']]);
    if(confirmation.key!=='undo'||db!==session)return;
    await safe(async()=>{
      await save();
      if(YJUndo.records(db).at(-1)?.id!==history.at(-1)?.id)throw Error('撤回记录已变化，请重新打开。');
      const before={nodes:db.nodes,tagLibrary:db.tagLibrary,libraryUndo:db.libraryUndo};
      Object.assign(db,YJUndo.reverse(db,tail),{libraryUndo:history.slice(0,index)});
      YJUndo.setPaused(true);
      try{
        C.normalizeDB(db);
        ensureTagLibrary();
        view.doc=null;view.folder=null;view.page='shelf';view.edit=false;
        view.selected.clear();view.selecting=false;clearNavigationMemory();
        queueSave();await save();
        render();toast('已撤回 '+tail.length+' 次文库操作');
      }catch(error){
        Object.assign(db,before);queueSave();throw error;
      }finally{YJUndo.setPaused(false);}
    });
  });
  await pending;
}

const YJCreationTime={
  parse(value){
    if(value==null||value==='')return null;
    const stamp=typeof value==='number'?value:Date.parse(value);
    return Number.isFinite(stamp)&&stamp>0&&stamp<8.63e15?stamp:null;
  },
  input(value){
    const stamp=this.parse(value);
    if(!stamp)return '';
    const date=new Date(stamp);
    return new Date(stamp-date.getTimezoneOffset()*60000).toISOString().slice(0,19);
  },
  caption(value){
    const date=this.input(value);
    return date?'创作于 '+date.slice(0,16).replace('T',' '):'';
  },
  field(value){
    return '<label class="field"><span>创作时间</span><input type="datetime-local" step="1" name="authoredAt" value="'+e(this.input(value))+'"></label>';
  }
};
function persistFolderRepairs(){
  const repaired=C.takeFolderRepairs(db);
  if(!repaired)return;
  dirty=true;clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>safe(save),650);
  setTimeout(()=>{if(db)toast('已修复 '+repaired+' 处异常目录关系，内容已保留。');},0);
}
