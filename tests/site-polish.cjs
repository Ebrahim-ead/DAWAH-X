'use strict';
// সাতটি নির্দিষ্ট অভিযোগ, একটি একটি করে পিন করা — যাতে ঠিক হয়ে থাকলে আর
// ফিরে না আসে। (১) Light Mode-এ হিরোর আউটলাইন বাটন, (২) ভাসমান বাটনের
// ওভারল্যাপ, (৩) কাঁচা .md ক্রেডিট লিংক, (৪) saved.html-এর ভুল নেভিগেশন,
// (৫) বইয়ের সংখ্যা, (৬) search-all-এর select, (৭) tawk-এর টাইটেল ও
// লুকানো ফাঁকা <img>/<a>।
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

// --- 1. light mode hero buttons stay readable ------------------------------
const css = read('style.css');
const lightHero = /html\[data-theme="light"\] \.hero \.btn\.ghost:is\(\.youtube-hero,\.ask-hero\)\{color:#fff/.test(css);
assert(lightHero, 'the hero keeps white text on its dark photo in light mode');
// the general light-mode rule must not be able to repaint them: the hero rule
// is more specific (html[data-theme] .hero .btn.ghost:is(…)).
assert(!/html\[data-theme="light"\] \.hero \.btn\.ghost\{[^}]*color:var\(--text\)/.test(css),
  'and no later light-mode rule turns hero buttons ink-on-glass again');
assert(/html\[data-theme="light"\] \.stat-strip span\{color:#43555f\}/.test(css),
  'the small captions under the numbers are darker in light mode');

// --- 2. nothing floats on top of anything else -----------------------------
const backTop = /\.back-to-top\{position:fixed;z-index:40;right:max\(18px[^}]*bottom:max\(20px/.test(css);
assert(!backTop, 'back-to-top no longer sits in the chat bubble’s corner');
assert(/\.back-to-top\{position:fixed;z-index:90[^}]*bottom:calc\(max\(20px,env\(safe-area-inset-bottom\)\) \+ 68px\)/.test(css),
  'it is lifted above the chat bubble');
assert(/@media\(max-width:700px\)\{footer#footer\{padding-bottom:96px\}\}/.test(css),
  'phones keep a clear strip under the last footer line');
const assistant = read('assistant.css');
assert(/@media\(max-width:700px\)\{\.dxa-trigger\{width:46px;height:46px;left:14px;bottom:14px\}\}/.test(assistant),
  'the assistant button shrinks and tucks into the corner on phones');

// --- 3. the credits links open pages of the site ---------------------------
for (const [page, link] of [['quran.html', 'credits-scripture.html'], ['hadith.html', 'credits-scripture.html'],
  ['islamic-books.html', 'credits-books.html'], ['islamic-book-read.html', 'credits-books.html'],
  ['islamic-book-collection.html', 'credits-books.html']]) {
  const html = read(page);
  assert(html.includes('href="' + link + '"'), page + ' opens ' + link);
  assert(!/href="(scripture|islamic-books)-credits\.md"/.test(html), page + ' no longer links a raw .md file');
}
assert(!/credits\.md"/.test(read('scripture-app.js')), 'the reader’s credit links point at the pages too');
for (const [file, heading] of [['credits-scripture.html', 'কুরআন ও হাদিসের ক্রেডিট'], ['credits-books.html', 'বইয়ের উৎস ও সীমাবদ্ধতা']]) {
  const html = read(file);
  assert(html.includes('<h1>' + heading + '</h1>'), file + ' has its own heading');
  assert(/<header class="top">/.test(html) && /<footer id="footer">/.test(html), file + ' wears the site chrome');
  assert(/<main id="main-content">/.test(html), file + ' has a main landmark');
  assert(/href="style\.css"/.test(html), file + ' uses the site stylesheet');
  assert(/class="pol credits"/.test(html), file + ' uses the .credits column');
  assert(!/<p>[^<]*\*\*/.test(html), file + ' renders its Markdown instead of showing it');
}

// --- 4. saved.html has no invented active link ----------------------------
// The four question pages are one «প্রশ্নোত্তর» disclosure now, so a reader page
// lights nothing: not the summary, and not a row inside the panel.
const saved = read('saved.html');
const savedNav = saved.slice(saved.indexOf('<nav'), saved.indexOf('</nav>'));
assert(!/class="on"|aria-current/.test(savedNav),
  'saved.html lights no menu entry: saved articles are not «প্রশ্নোত্তর»');
// The hook travels with the row that leads to the questions list, which is inside
// the panel — the summary itself claims nothing.
assert(!/data-read-nav/.test(savedNav.split('<div class="menu-panel"')[0]),
  'the summary carries no reader hook');
assert(/<a href="questions\.html" data-read-nav=""/.test(savedNav),
  'the hook the reader script needs is on the panel row now');
assert(/<a class="ask-cta" href="ask\.html">/.test(saved),
  'the gold প্রশ্ন করুন button is still one press away from the reader');

// --- 5. one book count, taken from the catalogue ---------------------------
const stats = JSON.parse(read('stats.json'));
const catalogue = (() => {
  const box = { window: {} };
  require('node:vm').runInNewContext(read('islamic-books-catalog.js'), box);
  return box.window.ISLAMIC_BOOKS;
})();
const total = catalogue.reduce((n, group) => n + (group.items || []).length, 0);
assert.equal(stats.books, total, 'stats.json counts the catalogue exactly');
assert.equal(stats.bookCollections, catalogue.length, 'and its collections');
const home = read('index.html');
assert(!/৮৫৪টি বই/.test(home), 'the home page no longer carries the stale 854');
assert(/data-books-line/.test(home), 'it has a slot the number is written into');
assert(/data-books-line/.test(read('app.js')), 'app.js fills that slot from stats.json');
assert(/stats\.json/.test(read('tools/build-stats.cjs')) && /ISLAMIC_BOOKS/.test(read('tools/build-stats.cjs')),
  'and the number is rebuilt from the catalogue, never typed by hand');

// --- 6. the search dropdowns keep one line --------------------------------
const searchCss = read('unified-search.css');
assert(/\.unified-filters select\{[^}]*appearance:none/.test(searchCss),
  'the filter selects draw their own arrow instead of wrapping the browser badge');
assert(/background-position:calc\(100% - 18px\)/.test(searchCss), 'the arrow is pinned to the right, mid-height');
assert(/text-overflow:ellipsis/.test(searchCss), 'long Bengali labels ellipsise rather than wrap');

// --- 7. the tab title, and no empty shells in the DOM ---------------------
const chat = read('tawk-chat.js');
assert(/Tawk_API\.setTitle = function \(\) \{\}/.test(chat), 'tawk.to cannot rename the tab');
assert(/MutationObserver/.test(chat) && /siteTitle/.test(chat), 'and a guard puts the page’s own name back');
const pages = fs.readdirSync(root).filter((name) => name.endsWith('.html'));
const empties = [];
for (const page of pages) {
  const html = read(page);
  const srcs = (html.match(/<(?:img|iframe|source)[^>]*\bsrc=""/g) || []).length;
  const hrefs = (html.match(/<a\b[^>]*\bhref=""/g) || []).length;
  if (srcs || hrefs) empties.push(page + ' (' + srcs + ' img, ' + hrefs + ' a)');
}
assert.deepEqual(empties, [], 'no page ships an empty src="" or href="" template element');
// an image built in JavaScript needs its box too, or the card jumps as it loads
const scripts = fs.readdirSync(root).filter((name) => name.endsWith('.js') && !/^scripture-|^source-|-catalog/.test(name));
for (const script of scripts) {
  const source = read(script);
  if (/i\.ytimg\.com/.test(source)) {
    assert(/\b(width|height)\s*[=:]\s*(\d+)/.test(source),
      script + ' gives its thumbnails an explicit width and height');
  }
}

console.log('site polish: hero readable in light mode, floating buttons clear of each other, credits as real pages, '
  + 'saved.html with no invented highlight, one book count, single-line search selects, no title hijack and no empty shells pass');
