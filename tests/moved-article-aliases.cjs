'use strict';
/* An article that moves must not become unreachable.

   al-itisam publishes the same piece at /article_details/N and
   /view_question_answer/N. tools/dedupe-texts.cjs keeps one copy and records the
   other in texts/_duplicates.json — but for a long time nothing turned that record
   into a redirect, so every old bookmark, share link and list card for a moved
   article landed on «এই লেখাটি এখনো সাইটে যোগ হয়নি।»

   Two halves have to hold, and this test checks both:

     1. tools/build-text-index.cjs turns every _duplicates.json pair into an entry
        of texts/index.json's `alias` map (old key → surviving key).
     2. app.js's reader consults that map when the requested key is absent.

   Without (1) the map is incomplete; without (2) the map is never read on the page
   that actually shows the error. Both were true on 2026-12-12. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const dup = JSON.parse(read('texts/_duplicates.json'));
assert.ok(Array.isArray(dup) && dup.length > 100, 'the dedupe record is the real one');

const index = JSON.parse(read('texts/index.json'));
const buckets = new Map();
const record = (key) => {
  const b = key.slice(-3);
  if (!buckets.has(b)) {
    const file = path.join(root, 'texts', b + '.json');
    buckets.set(b, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  }
  return buckets.get(b)[key];
};

/* --- 1. every retired key is aliased, and the alias is honest ---------- */
const alias = new Map();
for (const list of Object.values(index.alias || {})) {
  for (const pair of list) alias.set(pair.slice(0, 14), pair.slice(14));
}

const missing = [];
const lying = [];
for (const row of dup) {
  if (!row || !/^[0-9a-f]{14}$/.test(String(row.key)) || !/^[0-9a-f]{14}$/.test(String(row.kept))) continue;
  if (record(row.key)) continue;                 /* still stored: nothing to redirect */
  const target = alias.get(row.key);
  if (!target) { missing.push(row.key); continue; }
  if (!record(target)) lying.push(row.key + ' → ' + target);
}

assert.deepEqual(missing.slice(0, 5), [],
  missing.length + ' moved articles have no alias and open the «এখনো যোগ হয়নি» page: ' +
  missing.slice(0, 8).join(', ') + '\n  Fix: node tools/build-text-index.cjs');
assert.deepEqual(lying, [],
  'these aliases point at a key that is not on the site, so the reader would still fail: ' +
  lying.join(', '));

/* --- 2. the reader reads the map --------------------------------------- */
const app = read('app.js');
assert(/LOCAL_TEXTS\.alias\.has\(key\)/.test(app),
  'the reader (read.html -> app.js) must consult LOCAL_TEXTS.alias when the key is absent');
assert(/LOCAL_TEXTS\.alias\.get\(key\)/.test(app),
  'and follow the alias to the surviving key');
/* The reader page has to fetch the table at all: it used to load only for the
   list pages, so the map existed and was never in memory here. */
assert(/read-body/.test(app.slice(app.indexOf('const localTextsReady'), app.indexOf('const localTextsReady') + 400)),
  'read.html must be one of the pages that loads texts/index.json');

const routed = dup.filter((r) => record(r.key) === undefined && alias.has(r.key)).length;
console.log('Moved articles: ' + routed + ' retired keys redirect to the copy that exists (' +
  alias.size + ' aliases in texts/index.json).');
