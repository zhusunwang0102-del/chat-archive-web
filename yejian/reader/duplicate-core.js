'use strict';

function installDuplicateEngine(scope) {
  const LIMITS={documents:1000,perDocument:2000000,pairs:1000,threshold:.85};
  const blockSize=1500000;
  const fingerprintBudget=4000000;

  function normalize(text) {
    return String(text||'').normalize('NFC').toLocaleLowerCase()
      .replace(/[\s\p{P}\p{S}\u200b-\u200f\ufeff]/gu,'');
  }

  function fingerprint(text) {
    const grams=new Uint32Array(Math.max(0,text.length-5)),base=16777619;
    let power=1,hash=0;
    for(let i=0;i<6;i++){
      if(i<5)power=Math.imul(power,base);
      hash=(Math.imul(hash,base)+text.charCodeAt(i))>>>0;
    }
    for(let i=0;i<grams.length;i++){
      grams[i]=hash;
      if(i+6<text.length)hash=(Math.imul(hash-Math.imul(text.charCodeAt(i),power),base)+text.charCodeAt(i+6))>>>0;
    }
    return grams.sort();
  }

  function shared(a,b,needed) {
    if(a.length>b.length)[a,b]=[b,a];
    let i=0,j=0,count=0;
    while(i<a.length&&j<b.length){
      if(a[i]===b[j]){count++;i++;j++;}
      else if(a[i]<b[j])i++;
      else j++;
      if(count+Math.min(a.length-i,b.length-j)<needed)return -1;
    }
    return count;
  }

  class Index {
    constructor(limits={}) {
      this.limits={...LIMITS,...limits};
      this.docs=[];
      this.skipped=[];
      this.pairs=[];
      this.truncated=false;
      this.cache=new Map();
      this.cachedGrams=0;
    }

    add(id,text) {
      const raw=String(text||'');
      if(raw.length>this.limits.perDocument*4)return this.skip(id,'正文过长');
      if(this.docs.length>=this.limits.documents)return this.skip(id,'超过本次 '+this.limits.documents+' 篇容量');
      const norm=normalize(raw);
      if(!norm)return this.skip(id,'空正文');
      if(norm.length>this.limits.perDocument)return this.skip(id,'单篇超过 '+this.limits.perDocument.toLocaleString()+' 有效字符');
      this.docs.push({id,norm});
      return true;
    }

    skip(id,reason) {
      this.skipped.push({id,reason});
      return false;
    }

    blocks() {
      const blocks=[];
      let block=[],size=0;
      for(const doc of this.docs){
        if(block.length&&size+doc.norm.length>blockSize){
          blocks.push(block);
          block=[];
          size=0;
        }
        block.push(doc);
        size+=doc.norm.length;
      }
      if(block.length)blocks.push(block);
      return blocks;
    }

    grams(doc) {
      const prior=this.cache.get(doc);
      if(prior){
        this.cache.delete(doc);
        this.cache.set(doc,prior);
        return prior;
      }
      const size=Math.max(0,doc.norm.length-5);
      while(this.cache.size&&this.cachedGrams+size>fingerprintBudget){
        const oldest=this.cache.keys().next().value;
        this.cachedGrams-=this.cache.get(oldest).length;
        this.cache.delete(oldest);
      }
      const grams=fingerprint(doc.norm);
      this.cache.set(doc,grams);
      this.cachedGrams+=grams.length;
      return grams;
    }

    compare(first,second) {
      const a=typeof first==='number'?this.docs[first]:first;
      const b=typeof second==='number'?this.docs[second]:second;
      if(a.norm===b.norm)return {a:a.id,b:b.id,equal:true,similarity:1,coverage:1};
      const smaller=Math.min(a.norm.length,b.norm.length);
      if(smaller<80)return null;
      const needed=Math.max(60,Math.ceil((smaller-5)*this.limits.threshold));
      const left=this.grams(a),right=this.grams(b);
      const count=shared(left,right,needed);
      if(count<needed)return null;
      return {a:a.id,b:b.id,equal:false,similarity:2*count/(left.length+right.length),coverage:count/(smaller-5)};
    }

    groups() {
      const parent=new Map();
      function find(id){
        if(!parent.has(id))parent.set(id,id);
        let root=id;
        while(parent.get(root)!==root)root=parent.get(root);
        while(parent.get(id)!==id){
          const next=parent.get(id);
          parent.set(id,root);
          id=next;
        }
        return root;
      }
      for(const pair of this.pairs)parent.set(find(pair.a),find(pair.b));
      const groups=new Map();
      for(const id of parent.keys()){
        const root=find(id);
        if(!groups.has(root))groups.set(root,{ids:[],pairs:[]});
        groups.get(root).ids.push(id);
      }
      for(const pair of this.pairs)groups.get(find(pair.a)).pairs.push(pair);
      return [...groups.values()];
    }
  }

  scope.YJDuplicate={Index,normalize,fingerprint,LIMITS};
  if(typeof module!=='undefined')module.exports=scope.YJDuplicate;
}
installDuplicateEngine(typeof self!=='undefined'?self:globalThis);
