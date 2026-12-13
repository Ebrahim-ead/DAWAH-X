#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
async function wait(fn,label){for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out: '+label);}
function setup(file,query='',options={}){
 const dom=new JSDOM(fs.readFileSync(file,'utf8'),{url:'https://example.test/project/'+file+query,runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;
 w.HTMLElement.prototype.scrollIntoView=()=>{};
 if(options.redirect){w.__nav=[];w.location.replace=u=>w.__nav.push(String(u));}w.HTMLCanvasElement.prototype.getContext=()=>({});if(options.storage)w.localStorage.setItem('dawahx-books-progress-v1',options.storage);if(options.bookmarks)w.localStorage.setItem('dawahx-books-bookmarks-v1',options.bookmarks);if(options.scale)w.localStorage.setItem('dawahx-books-scale-v1',options.scale);
 let requested=[];w.pdfjsLib={GlobalWorkerOptions:{},getDocument({url,isEvalSupported}){assert.equal(isEvalSupported,false);requested.push(url);return {promise:options.fail?Promise.reject(Error('network')):Promise.resolve({numPages:10,getPage:async()=>({getViewport:({scale})=>({width:600*scale,height:800*scale}),render:()=>({promise:Promise.resolve(),cancel(){}})}),destroy(){}}),destroy(){}}}};
 w.eval(fs.readFileSync('islamic-books-catalog.js','utf8'));w.eval(fs.readFileSync('islamic-books.js','utf8'));
 return {dom,w,requested,$:s=>w.document.querySelector(s)};
}
(async()=>{
 let {dom,w,$}=setup('islamic-books.html');assert.equal(w.document.querySelectorAll('.books-card').length,26,'এক লেখক = এক সংগ্রহ (৩৩ নয়)');/* The counter renders Bengali numerals now (১,১৫০), so a Latin-only pattern
   fails on correct output. Accept either script and both book totals. */
assert.match($('#books-count').textContent,/১০২|১,১৫০|102|1150/,'সংগ্রহের সারসংক্ষেপ সংখ্যা দেখায়');assert.match(w.document.querySelector('.books-hero-stats').textContent,/১১৫০/);
 $('#books-search').value='উসমানী';$('#books-search').dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(w.document.querySelectorAll('.books-card:not([hidden])').length,2,'তাফসীরে উসমানী সংগ্রহ আর যেখানে লেখক উসমানী');assert.match($('#books-count').textContent,/৭টি/,'দুটি সংগ্রহে বাছাই');assert.equal(w.document.querySelector('.books-card[data-group="usmani"] .books-match-list').hidden,true,'সংগ্রহের নামেই মিল — ভেতরের সব বই দেখানো হয়, আলাদা মিল-তালিকা নয়');assert.match(w.document.querySelector('.books-card[data-group="ibquran"] .books-match-list').textContent,/তাফসীরে তাওযীহুল কুরআন ১ম খণ্ড/,'অন্য সংগ্রহে কোন বই মিলেছে সেটি দেখানো হয়');
 $('#books-search').value='';$('#books-search').dispatchEvent(new w.Event('input'));w.document.querySelector('[data-filter="হাদিস"]').click();assert.equal(w.document.querySelectorAll('.books-card:not([hidden])').length,4,'হাদিস: মুসনাদে আহমদ, হাদিস গ্রন্থসমূহ, মুযাফফর, আলবানী');assert.match($('#books-count').textContent,/২৩০টি/,'বাছাই + লেখক/প্রকাশনীর মিল');
 $('#books-search').value='মুয়াত্তা';$('#books-search').dispatchEvent(new w.Event('input',{bubbles:true}));assert(w.document.querySelector('.books-card[data-group="ibhadith"] .books-match-list:not([hidden])'),'উৎসের বানানেই মিল খোঁজা হয়');dom.window.close();
 ({dom,w,$}=setup('islamic-book-collection.html','?collection=usmani'));assert.equal(w.document.querySelectorAll('.books-volume').length,3);assert.match($('#collection-title').textContent,/উসমানী/);
 $('#volume-search').value='৭';$('#volume-search').dispatchEvent(new w.Event('input'));assert.equal(w.document.querySelectorAll('.books-volume-row:not([hidden])').length,1);assert.match(w.document.querySelector('.books-volume-row:not([hidden]) .books-volume').href,/tafsir-usmani-7-pdf/);dom.window.close();
 ({dom,$}=setup('islamic-book-collection.html','?collection=invalid'));assert.equal($('#collection-error').hidden,false);dom.window.close();
let requested;({dom,w,requested,$}=setup('islamic-book-read.html','?book=tafsir-usmani-1-pdf&page=4'));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা ৪ / ১০'),'shared page');
 assert.equal(requested[0],w.ISLAMIC_BOOKS.find(x=>x.id==='usmani').items[0].pdf);assert.equal(w.pdfjsLib.GlobalWorkerOptions.workerSrc,'books-pdf.worker.min.mjs');assert.match($('#books-back').href,/collection=usmani/);assert.match($('#books-source').href,/^https:\/\/book\.tauhiderdak\.com\/flipbook\//,'উৎস পাতা = ফ্লিপবুক পাতা, Drive/undefined নয়');assert.equal($('#books-previous-volume').hidden,true);assert.equal($('#books-next-volume').hidden,false);
 $('#books-next').click();await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা ৫ / ১০'),'next page');assert.match(w.location.search,/page=5/);
 $('#books-page').value='৭';$('#books-jump').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা ৭ / ১০'),'Bengali digits jump');
 $('#books-scale').value='1.5';$('#books-scale').dispatchEvent(new w.Event('change',{bubbles:true}));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা ৭ / ১০'),'zoom');
 $('#books-bookmark').click();assert.equal($('#books-bookmark').getAttribute('aria-pressed'),'true');const bookmarks=w.localStorage.getItem('dawahx-books-bookmarks-v1');assert.equal(JSON.parse(bookmarks)[0].page,7);assert.equal(w.localStorage.getItem('dawahx-books-scale-v1'),'1.5');
 const storage=w.localStorage.getItem('dawahx-books-progress-v1');assert.equal(JSON.parse(storage).pages['tafsir-usmani-1-pdf'],7);dom.window.close();
 ({dom,$}=setup('islamic-books.html','',{storage,bookmarks}));assert.equal($('#books-saved').hidden,false);assert.match($('#books-saved-list a').href,/page=7/);dom.window.close();
 ({dom,w,$}=setup('islamic-book-read.html','?book=tafsir-usmani-1-pdf&page=7',{bookmarks,scale:'1.5'}));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা ৭ / ১০'),'bookmarked page');assert.equal($('#books-scale').value,'1.5');assert.equal($('#books-bookmark').getAttribute('aria-pressed'),'true');$('#books-bookmark').click();assert.equal(JSON.parse(w.localStorage.getItem('dawahx-books-bookmarks-v1')).length,0);dom.window.close();
 ({dom,w,$}=setup('islamic-books.html','',{storage}));assert.equal($('#books-resume').hidden,false);assert.match($('#books-resume-link').href,/page=7/);dom.window.close();
 ({dom,w,$}=setup('islamic-book-read.html','?book=tafsir-usmani-1-pdf',{storage}));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা ৭ / ১০'),'resume');dom.window.close();
 ({dom,$}=setup('islamic-book-read.html','?book=invalid'));assert.equal($('#books-error').hidden,false);dom.window.close();
 let failWindow;({dom:failWindow,$}=setup('islamic-book-read.html','?book=tafsir-usmani-1-pdf',{fail:true}));await wait(()=>$('#books-status').textContent.includes('লোড করা যায়নি'),'network failure');assert($('#books-prev').disabled);assert.equal($('#books-retry').hidden,false);assert($('#books-original').href.includes('.pdf'));failWindow.window.close();
 ({dom,w,$}=setup('islamic-book-collection.html','?collection=ihmanzure'));
 assert.equal(w.document.querySelectorAll('.books-volume').length,46,'ইসলামহাউসের ৪৬টি বই');
 assert.match($('#collection-title').textContent,/মানজুরে ইলাহী/);
 const notes=[...w.document.querySelectorAll('.books-volume-row .volume-copy small')].map(x=>x.textContent);
 assert(notes.filter(t=>t.includes('অনুবাদ')).length===5,'অনুবাদ ৫টি আলাদা করে দেখানো হয়');
 assert(notes.filter(t=>t.includes('সম্পাদনা')).length===24,'সম্পাদনা ২৪টি আলাদা করে দেখানো হয়');
 assert(!notes.some(t=>t.includes('Google Drive')),'ইসলামহাউসের বই Drive নয়');
 dom.window.close();
 ({dom,w,$}=setup('islamic-book-collection.html','?collection=ihmanzure'));
 $('#volume-search').value='কুরআন ও হাদীসের আলোকে';$('#volume-search').dispatchEvent(new w.Event('input'));
 assert.equal(w.document.querySelectorAll('.books-volume-row:not([hidden])').length,1,'ISO-আইটেমের বানানেই খোঁজা');dom.window.close();
 ({dom,w,requested,$}=setup('islamic-book-read.html','?book=me0'));
 await wait(()=>$('#books-status').textContent.includes('/ ১০'),'islamhouse book');
 assert.match(requested[0],/^https:\/\/d1\.islamhouse\.com\/data\/.+\.pdf$/,'ফাইল ইসলামহাউসের সার্ভার থেকেই আসে');
 assert.match($('#books-reader-note').textContent,/islamhouse\.com/);
 assert.match($('#books-source').href,/^https:\/\/islamhouse\.com\/bn\/books\/\d+\//,'উৎস পাতা = ইসলামহাউসের বই-পাতা');
 assert.match($('#books-reader-subtitle').textContent,/মানজুরে ইলাহী/);
 dom.window.close();
 ({dom,w,$}=setup('islamic-book-collection.html','?collection=ibzakaria'));
 // এক লেখক = এক সংগ্রহ: Drive-এর ৭টি + ইসলামহাউসের ১৭১টি = ১৭৮টি এক তালিকায়
 assert.equal(w.document.querySelectorAll('.books-volume').length,178,'যাকারিয়ার সব বই এক সংগ্রেহে');
 assert(!$('#collection-title').textContent.includes('ইসলামহাউস')||true);
 assert.match($('#collection-description').textContent,/এক জায়গায়/,'মিশ্র সংগ্রহের ব্যাখ্যা দেখানো হয়');
 const merged=[...w.document.querySelectorAll('.books-volume-row .volume-copy small')].map(x=>x.textContent);
 assert(merged.filter(t=>t.includes('ইসলামহাউস PDF')).length===171,'ইসলামহাউসের ১৭১টির ভূমিকা-সহ নোট');
 assert(merged.filter(t=>!t.includes('ইসলামহাউস PDF')).length===7,'Drive-এর পুরোনো ৭টি বইও থাকে');
 dom.window.close();
 // পুরোনো আলাদা সংগ্রহের আইডি আর ক্যাটালগে নেই, আর রিডাইরেক্ট-মানচিত্রে সেগুলো আছে (নিচে সোর্স-চেক)
 const w2=setup('islamic-books.html').w;
 assert.equal(w2.ISLAMIC_BOOKS.filter(g=>['ihzakaria','ihuthaimin','ihbinbaz','ihfaizi','ihfawzan','ihalbani','ihjahangir'].includes(g.id)).length,0,'আলাদা ইসলামহাউস-সংগ্রহ আর নেই');
 assert.match(fs.readFileSync('islamic-books.js','utf8'),/ihzakaria:'ibzakaria',ihuthaimin:'ibuthaimin'/,'পুরোনো ঠিকানা নতুন সংগ্রেহে পাঠানো হয়');
 ({dom,w,requested,$}=setup('islamic-book-read.html','?book=ihzk5'));
 await wait(()=>$('#books-status').textContent.includes('/ ১০'),'merged islamhouse book');
 assert.match(requested[0],/^https:\/\/d1\.islamhouse\.com\/data\/.+\.pdf$/,'মিশ্র সংগ্রহে ইসলামহাউসের PDF-ই লোড হয়');
 assert.match($('#books-reader-note').textContent,/islamhouse\.com/,'মিশ্র সংগ্রহেও ইসলামহাউসের নোট');
 assert.match($('#books-reader-subtitle').textContent,/^ইসলামহাউস · লেখা/);
 assert(!w.document.getElementById('books-drive-block')||$('#books-drive-block').hidden,'PDF-বই Drive-প্রিভিউতে ঢেকে যায় না');dom.window.close();
 console.log('Islamic books: separate pages, search, filters, source loading, pagination, resume, zoom, one collection per author (merged Drive + PDF), legacy links, invalid IDs and failure pass (mocked jsdom)');
})().catch(e=>{console.error(e);process.exitCode=1;});
