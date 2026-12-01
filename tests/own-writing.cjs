'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
 const {ownWritingContent}=await import('../ai-worker/own-writing.mjs'),{OWN_WRITING_DATA}=await import('../ai-worker/own-writing-data.mjs'),{default:worker}=await import('../ai-worker/worker.mjs');
 assert.equal(OWN_WRITING_DATA.length,16);assert.equal(new Set(OWN_WRITING_DATA.map(x=>x.id)).size,16);assert.equal(OWN_WRITING_DATA.filter(x=>x.html===null).length,3);
 const future=await ownWritingContent(Date.parse('2026-11-15T00:00:00Z'),()=>{throw Error('future fetch forbidden')});assert.equal(future.filter(x=>x.locked).length,3);assert(future.filter(x=>x.locked).every(x=>x.html===undefined));
 const requested=[],fetcher=async url=>{requested.push(url);return new Response('<article class="prose article-body logic-body">'+('প্রবন্ধ '.repeat(100))+'</article>')};
 const released=await ownWritingContent(Date.parse('2027-01-01T00:00:00Z'),fetcher);assert.equal(requested.length,3);assert(released.every(x=>typeof x.html==='string'&&x.html.length>500));assert(requested.every(x=>/^https:\/\/ebrahim-ead\.github\.io\/ead\/[a-z0-9-]+\.html$/.test(x)));
 const unavailable=await ownWritingContent(Date.parse('2027-01-01T00:00:00Z'),async()=>{throw Error('offline')});assert.equal(unavailable.filter(x=>x.unavailable).length,3);assert.equal(unavailable.filter(x=>x.html).length,13);
 const origin='https://ebrahim-ead.github.io',env={ALLOWED_ORIGINS:origin,OWN_WRITING_PASSWORD:'test-only-password',OWN_WRITING_LIMITER:{limit:async()=>({success:true})}};
 const request=(body,opts={})=>new Request('https://worker.test/own-writing',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json',...opts.headers},body:JSON.stringify(body)});
 let r=await worker.fetch(request({password:'wrong'}),env);assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store');assert(!JSON.stringify(await r.json()).includes('test-only-password'));
 const oldFetch=global.fetch;global.fetch=fetcher;try{r=await worker.fetch(request({password:'test-only-password'}),env);assert.equal(r.status,200);const body=await r.json();assert.equal(body.url,'https://ebrahim-ead.github.io/ead/atheism.html');assert.equal(body.articles.length,16)}finally{global.fetch=oldFetch}
 assert.equal((await worker.fetch(request({password:'test-only-password'}),{...env,OWN_WRITING_PASSWORD:''})).status,503);
 assert.equal((await worker.fetch(request({password:'test-only-password'}),{...env,OWN_WRITING_LIMITER:undefined})).status,503);
 assert.equal((await worker.fetch(request({password:'test-only-password'}),{...env,OWN_WRITING_LIMITER:{limit:async()=>({success:false})}})).status,429);
 assert.equal((await worker.fetch(request({password:'x'.repeat(2000)}),env)).status,413);
 assert.equal((await worker.fetch(request({password:'test-only-password'},{headers:{Origin:'https://attacker.example'}}),env)).status,403);
 r=await worker.fetch(new Request('https://worker.test/own-writing',{method:'OPTIONS',headers:{Origin:origin}}),env);assert.equal(r.status,204);
 const html=fs.readFileSync('own-writing.html','utf8'),client=fs.readFileSync('own-writing.js','utf8');assert(!html.includes('<iframe'));assert.match(html,/type="password"/);assert.match(html,/id="own-content"[^>]*hidden/);assert(!client.includes('localStorage'));
 console.log('Own writing: 16 source entries, release-time gating, outage, authentication, no caching and restricted origin pass.');
})().catch(e=>{console.error(e);process.exitCode=1});
