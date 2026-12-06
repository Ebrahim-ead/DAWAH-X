'use strict';
// «পরামর্শ» পাতা খুললে শুধু শিরোনাম দেখা যেত, তার নিচে ফাঁকা, শেষে ফুটার।
//
// কারণটা CSS আর JS-এর মাঝে একটা ফাঁক: style.css-এ `[data-reveal]{opacity:0}`
// — যতক্ষণ `is-visible` না আসে ততক্ষণ অদৃশ্য। কিন্তু effects.js শুধু নিজের
// তালিকার ক্লাসগুলোতেই (`REVEAL_SELECTOR`) `is-visible` বসায়। লেখা HTML-এ
// `data-reveal` বসিয়ে দিলে, ক্লাসটা ওই তালিকায় না থাকলে, উপাদানটা চিরকাল
// opacity:0-এ আটকে থাকে — স্ক্রিপ্ট ভাঙেনি, তাই কোনো error-ও নেই।
//
// তাই নিয়ম: পাতায় হাতে লেখা প্রতিটি `data-reveal` উপাদানের অন্তত একটি ক্লাস
// effects.js-এর তালিকায় থাকতে হবে। না থাকলে এখানেই ধরা পড়বে, ব্রাউজারে নয়।
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const effects = fs.readFileSync(path.join(root, 'effects.js'), 'utf8');

// --- the one list, read from the script itself ------------------------------
const match = effects.match(/const revealSelector='([^']+)'/);
assert(match, 'effects.js still names the classes it reveals');
const revealed = match[1].split(',').map((name) => name.trim().replace(/^\./, '')).filter(Boolean);
assert(revealed.includes('title'), 'the list still starts from the shared .title');
assert(revealed.includes('ccard'), 'and the contact cards');

// --- every page -------------------------------------------------------------
const pages = fs.readdirSync(root).filter((name) => name.endsWith('.html')).sort();
for (const generated of ['credits-scripture.html', 'credits-books.html']) {
  assert(pages.includes(generated), generated + ' is part of the site');
  assert(!/data-reveal/.test(fs.readFileSync(path.join(root, generated), 'utf8')),
    generated + ' is reference text: nothing in it may wait for a reveal');
}
assert(pages.length > 200, 'the whole site is scanned');

const orphans = [];
for (const page of pages) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  // `data-reveal` written in the HTML — the script adds its own at run time,
  // which is always on a class it has just matched.
  for (const tag of html.match(/<[a-z][^>]*\sdata-reveal[\s=>][^>]*>/gi) || []) {
    const classes = (tag.match(/class="([^"]*)"/) || [null, ''])[1].split(/\s+/).filter(Boolean);
    if (classes.some((name) => revealed.includes(name))) continue;
    const name = (tag.match(/^<([a-z0-9-]+)/i) || [null, '?'])[1];
    orphans.push(page + ': <' + name + (classes.length ? ' class="' + classes.join(' ') + '"' : '') + ' data-reveal>');
  }
}

assert.deepEqual(orphans, [],
  'a page must not hide an element behind data-reveal that effects.js never reveals — '
  + 'the element would stay at opacity:0 for good:\n  ' + orphans.join('\n  '));

// --- the page that was broken, pinned in a DOM ------------------------------
let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (_) {}
if (!JSDOM) {
  console.log('reveal: every data-reveal element is on the list effects.js reveals (jsdom is not installed here)');
  process.exit(0);
}

const dom = new JSDOM(fs.readFileSync(path.join(root, 'suggest.html'), 'utf8'), {
  runScripts: 'outside-only',
  url: 'https://ebrahim-ead.github.io/DAWAH-X/suggest.html',
  pretendToBeVisual: true,
});
const { window } = dom;
// A reader who never scrolls: the observer still fires for what is on screen.
window.IntersectionObserver = class {
  constructor(callback) { this.callback = callback; }
  observe(target) { this.callback([{ isIntersecting: true, target }], this); }
  unobserve() {}
  disconnect() {}
};
// jsdom has no media features; the shared loader in tests/ does the same stub.
window.matchMedia = (query) => ({
  matches: /prefers-reduced-motion/.test(query) ? false : /hover: hover/.test(query) ? true : false,
  media: query,
  addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
});
for (const script of ['effects.js', 'suggestions.js']) {
  try { window.eval(fs.readFileSync(path.join(root, script), 'utf8')); } catch (_) {}
}

setTimeout(() => {
  const doc = window.document;
  // The card with the fields is the thing the owner could not see. It must not
  // be waiting on a reveal that will never come.
  const card = doc.querySelector('.sug-card');
  assert(card, 'suggest.html has its form card');
  assert.equal(card.getAttribute('data-reveal'), null, 'the form card is not held back by a reveal');
  for (const selector of ['#sug-name', '#sug-kind', '#sug-body', '[data-suggest-send]']) {
    assert(doc.querySelector(selector), 'the form keeps ' + selector);
  }
  // Everything that *is* held back has been let through by the script.
  const stuck = [...doc.querySelectorAll('[data-reveal]')].filter((node) => !node.classList.contains('is-visible'));
  assert.deepEqual(stuck.map((node) => node.className), [], 'nothing on the page stays invisible');
  console.log('reveal: the «পরামর্শ» form is visible, and no page holds an element behind a reveal nothing fires');
  dom.window.close();
  process.exit(0);
}, 600);
