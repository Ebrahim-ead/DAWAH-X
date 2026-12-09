/* DAWAH X — সাইটের মোট সংখ্যা (stats.json)।
   হোমপেজের পরিসংখ্যান-পট্টি এই একটি ছোট ফাইল থেকেই সংখ্যা নেয়, তাই সংখ্যা কখনো হাতে লিখতে হয় না।
   চালান: node tools/build-stats.cjs
   ভিডিওর সংখ্যা tools/update-videos.cjs নিজেই হালনাগাদ করে; বাকিগুলো এই স্ক্রিপ্ট। */
'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const ROOT=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(ROOT,p),'utf8');
const count=o=>Object.values(o).reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0);

/* ফতোয়া ও প্রশ্নোত্তর: ক্যাটালগ-ফাইলগুলো (fatwa-catalog-part-NN.js) চালিয়ে গোনা হয় */
const loadCatalog=(prefix,globalName)=>{
  const ctx={window:{}};vm.createContext(ctx);
  fs.readdirSync(ROOT).filter(n=>new RegExp('^'+prefix+'-catalog-part-\\d+\\.js$').test(n)).sort()
    .forEach(n=>vm.runInContext(fs.readFileSync(path.join(ROOT,n),'utf8'),ctx));
  return ctx.window[globalName]||{};
};

/* একটি global-এ সব অংশফাইল একসাথে (fatwa-* ও questions-* দুটোই) */
const loadCatalogPrefixes=(prefixes,globalName)=>{
  const ctx={window:{}};vm.createContext(ctx);
  fs.readdirSync(ROOT).filter(n=>prefixes.some(p=>new RegExp('^'+p+'-catalog-part-\\d+\\.js$').test(n))).sort()
    .forEach(n=>vm.runInContext(fs.readFileSync(path.join(ROOT,n),'utf8'),ctx));
  return ctx.window[globalName]||{};
};

const parse=p=>{try{return JSON.parse(read(p))}catch(e){return null}};

/* দুই ধাঁচের ক্যাটালগই গোনা হয় (fatwa-* ও questions-*), আর একই লেখা দুই ঠিকানায় থাকলে
   (আল-ইতিছামে view_question_answer/N আর article_details/N) একবারই — নইলে পট্টির সংখ্যা
   আর পাঠকের তালিকার সংখ্যা মিলত না। পরিচয়: হোস্ট + উৎসের নিজের আইডি। */
/* NOTE: loadCatalog must read ALL parts files in one context — merging two calls would
   lose every key the first call already set (later scripts overwrite the same global). */
const allParts=loadCatalogPrefixes(['fatwa','questions'],'DAWAH_FATWAS_PARTS');
const idOfRow=u=>{const s=String(u||'');let m;
 m=/\/article_details\/(\d+)/.exec(s);if(m)return 'a'+m[1];
 m=/\/view_question_answer\/(\d+)/.exec(s);if(m)return 'a'+m[1];
 m=/\/article\/(\d+)\/?$/.exec(s);if(m)return 'a'+m[1];
 m=/\/bn\/posts\/(\d+)/.exec(s);if(m)return 'r'+m[1];
 m=/\/show\/[^/]+\/(\d+)\/?$/.exec(s);if(m)return 'r'+m[1];
 return ''};
const hostOfRow=u=>{try{return new URL(String(u)).host.toLowerCase().replace(/^www\./,'')}catch(e){return''}};
let fatwas=0,articles=0;const seenRows=new Set();
for(const rows of Object.values(allParts))for(const r of rows){
 const id=idOfRow(r[2]);const key=id?hostOfRow(r[2])+'|'+id:String(r[2]);
 if(seenRows.has(key))continue;seenRows.add(key);
 if(String(r[0]||'').includes('প্রবন্ধ'))articles++;else fatwas++;
}
/* হোমপেজের পট্টি দুটিই ফতোয়া-সূচির সারি থেকেই দেখায় (questions.html যা দেখায় তার সাথে এক); শূন্য হলে
   পট্টির সংখ্যাটি লুকিয়ে যেত — সূচির নাম থেকে সাবধান হয়ে নয়, একই সূচি থেকেই গোনা হয়। */
const questions=fatwas;

/* বই: পাঠকের তালিকা (islamic-books-catalog.js) থেকেই গোনা — হোমপেজের «৮৫৪টি
   বই» হাতে লেখা ছিল, তালিকা বেড়ে ১১৫০ হওয়ার পরও পুরোনো সংখ্যাই দেখাত। */
const bookCtx={window:{}};vm.createContext(bookCtx);
try{vm.runInContext(read('islamic-books-catalog.js'),bookCtx)}catch(e){}
const bookGroups=Array.isArray(bookCtx.window.ISLAMIC_BOOKS)?bookCtx.window.ISLAMIC_BOOKS:[];
const books=bookGroups.reduce((n,g)=>n+((g.items||[]).length),0);
const bookCollections=bookGroups.length;

const meta=parse('search/meta.json')||{};
const texts=Number(meta.n)||0;
const videos=Number((parse('youtube-videos.json')||[]).length)||0;

const stats={texts,fatwas,articles,questions,videos,books,bookCollections,updated:new Date().toISOString().slice(0,10)};
const out=path.join(ROOT,'stats.json'),next=JSON.stringify(stats)+'\n';
let old='';try{old=fs.readFileSync(out,'utf8')}catch(e){}
if(old===next)console.log('stats.json অপরিবর্তিত');else{fs.writeFileSync(out,next);console.log('stats.json লেখা হয়েছে: '+next.trim())}
