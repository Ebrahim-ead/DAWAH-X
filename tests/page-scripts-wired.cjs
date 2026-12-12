'use strict';
/* A page that ships a placeholder has to ship the script that fills it.

   recent.html and sources.html each carried `<div id="recent-browser">তালিকা লোড
   হচ্ছে…</div>` and were also in sw.js's PRECACHE — they opened instantly, offline
   too — but neither page loaded discovery.js, the only file that replaces that
   sentence. Every visitor has been reading «তালিকা লোড হচ্ছে…» forever, on two of
   the site's navigable pages, and nothing noticed: the placeholder is valid HTML,
   the fetch targets exist, and the pages have exactly one <h1>.

   This test keeps the two halves together. It reads every page, finds the
   container ids that only a deferred script can fill, and insists that script is
   actually on the page. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

/* container id → the script that fills it. A page carrying the id must load the
   script; leaving the entry out of this table is how the bug got in, so new
   JS-filled containers belong here too. */
const FILLERS = {
  'recent-browser': 'discovery.js',
  'source-browser': 'discovery.js',
  'video-grid': 'youtube-gallery.js',
  'video-gallery-status': 'youtube-gallery.js',
  'series-list': 'series.js',
  'answers-list': 'answers.js',
  'books-list': 'islamic-books.js',
  'books-grid': 'islamic-books.js',
  'search-results': 'unified-search.js',
  'search-page': 'unified-search.js',
  'fgrid': 'app.js',
  'qgrid': 'app.js',
};

const problems = [];
const checked = new Set();

for (const page of pages) {
  const html = read(page);
  for (const [id, script] of Object.entries(FILLERS)) {
    if (!html.includes('id="' + id + '"')) continue;
    checked.add(script);
    /* The script may be referenced by exact filename. app.js and effects.js are
       deferred on every page; the rest are per-page. */
    if (!html.includes('src="' + script + '"')) {
      problems.push(page + ' has #' + id + ' (filled by ' + script + ') but never loads ' + script);
    }
  }
}

assert.deepEqual(problems, [], problems.join('\n'));

/* And the other direction: a script that only exists to fill a container must be
   loaded by at least one page, or it is dead weight in PRECACHE. */
for (const script of new Set(Object.values(FILLERS))) {
  const loadedSomewhere = pages.some((p) => read(p).includes('src="' + script + '"'));
  assert.ok(loadedSomewhere, script + ' fills a container on some page but no page loads it');
}
assert.ok(checked.size >= 3, 'the table still matches the real pages');

console.log('Page scripts: every JS-filled container has its script (' +
  [...checked].sort().join(', ') + ').');
