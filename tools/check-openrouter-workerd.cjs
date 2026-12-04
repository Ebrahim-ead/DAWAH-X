'use strict';
// Disposable workerd: the answer-engine chain must parse and run in the real
// runtime with no Gemini, one spent OpenRouter key and one working key, and a
// Workers AI that answers last. Local mock origin and synthetic keys only.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{Miniflare}=require('miniflare');
(async()=>{
 const root=path.resolve(__dirname,'..');let mf;
 const seen=[];
 const server=http.createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{
  const auth=req.headers.authorization||'';
  seen.push({auth,model:JSON.parse(body||'{}').model});
  // The first key is treated as spent; the second answers.
  if(auth.includes('spent')){res.statusCode=429;return res.end('{}')}
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'মক উত্তর [1]'}}],usage:{completion_tokens:7}}));
 })});
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  const script=fs.readFileSync(path.join(root,'ai-worker/providers.mjs'),'utf8')
   .replace(/^import .*$/gm,'')
   .replace(/^export /gm,'')
   .replace("import {answerAI, geminiModels} from './gemini.mjs';",'')
   .replace("const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';",`const OPENROUTER_URL = 'http://127.0.0.1:${port}/chat';`)
   .replace("export { geminiModels };",'const geminiModels=()=>[];')
  ; 
  const bundle=`
const geminiModels=()=>[];
const answerAI=()=>({run:async()=>{throw Object.assign(new Error('no gemini'),{reason:'quota'})}});
${script.replace(/^\s*const geminiModels=\(\)=>\[\];\s*$/m,'')}
export default {async fetch(){
 const env={AI:{run:async()=>({response:'ওয়ার্কার্স এআই [1]'})},GEMINI_ENABLED:'true',gem:'disposable',OPENROUTER_ENABLED:'true',key:'spent-key-'+'a'.repeat(30),key2:'good-key-'+'b'.repeat(30),OPENROUTER_MODELS:'openrouter/free'};
 const model=answerModelFor(env,'multi-v1');
 const first=await model.run(MODEL,{messages:[{role:'user',content:'নামাজ কী?'}],max_tokens:20});
 const bare=answerModelFor({...env,key:'',key2:''},'multi-v1');
 const last=await bare.run(MODEL,{messages:[{role:'user',content:'নামাজ কী?'}],max_tokens:20});
 const old=answerModelFor(env,'gemini-v1');
 return Response.json({text:first.response,last:last.response,model:first.model,oldClient:old.SIZE===undefined,keys:openRouterKeys(env).length});
}};`;
  mf=new Miniflare({modules:true,script:bundle,compatibilityDate:'2025-04-01'});
  const data=await (await mf.dispatchFetch('http://test/')).json();
  assert.equal(data.text,'মক উত্তর [1]','a spent key hands over to the next key in workerd');
  assert.equal(data.last,'ওয়ার্কার্স এআই [1]','Workers AI answers when no key is left');
  assert.equal(data.keys,2,'both secrets are read');
  assert.equal(seen.length,2,'one request per key, never a third');
  assert(seen[0].auth.includes('spent')&&seen[1].auth.includes('good'));
  assert.equal(seen[0].model,'openrouter/free');
  console.log('answer engines in workerd: Gemini spent, first key spent, second key answers, then Workers AI (local mock only)');
 }finally{await mf?.dispose();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
