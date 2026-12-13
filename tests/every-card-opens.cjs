/* The defect the owner reported from a screenshot: a real catalogue card opened
   «এই লেখাটি এখনো সাইটে যোগ হয়নি» even though the text was on the site.

   Each catalogue row carries the source URL. The page builds its key with
   textKey(url) — so this test does exactly the same, then asks the reader's own
   two lookup tables (stored texts, and texts/index.json's alias map) whether the
   reader would find anything. A card that resolves to neither is a dead card. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

/* textKey() is lifted verbatim from app.js — a re-implementation here could
   drift from the page and hide the very bug this test exists to catch. */
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const start = appSrc.indexOf('function textKey(');
assert.ok(start > 0, 'textKey() is gone from app.js — this test cannot measure anything');
let depth = 0;
let end = -1;
for (let i = start; i < appSrc.length; i++) {
  if (appSrc[i] === '{') depth++;
  else if (appSrc[i] === '}' && --depth === 0) { end = i + 1; break; }
}
const textKey = new Function(appSrc.slice(start, end) + ';return textKey;')();

/* what the site stores */
const stored = new Set();
for (const f of fs.readdirSync(path.join(root, 'texts'))) {
  if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
  for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'texts', f), 'utf8')))) stored.add(k);
}
/* how the reader's alias map is built (app.js: pair.slice(0,14) → pair.slice(14)) */
const alias = new Map();
for (const arr of Object.values(JSON.parse(fs.readFileSync(path.join(root, 'texts/index.json'), 'utf8')).alias))
  for (const pair of arr) alias.set(pair.slice(0, 14), pair.slice(14));
const resolves = (k) => stored.has(k) || (alias.has(k) && stored.has(alias.get(k)));

/* the catalogue the library actually loads */
const g = {};
for (const f of fs.readdirSync(root).filter((f) => /-catalog-part-\d+\.js$/.test(f)).sort()) {
  try { new Function('window', fs.readFileSync(path.join(root, f), 'utf8'))(g); } catch (e) {}
}
const keys = new Set();
const dead = [];
for (const category in g) for (const part in (g[category] || {})) for (const row of g[category][part]) {
  if (!row || !row[2]) continue;
  const k = textKey(String(row[2]));
  if (keys.has(k)) continue;
  keys.add(k);
  if (!resolves(k)) dead.push({ k, title: String(row[1]).slice(0, 60), url: String(row[2]) });
}

assert.ok(keys.size > 20000, 'the catalogue shipped only ' + keys.size + ' distinct rows — the loader broke');
assert.deepStrictEqual(dead.slice(0, 5), [],
  dead.length + ' catalogue cards resolve to no stored text and no alias, so they open ' +
  '«এই লেখাটি এখনো সাইটে যোগ হয়নি»: ' + JSON.stringify(dead.slice(0, 5)));

/* Every alias target must really be stored, or the reader would follow an alias
   into nothing — a worse failure than having no alias at all. */
const dangling = [];
for (const [from, to] of alias) if (!stored.has(to)) dangling.push(from + '→' + to);
assert.deepStrictEqual(dangling.slice(0, 5), [], dangling.length + ' aliases point at text that is not stored');

console.log('Every card opens: ' + keys.size + ' distinct catalogue cards, all resolve to stored text; ' +
  alias.size + ' aliases, none dangling.');
