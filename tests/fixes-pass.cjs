'use strict';
// The fixes pass: the quiet defects. None of these are visible on a fast laptop
// on a good connection — they show up on a phone, in a screen reader, in print,
// or when a number is rendered before its data arrives. Each assertion below
// pins one of them shut.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const css = read('style.css');
const app = read('app.js');
const sw = read('sw.js');
const home = read('index.html');

// --- 1. app.js must not block the first paint -------------------------------
// 229 KB of script in the parser's path delays LCP on every one of the 234
// pages that load it; `defer` lets the HTML paint first and keeps the accessor
// order (app.js → features.js → prayer-times.js → effects.js).
const pages = fs.readdirSync(root).filter(name => name.endsWith('.html'));
const withApp = pages.filter(name => read(name).includes('src="app.js"'));
assert(withApp.length > 200, 'the pages that use app.js are still all there');
for (const name of withApp) {
  const html = read(name);
  const tag = (html.match(/<script[^>]*src="app\.js"[^>]*><\/script>/) || [''])[0];
  assert(/\bdefer\b/.test(tag), `${name}: app.js is deferred, not parser-blocking`);
  // A classic script after a deferred one would run BEFORE it; the pages that
  // carry app.js must therefore defer the rest of the run order too.
  assert(!/<script(?![^>]*\bdefer\b)[^>]*src="(features|prayer-times|effects)\.js"/.test(html),
    `${name}: the scripts that depend on app.js keep their order`);
}

// --- 2. numbers are Bengali, and never show a wrong number -----------------
assert(!/new Intl\.NumberFormat\("en-US"\)/.test(app), 'counts are no longer formatted in English digits');
assert(/new Intl\.NumberFormat\("bn-BD"\)/.test(app), 'counts are formatted in Bengali digits');
assert(!/data-stat="[a-z]+">[0-9]/.test(home), 'the shipped fallback numbers are Bengali too');
/* This used to pin «২৪,২০৭» — a number that was already stale, so the test
   guarded the wrong value and the page kept showing it long after the list had
   grown. The fallback is now compared with stats.json itself: whatever the build
   wrote there is what must appear here, in Bengali digits with thousands
   separated exactly as the live count-up formats it. */
{
  const stats = JSON.parse(fs.readFileSync('stats.json', 'utf8'));
  const bn = n => new Intl.NumberFormat('bn-BD').format(n).replace(/\d/g, d => '০১২৩৪৫৬৭৮৯'[+d]);
  for (const slot of ['texts', 'videos']) {
    assert(home.includes('<b data-stat="' + slot + '">' + bn(stats[slot]) + '</b>'),
      'the ' + slot + ' fallback matches stats.json (' + bn(stats[slot]) + ')');
  }
}
// the count-up starts at 75% of the total, so the strip never reads «0»
assert(/from=Math\.round\(v\*0\.75\)/.test(app), 'the count-up starts near the real number, not at zero');
assert(!/Math\.round\(v\*eased\)/.test(app), 'the zero-start ramp is gone');

// --- 3. the fixes sheet ---------------------------------------------------
for (const rule of [
  'overflow-x:clip',
  ':where(a,button,select,summary,[tabindex]):focus-visible',
  'input[type="date"]::-webkit-calendar-picker-indicator',
  'font-size:max(16px,1em)',
  'overflow-wrap:anywhere',
  '@media print{',
]) assert(css.includes(rule), `the fixes sheet carries ${rule}`);
// no new motion switch was added by this pass
const fixes = css.slice(css.indexOf('FIXES PASS (2026-12)'));
assert(!/@media\(prefers-reduced-motion:reduce\)/.test(fixes), 'the fixes pass adds no motion switch');
// and the sheet is still balanced
let depth = 0; for (const ch of css) { if (ch === '{') depth++; if (ch === '}') depth--; }
assert.equal(depth, 0, 'style.css has balanced braces');

// --- 4. every image reserves its box -------------------------------------
let dimless = 0;
for (const name of pages) {
  for (const m of read(name).matchAll(/<img[^>]*>/g)) {
    if (!(/\bwidth=/.test(m[0]) && /\bheight=/.test(m[0]))) dimless++;
  }
}
assert.equal(dimless, 0, 'every <img> declares width and height, so no card jumps while it loads');

// --- 5. the shell version was bumped ------------------------------------
const version = sw.match(/const VERSION='(v\d+)'/)[1];
assert(Number(version.slice(1)) > 115, `the shell cache was bumped (now ${version}) so readers get the new CSS`);

// --- 6. no duplicate ids, no unlabelled image ---------------------------
for (const name of pages) {
  const html = read(name);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, `${name}: no duplicate id`);
  for (const m of html.matchAll(/<img[^>]*>/g)) assert(/\salt=/.test(m[0]), `${name}: every image has alt text`);
}

// --- 7. the keyboard path exists on every page that has a menu -----------
for (const name of pages) {
  const html = read(name);
  if (!/id="main-content"/.test(html) || /id="menu"/.test(html) === false) continue;
  const target = (html.match(/class="skip-link" href="([^"]+)"/) || [])[1];
  assert(target, `${name}: a reader who tabs first must find a skip link`);
  const id = target.slice(1);
  assert(html.includes(`id="${id}"`), `${name}: the skip link points at an element that exists`);
}
// the console's own skip link must land on the console's main landmark
assert(/<main id="admin-main">/.test(read('admin.html')), 'the console has one main landmark with an id');
// 404 and the shared-answer page are reachable without a mouse too
for (const name of ['404.html', 'assistant-share.html']) {
  assert(read(name).includes('class="skip-link"'), `${name}: has a skip link`);
  assert(read(name).includes('id="main-content"'), `${name}: the skip target exists`);
}

console.log('fixes: deferred scripts, Bengali counts, no-zero strip, focus rings, print, image boxes and a bumped shell pass');
