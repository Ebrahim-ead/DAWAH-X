'use strict';
// When every answer engine refuses, the reader must still get a route to the
// site's own text — never a bare technical error, and never a fabricated ruling.
const assert=require('node:assert/strict');
(async()=>{
 const worker=(await import('../ai-worker/worker.mjs')).default,origin='https://ebrahim-ead.github.io',old=global.fetch;
 const ask=async(message,ai)=>{const request=new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message,ids:['034d218703d000'],history:[],lookupComplete:true})});return (await worker.fetch(request,{ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:true})},AI:ai})).json()};
 try{
  global.fetch=async()=>Response.json({'034d218703d000':{t:'নামাজের উৎস',h:'<p>সালাত সম্পর্কিত উৎসের পাঠ।</p>'}});
  // A spent free quota: the reader is told, and pointed at the site's own pages.
  let calls=0;
  let data=await ask('নামাজের নিয়ম কী?',{run:async()=>{calls++;throw Object.assign(new Error('private provider text'),{reason:'quota'})}});
  assert.equal(calls,2,'a spent quota is not retried: one attempt per engine');
  assert.equal(data.model_reason,'quota');
  assert.match(data.answer,/নামাজ/,'the guidance names the subject the question is about');
  assert.match(data.answer,/সীমা শেষ/);
  assert(!JSON.stringify(data).includes('private provider text'),'provider text is never exposed');
  assert(!data.grounded,'guidance is not a grounded answer');
  // 'মা' must not match inside 'নামাজ'.
  data=await ask('নামাজ কত ওয়াক্ত?',{run:async()=>{throw Object.assign(new Error('down'),{})}});
  assert(!/পরিবার ও আত্মীয়/.test(data.answer||''),'whole-word matching for short words');
  assert.equal(data.model_reason,undefined,'an outage is not reported as a spent quota');
  // A question with no known topic still gets the honest candidate list.
  data=await ask('কোয়ান্টামফটোনিক্স কী?',{run:async()=>{throw Object.assign(new Error('down'),{})}});
  assert.equal(data.error_code,'model_unavailable');
  assert.equal(data.answer,undefined,'no guidance is invented for an unrelated question');
  // A transient failure is retried on the same model before moving on.
  let n=0;
  data=await ask('নামাজ কী?',{run:async()=>{n++;if(n===1)throw new Error('busy');return {response:'উৎসের তথ্য [1]'}}});
  assert.equal(n,2);assert.equal(data.grounded,true);
  // A failing rate-limit binding must not drop the visitor's question.
  let limiterCalls=0;
  const flaky={ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>{limiterCalls++;if(limiterCalls===1)throw new Error('binding unavailable');return {success:true}}},AI:{run:async()=>({response:'উৎসের তথ্য [1]'})}};
  const ok=await (await worker.fetch(new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message:'নামাজ কী?',ids:['034d218703d000'],history:[],lookupComplete:true})}),flaky)).json();
  assert.equal(limiterCalls,2,'a transient limiter failure is retried once');
  assert.equal(ok.grounded,true,'the question is still answered');
  // When the limiter is down for good, the answer is served rather than a 503.
  const down={ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>{throw new Error('down')}},AI:{run:async()=>({response:'উৎসের তথ্য [1]'})}};
  const served=await worker.fetch(new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message:'নামাজ কী?',ids:['034d218703d000'],history:[],lookupComplete:true})}),down);
  assert.equal(served.status,200,'a rate-limit outage is not reported as a service failure');
  // The per-request upstream budget: whole-site search must report a bounded
  // result rather than let Cloudflare refuse the whole request.
  {
   const {sourceBytes}=await import('../ai-worker/source-fetch.mjs');
   const mirrors=new Set();mirrors.fetches=0;
   const fetchOld=global.fetch;let upstream=0;
   global.fetch=async()=>{upstream++;return new Response('{}',{status:200,headers:{'content-type':'application/json'}})};
   try{
    for(let i=0;i<10;i++)await sourceBytes('https://ebrahim-ead.github.io/DAWAH-X/search/meta.json',1024*1024,mirrors);
    assert(upstream<=44,'upstream reads stay inside the fixed budget');
    mirrors.fetches=44;let blocked=null;
    try{await sourceBytes('https://ebrahim-ead.github.io/DAWAH-X/search/meta.json',1024,mirrors)}catch(e){blocked=e}
    assert(blocked&&blocked.budget===true,'a spent budget is reported as a bounded search, not a crash');
   }finally{global.fetch=fetchOld}
  }
  // A request that has already spent its time budget skips the optional
  // catalogue sweep and says so, instead of dying on the Worker's time limit.
  {
   const slowOld=Date.now;let tick=0;
   Date.now=()=>{tick+=7000;return slowOld()+tick};
   try{
    const req=new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message:'জুমার দিনের ফজিলত কী',ids:['034d218703d000'],history:[],lookupComplete:true,allSources:true,scriptureSearch:true})});
    const limited=await (await worker.fetch(req,{ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:true})},AI:{run:async()=>({response:'উৎসের তথ্য [1]'})}})).json();
    assert.equal(limited.search_limited,true,'a skipped catalogue sweep is disclosed as a limited search');
   }finally{Date.now=slowOld}
  }
  console.log('assistant outage guidance: quota is not retried, outages are, and a route is always offered');
 }finally{global.fetch=old}
})().catch(e=>{console.error(e);process.exitCode=1});
