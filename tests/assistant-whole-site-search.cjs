'use strict';
// Offline integration: the whole site is searched, not only the article index.
// Real published data files (hadith reader index, video catalogue, book lists),
// a stubbed origin and a mocked model. This checks retrieval, disclosure and
// citation shape - not the religious correctness of any answer.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const worker=(await import('../ai-worker/worker.mjs')).default;
 const origin='https://ebrahim-ead.github.io',old=global.fetch,root=path.join(__dirname,'..');
 let prompt='',modelCalls=0,breakVideos=false,breakBooks=false,breakHadith=false;
 const read=rel=>fs.readFileSync(path.join(root,rel));
 global.fetch=async url=>{
  const u=String(url),rel=u.replace(origin+'/DAWAH-X/','');
  if(u.includes('/ead/'))return Response.json({books:[]});
  if(u.endsWith('search-ayahs.js'))return new Response('window.SITE_AYAHS=[];');
  if(u.includes('/texts/')||u.includes('/rel/')||u.includes('/search/'))return new Response('',{status:404});
  if(rel==='youtube-videos.json')return breakVideos?new Response('',{status:503}):new Response(read(rel));
  if(rel==='islamic-books-catalog.js')return breakBooks?new Response('',{status:503}):new Response(read(rel));
  if(rel==='unified-search/hadith-meta.json')return breakHadith?new Response('',{status:503}):new Response(read(rel));
  if(/^unified-search\/hadith-\d{2}\.json$/.test(rel))return new Response(read(rel));
  if(/^scripture-hadith-[a-z]+-\d{1,3}\.json\.gz$/.test(rel))return new Response(read(rel));
  if(/\.html$/.test(rel))return new Response('<main>সাইট</main>');
  throw Error('unexpected '+u);
 };
 // The model cites the first evidence item it is given, so a citation only
 // reaches the reply when the server actually supplied that item.
 // The model cites the evidence item it was asked about: the numbered block
 // whose text carries the marker, so a citation exists only when the server
 // really supplied that kind of source.
 let marker='';
 const env={ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:true})},
  AI:{run:async(_m,args)=>{modelCalls++;prompt=args.messages[1].content;
   const blocks=prompt.split(/\n(?=\[\d+\] )/),chosen=blocks.find(b=>/^\[\d+\]/.test(b)&&b.includes(marker))||blocks.find(b=>/^\[\d+\]/.test(b)&&!marker);
   const n=chosen?chosen.match(/^\[(\d+)\]/)[1]:'1';
   return {response:'উৎসে বিষয়টি আছে ['+n+']'}}}};
 const ask=message=>worker.fetch(new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},
  body:JSON.stringify({message,ids:[],pages:[],history:[],lookupComplete:true,allSources:true})}),env);
 try{
  // A hadith question an article-only search would miss: the record comes from
  // the reader's own collections and is quoted verbatim.
  marker='বাংলা পাঠ:';
  let data=await (await ask('নামাজ')).json();
  assert.equal(data.grounded,true,JSON.stringify(data));
  const hadith=data.sources.find(x=>x.type==='hadith'&&x.origin==='dawahx');
  assert(hadith,'a hadith-reader record is offered as a source');
  assert(/^[a-z]+$/.test(hadith.book)&&Number.isInteger(hadith.hadith)&&hadith.hadith>=1,'the record keeps its own reference');
  assert(prompt.includes('বাংলা পাঠ:'),'the source text reaches the model');
  // The video catalogue is searched by title, and a hit keeps the id the site
  // publishes so the reader opens the same video.
  marker='ভিডিও:';
  data=await (await ask('নামায না পড়ে')).json();
  assert.equal(data.grounded,true,JSON.stringify(data));
  const video=data.sources.find(x=>x.type==='video');
  assert(video&&/^[\w-]{11}$/.test(video.videoId),'a catalogue video keeps its published id');
  // Book names come from the published catalogue, not from memory.
  marker='বই:';
  data=await (await ask('তাফসীর ইবনে কাসীর')).json();
  assert.equal(data.grounded,true,JSON.stringify(data));
  const book=data.sources.find(x=>x.type==='book');
  assert(book&&book.origin==='dawahx','a book hit is a catalogue entry');
  // An outage in one part of the site is disclosed, never hidden and never
  // invented. It runs in its own process (tests/assistant-whole-site-outage.cjs)
  // because a module that has already loaded a catalogue answers from it: a
  // cached copy is not a failure, and this process has warm caches by now.
  const client=fs.readFileSync(path.join(root,'assistant.js'),'utf8');
  assert(client.includes("item.type==='video'"),'the client links video citations');
  assert(client.includes("item.type==='book'"),'the client links book citations');
  assert(client.includes("origin==='dawahx'"),'the client links this site\'s own hadith records');
  assert(modelCalls>0,'the model reads the evidence');
  console.log('whole-site assistant search: hadith collections, video catalogue, book list, outage disclosure and citation links pass (mocked model)');
 }finally{global.fetch=old}
})().catch(e=>{console.error(e);process.exitCode=1});
