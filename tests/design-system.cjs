'use strict';
// The design-system pass: one hue set, one radius scale, one type scale, one
// motion grammar, and no layout that lies about its own content.
//
// The site had drifted into two hues plus a stray violet, five card treatments
// that each invented a border/radius/shadow, and a number strip declared as
// five columns while the markup renders four. These assertions pin the fixes so
// the drift cannot come back silently.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const css = read('style.css');
const home = read('index.html');
const cms = read('admin-cms.js');

// --- 1. the palette holds two hues, and violet is gone -----------------------
assert(/--teal:#73dfc4/.test(css), 'the teal the prayer panel already used is now a token');
assert(!/\.violet-icon\{[^}]*183,155,255/.test(css), 'violet is no longer defined anywhere');
assert(!/183,155,255|c7b3ff|#5b3fa8/i.test(css), 'no violet stop survives in the sheet');
assert(home.includes('discover-icon ask-icon'), 'the ask doorway wears the honest class name');
assert(!home.includes('violet-icon'), 'the page no longer asks for a hue that does not exist');

// --- 2. one radius / spacing / depth scale ---------------------------------
for (const token of ['--r-sm:12px', '--r-card:18px', '--r-pill:999px', '--ease-out:', '--lift:', '--lift-hover:']) {
  assert(css.includes(token), `the system declares ${token}`);
}
// no new hue is introduced by the pass: every colour is gold, teal or neutral
const pass = css.slice(css.indexOf('THE THIRD HUE, AND ONE MEASURE'));
const hues = [...new Set([...pass.matchAll(/rgba?\((\d+),(\d+),(\d+)/g)].map(m => m[1] + ',' + m[2] + ',' + m[3]))];
for (const hue of hues) {
  const [r, g, b] = hue.split(',').map(Number);
  // warm (gold family) or cool-green (teal family) or a neutral — nothing else
  const goldish = r >= g && g > b;
  const tealish = g > r && g >= b;
  const neutral = Math.max(r, g, b) - Math.min(r, g, b) < 60;
  assert(goldish || tealish || neutral, `the pass introduces no third hue (found ${hue})`);
}

// --- 3. the number strip describes the content it actually has -------------
assert(/\.stat-strip\{grid-template-columns:repeat\(auto-fit/.test(css), 'the strip sizes its columns from its own items');
assert(home.includes('class="stat-strip"'), 'the homepage still renders the strip');
const items = (home.match(/<li><a href="[^"]*"><b data-stat=/g) || []).length;
/* Two tiles: the 24,207 texts and 15,878 fatwas are one list now, so the
   929-question tile was the same link a third time and went with them; then the
   owner removed the fatwa count itself (2026-12) — the page should not report how
   many pieces exist. What is left is the catalogue and the video count. */
assert.equal(items, 2, 'two numbers are rendered');
assert(!/data-stat="fatwas"/.test(home), 'no fatwa count tile');
assert(!/\.stat-strip\{grid-template-columns:repeat\(5/.test(css.replace(/\n/g, '')), 'no rule claims five columns');

// --- 4. the prayer ring highlights without re-flowing the grid --------------
const nextRule = css.match(/\.prayer-card\.is-next\{([^}]*)\}/);
assert(nextRule, 'the next-prayer card is styled');
assert(!/grid-column/.test(nextRule[1]), 'the highlight never changes the column span (that would jump at each prayer)');

// --- 5. one language for the section kickers ------------------------------
assert(!home.includes('EXPLORE DAWAH X'), 'the Latin-only kicker is localised');
assert(/\.discover-heading>span::before/.test(css), 'the kickers carry the same short rule as the console');

// --- 6. a minimum readable size on a phone -------------------------------
const small = [...css.matchAll(/font-size:(10|10\.5)px/g)];
assert.equal(small.length, 0, 'nothing in the sheet is set below 11px');

// --- 7. motion has exactly one off switch --------------------------------
// each pass over the years added its own media query; what matters is that
// THIS pass did not append yet another one at the end — its rules live inside
// the existing switch, where a reader who asks for less motion will find them.
const passStart = css.indexOf('THE THIRD HUE, AND ONE MEASURE');
assert(passStart > 0, 'the pass is a named block');
assert(!/@media\(prefers-reduced-motion:reduce\)/.test(css.slice(passStart)),
  'the pass adds no eleventh motion switch; it joins the existing one');
const reduced = css.slice(css.lastIndexOf('@media(prefers-reduced-motion:reduce){'));
assert(/\.scripture-card/.test(reduced) && /transition:none!important/.test(reduced), 'the new card lifts stop for reduced motion');

// --- 8. Bengali digits, everywhere ---------------------------------------
assert(!/toFixed\(1\)\}\s*;\s*$/m.test(cms.split('data-cms-chart-avg')[1].slice(0, 80)),
  'the chart average is no longer printed as ASCII digits');
assert(/'\[data-cms-chart-avg\]'\)\.textContent = bn\(/.test(cms), 'the chart average goes through the Bengali formatter');

console.log('design system: one hue set, one scale, honest grid, one reduced-motion switch and Bengali digits pass');
