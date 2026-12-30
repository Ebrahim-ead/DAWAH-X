'use strict';
// Answer engine order with a disposable OpenRouter, Gemini and Workers AI mock.
// No real network, no real key: this proves routing and disclosure, never the
// religious accuracy of an answer.
const assert=require('node:assert/strict');
(async()=>{
 const {default:worker}=await import('../ai-worker/worker.mjs');
 const {answerModelFor,openRouterModels}=await import('../ai-worker/providers.mjs');
 const origin='https://ebrahim-ead.github.io',KEY='or-test-'+'k'.repeat(40);
 const old=global.fetch;
 let gem=[],or=[],cf=[],logged=[];
 const gemini=(status,text)=>status===200?Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text}]}}]}):new Response('',{status});
 const openRouter=(status,text)=>status===200?Response.json({choices:[{finish_reason:'stop',message:{content:text}}],usage:{completion_tokens:12}}):new Response('',{status});
 global.fetch=async(input,options)=>{
  const url=String(input);
  if(url.startsWith('https://generativelanguage.googleapis.com/')){gem.push({url,headers:options.headers,body:JSON.parse(options.body)});return gem.shiftResult()}
  if(url.startsWith('https://openrouter.ai/')){or.push({url,headers:options.headers,body:JSON.parse(options.body)});return or.shiftResult()}
  // Any non-AI source: one site page is enough evidence for this routing test.
  return new Response('<html><body><main><h1>DAWAH X</h1><p>সালাত সম্পর্কিত সাইটের পাঠ।</p></main></body></html>',{headers:{'Content-Type':'text/html'}});
 };
 // Small helper: queue results in the order the adapters ask for them.
 const queue=(box,list)=>{let i=0;box.shiftResult=()=>list[Math.min(i++,list.length-1)]};
 const envAI={run:async(model,args)=>{cf.push({model,args});const next=envAI.next();if(next instanceof Error)throw next;return next}};
 let cfQueue=[];
 envAI.next=()=>cfQueue.shift();
 const env={ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:true})},AI:envAI,GEMINI_ENABLED:'true',gem:'disposable-gemini-key',OPENROUTER_ENABLED:'true',OPENROUTER_MODELS:'openrouter/free',key:KEY};
 const reset=()=>{gem=[];or=[];cf=[];cfQueue=[]};
 // A client without the notice sends no version at all, exactly as older cached
 // copies of assistant.js do.
 const ask=async(notice='multi-v1',e=env)=>{
  const r=await worker.fetch(new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message:'নামাজ কী?',ids:[],pages:['about.html'],history:[],lookupComplete:true,...(notice?{privacyNoticeVersion:notice}:{})})}),e);
  return {status:r.status,body:await r.json()};
 };

 try{
  // 1. Gemini answers: no other provider is touched, and no key leaves Cloudflare.
  reset();queue(gem,[gemini(200,'জেমিনাই উত্তর [1]।')]);
  let r=await ask();assert.equal(r.body.answer,'জেমিনাই উত্তর [1]।');assert.equal(gem.length,1);assert.equal(or.length,0,'OpenRouter must not be asked while Gemini answers');assert.equal(cf.length,0);
  assert.equal(gem[0].headers['x-goog-api-key'],'disposable-gemini-key');

  // 2. Only when Gemini's own quota is spent does the request move on — and
  //    OpenRouter is the next supply, not Workers AI.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);queue(or,[openRouter(200,'ওপেনরাউটার উত্তর [1]।')]);
  r=await ask();assert.equal(r.body.answer,'ওপেনরাউটার উত্তর [1]।');assert(gem.length>=2,'every Gemini model is tried before any outside provider');assert.equal(new Set(gem.map(x=>x.url)).size,gem.length,'each Gemini model once');assert.equal(or.length,1);assert.equal(cf.length,0,'Workers AI is the last line, not the second');
  // A configured list of one router name no longer means every fallback answer comes
  // from a model nobody chose: the built-in free models lead, the router stays last.
  assert.equal(or[0].body.model,'google/gemma-4-31b-it:free','a named free model is asked before the random router');assert.equal(or[0].headers.Authorization,'Bearer '+KEY);assert(or[0].body.messages.some(m=>/ONLY using facts/.test(m.content)),'the same grounded rules reach the second provider');assert.equal(or[0].body.max_tokens>0,true);

  // 3. OpenRouter itself spent: Workers AI still answers.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);queue(or,[new Response('',{status:429})]);cfQueue=[{response:'ওয়ার্কার্স এআই উত্তর [1]'}];
  r=await ask();assert.equal(r.body.answer,'ওয়ার্কার্স এআই উত্তর [1]');assert.equal(cf.length,1);

  // 4. A transient Gemini outage also moves on, but it is never called a quota.
  reset();queue(gem,[new Error('sensitive network error'),new Error('sensitive network error')]);queue(or,[openRouter(200,'অন্য ইঞ্জিন [1]।')]);
  r=await ask();assert.equal(r.body.answer,'অন্য ইঞ্জিন [1]।');assert(!JSON.stringify(r).includes('sensitive'));

  // 5. Empty or reasoning-only replies are not answers.
  reset();queue(gem,[gemini(200,'   '),Response.json({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'ভাবনা'}]}}]})]);queue(or,[openRouter(200,'')]);cfQueue=[{response:'শেষ ভরসা [1]'}];
  r=await ask();assert.equal(r.body.answer,'শেষ ভরসা [1]');assert(or.length>=1&&cf.length===1,'an empty OpenRouter reply falls through');

  // 6. Every engine spent on quota is reported as a quota; a mixed failure is not.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);queue(or,[new Response('',{status:429})]);// Both Workers AI attempts report the daily quota, so the reader is told the truth.
  cfQueue=[Object.assign(new Error('spent'),{code:4006})];
  r=await ask();assert.equal(r.status,502);assert.equal(r.body.model_reason,'quota','an exhausted quota is disclosed honestly');assert.equal(Array.isArray(r.body.candidates),true,'candidates survive an outage');
  reset();queue(gem,[new Error('network'),new Error('network')]);queue(or,[new Response('',{status:500})]);cfQueue=[new Error('network')];
  r=await ask();assert.equal(r.status,502);assert.equal(r.body.model_reason,undefined,'an outage is not a quota');

  // 7. Older cached clients never reach an outside provider.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);cfQueue=[{response:'পুরোনো ক্লায়েন্ট [1]'}];
  r=await ask('gemini-v1');assert.equal(r.body.answer,'পুরোনো ক্লায়েন্ট [1]');assert.equal(or.length,0,'gemini-v1 clients stay on Workers AI');
  // No notice at all: the engine is Workers AI itself, so no outside provider
  // can be reached even if pages and scripture come back empty.
  reset();
  assert.equal(answerModelFor(env,undefined),env.AI,'a client without the notice reaches no outside provider');
  assert.equal(answerModelFor(env,''),env.AI);
  // gemini-v1 may use Gemini (it agreed to that) but never OpenRouter.
  reset();queue(gem,[gemini(200,'পুরোনো নোটিস [1]।')]);
  r=await ask('gemini-v1');assert.equal(r.body.answer,'পুরোনো নোটিস [1]।');assert.equal(or.length,0);

  // 8. Model names are constrained: only free ids are ever requested.
  assert.deepEqual(openRouterModels({OPENROUTER_MODELS:'openrouter/free'}),['google/gemma-4-31b-it:free','qwen/qwen3.8-27b:free','openrouter/free'],'naming only the router cannot remove the named free models');
  assert.deepEqual(openRouterModels({OPENROUTER_MODELS:'x/y0:free'}).at(-1),'openrouter/free','naming one model cannot remove the last resort');
  assert(openRouterModels({OPENROUTER_MODELS:'x/y0:free,x/y1:free,x/y2:free,x/y3:free,x/y4:free,x/y5:free'}).length<=6,'the list stays bounded');
  assert(openRouterModels({OPENROUTER_MODELS:'x/y0:free,openai/gpt-4o,google/gemma-4-31b-it:free'}).every(x=>/:free$/.test(x)||x==='openrouter/free'),'a paid name can never be requested');
  const mixed=openRouterModels({OPENROUTER_MODELS:'meta-llama/llama-3.3-70b-instruct:free,openai/gpt-4o,anthropic/claude-3.5:free'});
  assert(!mixed.includes('openai/gpt-4o'),'a paid model id is refused');
  assert.deepEqual(mixed,['meta-llama/llama-3.3-70b-instruct:free','anthropic/claude-3.5:free','google/gemma-4-31b-it:free','qwen/qwen3.8-27b:free','openrouter/free'],'the owner keeps the lead, the built-in free models follow, the router stays last');
  // With nothing configured, the spare free engines are used and the free
  // router stays last, because it picks a model at random.
  const defaults=openRouterModels({});
  assert(defaults.length>=2&&defaults.at(-1)==='openrouter/free','the free router is the safe last resort');
  assert(defaults.every(x=>/:free$/.test(x)||x==='openrouter/free'),'only free ids are ever requested');
  assert(defaults.length<=6);
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);queue(or,[openRouter(200,'ফ্রি মডেল [1]।')]);
  r=await ask('multi-v1',{...env,OPENROUTER_MODELS:'openai/gpt-4o'});assert.equal(or[0].body.model,'google/gemma-4-31b-it:free','an all-paid list falls back to the built-in free models');

  // 9b. Several keys: a spent key hands over to the next one, and no key
  //     appears in a response or an error.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);
  let keyTurn=0;const keyOrder=[];
  global.fetch=async(input,options)=>{
   const url=String(input);
   if(url.startsWith('https://generativelanguage.googleapis.com/'))return gem.shiftResult();
   if(url.startsWith('https://openrouter.ai/')){or.push({url,headers:options.headers,body:JSON.parse(options.body)});keyOrder.push(options.headers.Authorization);
    return keyTurn++===0?new Response('',{status:429}):openRouter(200,'দ্বিতীয় চাবি [1]।')}
   return new Response('<html><body><main><p>সালাত সম্পর্কিত সাইটের পাঠ।</p></main></body></html>',{headers:{'Content-Type':'text/html'}});
  };
  const threeKeys={...env,key:'or-first-'+'a'.repeat(30),key2:'or-second-'+'b'.repeat(30)};
  r=await ask('multi-v1',threeKeys);assert.equal(r.body.answer,'দ্বিতীয় চাবি [1]।');
  assert.deepEqual(keyOrder,['Bearer '+threeKeys.key,'Bearer '+threeKeys.key2],'a spent key moves to the next key');
  assert(!JSON.stringify(r).includes('or-second-')&&!JSON.stringify(r).includes('or-first-'),'no key may appear in a response');
  // A failure that is not a quota does not burn the remaining keys.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);keyTurn=0;keyOrder.length=0;
  global.fetch=async(input,options)=>{
   const url=String(input);
   if(url.startsWith('https://generativelanguage.googleapis.com/'))return gem.shiftResult();
   if(url.startsWith('https://openrouter.ai/')){keyOrder.push(options.headers.Authorization);return new Response('',{status:500})}
   return new Response('<html><body><main><p>পাঠ।</p></main></body></html>',{headers:{'Content-Type':'text/html'}});
  };
  cfQueue=[{response:'ওয়ার্কার্স [1]'}];
  r=await ask('multi-v1',threeKeys);assert.equal(r.body.answer,'ওয়ার্কার্স [1]');
    // an outage is not a spent key: it must not be paid for by burning the other
    // keys' daily free allowance
    assert.equal(new Set(keyOrder).size,1,'a non-quota failure does not move on to the next key: '+keyOrder.join(','));
    assert(keyOrder.length<=3,'and the reader is not kept waiting through the whole grid of names: '+keyOrder.length);

  // 8b. Spare free engines are tried before the random free router, and a model
  //     this key cannot use (400) moves on with the same key without burning it.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429}),new Response('',{status:429}),new Response('',{status:429})]);
  const tried=[];let n=0;
  global.fetch=async(input,options)=>{
   const url=String(input);
   if(url.startsWith('https://generativelanguage.googleapis.com/'))return gem.shiftResult();
   if(url.startsWith('https://openrouter.ai/')){const body=JSON.parse(options.body);tried.push(body.model);
    if(n++===0)return new Response('',{status:400});
    return Response.json({choices:[{finish_reason:'stop',message:{content:'দ্বিতীয় ফ্রি মডেল [1]'}}]})}
   return new Response('<html><body><main><p>পাঠ।</p></main></body></html>',{headers:{'Content-Type':'text/html'}});
  };
  cfQueue=[];
  r=await ask('multi-v1',{...env,OPENROUTER_MODELS:undefined});assert.equal(r.body.answer,'দ্বিতীয় ফ্রি মডেল [1]');
  assert.deepEqual(tried,['google/gemma-4-31b-it:free','qwen/qwen3.8-27b:free'],'a model the key cannot use moves on to the next spare');
  assert.equal(tried.length,2,'at most a few tries: each one spends a free request');

  // 9. A missing or malformed key disables the provider instead of failing open.
  for(const key of ['', 'short', 'has space in it']){
   const e={...env,key};reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);cfQueue=[{response:'চাবিহীন [1]'}];
   r=await ask('multi-v1',e);assert.equal(r.body.answer,'চাবিহীন [1]',key);assert.equal(or.length,0,'no key, no outside request');
  }
  // With the switch off, OpenRouter is never called even when Gemini is spent.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);cfQueue=[{response:'বন্ধ সুইচ [1]'}];
  r=await ask('multi-v1',{...env,OPENROUTER_ENABLED:'false'});assert.equal(r.body.answer,'বন্ধ সুইচ [1]');assert.equal(or.length,0,'a disabled provider is never asked');
  // The key never appears in any response body.
  reset();queue(gem,[new Response('',{status:429}),new Response('',{status:429})]);queue(or,[new Response('',{status:401})]);cfQueue=[{response:'উত্তর [1]'}];
  r=await ask();assert(!JSON.stringify(r).includes(KEY));
 }finally{global.fetch=old}
 console.log('answer engines: Gemini first, OpenRouter only after its quota, Workers AI last, free ids only and no key leakage');
})().catch(e=>{console.error(e);process.exitCode=1});
