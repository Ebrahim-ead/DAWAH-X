'use strict';
// Offline integration: when a part of the whole-site search is down, the answer
// says so instead of implying that part was checked. Runs in its own process so
// no catalogue is already cached by an earlier question.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const worker=(await import('../ai-worker/worker.mjs')).default;
 const origin='https://ebrahim-ead.github.io',old=global.fetch,root=path.join(__dirname,'..');
 global.fetch=async url=>{
  const u=String(url),rel=u.replace(origin+'/DAWAH-X/','');
  if(u.endsWith('search-ayahs.js'))return new Response('window.SITE_AYAHS=[];');
  if(/\.html$/.test(rel))return new Response('<main>সাইট</main>');
  if(/^texts\/|^rel\/|^search\//.test(rel))return new Response('',{status:404});
  // Every part of the whole-site catalogue search is unavailable.
  if(rel==='youtube-videos.json'||rel==='islamic-books-catalog.js'||rel.startsWith('unified-search/'))return new Response('',{status:503});
  return new Response('',{status:503});
 };
 const env={ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:true})},
  AI:{run:async()=>({response:'উৎস পাওয়া যায়নি [1]'})}};
 const ask=message=>worker.fetch(new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},
  body:JSON.stringify({message,ids:[],pages:[],history:[],lookupComplete:true,allSources:true})}),env);
 try{
  const data=await (await ask('নামাজ')).json();
  assert.equal(data.grounded,false,JSON.stringify(data));
  assert.equal(data.partial,true);
  for(const name of ['videos','books'])assert(data.search_failures.includes(name),'failed category named: '+name);
  assert(!data.sources.some(x=>x.type==='video'||x.type==='book'),'no source is invented during an outage');
  assert(!data.answer.includes('উৎস পাওয়া যায়নি'),'no generated answer without evidence');
  console.log('whole-site assistant search: an outage is disclosed by name and no catalogue source is invented');
 }finally{global.fetch=old}
})().catch(e=>{console.error(e);process.exitCode=1});
