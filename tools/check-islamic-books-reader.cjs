#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
async function wait(fn,label){for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('Timed out: '+label);}
function setup(file,query='',options={}){
 const dom=new JSDOM(fs.readFileSync(file,'utf8'),{url:'https://example.test/project/'+file+query,runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;
 w.HTMLElement.prototype.scrollIntoView=()=>{};w.HTMLCanvasElement.prototype.getContext=()=>({});if(options.storage)w.localStorage.setItem('dawahx-books-progress-v1',options.storage);if(options.bookmarks)w.localStorage.setItem('dawahx-books-bookmarks-v1',options.bookmarks);if(options.scale)w.localStorage.setItem('dawahx-books-scale-v1',options.scale);
 let requested=[];w.pdfjsLib={GlobalWorkerOptions:{},getDocument({url,isEvalSupported}){assert.equal(isEvalSupported,false);requested.push(url);return {promise:options.fail?Promise.reject(Error('network')):Promise.resolve({numPages:10,getPage:async()=>({getViewport:({scale})=>({width:600*scale,height:800*scale}),render:()=>({promise:Promise.resolve(),cancel(){}})}),destroy(){}}),destroy(){}}}};
 w.eval(fs.readFileSync('islamic-books-catalog.js','utf8'));w.eval(fs.readFileSync('islamic-books.js','utf8'));
 return {dom,w,requested,$:s=>w.document.querySelector(s)};
}
(async()=>{
 let {dom,w,$}=setup('islamic-books.html');assert.equal(w.document.querySelectorAll('.books-card').length,33);assert.match($('#books-count').textContent,/102|1150/);assert.match(w.document.querySelector('.books-hero-stats').textContent,/১১৫০/);
 $('#books-search').value='উসমানী';$('#books-search').dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(w.document.querySelectorAll('.books-card:not([hidden])').length,2,'তাফসীরে উসমানী সংগ্রহ আর যেখানে লেখক উসমানী');assert.match($('#books-count').textContent,/7টি/);assert.equal(w.document.querySelector('.books-card[data-group="usmani"] .books-match-list').hidden,true,'সংগ্রহের নামেই মিল — ভেতরের সব বই দেখানো হয়, আলাদা মিল-তালিকা নয়');assert.match(w.document.querySelector('.books-card[data-group="ibquran"] .books-match-list').textContent,/তাফসীরে তাওযীহুল কুরআন ১ম খণ্ড/,'অন্য সংগ্রহে কোন বই মিলেছে সেটি দেখানো হয়');
 $('#books-search').value='';$('#books-search').dispatchEvent(new w.Event('input'));w.document.querySelector('[data-filter="হাদিস"]').click();assert.equal(w.document.querySelectorAll('.books-card:not([hidden])').length,5,'হাদিস: মুসনাদে আহমদ, হাদিস গ্রন্থসমূহ, মুযাফফর, আলবানী (+ ইসলামহাউসের আলবানী-সংগ্রহ)');assert.match($('#books-count').textContent,/230টি/,'বাছাই + লেখক/প্রকাশনীর মিল');
 $('#books-search').value='মুয়াত্তা';$('#books-search').dispatchEvent(new w.Event('input',{bubbles:true}));assert(w.document.querySelector('.books-card[data-group="ibhadith"] .books-match-list:not([hidden])'),'উৎসের বানানেই মিল খোঁজা হয়');dom.window.close();
 ({dom,w,$}=setup('islamic-book-collection.html','?collection=usmani'));assert.equal(w.document.querySelectorAll('.books-volume').length,3);assert.match($('#collection-title').textContent,/উসমানী/);
 $('#volume-search').value='৭';$('#volume-search').dispatchEvent(new w.Event('input'));assert.equal(w.document.querySelectorAll('.books-volume-row:not([hidden])').length,1);assert.match(w.document.querySelector('.books-volume-row:not([hidden]) .books-volume').href,/tafsir-usmani-7-pdf/);dom.window.close();
 ({dom,$}=setup('islamic-book-collection.html','?collection=invalid'));assert.equal($('#collection-error').hidden,false);dom.window.close();
let requested;({dom,w,requested,$}=setup('islamic-book-read.html','?book=tafsir-usmani-1-pdf&page=4'));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা 4 / 10'),'shared page');
 assert.equal(requested[0],w.ISLAMIC_BOOKS.find(x=>x.id==='usmani').items[0].pdf);assert.equal(w.pdfjsLib.GlobalWorkerOptions.workerSrc,'books-pdf.worker.min.mjs');assert.match($('#books-back').href,/collection=usmani/);assert.match($('#books-source').href,/^https:\/\/book\.tauhiderdak\.com\/flipbook\//,'উৎস পাতা = ফ্লিপবুক পাতা, Drive/undefined নয়');assert.equal($('#books-previous-volume').hidden,true);assert.equal($('#books-next-volume').hidden,false);
 $('#books-next').click();await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা 5 / 10'),'next page');assert.match(w.location.search,/page=5/);
 $('#books-page').value='৭';$('#books-jump').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা 7 / 10'),'Bengali digits jump');
 $('#books-scale').value='1.5';$('#books-scale').dispatchEvent(new w.Event('change',{bubbles:true}));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা 7 / 10'),'zoom');
 $('#books-bookmark').click();assert.equal($('#books-bookmark').getAttribute('aria-pressed'),'true');const bookmarks=w.localStorage.getItem('dawahx-books-bookmarks-v1');assert.equal(JSON.parse(bookmarks)[0].page,7);assert.equal(w.localStorage.getItem('dawahx-books-scale-v1'),'1.5');
 const storage=w.localStorage.getItem('dawahx-books-progress-v1');assert.equal(JSON.parse(storage).pages['tafsir-usmani-1-pdf'],7);dom.window.close();
 ({dom,$}=setup('islamic-books.html','',{storage,bookmarks}));assert.equal($('#books-saved').hidden,false);assert.match($('#books-saved-list a').href,/page=7/);dom.window.close();
 ({dom,w,$}=setup('islamic-book-read.html','?book=tafsir-usmani-1-pdf&page=7',{bookmarks,scale:'1.5'}));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা 7 / 10'),'bookmarked page');assert.equal($('#books-scale').value,'1.5');assert.equal($('#books-bookmark').getAttribute('aria-pressed'),'true');$('#books-bookmark').click();assert.equal(JSON.parse(w.localStorage.getItem('dawahx-books-bookmarks-v1')).length,0);dom.window.close();
 ({dom,w,$}=setup('islamic-books.html','',{storage}));assert.equal($('#books-resume').hidden,false);assert.match($('#books-resume-link').href,/page=7/);dom.window.close();
 ({dom,w,$}=setup('islamic-book-read.html','?book=tafsir-usmani-1-pdf',{storage}));await wait(()=>$('#books-status').textContent.includes('পৃষ্ঠা 7 / 10'),'resume');dom.window.close();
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
 await wait(()=>$('#books-status').textContent.includes('/ 10'),'islamhouse book');
 assert.match(requested[0],/^https:\/\/d1\.islamhouse\.com\/data\/.+\.pdf$/,'ফাইল ইসলামহাউসের সার্ভার থেকেই আসে');
 assert.match($('#books-reader-note').textContent,/islamhouse\.com/);
 assert.match($('#books-source').href,/^https:\/\/islamhouse\.com\/bn\/books\/\d+\//,'উৎস পাতা = ইসলামহাউসের বই-পাতা');
 assert.match($('#books-reader-subtitle').textContent,/মানজুরে ইলাহী/);
 dom.window.close();
 console.log('Islamic books: separate pages, search, filters, source loading, pagination, resume, zoom, invalid IDs and failure pass (mocked jsdom)');
})().catch(e=>{console.error(e);process.exitCode=1;});
