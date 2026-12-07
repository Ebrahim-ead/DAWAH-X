'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),read=n=>fs.readFileSync(path.join(root,n),'utf8');
// One questions list, and it is a plain bar link: questions.html is only a
// forwarder whose <h1> names the list it leads to.
const names={'fatwa.html':'ইসলামিক প্রশ্নোত্তর'};
const navOf=html=>html.match(/<nav\b[^>]*\bid="menu"[^>]*>([\s\S]*?)<\/nav>/);
for(const file of fs.readdirSync(root).filter(x=>x.endsWith('.html'))) {
 const nav=navOf(read(file));
 if(!nav)continue;
 // Seven plain bar links now; the dropdown that used to hold the question pages
 // was removed at the owner's request.
 const bar=[...nav[1].matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(m=>m[1]);
 for(const href of Object.keys(names)) assert(bar.includes(href), file+' bar '+href);
 assert(!/menu-panel|menu-group/.test(nav[1]), file+': no dropdown in the header');
}
for(const [file,label] of Object.entries(names)){assert(read(file).includes('<h1>'+label+'</h1>'));assert(read('index.html').includes('<b>'+label+'</b>'))}
const manifest=JSON.parse(read('manifest.webmanifest'));for(const [href,label] of Object.entries(names))assert.equal(manifest.shortcuts.find(x=>x.url==='./'+href).name,label);
for(const file of ['quran.html','hadith.html']){const html=read(file);assert(html.indexOf('src="reader-assistant-search.js"')>0);assert(html.indexOf('src="assistant.js"')>html.indexOf('src="reader-assistant-search.js"'));assert(!html.includes('src="app.js"'))}
const check=spawnSync(process.execPath,['tools/build-reader-assistant-search.cjs','--check'],{cwd:root,encoding:'utf8'});assert.equal(check.status,0,check.stderr);
assert(read('sw.js').includes("'reader-assistant-search.js'"));
const {fromQuestions}=require('../tools/page-template.cjs');const built=fromQuestions({sectionId:'test',section:'<section id="test"></section>',title:'test',description:'test',url:'https://example.test/test.html'});
const builtNav=navOf(built)[0];
assert(/<a href="fatwa.html">ইসলামিক প্রশ্নোত্তর<\/a>/.test(builtNav),'the generated header links the library');
assert(/<a href="answers.html">প্রশ্নোত্তর<\/a>/.test(builtNav),'and the reader answers');
// The generated page must not claim to be a section it is not: nothing in the
// generated header is marked current.
assert(!/aria-current="(page|true)"/.test(builtNav),'generated header claims no current page');
assert(!/menu-panel|menu-group/.test(built),'and it carries no dropdown');
console.log('section names and reader assistant: navigation, template, precache and shared-search sync pass');
