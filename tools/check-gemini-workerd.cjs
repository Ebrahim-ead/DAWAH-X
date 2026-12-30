'use strict';
// Disposable workerd and synthetic secret; no production request is made.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),{Miniflare}=require('miniflare');
(async()=>{
 let mf;const seen=[];
 // The first request to the first model answers with a used-up quota, so the
 // adapter's model chain is exercised in the real runtime: the next model in
 // the list must answer, with the same synthetic key, and nothing is logged.
 const server=http.createServer((req,res)=>{let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
  const first=!seen.some(x=>x.url===req.url);
  seen.push({url:req.url,key:req.headers['x-goog-api-key'],payload:JSON.parse(body)});
  if(first&&/gemini-2\.5-flash-lite/.test(req.url)){res.statusCode=429;return res.end('{}')}
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify({candidates:[{finishReason:'STOP',content:{parts:[{text:'পরীক্ষা [1]'}]}}]}));
 })});
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  // Point every Gemini model endpoint at the local mock; the adapter walks a
  // short model chain, so the origin is what must be swapped, not one URL.
  const helper=fs.readFileSync('ai-worker/gemini.mjs','utf8').replace(/^export /gm,'').replace('https://generativelanguage.googleapis.com',`http://127.0.0.1:${port}`);
  const script=helper+`\nexport default {async fetch(){const ai=answerAI({GEMINI_ENABLED:'true',gem:'disposable-test-key-0123456789abcd',AI:{run(){throw Error('unexpected fallback')}}},'primary');const result=await ai.run('primary',{messages:[{role:'system',content:'test system'},{role:'user',content:'test question'}],max_tokens:12});return new Response(result.response)}};`;
  mf=new Miniflare({modules:true,script,compatibilityDate:'2025-04-01'});
  const res=await mf.dispatchFetch('http://test/');
  assert.equal(res.status,200);
  assert.equal(await res.text(),'পরীক্ষা [1]');
  assert.equal(seen.length,2,'one exhausted model hands over to the next');
  assert(seen.every(x=>x.key==='disposable-test-key-0123456789abcd'),'the key travels with the chain');
  // The chain may be edited as Google retires free models; what must hold is
  // that the first model is asked once, then a different one takes over.
  assert.match(seen[0].url,/gemini-[a-z0-9.-]+:generateContent/);
  assert.notEqual(seen[1].url,seen[0].url,'a spent model hands over to the next different model');
  assert.equal(seen[1].payload.contents[0].parts[0].text,'test question');
  assert.equal(seen[1].payload.systemInstruction.parts[0].text,'test system');
  console.log('Gemini adapter: actual workerd fetch, quota hand-over and response parsing pass (local mock only)');
 }finally{if(mf)await mf.dispose();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
