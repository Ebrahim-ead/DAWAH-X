#!/usr/bin/env node
/* DAWAH X — texts/index.json নতুন করে বানানো, texts/ ও এখনকার সূচি থেকেই।

   index.json ঠিক কী বলে: `full` = যে উৎসের সব লেখা সাইটে আছে (host),
   `missing` = সেই উৎসের যে সারির লেখা এখনো আনা যায়নি (key), `keys` = বাকি সব key,
   `alias` = যে সূচি-সারির নিজের key নেই, কিন্তু একই লেখা অন্যঠিকানার key-তে সাইটে আছে।
   app.js এর `localKeyOf()` এই তিনটি দেখে ঠিক করে কার্ড «এখানেই পড়ুন» হবে, না উৎস সাইটে যাবে।

   সমস্যা যেটি এখানে সারানো হয়: index.json কেবল আমদানির সময় লেখা হতো, তাই সূচি (ক্যাটালগ) থেকে
   কোনো সারি সরলে বা ঠিকানা বদলালে পুরোনো key `missing`-এ জমে থাকত — ফলে ওই কার্ডগুলো সাইটের
   পাঠ না পেয়ে উৎস সাইটে চলে যেত। এখন index.json সবসময় এখনকার সত্য থেকে বানানো হয়।

   চালানো: node tools/build-text-index.cjs [--dry] */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.join(__dirname,'..'),TEXTS=path.join(ROOT,'texts');
const DRY=process.argv.includes('--dry');
const HOSTS={ai:'al-itisam.com',at:'at-tahreek.com',ik:'ikhlasbd.com',ra:'www.response-to-anti-islam.com',
 fm:'www.frommuslims.com',ia:'islamicauthors.com',iz:'www.insightzonebd.com'};

const {addrOf}=require('./source-id.cjs');
/* app.js-এর textKey() ও import-texts.cjs-এর keyOfUrl()-এর সাথে হুবহু এক */
const keyOfUrl=u=>{try{u=decodeURI(u)}catch(e){}let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<u.length;i++){const c=u.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}
 h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
 return (4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0')};
const HOST2CODE=Object.fromEntries(Object.entries(HOSTS).map(([k,v])=>[v,k]));
const sourceOf=u=>{try{return HOST2CODE[new URL(u).host]||null}catch(e){return null}};

/* উৎসের নাম ও host — import-texts.cjs-এর SOURCES-এর সাথে এক, কিন্তু cheerio ছাড়াই */

/* ---- সাইটে যা আছে ---- */
const have={},sample={};let n=0;
for(const f of fs.readdirSync(TEXTS)){
 if(!/^[0-9a-f]{3}\.json$/.test(f))continue;
 const o=JSON.parse(fs.readFileSync(path.join(TEXTS,f),'utf8'));
 for(const k in o){n++;(have[o[k].s]=have[o[k].s]||new Set()).add(k);sample[k]=o[k]}
}

/* ---- সূচি যা দেখায় (ক্যাটালগের সারি + app.js-এর নিজের সারি) ---- */
const want={},catalogue=new Map();
/* ক্যাটালগের ঠিকানা ra-এর নতুন ধাঁচে থাকলে সেটি পুরোনো ধাঁচে ফেরানো হয়, তবেই রেকর্ডের key-এর সাথে মেলে */
const add=(u)=>{const a=addrOf(u);const s=sourceOf(a);if(s)(want[s]=want[s]||new Set()).add(keyOfUrl(a))};
const w={};
for(const f of fs.readdirSync(ROOT).filter(f=>/-catalog-part-\d+\.js$/.test(f)).sort()){
 try{new Function('window',fs.readFileSync(path.join(ROOT,f),'utf8'))(w)}catch(e){}
}
for(const g in w)for(const c in (w[g]||{}))for(const r of w[g][c])if(r&&r[2]){
 const a=addrOf(String(r[2])),s=sourceOf(a);
 if(s&&!catalogue.has(keyOfUrl(a)))catalogue.set(keyOfUrl(a),{u:String(r[2]),t:String(r[1]||'')});
 add(String(r[2]));
}

/* ---- একই লেখা, অন্য ঠিকানা ----
   পত্রিকার সূচি কখনো পুরোনো ঠিকানা ধরে রাখে (al-itisam: article_details/N → view_question_answer/N),
   কখনো মাঝপথে কেটে যাওয়া ঠিকানা (frommuslims: /qna/…-ফের বনাম /qna/…-ফের/), আর কখনো নকল লেখার
   কয়েকটি সংস্করণ একই শিরোনামে। এদের প্রত্যেকের জন্য সাইটে লেখাটি আছে — শুধু key মেলে না। তাই
   সূচি-সারির ঠিকানার সাথে একই উৎসের সংরক্ষিত লেখা মিলিয়ে দেখা হয়: আগে একই নম্বর/id, তারপর
   ঠিকানার পথ (একটি অন্যটির শুরু), তারপর শিরোনাম। ঠিক একটি প্রার্থী মিললেই alias লেখা হয় —
   দুইয়ের বেশি মিললে কিছুই ধরা হয় না, ভুল লেখা দেখানোর চেয়ে উৎস সাইটে পাঠানো ভালো। */
/* app.js-এর মতোই: ঠিকানা সরল করা হয়, Unicode NFC-তে আনা হয়, তারপর যতিচিহ্ন বাদ */
const flat=t=>String(t||'').normalize('NFC').replace(/[^\p{L}\p{N}]+/gu,'').toLowerCase();
const dec=u=>{try{return decodeURI(u)}catch(e){return u}};
const pathOf=u=>{try{return dec(new URL(u).pathname).replace(/\/+$/,'')}catch(e){return ''}};
/* উৎসের নিজের সংখ্যা: ঠিকানার শেষ অংশটি কেবল সংখ্যা হলেই (al-itisam /article_details/7418,
   /view_question_answer/7418; ra /show/<slug>/409)। frommuslims-এর /qna/বিবাহ-2 তে সংখ্যাটি
   আইডি নয়, শিরোনামের অংশ — তাই ওখানে এই সংকেত ব্যবহার করা হয় না। */
const numOf=u=>{const m=/\/(\d+)$/.exec(pathOf(u));return m?m[1]:''};
const byTitle=new Map(),byNum=new Map(),byPath=new Map(),byPrefix=new Map();
const put=(map,key,val)=>{if(!map.has(key))map.set(key,[]);map.get(key).push(val)};
for(const s of Object.keys(HOSTS)){
 for(const k of (have[s]||new Set())){
  const u=sample[k];
  put(byTitle,s+'|'+flat(u.t),k);
  const num=numOf(u.u);if(num)put(byNum,s+'|'+num,k);
  const p=pathOf(u.u);if(p){put(byPath,s+'|'+p,k);
   /* কাটা ঠিকানার জন্য: পথের প্রতিটি শুরু (frommuslims /qna/…-ফের বনাম /qna/…-ফের/) */
   for(let i=1;i<p.length;i++)if(p[i]==='/')put(byPrefix,s+'|'+p.slice(0,i),k);
  }
 }
}
const unique=arr=>[...new Set(arr||[])];
const only=arr=>{const u=unique(arr);return u.length===1?u[0]:null};
/* resolve(u, title) → {k,how} | null ; how = ওই সারির key কীভাবে পাওয়া গেল
   সংকেত একটির পর একটি দেখা হয়: উৎসের সংখ্যা → ঠিক পথ → কাটা পথের শুরু → শিরোনাম।
   কোনো সংকেতে একাধিক প্রার্থী মিললে সেটি বাদ পড়ে (ভুল লেখা দেখানোর চেয়ে উৎস সাইটে পাঠানো ভালো)। */
function resolve(u,title){
 const a=addrOf(u),s=sourceOf(a);if(!s)return null;
 const exact=keyOfUrl(a);if((have[s]||new Set()).has(exact))return {k:exact,how:'exact'};
 const num=numOf(a),p=pathOf(a),t=flat(title);
 const steps=[
  [num&&byNum.get(s+'|'+num),'alias-num'],
  [p&&byPath.get(s+'|'+p),'alias'],
  [p&&byPrefix.get(s+'|'+p),'alias-path'],
  [t&&byTitle.get(s+'|'+t),'alias-title'],
 ];
 for(const [cands,how] of steps){const k=only(cands);if(k)return {k,how}}
 if(p&&t){ /* শেষ চেষ্টা: কাটা বা বাড়তি পথের প্রার্থীদের মধ্যে শিরোনাম মেলানো */
  const pref=unique(byPrefix.get(s+'|'+p)||[]).filter(k=>{const st=flat(sample[k].t);return st&&(st.startsWith(t)||t.startsWith(st))});
  const k=only(pref);if(k)return {k,how:'alias-path+title'};
 }
 return null;
}

/* ---- সিদ্ধান্ত ---- */
const idx={v:1,n,full:{},alias:{},missing:[],keys:[]};
const detail={};
for(const s of Object.keys(HOSTS)){
 const h=have[s]||new Set(),wd=want[s]||new Set();
 const miss=[],alias=[];
 for(const k of wd){
  if(h.has(k))continue;
  const r=catalogue.get(k);                       /* সারিটি কোন ঠিকানার, শিরোনাম কী */
  const hit=r?resolve(r.u,r.t):null;
  if(hit&&hit.how!=='exact')alias.push(k+hit.k);   /* k → k2 : সাইটে আছে k2-তে */
  else miss.push(k);
 }
 if(wd.size&&h.size&&miss.length<=wd.size*0.05){
  idx.full[s]=HOSTS[s];idx.missing.push(...miss);if(alias.length)idx.alias[s]=alias.sort();
  detail[s]={stored:h.size,listed:wd.size,alias:alias.length,missing:miss.length};
 }else{
  idx.keys.push(...h);
  detail[s]={stored:h.size,listed:wd.size,alias:alias.length,missing:miss.length,trackedAs:'keys'};
 }
}

/* ---- ডুপ্লিকেট-নথি থেকে হারানো alias -------------------------------
   tools/dedupe-texts.cjs একই লেখার দুই কপি এক করে, আর বাদ পড়া key-টি
   texts/_duplicates.json-এ রেখে দেয়। কিন্তু পুরোনো key-টি কোনো সূচিতে আর নেই —
   তাই পুরোনো বুকমার্ক, শেয়ার করা লিংক ও পুরোনো কার্ড «লেখাটি এখনো যোগ হয়নি»
   দেখাত, যদিও লেখাটি সাইটে অন্য key-তে আছে। ডুপ্লিকেট জোড়াটি আসল alias:
   পুরোনো key → যে key রাখা হয়েছে। যেখানে আগেই অন্য alias আছে সেখানে ছোঁয়া হয় না,
   আর যে `kept` key সাইটে নেই সেটিও বাদ পড়ে (alias মিথ্যে হওয়া চলবে না)। */
try{
 const dup=JSON.parse(fs.readFileSync(path.join(TEXTS,'_duplicates.json'),'utf8'));
 let added=0;
 for(const row of dup){
  const k=row&&row.key,kept=row&&row.kept;
  if(!/^[0-9a-f]{14}$/.test(String(k||''))||!/^[0-9a-f]{14}$/.test(String(kept||'')))continue;
  if(!sample[kept]||String(sample[kept].s)!=='ai')continue;   /* kept লেখাটি সত্যিই আছে */
  const list=idx.alias.ai=idx.alias.ai||[];
  const taken=new Set(list.map(p=>p.slice(0,14)));
  if(taken.has(k)||sample[k])continue;                        /* ইতিমধ্যেই alias/জীবিত */
  list.push(k+kept);added++;
 }
 if(added){idx.alias.ai.sort();console.log('ডুপ্লিকেট থেকে alias যোগ: '+added)}
}catch(e){console.log('সতর্কতা: _duplicates.json পড়া যায়নি — '+e.message)}

idx.missing.sort();
idx.keys=[...new Set(idx.keys)].sort().filter(k=>!idx.missing.includes(k));
const file=path.join(TEXTS,'index.json');
const next=JSON.stringify(idx);
let old='';try{old=fs.readFileSync(file,'utf8')}catch(e){}
if(!DRY&&old!==next)fs.writeFileSync(file,next);
const aliasTotal=()=>Object.values(idx.alias).reduce((a,x)=>a+x.length,0);
console.log(JSON.stringify({n,full:Object.keys(idx.full),alias:aliasTotal(),missing:idx.missing.length,keys:idx.keys.length,changed:old!==next,dry:DRY}));
for(const s in detail)console.log('  '+s+' · সাইটে '+detail[s].stored+' · সূচিতে '+detail[s].listed+
 ' · অন্য key-তে সাইটে আছে '+detail[s].alias+' · আনা বাকি '+detail[s].missing+(detail[s].trackedAs?' (key-তালিকায়)':''));
