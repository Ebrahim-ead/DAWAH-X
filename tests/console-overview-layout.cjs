'use strict';
// Two things the owner saw in the console, pinned so they cannot come back:
//
//   1. «পরামর্শ»-এর নিচে «নিজের লেখা»-র সম্পাদক চলে আসত — because opening a queue
//      section hid the review list and its own panel but never hid the article
//      editor left open from an earlier visit. Exactly one panel of the «manage»
//      view must be on screen, whichever section is open.
//   2. The dashboard was a single two-column grid with everything stacked in the
//      left column, so a short rail left a tall empty band under the library.
//      The overview is now rows: the day, the counters, the library beside the
//      shortcuts, the record, and the site — each row two columns (main + rail)
//      on a wide screen and one column below 1080px.
//
// jsdom gives structure, not layout; the widths themselves are checked by
// tools/check-console-browser.cjs in Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const html = read('admin.html');
const js = read('admin.js');
const overview = html.slice(html.indexOf('id="cms-view-overview"'), html.indexOf('id="cms-view-collection"'));

// --- 1. one panel at a time, by the code -----------------------------------
assert(/const MANAGE_PANELS = \{/.test(js), 'the manage panels are named in one place');
for (const selector of ['data-admin-review-list', 'data-admin-failed-panel', 'data-admin-suggest-panel', 'admin-own-editor']) {
  assert(js.includes(selector), 'the list of panels includes ' + selector);
}
assert(/function showPanels\(next\)/.test(js), 'one function switches them');
assert(/for \(const \[name, selector\] of Object\.entries\(MANAGE_PANELS\)\) \{[\s\S]{0,200}node\.hidden = name !== wanted/.test(js),
  'and it hides every panel that is not this section’s');
assert(/showPanels\(next\);\n    \/\/ The owner/.test(js) || /showPanels\(next\);/.test(js), 'opening a section calls it');
assert(/if \(mode === 'own'\) \{\s*showPanels\('own'\);/.test(js), 'the editor is opened through the same function');
assert(!/const reviewList = document\.querySelector\('\[data-admin-review-list\]'\)/.test(js),
  'no second, partial copy of the panel switching is left behind');

// --- 2. the dashboard is rows, not one tall column -------------------------
assert(/class="cm-view" id="cms-view-overview"/.test(html));
const order = ['class="ad-day"', 'class="ad-stats"', 'data-cms-library', 'data-manage="comments" data-tone="blue"',
  'data-admin-health', 'data-admin-sync', 'data-admin-activity'];
let at = -1;
for (const needle of order) {
  const found = overview.indexOf(needle);
  assert(found > at, 'the overview keeps its order: ' + needle);
  at = found;
}
assert.equal((overview.match(/class="ad-grid"/g) || []).length, 2, "two rows, not one tall grid");
assert.equal((overview.match(/class="ad-grid-main"/g) || []).length, 2, "each row has a main column");
assert.equal((overview.match(/class="ad-grid-rail"/g) || []).length, 2, "and a rail of its own");
assert(/class="ad-grid-main">\s*<section class="ad-panel" aria-labelledby="cms-lib-title"/.test(overview),
  'the library is the first panel of its row, not floating beside nothing');
assert(/data-manage="comments" data-tone="blue"/.test(overview), 'the shortcuts sit beside the library');
assert(/class="ad-sec-band"><h2>সাইট ও সংযোগ<\/h2>/.test(overview), 'the rows are named, so the page reads as sections');
// Every row is a main column beside a rail of its own — no row may open a second
// grid inside itself, which stacked the sync panel under the library again.
const rows = [...overview.matchAll(/<div class="ad-grid">/g)].length;
assert.equal(rows, 2, 'two rows of two columns, plus the full-width record');
assert(/<section class="ad-panel ad-record" aria-labelledby="ad-record-title">/.test(overview), 'the long record is full width, not squeezed into a rail');
assert(/data-admin-sync/.test(overview) && overview.indexOf('data-admin-sync') > overview.indexOf('class="ad-grid-rail" aria-label="সার্ভার ও সংযোগ"'),
  'the sync button sits in the server rail, under the checks');
assert(/এক নজরে সাইটের স্বাস্থ্য/.test(overview), 'the health panel keeps its own title');
assert(/\.ad-grid-main\{display:grid;gap:16px;min-width:0;align-content:start\}/.test(html), 'the main column stacks its panels');
assert(/\.ad-sec-band\{/.test(html) && /\.ad-sec-band h2\{/.test(html), 'the band is styled');
assert(/@media\(max-width:1080px\)\{\s*\.ad-grid\{grid-template-columns:minmax\(0,1fr\)\}/.test(html),
  'one column below 1080px, so the rail never floats under a panel');

// Nothing the console reads was lost in the reordering.
for (const hook of ['data-admin-today', 'data-admin-progress', 'data-admin-week', 'data-cms-stat="scripture"',
  'data-cms-library', 'data-admin-activity', 'data-admin-log', 'data-admin-unsub', 'data-admin-sync',
  'data-admin-health', 'data-cms-chart', 'data-cms-health', 'admin-diagnostics', 'data-cms-stamp']) {
  const escaped = hook.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert((html.match(new RegExp(escaped, 'g')) || []).length >= 1, 'the dashboard still has ' + hook);
}

// --- 3. the page itself, in a DOM -----------------------------------------
let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (_) {}
if (!JSDOM) {
  console.log('console overview: the markup and the panel rules hold (jsdom is not installed here)');
  process.exit(0);
}

const dom = new JSDOM(html, {
  runScripts: 'outside-only',
  url: 'https://ebrahim-ead.github.io/DAWAH-X/admin.html',
  pretendToBeVisual: true,
});
const { window } = dom;
const reply = (body) => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, json: async () => body });
window.fetch = async (url) => {
  const p = String(url);
  if (/owner\/dashboard$/.test(p)) {
    return reply({
      ok: true, comments: [], questions: [], submissions: [], events: [], log: [], week: [], unsubscribed: [],
      articles: [{ id: 1, title: 'খসড়া', status: 'draft', body: 'লেখা', created_at: 1, updated_at: 1 }],
      counts: { comments: 0, questions: 0, writings: 0, drafts: 1, pending: { comments: 0, questions: 0, writings: 0, drafts: 1, oldestQuestion: 0 } },
      suggestions: [], suggestion_counts: { pending: 0, seen: 0, rejected: 0 }, paging: {},
    });
  }
  if (/admin\/own$/.test(p)) return reply({ ok: true, articles: [], events: [] });
  if (/owner\/actions$/.test(p)) return reply({ ok: true, results: [], done: 0, failed: 0 });
  if (/version$/.test(p)) return reply({ ok: true, build: 't', routes: ['owner/dashboard', 'owner/actions'] });
  return reply({ ok: true });
};
window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
window.scrollTo = () => {};
window.HTMLElement.prototype.scrollIntoView = () => {};
for (const src of [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map((m) => m[1])) {
  const file = path.join(root, src);
  if (!fs.existsSync(file)) continue;
  try { window.eval(read(src)); } catch (_) {}
}

const tick = (ms = 200) => new Promise((resolve) => setTimeout(resolve, ms));
const PANELS = ['[data-admin-review-list]', '[data-admin-failed-panel]', '[data-admin-suggest-panel]', '#admin-own-editor'];
const visible = () => PANELS.filter((selector) => {
  const node = window.document.querySelector(selector);
  return node && !node.hidden;
});

(async () => {
  await tick(250);
  await window.DawahxConsole.signIn('secret');
  await tick(400);
  const doc = window.document;
  const open = async (kind) => {
    doc.querySelector('.ad-link[data-manage="' + kind + '"]').click();
    await tick(350);
  };
  // The editor first — this is the order that produced the bug.
  await open('own');
  assert.deepEqual(visible(), ['#admin-own-editor'], '«নিজের লেখা» shows the editor alone');
  for (const [kind, panel] of [['suggestions', '[data-admin-suggest-panel]'], ['failed', '[data-admin-failed-panel]'], ['comments', '[data-admin-review-list]']]) {
    await open(kind);
    assert.deepEqual(visible(), [panel], '«' + kind + '» shows only its own panel — never the article editor');
  }
  console.log('console overview: one panel per section, and a dashboard laid out in named rows pass');
  // The console keeps its own clocks running; a test says when it is done.
  dom.window.close();
  process.exit(0);
})().catch((error) => { console.error(error); process.exit(1); });
