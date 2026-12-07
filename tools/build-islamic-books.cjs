#!/usr/bin/env node
'use strict';
// ইসলামিক বই পাতা বানায় — দুই উৎস একসাথে:
//   ১. tools/islamic-books-source.json (তাওহীদ লাইব্রেরী ফ্লিপবুক, সরাসরি PDF — নিজের রিডারে পড়া যায়)
//   ২. books-source/islamicboisomahar/*.tsv (islamicboisomahar.in-এর ১৫টি ক্যাটাগরি পাতা, Google Drive)
// Drive ফাইলে ব্রাউজার থেকে সরাসরি PDF আনা যায় না (CORS/ভাইরাস-স্ক্যান পর্দা), তাই সেগুলোর
// পাঠ দুই ধাপে: সাইটে গুছানো পাতা (নাম, লেখক, উৎস, ডাউনলোড) + Drive-এর নিজের প্রিভিউ (iframe)।
const fs=require('node:fs'),path=require('node:path');
const {SITE,fromQuestions,esc}=require('./page-template.cjs');
const ROOT=path.join(__dirname,'..');

const names={bidaya:'আল বিদায়া ওয়ান নিহায়া',ibnkathir:'তাফসীর ইবনে কাসীর',zilal:'তাফসীর ফি যিলালিল কুরআন',usmani:'তাফসীরে উসমানী',jalalain:'তাফসীরে জালাইলাইন',maarif:'তাফসীরে মারেফুল কুরআন',tawjih:'তাফসীরে তাওযীহুল কুরআন',tabari:'তাফসীরে তাবারী',mazhari:'তাফসীরে মাযহারী',ahmad:'মুসনাদে আহমদ'};
const labels={bidaya:'ইতিহাস',ahmad:'হাদিস'};

/* ---------- ১. তাওহীদ লাইব্রেরী (একই উৎস, ফ্লিপবুক) ---------- */
const tauhid=JSON.parse(fs.readFileSync(path.join(ROOT,'tools/islamic-books-source.json'),'utf8'));
if(tauhid.errors.length||tauhid.categories.length!==10)throw Error('Source inventory is incomplete');

/* ---------- ২. ইসলামিক বই সমাহার (Drive) ---------- */
const DRIVE_DIR=path.join(ROOT,'books-source/islamicboisomahar');
const DRIVE_HOST='https://www.islamicboisomahar.in';
const SITES=[
 {file:'al-quran-and-tafsir-books',id:'ibquran',prefix:'q',name:'আল কুরআন ও তাফসীর',kind:'তাফসীর',total:209},
 {file:'bangla-hadith-books',id:'ibhadith',prefix:'h',name:'হাদিস গ্রন্থসমূহ',kind:'হাদিস',total:196},
 {file:'dr-abu-bakar-muhammad-jakariya-books',id:'ibzakaria',prefix:'zk',name:'আবু বকর মুহাম্মাদ যাকারিয়া',kind:'আকীদা ও ফিকহ',total:7},
 {file:'abdur-razzak-bin-yousuf-books',id:'ibrazzak',prefix:'rz',name:'আব্দুর রাজ্জাক বিন ইউসুফ',kind:'আকীদা ও ফিকহ',total:11},
 {file:'abdul-aziz-bin-abdullah-bin-baz-books',id:'ibbinbaz',prefix:'bz',name:'আব্দুল আযীয বিন বায',kind:'আকীদা ও ফিকহ',total:30},
 {file:'abdul-hamid-faiji-al-madani-books',id:'ibfaizi',prefix:'fz',name:'আবদুল হামীদ ফাইযী আল মাদানী',kind:'আদব ও জীবনযাপন',total:115},
 {file:'muhammad-asadullah-al-galib-books',id:'ibgalib',prefix:'gl',name:'ড. আসাদুল্লাহ আল-গালিব',kind:'আকীদা ও ফিকহ',total:22},
 {file:'dr-khondoker-abdullah-jahangir-books',id:'ibjahangir',prefix:'jh',name:'ড. খোন্দকার আব্দুল্লাহ জাহাঙ্গীর',kind:'আকীদা ও ফিকহ',total:22},
 {file:'dr-zakir-naik-books',id:'ibzakir',prefix:'zn',name:'ড. জাকির নায়েক',kind:'তুলনামূলক ধর্ম',total:49},
 {file:'dr-zakir-naik-english-books',id:'ibzakiren',prefix:'zne',name:'Dr. Zakir Naik (English)',kind:'তুলনামূলক ধর্ম',total:7,lang:'en'},
 {file:'muzaffor-bin-muhsin-books',id:'ibmuzaffor',prefix:'mz',name:'মুযাফফর বিন মুহসিন',kind:'হাদিস',total:13},
 {file:'muhammad-nasiruddin-al-albani-books',id:'ibalbani',prefix:'al',name:'মুহাম্মাদ নাসিরুদ্দীন আল-আলবানী',kind:'হাদিস',total:18},
 {file:'mohammad-bin-saleh-al-uthaimin-books',id:'ibuthaimin',prefix:'um',name:'মুহাম্মাদ বিন সালেহ আল-উসাইমীন',kind:'আকীদা ও ফিকহ',total:42},
 {file:'imam-ibn-taymiyyah-books',id:'ibtaymiyyah',prefix:'tm',name:'ইমাম ইবনে তাইমিয়া',kind:'আকীদা ও ফিকহ',total:11},
 {file:'saleh-al-fawzan-books',id:'ibfawzan',prefix:'fw',name:'ড. সালেহ ইবন ফাওযান',kind:'আকীদা ও ফিকহ',total:11}
];

const DRIVE_ID=/^[A-Za-z0-9_-]{20,}$/;
const BLOG_LINK=/^https:\/\/(?:www\.)?islamicboisomahar\.(?:in|blogspot\.com)\//;
function urlOf(value,slug){
 if(DRIVE_ID.test(value))return 'https://drive.google.com/file/d/'+value+'/view';
 if(!BLOG_LINK.test(value))throw Error('Unexpected book link in '+slug+': '+value);
 return value;
}
const seen=new Set();
const driveGroups=SITES.map(site=>{
 const file=path.join(DRIVE_DIR,site.file+'.tsv');
 if(!fs.existsSync(file))throw Error('Missing source file '+site.file+'.tsv');
 const rows=fs.readFileSync(file,'utf8').split('\n').filter(line=>line.trim()!==''&&line.includes('\t'));
 if(rows.length!==site.total)throw Error(site.file+' expected '+site.total+' rows, got '+rows.length);
 const ids=new Set();
 const items=rows.map((row,i)=>{
  const [group,title,author,drive,link]=row.split('\t');
  if(!title||!(drive||link))throw Error('Bad row in '+site.file+': '+row);
  const id=site.prefix+i;
  if(ids.has(id))throw Error('Repeated id '+id);
  ids.add(id);
  const out={id,name:title};
  if(author)out.writer=author;
  if(group)out.imprint=group;
  const target=(drive||link||'').trim();   // শেষ কলামে হয় Drive আইডি, হয় ব্লগের নিজের ঠিকানা
  const url=urlOf(target,site.file);
  if(DRIVE_ID.test(target))out.drive=target;else out.link=url;
  return out;
 });
 const driveIds=items.map(x=>x.drive).filter(Boolean);
 return {id:site.id,name:site.name,kind:site.kind,source:DRIVE_HOST+'/'+site.file+'/',lang:site.lang||'bn',reader:'drive',
  counts:{items:items.length,drive:driveIds.length,uniqueDrive:new Set(driveIds).size,blog:items.length-driveIds.length},items};
});

/* ---------- ২খ. ইসলামহাউস (islamhouse.com) — PDF সরাসরি, নিজের পাঠকে পড়া যায় ---------- */
// উৎসের TSV: প্রকাশক ⇥ শিরোনাম ⇥ বইয়ের লেখকেরা ⇥ এই লেখকের ভূমিকা ⇥ PDF ⇥ উৎস-পাতা
// ভূমিকা আলাদা রাখা হয় (লেখা/অনুবাদ/সম্পাদনা); islamhouse-এর সার্ভার CORS ও Range দেয়,
// তাই সাইটের নিজের PDF.js পাঠকই সেখান থেকে পড়ে — কিছু এখানে কপি হয় না।
const IH_DIR=path.join(ROOT,'books-source/islamhouse');
const IH_PDF=/^https:\/\/d1\.islamhouse\.com\/data\/[^"'\s]+\.pdf$/i;
const IH_SOURCE=/^https:\/\/islamhouse\.com\/bn\/books\/\d+\/$/;
const IH_SITES=[
 {file:'mohammad-manzure-elahi',id:'ihmanzure',prefix:'me',name:'ড. মোহাম্মদ মানজুরে ইলাহী',kind:'আকীদা ও ফিকহ',source:'https://islamhouse.com/bn/author/60077/books/bn/1',total:46}
];
const ROLE_LABEL={author:'লেখা',translator:'অনুবাদ',reviewer:'সম্পাদনা'};
const islamhouseGroups=IH_SITES.map(site=>{
 const file=path.join(IH_DIR,site.file+'.tsv');
 if(!fs.existsSync(file))throw Error('Missing islamhouse source file '+site.file+'.tsv');
 const rows=fs.readFileSync(file,'utf8').split('\n').filter(line=>line.trim()!==''&&line.includes('\t'));
 if(rows.length!==site.total)throw Error('islamhouse/'+site.file+' expected '+site.total+' rows, got '+rows.length);
 const ids=new Set();
 const items=rows.map((row,i)=>{
  const cells=row.split('\t');
  if(cells.length!==6)throw Error('Bad islamhouse row in '+site.file+': '+row);
  const [imprint,title,writer,role,pdf,source]=cells;
  if(!title||!role||!IH_PDF.test(pdf)||!IH_SOURCE.test(source))throw Error('Invalid islamhouse row in '+site.file+': '+row);
  if(!ROLE_LABEL[role])throw Error('Unknown role '+role+' in '+site.file);
  const id=site.prefix+i;
  if(ids.has(id))throw Error('Repeated id '+id);ids.add(id);
  const out={id,name:title,writer,role,roleLabel:ROLE_LABEL[role],pdf,download:pdf,page:source};
  if(imprint)out.imprint=imprint;
  return out;
 });
 return {id:site.id,name:site.name,kind:site.kind,source:site.source,lang:'bn',reader:'pdf',host:'islamhouse',
  counts:{items:items.length,author:items.filter(x=>x.role==='author').length,translator:items.filter(x=>x.role==='translator').length,reviewer:items.filter(x=>x.role==='reviewer').length},
  items};
});

/* ---------- ২গ. ইসলামহাউসের বই-তালিকা (৫৬২টি) থেকে সাইটের লেখকদের বাকি বই ----------
   ইসলামহাউসের লেখক-বই-তালিকা (API) এই বইগুলো দেয় না — সেগুলো সাইটের পুরো বই-তালিকা
   (/bn/books/bn/1) থেকে নেওয়া। যেগুলো আগে থেকেই সাইটে ছিল সেগুলো বাদ (শিরোনাম/PDF
   মিলিয়ে), তাই একই বই দুইবার আসে না। উৎসের ফাইল books-source/islamhouse/catalog/। */
const IH_CATALOG=[
 // target: এই লেখকের বিদ্যমান সংগ্রহ (এক লেখক = এক সংগ্রহ); নতুন বই সেখানেই যোগ হয়
 {file:'zakaria',id:'ihzakaria',prefix:'ihzk',target:'ibzakaria',total:172},
 {file:'manzure',id:'ihmanzure2',prefix:'ihmz',target:'',total:0},
 {file:'uthaimin',id:'ihuthaimin',prefix:'ihum',target:'ibuthaimin',total:27},
 {file:'binbaz',id:'ihbinbaz',prefix:'ihbz',target:'ibbinbaz',total:25},
 {file:'faizi',id:'ihfaizi',prefix:'ihfz',target:'ibfaizi',total:9},
 {file:'fawzan',id:'ihfawzan',prefix:'ihfw',target:'ibfawzan',total:3},
 {file:'albani',id:'ihalbani',prefix:'ihal',target:'ibalbani',total:1},
 {file:'jahangir',id:'ihjahangir',prefix:'ihjh',target:'ibjahangir',total:5}
];
/* শিরোনাম-তুলনার চাবি: একই নামে দুটি সারি এলে সেটি একবারই রাখা হয় (নকল এড়াতে) */
const catalogTitleKey=value=>String(value||'').replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
 .replace(/[ًٌٍَُِّْـ\u09BC\u09CD]/g,'').replace(/য়/g,'য').replace(/ড়/g,'ড').replace(/ঢ়/g,'ঢ')
 .replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
const catalogTitles=new Set(), skippedCatalogTitles=[];
/* প্রতিটি সারি পড়া হয় আলাদা করে; এরপর সেগুলো ওই লেখকের **বিদ্যমান** সংগ্রহেই যোগ হয় —
   এক লেখকের দুটি আলাদা সংগ্রহ থাকবে না (আগে সারিটা আলাদা কার্ড হয়ে দেখা যাচ্ছিল)। */
const catalogExtras=IH_CATALOG.filter(site=>site.total>0).map(site=>{
 const file=path.join(IH_DIR,'catalog',site.file+'.tsv');
 if(!fs.existsSync(file))throw Error('Missing islamhouse catalogue file '+site.file+'.tsv');
 const rows=fs.readFileSync(file,'utf8').split('\n').filter(line=>line.trim()!==''&&line.includes('\t'));
 if(rows.length!==site.total)throw Error('islamhouse/catalog/'+site.file+' expected '+site.total+' rows, got '+rows.length);
 const ids=new Set();
 const items=[];
 rows.forEach((row,i)=>{
  const cells=row.split('\t');
  if(cells.length!==6)throw Error('Bad islamhouse catalogue row in '+site.file+': '+row);
  const [imprint,title,writer,role,pdf,source]=cells;
  if(!title||!role||!ROLE_LABEL[role]||!IH_PDF.test(pdf)||!IH_SOURCE.test(source))throw Error('Invalid islamhouse catalogue row in '+site.file+': '+row);
  /* ইসলামহাউসে একই শিরোনামে একাধিক ফাইল আছে (যেমন «বৈধ ও অবৈধ অসীলা» দুটি আলাদা PDF)।
     পাঠকের কাছে ওগুলো একই বই — তাই একবারই রাখা হয়; বাকিগুলো লুকানো নয়, হিসাবে লেখা থাকে। */
  const key=catalogTitleKey(title);
  if(catalogTitles.has(key)){skippedCatalogTitles.push({file:site.file,title,pdf});return;}
  catalogTitles.add(key);
  const id=site.prefix+i;
  if(ids.has(id))throw Error('Repeated id '+id);ids.add(id);
  const out={id,name:title,writer,role,roleLabel:ROLE_LABEL[role],pdf,download:pdf,page:source};
  if(imprint)out.imprint=imprint;
  items.push(out);
 });
 return {file:site.file,target:site.target,id:site.id,items};
});


/* ---------- ৩. তাওহীদ সংগ্রহ ---------- */
// (উপরের ক্যাটালগ-ব্লক এখানেই সংজ্ঞায়িত সংগ্রহগুলো খুঁজে পায় — নিচে দেখুন)
const tauhidGroups=tauhid.categories.map(group=>{
 if(!names[group.id]||group.items.length!==group.expected)throw Error('Unexpected category '+group.id);
 return {id:group.id,name:names[group.id],kind:labels[group.id]||'তাফসীর',source:'https://book.tauhiderdak.com/r3d_category',lang:'bn',reader:'pdf',
  items:group.items.map(item=>{
   const page=new URL(item.page),pdf=new URL(item.pdf),id=page.pathname.split('/').filter(Boolean).pop();
   if(page.origin!=='https://book.tauhiderdak.com'||!page.pathname.startsWith('/flipbook/')||pdf.origin!==page.origin||!pdf.pathname.startsWith('/wp-content/uploads/')||!pdf.pathname.toLowerCase().endsWith('.pdf')||!id||seen.has(id))throw Error('Invalid or repeated source URL');
   seen.add(id);
   return {id,name:item.name,page:item.page,pdf:item.pdf,download:item.pdf};
  })}
});

/* ---------- ৩খ. ইসলামহাউসের বই যুক্ত করা — লেখকের নিজের সংগ্রেহেই ----------
   target: যে সংগ্রহে নতুন বইগুলো বসবে (ওই লেখকের একমাত্র সংগ্রহ), অথবা নতুন সংগ্রহ।
   reader:'drive' হলে Drive-এর বই আগে, islamhouse-এর PDF পরে — দুটোই এক তালিকায়। */
const groupsById=new Map(tauhidGroups.concat(driveGroups,islamhouseGroups).map(group=>[group.id,group]));
const IH_MERGE=IH_CATALOG.filter(site=>site.total>0);
for(const merge of catalogExtras){
 const host=groupsById.get(merge.target);
 if(!host)throw Error('islamhouse catalogue collection not found: '+merge.target);
 if(host.items.some(x=>x.pdf))throw Error('islamhouse catalogue can only merge into a Drive collection: '+merge.target);
 host.items=host.items.concat(merge.items);
 host.mixed=true;host.ihSource='https://islamhouse.com/bn/books/bn/1';host.ihCount=merge.items.length;
}
/* যাচাই: প্রতিটি লেখকের ঠিক একটি সংগ্রহ, আর প্রতিটি ইসলামহাউস-সারি ঠিক একবার কোথাও আছে */
const hostChecks=IH_MERGE.map(site=>{
 const host=groupsById.get(site.target);
 if(!host||!host.ihCount)throw Error('islamhouse merge failed: '+site.target);
 if(host.items.filter(x=>x.pdf).length!==host.ihCount)throw Error('islamhouse rows lost in '+site.target);
 return {id:host.id,items:host.items.length,ih:host.ihCount};
});
const duplicateNames=Object.entries(tauhidGroups.concat(driveGroups,islamhouseGroups).reduce((map,group)=>{(map[group.name]=map[group.name]||[]).push(group.id);return map;},{})).filter(([,ids])=>ids.length>1);
if(duplicateNames.length)throw Error('same author has two collections: '+duplicateNames.map(([name,ids])=>name+' ('+ids.join(', ')+')').join('; '));
const catalog=tauhidGroups.concat(driveGroups,islamhouseGroups);
const totals=catalog.reduce((sum,group)=>({groups:sum.groups+1,items:sum.items+group.items.length,drive:sum.drive+group.items.filter(x=>x.drive).length}),{groups:0,items:0,drive:0});
const BENGALI_NUMBERS='০১২৩৪৫৬৭৮৯';
const bn=value=>String(value).replace(/\d/g,d=>BENGALI_NUMBERS[Number(d)]);

fs.writeFileSync(path.join(ROOT,'islamic-books-catalog.js'),'/* Source inventory: tools/islamic-books-source.json + books-source/islamicboisomahar/*.tsv; run node tools/build-islamic-books.cjs */\nwindow.ISLAMIC_BOOKS='+JSON.stringify(catalog)+';\n');

/* ---------- ৪. পাতা ---------- */
const kinds=[...new Set(catalog.map(group=>group.kind))];
const cards=catalog.map((g,i)=>`<article class="books-card" data-group="${esc(g.id)}" data-kind="${esc(g.kind)}">
 <a class="books-card-main" href="islamic-book-collection.html?collection=${esc(g.id)}">
  <span class="books-card-cover cover-${i%5}" aria-hidden="true"><span class="cover-ornament">✦</span><span class="cover-lines"></span><span class="cover-bottom">DAWAH X</span></span>
  <span class="books-card-copy"><span class="books-category">${esc(g.kind)}</span><h3>${esc(g.name)}</h3><span class="books-card-meta">${bn(g.items.length)}টি বই / খণ্ড</span><span class="books-card-action">বইগুলো দেখুন <span aria-hidden="true">↗</span></span></span>
 </a><div class="books-match-list" hidden></div></article>`).join('\n');
const filters=kinds.map(kind=>`<button class="books-filter" type="button" data-filter="${esc(kind)}" aria-pressed="false">${esc(kind)}</button>`).join('');
const catalogSection=`<section id="books" class="books-section"><div class="wrap books-wrap" data-books-page="catalog">
 <div class="books-hero"><div class="books-hero-content"><span class="books-eyebrow"><span></span> DAWAH X লাইব্রেরি</span><h1>জ্ঞান অন্বেষণে<br><em>বইয়ের সাথে</em></h1><p>তাফসীর, হাদিস, আকীদা ও লেখকভিত্তিক সংগ্রহ — সব এক জায়গায়। পছন্দের বই ডাউনলোড করুন বা এখানেই পড়ুন।</p><a class="books-hero-link" href="#books-library">বইয়ের সংগ্রহ দেখুন <span aria-hidden="true">↓</span></a><div class="books-hero-stats"><span><b>${bn(totals.groups)}</b><small>টি সংগ্রহ</small></span><span><b>${bn(totals.items)}</b><small>টি বই / খণ্ড</small></span><span><b>PDF</b><small>ডাউনলোড ও পাঠ</small></span></div></div></div>
 <div class="books-source-notice"><span aria-hidden="true">ⓘ</span><p>সব ফাইল মূল উৎস (তাওহীদ লাইব্রেরী, ইসলামিক বই সমাহার ও ইসলামহাউস)-এ আছে; এই সাইটে সংরক্ষিত নয়। বইয়ের লেখক, অনুবাদক ও প্রকাশকের কৃতিত্ব তাঁদেরই। <a href="credits-books.html">উৎস ও সীমাবদ্ধতা ↗</a></p></div>
 <div id="books-resume" class="books-resume" hidden><span class="books-resume-icon" aria-hidden="true">↗</span><div><small>সর্বশেষ পড়েছেন</small><strong id="books-resume-title"></strong><span id="books-resume-page"></span></div><a id="books-resume-link" class="books-button" href="islamic-books.html">পড়া চালিয়ে যান →</a></div>
 <section id="books-saved" class="books-saved" hidden aria-labelledby="books-saved-title"><h2 id="books-saved-title">★ সংরক্ষিত বইয়ের পৃষ্ঠা</h2><p>এই ব্রাউজারে রাখা বুকমার্ক; ডিভাইস বদলালে পাওয়া যাবে না।</p><div id="books-saved-list"></div></section>
 <div class="books-library-head" id="books-library"><div><span class="books-kicker">আপনার বইয়ের তাক</span><h2>সংগ্রহ থেকে বেছে নিন</h2><p>একটি সংগ্রহ নির্বাচন করে ভেতরের বইগুলো দেখুন।</p></div><div class="books-total"><b>${bn(totals.groups)}</b><span>টি সংগ্রহ</span></div></div>
 <div class="books-search-panel"><div class="books-search-field"><label for="books-search">বই বা খণ্ড খুঁজুন</label><div class="books-input-wrap"><span aria-hidden="true">⌕</span><input id="books-search" type="search" placeholder="বই, লেখক বা খণ্ডের নাম লিখুন…" autocomplete="off"/></div></div><div class="books-filters" aria-label="বইয়ের ধরন"><button class="books-filter active" type="button" data-filter="all" aria-pressed="true">সব বই</button>${filters}</div><p id="books-count" aria-live="polite">${bn(totals.groups)}টি সংগ্রহ · ${bn(totals.items)}টি বই / খণ্ড</p></div>
 <div id="books-catalog" class="books-catalog">${cards}</div><p id="books-empty" class="books-empty" hidden>কিছু পাওয়া যায়নি। অন্য নাম বা ধরন দিয়ে খুঁজুন।</p>
 <noscript><p class="books-help">নাম দিয়ে খোঁজা ও বইয়ের পাঠক চালাতে জাভাস্ক্রিপ্ট প্রয়োজন। <a href="https://www.islamicboisomahar.in/al-quran-and-tafsir-books/">মূল তালিকা দেখুন ↗</a></p></noscript>
</div></section>`;
const collectionSection=`<section id="books" class="books-section"><div class="wrap books-wrap" data-books-page="collection">
 <nav class="books-breadcrumb" aria-label="পথনির্দেশ"><a href="islamic-books.html">ইসলামিক বই</a><span aria-hidden="true">/</span><span id="collection-crumb">সংগ্রহ</span></nav>
 <div id="collection-content"><div class="books-collection-hero"><div class="collection-art" aria-hidden="true"><span>✦</span><i></i><small>DAWAH X</small></div><div><span id="collection-kind" class="books-kicker">বইয়ের সংগ্রহ</span><h1 id="collection-title">সংগ্রহ লোড হচ্ছে…</h1><p id="collection-description"></p><div class="collection-facts"><span id="collection-count"></span><span id="collection-reader-mode">অনলাইন পাঠ</span></div></div></div>
 <div class="books-source-notice compact"><span aria-hidden="true">ⓘ</span><p>শুধু উৎসে তালিকাভুক্ত বই দেখানো হচ্ছে; ফাইল মূল উৎস থেকে অনলাইনে খোলে। <a href="credits-books.html">বিস্তারিত ↗</a></p></div>
 <div class="books-library-head"><div><span class="books-kicker">সংগ্রহের তালিকা</span><h2>বই বেছে নিন</h2><p>যে বইটি পড়তে বা ডাউনলোড করতে চান সেটি খুলুন।</p></div><label class="collection-search-label" for="volume-search">বই খুঁজুন <input id="volume-search" type="search" placeholder="যেমন: ১ম খন্ড"/></label></div>
 <p id="volume-count" class="books-subtle" aria-live="polite"></p><div id="volume-list" class="volume-list"></div><p id="volume-empty" class="books-empty" hidden>এই নামে কোনো বই পাওয়া যায়নি।</p></div>
 <div id="collection-error" class="books-empty" hidden><h2>সংগ্রহটি পাওয়া যায়নি</h2><p>ঠিকানা পরীক্ষা করে বইয়ের তালিকায় ফিরে যান।</p><a class="books-button" href="islamic-books.html">সব সংগ্রহ</a></div>
 <noscript><p class="books-help">এই সংগ্রহের বই দেখতে জাভাস্ক্রিপ্ট প্রয়োজন। <a href="https://www.islamicboisomahar.in/list-of-islamic-books-by-authors/">মূল তালিকা দেখুন ↗</a></p></noscript>
</div></section>`;
const readerSection=`<section id="books" class="books-section"><div class="wrap books-wrap books-read-wrap" data-books-page="reader">
 <nav class="books-breadcrumb" aria-label="পথনির্দেশ"><a href="islamic-books.html">ইসলামিক বই</a><span aria-hidden="true">/</span><a id="books-back" href="islamic-books.html">সংগ্রহ</a><span aria-hidden="true">/</span><span>পাঠক</span></nav>
 <div id="books-reader" class="books-reader"><div class="books-reader-head"><div><span class="books-kicker">বইয়ের পাঠক</span><h1 id="books-reader-title">বই লোড হচ্ছে…</h1><p id="books-reader-subtitle">মূল উৎস থেকে বই লোড হয়।</p></div><div class="books-reader-actions"><button type="button" id="books-bookmark" class="books-button books-outline" aria-pressed="false">☆ এই পৃষ্ঠা রাখুন</button><button type="button" id="books-share" class="books-button books-outline">লিংক কপি</button><a id="books-download" class="books-button" download rel="noopener noreferrer" target="_blank">⤓ ডাউনলোড</a></div></div>
 <div class="books-source-line"><span id="books-reader-note">ইন্টারনেট সংযোগ প্রয়োজন</span><a id="books-source" target="_blank" rel="noopener noreferrer">উৎস পাতা ↗</a><a id="books-original" target="_blank" rel="noopener noreferrer">মূল ফাইল ↗</a><a href="credits-books.html">উৎস তথ্য</a></div>
 <div id="books-pdf-block" class="books-pdf-block">
 <div class="books-toolbar" aria-label="বই পড়ার নিয়ন্ত্রণ"><button id="books-prev" class="books-button books-outline" type="button" disabled>← আগের</button><form id="books-jump"><label for="books-page">পৃষ্ঠা</label><input id="books-page" type="text" inputmode="numeric" autocomplete="off" value="1" aria-describedby="books-page-total"/><span id="books-page-total">/ —</span><button class="books-button books-outline" type="submit">যান</button></form><button id="books-next" class="books-button" type="button" disabled>পরের পৃষ্ঠা →</button><label class="books-zoom" for="books-scale">আকার <select id="books-scale"><option value="1">স্বাভাবিক</option><option value="1.25">বড়</option><option value="1.5">আরও বড়</option></select></label></div>
 <div class="books-progress"><div id="books-progress-fill"></div></div><div class="books-reader-message"><p id="books-status" class="books-status" role="status" aria-live="polite"></p><button id="books-retry" class="books-button books-outline" type="button" hidden>আবার চেষ্টা করুন</button></div>
 <div class="books-canvas-wrap" id="books-page-view"><canvas id="books-canvas" aria-label="নির্বাচিত বইয়ের পৃষ্ঠা" hidden></canvas><p id="books-canvas-placeholder">পৃষ্ঠা এখানে দেখা যাবে</p></div>
 <div class="books-bottom-nav"><button id="books-bottom-prev" class="books-button books-outline" type="button" disabled>← আগের পৃষ্ঠা</button><span id="books-bottom-page">—</span><button id="books-bottom-next" class="books-button" type="button" disabled>পরের পৃষ্ঠা →</button></div>
 </div>
 <div id="books-drive-block" class="books-drive-block" hidden><div class="books-drive-frame"><iframe id="books-drive-frame" title="Google Drive-এ বইয়ের প্রিভিউ" loading="lazy" referrerpolicy="no-referrer" allow="fullscreen" sandbox="allow-scripts allow-same-origin allow-popups allow-forms"></iframe><p class="books-drive-fallback" id="books-drive-fallback">প্রিভিউ না খুললে <a id="books-drive-open" target="_blank" rel="noopener noreferrer">Google Drive-এ নতুন ট্যাবে বইটি খুলুন ↗</a>।</p></div></div>
 <nav class="books-volume-nav" aria-label="অন্য বই"><a id="books-previous-volume" hidden>← আগের বই</a><a id="books-all-volumes" href="islamic-books.html">সব বই</a><a id="books-next-volume" hidden>পরের বই →</a></nav></div>
 <div id="books-error" class="books-empty" hidden><h2>বইটি পাওয়া যায়নি</h2><p>ঠিকানা পরীক্ষা করে সংগ্রহ থেকে বই নির্বাচন করুন।</p><a class="books-button" href="islamic-books.html">সব সংগ্রহ</a></div>
 <noscript><p class="books-help">পাঠক চালাতে জাভাস্ক্রিপ্ট প্রয়োজন। <a href="https://www.islamicboisomahar.in/al-quran-and-tafsir-books/">মূল তালিকা দেখুন ↗</a></p></noscript>
</div></section>`;
function writePage(file,section,title,description,page,children){
 let html=fromQuestions({sectionId:'books',pageId:'books',section,title,description,url:SITE+file});
 html=html.replace('</head>',(children?'<meta name="robots" content="noindex,follow"/>\n':'')+'<link rel="stylesheet" href="islamic-books.css"/>\n</head>');
 html=html.replace('</body>','<script defer src="islamic-books-catalog.js"></script>\n<script defer src="islamic-books.js"></script>\n</body>');
 /* The header is not this script's business: `tools/build-menu.cjs` owns every
    bar entry and marks the current page. Rewriting the books anchor here used to
    hit the FOOTER's «ইসলামিক বই» link instead (the bar calls it «বই» now), which
    quietly dropped that link from the footer of all three books pages. */
 fs.writeFileSync(path.join(ROOT,file),html);
}
writePage('islamic-books.html',catalogSection,'ইসলামিক বই — DAWAH X','তাফসীর, হাদিস, আকীদা ও লেখকভিত্তিক ইসলামিক বইয়ের সংগ্রহ — প্রতিটি বই ডাউনলোড করুন বা অনলাইনে পড়ুন।','catalog',false);
writePage('islamic-book-collection.html',collectionSection,'বইয়ের সংগ্রহ — DAWAH X','উৎসে পাওয়া বইয়ের তালিকা দেখুন ও পড়ুন।','collection',true);
writePage('islamic-book-read.html',readerSection,'বইয়ের পাঠক — DAWAH X','নির্বাচিত বই অনলাইনে পড়ুন বা ডাউনলোড করুন।','reader',true);
if(skippedCatalogTitles.length)console.log('islamhouse catalogue: '+skippedCatalogTitles.length+' same-title duplicate file(s) skipped: '+skippedCatalogTitles.map(x=>x.file+' · '+x.title).join(' | '));
console.log('Islamic books:',totals.groups,'collections,',totals.items,'books/volumes,',totals.drive,'Google Drive files');
