'use strict';
/* হোমপেজের পরিসংখ্যান (stats.json) কখনো পুরোনো সংখ্যা দেখাবে না — এটি তার পরীক্ষা।

   কেন দরকার: ২০২৬-১২-০৯-এ ২,৯৪৩টি নতুন লেখা সাইটে ঢোকার পরও পট্টি «২৪,২০৭» দেখাচ্ছিল,
   কারণ `stats.json` কেবল আমদানি-ওয়ার্কফ্লোতে হালনাগাদ হতো; ভিডিও/লাইভ-স্টেটাসের স্বয়ংক্রিয়
   কমিট সেটি পুরোনো শাখা-কপি থেকে ফিরিয়ে দিয়েছিল, আর কিছুই ধরতে পারেনি। এখানে সংখ্যাগুলো
   স্বাধীনভাবে গোনা হয় (সাইট নিজে যেভাবে গোনে) আর stats.json-এর সাথে মেলানো হয়। */
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

const stats=JSON.parse(read('stats.json'));

/* ---- ১) লেখার সংখ্যা: texts/ নিজেই গোনা হয় (texts/index.json বা search/meta.json নয়) ---- */
let texts=0;
for(const f of fs.readdirSync(path.join(root,'texts'))){
  if(!/^[0-9a-f]{3}\.json$/.test(f))continue;
  texts+=Object.keys(JSON.parse(read(path.join('texts',f)))).length;
}
assert.strictEqual(stats.texts,texts,
  'stats.json বলছে '+stats.texts+'টি লেখা, texts/-এ আছে '+texts+'টি — সাইট পুরোনো সংখ্যা দেখাবে');

/* ---- ২) একই সংখ্যা বাকি দুই জায়গায়ও (পট্টি ও সার্চ দুটোই ঠিক দেখায়) ---- */
assert.strictEqual(JSON.parse(read('texts/index.json')).n,texts,'texts/index.json-এর n ভুল');
assert.strictEqual(JSON.parse(read('search/meta.json')).n,texts,'search/meta.json-এর n ভুল');
const srcIndex=JSON.parse(read('source-index.json'));
const srcTotal=Object.values(srcIndex.sources||{}).reduce((a,x)=>a+(x.count||0),0);
assert.strictEqual(srcTotal,texts,'source-index.json-এর উৎস-সংখ্যার যোগফল লেখার সংখ্যার সাথে মেলে না');

/* ---- ৩) প্রশ্নোত্তর ও প্রবন্ধ: ক্যাটালগের সারি থেকেই, আর কিছুই শূন্য নয় ---- */
const ctx={window:{}};vm.createContext(ctx);
for(const n of fs.readdirSync(root).filter(n=>/^(fatwa|questions)-catalog-part-\d+\.js$/.test(n)).sort())
  vm.runInContext(read(n),ctx);
const parts=ctx.window.DAWAH_FATWAS_PARTS||{};
/* একই লেখা দুই ক্যাটালগ-অংশে (আল-ইতিছামের /view_question_answer/N আর /article_details/N)
   থাকলে একবারই গোনা হয় — stats.json-এর নিয়মও তাই (tools/build-stats.cjs)। */
const idOfR=u=>{const s=String(u||'');let m;
 m=/\/article_details\/(\d+)/.exec(s);if(m)return 'a'+m[1];
 m=/\/view_question_answer\/(\d+)/.exec(s);if(m)return 'a'+m[1];
 m=/\/article\/(\d+)\/?$/.exec(s);if(m)return 'a'+m[1];
 m=/\/bn\/posts\/(\d+)/.exec(s);if(m)return 'r'+m[1];
 m=/\/show\/[^/]+\/(\d+)\/?$/.exec(s);if(m)return 'r'+m[1];
 return ''};
const hostOfR=u=>{try{return new URL(String(u)).host.toLowerCase().replace(/^www\./,'')}catch(e){return''}};
const seenRows=new Set();
let fatwas=0,articles=0;
for(const rows of Object.values(parts))for(const r of rows){
  const id=idOfR(r[2]),key=id?hostOfR(r[2])+'|'+id:String(r[2]);
  if(seenRows.has(key))continue;seenRows.add(key);
  if(String(r[0]||'').includes('প্রবন্ধ'))articles++;else fatwas++;
}
assert.strictEqual(stats.fatwas,fatwas,'stats.json-এর ফতোয়া সংখ্যা ক্যাটালগের সাথে মেলে না');
assert.strictEqual(stats.articles,articles,'stats.json-এর প্রবন্ধ সংখ্যা ক্যাটালগের সাথে মেলে না');
assert(stats.questions>0,'প্রশ্নোত্তরের সংখ্যা শূন্য — হোমপেজের পট্টিতে সংখ্যাটি লুকিয়ে যাবে');
assert.strictEqual(stats.questions,stats.fatwas,'প্রশ্নোত্তর ও ফতোয়া একই সূচি থেকেই গোনা হয়');

/* ---- ৪) ভিডিও ও বই: তালিকা থেকেই ---- */
assert.strictEqual(stats.videos,JSON.parse(read('youtube-videos.json')).length,'stats.json-এর ভিডিও সংখ্যা ভুল');
const bookCtx={window:{}};vm.createContext(bookCtx);
vm.runInContext(read('islamic-books-catalog.js'),bookCtx);
const books=(bookCtx.window.ISLAMIC_BOOKS||[]).reduce((n,g)=>n+((g.items||[]).length),0);
assert.strictEqual(stats.books,books,'stats.json-এর বই সংখ্যা ভুল');

/* ---- ৫) পট্টিতে যে সংখ্যাগুলো দেখানো হয়, সবগুলোই ধনাত্মক ---- */
const strip=[...read('index.html').matchAll(/data-stat="([a-z]+)"/g)].map(m=>m[1]);
assert(strip.length>=2,'হোমপেজে পরিসংখ্যান-পট্টি নেই');
for(const k of new Set(strip))assert(stats[k]>0,
  'পট্টির «'+k+'» সংখ্যাটি '+stats[k]+' — শূন্য/অনুপস্থিত হলে পাঠক ওই ঘরটি খালি দেখেন');

console.log('stats: লেখা, ফতোয়া, প্রশ্নোত্তর, প্রবন্ধ, ভিডিও ও বই — সব সংখ্যা স্বাধীন গোনার সাথে মেলে');
