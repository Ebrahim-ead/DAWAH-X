#!/usr/bin/env node
/* DAWAH X — আমদানির পরে সাফাই: একই লেখা দুই ঠিকানায় (যেমন al-itisam.com-এর
   /view_question_answer/6392 ও /article_details/6392) এলে একটিই রাখা হয়।
   প্রথমে থাকা (আগের) রেকর্ডটি থাকে, নতুনটি বাদ যায়; রিপোর্ট texts/_clean.json-এ।
   চালানো: node tools/clean-import.cjs [--dry] */
'use strict';
const fs=require('fs'),path=require('path');
const TEXTS=path.join(__dirname,'..','texts');
const DRY=process.argv.includes('--dry');
const bodyLen=h=>String(h||'').replace(/<[^>]+>/g,'').replace(/&[a-z]+;|\s+/g,'').length;
/* উৎস যেসব সাইটে একই লেখা দুই ঠিকানায় থাকে (al-itisam: /view_question_answer/N ও
   /article_details/N; response-to-anti-islam: /show/<slug>/N ও /bn/posts/N/<slug>) */
const DUPES_SITES=new Set(['ai','ra']);
/* একই সংখ্যা = একই লেখা, যদি শিরোনামও মেলে (বন্ধনী/যতিচিহ্ন বাদ দিয়ে) */
const titleKey=t=>String(t||'').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu,'').toLowerCase().slice(0,60);
const idOf=u=>{const m=/(\d+)\/?$/.exec(String(u||'').replace(/[?#].*$/,''));return m?m[1]:''};

const files=fs.readdirSync(TEXTS).filter(f=>/^[0-9a-f]{3}\.json$/.test(f));
const buckets=new Map();let total=0;
for(const f of files){const d=JSON.parse(fs.readFileSync(path.join(TEXTS,f),'utf8'));buckets.set(f,{data:d,dirty:false,file:f});
 for(const k in d){d[k].__f=f;d[k].__k=k;total++}}

/* দল: উৎস + সংখ্যা */
const groups=new Map();
for(const [,b] of buckets)for(const k in b.data){const r=b.data[k];const id=idOf(r.u);if(!id)continue;
 const g=r.s+':'+id;(groups.get(g)||groups.set(g,[]).get(g)).push(r)}

let removed=0;const dropped=[];
for(const [g,list] of groups){
 if(list.length<2)continue;
 if(!DUPES_SITES.has(g.split(':')[0]))continue;
 /* শিরোনাম মিলছে না — দুটি আলাদা লেখা, হাত দিই না */
 const same=list.filter(r=>titleKey(r.t)===titleKey(list[0].t));
 if(same.length<2)continue;
 /* সবচেয়ে বড় লেখাটি রাখা হয়; সমান হলে আগে থাকা (bucket-ক্রমে প্রথম) */
 same.sort((a,b)=>bodyLen(b.h)-bodyLen(a.h));
 for(const r of same.slice(1)){delete buckets.get(r.__f).data[r.__k];buckets.get(r.__f).dirty=true;removed++;dropped.push({u:r.u,s:r.s,kept:same[0].u,title:r.t.slice(0,70)});}
}
/* __f/__k শুধু হিসাবের জন্য; ফাইলে লেখার আগে সরানো হয় */
const plain=b=>{const o={};for(const k in b.data){const r={...b.data[k]};delete r.__f;delete r.__k;o[k]=r}return o};
if(!DRY)for(const [,b] of buckets)if(b.dirty)fs.writeFileSync(path.join(TEXTS,b.file),JSON.stringify(plain(b)));
fs.writeFileSync(path.join(TEXTS,'_clean.json'),JSON.stringify({at:new Date().toISOString(),before:total,after:total-removed,removed,dropped:dropped.slice(0,500)},null,1)+'\n');
console.log(JSON.stringify({before:total,after:total-removed,removed,dry:DRY}));

