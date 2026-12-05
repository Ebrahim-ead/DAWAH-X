'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=(name)=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
(async()=>{
 const worker=(await import('../ai-worker/worker.mjs')).default,old=global.fetch,origin='https://ebrahim-ead.github.io',records=[];
 let answer='NOT_ENOUGH_INFORMATION',failPut=false,rateOK=true,logRateOK=true;
 const env={ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:rateOK})},UNANSWERED_LIMITER:{limit:async()=>({success:logRateOK})},UNANSWERED_QUESTIONS:{put:async(k,v,o)=>{if(failPut)throw Error('secret details must not be logged');records.push({key:k,value:JSON.parse(v),options:o})}},AI:{run:async model=>{if(answer==='quota')throw Error('model unavailable');return {response:model==='@cf/openai/gpt-oss-20b'?'GROUNDED':answer}}}};
 const body={message:'রোজার অতিবিরল বিষয়ে জানুন',ids:[],pages:[],history:[],lookupComplete:true,allSources:true,unansweredLogging:true};
 function request(extra={}){return new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({...body,...extra})})}
 async function run(extra={},workerEnv=env){const waits=[],res=await worker.fetch(request(extra),workerEnv,{waitUntil:p=>waits.push(p)});await Promise.all(waits);return {res,data:await res.json()}}
 global.fetch=async input=>{const url=String(input);
  if(url.endsWith('/assets/search-ayahs.js'))return new Response('window.SITE_AYAHS=[[2,3,"সালাতের প্রাসঙ্গিক পাঠ"]];');
  if(url.endsWith('/assets/quran/data/suras/2.json'))return Response.json({n:2,bnName:'বাকারা',verses:[{a:3,bn:'সালাতের প্রাসঙ্গিক পাঠ'}]});
  if(url.endsWith('/assets/hadith/data/index.json'))return Response.json({books:[]});
  if(url.endsWith('/hadith-search/meta.json'))return Response.json({version:1,shards:32,books:['bukhari','muslim','abu-dawud','tirmidhi','nasai','ibn-majah','mishkat'],docs:[[0,1,1]]});
  if(/\/hadith-search\/\d\d\.json$/.test(url))return Response.json({});
  // The whole-site catalogue search is part of the same request: an empty
  // catalogue answers it without inventing a hit, so only the scripture sources
  // are what this test is about.
  if(url.endsWith('/youtube-videos.json'))return Response.json([]);
  if(url.endsWith('/islamic-books-catalog.js'))return new Response('window.ISLAMIC_BOOKS=[];');
  throw Error('unexpected source');
 };
 try{
  let d=await run({message:'রোজার অতিবিরল বিষয়ে লিখুন test@example.com 01712345678 https://example.test/page'});assert.equal(d.res.status,200);assert.equal(d.data.grounded,false);assert.equal(records.length,1);
  const {key,value,options}=records[0];assert.match(key,/^unanswered\/\d{4}-\d\d-\d\d\/[0-9a-f-]{36}$/);assert.equal(options.expirationTtl,30*86400);assert.equal(value.reason,'no_candidates');assert.equal(value.search,'bounded');assert(!JSON.stringify(value).includes('192.0.2.1'));assert(!value.question.includes('test@example.com'));assert(!value.question.includes('01712345678'));assert(!value.question.includes('https://'));assert.deepEqual(Object.keys(value).sort(),['day','question','reason','search','version']);
  // No permission is asked any more: an older cached client's «off» still records,
  // because the owner wants every real gap.
  records.length=0;await run({unansweredLogging:false});await run({unansweredLogging:undefined});
  assert(records.length>=1,'a missing or «off» preference no longer suppresses the record');
  records.length=0;await run({siteSearchFailed:true});await run({sourceFilter:'quran'});await run({message:'আরও বলুন',history:[{role:'user',content:'রোজার অতিবিরল বিষয়ে বলুন'},{role:'assistant',content:'আগের উত্তর'}]});assert.equal(records.length,0,'partial, filtered and follow-up searches still do not log');
  d=await run({unansweredLogging:'true'});assert.equal(d.res.status,400);
  d=await run({message:'নামাজ কী?'});assert.equal(d.data.grounded,false);assert.equal(records.length,1);assert.equal(records[0].value.reason,'model_abstained');
  records.length=0;answer='উত্তর [9]';d=await run({message:'নামাজ কী?'});assert(d.data.verification_failed);assert.equal(records.length,0,'invalid citations are not missing-content logs');
  answer='quota';d=await run({message:'নামাজ কী?'});assert.equal(d.res.status,502);assert.equal(records.length,0,'model failure is not missing content');
  answer='NOT_ENOUGH_INFORMATION';rateOK=false;d=await run();assert.equal(d.res.status,429);assert.equal(records.length,0);rateOK=true;
  logRateOK=false;d=await run();assert.equal(d.res.status,200);assert.equal(records.length,0,'independent write limiter throttles KV writes');logRateOK=true;
  failPut=true;const warn=console.warn;console.warn=()=>{};try{d=await run();assert.equal(d.res.status,200);assert.equal(records.length,0,'storage failure does not prevent an answer')}finally{console.warn=warn;failPut=false}
  const without={...env,UNANSWERED_QUESTIONS:undefined};d=await run({},without);assert.equal(d.res.status,200);assert.equal(records.length,0,'unconfigured binding does not collect or break responses');

// The panel asks for nothing: the failed question is kept because the owner
// decided so, and the notice says it plainly instead of asking.
{
  const client = read('assistant.js');
  assert(!/dxa-log-toggle|dxa-log-preference/.test(client), 'no permission checkbox ships');
  assert(!/localStorage/.test(client), 'and nothing about it is remembered');
  assert(/উত্তর না পাওয়া প্রশ্ন উন্নয়নের জন্য সর্বোচ্চ ৩০ দিন রাখা হতে পারে/.test(client)
    || /উত্তর না পাওয়া প্রশ্ন উন্নয়নের জন্য সর্বোচ্চ ৩০ দিন রাখা হতে পারে/.test(client),
    'the panel still says the question is kept, in plain words');
  assert(/unansweredLogging:true/.test(client), 'every request says the record may be kept');
  const policy = read('policy.html');
  assert(/আলাদা অনুমতি চাওয়া হয় না|আলাদা অনুমতি চাওয়া হয় না/.test(policy), 'and the privacy page says no permission is asked');
  assert(!/অনুমতি দিলে|পছন্দ চালু করলে|ডিফল্টভাবে বন্ধ/.test(policy), 'the old consent wording is gone');
}

  console.log('Unanswered tracker: an always-kept record, bounded search, masking, retention, outage isolation and KV failure pass');
 }finally{global.fetch=old}
})().catch(e=>{console.error(e);process.exitCode=1});
