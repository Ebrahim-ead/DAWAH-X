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

/* হোমপেজের পট্টি: app.js stats.json দিয়ে সংখ্যাগুলো বসিয়ে দেয়, কিন্তু HTML-এ
   যে সংখ্যাগুলো আগে থেকে লেখা থাকে সেগুলোই ফলব্যাক — JS বন্ধ থাকলে বা stats.json
   না নামলে পাঠক সেটাই দেখেন। সেগুলো হাতে লেখা ছিল (২৪,২০৭ লেখা / ৯,৩৬৫ ভিডিও),
   আর সূচি ২৬,৪৭২ ও ভিডিও ২৯,৪৬৩ হওয়ার পরও পুরোনো সংখ্যাই দেখাচ্ছিল। এখন এই
   স্ক্রিপ্টই সেগুলো লেখে, তাই fallback আর কখনো সত্যটির চেয়ে পুরোনো হয় না। */
const bnDigits='০১২৩৪৫৬৭৮৯';
/* বাংলা সংখ্যা, হাজার আলাদা করা — ঠিক যেভাবে app.js-এর formatCount লেখে
   (Intl.NumberFormat('bn-BD')), নইলে ফলব্যাক আর লাইভ সংখ্যার ছাঁচ আলাদা হতো। */
const bn=n=>new Intl.NumberFormat('bn-BD').format(n).replace(/\d/g,d=>bnDigits[+d]);
const home=path.join(ROOT,'index.html');
let homeHtml=fs.readFileSync(home,'utf8'),homeBefore=homeHtml;
for(const [slot,value] of [['texts',texts],['videos',videos]]){
  if(!Number.isFinite(value)||value<=0)continue;   /* কখনো শূন্য বসিয়ে দেব না */
  const pattern=new RegExp('(<b data-stat="'+slot+'">)[^<]*(</b>)');
  if(!pattern.test(homeHtml)){console.log('সতর্কতা: index.html-এ data-stat="'+slot+'" নেই');continue}
  homeHtml=homeHtml.replace(pattern,'$1'+bn(value)+'$2');
}
if(homeHtml!==homeBefore){fs.writeFileSync(home,homeHtml);console.log('index.html ফলব্যাক সংখ্যা হালনাগাদ: লেখা '+bn(texts)+', ভিডিও '+bn(videos))}
else console.log('index.html ফলব্যাক সংখ্যা অপরিবর্তিত');

/* ---- সূচির ওভারল্যাপ (catalog-overlap.json) --------------------------------
   fatwa.html-এর তালিকা দুটি অংশে আসে: app.js-এর হাতে লেখা FT সারণি, আর
   fatwa-catalog-part-NN.js-এর তৈরি করা ক্যাটালগ। দুটোতে একই লেখা থাকলে «সব»
   চিপে সেটি দুইবার গোনা হতো (২৬,৯৪৪ দেখাত, অথচ অনন্য লেখা ২৬,৪৭২)। app.js
   এখন এই ফাইল পড়ে বাছাইকৃত সারিগুলোর মধ্যে কতগুলো ক্যাটালগেই আছে তা জানে।
   চালান: node tools/build-stats.cjs   (এটা নিজেই লেখে) */
const appSrc=read('app.js');
/* FT-এর মান দুই ধাঁচে লেখা: কখনো `const FT=[…];`, কখনো `const FT=[…].map(...);`
   (পুরোনো সারিগুলো শুধু সংখ্যা, লিংক পরে জোড়া লাগে)। তাই `const FT=` থেকে
   `const FATWA_PARTS=`-এর আগ পর্যন্ত অংশটি পুরোটা চালিয়ে FT নেওয়া হয়। */
const ftStart=appSrc.indexOf('const FT=');
const partsStart=appSrc.indexOf('const FATWA_PARTS=');
const ftEnd=partsStart>ftStart?partsStart:appSrc.indexOf('const QS=');
let FT_ROWS=[];
if(ftStart>=0&&ftEnd>ftStart){
  try{
    /* AI = সাইটের নিজের ঠিকানা; FT-এর পুরোনো সারি এটার সাথে সংখ্যা জোড়া লাগায় */
    const ctx={AI:'https://al-itisam.com/view_question_answer/'};
    const got=vm.runInNewContext(appSrc.slice(ftStart,ftEnd)+'\n;typeof FT==="undefined"?[]:FT',ctx);
    if(Array.isArray(got))FT_ROWS=got;
  }catch(e){FT_ROWS=[];console.log('সতর্কতা: FT সারণি পড়া যায়নি — '+e.message)}
}
const sourceIdOf=u=>{const s=String(u||'');let m;
 m=/\/article_details\/(\d+)/.exec(s);if(m)return 'a'+m[1];
 m=/\/article\/(\d+)\/?$/.exec(s);if(m)return 'a'+m[1];
 m=/\/bn\/posts\/(\d+)(?:\/|$)/.exec(s);if(m)return 'r'+m[1];
 m=/\/show\/[^/]+\/(\d+)\/?$/.exec(s);if(m)return 'r'+m[1];
 m=/\/view_question_answer\/(\d+)/.exec(s);if(m)return 'a'+m[1];
 m=/islamicauthors\.com\/article\/([^/?#]+)$/i.exec(s);if(m)return 'i'+m[1].toLowerCase();
 return ''};
const hostOfLink=u=>{try{return new URL(String(u)).host.toLowerCase().replace(/^www\./,'')}catch(e){return ''}};
const keyOfLink=u=>{const id=sourceIdOf(u);return id?'id:'+hostOfLink(u)+':'+id:'u:'+String(u)};
const catalogKeys=new Set();
for(const rows of Object.values(allParts))for(const r of rows)catalogKeys.add(keyOfLink(r[2]));
const overlap=FT_ROWS.filter(r=>catalogKeys.has(keyOfLink(r[2]))).length;
/* The true distinct figure the library must show: catalogued identities plus the hand-kept
   rows the catalogue does not carry (in practice 0 today — every FT row is already there). */
/* Distinct rows the whole list will hold: every catalogued row counts once even when two
   part files carry it, plus the hand-kept rows no part file has. */
const distinctTotal=new Set([...catalogKeys,...FT_ROWS.map(r=>keyOfLink(r[2]))]).size;
/* গ্রুপভিত্তিক সত্য সংখ্যা — একটি লেখা একটিমাত্র চিপে, ঠিক সেই চিপে যেটি পাঠক
   ছাঁকনি চাপলে দেখেন। বাছাইকৃত (FT) সারির ক্যাটালগ-প্রতিরূপ তার নিজের বিভাগে
   (আকীদা/ইবাদত/পরিবার/লেনদেন) গোনা হয়, কারণ ছাঁকনিতে ওই কপিটি দেখানো হয় না;
   বাকি প্রতিটি অনন্য লেখা ক্যাটালগের নিজের বিভাগে। ফলে চিপ-যোগফল «সব»-এর সমান
   (২৬,৪৭২) — আগে ছিল ২৬,৯৪৪ (৩৯৯ বাছাইকৃত সারি দুইবার + ৭৩টি ভেতরের ডুপ্লিকেট)। */
const catGroupOf=(()=>{try{const m=appSrc.match(/const CAT_GROUPS=\[[\s\S]*?\n\];/);if(!m)return{};const gs=vm.runInNewContext(m[0]+';CAT_GROUPS',{});
 const o={};for(const g of gs)for(const c of g.cats)o[c]=g.into;return o}catch(e){return{}}})();
const groups={},groupSeen=new Set();
const claim=(k,cat)=>{if(groupSeen.has(k))return;groupSeen.add(k);const g=catGroupOf[cat];if(g)groups[g]=(groups[g]||0)+1};
for(const r of FT_ROWS)claim(keyOfLink(r[2]),r[0]);
for(const [cat,rows] of Object.entries(allParts))for(const r of rows)claim(keyOfLink(r[2]),cat);
const overlapFile=path.join(ROOT,'catalog-overlap.json');
const overlapNext=JSON.stringify({base:FT_ROWS.length,alsoInCatalog:overlap,catalogRows:Object.values(allParts).reduce((n,a)=>n+a.length,0),catalogIdentities:catalogKeys.size,distinctTotal,groups})+'\n';
let overlapOld='';try{overlapOld=fs.readFileSync(overlapFile,'utf8')}catch(e){}
if(overlapOld!==overlapNext){fs.writeFileSync(overlapFile,overlapNext);console.log('catalog-overlap.json: '+overlapNext.trim())}
else console.log('catalog-overlap.json অপরিবর্তিত');
