/* The fatwa library's «সব» chip has to say one number in every view.

   It used to read the *loaded* slice once the first catalogue part arrived:
   `index.size - baseDup()` was taken as the distinct total while eighteen of
   nineteen parts were still on the wire, so the same site reported ২৬,৪৭২ on
   the library page, ২৬,০৭৩ after a search and ৬,৭০২ when a publication chip was
   active — and the header printed yet another number beside it.

   countOf(ALL) now keeps the build-time total (catalog-overlap.json's
   distinctTotal) until every part has loaded, then switches to the measured
   one. This test reads the shipped code and the shipped data, not a
   re-implementation. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const overlap = JSON.parse(fs.readFileSync(path.join(root, 'catalog-overlap.json'), 'utf8'));
const stats = JSON.parse(fs.readFileSync(path.join(root, 'stats.json'), 'utf8'));
const index = JSON.parse(fs.readFileSync(path.join(root, 'texts/index.json'), 'utf8'));

/* 1. the measured total the page switches to is gated on every part arriving */
assert.ok(/allPartsCounted/.test(app),
  'app.js has no `allPartsCounted` gate — countOf(ALL) may be reading a partial index again');
assert.ok(/allPartsCounted\)return index\.size-baseDup\(\)/.test(app.replace(/\s+/g, ' ')),
  'countOf(ALL) does not use the gated measured total');
/* set exactly when the last part lands */
assert.ok(/allPartsCounted=true/.test(app),
  'nothing ever sets allPartsCounted — the gate would never open');
const setter = app.split('\n').find((l) => /allPartsCounted=true/.test(l)) || '';
assert.ok(/manifest\.every/.test(setter) && /loaded\.has/.test(setter),
  'allPartsCounted is set without checking that every manifest part has loaded');

/* 2. the chip and the header must ask the same function */
const intro = app.match(/const intro=\(\)=>\{[^\n]*/);
assert.ok(intro, 'const intro missing');
assert.ok(/countOf\(ALL\)/.test(intro[0]),
  'the status line still computes its own total instead of asking countOf(ALL)');

/* 3. the number it shows is the distinct figure the catalogue really has */
assert.strictEqual(overlap.distinctTotal, index.n,
  'catalog-overlap.json says ' + overlap.distinctTotal + ' distinct articles but texts/index.json holds ' + index.n);
assert.strictEqual(stats.texts, index.n,
  'stats.json says ' + stats.texts + ' texts but texts/index.json holds ' + index.n);

/* 4. and the three figures on the page cannot disagree by construction */
assert.ok(/const countOf=c=>/.test(app), 'countOf() is gone');
assert.ok(/if\(c===ALL\)/.test(app), 'countOf() no longer special-cases «সব»');

console.log('Library total: «সব» keeps one number (' + index.n.toLocaleString('en-US') +
  ') until every catalogue part has loaded, and the header asks the same function.');
