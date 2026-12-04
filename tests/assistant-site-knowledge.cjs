'use strict';
// The site map the assistant is told about must match the pages that actually
// ship, and every mapped path must be one the worker is willing to fetch.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const {SITE_SECTIONS,SITE_PAGES,SITE_MAP,GATEWAY_NOTE,SECTION_WHAT,DYNAMIC_PAGES}=await import('../ai-worker/site-knowledge.mjs');
 const root=path.resolve(__dirname,'..');
 const shipped=new Set(fs.readdirSync(root).filter(f=>f.endsWith('.html')));
 assert(SITE_SECTIONS.length>=20,'the map covers the whole site');
 for(const s of SITE_SECTIONS){
  assert(shipped.has(s.path),'mapped page must exist: '+s.path);
  assert(typeof s.title==='string'&&s.title.trim().length>=2,s.path+': title');
  assert(typeof s.what==='string'&&s.what.length>=20,s.path+': needs a real description');
  assert(!/loading|লোড হচ্ছে/i.test(s.what),s.path+': description must not be a loading placeholder');
  assert(!/[<>]/.test(s.what),s.path+': plain text only');
 }
 assert.equal(new Set(SITE_SECTIONS.map(x=>x.path)).size,SITE_SECTIONS.length,'no duplicate paths');
 assert.equal(new Set(SITE_SECTIONS.map(x=>x.title)).size,SITE_SECTIONS.length,'no duplicate titles');
 for(const required of ['quran.html','hadith.html','islamic-books.html','islamic-book-collection.html','islamic-book-read.html','answers.html','own-writing.html','submit-writing.html','videos.html','search-all.html','policy.html'])assert(SITE_PAGES[required],'new site section is known: '+required);
 // The description text is what the model is told, so it must name the actual
 // ability of each new section rather than a generic "collection" claim.
 const byPath=Object.fromEntries(SITE_SECTIONS.map(x=>[x.path,x.what]));
 assert(/অনলাইনে বই পড়া/.test(byPath['islamic-book-read.html']),'reader page describes reading');
 assert(/Drive/.test(byPath['islamic-book-read.html']),'reader page mentions the Drive preview');
 assert(/প্রকাশিত/.test(byPath['answers.html']),'answers page says answers appear after approval');
 assert(/ডিভাইস/.test(byPath['saved.html']),'saved page is honest about being browser-local');
 assert(SITE_MAP.includes('quran.html')&&SITE_MAP.includes('islamic-book-read.html'),'map text lists the sections');
 assert(GATEWAY_NOTE.includes('অনুমান'),'map forbids guessing about missing sections');
 // The browser's citation allow-list must accept every mapped path: a citation
 // the worker returns but the client drops is an invisible, broken source.
 const client=fs.readFileSync(path.join(root,'assistant.js'),'utf8');
 const block=client.match(/const sitePages=new Set\(\[([\s\S]*?)\]\);/);
 assert(block,'client keeps one citation allow-list');
 const listed=new Set([...block[1].matchAll(/'([a-z-]+\.html)'/g)].map(m=>m[1]));
 for(const s of SITE_SECTIONS)assert(listed.has(s.path),'client can show a citation to '+s.path);
 assert.equal(listed.size,SITE_SECTIONS.length,'client allow-list has no extra, unpublished paths');
 // A shell page is quoted with its purpose, never with a "loading" line alone.
 const {default:worker}=await import('../ai-worker/worker.mjs');
 const shell=await (async()=>{const old=global.fetch;global.fetch=async u=>{const url=String(u);if(url.includes('/assets/search-ayahs.js'))return new Response('window.SITE_AYAHS=[];');if(url.includes('/assets/hadith/data/index.json'))return Response.json({books:[]});const m=url.match(/\/DAWAH-X\/([a-z-]+)\.html$/);if(m)return new Response(fs.readFileSync(path.join(root,m[1]+'.html'),'utf8'));throw Error('unexpected '+url)};
  try{return await worker.fetch(new Request('https://worker.test/',{method:'POST',headers:{Origin:'https://ebrahim-ead.github.io','CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message:'সাইটে হাদিস কোথায় পড়ব?',ids:[],pages:['hadith.html'],history:[],lookupComplete:true,allSources:true,siteSearchLimited:true})}),{ALLOWED_ORIGINS:'https://ebrahim-ead.github.io',RATE_LIMITER:{limit:async()=>({success:true})},AI:{run:async()=>({response:'হাদিস বিভাগ আছে [1]'})}}).then(r=>r.json())}finally{global.fetch=old}})();
 assert.equal(shell.grounded,true,JSON.stringify(shell));
 assert(SECTION_WHAT['hadith.html']&&DYNAMIC_PAGES.has('hadith.html'),'hadith page is a JS shell');
 assert(shell.sources.every(x=>x.path!=='hadith.html'),'shell page is not cited as if it carried the catalogue');
 console.log('assistant site map: every section ships, is described honestly, is fetchable and citable');
})().catch(e=>{console.error(e);process.exitCode=1});
