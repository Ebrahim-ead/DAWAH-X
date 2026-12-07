'use strict';
// The top of fatwa.html: a title and a search box, nothing else.
//
// It used to open with a summary panel — a headline count, a 23,744 badge, four
// publication cards with their own counts and a note about where every piece came
// from. The owner asked for all of it to go: how many pieces there are and which
// publication each came from is not something the page needs to say. What is left
// is the list itself, its search, its chips and its pager.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('fatwa.html','utf8');
const top=html.slice(html.indexOf('<section id="fatwa"'),html.indexOf('<div class="qtools">'));

for(const gone of ['library-panel','library-links','library-link','library-total','library-summary','library-note','library-kicker','library-kind','library-count']){
  assert(!html.includes(gone),`${gone} is gone from the page`);
}
// No running total anywhere: not in a badge, not in the title's copy.
assert(!/২৩,৭৪৪|23,744/.test(html),'the page does not count the library for the reader');
assert(!/লেখা আছে|মোট রেফারেন্স/.test(html),'and does not report a total');
// The page still opens with its own name and one line about what it is.
assert(/<h1>ইসলামিক প্রশ্নোত্তর<\/h1>/.test(top),'the page is still titled');
assert(/<p>[^<]*মাসআলা-মাসায়েল/.test(top),'and still says what a reader finds here');
// The tools themselves are untouched.
for(const keep of ['id="fsearch"','id="fstat"','id="fchips"','id="fgrid"','id="fpager"']){
  assert(html.includes(keep),`${keep} stays`);
}
// Its CSS went with it: no dead rules for a panel that no longer exists.
const css=fs.readFileSync('style.css','utf8');
assert(!/\.library-(panel|links|link|total|summary|note|kicker|kind|count|new)\b/.test(css),'no dead panel CSS');
console.log('fatwa top: title and search only, no counts and no source cards');
