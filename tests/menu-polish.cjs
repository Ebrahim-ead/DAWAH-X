'use strict';
// The design pass the owner asked for («আরও প্রফেশনাল লুক»), pinned where it can
// break: the bar, the scale, the depth, and the two things every page loads.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const css = read('style.css');
const home = read('index.html');
const app = read('app.js');

// --- 1. the bar fits without shrinking the type ------------------------------
// Ten links used to be squeezed to 12.5px. Six entries plus the gold button fit
// at 15px, and the fit loop's floor says so.
assert(/\.menu>a\{[^}]*font-size:15px/.test(css), 'a bar link is set at 15px, not 12.5px');
assert(/Math\.max\(13\.5,size-0\.5\)/.test(app), 'the loop stops at the 13.5px floor');
assert(!/size<12\.5/.test(app), 'the 12.5px floor of the ten-link bar is gone');

// --- 2. eight plain links: the dropdown is gone ------------------------------
// The owner asked for it to go. A disclosure hid three pages behind a click, so
// the bar is one line of anchors and every destination is one click away.
assert(!/<details/.test(home), 'no disclosure in the header');
assert(!/menu-panel|menu-group|menu-caret/.test(home), 'the dropdown leaves no markup behind');
assert(!/menu-group|menu-panel|menu-caret/.test(css), 'and no styles');
assert(!/menu-group|menu-panel/.test(app), 'and no script');
assert(/<a href="fatwa.html">ইসলামিক প্রশ্নোত্তর<\/a>/.test(home), 'the library is a bar link');
// The two sections the owner asked for: the library of everything published, and
// what readers asked here, each its own entry — not two names for one page.
assert(/<a href="answers.html">প্রশ্নোত্তর<\/a>/.test(home), 'the reader answers are their own entry');
assert(home.indexOf('href="fatwa.html"')<home.indexOf('href="answers.html"'), 'the library comes first');
// A reader article lights that link; a saved article (read.html, saved.html)
// keeps the hook so app.js can find the link, but claims nothing itself.
assert(/<a href="fatwa.html" data-read-nav="">ইসলামিক প্রশ্নোত্তর<\/a>/.test(read('read.html')),
  'the reader hook rides the library link');

// --- 3. one ask button, in the header ---------------------------------------
assert(/\.ask-cta\{/.test(css), 'the gold ask button has its own rule');
// On a phone the button stays labelled, just smaller: an icon-only circle was the
// one anonymous control in the bar, and the owner asked for the whole button.
const narrow=css.match(/@media\(max-width:1100px\)\{[\s\S]*?\.ask-cta[\s\S]*?\}/);
assert(narrow, 'the narrow-width ask rule exists');
assert(!/\.ask-cta span\{display:none\}/.test(css), 'the label is never hidden');
assert(/\.ask-cta\{[^}]*min-height:32px/.test(narrow[0]), 'the narrow button is a small pill');
const bars = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'))
  .filter((f) => !['admin.html', 'cms.html', 'assistant-share.html'].includes(f));
for (const page of bars) {
  const html = read(page);
  if (!/id="menu"/.test(html)) continue;
  assert(/class="ask-cta" href="ask\.html"/.test(html), page + ' carries the ask button');
  // The drawer's «প্রশ্ন করুন» line is hidden on a desktop (the gold button is
  // there instead), so the two never appear side by side.
  const nav = html.match(/<nav\b[^>]*id="menu"[^>]*>[\s\S]*?<\/nav>/)[0];
  assert(!/<a\b[^>]*href="ask\.html"[^>]*>প্রশ্ন করুন<\/a>/.test(nav.replace(/<a\b[^>]*menu-drawer-only[^>]*>প্রশ্ন করুন<\/a>/, '')),
    page + ' keeps the ask line in the drawer only');
}

// --- 4. one scale: radii, depth, type, focus ---------------------------------
for (const token of ['--r-xs:8px', '--r-md:14px', '--r-lg:20px', '--e-1:', '--e-2:', '--e-3:',
  '--t-h2:', '--t-lead:', '--lh-body:1.75', '--ink-hair:', '--focus:']) {
  assert(css.includes(token), 'the sheet declares ' + token);
}
// Section heading: three clamps used to say the same thing three ways.
assert(!/font-size:clamp\(22px,3vw,30px\)/.test(css), 'the duplicate heading clamp is gone');
assert((css.match(/font-size:var\(--t-h2\)/g) || []).length >= 3, 'the headings read one step');
// Bengali needs the taller line: 1.65 was set for Latin text.
assert(/body\{[^}]*line-height:var\(--lh-body/.test(css), 'the body line height comes from the token');
assert(!/^body\{[^}]*line-height:1\.65/sm.test(css), 'the old 1.65 body measure is gone');
// Every focusable thing shares one ring, so a keyboard user sees the same signal
// on every surface.
assert(/a:focus-visible,button:focus-visible[^{]*\{outline:none!important;box-shadow:var\(--focus\)/.test(css),
  'one focus ring, from one token');
assert(/summary:focus-visible/.test(css), 'the disclosure summary is in the ring list');
// Card depth: the inner hairline is what makes a dark card read as a surface.
assert(/\.scripture-card,\.home-unified-link a,\.keep-list li\{box-shadow:var\(--ink-hair\)\}/.test(css),
  'flat cards get the same inner hairline the others have');

// --- 5. the passive scripts and the font start early, but block nothing -------
/* `effects.js` is no longer preloaded as well as deferred: `defer` already means
   "download with the HTML, run after it", so the preload was a second reference
   to the same file and only competed with the hero picture for bandwidth. The
   scripts that the first screen waits for keep their preload. */
for (const name of ['features.js', 'prayer-times.js']) {
  assert(home.includes('<link rel="preload" as="script" href="' + name + '" fetchpriority="low"/>'),
    name + ' is preloaded while the HTML parses');
}
for (const name of ['effects.js', 'features.js', 'prayer-times.js']) {
  assert(home.includes('<script defer src="' + name + '">'), name + ' still runs in the same order');
  assert(!home.includes('data-passive'), 'no invented attribute is left on ' + name);
}
assert(!/rel="preload" as="script" href="effects\.js"/.test(home),
  'effects.js is fetched once, by its defer tag');
assert(/<link rel="preload" as="font" type="font\/woff2" href="fonts\/hind-siliguri-bengali-400-normal\.woff2" crossorigin\/>/.test(home),
  'the face every word is painted in is fetched with the HTML, not after the sheet');
/* app.js is the one script that must stay eager: it draws the notice, the menu
   and the header button. It carried fetchpriority="low", which told the browser
   to fetch it last — the opposite of eager — so on a slow connection the header
   could paint without its button and the interaction came late. `defer` alone is
   what every other page script uses, and it still runs after the HTML parses. */
assert(/<script defer src="app\.js"><\/script>/.test(home),
  'app.js is deferred but not de-prioritised');
assert(!/<script[^>]*fetchpriority="low"[^>]*app\.js/.test(home),
  'no page demotes app.js below the other scripts');

// --- 6. the two data bugs ---------------------------------------------------
// (a) a deploy must record which migration it applied. The row was documented in
//     the SQL file and missing from the Worker, so the table stayed empty.
const ensure = fs.readFileSync(path.join(ROOT, 'ai-worker', 'ensure-tables.mjs'), 'utf8');
assert(/INSERT OR IGNORE INTO schema_migrations/.test(ensure),
  'a deploy writes its own migration row');
// (b) the closure switch writes to the console's change log, so «কে কী করল» and
//     «বন্ধ-খোলার রেকর্ড» cannot disagree about whether anything happened.
const status = fs.readFileSync(path.join(ROOT, 'ai-worker', 'site-status.mjs'), 'utf8');
assert(/INSERT INTO owner_log \(kind, row_id, action, title, created_at\)/.test(status),
  'a press on the switch is written to the change log');
assert(/own[_\s]?actions/i.test(status) || /DELETE FROM owner_log WHERE id NOT IN/.test(status),
  'and the log stays bounded, exactly like the other writers');
assert(/site_status: 'সাইটের অবস্থা'/.test(read('admin.js')), 'the console has a word for those lines');

console.log('menu polish: eight links at full size, one scale, one focus ring, early font and passive scripts, and the two data roads agree');
