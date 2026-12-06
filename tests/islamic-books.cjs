'use strict';
// ইসলামিক বই: তিন উৎস — তাওহীদ লাইব্রেরীর ১০২টি ফ্লিপবুক PDF + ইসলামিক বই সমাহারের ১৫টি
// ক্যাটাগরি পাতার সব বই + ইসলামহাউসের লেখক-তালিকা (লেখা/অনুবাদ/সম্পাদনা আলাদা)। উৎসের ফাইল
// (books-source/**/*.tsv) না বদলে ক্যাটালগ বদলালে এই পরীক্ষা ব্যর্থ হবে।
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=JSON.parse(fs.readFileSync('tools/islamic-books-source.json','utf8'));assert.deepEqual(source.errors,[]);
const context={window:{}};vm.runInNewContext(fs.readFileSync('islamic-books-catalog.js','utf8'),context);
const groups=JSON.parse(JSON.stringify(context.window.ISLAMIC_BOOKS));
const tauhid=groups.filter(g=>g.reader==='pdf'&&g.host!=='islamhouse'),drive=groups.filter(g=>g.reader==='drive'),islamhouse=groups.filter(g=>g.host==='islamhouse'&&!g.catalog);

/* ---- ১. তাওহীদ লাইব্রেরী: আগের মতোই হুবহু ---- */
assert.equal(tauhid.length,10);const ids=new Set();
for(let i=0;i<tauhid.length;i++){
 const [g,s]=[tauhid[i],source.categories[i]];assert.equal(g.id,s.id);assert.equal(g.items.length,s.expected);
 g.items.forEach((item,j)=>{assert.deepEqual({name:item.name,page:item.page,pdf:item.pdf,download:item.download},Object.assign({download:item.pdf},s.items[j]));assert(!ids.has(item.id));ids.add(item.id);const p=new URL(item.pdf),link=new URL(item.page);assert.equal(p.origin,'https://book.tauhiderdak.com');assert.equal(link.origin,p.origin);assert.match(p.pathname,/^\/wp-content\/uploads\/.+\.pdf$/i);assert.match(link.pathname,/^\/flipbook\//);});
}
assert.equal(ids.size,102);assert.deepEqual(tauhid.map(x=>x.items.length),[14,21,22,3,7,8,3,10,12,2]);
assert.deepEqual(tauhid.find(x=>x.id==='usmani').items.map(x=>x.id),['tafsir-usmani-1-pdf','tafsir-usmani-2-pdf','tafsir-usmani-7-pdf']);

/* ---- ২. ইসলামিক বই সমাহার: উৎসের TSV-এর প্রতিটি লাইন ক্যাটালগে থাকতে হবে ---- */
const SITES=[['ibquran','al-quran-and-tafsir-books',209],['ibhadith','bangla-hadith-books',196],['ibzakaria','dr-abu-bakar-muhammad-jakariya-books',7],['ibrazzak','abdur-razzak-bin-yousuf-books',11],['ibbinbaz','abdul-aziz-bin-abdullah-bin-baz-books',30],['ibfaizi','abdul-hamid-faiji-al-madani-books',115],['ibgalib','muhammad-asadullah-al-galib-books',22],['ibjahangir','dr-khondoker-abdullah-jahangir-books',22],['ibzakir','dr-zakir-naik-books',49],['ibzakiren','dr-zakir-naik-english-books',7],['ibmuzaffor','muzaffor-bin-muhsin-books',13],['ibalbani','muhammad-nasiruddin-al-albani-books',18],['ibuthaimin','mohammad-bin-saleh-al-uthaimin-books',42],['ibtaymiyyah','imam-ibn-taymiyyah-books',11],['ibfawzan','saleh-al-fawzan-books',11]];
assert.equal(drive.length,SITES.length);
const driveIds=[];let rows=0;
for(const [id,slug,count] of SITES){
 const group=drive.find(g=>g.id===id);assert(group,'missing collection '+id);
 assert.equal(group.source,'https://www.islamicboisomahar.in/'+slug+'/');
 assert.match(group.reader,/^drive$/);
 const lines=fs.readFileSync('books-source/islamicboisomahar/'+slug+'.tsv','utf8').split('\n').filter(l=>l.trim());
 assert.equal(lines.length,count);
 // Drive-সারিগুলো আগে হুবহু, তারপর (থাকলে) ইসলামহাউসের বই একই তালিকায়
 const driveItems=group.items.filter(item=>!item.pdf);
 assert.equal(driveItems.length,count,id+': উৎসের প্রতিটি Drive সারি থাকে');
 assert(driveItems.length<=group.items.length);
 lines.forEach((line,i)=>{
  rows++;
  const [imprint,title,writer,file]=line.split('\t');
  const item=driveItems[i];
  assert.equal(item.name,title);assert.equal(item.writer||'',writer);assert.equal(item.imprint||'',imprint);
  if(/^[A-Za-z0-9_-]{20,}$/.test(file)){assert.equal(item.drive,file);driveIds.push(file);}
  else {assert(!item.drive);assert.equal(item.link,file);assert.match(file,/^https:\/\/(www\.)?islamicboisomahar\.(in|blogspot\.com)\//);}
 });
}
assert.equal(rows,763);assert.equal(driveIds.length,753);assert.equal(drive.flatMap(g=>g.items).filter(x=>x.link).length,10);
/* একই ফাইল একাধিক শিরোনামে থাকলে দুটোই থাকতে হবে (নীরবে বাদ নয়) — উৎসের মতোই */
const repeats=driveIds.filter((id,i)=>driveIds.indexOf(id)!==i).length;
assert.equal(new Set(driveIds).size,753-repeats);
const duplicated=drive.flatMap(g=>g.items).filter(it=>it.drive==='1-9bVfTuLMdTOkNXwlukJi1RPRIh2HEV8');
assert.equal(duplicated.length,2,'একই Drive ফাইলের দুই শিরোনাম দুটোই থাকতে হবে');
assert.equal(new Set(groups.flatMap(g=>g.items.map(i=>i.id))).size,1150);
assert.equal(groups.reduce((n,g)=>n+g.items.length,0),1150);
/* প্রতিটি বইয়ের ডাউনলোড আর পড়ার পথ থাকতেই হবে */
for(const group of groups)for(const item of group.items){
 assert(item.id&&item.name,'item needs id and name');
 if(item.pdf){assert.match(item.pdf,/\.pdf$/i);assert.equal(item.download,item.pdf);}
 else if(item.drive){assert(!item.download,'download URL is derived from the Drive id');}
 else {assert.match(item.link,/^https:\/\/(www\.)?islamicboisomahar\.(in|blogspot\.com)\//);assert(!item.drive);}
}

/* ---- ২গ. ইসলামহাউস: ভূমিকা-সহ তালিকা, সব বইয়ের PDF ---- */
const IH_SITES=[['ihmanzure','mohammad-manzure-elahi',46,'https://islamhouse.com/bn/author/60077/books/bn/1']];
assert.equal(islamhouse.length,IH_SITES.length);
let ihRows=0;
const roleTotals={};
for(const [id,slug,count,source] of IH_SITES){
 const group=islamhouse.find(g=>g.id===id);assert(group,'missing islamhouse collection '+id);
 assert.equal(group.source,source);assert.equal(group.reader,'pdf');assert.equal(group.lang,'bn');
 const lines=fs.readFileSync('books-source/islamhouse/'+slug+'.tsv','utf8').split('\n').filter(l=>l.trim());
 assert.equal(lines.length,count);assert.equal(group.items.length,count);
 assert.deepEqual(group.counts,{items:count,author:group.items.filter(x=>x.role==='author').length,translator:group.items.filter(x=>x.role==='translator').length,reviewer:group.items.filter(x=>x.role==='reviewer').length});
 lines.forEach((line,i)=>{
  ihRows++;
  const [imprint,title,writer,role,pdf,page]=line.split('\t');
  const item=group.items[i];
  // শিরোনাম/লেখক উৎসের মতোই, ভূমিকা আলাদা করে দেখা যায়
  assert.equal(item.name,title);assert.equal(item.writer,writer);assert.equal(item.role,role);
  assert.equal(item.imprint||'',imprint);
  assert.equal(item.pdf,pdf);assert.equal(item.download,pdf);assert.equal(item.page,page);
  assert.match(pdf,/^https:\/\/d1\.islamhouse\.com\/data\/.+\.pdf$/i);
  assert.match(page,/^https:\/\/islamhouse\.com\/bn\/books\/\d+\/$/);
  assert(['লেখা','অনুবাদ','সম্পাদনা'].includes(item.roleLabel));
  roleTotals[role]=(roleTotals[role]||0)+1;
 });
}
assert.equal(ihRows,46);
assert.deepEqual(roleTotals,{author:17,translator:5,reviewer:24});
/* কেউ যেন সব বইকে «তাঁর লেখা» বলে না ফেলে — ভূমিকা-ভেদ সত্যিই আলাদা */
assert(islamhouse[0].items.some(x=>x.roleLabel==='অনুবাদ')&&islamhouse[0].items.some(x=>x.roleLabel==='সম্পাদনা'));

/* ---- ২ঘ. ইসলামহাউসের বই-তালিকা থেকে আসা বাকি বই — লেখকের **এক ও একমাত্র** সংগ্রহে মেশানো ---- */
// এক লেখকের দুটি সংগ্রহ নয়: ইসলামহাউসের নতুন বইগুলো তাঁর বিদ্যমান (Drive) সংগ্রহের ভেতরেই বসে।
const IH_CATALOG=[['ibzakaria','zakaria',172],['ibuthaimin','uthaimin',27],['ibbinbaz','binbaz',25],['ibfaizi','faizi',9],['ibfawzan','fawzan',3],['ibalbani','albani',1],['ibjahangir','jahangir',5]];
const catalogSkipped=3; // একই শিরোনামের নকল সারি
let catalogRows=0,catalogItems=0;
for(const [id,slug,count] of IH_CATALOG){
 const group=groups.find(g=>g.id===id);assert(group,'missing merged collection '+id);
 assert.equal(group.reader,'drive','মিশ্র সংগ্রহেও Drive-এর পাঠ অক্ষত');
 assert.equal(group.mixed,true,id+': ড্রাইভ ও ইসলামহাউস এক সংগ্রেহে');
 assert.equal(group.ihSource,'https://islamhouse.com/bn/books/bn/1');
 const lines=fs.readFileSync('books-source/islamhouse/catalog/'+slug+'.tsv','utf8').split('\n').filter(l=>l.trim());
 assert.equal(lines.length,count);catalogRows+=lines.length;
 const pdfs=group.items.filter(x=>x.pdf);
 assert.equal(pdfs.length,group.ihCount,'ইসলামহাউসের সারি সংখ্যা মিলে যায়');
 catalogItems+=pdfs.length;
 for(const item of pdfs){
  assert.match(item.pdf,/^https:\/\/d1\.islamhouse\.com\/data\/.+\.pdf$/i);
  assert.equal(item.download,item.pdf);
  assert.match(item.page,/^https:\/\/islamhouse\.com\/bn\/books\/\d+\/$/);
  assert(['লেখা','অনুবাদ','সম্পাদনা'].includes(item.roleLabel));
 }
}
assert.equal(catalogRows,242);
assert.equal(catalogItems,242-catalogSkipped,'তিনটি একই-নামের নকল ফাইল বাদ');
/* এক লেখক = এক সংগ্রহ: পুরো ক্যাটালগে কোনো নাম দুইবার নয় */
const nameCounts={};for(const g of groups)nameCounts[g.name]=(nameCounts[g.name]||0)+1;
assert.deepEqual(Object.entries(nameCounts).filter(([,n])=>n>1),[],'একই নামে দুটি সংগ্রহ নেই');
/* একই বই দুইবার নয়: ইসলামহাউসের শিরোনাম-চাবি পুরো ক্যাটালগে একবারই */
const titleKey=value=>String(value||'').replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/[ًٌٍَُِّْـ\u09BC\u09CD]/g,'').replace(/য়/g,'য').replace(/ড়/g,'ড').replace(/ঢ়/g,'ঢ').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
const seenCatalogTitles=new Set();
for(const group of groups)for(const item of group.items){if(!item.roleLabel)continue;const key=titleKey(item.name);assert(!seenCatalogTitles.has(key),'নকল শিরোনাম: '+item.name);seenCatalogTitles.add(key);}

/* ---- ৩. পাতা ও স্ক্রিপ্ট ---- */
const html=fs.readFileSync('islamic-books.html','utf8'),js=fs.readFileSync('islamic-books.js','utf8'),read=fs.readFileSync('islamic-book-read.html','utf8');
assert.match(html,/ফাইল মূল উৎস/);assert.match(html,/aria-live="polite"/);assert.match(html,/credits-books\.html/);   // the credits are a page of the site, not a raw .md file
assert.match(js,/lib\.getDocument\(\{url:item\.pdf,isEvalSupported:false\}\)/);assert.match(js,/বইটি লোড করা যায়নি/);
assert.match(js,/drive\.google\.com\/file\/d\/'\+item\.drive\+'\/preview/);assert.match(js,/\$\('books-download'\)\.href=downloadURL\(entry\)/);assert.match(js,/uc\?export=download&id='\+item\.drive/);
assert.match(js,/if\(mode==='drive'&&!item\.pdf\)/,'মিশ্র সংগ্রহে PDF-বই Drive-প্রিভিউতে ঢেকে যায় না');
assert.match(js,/mergedInto=\{ihzakaria:'ibzakaria'/,'পুরোনো আলাদা সংগ্রহের লিংক এক সংগ্রেহে পাঠানো হয়');
assert.match(js,/group\.mixed/,'মিশ্র সংগ্রহের বর্ণনা আলাদা');assert.match(js,/\$\('books-pdf-block'\)\.hidden=true/);
assert.match(read,/id="books-download"/);assert.match(read,/id="books-drive-frame"/);assert.match(read,/id="books-pdf-block"/);
assert.match(js,/location\.hash\.slice\(1\)/);assert.match(js,/location\.replace\(bookURL/);
for(const file of ['islamic-book-collection.html','islamic-book-read.html']){const page=fs.readFileSync(file,'utf8');assert.match(page,/name="robots" content="noindex,follow"/);assert.match(page,/islamic-books-catalog\.js/);assert.match(page,/islamic-books\.js/);}
assert.match(html,/islamic-book-collection\.html\?collection=/);
const collection=fs.readFileSync('islamic-book-collection.html','utf8');assert.match(collection,/id="collection-reader-mode"/);
assert.match(js,/host==='islamhouse'/);assert.match(js,/islamhouse\.com\) থেকে লোড হয়/);
console.log('Islamic books: 10 Tauhid flipbook series (102 volumes) + '+SITES.length+' islamicboisomahar.in collections ('+rows+' books, '+driveIds.length+' Drive files) + islamhouse '+ihRows+' + '+catalogRows+' catalogue books ('+(catalogRows-catalogSkipped)+' unique titles) merged into the same seven authors\' collections (one author = one collection, no double listing), roles kept apart, download and read paths verified');
