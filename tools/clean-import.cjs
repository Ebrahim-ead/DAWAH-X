#!/usr/bin/env node
/* DAWAH X — আমদানির পরে সাফাই, দুই কাজ:
   ১) একই লেখা দুই ঠিকানায় (যেমন al-itisam.com-এর /view_question_answer/6392 ও
      /article_details/6392) এলে একটিই রাখা হয়।
   ২) যে লেখার ঠিকানা সূচিতে (fatwa-catalog-part-NN.js) নেই, অথচ সূচিতে একই লেখার
      অন্য ঠিকানা আছে — রেকর্ডটি সূচির ঠিকানায় সরানো হয়, যাতে কার্ডে চাপ দিলে
      পাঠক সাইটের নিজের পাঠেই যান (নইলে উৎস সাইটে চলে যান)।
   রিপোর্ট texts/_clean.json-এ।  চালানো: node tools/clean-import.cjs [--dry]

   নিয়ম: সব রেকর্ড প্রথমে মেমরিতে পড়া হয়, সিদ্ধান্তও পুরো তালিকার উপর হয়, শেষে
   বদলানো bucket-গুলোই লেখা হয়। (আগের সংস্করণ একই সময়ে সরাতে-লিখতে গিয়ে কিছু
   রেকর্ড হারিয়েছিল; এখন প্রতিটি রেকর্ড ঠিক একবারই লেখা হয়।) */
'use strict';
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'),TEXTS=path.join(ROOT,'texts');
const DRY=process.argv.includes('--dry');
const bodyLen=h=>String(h||'').replace(/<[^>]+>/g,'').replace(/&[a-z]+;|\s+/g).length;
/* উৎস যেসব সাইটে একই লেখা দুই ঠিকানায় থাকে (al-itisam: /view_question_answer/N ও
   /article_details/N; response-to-anti-islam: /show/<slug>/N ও /bn/posts/N/<slug>) */
const DUPES_SITES=new Set(['ai','ra']);
/* একই সংখ্যা = একই লেখা, যদি শিরোনামও মেলে (বন্ধনী/যতিচিহ্ন বাদ দিয়ে) */
const titleKey=t=>String(t||'').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu,'').toLowerCase().slice(0,60);
const idOf=u=>{const m=/(\d+)\/?$/.exec(String(u||'').replace(/[?#].*$/,''));return m?m[1]:''};
const hostOf=u=>((String(u||'').match(/^https?:\/\/([^/]+)/)||[])[1]||'').replace(/^www\./,'');
/* app.js-এর textKey() ও import-texts.cjs-এর keyOfUrl()-এর সাথে হুবহু এক */
const keyOfUrl=u=>{try{u=decodeURI(u)}catch(e){}let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<u.length;i++){const c=u.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}
 h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
 return (4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0')};

/* ---- সূচি: ঠিকানার key → ঠিকানা, এবং উৎস+সংখ্যা → সূচির ঠিকানা ---- */
const catUrl=new Map(),catTitleOf=new Map(),catId=new Map();
for(const f of fs.readdirSync(ROOT).filter(f=>/-catalog-part-\d+\.js$/.test(f))){
 const w={};try{new Function('window',fs.readFileSync(path.join(ROOT,f),'utf8'))(w)}catch(e){continue}
 for(const g in w)for(const c in (w[g]||{}))for(const r of w[g][c]){const u=String((r&&r[2])||'');if(!u)continue;
  const k=keyOfUrl(u);catUrl.set(k,u);catTitleOf.set(k,String((r&&r[1])||''));
  const n=idOf(u);if(n){const key=hostOf(u)+'|'+n;if(!catId.has(key))catId.set(key,u)}}
}

/* ---- সব রেকর্ড একবারে পড়া ---- */
const files=fs.readdirSync(TEXTS).filter(f=>/^[0-9a-f]{3}\.json$/.test(f));
const recs=[]; /* {k,bucket,rec} */
for(const f of files){const d=JSON.parse(fs.readFileSync(path.join(TEXTS,f),'utf8'));
 for(const k in d)recs.push({k,f,rec:d[k],src:d[k]})}
const total=recs.length;
const removed=new Set();const dropped=[];const moved=[];

/* ---- ১) সূচিতে একটিই ঠিকানা থাকলে, একই সংখ্যার অন্য ঠিকানার কপি বাদ ---- */
const groups=new Map();
for(const e of recs){const r=e.rec,id=idOf(r.u);if(!id||!DUPES_SITES.has(r.s))continue;
 const g=r.s+'|'+id;(groups.get(g)||groups.set(g,[]).get(g)).push(e)}
for(const [g,list] of groups){
 if(list.length<2)continue;
 const same=list.filter(e=>titleKey(e.rec.t)===titleKey(list[0].rec.t));
 if(same.length<2)continue;
 /* সূচিতে যত ঠিকানায় সারি আছে, তত কপিই থাকতে হবে — নইলে সূচির একটি সারি
    সাইটের পাঠ না পেয়ে উৎস সাইটে চলে যায়। তাই একটির বেশি হলে কিছুই বাদ যায় না। */
 const inCat=same.filter(e=>catUrl.has(e.k));
 if(inCat.length>1)continue;
 const keep=inCat.length?inCat[0]:same.slice().sort((a,b)=>bodyLen(b.rec.h)-bodyLen(a.rec.h))[0];
 for(const e of same){if(e===keep)continue;if(removed.has(e))continue;removed.add(e);
  dropped.push({u:e.rec.u,s:e.rec.s,kept:keep.rec.u,title:String(e.rec.t||'').slice(0,70)})}
}

/* ---- ২) সূচির ঠিকানায় রেকর্ড নেই, কিন্তু একই লেখা অন্য ঠিকানায় আছে → সূচির ঠিকানায় সরানো ---- */
const finalKey=new Map(); /* রেকর্ড → যে key-তে যাবে */
for(const e of recs){if(removed.has(e))continue;finalKey.set(e,e.k)}
const occupied=new Set([...finalKey.values()]);
for(const e of recs){
 if(removed.has(e)||catUrl.has(e.k))continue;
 const r=e.rec;if(!DUPES_SITES.has(r.s))continue;
 const id=idOf(r.u);if(!id)continue;
 const cand=catId.get(hostOf(r.u)+'|'+id);if(!cand)continue;
 const target=keyOfUrl(cand);
 if(!catUrl.has(target)||occupied.has(target))continue;
 const row=String(r.t||'').trim(),catTitle=catTitleOf.get(target)||'';
 if(!row||!catTitle||titleKey(row)!==titleKey(catTitle))continue;
 occupied.delete(e.k);occupied.add(target);finalKey.set(e,target);
 moved.push({from:r.u,to:cand,s:r.s,title:row.slice(0,70)});
}

/* ---- বদলানো bucket-গুলোই লেখা হয় ---- */
const byBucket=new Map();
for(const e of recs){if(removed.has(e))continue;const k=finalKey.get(e);const b=k.slice(-3);
 if(!byBucket.has(b))byBucket.set(b,{});
 byBucket.get(b)[k]={...e.rec}}
/* সরানো রেকর্ডের ঠিকানা সূচির ঠিকানায় বদলানো */
const movedByRec=new Map(moved.map(m=>[m.from,m.to]));
for(const e of recs){if(removed.has(e))continue;const k=finalKey.get(e);const out=byBucket.get(k.slice(-3))[k];
 const to=movedByRec.get(e.rec.u);if(to&&e.k!==k)out.u=to}
const written=new Set();
for(const [b,data] of byBucket){
 const file=b+'.json',p=path.join(TEXTS,file);
 const old=fs.existsSync(p)?fs.readFileSync(p,'utf8'):'';
 const next=JSON.stringify(data);
 if(next===old)continue;
 if(!DRY)fs.writeFileSync(p,next);
 written.add(file);
}
/* খালি হয়ে যাওয়া bucket ফাইলও লিখতে হবে (সব লেখা সূচিতে অন্য ঠিকানায় গেলে) */
if(!DRY){
 const keep=new Set([...byBucket.keys()].map(b=>b+'.json'));
 for(const f of files)if(!keep.has(f)){const p=path.join(TEXTS,f);if(fs.readFileSync(p,'utf8')!=='{}')fs.writeFileSync(p,'{}')}
}
const after=total-removed.size;
if(!DRY)fs.writeFileSync(path.join(TEXTS,'_clean.json'),JSON.stringify({
 at:new Date().toISOString(),before:total,after,removed:removed.size,moved:moved.length,
 dropped:dropped.slice(0,500),movedList:moved.slice(0,500)},null,1)+'\n');
console.log(JSON.stringify({before:total,after,removed:removed.size,renamed:moved.length,buckets:written.size,dry:DRY}));
