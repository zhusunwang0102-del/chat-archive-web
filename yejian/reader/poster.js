window.webPoster=async(action,a,download)=>{
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),book=document.createElement('div');
 const h=Math.min(8000,a.height),w=750,sz=a.fontSize,step=Math.ceil(sz*a.lineHeight),font=sz+'px '+({'sans-serif':'sans-serif',serif:'serif'}[a.font]||'WenKai,serif');
 const bg=({green:'#eff5e9',parchment:'#f3dfb6',book:'#fdf9ed',night:'#20334a',charcoal:'#223b36'})[a.theme]||'#fff',ink=['night','charcoal'].includes(a.theme)?'#eff4ef':'#263334';
 const pages=[[]];let y=112;
 function add(item,height){if(y+height>h-82){pages.push([]);y=112}pages.at(-1).push({...item,y});y+=height}
 await document.fonts.ready;ctx.font=font;
 book.innerHTML=a.html;
 for(let img of book.querySelectorAll('img'))img.replaceWith('\n\u0001'+img.getAttribute('src')+'\n');
 for(let br of book.querySelectorAll('br'))br.replaceWith('\n');
 for(let block of book.querySelectorAll('div,p,h1,h2,h3,h4,li,tr,blockquote'))block.append('\n');
 for(let para of book.textContent.split('\n')){
  let m=para.match(/^\u0001yj-image-(\d+)$/);
  if(m){const media=a.illustrations[+m[1]];if(!media?.src?.startsWith('data:image/'))continue;
   const img=new Image();img.src=media.src;await img.decode();let width=650*(media.width||100)/100,ratio=Math.min(width/img.width,(h-240)/img.height);add({img,width:img.width*ratio,height:img.height*ratio},img.height*ratio+18);continue}
  if(!para.trim()){if(!a.compact)y+=step;continue}
  let line='',width=0;
  for(const char of para){const advance=ctx.measureText(char).width;if(width+advance>650){add({line},step);line='';width=0}line+=char;width+=advance}
  if(line)add({line},step);y+=a.paragraphGap;
 }
 const draw=page=>{
 const rows=pages[page],last=rows.at(-1);canvas.width=w;canvas.height=Math.ceil((last?.y||112)+(last?.height||step)+88);ctx.fillStyle=bg;ctx.fillRect(0,0,w,canvas.height);ctx.fillStyle=ink;ctx.textBaseline='top';ctx.font='bold 32px WenKai,serif';ctx.fillText(a.title,50,36,590);if(a.theme==='green')ctx.fillText('✿',655,36);ctx.font=font;
 for(const row of rows)if(row.img)ctx.drawImage(row.img,(750-row.width)/2,row.y,row.width,row.height);else ctx.fillText(row.line,50,row.y,650);
 ctx.font='18px sans-serif';ctx.fillText(IMAGE_FOOTER,50,canvas.height-50,520);ctx.fillText((page+1)+' / '+pages.length,610,canvas.height-50)
 };
 if(action==='previewImages'){const page=Math.min(pages.length-1,a.page||0);draw(page);return {page,pages:pages.length,width:w,height:canvas.height,dataUrl:canvas.toDataURL()}}
 const zip=new JSZip();
 for(let i=0;i<pages.length;i++){draw(i);let b=await new Promise(r=>canvas.toBlob(r));if(!b)throw Error('图片过大，请缩短篇幅');if(pages.length===1)return download(b,a.title+'.png');zip.file(String(i+1).padStart(3,'0')+'.png',b)}
 download(await zip.generateAsync({type:'blob'}),a.title+'.zip')
}
