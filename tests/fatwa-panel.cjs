'use strict';
// The source panel on fatwa.html: four publication cards, not six.
//
// It used to list six (three publications × questions + articles), which meant the
// same publication appeared twice and the reader had to guess which card held the
// article they wanted. The cards are now one per publication — each opens its rows
// through a chip — and the four counts add up to the 23,744 in the heading.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('fatwa.html','utf8');
// The panel ends where the search box begins; `library-note` was also the class of
// the removed summary paragraph.
const panel=html.split('<div class="library-links">')[1].split('<div class="qtools">')[0];
const tags=panel.match(/<\/?a(?:\s[^>]*)?>/g)||[];
assert.equal(tags.length,8,'চারটি উৎস কার্ডে চারটি পূর্ণ লিংক থাকতে হবে');
for(let i=0;i<tags.length;i+=2){assert.match(tags[i],/^<a\s/);assert.equal(tags[i+1],'</a>')}
const cats=[...panel.matchAll(/data-cat="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(cats).size,4,'উৎসের লিংক আলাদা হতে হবে');
assert.equal((panel.match(/href="#fchips"/g)||[]).length,4);
// Each card's number and the heading's total are the same sum.
const counts=[...panel.matchAll(/<b>([0-9,]+)<\/b><small>রেফারেন্স/g)].map(m=>Number(m[1].replace(/,/g,'')));
assert.equal(counts.length,4);
const total=Number(html.match(/<span class="library-total"><strong>([0-9,]+)</)[1].replace(/,/g,''));
assert.equal(counts.reduce((a,b)=>a+b,0),total,'the four cards add up to the total');
// And the huge numbers-essay summary block is gone: the panel says it once.
assert(!/library-summary/.test(html),'no second block of the same counts');
console.log('fatwa panel: four publication cards that add up to the total pass');
