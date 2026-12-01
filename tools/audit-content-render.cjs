'use strict';
// Audit one deterministic shard of the complete imported corpus through the real
// article sanitizer. This checks shape/safety, not interpretation, accuracy,
// source rights or whether external images/links are currently available.
const fs=require('fs'),assert=require('node:assert/strict'),{JSDOM}=require('jsdom');
const count=Number(process.env.AUDIT_SHARDS||16),shard=Number(process.env.AUDIT_SHARD||0);
assert(Number.isInteger(count)&&count>0&&count<=256&&Number.isInteger(shard)&&shard>=0&&shard<count);
const dom=new JSDOM('<!doctype html>',{url:'https://example.test/DAWAH-X/',runScripts:'outside-only'}),w=dom.window;
const app=fs.readFileSync('app.js','utf8'),start=app.indexOf('const READ_TAGS='),end=app.indexOf('const readTitle=',start);assert(start>=0&&end>start);w.eval(app.slice(start,end)+'\nwindow.auditSafeArticle=safeArticle;');
let n=0;for(const file of fs.readdirSync('texts').filter(f=>/^[a-f0-9]{3}\.json$/.test(f))){if(parseInt(file,16)%count!==shard)continue;const records=JSON.parse(fs.readFileSync('texts/'+file,'utf8'));
 for(const [key,r] of Object.entries(records)){assert(/^[a-f0-9]{14}$/.test(key)&&key.endsWith(file.slice(0,3)),key+' bucket');assert(r&&typeof r.t==='string'&&r.t.trim()&&typeof r.h==='string'&&r.h.trim(),key+' content');assert(fs.existsSync('s/'+key+'.html'),key+' share page missing');
 const result=w.auditSafeArticle(r.h,r.u||'',r.s||'');assert(result.textContent.trim()||result.querySelector('img'),key+' empty sanitized output');
 for(const node of result.querySelectorAll('*')){for(const attr of node.attributes)assert(!/^on/i.test(attr.name),key+' event handler');if(node.tagName==='A'&&node.hasAttribute('href'))assert(/^(?:https?:\/\/|#x_?(?:ftn|ftnref|edn|ednref)\d+$)/i.test(node.getAttribute('href')),key+' unsafe href');if(node.tagName==='IMG')assert(/^https:\/\//i.test(node.getAttribute('src')),key+' unsafe image');}
 n++;
 }}dom.window.close();console.log(`Content render safety: shard ${shard}/${count}, ${n} items; not a scholarly or external-source review.`);
