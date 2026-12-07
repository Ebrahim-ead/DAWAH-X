'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),read=n=>fs.readFileSync(path.join(root,n),'utf8');
const names={'questions.html':'নাস্তিকতা বিষয়ক প্রশ্নোত্তর','fatwa.html':'ইসলামিক প্রশ্নোত্তর'};
for(const file of fs.readdirSync(root).filter(x=>x.endsWith('.html'))){
 const html=read(file),nav=html.match(/<nav\b[^>]*\bid="menu"[^>]*>([\s\S]*?)<\/nav>/);if(!nav)continue;
 // The two question pages live in the «প্রশ্নোত্তর» panel now, and their labels
 // there are longer («নাস্তিকতা বিষয়ক প্রশ্নোত্তর», «ইসলামিক প্রশ্নোত্তর (ফতোয়া)»),
 // so the panel is matched with its own wording instead of the bar's.
 const panel=(nav[1].match(/<div class="menu-panel"[^>]*>([\s\S]*?)<\/div>/)||[])[1]||'';
 for(const href of Object.keys(names))assert.match(panel,new RegExp('<a\\b[^>]*href="'+href+'"'),file+' panel '+href);
}
for(const [file,label] of Object.entries(names)){assert(read(file).includes('<h1>'+label+'</h1>'));assert(read('index.html').includes('<b>'+label+'</b>'))}
// The panel's own second label names the section as the page's <h1> does, with
// «(ফতোয়া)» added because the bar no longer has a spare word to explain it.
{
 const answers=read('answers.html');
 const panel=(answers.match(/<div class="menu-panel"[^>]*>([\s\S]*?)<\/div>/)||[])[1]||'';
 assert.match(panel,new RegExp('>'+names['fatwa.html']+' \\(ফতোয়া\\)</a>'));
}
const manifest=JSON.parse(read('manifest.webmanifest'));for(const [href,label] of Object.entries(names))assert.equal(manifest.shortcuts.find(x=>x.url==='./'+href).name,label);
for(const file of ['quran.html','hadith.html']){const html=read(file);assert(html.indexOf('src="reader-assistant-search.js"')>0);assert(html.indexOf('src="assistant.js"')>html.indexOf('src="reader-assistant-search.js"'));assert(!html.includes('src="app.js"'))}
const check=spawnSync(process.execPath,['tools/build-reader-assistant-search.cjs','--check'],{cwd:root,encoding:'utf8'});assert.equal(check.status,0,check.stderr);
assert(read('sw.js').includes("'reader-assistant-search.js'"));
const {fromQuestions}=require('../tools/page-template.cjs');const built=fromQuestions({sectionId:'test',section:'<section id="test"></section>',title:'test',description:'test',url:'https://example.test/test.html'});
// The generated page must not claim to be a section it is not. The old test
// looked for the ten-link string; the bar is generated now, so the rule is
// simply that nothing in the generated header is marked current.
assert(!/aria-current="(page|true)"/.test(built.match(/<nav\b[^>]*\bid="menu"[^>]*>[\s\S]*?<\/nav>/)[0]),'generated header claims no current page');
assert(built.includes('href="questions.html"'))
console.log('section names and reader assistant: navigation, template, precache and shared-search sync pass');
