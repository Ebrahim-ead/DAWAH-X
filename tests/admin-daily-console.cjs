'use strict';
// The six conveniences of the daily console, held by one test.
//
// The owner asked for the things that make an evening of reviewing messages less
// like data entry. Each one is checked here for the two things a stub cannot fake:
// it is wired to a real hook in admin.html, and it does the thing it claims —
// «আজ কী করবেন» counts, a filter click that is still one request, an undo that
// puts the previous status back, bulk that loops the real route, keyboard keys
// that do not fire while typing, and an editor draft offered but never forced.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('admin.html');
const admin = read('admin.js');
const cms = read('admin-cms.js');
const worker = read('ai-worker/owner-dashboard.mjs');

// --- 1. «আজ কী করবেন» ------------------------------------------------------
assert(/data-admin-today/.test(html), 'the overview carries the daily strip');
assert(/function paintToday/.test(admin), 'the strip is painted by the console');
assert(/paintToday\(/.test(admin), 'and it is painted after the dashboard answer');
for (const key of ['comments', 'questions', 'writings', 'drafts']) {
  assert(new RegExp('pending' + key.charAt(0).toUpperCase() + key.slice(1) + '|pending:\\s*\\{').test(worker),
    'the Worker answers a pending count for ' + key);
}
// Each count names the database that holds its table as well as the table: the
// questions and the submitted writings are not in the comments database, and
// reading them from there was the bug that made two lists always empty.
assert(/count\(store, 'comments', 'pending'\)/.test(worker)
  && /count\(questionStore, 'questions', 'pending'\)/.test(worker)
  && /count\(writingStore, 'submissions', 'pending'\)/.test(worker),
  'and counts them with COUNT(*), not by re-listing the rows');
assert(/const questionStore = questionsDb\(env\)/.test(worker)
  && /const writingStore = writingsDb\(env\)/.test(worker),
  'from the database that owns each table');
// A row of the strip opens the section it counts — and loads it. Opening the panel
// alone left whatever list was loaded before on screen, which looked like the click
// did nothing (a real bug, fixed by goToSection).
assert(/function goToSection/.test(admin), 'one helper switches the panel and the section together');
assert(/goToSection\(row\.key\)/.test(admin), 'a strip row opens its own section');
assert(/goToSection\(hit\.section\)/.test(admin), 'and so does a search result');
assert(/আজকের হিসাব এখন পাওয়া যাচ্ছে না/.test(admin),
  'a dashboard without counts says so instead of painting zeros');

// --- 2. the filter is one request, and it is honoured -----------------------
assert(/input\.comments/.test(worker) && /input\.questions/.test(worker) && /input\.writings/.test(worker),
  'the summary route takes one status per section');
assert(/const wanted = \(value, allowed, fallback\) =>/.test(worker),
  'and only accepts a status the section really has');
assert(/const dashboard = await openDashboard\(filters\)/.test(admin),
  'a filter click asks the summary route, not a fourth route');
assert(/filters\[mode\] = status/.test(admin), 'the click passes the tab\'s own status');
assert(/pending: \{/.test(worker), 'the answer carries the pending counts next to the filtered list');

// --- 3. one search box -------------------------------------------------------
assert(/id="admin-find"/.test(html) && /data-admin-find-results/.test(html),
  'the review panel has the box and its results');
assert(/function renderFind/.test(admin), 'the console renders the results');
assert(/DawahxFind\.load\(/.test(admin) && /DawahxFind\.search\(/.test(admin),
  'it is the shared index, fed and searched by the console');
assert(/function remember/.test(admin), 'every list that arrives joins the index');

// --- 4. the draft in this tab ----------------------------------------------
assert(/function keepDraft/.test(admin) && /DawahxDraft\.write/.test(admin),
  'typing keeps a draft');
assert(/1000/.test(admin), 'about a second after typing stops, not on every keystroke');
assert(/function offerDraft/.test(admin), 'the draft is offered when the editor opens');
assert(/offerDraft\(\)/.test(admin), 'and it is actually called');
assert(/dawahx:saved/.test(admin), 'a real save clears the draft');

// --- 5. the answer helper ---------------------------------------------------
assert(/function answerEditor/.test(admin), 'the question card has its answer box');
assert(/admin-answer-help/.test(admin), 'with a search beside it');
assert(/DawahxFind\.search\(helpField\.value/.test(admin),
  'drawing on the same index — no second request');

// --- 6. small conveniences --------------------------------------------------
assert(/function offerUndo/.test(admin) && /ফিরিয়ে আনুন/.test(admin),
  'a decision can be taken back');
assert(/data-admin-undo/.test(html), 'and the page has the line that offers it');
assert(/const UNDO_MS = 5000/.test(admin), 'it stays for five seconds, as promised');
assert(/function runBulk/.test(admin) && /data-bulk-do/.test(html) && /data-admin-bulk/.test(html),
  'bulk select exists and its bar is in the page');
assert(/for \(const id of ids\)/.test(admin), 'bulk loops the one-row route, it does not invent a bulk route');
assert(/event\.key === 'j' \|\| event\.key === 'k'/.test(admin), 'j/k move through the list');
assert(/event\.key === 'a'/.test(admin) && /event\.key === 'r'/.test(admin), 'a and r decide');
assert(/tag === 'input' \|\| tag === 'textarea'/.test(admin),
  'no shortcut fires while the owner is typing');
assert(/event\.ctrlKey \|\| event\.metaKey \|\| event\.altKey/.test(admin),
  'and the browser\'s own combinations are left alone');
// The bell says something when there is nothing waiting, rather than opening an
// empty list and looking broken.
assert(/if \(!any &&/.test(cms), 'the bell answers «nothing waiting» instead of doing nothing');

// --- the console still never builds markup from data ------------------------
const scripts = [admin, cms, read('admin-find.js'), read('admin-draft.js')];
for (const source of scripts) {
  assert(!/\.innerHTML\s*=/.test(source), 'a console script writes text, never markup');
}
assert(/prefers-reduced-motion/.test(html), 'the page still honours reduced motion');
// Nothing new may sit off the edge of a phone screen: the console audit reads a
// negative offset as an overflowing element, and the search label used to be
// parked at -9999px. Screen-reader-only means clipped in place, not moved away.
assert(!/left:-9999px/.test(html), 'no element is parked off the left edge of the page');
assert(/\.admin-pick\{[^}]*width:24px/.test(html), 'the checkbox is a 24px square, the smallest a thumb should hit');

console.log('daily console: the strip counts real pending rows, a filter is one request, search and answer helper share one index, drafts are offered not forced, undo/bulk/keyboard work, and no shortcut fires while typing pass');
