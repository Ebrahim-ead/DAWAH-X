'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const css=fs.readFileSync('style.css','utf8');
// The two-column rule must not be restricted to a phone-only media query.
assert.match(css,/\.fg ul\.qlinks\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
// The last entry is the reader-submission page; it sits after «নিজের লেখা» so
// the two reader-written sections stay next to each other.
// One questions list: the footer keeps «ইসলামিক প্রশ্নোত্তর» and no longer has a
// second link whose label was «নাস্তিকতা বিষয়ক প্রশ্নোত্তর».
// «সাম্প্রতিক» and «উৎস» close the list: both pages were linked only from the
// assistant and the service worker, i.e. crawlers could reach them but readers
// could not.
const expected=['index.html','quran.html','hadith.html','islamic-books.html','about.html','services.html','fatwa.html','videos.html','ask.html','answers.html','contact.html','saved.html','policy.html','own-writing.html','submit-writing.html','recent.html','sources.html'];
let count=0;
for(const page of fs.readdirSync('.').filter(f=>f.endsWith('.html'))){
 const html=fs.readFileSync(page,'utf8');
 if(!/<nav\b[^>]*\bid="menu"/.test(html))continue;
 const list=html.match(/<ul class="qlinks">([\s\S]*?)<\/ul>/);
 assert.ok(list,`${page} must use the shared quick links layout`);
 const links=[...list[1].matchAll(/<li><a href="([^"]+)">([^<]+)<\/a><\/li>/g)];
 const own=expected.filter(h=>h!=='saved.html'&&h!=='policy.html');
 assert.deepEqual(links.map(x=>x[1]),page==='saved.html'?own:expected,`${page} must retain all quick links in order`);
 assert.equal(links.find(x=>x[1]==='islamic-books.html')[2],'ইসলামিক বই',`${page} must label the books link`);
 count++;
}
assert(count>200,'all generated shared-shell pages included');
const footer=html=>html.match(/<footer id="footer">[\s\S]*?<\/footer>/)?.[0];
const shared=footer(fs.readFileSync('index.html','utf8'));
assert.ok(shared);
for(const page of ['quran.html','hadith.html']) assert.equal(footer(fs.readFileSync(page,'utf8')),shared,`${page} must use the main site's footer`);
console.log(`Footer quick links: Islamic books and all other links verified on ${count} shared-shell pages.`);
