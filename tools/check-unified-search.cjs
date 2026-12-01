#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{TextDecoder}=require('node:util'),{JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..');
async function wait(fn){for(let i=0;i<500;i++){if(fn())return;await new Promise(r=>setTimeout(r,10));}throw Error('search timeout');}
function setup(fail=''){
 const dom=new JSDOM(fs.readFileSync(path.join(root,'search-all.html'),'utf8'),{url:'https://example.test/DAWAH-X/search-all.html',runScripts:'outside-only'}),w=dom.window,requests=[];w.TextDecoder=TextDecoder;
 w.fetch=async(url)=>{requests.push(url);if(url.includes(fail)&&fail)throw Error('simulated failure');let bytes=fs.readFileSync(path.join(root,url));return {ok:true,json:async()=>JSON.parse(bytes),arrayBuffer:async()=>bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}};
 w.dawahxAssistantSearch=async()=>({texts:[{k:'example',title:'প্রশ্ন ও উত্তর',side:'q'}]});
 for(const f of ['scripture-fflate.js','islamic-books-catalog.js','unified-search.js'])w.eval(fs.readFileSync(path.join(root,f),'utf8'));
 async function search(q){w.document.querySelector('#unified-query').value=q;w.document.querySelector('#unified-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>!w.document.querySelector('#unified-status').textContent.includes('চলছে'));}
 return {dom,w,requests,search};
}
(async()=>{
 let {dom,w,requests,search}=setup();await search('আল্লাহ');let d=w.document;
 assert(d.querySelector('#unified-quran a[href*="quran.html#/s/"]'),'Quran result link');assert(d.querySelector('#unified-hadith a[href*="hadith.html#/hadith2/"]'),'Hadith result link');assert(d.querySelector('#unified-articles a[href*="read.html?k=example"]'));assert(requests.filter(x=>x.startsWith('scripture-hadith-')).length<=24);assert(!requests.includes('youtube-videos.json'),'video data is not fetched unless selected');assert.match(d.querySelector('#unified-hadith').textContent,/সংস্করণ|অনুলিপি|আল-হাদিস|ইসলাম/);
 d.querySelector('#unified-article-type').value='f';await search('আল্লাহ');assert.equal(d.querySelector('#unified-articles a'),null,'article type filter excludes other section');d.querySelector('#unified-article-type').value='q';await search('আল্লাহ');assert(d.querySelector('#unified-articles a'),'article type filter includes matching section');d.querySelector('#unified-article-type').value='all';
 const book=d.querySelector('#unified-hadith-book');book.value=book.options[1].value;await search('আল্লাহ');for(const a of d.querySelectorAll('#unified-hadith a'))assert(a.getAttribute('href').includes('/hadith2/'+book.value+'/'),'hadith filter limits results to edition');book.value='all';
 await search('উসমানী');assert.equal(d.querySelectorAll('#unified-books a').length,3);assert.match(d.querySelector('#unified-books a').href,/islamic-book-read.html\?book=tafsir-usmani/);
 await search('usmani');assert.equal(d.querySelectorAll('#unified-books a').length,3,'Roman alias');
 for(const el of d.querySelectorAll('fieldset input'))el.checked=el.value==='books';requests.length=0;await search('উসমানী');assert.equal(d.querySelectorAll('#unified-books a').length,3);assert.equal(requests.length,0,'books-only search should not fetch Quran or hadith files');assert.match(d.querySelector('#unified-quran').textContent,/নির্বাচন করা হয়নি/);for(const el of d.querySelectorAll('fieldset input'))el.checked=true;
 await search('zzzxxyy');assert.match(d.querySelector('#unified-hadith').textContent,/কোনো মিল পাওয়া যায়নি/);
 assert(d.querySelectorAll('#unified-hadith-book option').length>20,'book filters are populated from the validated index');
 for(const el of d.querySelectorAll('fieldset input'))el.checked=el.value==='videos';requests.length=0;await search('যাকারিয়া');assert(d.querySelector('#unified-videos a[href*="videos.html?v="]'),'video search uses local navigation');
 for(const el of d.querySelectorAll('fieldset input'))el.checked=el.value==='books';d.querySelector('#unified-query').value='usmani';d.querySelector('#unified-query').dispatchEvent(new w.Event('input',{bubbles:true}));await wait(()=>d.querySelectorAll('#unified-books a').length===3);assert.equal(d.querySelectorAll('#unified-books a').length,3,'typing triggers debounced results');
 d.querySelector('#unified-query').value='';d.querySelector('#unified-query').dispatchEvent(new w.Event('input',{bubbles:true}));assert.match(d.querySelector('#unified-status').textContent,/শব্দ লিখুন/);assert.equal(d.querySelectorAll('#unified-books a').length,0,'clearing does not leave stale results');dom.window.close();
 ({dom,w,search}=setup());d=w.document;for(const el of d.querySelectorAll('fieldset input'))el.checked=el.value==='articles';let resolveOld;w.dawahxAssistantSearch=()=>new Promise(r=>{resolveOld=r});d.querySelector('#unified-query').value='পুরোনো';d.querySelector('#unified-form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await wait(()=>!!resolveOld);d.querySelector('#unified-query').value='';d.querySelector('#unified-query').dispatchEvent(new w.Event('input',{bubbles:true}));resolveOld({texts:[{k:'stale',title:'পুরোনো',side:'q'}]});await new Promise(r=>setTimeout(r,30));assert.equal(d.querySelector('#unified-articles a'),null,'outdated responses must not overwrite cleared search');dom.window.close();
 ({dom,w,search}=setup('unified-search/quran.json'));await search('আল্লাহ');assert.match(w.document.querySelector('#unified-quran').textContent,/সম্পূর্ণ হয়নি/);assert.match(w.document.querySelector('#unified-status').textContent,/অসম্পূর্ণ/);dom.window.close();
 ({dom,w,search}=setup('scripture-hadith-'));await search('আল্লাহ');assert.match(w.document.querySelector('#unified-hadith').textContent,/ফাইল পাওয়া যায়নি/);assert.match(w.document.querySelector('#unified-status').textContent,/অসম্পূর্ণ/);dom.window.close();
 console.log('Unified search: source-verified hadith, Quran, article, book metadata, bounded requests and partial failures pass.');
})().catch(e=>{console.error(e);process.exitCode=1});
