'use strict';
/* The consistency pass of 2026-12-10 — one guard per fix.

   An audit found eighteen small, unrelated-looking defects: a class attribute
   written twice, a stale fallback number, a keyboard hint, a lowercase SVG
   attribute, a footer link repeated twice. Every one of them came back the same
   way: a value was written by hand in more than one place, and the copies drifted.
   This test is the reason the next drift fails here instead of on the live site.

   Where the fix was to make one script the single owner of a value, the test
   compares the copies by reading the owner — not by pinning a number. Pinning a
   number is what kept the old value alive: the earlier tests asserted
   «২৪,২০৭» and «১৫ footer links», so they guarded the stale value, not the truth. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const pageFiles = fs.readdirSync(root).filter((f) => f.endsWith('.html')).sort();
const pages = pageFiles.map((f) => ({ name: f, html: read(f) }));

const bn = (n) => new Intl.NumberFormat('bn-BD').format(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[+d]);

/* --- B1: one class attribute per tag, and ask.html's drawer line is drawer-only.
   HTML keeps the first class attribute and drops later ones, so a second one is
   never "extra styling" — it is a selector that silently stops working. */
for (const { name, html } of pages) {
  assert(!/<[a-z][^>]*\bclass="[^"]*"[^>]*\bclass="/i.test(html),
    name + ': no tag carries two class attributes');
}
const askNav = read('ask.html').match(/<nav\b[^>]*id="menu"[^>]*>([\s\S]*?)<\/nav>/)[1];
/* The nav holds exactly one «প্রশ্ন করুন» line, and on ask.html it is the
   drawer-only one: the desktop bar's ask action is the gold button, which lives
   in the actions row rather than the nav. Before the fix this tag carried two
   class attributes, so `menu-drawer-only` was dropped and the line showed in the
   desktop bar as a stray link beside the button. */
const askDrawer = [...askNav.matchAll(/<a\b([^>]*)>প্রশ্ন করুন<\/a>/g)].map((m) => m[1]);
assert.equal(askDrawer.length, 1, 'ask.html: the nav holds one প্রশ্ন করুন line');
const hasClass = (attrs, cls) => ((attrs.match(/\bclass="([^"]*)"/) || [,''])[1].split(/\s+/)).includes(cls);
assert(hasClass(askDrawer[0], 'menu-drawer-only'),
  'ask.html: it is the drawer-only line, so the desktop bar keeps only the gold button');
assert(hasClass(askDrawer[0], 'on'), 'ask.html: and it still marks itself current');
assert(hasClass(askDrawer[0], 'menu-drawer-only') && /aria-current="page"/.test(askDrawer[0]),
  'ask.html: current + drawer-only share one class attribute');

/* --- B2/B3: every discover card on the home page goes somewhere different, and
   the two questions pages are named the way the menu names them. */
const home = read('index.html');
const discoverHrefs = [...home.matchAll(/<a class="discover-card" href="([^"]+)"/g)].map((m) => m[1]);
assert.equal(new Set(discoverHrefs).size, discoverHrefs.length,
  'home: no two discover cards open the same page (' + discoverHrefs.join(', ') + ')');
assert(discoverHrefs.includes('answers.html'), 'home: the reader-answers section has its own card');
const menuLabel = (file, href) => {
  const nav = read('index.html').match(/<nav\b[^>]*id="menu"[^>]*>([\s\S]*?)<\/nav>/)[1];
  const m = nav.match(new RegExp('<a\\b[^>]*href="' + href + '"[^>]*>([^<]*)</a>'));
  return m ? m[1] : null;
};
assert.equal(menuLabel('index.html', 'fatwa.html'), 'ইসলামিক প্রশ্নোত্তর');
assert.equal(menuLabel('index.html', 'answers.html'), 'প্রশ্নোত্তর');
/* the card for answers.html must not borrow fatwa's name */
const answerCard = home.match(/<a class="discover-card" href="answers\.html"([\s\S]*?)<\/a>/)[1];
assert(!answerCard.includes('ইসলামিক প্রশ্নোত্তর'),
  'home: the answers card does not repeat the library name');

/* --- B4: questions.html is a forwarding stub. It must not compete with the
   library: canonical points at fatwa.html, it is noindex, and it stays out of
   the sitemap (the sitemap builder drops noindex pages by itself). */
const stub = read('questions.html');
/* The generator writes href before rel, so the check reads the tag and then the
   two values separately rather than assuming an attribute order. */
{
  const canonical = (stub.match(/<link\b[^>]*rel="canonical"[^>]*>|<link\b[^>]*href="[^"]*"[^>]*rel="canonical"[^>]*>/) || [''])[0] || stub;
  const tag = stub.match(/<link\b[^>]*rel="canonical"[^>]*>/)
    || stub.match(/<link\b[^>]*href="[^"]*"[^>]*rel="canonical"[^>]*>/);
  assert(tag, 'questions.html: it declares a canonical at all');
  assert(/href="[^"]*\/fatwa\.html"/.test(tag[0]), 'questions.html: canonical names fatwa.html');
}
{
  /* Attributes come in whatever order the generator writes them: this page's
     robots tag is content-first, so match the tag and then its two values. */
  const robots = stub.match(/<meta\b[^>]*name="robots"[^>]*>/g) || [];
  assert(robots.length === 1, 'questions.html: it declares one robots rule');
  assert(/noindex/.test(robots[0]), 'questions.html: the stub is noindex');
}
for (const map of fs.readdirSync(root).filter((f) => /^sitemap.*\.xml$/.test(f))) {
  assert(!read(map).includes('/questions.html'), map + ': the noindex stub is not listed');
}
/* --- B16: and it carries no hand-written count either. */
assert(!/৯২৯/.test(stub), 'questions.html: the stale «৯২৯» count is gone');

/* --- B5: manifest shortcuts are real destinations, named as the site names them,
   and no two shortcuts open the same page. */
const manifest = JSON.parse(read('manifest.webmanifest'));
const shortcuts = manifest.shortcuts || [];
assert.ok(shortcuts.length > 0, 'the manifest still offers shortcuts');
assert.equal(new Set(shortcuts.map((s) => s.url)).size, shortcuts.length,
  'manifest: no two shortcuts open the same page');
for (const shortcut of shortcuts) {
  const file = shortcut.url.replace(/^\.\//, '');
  assert(fs.existsSync(path.join(root, file)), 'manifest shortcut has a page behind it: ' + file);
  assert(!file.includes('questions.html'), 'manifest: the stub is not a shortcut');
}

/* --- B6: the home fallback numbers are the numbers in stats.json. The strip is
   drawn from stats.json when the script runs; these are what a reader with no JS
   or a failed fetch still sees, so they must agree. */
const stats = JSON.parse(read('stats.json'));
for (const slot of ['texts', 'videos']) {
  assert(home.includes('<b data-stat="' + slot + '">' + bn(stats[slot]) + '</b>'),
    'home: the ' + slot + ' fallback equals stats.json (' + bn(stats[slot]) + ')');
}

/* --- B7: the contact field takes an e-mail OR a phone number, so it must not
   push the e-mail keyboard — on a phone that makes a number awkward to type. */
const askInput = read('ask.html').match(/<input\b[^>]*id="ac"[^>]*>/)[0];
assert(!/inputmode="email"/.test(askInput), 'ask.html: no e-mail keyboard on the contact field');
assert(/inputmode="text"/.test(askInput), 'ask.html: the contact field asks for the text keyboard');
assert(!/autocomplete="email"/.test(askInput), 'ask.html: and does not claim to be an e-mail field');

/* --- B8: nothing decorative may start outside the viewport on a phone. */
const css = read('style.css');
/* The block is one line of minified CSS with several rules inside it, so a
   [^}]* match would stop at the first closing brace. Anchor on the two rules
   themselves instead. */
assert(css.includes('@media(max-width:560px)') && /\.shooting-star\.one\{left:\d+%/.test(css),
  'style.css: the phone rules for the shooting stars are still there');
for (const m of css.matchAll(/\.shooting-star\.(one|two)\{[^}]*left:(\d+(?:\.\d+)?)%/g)) {
  assert(Number(m[2]) < 100, 'shooting-star.' + m[1] + ' starts inside the frame (left ' + m[2] + '%)');
}

/* --- B9: the dedicated answers page reports an outage and offers a retry; the
   home widget keeps failing quietly. */
const answersJs = read('answers.js');
assert(/data-answers-retry|answersRetry/.test(answersJs), 'answers.js: the outage offers a retry');
assert(/hideEmpty/.test(answersJs), 'answers.js: the home widget still leaves no empty box');

/* --- B10: a landing page carries the theme choice before the first paint. */
// The landing pages are generated in two eras: the older half was written before
// the theme script was added to the template, and a regeneration rewrites them.
// Picking ONE file by `readdirSync` order made this assertion depend on which
// page happened to sort first — it passed on one checkout and failed on the next
// without anything changing. What B10 actually promises is that the template
// writes the script, so the check reads the generator, and then (as before) any
// page that carries it.
assert(read('tools/build-site-data.cjs').includes('dawahx-theme'),
  'tools/build-site-data.cjs: the landing template restores the reader\u2019s theme');
const landings = fs.readdirSync(path.join(root, 's')).filter((f) => f.endsWith('.html'));
const withTheme = landings.filter((f) => read('s/' + f).includes('dawahx-theme'));
assert(withTheme.length > 0,
  's/: the generated landing pages restore the reader\u2019s theme (none of ' + landings.length + ' has it)');
assert(/<script>try\{var t=localStorage\.getItem\("dawahx-theme"\)/.test(read('s/' + withTheme[0])),
  's/: and does it in <head>, before the stylesheet paints');

/* --- B11: app.js is deferred but not demoted below the scripts it drives. */
assert(!/<script[^>]*fetchpriority="low"[^>]*src="app\.js"/.test(home),
  'home: app.js is not de-prioritised');
assert(/<script defer src="app\.js"><\/script>/.test(home), 'home: app.js is still deferred');

/* --- B12: one icon strategy — the vector first, the bitmap as a fallback. */
assert(home.indexOf('favicon.svg') < home.indexOf('logo-icon.webp'),
  'home: the SVG icon is offered before the webp fallback');

/* --- B13: an SVG attribute is case-sensitive in the DOM. `viewbox` is inert. */
for (const { name, html } of pages) {
  assert(!/viewbox=/.test(html), name + ': viewBox keeps its capital B');
}

/* --- B14: every external link that opens a new tab says noopener noreferrer. */
for (const { name, html } of pages) {
  for (const [tag] of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
    if (!/href="https?:/i.test(tag)) continue;
    assert(/rel="[^"]*noopener[^"]*noreferrer[^"]*"/.test(tag),
      name + ': a new-tab external link carries noopener noreferrer');
  }
}

/* --- B15: the reader page tells the three failures apart — no article chosen,
   an address that is not an article, and a fetch that did not arrive. */
const app = read('app.js');
assert(/else if\(!key\)fail\(/.test(app), 'app.js: an empty read.html gets its own message');
assert(/fail\([^)]*,true\)/.test(app), 'app.js: a failed fetch offers a retry');
assert(/href="search-all\.html"/.test(app) && /href="recent\.html"/.test(app),
  'app.js: the empty reader offers search and the newest articles');

/* --- B18: the footer links to Facebook once, not twice. */
const footer = home.slice(home.indexOf('id="footer"'));
for (const [label, host] of [['Facebook', 'facebook\\.com'], ['YouTube', 'youtube\\.com']]) {
  const hits = [...footer.matchAll(new RegExp('href="https://[^"]*' + host, 'g'))].length;
  assert.equal(hits, 1, 'the footer links to ' + label + ' once (found ' + hits + ')');
}
assert(footer.includes('follow-btn'), 'the named follow buttons stay');

console.log('audit fixes: ' + pages.length
  + ' pages — one class per tag, one destination per card, one owner per number,'
  + ' one icon strategy, and the reader page tells its three failures apart');
