'use strict';
// Regression tests for actual public sample failures. These checks do not
// establish general religious correctness or semantic citation verification.
const assert=require('node:assert/strict');
(async()=>{
 const {reviewedQuestionVerse,verifyAnswer,default:worker}=await import('../ai-worker/worker.mjs');
 for(const q of ['যাকাত কাদের দেওয়া যাবে?', 'জাকাত কাদেরকে দেওয়া যায়'])assert.deepEqual(reviewedQuestionVerse(q),{kind:'quran',surah:9,verse:60},q);
 for(const q of ['সফর অবস্থায় রোজা না রাখলে কি গুনাহ হবে?', 'সফরে রোজা না রাখলে কি গুনাহ হবে?'])assert.deepEqual(reviewedQuestionVerse(q),{kind:'quran',surah:2,verse:185},q);
 for(const q of ['যাকাত কাদের দেওয়া যাবে না?', 'যাকাত কাদের দেওয়া যাবে স্বামীকে?', 'ঋণী যাকাত কাদের দেওয়া যাবে?', 'সফরে রোজা না রাখলে কি গুনাহ হবে অসুস্থ অবস্থায়?', 'সফর অবস্থায় রোজা রাখলে কি গুনাহ হবে?'])assert.equal(reviewedQuestionVerse(q),null,q);
 const refs=[{type:'quran',surah:5,verse:12,text:'বাংলা অনুবাদ: সালাত কায়েম ও যাকাত প্রদান করবে এবং আল্লাহকে উত্তম ঋণ দেবে।'},{type:'quran',surah:2,verse:177,text:'বাংলা অনুবাদ: আত্মীয় স্বজন ও ইয়াতীমদের সম্পদ দান করে।'}];
 assert.equal(verifyAnswer('সূরা ৫:১২-এ “ইয়াতীম, দরিদ্র, আল্লাহকে উত্তম ঋণ প্রদান কর” [1]।',refs).valid,false,'actual wrong quotation must fail');
 assert.equal(verifyAnswer('সূরা ৫:১২-এ “যাকাত প্রদান করবে এবং আল্লাহকে উত্তম ঋণ দেবে” [1]।',refs).valid,true,'literal source quote accepted');
 assert.equal(verifyAnswer('সূরা ৫:১২-এ “আত্মীয় স্বজন ও ইয়াতীমদের সম্পদ দান করে” [1] [2]।',refs).valid,false,'quote from another verse cannot be attributed to 5:12');
 const old=global.fetch,origin='https://ebrahim-ead.github.io',seen=[];
 global.fetch=async u=>{u=String(u);seen.push(u);
  if(u.endsWith('/suras/9.json'))return Response.json({n:9,bnName:'আত-তাওবা',verses:[{a:60,bn:'সদকা তো শুধু ফকীর ও মিসকীনদের জন্য।'}]});
  if(u.endsWith('/suras/2.json'))return Response.json({n:2,bnName:'আল-বাকারা',verses:[{a:185,bn:'অসুস্থ থাকলে বা সফরে থাকলে অন্য দিনগুলোতে এ সংখ্যা পূরণ করবে।'}]});
  return new Response('',{status:503});
 };
 let calls=0;const env={ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:true})},AI:{run:async()=>{calls++;return {response:'NOT_ENOUGH_INFORMATION'}}}};
 const run=async(message,extra={})=>{const req=new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message,ids:[],pages:[],history:[],lookupComplete:true,allSources:true,...extra})});return (await worker.fetch(req,env)).json()};
 try{
  let d=await run('যাকাত কাদের দেওয়া যাবে?');assert.equal(d.grounded,true);assert.equal(d.sources[0].verse,60);assert.match(d.answer,/সদকা তো শুধু ফকীর ও মিসকীনদের জন্য।/);assert.equal(calls,0);
  d=await run('সফরে রোজা না রাখলে কি গুনাহ হবে?');assert.equal(d.grounded,true);assert.equal(d.sources[0].verse,185);assert.match(d.answer,/অন্য দিনগুলোতে এ সংখ্যা পূরণ করবে/);assert.equal(calls,0);
  seen.length=0;await run('যাকাত কাদের দেওয়া যাবে?',{sourceFilter:'hadith'});assert(!seen.some(u=>u.endsWith('/suras/9.json')),'do not bypass hadith-only filter');
  seen.length=0;d=await run('যাকাত কাদের দেওয়া যাবে?',{history:[{role:'user',content:'অন্য বিষয়'},{role:'assistant',content:'আগের কথা'}]});assert.equal(d.sources[0].verse,60,'a new standalone question works in an existing chat');
  seen.length=0;await run('আমার ক্ষেত্রে?',{history:[{role:'user',content:'যাকাত কাদের দেওয়া যাবে?'},{role:'assistant',content:'আগের কথা'}]});assert(!seen.some(u=>u.endsWith('/suras/9.json')),'do not treat an ambiguous follow-up as the standalone question');
  global.fetch=async()=>new Response('',{status:503});d=await run('যাকাত কাদের দেওয়া যাবে?');assert.equal(d.grounded,false,'source outages must not produce a fabricated answer');
 }finally{global.fetch=old}
 console.log('Reviewed public samples: exact verse routes, exclusions, citation quote checks and source failure pass');
})().catch(e=>{console.error(e);process.exitCode=1});
