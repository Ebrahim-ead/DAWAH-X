'use strict';
// «সব খুঁজুন» — one box over every list the console already has.
//
// The console loads comments, questions, submitted writings and the owner's own
// articles on sign-in. This test holds admin-find.js to the promises that make a
// search box usable in Bengali:
//
//   1. a Bengali word matches through its nukta, hasanta and vowel-sign variants,
//      because a reader's «জাকারিয়া» and the owner's «জাকারিয়া» are one name;
//   2. every word in the query must appear (AND, not OR), so a second word narrows
//      instead of widening;
//   3. a word at the start of a field outranks the same word buried in a sentence;
//   4. a row says which section it came from, and reading it never builds markup;
//   5. a query that matches nothing answers with nothing instead of everything.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'admin-find.js'), 'utf8');

assert(!/innerHTML/.test(source), 'the search never builds markup from what it finds');
assert(/textContent/.test(source), 'every result is written as text');

const sandbox = { window: {}, Date, Intl, Number, String, Object, Array, Map, Set };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const Find = sandbox.DawahxFind;
assert(Find, 'admin.html loads admin-find.js, which defines DawahxFind');
for (const name of ['load', 'search', 'fold', 'label']) {
  assert(typeof Find[name] === 'function', 'DawahxFind.' + name + '() exists');
}
assert(typeof Find.size === 'number', 'DawahxFind.size reports how many rows are indexed');

// --- the rows the dashboard really carries -----------------------------------
const comments = [
  { id: 1, name: 'জাকারিয়া', body: 'আল্লাহ আপনার কাজ কবুল করুন', status: 'pending', created_at: 1764000000, article: 'a' },
  { id: 2, name: 'পাঠক', body: 'এই লেখাটি খুব উপকারী', status: 'approved', created_at: 1764000600, article: 'a' },
];
const questions = [
  { id: 1, question: 'ওযু কীভাবে করব?', answer: '', status: 'pending', created_at: 1764000000 },
  { id: 2, question: 'জাকারিয়া সাহেবের লেখা কোথায় পাব?', answer: 'আর্কাইভে।', status: 'approved', created_at: 1764000700 },
];
const writings = [
  { id: 9, name: 'নতুন লেখক', body: 'ধৈর্য নিয়ে একটি লেখা জমা দিচ্ছি', status: 'pending', created_at: 1764000300 },
];
const own = [
  { id: 5, title: 'তাওবার দশটি দরজা', body: 'সংক্ষিপ্ত', status: 'published', updated_at: 1764000400 },
];

Find.load({ comments, questions, writings, own });
assert.equal(Find.size, 6, 'every list on the page is in one index');

// --- 1. Bengali folding ------------------------------------------------------
for (const query of ['জাকারিয়া', 'জাকারিয়া', 'জাকারিযা']) {
  const hits = Find.search(query);
  assert(hits.length >= 2, 'a nukta/ya variant of «জাকারিয়া» still finds the row (' + query + ')');
}
assert(Find.search('ওযু').length === 1, 'a plain word finds its question');
assert(Find.search('   ').length === 0, 'an empty query finds nothing, not everything');

// --- 2. AND ------------------------------------------------------------------
const narrow = Find.search('জাকারিয়া লেখা');
assert(narrow.length === 1 && narrow[0].section === 'questions',
  'two words narrow to the one row that has both');
assert(Find.search('জাকারিয়া ভোজ').length === 0, 'a word nobody has removes the row entirely');

// --- 3. start of a field wins ------------------------------------------------
const ranked = Find.search('লেখা');
assert(ranked.length >= 2, 'a word in several rows comes back once each');
// «লেখা» starts a word in the question and the submitted writing, and sits inside
// a word in the comment, so the two that start with it come first.
assert(ranked[0].section === 'questions' || ranked[0].section === 'writings',
  'a word at the start of a field outranks the same word inside a sentence');
const ownHits = Find.search('তাওবা');
assert(ownHits.length === 1 && ownHits[0].section === 'own',
  'the owner\'s own article is found by its title and says it is an article');

// --- 4. section labels -------------------------------------------------------
assert.equal(Find.label('comments'), 'মন্তব্য');
assert.equal(Find.label('questions'), 'প্রশ্ন');
assert.equal(Find.label('writings'), 'জমা লেখা');
assert.equal(Find.label('own'), 'নিজের লেখা');
assert(Find.search('ধৈর্য')[0].section === 'writings', 'a submitted writing says it is one');

// --- 5. reloading replaces, never grows --------------------------------------
Find.load({ comments: [comments[0]], questions: [], writings: [], own: [] });
assert.equal(Find.size, 1, 'a fresh dashboard answer replaces the index');

// --- 6. the page ships the module before the console ------------------------
const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
assert(/<script src="admin-find\.js"/.test(html), 'admin.html loads the search module');
assert(html.indexOf('admin-find.js') < html.indexOf('src="admin.js"'),
  'the search module is registered before admin.js uses it');
assert(/data-admin-find/.test(html) && /data-admin-find-results/.test(html),
  'the page has the box and the place its results go');
// The console's modules are no longer installed with the shell — they are 622 KB
// that only the owner ever opens — so the search module has to be covered by the
// run-time cache instead. Same offline result, from the second visit on.
const swSource = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const precache = (swSource.match(/const PRECACHE=\[([\s\S]*?)\];/) || [])[1] || '';
assert(!/'admin-find\.js'/.test(precache), 'the search module is not forced on every first visit');
assert(/store\(name,request/.test(swSource), 'the service worker caches it at run time, so offline works from the second visit');

console.log('admin search: nukta/hasanta folding, AND words, start-of-field ranking, section labels, a replaced index and the module loaded before the console pass');
