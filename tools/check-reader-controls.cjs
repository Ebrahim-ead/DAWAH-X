'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),{JSDOM}=require('jsdom');
(async()=>{
 const dom=new JSDOM(fs.readFileSync('read.html','utf8'),{url:'https://example.test/DAWAH-X/read.html',runScripts:'outside-only'}),w=dom.window,d=w.document;
 const app=fs.readFileSync('app.js','utf8'),start=app.indexOf('const readTools=$("read-tools")'),end=app.indexOf('/* ===== সাইট জুড়ে সার্চ',start);assert(start>=0&&end>start);
 w.localStorage.setItem('dawahx-read-line','untrusted');let copied='';Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>{copied=text}}});w.eval('const $=id=>document.getElementById(id); const formatCount=String;\n'+app.slice(start,end));
 const line=d.querySelector('#read-line'),article=d.querySelector('#read'),focus=d.querySelector('#read-focus'),body=d.querySelector('#read-body'),copy=d.querySelector('#read-copy-text');
 assert.equal(line.value,'1.95');line.value='2.25';line.dispatchEvent(new w.Event('change'));assert.equal(article.style.getPropertyValue('--read-line'),'2.25');assert.equal(w.localStorage.getItem('dawahx-read-line'),'2.25');
 focus.click();assert(d.body.classList.contains('read-focus'));assert.equal(focus.getAttribute('aria-pressed'),'true');d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape'}));assert(!d.body.classList.contains('read-focus'));assert.equal(d.activeElement,focus);
 copy.click();assert.match(d.querySelector('#read-copy-status').textContent,/লোড হয়নি/);body.textContent='মূল লেখা';body.dataset.loaded='true';copy.click();await new Promise(r=>setImmediate(r));assert.equal(copied,'মূল লেখা');assert.match(d.querySelector('#read-copy-status').textContent,/কপি হয়েছে/);
 dom.window.close();console.log('Reader controls: line spacing, focus/Escape and loaded-body copy pass.');
})().catch(e=>{console.error(e);process.exitCode=1});
