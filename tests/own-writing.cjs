'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
 if(!globalThis.crypto)globalThis.crypto=require('node:crypto').webcrypto;
 const {default:worker}=await import('../ai-worker/worker.mjs');
 const origin='https://ebrahim-ead.github.io',env={ALLOWED_ORIGINS:origin,OWN_WRITING_PASSWORD:'test-only-password',OWN_WRITING_LIMITER:{limit:async()=>({success:true})}};
 const request=(body,opts={})=>new Request('https://worker.test/own-writing',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json',...opts.headers},body:JSON.stringify(body)});
 let r=await worker.fetch(request({password:'wrong'}),env);assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store');assert(!JSON.stringify(await r.json()).includes('test-only-password'));
 r=await worker.fetch(request({password:'test-only-password'}),env);assert.equal(r.status,200);assert.equal((await r.json()).url,'https://ebrahim-ead.github.io/ead/atheism.html');
 assert.equal((await worker.fetch(request({password:'test-only-password'}),{...env,OWN_WRITING_PASSWORD:''})).status,503);
 assert.equal((await worker.fetch(request({password:'test-only-password'}),{...env,OWN_WRITING_LIMITER:undefined})).status,503);
 assert.equal((await worker.fetch(request({password:'test-only-password'}),{...env,OWN_WRITING_LIMITER:{limit:async()=>({success:false})}})).status,429);
 assert.equal((await worker.fetch(request({password:'x'.repeat(2000)}),env)).status,413);
 assert.equal((await worker.fetch(request({password:'test-only-password'},{headers:{Origin:'https://attacker.example'}}),env)).status,403);
 r=await worker.fetch(new Request('https://worker.test/own-writing',{method:'OPTIONS',headers:{Origin:origin}}),env);assert.equal(r.status,204);
 const html=fs.readFileSync('own-writing.html','utf8'),client=fs.readFileSync('own-writing.js','utf8');
 assert(!html.includes('ead/atheism.html'));assert(!html.includes('test-only-password'));assert.match(html,/type="password"/);assert.match(html,/id="own-content"[^>]*hidden/);assert(!client.includes('localStorage'));
 // Simulate form interactions, proving no source is loaded for bad passwords.
 const nodes={};for(const id of ['own-gate','own-password','own-submit','own-status','own-content','own-frame','own-lock'])nodes[id]={id,value:'',hidden:id==='own-content',disabled:false,textContent:'',handlers:{},addEventListener(type,fn){this.handlers[type]=fn},focus(){},removeAttribute(name){delete this[name]}};
 let result={ok:false,status:401};let sent;
 const context={document:{getElementById:id=>nodes[id]},fetch:async(_,opt)=>{sent=JSON.parse(opt.body);return {...result,json:async()=>({url:'https://ebrahim-ead.github.io/ead/atheism.html'})}},AbortSignal,JSON};vm.runInNewContext(client,context);
 nodes['own-password'].value='bad';await nodes['own-gate'].handlers.submit({preventDefault(){}});assert.equal(sent.password,'bad');assert.equal(nodes['own-content'].hidden,true);assert(!nodes['own-frame'].src);assert.equal(nodes['own-password'].value,'');
 result={ok:true,status:200};nodes['own-password'].value='test-only-password';await nodes['own-gate'].handlers.submit({preventDefault(){}});assert.equal(nodes['own-content'].hidden,false);assert.equal(nodes['own-gate'].hidden,true);assert.match(nodes['own-frame'].src,/ead\/atheism.html$/);
 nodes['own-lock'].handlers.click();assert.equal(nodes['own-content'].hidden,true);assert.equal(nodes['own-gate'].hidden,false);assert(!nodes['own-frame'].src);
 console.log('Own writing gate: server-side secret, fail-closed, rate limit, no caching, origin, unlock and relock pass; upstream remains public.');
})().catch(e=>{console.error(e);process.exitCode=1});
