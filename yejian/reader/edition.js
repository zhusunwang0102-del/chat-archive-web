(()=>{
 'use strict';
 const store='op-local-reader',expected='2fbb0f11da1b37b843f3d13a43c8bde550c19c511a53addfeebd2564cb74ea22',selector='.brand-copy';
 const enc=new TextEncoder(),hex=arr=>Array.from(new Uint8Array(arr),n=>n.toString(16).padStart(2,'0')).join('');
 let open=false,times=[],busy=false,rev=0;
 const verified=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes))===expected;
 function change(value){
  open=value;document.documentElement.classList.toggle('personal-tools',open);
  document.dispatchEvent(new CustomEvent('edition-change'));
 }
 Object.defineProperty(window,'OPFeatures',{value:Object.freeze({get enabled(){return open}})});
 (async()=>{
  try{
   const code=localStorage.getItem(store);
   if(code&&/^[0-9a-f]{64}$/.test(code)&&await verified(Uint8Array.from(code.match(/../g),s=>parseInt(s,16)))&&!rev)change(true)
  }catch{}
 })();
 function panel(){
  if(document.getElementById('op-unlock'))return;
  const d=document.createElement('dialog');d.id='op-unlock';
  d.innerHTML='<form><h2>本机功能</h2><p></p><label>功能口令<input type="password" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="120" required></label><label><input type="checkbox"> 在这台设备上记住解锁</label><div role="status"></div><footer><button type="button">取消</button><button type="submit">解锁</button></footer></form>';
  const form=d.querySelector('form'),[pwd,remember]=d.querySelectorAll('input'),[cancel,ok]=d.querySelectorAll('button'),status=d.querySelector('div');
  d.querySelector('p').textContent=open?'已开启超级模式。恢复默认模式后，已有内容会保留。':'当前为默认模式。输入功能口令可开启超级模式。';
  if(open){ok.textContent='恢复默认模式';pwd.required=false;d.querySelectorAll('label').forEach(e=>e.remove())}
  cancel.onclick=()=>d.close();d.onclose=()=>{rev++;pwd.value='';d.remove()};
  form.onsubmit=async ev=>{
   ev.preventDefault();if(busy)return;
   const ticket=++rev;busy=true;ok.disabled=true;
   try{
    if(open){try{localStorage.removeItem(store)}catch{}change(false);d.close();return}
    if(!window.crypto?.subtle)throw Error('当前浏览器不支持本机验证，请换用系统浏览器。');
    status.textContent='正在核对…';
    const key=await crypto.subtle.importKey('raw',enc.encode(pwd.value.trim()),'PBKDF2',false,['deriveBits']);pwd.value='';
    const bytes=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode('baddbdae65e23aac42990400567ec728'),iterations:310000},key,256);
    if(!await verified(bytes)){status.textContent='口令不正确，请重新输入。';pwd.focus();return}
    if(!d.open||rev!==ticket)return;
    if(remember.checked){try{localStorage.setItem(store,hex(bytes))}catch{status.textContent='当前浏览器无法记住解锁，仅本次生效。'}}
    change(true);status.textContent=status.textContent.startsWith('当前')?status.textContent:'超级模式已开启';
    setTimeout(()=>d.close(),620);
   }catch(e){status.textContent=e.message||'无法验证口令。'}finally{busy=false;ok.disabled=false}
  };
  document.body.append(d);d.showModal();if(!open)pwd.focus();
 }
 document.addEventListener('click',e=>{
  if(!e.target.closest?.(selector)){times=[];return}
  const t=Date.now();times=times.filter(n=>t-n<3300);times.push(t);
  if(times.length===5){times=[];e.preventDefault();e.stopPropagation();panel()}
 },true)
})();
