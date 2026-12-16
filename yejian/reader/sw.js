
const CACHE='yejian-web-0.2.65-release',shell=["./", "annotation-bubbles.js", "app.js", "appearance-233.css", "appearance-233.js", "backup-scopes.js", "batch-rename.js", "body-images.js", "boot-status.js", "brand-icon.svg", "build-config.js", "chapter-core.js", "chapters.js", "companion-context.js", "companion-core.js", "companions.css", "companions.js", "core.js", "document-index.js", "document-media.css", "duplicate-core.js", "duplicate-edit.js", "duplicate-worker.js", "duplicates.js", "edition.css", "edition.js", "editor-history.js", "exports.js", "floating-notes.js", "folder-picker.js", "fonts/OFL.txt", "fonts/WenKai.woff2", "guide.html", "home-card.css", "home-card.js", "import-review.js", "index.html", "input-clear.js", "json-import.js", "keyboard.js", "library-audit.js", "library-undo.js", "login-welcome.js", "manifest.webmanifest", "navigation.js", "organize.js", "pdf-reader.js", "personal-core.js", "personal.css", "personal.js", "personalize.js", "poster.js", "reader-236.css", "reader-237.css", "reader-237.js", "reader-239.css", "reader-appearance.css", "reader-appearance.js", "reading-status.js", "reading-tools.js", "recycle-bin.js", "revision-216.css", "selection-session.js", "study-2d/art.js", "study-2d/assets/decor.png", "study-2d/assets/room-classic-v4.png", "study-2d/assets/room-modern-v4.png", "study-2d/assets/spines-variant-1.png", "study-2d/assets/spines-variant-2.png", "study-2d/assets/spines-variant-3.png", "study-2d/assets/spines.png", "study-2d/assets/stickers.png", "study-2d/camera-core.js", "study-2d/catalog.js", "study-2d/decor-core.js", "study-2d/environment.js", "study-2d/press-action.js", "study-2d/room.css", "study-2d/room.js", "study-bubble-core.js", "study-companions.js", "study-shared.css", "study.css", "study.js", "style.css", "touch.png", "vendor/jszip.min.js", "vendor/mammoth.browser.min.js", "vendor/marked.min.js", "vendor/purify.min.js", "web.css", "web.js", "release-view.js"];
self.addEventListener('install',ev=>ev.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 for(let i=0;i<shell.length;i+=8)await c.addAll(shell.slice(i,i+8).map(f=>new Request(new URL(f,self.registration.scope),{cache:'reload'})));
 await self.skipWaiting()
})()));
self.addEventListener('activate',ev=>ev.waitUntil((async()=>{
 for(let k of await caches.keys())if(k.startsWith('yejian-web-')&&k!==CACHE)await caches.delete(k);
 await self.clients.claim()
})()));
self.addEventListener('fetch',ev=>{
 if(/\.apk$/.test(new URL(ev.request.url).pathname)||new URL(ev.request.url).pathname.endsWith('/web-updates.json')||ev.request.method!=='GET'||!ev.request.url.startsWith(self.registration.scope))return;
 ev.respondWith((async()=>{
 const c=await caches.open(CACHE),hit=await c.match(ev.request,{ignoreSearch:true});
 if(ev.request.mode==='navigate'&&new URL(ev.request.url).searchParams.has('retry')){
  try{const fresh=await fetch(ev.request,{cache:'reload'});if(fresh.ok)return fresh}catch{}
 }
 return hit||fetch(ev.request)
 })())
})
