'use strict';
/* The owner asked for the «বিষয়ভিত্তিক» section to be removed for good.
   The old hub page, its eight topic pages, the home strip and every link to
   them are gone; nothing may quietly bring them back. */
const assert=require('node:assert/strict');
const fs=require('node:fs');

for(const f of ['topics.html','topic-existence.html','topic-quran.html','tools/build-topics.cjs','tools/topics.json'])
 assert.equal(fs.existsSync(f),false,`${f} must stay removed`);

const index=fs.readFileSync('index.html','utf8');
assert.doesNotMatch(index,/home-topics/,'home «বিষয় ধরে পড়ুন» strip must stay out');
assert.doesNotMatch(index,/data-stat="topics"/,'no topic count tile in the home stat strip');
assert.doesNotMatch(index,/<!--topics-->/,'no builder markers left behind');

const stats=JSON.parse(fs.readFileSync('stats.json','utf8'));
assert.equal('topics' in stats,false,'stats.json must not carry a topics count');

const sw=fs.readFileSync('sw.js','utf8');
assert.doesNotMatch(sw,/topics\.html|topic-[a-z-]+\.html/,'the console must not precache removed pages');

let pages=0;
for(const page of fs.readdirSync('.').filter(f=>f.endsWith('.html'))){
 const html=fs.readFileSync(page,'utf8');
 assert.equal(/href="topics\.html"/.test(html),false,`${page} still links to the removed topics page`);
 pages++;
}
assert(pages>200,'checked the whole shared shell');

const css=fs.readFileSync('style.css','utf8');
for(const sel of ['.home-topics','.topic-nav','.topic-list','.topic-hint'])assert.equal(css.includes(sel),false,`${sel} is dead styling and should stay removed`);

console.log(`topics section removed: ${pages} pages free of the link, no builder, no stats field`);
