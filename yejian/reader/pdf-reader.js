"use strict";let pdfView=null;async function importPdf(){var _a;const session=db,parent=(_a=node(view.folder))!=null&&_a.smart?null:view.folder;let file;busy(!0,"正在打开 PDF 文件选择器……");try{file=await rpc("pick",{mode:"pdf"})}finally{busy(!1)}if(db!==session)return;const n=await importOne(file,"imported","auto",{parent});db!==session||!n||(await persistImportedDocument(n),db===session&&(evictLoaded(),await openDoc(n.id,!0)))}function closePdfView(){if(pdfView){URL.revokeObjectURL(pdfView.url);pdfView=null}}
function openPdf(n){view.doc=n.id;view.edit=false;n.readAt=Date.now();queueSave();renderPdfReader(n)}
function renderPdfReader(n){
 closePdfView();pdfView={id:n.id,url:URL.createObjectURL(new Blob([bytesFrom64(n.original)],{type:'application/pdf'}))};
 document.querySelector('#app').innerHTML=`<main style="padding:calc(24px + env(safe-area-inset-top)) 22px"><button class="btn" data-act="back">返回文库</button><h2>${e(n.title)}</h2><p class="muted">新窗口由浏览器显示原件，不记录页码。阅读后请关闭预览窗口，锁定文库不会关闭已打开的 PDF。</p><a class="btn primary full" href="${pdfView.url}" target="_blank" rel="noopener">打开 PDF</a><a class="btn full" download="${e(n.title)}.pdf" href="${pdfView.url}">保存 PDF 原件</a></main>`
}
