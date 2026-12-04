'use strict';
// A rejected answer must say why (a fixed code, no model text), the retry must
// be steered by that reason, and a reader must never be left with a dead end
// when a source can be quoted verbatim instead.
const assert=require('node:assert/strict');
(async()=>{
 const {verifyAnswer,default:worker}=await import('../ai-worker/worker.mjs');
 const articles=[{type:'article',key:'11111111111111',title:'উৎস এক'},{type:'article',key:'22222222222222',title:'উৎস দুই'},{type:'article',key:'33333333333333',title:'উৎস তিন'},{type:'article',key:'44444444444444',title:'উৎস চার'}];
 // A normal answer with one unsupported closing sentence is not an invented claim.
 assert.equal(verifyAnswer('যাকাত প্রদান করা কর্তব্য [1], [2]। সুতরাং, যাকাত প্রদান করা কর্তব্য।',articles).valid,true,'a single concluding sentence is allowed');
 assert.equal(verifyAnswer('যাকাত প্রদান করা কর্তব্য [1]। সুতরাং, এটি কর্তব্য। পরিশেষে এটি গুরুত্বপূর্ণ।',articles).valid,true,'a conclusion may run on in one paragraph');
 // Several unreferenced statements after the last mark are still rejected.
 assert.equal(verifyAnswer('তাওহীদের গুরুত্ব অপরিসীম [1]। এটি মানুষকে আত্মমর্যাদা শেখায়। আধুনিক জীবনে এটি প্রশান্তি দেয়।',articles).valid,false,'two unreferenced statements are rejected');
 // Every rejection carries a fixed, machine-readable reason.
 const reasons={
  'প্রথম বাক্য। দ্বিতীয় বাক্য।':undefined,
  'উত্তর [9]':undefined,
  'নামাজের সময় হাত বুকের উপর বাঁধতে হয় [1]।':undefined,
 };
 const bad=verifyAnswer('কোনো তথ্য [৯]',articles);assert.equal(bad.valid,false);assert.equal(bad.reason,'citation_out_of_range');
 const missing=verifyAnswer('উত্তর কোনো Citation ছাড়া।',articles);assert.equal(missing.valid,false);assert.equal(missing.reason,'missing_citation');
 const hand=verifyAnswer('নামাজের সময় হাত বুকের উপর বাঁধতে হয় [1]।',articles);assert.equal(hand.valid,false);assert.equal(hand.reason,'reviewed_hand_position');
 // A reason must never contain model output or a source excerpt.
 for(const code of [bad.reason,missing.reason,hand.reason])assert(/^[a-z_]{3,40}$/.test(code),'reason is a fixed code: '+code);

 // Live review of a "জুমার দিনের ফজিলত" answer: a quotation attributed to a
 // hadith with only an article cited, a claim that no authentic hadith exists,
 // and paragraphs about unrelated occasions.
 assert.equal(verifyAnswer('হাদিসে এসেছে, জুমার দিনে গোসল করলে গোনাহ মাফ হয় [1]।',articles).reason,'hadith_claim_unattributed');
 assert.equal(verifyAnswer('জুমার দিনে কোনো সহিহ হাদিস পাওয়া যায়নি [3]।',articles).reason,'negative_existence_claim');
 const jumua=verifyAnswer('জুমার দিনের ফজিলত অনেক [1]।\n\nআরাফার দিনের ফজিলতও অনেক [3]।',articles,'জুমার দিনের ফজিলত কী');
 assert.equal(jumua.valid,true,'the asked occasion is kept');
 assert(!jumua.answer.includes('আরাফা'),'a paragraph about another occasion is dropped');
 const onlyOther=verifyAnswer('আরাফার দিনে রোজা রাখা ফজিলতপূর্ণ [3]।',articles,'জুমার দিনের ফজিলত কী');
 assert.equal(onlyOther.reason,'other_occasion','an answer only about another occasion is rejected');
 // The chat bubble shows plain text, so presentation markers must not leak.
 const md=verifyAnswer('**সুদের হুকুম**\n\n### কোরআনে\n* “সূদ খেয়ো না” [1]',articles);
 assert.equal(md.valid,true);
 assert(!md.answer.includes('**')&&!md.answer.includes('###'),'markdown markers are removed');
 assert.equal(md.answer,'সুদের হুকুম\nকোরআনে\n• “সূদ খেয়ো না” [1]','wording is untouched');
 const origin='https://ebrahim-ead.github.io',old=global.fetch;
 const article=key=>({t:'গীবত থেকে বাঁচার উপায়',h:'<p>উত্তর : গীবত থেকে বাঁচতে জিহ্বাকে সংযত রাখা ও অন্যের দোষ আলোচনা বর্জন করা কর্তব্য। কারো অনুপস্থিতিতে তার দোষ বলা গীবত, আর তা থেকে বিরত থাকা ঈমানের দাবি।</p>'});
 const env=(reply)=>({ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:true})},AI:{run:async()=>({response:reply})}});
 const ask=async(message,ids,ai)=>{const request=new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message,ids,pages:[],history:[],lookupComplete:true,allSources:true,scriptureSearch:true,siteSearchLimited:true})});return (await worker.fetch(request,{...env(''),AI:ai})).json()};
 try{
  global.fetch=async u=>{u=String(u);
   const m=u.match(/^https:\/\/ebrahim-ead\.github\.io\/DAWAH-X\/texts\/([a-f0-9]{3})\.json$/);
   // A relevant article whose answer section is too short to quote in full.
   if(m&&m[1]==='222')return Response.json({22222222222222:{t:'গীবত থেকে বাঁচার উপায়',h:'<p>উত্তর : গীবত থেকে বাঁচার উপায় হলো জিহ্বা সংযত রাখা।</p>'}});
   if(m)return Response.json({11111111111111:article()});
   if(u.endsWith('/assets/search-ayahs.js'))return new Response('window.SITE_AYAHS=[];');
   if(u.endsWith('/assets/hadith/data/index.json'))return Response.json({books:[]});
   const s=u.match(/^https:\/\/ebrahim-ead\.github\.io\/DAWAH-X\/hadith-search\/(?:meta|\d\d)\.json$/);
   if(s)return new Response('{}');
   if(/youtube-videos\.json$/.test(u))return Response.json([]);
   if(/islamic-books-catalog\.js$/.test(u))return new Response('window.ISLAMIC_BOOKS=[];');
   return new Response('',{status:503});
  };
  // First answer fails a reviewed guard, the retry still fails: the reader must
  // get the source's own words, labelled, never the rejected text.
  let seen=[];
  const ai={run:async(_m,args)=>{seen.push(args.messages.at(-1).content);return {response:'গীবত থেকে বাঁচার উপায় বাড়ীর বাইরে না যাওয়া [1]।'}}};
  const data=await ask('গীবত কী এবং গীবত থেকে বাঁচার উপায় কী?',['11111111111111'],ai);
  assert.equal(data.grounded,false);
  assert.equal(data.verification_failed,true);
  assert.equal(data.mode,'source_quote','a verbatim source quotation is offered instead of a dead end');
  assert.match(data.answer,/যাচাই করা হয়নি/,'the quotation is labelled as unverified');
  assert.match(data.answer,/জিহ্বাকে সংযত রাখা/,'the quoted text comes from the source');
  assert(!data.answer.includes('বাড়ীর বাইরে'),'the rejected answer is never shown');
  assert.deepEqual(data.sources.map(x=>x.key),['11111111111111'],'only the quoted source is listed');
  // The retry was steered by the exact failed check, and the rejected answer was
  // not passed back to the model.
  assert.match(seen[1],/do not advise isolating oneself/i);
  assert(!seen[1].includes('বাড়ীর বাইরে'));

  // A citation the evidence does not have, and no article long enough to quote
  // in full: the honest failure stays, and nothing is invented.
  seen=[];
  const ai2={run:async()=>({response:'গীবত থেকে বাঁচার উপায় [7]।'})};
  const none=await ask('গীবত কী এবং গীবত থেকে বাঁচার উপায় কী?',['22222222222222'],ai2);
  assert.equal(none.verification_failed,true);
  assert.notEqual(none.mode,'source_quote');
  assert(none.answer.includes('নির্ভরযোগ্যভাবে')&&none.answer.includes('যাচাই'),'the honest failure message stays');
  console.log('assistant verification diagnostics: fixed reasons, reason-steered retry and labelled source fallback pass');
 }finally{global.fetch=old}
})().catch(e=>{console.error(e);process.exitCode=1});
