'use strict';
// The second round of daily-console work, held by one test.
//
// Each item here was a real complaint, so each is checked for the thing that made
// it a complaint — not for a function name:
//
//   1. a question row carries the reply address and the published date (it used to
//      say «যোগাযোগ দেওয়া হয়নি» about a reader who had left one);
//   2. the daily strip says how long the oldest question has waited;
//   3. a half-written answer survives a closed tab, in its own slot;
//   4. the health card proves which build is live by its routes, not by its name;
//   5. a comment opens the page it was written on;
//   6. the reply address is one press from the clipboard;
//   7. the list on screen can be downloaded as a CSV that Excel reads;
//   8. an accepted writing goes into the editor instead of into a hand-written file.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('admin.html');
const admin = read('admin.js');
const cms = read('admin-cms.js');
const worker = read('ai-worker/owner-dashboard.mjs');
const draft = read('admin-draft.js');

// --- 1. the question row is complete ---------------------------------------
for (const field of ['contact', 'topic', 'religion', 'answered_at']) {
  assert(new RegExp(field + ':').test(worker), 'the dashboard answers the question field «' + field + '»');
}
assert(/SELECT id, name, contact, topic, religion, question, answer, created_at, answered_at, status/.test(worker),
  'and reads it from the table in the same one query');
assert(/item\.contact \|\| 'যোগাযোগ দেওয়া হয়নি'/.test(admin),
  'the panel still says honestly when a reader left no address');
assert(/item\.answered_at \? 'প্রকাশিত: ' \+ when\(item\.answered_at\)/.test(admin),
  'an answered question shows when it was published');

// --- 2. how long has it waited ---------------------------------------------
assert(/MIN\(created_at\)/.test(worker), 'the Worker reports the oldest pending question');
assert(/oldestQuestion/.test(worker) && /oldestQuestion/.test(admin),
  'and the strip turns it into days');
assert(/function waitedDays/.test(admin), 'one place counts the days');
assert(/দিন ধরে উত্তরহীন/.test(admin), 'a row older than a day says so on its card');
// The whole counts object has to survive the trip into the page, or the strip
// silently loses `pending` — this was a real bug found while testing.
assert(/pending: data\.counts\.pending/.test(admin),
  'the page keeps the answer\'s own `pending` object instead of rebuilding it');

// --- 3. the answer draft ----------------------------------------------------
assert(/dawahx-answer-draft/.test(draft), 'the draft module has a slot per place a draft is typed');
assert(/const keys = \{ own: KEY, answer:/.test(draft), 'the answer box has its own key, separate from the article');
assert(/write: keep/.test(draft) && /get slot\(\)/.test(draft), 'and remembers which slot it wrote last');
assert(/DawahxDraft\?\.write\(\{ body: field\.value, id: item\.id \}, draftKey\)/.test(admin),
  'a half-written answer is kept a second after typing stops');
assert(/DawahxDraft\?\.clear\('answer:' \+ id\)/.test(admin), 'publishing the answer clears its draft');
assert(/অসমাপ্ত খসড়া আছে/.test(admin), 'the draft is offered under the box, never forced into it');

// --- 4. which build is live -------------------------------------------------
assert(/NEWEST_ROUTE = 'owner\/site-status'/.test(cms),
  'the health card knows the newest route it should expect');
assert(/নতুন ডিপ্লয় বাকি/.test(cms), 'and says plainly when that route is missing');
assert(/routes\.includes\('admin\/own'\)/.test(cms), 'the older route check stays');
// The name is a date plus a short word, so a newer deploy only has to be
// believable — pinning the exact string here would fail every release.
assert(/const BUILD = '\d{4}-\d{2}-\d{2}-[a-z0-9-]{3,}'/.test(read('ai-worker/worker.mjs')),
  'the Worker names this deploy something the owner can recognise');

// --- 5. the page a comment belongs to --------------------------------------
assert(/admin-meta-link/.test(admin) && /admin-meta-link/.test(html),
  'a comment can be opened at the page it was written on');
assert(/\/\^\[0-9a-f\]\{10,16\}\$\/\.test\(key\)/.test(admin),
  'only a text key or a page name becomes a link — never a stored address as-is');
assert(/read\.html\?k=/.test(admin), 'a text opens the reader');

// --- 6. the reply address, copied ------------------------------------------
assert(/function copyText/.test(admin), 'one copy helper serves every place that needs it');
assert(/navigator\.clipboard\.writeText/.test(admin) && /execCommand\('copy'\)/.test(admin),
  'with a fallback for a browser that has no clipboard API');
assert(/যোগাযোগ কপি করুন/.test(admin), 'the question card offers it');

// --- 7. the list as a file --------------------------------------------------
assert(/function csvFor/.test(admin) && /function downloadCsv/.test(admin),
  'a CSV is built and downloaded');
assert(/ufeff/.test(admin), 'with a BOM, so Excel reads Bengali instead of mojibake');
assert(/replace\(\/"\/g, '""'\)/.test(admin), 'and every cell is quoted, quotes doubled');
assert(/data-admin-csv/.test(html), 'the button is in the page');
assert(/downloadCsv\(currentSection\(\)/.test(admin), 'and it downloads the section on screen');
// It must never pretend: an empty list says so.
assert(/নামানোর মতো কিছু নেই/.test(admin), 'an empty list says it is empty instead of writing a file');

// --- 8. an accepted writing becomes an article ------------------------------
assert(/function writingToEditor/.test(admin), 'an accepted writing can be moved into the editor');
assert(/এডিটরে নিয়ে যান/.test(admin), 'one press does it');
assert(/ownDirty\(\) && !window\.confirm/.test(admin), 'an unsaved article is confirmed away, never lost silently');
assert(/loadOwnIntoEditor\(null\)/.test(admin), 'it starts a new article, it does not edit an old one');
assert(/ownSourceInput\.value = \/\^https/.test(admin), 'a real source address travels; a missing one stays empty');
// Nothing is published by that press.
assert(!/writingToEditor[\s\S]{0,400}saveOwn\('published'\)/.test(admin),
  'the press moves text into the editor and does not publish anything');

// --- the rules that still hold --------------------------------------------
for (const source of [admin, cms, draft, read('admin-find.js')]) {
  assert(!/\.innerHTML\s*=/.test(source), 'the console still builds text, never markup');
}
assert(/prefers-reduced-motion/.test(html), 'the page still honours reduced motion');
assert(/v1[2-9][0-9]/.test(read('sw.js')), 'the service worker cache moved on with these files');

console.log('daily console, round two: complete question rows, the age of the oldest question, an answer that survives the tab, a build proven by its routes, comments that open their page, one-press reply address, a Bengali-safe CSV, and an accepted writing that lands in the editor pass');
