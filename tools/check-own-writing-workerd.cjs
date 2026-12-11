'use strict';
// Run the actual gate implementation in disposable workerd with a mock limiter.
const assert=require('node:assert/strict'),fs=require('node:fs'),{Miniflare}=require('miniflare');
(async()=>{let mf;try{
 // The gate is spliced into one string, so its imports are replaced by stand-ins:
 // the data module by an empty list, and the «নিরাপত্তা» logger by a no-op. This
 // test is about the gate's answers, not about the log (that has its own test).
 const helper=fs.readFileSync('ai-worker/own-writing.mjs','utf8')
  .replace("import {OWN_WRITING_DATA} from './own-writing-data.mjs';",'const OWN_WRITING_DATA=[];')
  .replace("import {recordAttempt} from './admin-log.mjs';",'const recordAttempt=async()=>false;')
  .replace(/^export /gm,'');
 const script=helper+`\nexport default {async fetch(req){return ownWriting(req,{OWN_WRITING_PASSWORD:'disposable-only',OWN_WRITING_LIMITER:{limit:async()=>({success:true})}},'https://example.test')}};`;
 mf=new Miniflare({modules:true,script,compatibilityDate:'2025-04-01'});
 const post=password=>mf.dispatchFetch('http://test/own-writing',{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify({password})});
 let res=await post('incorrect');assert.equal(res.status,401);assert.equal(res.headers.get('Cache-Control'),'no-store');res=await post('disposable-only');assert.equal(res.status,200);assert.equal((await res.json()).url,'https://ebrahim-ead.github.io/ead/atheism.html');
 console.log('Own writing gate: real workerd crypto, body parsing and response pass with disposable bindings.');
 }finally{if(mf)await mf.dispose()}})().catch(e=>{console.error(e);process.exitCode=1});
