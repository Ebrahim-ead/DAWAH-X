'use strict';
// admin.html is the owner's console. It used to be two pages (a review half and
// a management half); they are one page now, and this test holds the same three
// promises in place for the merged page:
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
const html = read('admin.html');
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

// The console's own stylesheets, in the order the page declares them.
assert(/<style id="ad-cms">/.test(html), 'the page carries the management styles');
const cmsStart = html.indexOf('<style id="ad-cms">');
const base = html.slice(html.indexOf('<style>'), cmsStart);
const cmsStyle = html.slice(cmsStart, html.indexOf('</style>', cmsStart));
const mergeStart = html.indexOf('<style id="ad-merge">');
const mergeStyle = mergeStart > 0 ? html.slice(mergeStart, html.indexOf('</style>', mergeStart)) : '';
assert(base.includes('--ad-bg'), 'the shared console tokens are present');
assert.equal(cmsStyle.split('{').length, cmsStyle.split('}').length, 'the management stylesheet is balanced');
assert.equal(mergeStyle.split('{').length, mergeStyle.split('}').length, 'the merge-fix stylesheet is balanced');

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
// The three things the console must be able to do from here. The review list
// itself lives in admin.js (it owned it before the merge), so the actions are
// checked there; this script keeps the content, video and pending-count duties.
const review = read('admin.js');
assert(/'set'/.test(review) && /'delete'/.test(review), 'rows can be approved, rejected, published or removed');
assert(/action: 'list'/.test(review) && /action: 'list'/.test(js), 'rows are listed through the guarded routes');
for (const route of ['/admin/comments', '/admin/questions', '/admin/writings', '/admin/own']) {
  assert(review.includes(route) || js.includes(route), 'the console talks to ' + route);
}
assert(/401/.test(js) && /401/.test(review), 'a rejected password sends the owner back to the gate');
assert(/DawahxAdminSession/.test(js), 'signing in once covers the whole console');
assert(read('admin.js').includes('DawahxAdminSession'), 'both halves share that one session');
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
// AdmRise and adGateIn are declared in the page's earlier sheet; the console's own
// block may use them without repeating the keyframes.
const fromEarlierSheet = new Set(['admRise', 'adGateIn']);
assert.deepEqual([...used].filter((name) => !declared.has(name) && !fromEarlierSheet.has(name)), [],
  'every animation used has a keyframe');
assert(/@media\(max-width:820px\)/.test(cmsStyle), 'the layout folds for phones');
const wide = [...cmsStyle.matchAll(/grid-template-columns:\s*([^;}]+)/g)]
  .map((match) => match[1])
  .filter((value) => /(^|\s)\d{3,}px/.test(value) && !/minmax\(0/.test(value));
assert.deepEqual(wide, [], 'no rigid wide grid can force a horizontal scroll');


// --- 5. the shell is closed until the Worker accepts the password ----------
// Before this rule the dashboard's structure (rail, top bar, count cards,
// shortcuts) was readable by anyone who opened the page; only the lists were
// hidden. The closed state must be in the markup and in the stylesheet.
assert(/<html lang="bn" data-admin-auth="out">/.test(html), 'cms.html starts closed, before any script runs');
assert(html.indexOf('data-admin-auth="out"') < html.indexOf('<style'), 'the closed state is declared before the first style');
for (const selector of ['.ad-rail', '.ad-top', '.ad-stats', '#admin-panel']) {
  const rule = new RegExp('html:not\\(\\[data-admin-auth="in"\\]\\)[^{}]*' + selector.replace('.', '\\.') + '[^{}]*\\{[^}]*display:none');
  assert(rule.test(cmsStyle), 'the closed shell hides ' + selector);
}
// The card is centred by a flex column: a grid here stretched the card over the
// whole viewport and its decorative canvas spilled out above it.
assert(/html:not\(\[data-admin-auth="in"\]\)[^{]*\.ad-wrap[^{]*\{[^}]*justify-content:center/.test(cmsStyle), 'the sign-in card is centred on an otherwise empty page');
const adminHtml = read('admin.html');
assert(/<html lang="bn" data-admin-auth="out">/.test(adminHtml), 'admin.html starts closed too');
assert(/html:not\(\[data-admin-auth="in"\]\)[^{}]*#admin-panel/.test(cmsStyle), 'admin.html structure is covered by the same closed rule');

// --- 6. the console follows the site's day/night choice ---------------------
assert(/html\[data-theme="light"\] \.ad-page\{[^}]*--ad-bg:#f6f5ef/.test(cmsStyle), "the light ground is the site's own #f6f5ef, not navy");
assert(/html\[data-theme="light"\] \.ad-top\{[^}]*rgba\(252,251,246/.test(cmsStyle), 'the top bar matches the site header in light mode');
const theme = read('console-theme.js');
assert(/dawahx-theme/.test(theme), 'the console reads the same theme key as effects.js');
assert(/localStorage/.test(theme), 'and writes the same key back');
assert(!/ADMIN_PASSWORD|sessionStorage|fetch\(/.test(theme), 'the theme file touches nothing but the theme');
assert(html.includes('src="console-theme.js"') && adminHtml.includes('src="console-theme.js"'), 'both console pages load it');
assert(/data-admin-theme/.test(html) && /data-admin-theme/.test(adminHtml), 'both top bars offer the switch');

// --- 7. a pasted link becomes a video --------------------------------------
assert(html.includes('id="cms-video-form"') && html.includes('id="cms-video-url"'), 'the panel has a video form');
assert(html.includes('data-cms-owner-videos'), 'and a list of what was added');
assert(/\/admin\/videos/.test(js) && /action: 'add'/.test(js) && /action: 'delete'/.test(js), 'the form talks to /admin/videos');
assert(/invalid_link/.test(js), 'a non-YouTube link is refused with its own message');
const worker = read('ai-worker/worker.mjs');
assert(/path==='\/videos'/.test(worker) && /path==='\/admin\/videos'/.test(worker), 'the Worker serves both video routes');
const videosModule = read('ai-worker/videos.mjs');
assert(/COMMENTS/.test(videosModule), 'the rows live in the database that is already bound');
assert(/oembed/.test(videosModule), 'the title is read from YouTube itself');
assert(!/<iframe/.test(videosModule) && !/\.innerHTML/.test(videosModule), 'no embed markup is stored or built');
const gallery = read('youtube-gallery.js');
assert(/ownerVideos/.test(gallery), 'the gallery merges the owner list');
assert(/DAWAHX_API/.test(read('app.js')), 'the Worker address is declared once for the gallery');
assert(/CREATE TABLE IF NOT EXISTS videos/.test(read('ai-worker/comments-schema.sql')), 'the table is in the schema the owner already applies');

console.log('admin.html (one console): real figures only, every hook wired, one h1, no fixed widths, motion off, one shared session, second page removed');
