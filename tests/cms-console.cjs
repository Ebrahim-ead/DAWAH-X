'use strict';
// cms.html is the management half of the owner's console, next to admin.html's
// review half. This test holds three promises in place:
//
//   1. every figure on the page comes from a real file (content-index.json /
//      content-history.json) or a real Worker answer — no typed-in numbers;
//   2. the page is wired to admin-cms.js: every id and data-hook the script asks
//      for exists, and every hook in the page is used;
//   3. the page keeps the console's own rules: indexed out, one <h1>, no fixed
//      wide layout, motion off under prefers-reduced-motion, and the same shared
//      session module — no new place that stores the password.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('cms.html');
const js = read('admin-cms.js');
const index = JSON.parse(read('content-index.json'));
const history = JSON.parse(read('content-history.json'));

// --- 1. the page is a real, complete document --------------------------------
assert(/<html lang="bn"/.test(html), 'cms.html declares the page language');
assert(/<meta[^>]+noindex,nofollow/.test(html), 'the management page stays out of search engines');
assert(/<meta[^>]+viewport/.test(html), 'it is a phone-first page');
assert.equal((html.match(/<h1\b/g) || []).length, 1, 'exactly one <h1>');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
assert.equal(new Set(ids).size, ids.length, 'no duplicate ids');
assert(!/<script[^>]+src="config\.js"/.test(html), 'it loads no config.js that does not exist');

// Every script and stylesheet the page loads exists on disk.
for (const [, src] of html.matchAll(/<script[^>]+src="([^"]+)"/g)) {
  assert(fs.existsSync(path.join(root, src)), 'cms.html loads an existing script: ' + src);
}
for (const [, href] of html.matchAll(/<link[^>]+href="([^"?#]+)"/g)) {
  if (/^https?:/.test(href)) continue;
  assert(fs.existsSync(path.join(root, href)), 'cms.html loads an existing file: ' + href);
}

// The console's own stylesheet is shared, so both pages look like one product.
assert(/<style id="ad-cms">/.test(html), 'the page carries the management styles');
const cmsStart = html.indexOf('<style id="ad-cms">');
const base = html.slice(html.indexOf('<style>'), cmsStart);
const cmsStyle = html.slice(cmsStart, html.indexOf('</style>', cmsStart));
assert(base.includes('--ad-bg'), 'the shared console tokens are present');
assert.equal(cmsStyle.split('{').length, cmsStyle.split('}').length, 'the management stylesheet is balanced');

// --- 2. the script and the page are wired together ---------------------------
for (const [, id] of js.matchAll(/getElementById\('([^']+)'\)/g)) {
  assert(html.includes('id="' + id + '"'), 'cms.html has #' + id);
}
for (const [, selector] of js.matchAll(/querySelector(?:All)?\('(\[[^']+\])'\)/g)) {
  assert(html.includes(selector.slice(1, -1)), 'cms.html has ' + selector);
}
for (const [, selector] of js.matchAll(/\$\('(\[[^']+\])'\)/g)) {
  assert(html.includes(selector.slice(1, -1)), 'cms.html has ' + selector);
}
// No hook was drawn in the page and then left unwired.
for (const [hook] of html.matchAll(/data-(cms-[a-z-]+|cm-[a-z-]+)/g)) {
  assert(js.includes(hook), 'admin-cms.js uses ' + hook);
}
// The three things the console must be able to do from here.
assert(/'set'/.test(js) && /'delete'/.test(js), 'rows can be approved, rejected, published or removed');
assert(/action: 'list'/.test(js), 'rows are listed through the guarded routes');
assert(/\/admin\/comments/.test(js) && /\/admin\/questions/.test(js) && /\/admin\/writings/.test(js) && /\/admin\/own/.test(js), 'it talks to the real admin routes');
assert(/401/.test(js), 'a rejected password sends the owner back to the gate');
assert(/DawahxAdminSession/.test(js), 'signing in once covers both console pages');
assert(!/localStorage|sessionStorage/.test(js), 'the page logic never stores the password itself');
assert(/session\?\.clear\(\)/.test(js), 'signing out clears the shared session');
assert(/data-admin-auth', 'out'/.test(js), 'and marks the document signed out');

// --- 3. the figures are the site's own ---------------------------------------
assert(Number(index.sources.quran) === 6236, 'the Quran count is the real one');
assert(Number(index.sources.hadith) === 61910, 'the hadith count is the real one');
assert(Array.isArray(index.hadith.books) && index.hadith.books.length > 20, 'hadith books are enumerated');
assert(Array.isArray(index.books.list) && index.books.collections === index.books.list.length, 'book collections match the list');
assert(Array.isArray(history.series) && history.series.every((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date) && Number.isFinite(point.count)), 'the chart has one real daily count per day');
assert(Array.isArray(index.inputs) && index.inputs.length > 0, 'the index records which files it read');
// Nothing on the page may be a number of its own: the script writes every value.
assert(!/>\s*[\d,]{4,}\s*</.test(html), 'no large number is typed into the markup');

// --- 4. the console's motion and layout rules --------------------------------
const reduced = cmsStyle.slice(cmsStyle.indexOf('@media(prefers-reduced-motion:reduce)'));
assert(/animation:none!important/.test(reduced), 'the management views stop animating under reduced motion');
assert(/transition:none!important/.test(reduced), 'and their transitions stop too');
const declared = new Set([...cmsStyle.matchAll(/@keyframes\s+([\w-]+)/g)].map((match) => match[1]));
const used = new Set([...cmsStyle.matchAll(/animation:\s*([\w-]+)/g)].map((match) => match[1]).filter((name) => name !== 'none'));
assert.deepEqual([...used].filter((name) => !declared.has(name) && name !== 'admRise'), [], 'every animation used has a keyframe');
assert(/@media\(max-width:820px\)/.test(cmsStyle), 'the layout folds for phones');
const wide = [...cmsStyle.matchAll(/grid-template-columns:\s*([^;}]+)/g)]
  .map((match) => match[1])
  .filter((value) => /(^|\s)\d{3,}px/.test(value) && !/minmax\(0/.test(value));
assert.deepEqual(wide, [], 'no rigid wide grid can force a horizontal scroll');

console.log('cms.html: real figures only, every hook wired, one h1, no fixed widths, motion off, session shared with admin.html');
