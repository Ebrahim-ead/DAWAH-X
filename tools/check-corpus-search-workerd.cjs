'use strict';
// Disposable workerd: the whole-site search module must parse and run in the
// real runtime, reading the site's own index through a local mock origin.
// No production request and no secret are involved.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),{Miniflare}=require('miniflare');
(async()=>{
 const root=path.resolve(__dirname,'..');let mf;
 const server=http.createServer((req,res)=>{
  const rel=decodeURIComponent(req.url.replace(/^\/DAWAH-X\//,''));
  const file=path.join(root,rel);
  if(!file.startsWith(root)||!fs.existsSync(file)){res.statusCode=404;return res.end('')}
  res.setHeader('content-type',rel.endsWith('.json')?'application/json':'text/plain');
  res.end(fs.readFileSync(file));
 });
 try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
  // Miniflare's resolver here has no filesystem, so the two modules the search
  // needs are flattened into one script: imports dropped, exports made local.
  const strip=p=>fs.readFileSync(path.join(root,p),'utf8')
   .replace(/^import [^;]*;$/gm,'')
   .replace(/^export /gm,'');
  const topic=fs.readFileSync(path.join(root,'ai-worker/topic-search.mjs'),'utf8');
  const line=name=>{const at=topic.indexOf('const '+name+'=');return topic.slice(at,topic.indexOf('\n',topic.indexOf(';',at))+1)};
  const at=topic.indexOf('export function fold(');
  const foldFn=topic.slice(at,topic.indexOf('\n}',at)+2).replace(/^export /,'');
  const script=`
const PORT='${port}';
${strip('ai-worker/source-fetch.mjs')}
${line('GENERIC')}
${line('FOLD')}
${foldFn}
${strip('ai-worker/site-search.mjs').replace("const SITE = 'https://ebrahim-ead.github.io/DAWAH-X/';","const SITE = 'http://127.0.0.1:' + PORT + '/DAWAH-X/';")}
export default {async fetch(){
 const found=await siteSearch('মসজিত কতটি',new Set(),{limit:4});
 let unreachable=false;
 try{await sourceText('http://127.0.0.1:'+PORT+'/DAWAH-X/nowhere.json',1e6,new Set())}catch(_){unreachable=true}
 const missing=await siteArticle('00000000000000',new Set()).catch(()=>'threw');
 return Response.json({
  failed:found.failed,
  titles:found.items.slice(0,3).map(x=>x.title),
  correction:found.correction||null,
  unreachable,
  missing:missing===null
 });
}};`;
  mf=new Miniflare({modules:true,script,compatibilityDate:'2025-04-01'});
  const data=await (await mf.dispatchFetch('http://test/')).json();
  assert.equal(data.failed,false,'index reading works in workerd');
  assert(data.titles.length>0,'real titles come back');
  assert.equal(data.correction&&data.correction.to,'মসজিদ','the spelling index works in workerd');
  assert.equal(data.unreachable,true,'an unreachable file is reported, not invented');
  assert.equal(data.missing,true,'a missing article returns null, never a blank record');
  console.log('whole-site search in workerd: index reading, spelling correction, missing files and articles pass (local mock only)');
 }finally{await mf?.dispose();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
