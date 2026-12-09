'use strict';
/* tools/build-islamic-books.cjs writes three pages. It must not touch their
   header or footer: `tools/build-menu.cjs` owns the bar, and the shared footer
   links belong to the page shell. It used to rewrite the books anchor to mark
   the current page — but the bar calls that entry «বই» and the footer calls it
   «ইসলামিক বই», so the rewrite landed on the FOOTER and dropped the link. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const builder = fs.readFileSync(path.join(root, 'tools/build-islamic-books.cjs'), 'utf8');

assert.doesNotMatch(builder, /aria-current="page"[^']*islamic-books\.html/,
  'the books builder must leave the current-page marker to tools/build-menu.cjs');
assert.doesNotMatch(builder, /replace\('<a href="islamic-books\.html">/,
  'the books builder must not rewrite a shared anchor by its text');
assert.match(builder, /<script defer src="islamic-books-catalog\.js"/);

// The three generated pages carry the shared bar and the full footer link list.
const MENU = ['index.html', 'quran.html', 'hadith.html', 'islamic-books.html', 'fatwa.html',
  'answers.html', 'videos.html', 'contact.html', 'ask.html'];
const FOOTER = ['index.html', 'quran.html', 'hadith.html', 'islamic-books.html', 'about.html',
  'services.html', 'fatwa.html', 'videos.html', 'ask.html', 'answers.html', 'contact.html',
  'saved.html', 'policy.html', 'own-writing.html', 'submit-writing.html',
  /* recent.html and sources.html were reachable only through the assistant and the
     service worker, so people could not find them though crawlers could. */
  'recent.html', 'sources.html'];
for (const page of ['islamic-books.html', 'islamic-book-collection.html', 'islamic-book-read.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const nav = html.match(/<nav\b[^>]*\bid="menu"[^>]*>([\s\S]*?)<\/nav>/);
  assert.ok(nav, `${page} keeps the shared bar`);
  assert.deepEqual([...nav[1].matchAll(/href="([^"]+)"/g)].map(m => m[1]), MENU, `${page} bar entries`);
  const links = html.match(/<ul class="qlinks">([\s\S]*?)<\/ul>/);
  assert.ok(links, `${page} keeps the shared footer links`);
  assert.deepEqual([...links[1].matchAll(/<li><a href="([^"]+)"/g)].map(m => m[1]), FOOTER, `${page} footer entries`);
}
console.log('Books builder: three pages keep the generated bar and the complete footer.');
