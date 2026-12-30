'use strict';
/* The bottom of every page used to be 140px of nothing: the footer's last line was
   pushed up by empty padding so the floating controls could not lie on top of it.
   The owner asked for that blank area back (2026-12-31), and the honest way to give
   it is to move the controls instead of the words — the page ends where its text
   ends, and .footer-end fades the arrow and the AI card while the last row is on
   screen. Pinned here so the band cannot come back as a "quick fix" on one page or
   in one stylesheet. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const css = read('style.css');

// 1. the footer ends with its own text at every width.
assert(/footer#footer\{padding-bottom:34px\}/.test(css), 'the desktop footer stops 34px after its last line');
assert(/footer#footer\{padding-bottom:30px\}/.test(css), 'and the phone footer stops 30px after it');
const stylesheets = fs.readdirSync(root).filter((name) => name.endsWith('.css'));
for (const name of stylesheets) {
  const sheet = read(name);
  // Anything over ~90px is a band, not padding: the tallest corner control ends at
  // 136px and the shortest one that matters starts at 74px above the bottom.
  const bands = [...sheet.matchAll(/footer[^{}]*\{[^}]*padding-bottom:\s*(\d{3,})px/g)]
    .filter((m) => Number(m[1]) >= 100);
  assert.deepEqual(bands, [], `${name} reserves an empty band under the footer again`);
}
// A page may still carry its own inline style; none may re-create the band.
const inlineBands = fs.readdirSync(root).filter((name) => name.endsWith('.html'))
  .filter((name) => /footer[^{}]*padding-bottom:\s*(?:[1-9]\d{2,})px/.test(read(name)));
assert.deepEqual(inlineBands, [], 'no page may pad the bottom of its footer by a band');

// 2. the controls, not the words, are what moves.
assert(/html\.footer-end :is\(\.back-to-top,\.dxa-trigger\)\{opacity:0;visibility:hidden;pointer-events:none/.test(css),
  'the arrow and the AI card fade out over the last row');
assert(/html\.footer-end body\.dxa-open \.dxa-trigger\{opacity:1;visibility:visible;pointer-events:auto\}/.test(css),
  'but an open conversation keeps its card — the panel is not page furniture');
// The rights line still keeps the right-hand gap: the analytics bubble lives in that
// corner on every page, and it is third-party code this stylesheet cannot move.
assert(/footer \.copy\{padding-right:62px;min-height:44px\}/.test(css),
  'the rights line keeps its gap for the bottom-right bubble');

// 3. both halves of the site can set the class, and neither tucks on a page that
//    barely fills the window — there the card would be unreachable.
const effects = read('effects.js');
assert(/const atEnd=max>170&&max-y<=140;/.test(effects), 'effects.js measures the last 140px of a scrolled page');
assert(/documentElement\.classList\.toggle\('footer-end',atEnd\)/.test(effects), 'effects.js sets it');
const assistant = read('assistant.js');
// quran.html and hadith.html load the assistant but not effects.js, so the widget
// watches the footer row itself.
assert(!/effects\.js/.test(read('quran.html')) && /footer#footer \.copy/.test(assistant),
  'assistant.js owns the tuck on the reader pages that have no effects.js');
assert(/const tall=\(\)=>document\.documentElement\.scrollHeight-window\.innerHeight>170;/.test(assistant),
  'the same short-page guard, so the card cannot hide on a page that fits the screen');
assert(/typeof IntersectionObserver==='function'/.test(assistant), 'and it stays silent where the observer is missing');

console.log('footer: no empty band under the last line, and the floating controls are the ones that step aside');
