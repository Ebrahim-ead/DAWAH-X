'use strict';
/* The fatwa library shows one number for «সব» and it has to be the truth.

   Two things went wrong on 2026-12-12 and both were invisible from the outside:

   1. `app.js` keeps a hand-written base list (`FT`) *and* loads generated
      `fatwa-catalog-part-NN.js` files, and it simply concatenated them. Every one
      of the 399 base rows is also in a catalogue part, so «সব» said ২৬,৯৪৪ while
      the site actually holds ২৬,৪৭২ distinct articles — 472 phantom entries.

   2. `catalog-overlap.json` is the build-time answer to "how much do the two
      lists overlap". It is what lets the first paint show the right number before
      a single part file has arrived. Nothing tested that it exists or agrees with
      the catalogue, so a stale copy would silently restore the wrong count.

   This test reads the parts and the base list the way the browser does and
   insists the published figure is the number of distinct articles. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

/* ---- the two identity helpers, taken from app.js itself ---------------- */
const grab = (name) => {
  const start = app.indexOf('const ' + name + '=');
  assert(start >= 0, 'app.js still defines ' + name);
  /* These are arrow functions whose bodies contain braces; find the `;` that ends
     the declaration at depth zero rather than the first newline. */
  let depth = 0, i = app.indexOf('=', start) + 1, str = '', esc = false;
  for (; i < app.length; i++) {
    const c = app[i];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (str) { if (c === str) str = ''; continue; }
    if (c === '"' || c === "'" || c === '`') { str = c; continue; }
    if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') depth--;
    else if (c === ';' && depth === 0) { i++; break; }
  }
  return app.slice(start, i);
};
const identity = new Function(
  grab('normAddr') + '\n' + grab('sourceId') + '\n' + grab('hostOfUrl') + '\n' +
  grab('keyOf') + '\nreturn keyOf;')();

/* ---- the base list, evaluated exactly as the page does ----------------- */
const ftStart = app.indexOf('const FT=');
const partsStart = app.indexOf('const FATWA_PARTS=');
assert(ftStart >= 0 && partsStart > ftStart, 'app.js still declares FT before FATWA_PARTS');
const base = vm.runInNewContext(
  app.slice(ftStart, partsStart) + '\n;FT',
  { AI: 'https://al-itisam.com/view_question_answer/' });
assert(Array.isArray(base) && base.length > 100, 'the base list is the real one');

/* ---- every generated part, read the way the page reads it ------------- */
const manifest = [...app.matchAll(/\{category:"([^"]+)",src:"([^"]+)",count:(\d+)\}/g)]
  .map((m) => ({ category: m[1], src: m[2], count: Number(m[3]) }));
assert(manifest.length > 10, 'the manifest is the real one');

const win = {};
for (const file of new Set(manifest.map((m) => m.src))) {
  vm.runInNewContext(fs.readFileSync(path.join(root, file), 'utf8'), { window: win });
}

let catalogRows = 0;
const catalogKeys = new Set();
for (const entry of manifest) {
  const part = win.DAWAH_FATWAS_PARTS[entry.category];
  assert(Array.isArray(part), entry.category + ' is present in ' + entry.src);
  assert.equal(part.length, entry.count, entry.category + ': count matches the rows in ' + entry.src);
  catalogRows += part.length;
  for (const row of part) catalogKeys.add(identity(row[2]));
}

const distinct = new Set([...catalogKeys, ...base.map((row) => identity(row[2]))]).size;

/* A part file may be named twice in the manifest (two categories can share one
   file); the sum of declared counts is what the page used to print, so keep the
   comparison honest. */
const declaredSum = manifest.reduce((n, m) => n + m.count, 0);
assert.equal(catalogRows, declaredSum,
  'the manifest counts equal the rows actually in the parts');

/* ---- the published overlap file --------------------------------------- */
const overlapPath = path.join(root, 'catalog-overlap.json');
assert(fs.existsSync(overlapPath),
  'catalog-overlap.json is missing — run `node tools/build-stats.cjs` (the fatwa library ' +
  'falls back to the inflated manifest sum without it)');
const published = JSON.parse(fs.readFileSync(overlapPath, 'utf8'));

assert.equal(published.distinctTotal, distinct,
  'catalog-overlap.json: distinctTotal is the number of distinct articles the library can show ' +
  '(got ' + published.distinctTotal + ', the catalogue holds ' + distinct + ')');

const overlapActual = base.filter((row) => catalogKeys.has(identity(row[2]))).length;
assert.equal(published.alsoInCatalog, overlapActual,
  'catalog-overlap.json: alsoInCatalog is how many base rows a catalogue part already carries ' +
  '(got ' + published.alsoInCatalog + ', measured ' + overlapActual + ')');
assert.equal(published.base, base.length, 'catalog-overlap.json: base is the base list length');

/* The bug itself, stated as an assertion: showing base+manifest would be wrong,
   and the file must say so. */
const naive = base.length + declaredSum;
assert(distinct < naive,
  'the base list really does overlap the catalogue — otherwise this test proves nothing');

/* ---- and the page must actually use the figure ------------------------ */
assert(/DISTINCT_TOTAL/.test(app), 'app.js reads distinctTotal from catalog-overlap.json');
assert(/index\.size-baseDup\(\)/.test(app),
  'once parts load, «সব» is counted from the loaded identities, not from declared counts');
assert(!/base\.length\+total/.test(app) && !/counted\+manifest\.reduce/.test(app.replace(/DISTINCT_TOTAL\|\|\(counted\+manifest\.reduce/, '')),
  'the inflated base+manifest sum is not what «সব» shows');
assert(app.includes('catalog-overlap.json'),
  'app.js fetches catalog-overlap.json');

console.log('Catalogue count: ' + distinct + ' distinct articles (catalogue ' + catalogRows +
  ' rows, ' + base.length + ' hand-kept, ' + overlapActual + ' overlap); «সব» shows that number.');
