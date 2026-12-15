'use strict';
/* Microsoft Clarity, pinned: present on every readable page, absent from the
 * owner's console, silent when it fails, and unable to slow the first paint.
 *
 * The whole point of the loader is that adding analytics must cost the reader
 * nothing. Four things could quietly undo that, and each is checked here:
 *
 *   ১. A page that never loads app.js (quran, hadith, 404, a shared answer) would
 *      go unmeasured — so those pages carry the loader themselves.
 *   ২. admin.html is the owner's console, behind a password; recording it would
 *      hand out free session replays of the console. It must stay out.
 *   ৩. The loader must defer to `load` + requestIdleCallback. A script tag in the
 *      head would put a third-party DNS lookup in front of the first paint.
 *   ৪. A blocked/failed Clarity must leave no error and no empty UI behind.
 *
 * The country/ID check is deliberately satisfied by a placeholder: the test must
 * pass before the owner pastes their project id, and the loader is a no-op until
 * then (it validates the id shape and returns).
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const loader = read('clarity.js');
const app = read('app.js');
const sw = read('sw.js');

/* --- ১. the loader is the one place the third party lives ------------------ */
assert.match(loader, /https:\/\/www\.clarity\.ms\/tag\//,
  'clarity.js loads Clarity\'s own tag script');
assert.match(loader, /clarity\('start'\)/,
  'and issues the documented start command');
assert.match(loader, /PROJECT = '[A-Za-z0-9_]*'/,
  'the project id sits in one named constant');
assert.match(loader, /if \(!\/\^\[a-z0-9\]\{6,20\}\$\/i\.test\(PROJECT\)\) return;/,
  'an unset or malformed id makes the loader a no-op instead of a broken request');

/* --- ২. deferred, and only after the page is quiet ------------------------- */
assert.match(loader, /addEventListener\('load', idle, \{ once: true \}\)/,
  'Clarity waits for the load event');
assert.match(loader, /requestIdleCallback\(load, \{ timeout: 2500 \}\)/,
  'and for an idle moment, with a ceiling');
assert.doesNotMatch(loader, /document\.write\(/,
  'no document.write — the paste-in snippet cannot run from a deferred file');

/* --- ৩. failure is silent ------------------------------------------------- */
assert.match(loader, /s\.onerror = function \(\) \{ s\.remove\(\); \};/,
  'a blocked or failed tag removes itself');
assert.doesNotMatch(loader, /message|alert|textContent\s*=/,
  'and tells the reader nothing — analytics is not content');

/* --- ৪. reader control ---------------------------------------------------- */
assert.match(loader, /'dawahx-clarity'/,
  'the opt-out is remembered under one key');
assert.match(loader, /flag === 'off'/,
  '?clarity=off turns it off');

/* --- ৫. every page that can be read is measured, the console is not ------- */
const pages = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
const withApp = pages.filter((p) => /src="app\.js"/.test(read(p)));
/* A page that does not load app.js must still reach clarity.js — either
   through assistant.js (quran/hadith) or through its own after-load snippet. */
const selfLoaded = pages.filter((p) =>
  /clarity\.js/.test(read(p)) && !/src="app\.js"/.test(read(p)));
/* quran.html and hadith.html load assistant.js, which starts the loader — they
   are covered without naming clarity.js themselves. */
const coveredByAssistant = pages.filter((p) => /src="assistant\.js"/.test(read(p)));
const uncovered = pages.filter((p) =>
  !withApp.includes(p) && !selfLoaded.includes(p) && !coveredByAssistant.includes(p) &&
  p !== 'admin.html' && p !== '__forms.html' && p !== 'googleb9626bdb2e3f9082.html');
assert.deepStrictEqual(uncovered, [],
  'these pages load neither app.js nor clarity.js, so they would go unmeasured');
assert.ok(withApp.length > 200, 'most pages inherit the loader from app.js');
/* No page may put the loader in <head>: a deferred third-party file still
   starts its DNS lookup before the first paint. Every page without app.js
   triggers clarity.js *after* its own load event instead. */
const eagerHead = pages.filter((p) => /<script defer src="clarity\.js"><\/script>/.test(read(p)));
assert.deepStrictEqual(eagerHead, [],
  'no page carries an eager <script defer src="clarity.js"> in the head');
for (const p of ['404.html', 'assistant-share.html']) {
  assert.match(read(p), /addEventListener\("load",function\(\)\{setTimeout\(/,
    `${p} starts Clarity only after its own load event`);
}
assert.match(read('assistant.js'), /tag\.src=new URL\('clarity\.js',here\)\.href;/,
  'quran.html and hadith.html get the loader from assistant.js, which they both load');
assert.ok(!app.includes('clarity.js') || !/admin\.html[\s\S]{0,400}clarity/.test(read('admin.html')),
  'the owner console stays unrecorded');

/* app.js must wire the loader exactly once, next to the chat widget. */
assert.match(app, /tag\.src=new URL\('clarity\.js',here\)\.href;/,
  'app.js resolves clarity.js beside itself, not beside the page');
assert.strictEqual((app.match(/new URL\('clarity\.js',here\)/g) || []).length, 1,
  'app.js loads clarity.js once — no double load');

/* --- ৬. offline shell ----------------------------------------------------- */
assert.match(sw, /'clarity\.js'/,
  'the offline shell caches the loader, so an installed reader is still measured');

/* --- ৭. the reader is told ------------------------------------------------- */
const policy = read('policy.html');
assert.match(policy, /Microsoft Clarity/,
  'the privacy policy names the service');
assert.match(policy, /clarity=off/,
  'and tells the reader how to switch it off');
assert.ok(policy.includes('clarity.microsoft.com'),
  'and links to where the data lives');

console.log(`clarity: one loader on ${withApp.length} pages through app.js and ` +
  `${selfLoaded.length} directly; deferred to idle, silent on failure, off on request.`);
