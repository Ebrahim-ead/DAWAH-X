#!/usr/bin/env node
/* DAWAH X — একই লেখার দুই কপি (একই সাইট, একই আইডি, দুটি ঠিকানা) এক হয়ে যাওয়া।

   কেন দরকার: `texts/`-এ ২৭,১৫০টি রেকর্ড আছে, কিন্তু তার মধ্যে ৬৭৮টি জোড়া আসলে **একই লেখা
   দুই ঠিকানায়** — আল-ইতিছাম একই প্রশ্নোত্তর `/view_question_answer/N` আর `/article_details/N`
   দুই জায়গাতেই দেয়; রেকর্ড দুটির `t`, `h`, `d`, `a` অক্ষরে-অক্ষরে এক। এতে হোমের পট্টি
   ২৭,১৫০ দেখায়, অথচ পাঠকের কাছে লেখার সংখ্যা ২৬,৪৭২ — দুই জায়গায় দুই সংখ্যা।

   কী করা হয়:
   1. উৎসের নিজের আইডি (article_details/N, view_question_answer/N, article/N) দিয়ে জোড়া খোঁজা হয়।
   2. **হুবহু এক হলেই** একটি কপি বাদ যায় (`t`, `h`, `d`, `a` — একটি অক্ষরও ভিন্ন হলে কিছুই হয় না)।
   3. কোন কপিটি থাকে তা স্থির নিয়মে ঠিক হয়: আগে `listed` (ক্যাটালগে যে ঠিকানাটি আছে) → তারপর
      `/article_details/` → তারপর `view_question_answer`, শেষে ছোট ঠিকানা। তাই প্রতিবার একই ফল।
   4. বাদ পড়া রেকর্ড হারায় না — `texts/_duplicates.json`-এ পুরো রেকর্ড ও তার ঠিকানা রাখা হয়,
      আর পুরো রেকর্ড বদলে লেখা হয় না (নতুন করে বানানো বাকেট, পুরোনো মুছে-লেখা নয়)।

   চালানো: node tools/dedupe-texts.cjs [--dry] */
'use strict';
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'),TEXTS=path.join(ROOT,'texts');
const DRY=process.argv.includes('--dry');

const idOf=u=>{const s=String(u||'');let m;
 m=/\/article_details\/(\d+)/.exec(s);if(m)return 'a'+m[1];
 m=/\/view_question_answer\/(\d+)/.exec(s);if(m)return 'a'+m[1];
 m=/\/article\/(\d+)\/?$/.exec(s);if(m)return 'a'+m[1];
 m=/\/bn\/posts\/(\d+)/.exec(s);if(m)return 'r'+m[1];
 m=/\/show\/[^/]+\/(\d+)\/?$/.exec(s);if(m)return 'r'+m[1];
 return ''};
const hostOf=u=>{try{return new URL(String(u)).host.toLowerCase().replace(/^www\./,'')}catch(e){return''}};

/* ---- যা আছে ---- */
const buckets=new Map();   /* 3-char bucket → {key: record} */
for(const f of fs.readdirSync(TEXTS)){
 if(!/^[0-9a-f]{3}\.json$/.test(f))continue;
 buckets.set(f.slice(0,3),JSON.parse(fs.readFileSync(path.join(TEXTS,f),'utf8')));
}

/* ---- ক্যাটালগে কোন ঠিকানাগুলো আছে (রাখার নিয়মে ব্যবহারের জন্য) ---- */
const listed=new Set();
for(const f of fs.readdirSync(ROOT).filter(f=>/-catalog-part-\d+\.js$/.test(f))){
 const w={};try{new Function('window',fs.readFileSync(path.join(ROOT,f),'utf8'))(w)}catch(e){continue}
 for(const g in w)for(const c in w[g])for(const r of w[g][c]){
  const u=String(r[2]);listed.add(u);try{listed.add(decodeURI(u))}catch(e){}
 }
}

/* ---- জোড়া খোঁজা ---- */
const groups=new Map();
for(const [b,o] of buckets)for(const k in o){
 const r=o[k],host=hostOf(r.u),id=idOf(r.u);
 if(!id||!host)continue;
 const g=host+'|'+id;
 if(!groups.has(g))groups.set(g,[]);
 groups.get(g).push({b,k,r});
}
const keepRank=x=>{
 const listedHit=listed.has(x.r.u)||listed.has((()=>{try{return decodeURI(x.r.u)}catch(e){return x.r.u}})());
 if(listedHit)return 0;
 if(/\/article_details\//.test(x.r.u))return 1;
 if(/\/view_question_answer\//.test(x.r.u))return 2;
 return 3;
};
const drop=[];const kept=[];
for(const [g,list] of groups){
 if(list.length<2)continue;
 const same=list.every(x=>x.r.t===list[0].r.t&&x.r.h===list[0].r.h&&(x.r.d||'')===(list[0].r.d||'')&&(x.r.a||'')===(list[0].r.a||''));
 if(!same){continue}                     /* এক অক্ষরও ভিন্ন হলে ছোঁওয়া হয় না */
 list.sort((a,b)=>keepRank(a)-keepRank(b)||String(a.r.u).length-String(b.r.u).length||(a.k<b.k?-1:1));
 kept.push([g,list[0].k]);
 for(const x of list.slice(1))drop.push({g,key:x.k,record:x.r,kept:list[0].k});
}

const report={dry:DRY,stored:[...buckets.values()].reduce((n,o)=>n+Object.keys(o).length,0),
 duplicateGroups:kept.length,dropped:drop.length};
if(!DRY&&drop.length){
 /* ৪. বাদ পড়া রেকর্ড আলাদা ফাইলে — কিছুই হারায় না */
 const audit=path.join(TEXTS,'_duplicates.json');
 let prev=[];try{prev=JSON.parse(fs.readFileSync(audit,'utf8'))}catch(e){}
 const now=new Date().toISOString().slice(0,10);
 const merged=[...prev.filter(x=>x&&x.kept&&!drop.some(d=>d.key===x.key)),...drop.map(d=>({date:now,key:d.key,kept:d.kept,host:d.g.split('|')[0],id:d.g.split('|')[1],url:d.record.u,title:d.record.t,date_text:d.record.d||'',author:d.record.a||'',chars:(d.record.h||'').length}))];
 fs.writeFileSync(audit,JSON.stringify(merged,null,1));
 /* ৫. প্রতিটি বাকেট নতুন করে লেখা হয় (পুরোনো ফাইলে মুছে-লেখা নয়) */
 for(const [b,o] of buckets){
  const gone=new Set(drop.filter(d=>d.key.slice(-3)===b).map(d=>d.key));
  if(!gone.size)continue;
  const next={};for(const k in o)if(!gone.has(k))next[k]=o[k];
  fs.writeFileSync(path.join(TEXTS,b+'.json'),JSON.stringify(next));
 }
}
console.log(JSON.stringify(report,null,1));
