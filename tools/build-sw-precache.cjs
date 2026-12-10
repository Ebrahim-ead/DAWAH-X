#!/usr/bin/env node
/* Rebuilds the service worker's PRECACHE list from the files a reader actually
   needs offline, instead of keeping it by hand.

   The list had grown to 110 files and 5.5 MB, including the whole 1.3 MB Quran
   text, the 440 KB hadith index, every surah shard and the 231 KB admin console
   — all of it downloaded during the very first visit, competing with the home
   page's own pictures. That first load is where "the site feels slow" starts.

   Two rules here:
   1. The offline shell is the shared pages, the shared CSS/JS and the small
      data the home page reads. That is what "offline" promises.
   2. A page that carries a large dataset (the readers, the book catalogue, the
      unified search) is still cached at run time by sw.js on first visit, so it
      works offline from the second visit on. It is not downloaded on spec.

   Run: node tools/build-sw-precache.cjs   (then commit sw.js)
*/
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SHELL_PAGES = [
  'index.html', 'about.html', 'services.html', 'questions.html', 'series.html',
  'sources.html', 'recent.html', 'faq.html', 'fatwa.html', 'videos.html',
  'ask.html', 'answers.html', 'contact.html', 'read.html', 'saved.html',
  'policy.html', 'credits-scripture.html', 'credits-books.html', '404.html',
  'own-writing.html', 'submit-writing.html', 'suggest.html',
  'search-all.html', 'islamic-books.html', 'islamic-book-collection.html',
  'islamic-book-read.html', 'assistant-share.html', 'activate.html',
];
const SHELL_SCRIPTS = [
  'answers.js', 'own-writing.js', 'submit-writing.js', 'comments.js', 'suggestions.js',
  'assistant-share.js', 'unified-search.js', 'islamic-books.js', 'writing-markdown.js',
];
const SHELL_ASSETS = [
  'own-writing.css', 'unified-search.css', 'islamic-books.css', 'islamic-books-hero.jpg',
  'style.css', 'app.js', 'reader-assistant-search.js', 'assistant.js', 'assistant.css',
  'assistant-logo.webp', 'tawk-chat.js', 'features.js', 'prayer-times.js', 'quote-card.js',
  'series.js', 'read-outline.js', 'discovery.js', 'effects.js', 'live.js',
  'youtube-gallery.js', 'logo.webp', 'logo-dark.webp', 'logo-icon.webp', 'favicon.svg',
  'hero.webp', 'hero-sm.webp', 'hero.jpg', 'founder.webp', 'founder-sm.webp',
  'fonts-arabic.css', 'manifest.webmanifest', 'stats.json', 'cross-links.json',
];
const SHELL_DATA = ['islamic-books-catalog.js', 'content-index.json', 'content-history.json', 'texts/index.json'];
/* The owner's console is deliberately NOT precached.
   It used to be, on the reasoning that "a page in the cache costs nothing on the
   first visit". That is not how PRECACHE works: install fetches every entry, so
   the 13 console files were 622 KB raw / 161 KB gzipped — 15% of the whole
   first-visit payload — downloaded by every reader for a panel almost none of
   them can open. sw.js caches the console at run time instead, so it still works
   offline from the second visit; only the first one is cheaper. */
const CONSOLE = [
  /* Only the manifest. Browsers fetch a manifest to decide whether the app is
     installable, and that check must work offline; the 1.7 KB is the whole cost.
     Everything else the console needs is fetched the first time the owner opens
     it and cached at run time by sw.js. */
  'admin.webmanifest',
];
/* Deliberately NOT precached: quran.html, hadith.html and the scripture-* bundle
   (3 MB with the Quran text and the hadith index) and the images that are not
   on the first screen. */
const mustNotPrecache = ['quran.html', 'hadith.html'];

const keep = (list) => list.filter((rel) => fs.existsSync(path.join(ROOT, rel)));
const files = [...new Set([...SHELL_PAGES, ...SHELL_SCRIPTS, ...SHELL_ASSETS, ...SHELL_DATA, ...CONSOLE])];
const missing = files.filter((rel) => !fs.existsSync(path.join(ROOT, rel)));
const entries = keep(files);

for (const rel of mustNotPrecache) {
  if (entries.includes(rel)) {
    console.error('refusing to precache a large-dataset page: ' + rel);
    process.exit(1);
  }
}

const bytes = entries.reduce((n, rel) => n + fs.statSync(path.join(ROOT, rel)).size, 0);
const SW = path.join(ROOT, 'sw.js');
const source = fs.readFileSync(SW, 'utf8');
const start = source.indexOf('const PRECACHE=[');
const end = source.indexOf('];', start);
if (start < 0 || end < start) {
  console.error('sw.js has no PRECACHE list');
  process.exit(1);
}
const lines = [];
for (let i = 0; i < entries.length; i += 9) {
  lines.push(' ' + entries.slice(i, i + 9).map((rel) => "'" + rel + "'").join(','));
}
const block = 'const PRECACHE=[\n' + lines.join(',\n') + '];';
const current = source.slice(start, end + 2);
let next = source.slice(0, start) + block + source.slice(end + 2);
/* A *new* list has to ship a new cache name, or the installed worker keeps the
   old one. But an unchanged list must not: this script runs on every build (and
   in CI), and bumping unconditionally threw away every reader's whole offline
   cache each time — a 2.5 MB download for a list that had not moved, and a
   checkout that never came out clean twice in a row. The bump now happens only
   when the list itself changed. */
let bumped = false;
if (block !== current) {
  next = next.replace(/const VERSION='v(\d+)';/, (m, digits) => {
    const value = "const VERSION='v" + (Number(digits) + 1) + "';";
    bumped = true;
    return value;
  });
}
if (next === source) {
  console.log('sw precache: ' + entries.length + ' files, ' + (bytes / 1e6).toFixed(2) + ' MB (unchanged)');
} else {
  fs.writeFileSync(SW, next);
  console.log('sw precache: ' + entries.length + ' files, ' + (bytes / 1e6).toFixed(2) + ' MB'
    + (bumped ? ', cache renamed' : '')
    + (missing.length ? ', missing: ' + missing.join(', ') : ''));
}

console.log('sw precache: ' + entries.length + ' files, ' + (bytes / 1e6).toFixed(2) + ' MB'
  + (missing.length ? ', missing: ' + missing.join(', ') : ''));
