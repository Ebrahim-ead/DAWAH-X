'use strict';
// Four small things that decide whether the panel feels finished:
//
//   1. searching by a reader's name works, and a name beats a mention — «জাকারিয়া
//      হোসেন» must find his messages even when the words are in two fields;
//   2. ⌘K can go somewhere: the name of a section is offered as a jump, and Enter
//      takes the first row (so «প্রশ্ন» + Enter is the queue);
//   3. print gives paper, not a screenshot of a dark console: a @media print block
//      hides the panel's tooling and prints the text in black;
//   4. a wide screen shows the article field and its preview side by side; a
//      narrow one stacks them.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// The search index runs in a real DOM; tools/run-tests.cjs does not install jsdom,
// so without it the ranking half is skipped and the rest still runs (the console-page
// CI job installs jsdom and runs this file whole).
let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (_) {}

const root = path.resolve(__dirname, '..');
const find = fs.readFileSync(path.join(root, 'admin-find.js'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');

// --- 1. by name -------------------------------------------------------------
if (!JSDOM) {
  // No DOM: the ranking is checked in CI; what can be checked here is the code the
  // ranking comes from — a name is indexed and a name hit is worth more.
  assert(/const name = section === 'comments'/.test(find), "a row keeps the reader's name as its own field");
  assert(/nameHit\) score \+= 4/.test(find), 'and a name hit outranks a mention');
  console.log('small touches: ranking skipped here (no jsdom); \u2318K, print and the side-by-side layout still pass');
} else {
const dom = new JSDOM('<!doctype html><html></html>', { runScripts: 'outside-only' });
dom.window.eval(find);
const F = dom.window.DawahxFind;
F.load({
  comments: [
    { id: 1, name: 'জাকারিয়া হোসেন', body: 'দারুণ লেখা', article: 'তাওহীদ' },
    { id: 5, name: 'অন্য কেউ', body: 'জাকারিয়া ভাইয়ের কথা', article: 'x' },
  ],
  questions: [{ id: 2, name: 'রহিম উদ্দিন', question: 'প্রশ্ন?', answer: '' }],
  writings: [],
  own: [],
});
// The rows come from the page's own realm; Array.from makes them comparable.
const hits = Array.from(F.search('জাকারিয়া'));
assert.deepEqual(hits.map((hit) => hit.section + ':' + hit.id), ['comments:1', 'comments:5'],
  'the reader named জাকারিয়া comes before a comment that mentions him');
assert.deepEqual(Array.from(F.search('জাকারিয়া হোসেন')).map((hit) => hit.id), [1],
  'two words of one name in two fields still find the reader');
assert.deepEqual(Array.from(F.search('রহিম উদ্দিন')).map((hit) => hit.id), [2], 'and for a question');
assert.equal(Array.from(F.search('হোসেন রহিম')).length, 0, 'words from two different readers do not merge into a false hit');
// The fold still ignores what a reader does not type: a nukta, a hasanta, digits.
assert.equal(F.search('জাকারিয়া')[0].id, 1, 'the same name without the nukta');
}

// --- 2. ⌘K goes somewhere ---------------------------------------------------
assert(/sectionFor/.test(admin), 'the console can recognise a section name');
assert(/বিভাগে যান/.test(admin), 'and offers it as a jump');
assert(/ad-find-go/.test(admin), 'as the first row, above the matches');
assert(/event\.key === 'Enter'/.test(admin) && /first\.click\(\)/.test(admin), 'Enter takes the first row');
const names = ['মন্তব্য', 'প্রশ্ন', 'জমা লেখা', 'নিজের লেখা'];
for (const name of names) assert(admin.includes(name), 'the section «' + name + '» is reachable by its own name');

// --- 3. print is paper ------------------------------------------------------
const printBlock = html.slice(html.lastIndexOf('@media print'));
assert(printBlock.length > 200, 'the page has a print stylesheet');
assert(/@media print\{/.test(printBlock));
assert(/\.ad-rail,/.test(printBlock), 'the rail is not printed');
assert(/\[data-admin-csv\]/.test(printBlock), 'nor the download buttons');
assert(/\.ad-ed-main,\.ad-ed-side\{display:none!important\}/.test(printBlock),
  'what is printed is the preview — the article as it reads, not the editing steps');
assert(/color:#111!important/.test(printBlock), 'in ink, on white');
assert(/page-break-inside:avoid/.test(printBlock), 'and a card is not split across two sheets');

// --- 4. side by side when there is room -------------------------------------
assert(/class="ad-ed-grid"/.test(html), 'the steps and the live summary are one grid');
const pairCss = html.slice(html.indexOf('.ad-ed-grid{'), html.indexOf('.ad-ed-grid{') + 420);
assert(/@media\(min-width:1080px\)/.test(pairCss), 'two columns only from 1080px up');
assert(/grid-template-columns:minmax\(0,1fr\) minmax\(300px,360px\)/.test(pairCss));
assert(/position:sticky/.test(pairCss), 'the live summary stays in view while the article grows');

console.log('small touches: search by name ranks it first, ⌘K+Enter jumps to a section, print is paper, and a wide screen shows the editor beside its live summary');
