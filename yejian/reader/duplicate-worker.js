'use strict';

function duplicateWorkerMain() {
  let index=new YJDuplicate.Index();
  onmessage=async event=>{
    const message=event.data;
    try{
      if(message.action==='ready'){postMessage({action:'ready'});return;}
      if(message.action==='add'){
        const included=index.add(message.id,message.text);
        postMessage({action:'added',id:message.id,included});
        return;
      }
      if(message.action!=='finish')return;
      const total=index.docs.length*(index.docs.length-1)/2,blocks=index.blocks();
      let done=0,last=Date.now();
      scan:for(let left=0;left<blocks.length;left++){
        for(let right=left;right<blocks.length;right++){
          const a=blocks[left],b=blocks[right];
          for(let i=0;i<a.length;i++){
            for(let j=left===right?i+1:0;j<b.length;j++){
              const pair=index.compare(a[i],b[j]);
              if(pair)index.pairs.push(pair);
              done++;
              if(index.pairs.length>=index.limits.pairs){
                index.truncated=done<total;
                break scan;
              }
              if(Date.now()-last>125){
                postMessage({action:'progress',done,total});
                await new Promise(resolve=>setTimeout(resolve,0));
                last=Date.now();
              }
            }
          }
        }
      }
      postMessage({action:'result',groups:index.groups(),included:index.docs.length,skipped:index.skipped,truncated:index.truncated});
    }catch(error){
      postMessage({action:'error',error:error.message||'检索失败'});
    }
    if(message.action==='finish'){
      index=null;
      close();
    }
  };
}
