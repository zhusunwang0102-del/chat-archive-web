'use strict';

const YJAudit = (() => {
  const auditVer = 'v1';
  const minParagraph = 32;
  function fingerprint(text) {
    let a = 2166136261, b = 5381;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 16777619);
      b = Math.imul(b, 33) ^ c;
    }
    return [text.length, a >>> 0, b >>> 0].join('-');
  }

  function examine(html,minimum=minParagraph) {
    const box = document.createElement('div');
    box.innerHTML = html;
    const candidates = [], seen = new Map(), occurrences = new Map();
    let fence = '';
    for (const [index, p] of Array.from(box.children).entries()) {
      if (!p.matches('p,div') || p.querySelector('img, mark, a, pre, code, ul, ol, table, blockquote, p, div, [data-bookmark], [data-chapter]') ||
          p.hasAttribute('id') || p.hasAttribute('data-bookmark') || p.hasAttribute('data-chapter')) continue;
      const lines = Array.from(p.childNodes, child => child.nodeName === 'BR' ? '\n' : child.textContent);
      const text = lines.join('');
      const trimmed = text.trim();
      const marker = /^(`{3,}|~{3,})(.*)$/.exec(trimmed);
      if (marker && (!fence || marker[1][0] === fence[0])) {
        if (!fence) fence = marker[1];
        else if (marker[1].length >= fence.length && !marker[2].trim()) fence = '';
        continue;
      }
      if (fence || !trimmed || trimmed === '\u200b') continue;
      if (/^(?:#{1,6}(?:[ \t]+|$)|>|[-+*][ \t]+\S|\d+[.)][ \t]+\S|(?:\*\s*){3,}$|(?:_\s*){3,}$|(?:-\s*){3,}$|=+$)/.test(trimmed)) continue;
      const prefix = p.childElementCount === 0 &&
        /^(\s*)([#＃]{7,})(?=[^#＃]|$)/.exec(text);
      const symbols = p.childElementCount === 0 &&
        /^(\s*)([！!？?．。·•＠@、…＊＃])\2{5,}\s*$/.exec(text);
      if (prefix || symbols) {
        const token = prefix ? prefix[2] : trimmed;
        add('symbol', p, index, text, {token, offset: prefix ? prefix[1].length : text.indexOf(token)});
        continue;
      }
      if ((text.match(/[\p{L}\p{N}]/gu)||[]).length < minimum) continue;
      const original = seen.get(text);
      if (original === undefined) seen.set(text, index);
      else add('paragraph', p, index, text, {original});
    }
    function add(kind, element, index, text, details) {
      const groupKey = auditVer + ':' + kind + ':' + fingerprint(text);
      const rank = (occurrences.get(groupKey) || 0) + 1;
      occurrences.set(groupKey, rank);
      candidates.push({kind, element, index, text, groupKey, key: groupKey + ':' + rank, ...details});
    }
    return {box, candidates};
  }

  function suggestions(tags) {
    const normalize = t => t.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '');
    const split = t => normalize(t).split(/[·•・‧.]/).filter(Boolean);
    const names = new Map(), pairs = new Map();
    for (const tag of tags) {
      const name = normalize(tagLabel(tag.key));
      if (!names.has(name)) names.set(name, []);
      names.get(name).push(tag);
    }
    function add(source, target) {
      if (source.key === target.key) return;
      const key = JSON.stringify([source.key, target.key].sort());
      if (!pairs.has(key)) pairs.set(key, {key:'tag:'+key, source:source.key, target:target.key});
    }
    for (const tag of tags) {
      const name = tagLabel(tag.key), same = names.get(normalize(name)) || [];
      const parts = split(name);
      for (const short of parts.length > 1 ? names.get(parts[0]) || [] : []) add(short, tag);
      for (const alias of tag.aliases || []) {
        for (const match of names.get(normalize(alias)) || []) add(match, tag);
      }
      if (same[0] !== tag) add(tag, same[0]);
    }
    return [...pairs.values()];
  }
  return {examine, suggestions, minParagraph};
})();

function auditNotes() {
  if (!db.auditConfirmed || typeof db.auditConfirmed !== 'object' || Array.isArray(db.auditConfirmed)) db.auditConfirmed = {};
  return db.auditConfirmed;
}
function auditRemember(key, text) {
  const notes = auditNotes();
  notes[key] = {text, at:Date.now()};
}
const auditDeferred = () => new Promise(resolve => setTimeout(resolve, 0));

function auditMatches(candidates, id, kinds, notes) {
  return candidates.filter(x => kinds.has(x.kind) &&
    !Object.hasOwn(notes, id + ':' + x.key) && !Object.hasOwn(notes, id + ':' + x.groupKey))
    .map(({element,text,...x}) => ({...x, snippet:text.slice(0,250), size:text.length}));
}
const auditWarning='少于 5 个字可能产生大量结果，导致卡顿。';

function auditMinimum(value){
  if(value==null)return YJAudit.minParagraph;
  const n=Number(value);
  return Number.isSafeInteger(n)&&n>0?n:0;
}
function auditMinimumField(value){
  return `<span>最少字数</span><input name="minimum" aria-label="最少字数" inputmode="numeric" type="number" min="1" step="1" value="${e(value??YJAudit.minParagraph)}">`;
}
async function showLibraryAudit(preferred, options={}) {
  const single=options.single;
  const prior=options.values||{};
  const checked=kind=>(single?kind===single:prior[kind]??true)?'checked':'';
  const heading=single==='paragraph'?'文章内查重':'文库自检';
  if (!db) return;
  const session = db;
  flushEditor();
  const current = preferred || active();
  const folder = node(view.folder);
  const opts = [['all','全库文章'],['folders','选择文件夹']];
  if (folder?.kind === 'folder') opts.push(['folder', folder.title + ' · 含子文件夹']);
  if (current?.kind === 'article' && !current.pdfPages) opts.push(['article', current.title]);
  if (view.selected?.size) opts.push(['selection','文库当前选中']);
  const initial=current?.kind==='article'&&!current.pdfPages?'article':folder?'folder':'all';
  const folderChoices=live().filter(n=>n.kind==='folder'&&!n.smart).map(n=>[
    n.id,C.ancestors(live(),n.id).map(x=>x.title).join(' › ')
  ]);
  let result;
  if(options.runNow)result={key:'scan',values:{...prior}};
  else{
   const paragraphOptions=`<label class="audit-min-control">${auditMinimumField(prior.minimum)}</label>
    <p class="muted audit-short-note">篇内只比较逐字相同的段落。${auditWarning}</p>`;
   const pick=showModal(heading,`<div class="audit-content audit-settings">
    <label class="field">检查范围<select name="scope">${opts.map(([value,label])=>
      `<option value="${value}" ${value===(prior.scope||initial)?'selected':''}>${e(label)}</option>`).join('')}</select></label>
    <div class="audit-folder-list" id="auditFolders" ${prior.scope==='folders'?'':'hidden'}>${folderChoices.map(([id,label])=>
      `<label class="duplicate-folder-choice"><input type="checkbox" data-check="${e(id)}" ${prior.checked?.includes(id)?'checked':''}><span>${e(label)}</span></label>`).join('')||'<p class="muted">暂无普通文件夹。</p>'}</div>
    ${single?`<div class="audit-option-body">${paragraphOptions}</div>`:`<div class="audit-checks">
      <label class="audit-check"><input type="checkbox" name="cross" ${checked('cross')}>文章之间的重复正文</label>
      <div class="audit-check audit-check-advanced">
        <input type="checkbox" name="paragraph" aria-label="单篇文章内重复段落" ${checked('paragraph')}>
        <details class="audit-disclosure" data-paragraph-settings ${prior.paragraphOpen==='yes'?'open':''}>
          <summary><span>单篇文章内重复段落<small class="muted" data-min-caption>${auditMinimum(prior.minimum)||YJAudit.minParagraph} 字起</small></span></summary>
          <div class="audit-option-body">${paragraphOptions}</div>
        </details>
      </div>
      <input type="hidden" name="paragraphOpen" value="${prior.paragraphOpen==='yes'?'yes':'no'}">
      <label class="audit-check"><input type="checkbox" name="symbol" ${checked('symbol')}>异常分隔符</label>
      <label class="audit-check"><input type="checkbox" name="tag" ${checked('tag')}>疑似重复标签</label>
    </div>`}
    </div>`,
    [['cancel',options.back?'返回':'关闭'],['confirmed','已确认正常'],['scan','开始检查','primary']]);
   const dialog=$('.modal');dialog.classList.add('audit-modal');
   dialog.querySelector('[name=scope]').onchange=event=>{dialog.querySelector('#auditFolders').hidden=event.target.value!=='folders';};
   const paragraph=dialog.querySelector('[data-paragraph-settings]');
   if(paragraph){
    paragraph.ontoggle=()=>{dialog.querySelector('[name=paragraphOpen]').value=paragraph.open?'yes':'no';};
    paragraph.querySelector('[name=minimum]').oninput=event=>{
      const value=auditMinimum(event.target.value);
      paragraph.querySelector('[data-min-caption]').textContent=value?value+' 字起':'设置最少字数';
    };
   }
   result=await pick;
  }
  if (db !== session) return;
  if (result.key === 'cancel') return options.back?.();
  const chosen={...result.values,...single?{paragraph:single==='paragraph'}:{}};
  const restart=()=>options.runNow&&options.back?options.back():showLibraryAudit(preferred,{...options,runNow:false,values:chosen});
  if (result.key === 'confirmed') return showAuditConfirmed(restart);
  if (!chosen.cross && !chosen.paragraph && !chosen.symbol && !chosen.tag) {
    toast('请至少选择一项检查');return restart();
  }
  const minimum=auditMinimum(chosen.minimum);
  if(chosen.paragraph&&!minimum){chosen.paragraphOpen='yes';toast('最少字数请输入大于 0 的整数。');return restart();}
  const all=live(), ids=view.selected||new Set(),folderIds=new Set(chosen.checked||[]);
  if(chosen.scope==='folders'&&!folderIds.size){toast('请至少选择一个文件夹。');return restart();}
  const inScope = chosen.scope === 'folder' && folder ? folderArticles(folder) :
    chosen.scope === 'folders' ? all.filter(n=>n.kind==='article'&&C.ancestors(all,n.id).slice(0,-1).some(p=>folderIds.has(p.id))) :
    chosen.scope === 'article' ? [current] : chosen.scope === 'selection' ?
    all.filter(n => ids.has(n.id)).concat(all.filter(n => n.kind==='folder' && ids.has(n.id)).flatMap(folderArticles)) : all;
  const articles = [...new Set(inScope.filter(n => n?.kind === 'article' && !n.pdfPages && !n.trash))];
  await save();
  const scan = showModal('正在自检', '<p id="auditProgress" role="status"></p>', [['cancel','停止']]);
  const progress = $('#auditProgress');
  let stopped = false;
  scan.then(() => { stopped = true; });
  const notes = auditNotes();
  const hits = [], kinds = new Set(['paragraph','symbol'].filter(kind=>chosen[kind]));
  let scanned = 0, failures = 0;
  try {
    if (chosen.paragraph || chosen.symbol) for (const [index, article] of articles.entries()) {
      if (db !== session) return;
      if (stopped) return restart();
      if (index % 4 === 0) {
        progress.textContent = '读取文章 ' + (index + 1) + ' / ' + articles.length + '…';
        await auditDeferred();
      }
      if (db !== session) return;
      if (stopped) return restart();
      try {
        if (article.needsRelink) throw Error('需要重新关联原文件');
        await hydrate(article);
        if (db !== session) return;
        if (stopped) return restart();
        const report = YJAudit.examine(article.html || '',minimum||YJAudit.minParagraph);
        const matches = auditMatches(report.candidates, article.id, kinds, notes);
        if (matches.length) hits.push({id:article.id,title:article.title,matches});
        scanned++;
      } catch { failures++; }
      if (db === session) evictLoaded(view.doc);
    }
  } finally {
    if (progress.isConnected) closeModal('done');
  }
  if (db !== session) return;
  if (stopped) return restart();
  const tags = chosen.tag ? YJAudit.suggestions(session.tagLibrary?.tags || []).filter(x => !Object.hasOwn(notes,x.key)) : [];
  const cross=chosen.cross?{ids:articles.map(n=>n.id),label:opts.find(([value])=>value===chosen.scope)?.[1]||'全部文章'}:null;
  await showAuditResults(session,hits,tags,scanned,failures,{restart,cross,minimum:minimum||YJAudit.minParagraph});
}

async function showAuditConfirmed(back=showLibraryAudit) {
  const session = db, entries = Object.entries(auditNotes()).sort((a,b)=>b[1].at-a[1].at);
  const p = showModal('已确认正常', '<div id="auditConfirmed"></div>', [['cancel','返回']]);
  const list = $('#auditConfirmed');
  let limit = 30;
  function draw() {
    list.innerHTML = entries.length ? entries.slice(0,limit).map(([key,row],i) =>
      `<div class="audit-item"><span>${e(row.text)}</span><button class="btn" data-audit-revoke="${i}">撤销确认</button></div>`).join('') :
      '<p class="muted">暂无确认记录。</p>';
    if (entries.length > limit) list.insertAdjacentHTML('beforeend','<button class="btn" data-audit-more>继续显示</button>');
  }
  list.onclick = ev => {
    const revoke=ev.target.closest('[data-audit-revoke]');
    if (ev.target.closest('[data-audit-more]')) { limit+=30;draw(); }
    if (revoke) void safe(async()=>{
      const [key] = entries[+revoke.dataset.auditRevoke];
      delete auditNotes()[key];queueSave();await save();
      entries.splice(+revoke.dataset.auditRevoke,1);draw();
    });
  };
  draw();
  await p; if(db===session) await back();
}

async function showAuditResults(session,hits,tags,scanned,failures,options) {
  const {restart,cross}=options;
  const pending = showModal('文库自检结果', `
    <div class="audit-content">
      <p class="muted audit-result-intro">已查 ${scanned} 篇${failures?' · '+failures+' 篇正文未能读取':''}。相同内容放在一组，第一处作为原段保留。</p>
      ${cross?'<details open class="audit-category"><summary>文章之间的重复正文</summary><div id="auditCross"></div></details>':''}
      <div id="auditResults"></div>
    </div>`, [['cancel','返回'],['again','重新检查'],['apply','处理所选','primary']]);
  const dialog = $('.modal');dialog.classList.add('audit-modal','audit-results-modal');
  const list = $('#auditResults'), commit = dialog.querySelector('[data-modal=apply]');
  const selection = options.selection ??= new Map();
  const embedded=cross&&openAuditDuplicate($('#auditCross'),cross);
  let limit = 25, tagLimit = 20, ignoring = false;
  const counts = document.createElement('p');
  counts.className = 'audit-chosen muted';
  counts.setAttribute('role','status');
  list.after(counts);
  const open = new Map(), articleLimits = new Map(), positionLimits = new Map();
  function disclosure(key,fallback=false){
    return `data-audit-open="${e(key)}" ${(open.get(key)??fallback)?'open':''}`;
  }
  function mark() {
    const count = [...selection.values()].reduce((total, v) => total+v.size,0);
    counts.textContent = count ? '已选 '+count+' 处' : '';
    counts.hidden = !count;
    commit.disabled = !count || ignoring;
  }
  function draw() {
    for(const section of list.querySelectorAll('[data-audit-open]'))open.set(section.dataset.auditOpen,section.open);
    const groups=kind=>hits.map((group,i)=>({group,i,count:group.matches.filter(x=>x.kind===kind).length})).filter(x=>x.count);
    list.innerHTML=['paragraph','symbol'].map(kind=>{
      const data=groups(kind);
      return data.length?`<details class="audit-category audit-disclosure" ${disclosure(kind,data.length===1)}>
       <summary><span>${kind==='paragraph'?'文章内重复段落':'异常分隔符'}</span><small class="audit-count">${data.reduce((n,x)=>n+x.count,0)} 处</small></summary>
       ${data.slice(0,limit).map(({group,i,count})=>`
        <details class="audit-group audit-disclosure" data-audit-group="${i}" data-audit-kind="${kind}" ${disclosure(kind+':'+i,data.length===1)}>
          <summary><span>${e(group.title)}</span><small class="audit-count">${count} 处</small></summary>
          <div data-audit-rows></div>
        </details>`).join('')}
        ${data.length>limit?'<button class="btn audit-more" data-audit-articles-more>继续显示文章</button>':''}
       </details>`:'';
    }).join('');
    if (tags.length) list.insertAdjacentHTML('beforeend',`
      <details class="audit-category audit-disclosure" ${disclosure('tags')}><summary><span>疑似重复标签</span><small class="audit-count">${tags.length} 组</small></summary>
      ${tags.slice(0,tagLimit).map((pair,i)=>`
      <div class="audit-item"><span>${e(tagLabel(pair.source))}、${e(tagLabel(pair.target))}<small class="muted">${e(pair.source)} / ${e(pair.target)}</small></span>
        <button class="btn" data-audit-tag="${i}">核对合并</button></div>`).join('')}
      ${tags.length>tagLimit?'<button class="btn audit-more" data-audit-tags-more>继续显示标签</button>':''}
      </details>`);
    if (!hits.some(g=>g.matches.length) && !tags.length && !cross) list.innerHTML='<p class="audit-no-findings">没有待核对的项目。</p>';
    for (const details of list.querySelectorAll('[data-audit-group]')) {
      const render=()=>{if(details.open&&!details.querySelector('[data-audit-rows]').children.length)renderArticle(details);};
      details.addEventListener('toggle',render);
      if(details.parentElement.open)render();
    }
    for(const category of list.querySelectorAll('.audit-category'))category.addEventListener('toggle',()=>{
      if(category.open)for(const article of category.querySelectorAll('[data-audit-group][open]')){
        if(!article.querySelector('[data-audit-rows]').children.length)renderArticle(article);
      }
    });
    mark();
  }

  function renderArticle(details){
    const articleKey=details.dataset.auditOpen;
    const group=hits[+details.dataset.auditGroup], rows=details.querySelector('[data-audit-rows]');
    const buckets=new Map(), values=selection.get(group.id)||new Set();
    selection.set(group.id,values);
    for(const item of group.matches){
      if(item.kind!==details.dataset.auditKind)continue;
      if(!buckets.has(item.groupKey))buckets.set(item.groupKey,[]);
      buckets.get(item.groupKey).push(item);
    }
    const batches=[...buckets.values()];
    const shown=articleLimits.get(articleKey)||24;
    rows.innerHTML=`<div class="audit-selection-bar">
      <button class="btn" data-audit-select-all>全选这篇</button><button class="btn" data-audit-select-none>取消全选</button>
    </div>`+batches.slice(0,shown).map((batch,i)=>{
      const item=batch[0], key=articleKey+':'+item.groupKey;
      return `<details class="audit-match audit-disclosure" data-audit-batch="${i}" ${disclosure(key)}>
        <summary><span class="audit-match-preview">${e(item.snippet)}${item.size>item.snippet.length?'…':''}</span>
          <small class="audit-count">${batch.length} 处</small></summary>
        <div data-audit-positions></div>
      </details>`;
    }).join('')+(batches.length>shown?'<button class="btn audit-more" data-audit-rows-more>继续显示内容</button>':'');
    for(const panel of rows.querySelectorAll('[data-audit-batch]')){
      const render=()=>{if(panel.open&&!panel.querySelector('[data-audit-positions]').children.length)renderPositions(panel);};
      panel.addEventListener('toggle',render);render();
    }
    function renderPositions(panel){
      const batch=batches[+panel.dataset.auditBatch], item=batch[0];
      const box=panel.querySelector('[data-audit-positions]');
      const limit=positionLimits.get(panel.dataset.auditOpen)||24;
      const isParagraph=item.kind==='paragraph';
      box.innerHTML=`<p class="audit-match-text">${e(item.snippet)}${item.size>item.snippet.length?'…':''}</p>
        <div class="audit-match-tools">
          <span class="muted">${isParagraph?'原段 · 第 '+(item.original+1).toLocaleString('zh-CN')+' 段':'出现位置'}</span>
          ${isParagraph||batch.length>1?'<button class="btn" data-audit-ignore-group>整组标为正常</button>':''}
        </div>
        <div class="audit-positions">${batch.slice(0,limit).map((match,j)=>`
          <div class="audit-item"><label><input type="checkbox" data-audit-select="${j}" ${values.has(match.key)?'checked':''}>
            <span>第 ${(match.index+1).toLocaleString('zh-CN')} 段</span></label>
            <button class="btn" data-audit-ignore="${j}">标为正常</button>
          </div>`).join('')}</div>
        ${batch.length>limit?'<button class="btn audit-more" data-audit-positions-more>继续显示位置</button>':''}`;
    }
    rows.onchange=ev=>{
      const input=ev.target.closest('[data-audit-select]');
      if(!input)return;
      const panel=input.closest('[data-audit-batch]');
      const item=batches[+panel.dataset.auditBatch][+input.dataset.auditSelect];
      if(input.checked)values.add(item.key);else values.delete(item.key);
      mark();
    };
    rows.onclick=ev=>{
      const button=ev.target.closest('button');
      if(!button)return;
      if(button.hasAttribute('data-audit-rows-more')){
        articleLimits.set(articleKey,shown+24);
        draw();
        return;
      }
      if(button.hasAttribute('data-audit-select-all')||button.hasAttribute('data-audit-select-none')){
        const all=button.hasAttribute('data-audit-select-all');
        for(const batch of batches)for(const item of batch)all?values.add(item.key):values.delete(item.key);
        for(const input of rows.querySelectorAll('[data-audit-select]'))input.checked=all;
        mark();return;
      }
      const panel=button.closest('[data-audit-batch]');
      if(!panel)return;
      const batch=batches[+panel.dataset.auditBatch];
      if(button.hasAttribute('data-audit-positions-more')){
        const key=panel.dataset.auditOpen;positionLimits.set(key,(positionLimits.get(key)||24)+24);
        renderPositions(panel);return;
      }
      const whole=button.hasAttribute('data-audit-ignore-group');
      const item=whole?batch[0]:batch[+button.dataset.auditIgnore];
      if(!item||db!==session||ignoring)return;
      void safe(async()=>{
        const key=group.id+':'+(whole?item.groupKey:item.key);
        const removed=new Set(whole?batch:[item]);
        ignoring=true;button.disabled=true;mark();
        try{
          auditRemember(key,group.title+' · '+(whole?'整组 · ':'')+item.snippet.slice(0,70));
          queueSave();await save();
          group.matches=group.matches.filter(x=>!removed.has(x));
          for(const match of removed)values.delete(match.key);
          if(list.isConnected)draw();
        }catch(error){delete auditNotes()[key];button.disabled=false;throw error;}
        finally{ignoring=false;mark();}
      });
    };
  }

  list.onclick=event=>{
    const target=event.target.closest('button');
    if (!target) return;
    if (target.hasAttribute('data-audit-articles-more')) {limit+=25;draw();}
    if (target.hasAttribute('data-audit-tags-more')) {tagLimit+=20;draw();}
    if (target.hasAttribute('data-audit-tag') || target.hasAttribute('data-audit-manual')) {
      const pair=tags[+target.dataset.auditTag];
      closeModal('detail');
      void safe(async()=>{
        await reviewAuditTags(pair);
        if(db!==session)return;
        const latest=new Set((session.tagLibrary?.tags || []).map(t=>t.key));
        tags=tags.filter(p=>!Object.hasOwn(auditNotes(),p.key)&&latest.has(p.source)&&latest.has(p.target));
        await showAuditResults(session,hits,tags,scanned,failures,options);
      });
    }
  };
  draw();
  const choice=await pending;
  if (embedded&&duplicateRun===embedded) clearDuplicateTools();
  if (db!==session) return;
  if (choice.key==='again'||choice.key==='cancel') return restart();
  if (choice.key!=='apply') return;
  const count=[...selection.values()].reduce((total,v)=>total+v.size,0);
  const next=await showModal('处理 '+count+' 处正文',
    '<label class="field">处理方式<select name="action"><option value="delete">删除选中内容</option><option value="replace">替换为指定文字</option></select></label>'+
    '<label class="field">替换文字<textarea name="replacement" rows="3" maxlength="5000"></textarea></label>'+
    '<p class="muted">分隔符只处理符号部分。原稿可从文章的「历史版本」恢复。</p>',
    [['cancel','取消'],['apply','确认处理','primary']]);
  if(db!==session)return;
  if(next.key!=='apply')return showAuditResults(session,hits,tags,scanned,failures,options);
  const replacement=next.values.action==='replace' ? next.values.replacement : '';
  if(next.values.action==='replace'&&!replacement.trim()) {
    toast('请输入替换文字，或选择删除。');
    return showAuditResults(session,hits,tags,scanned,failures,options);
  }
  let applied=0, unavailable=0;
  const work=[...selection].filter(([,keys])=>keys.size);
  const closing=showModal('正在整理正文','<p role="status" id="auditApply"></p>',[]);
  const progress=$('#auditApply');
  try {
    for(const [id,keys] of work){
      if(db!==session)return;
      const article=node(id);
      if(!article||article.trash){unavailable+=keys.size;continue;}
      if(progress.isConnected)progress.textContent=article.title;
      await hydrate(article);if(db!==session)return;
      const {box,candidates} = YJAudit.examine(article.html||'',options.minimum);
      const changes = candidates.filter(c=>keys.has(c.key));
      unavailable+=keys.size-changes.length;
      if(!changes.length)continue;
      const original={...article,history:article.history?.slice()};
      for(const c of changes){
        if(c.kind==='symbol') {
          const body=c.text.slice(0,c.offset)+replacement+c.text.slice(c.offset+c.token.length);
          if(body.trim())c.element.textContent=body;else c.element.remove();
        }else if(replacement)c.element.textContent=replacement;
        else c.element.remove();
      }
      if(article.html===box.innerHTML) continue;
      try{
        checkpoint(article,'文库自检处理前');
        article.html=box.innerHTML;
        articleMeta(article);prepareChapters(article);
        queueSave();await save();
        applied+=changes.length;
        const group=hits.find(x=>x.id===id);
        if(group){
          const kinds=new Set(group.matches.map(x=>x.kind));
          group.matches=auditMatches(YJAudit.examine(article.html,options.minimum).candidates,id,kinds,auditNotes());
          selection.delete(id);
        }
      }catch(error){
        if(db===session){for(const prop of Object.keys(article))if(!Object.hasOwn(original,prop))delete article[prop];Object.assign(article,original);queueSave();}
        throw error;
      }
      if(db===session)evictLoaded(view.doc);
    }
  }finally{if(progress.isConnected)closeModal('done');await closing;}
  if(db===session){
    refreshArticleView();toast('已处理 '+applied+' 处'+(unavailable?' · '+unavailable+' 处有变化，已跳过':''));
    return showAuditResults(session,hits,tags,scanned,failures,options);
  }
}

async function reviewAuditTags(pair) {
  const session=db, tags=session.tagLibrary?.tags || [];
  if(tags.length<2)return toast('至少需要两个标签才能合并');
  const tagOptions=selected=>tags.slice().sort((a,b)=>a.key.localeCompare(b.key,'zh-CN')).map(tag=>
    `<option value="${e(tag.key)}" ${tag.key===selected?'selected':''}>${e(tag.key)}</option>`).join('');
  const result=await showModal('合并标签', `
    <label class="field">要并入的标签<select name="source">${tagOptions(pair?.source)}</select></label>
    <label class="field">保留的标签<select name="target">${tagOptions(pair?.target || tags[1].key)}</select></label>
    <p class="muted">文章和智能目录的关联会一起转移。旧名称保留为别名，可从文库撤回。</p>`,
    [['cancel','返回'],...(pair?[['ignore','标为正常']]:[]),['merge','确认合并','primary']]);
  if(db!==session||result.key==='cancel')return;
  if(result.key==='ignore'){auditRemember(pair.key,tagLabel(pair.source)+' / '+tagLabel(pair.target));queueSave();await save();return;}
  const {source,target}=result.values;
  if(source===target){toast('请选择两个不同标签');return reviewAuditTags(pair);}
  await save();
  const backup={tagLibrary:structuredClone(session.tagLibrary),
    nodes:session.nodes.map(n=>({node:n,tags:n.tags,smart:n.smart?{...n.smart}:null}))};
  try{
    const a=session.tagLibrary.tags.find(t=>t.key===source),b=session.tagLibrary.tags.find(t=>t.key===target);
    if(!a||!b)throw Error('标签已变化，请重新检查。');
    b.favorite ||= a.favorite;
    b.lastUsed=Math.max(a.lastUsed||0,b.lastUsed||0);
    b.aliases=[...new Set([...(b.aliases||[]),...(a.aliases||[]),tagLabel(a.key)])].filter(x=>x!==tagLabel(b.key));
    replaceTagReferences(source,target);
    queueSave();await save();
    toast('标签已合并');
    refreshArticleView();
  }catch(error){
    if(db===session){
      session.tagLibrary=backup.tagLibrary;
      for(const before of backup.nodes){before.node.tags=before.tags;if(before.smart)before.node.smart=before.smart;}
      queueSave();
    }
    throw error;
  }
}

async function showTagDuplicates() {
  const session=db;
  const pairs=YJAudit.suggestions(session.tagLibrary?.tags||[]).filter(x=>!Object.hasOwn(auditNotes(),x.key));
  const p=showModal('标签排重', pairs.length ? pairs.map((pair,i)=>
    `<div class="audit-item"><span>${e(pair.source)}<small>${e(pair.target)}</small></span>
    <button class="btn" data-modal="tag-${i}">核对合并</button></div>`).join('') :
    '<p class="muted">没有找到疑似重复标签。</p>', [['cancel','返回标签库'],['manual','手动合并']]);
  const result=await p;
  if(db!==session||result.key==='cancel')return;
  await reviewAuditTags(pairs[Number(result.key.slice(4))]);
  if(db===session)await showTagDuplicates();
}
