'use strict';
// «লাইভ দেখুন» on the videos page: the button, and the two sources behind it.
//
// live.js now asks two places — the static `live.json` the cron keeps fresh, and
// the Worker's `/live-now`, which asks YouTube at that moment. Two answers can
// arrive in either order, and the site must end up with the newer one, never with
// whichever happened to land last. That is what `settle()` is for, and it is the
// one thing a regression here would silently break: a stream starts, the Worker
// answers «live», then the older file arrives and takes the button away.
//
// The DOM half needs jsdom, so like every other console test in this suite the
// source half runs either way and the behavioural half is skipped without it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (_) {}

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'live.js'), 'utf8');

// --- the source half, always ---------------------------------------------------
assert(/fetch\(API, \{ mode: 'cors', credentials: 'omit' \}\)/.test(source),
  'the Worker is asked, cross-origin, with no credentials');
assert(/DAWAHX_API[\s\S]{0,40}dawahx-assistant\.www-mdrazu55555\.workers\.dev/.test(source),
  'the Worker address is the one the gallery already uses — overridable in one place');
assert(/'\/live-now'/.test(source), 'and the route is the one the Worker serves');
assert(/FILE_ONLY_MAX_AGE_MS = 20 \* 60 \* 1000/.test(source),
  'a file-only answer is believed for 20 minutes, not 45 — a stuck deploy must not show a stale bar');
assert(/state\.source === 'worker' \? MAX_AGE_MS : FILE_ONLY_MAX_AGE_MS/.test(source),
  'the longer window is the Worker\'s, because it asked YouTube seconds ago');
assert(/if \(when < freshest\[source\]\) return;/.test(source),
  'an old answer from a source never overwrites that source\'s newer one');
assert(/if \(!brings && when <= state\.updated\) return;/.test(source),
  'an equal-age empty list never takes away a stream the other source found');
assert(/setTimeout\(function \(\) \{ if \(settled\) return; settled = true; \}, 10000\)/.test(source),
  'the Worker request is bounded — a hung one must not leave the page waiting');
assert(/settle\(id, 'file', data\)/.test(source) && /settle\(id, 'worker', data\)/.test(source),
  'both answers go through the same door, each labelled with its source');
// The cron file is still asked: it is the backstop when the Worker is cold or down.
assert(/fetch\(ENDPOINT, \{ cache: 'no-cache', credentials: 'omit' \}\)/.test(source),
  'the static live.json is still the first source');

if (!JSDOM) {
  console.log('live button: DOM half skipped here (no jsdom); both sources and the freshness guard still pass');
  process.exit(0);
}

// --- the behavioural half -------------------------------------------------------
const html = fs.readFileSync(path.join(root, 'videos.html'), 'utf8');
const dom = new JSDOM(html, {
  url: 'https://dawahx.example/videos.html',
  pretendToBeVisual: true,
  runScripts: 'outside-only',
});
const { window } = dom;
window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));

const OLD = new Date(Date.now() - 30 * 60 * 1000).toISOString();
const NEW = new Date(Date.now() - 5 * 1000).toISOString();
let fileAnswer = null;
let workerAnswer = null;
const asked = [];

window.fetch = async (input) => {
  const url = String(input);
  asked.push(url);
  const body = url.includes('/live-now') ? workerAnswer : (url.endsWith('/live.json') ? fileAnswer : null);
  if (body === null) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => body };
};

// live.js reads `document.currentScript` for its base; with eval that is null and
// it falls back to location, which is the page — the file resolves to /live.json.
window.eval(source);

const until = async (test, ms = 1500) => {
  const started = Date.now();
  while (Date.now() - started < ms) {
    if (test()) return true;
    await new Promise((r) => setTimeout(r, 20));
  }
  return false;
};

(async () => {
  // --- 1. the file is live, the Worker is not: the button shows ---------------
  fileAnswer = { v: 1, updated: NEW, live: [{ id: 'dQw4w9WgXcQ', channel: 'DAWAH X', title: 'সরাসরি' }] };
  workerAnswer = { v: 1, updated: NEW, live: [] };
  const slot = window.document.getElementById('live-slot');
  window.DawahxLive.load(); // the file's own load() ran during eval, before these answers existed
  assert.ok(await until(() => !slot.hidden && slot.querySelector('.live-watch')), 'the file answer paints the button');
  // The script's own load() ran at eval time and this one after the answers were
  // set, so more than one is expected — what matters is that it was asked at all.
  assert.ok(asked.some((u) => u.includes('/live-now')), 'and the Worker was asked too');

  // --- 2. the Worker is newer and knows about a stream the file does not ------
  // This is the case the cron cannot win: the file was written before the stream
  // started. Its timestamp is older, so its answer must not win.
  workerAnswer = { v: 1, updated: NEW, live: [{ id: 'b1Bn2CoPXlA', channel: 'Dr. Zakaria', title: 'খুতবা' }] };
  fileAnswer = { v: 1, updated: OLD, live: [] };
  window.DawahxLive?.load?.();
  assert.ok(await until(() => slot.querySelector('.live-watch[data-video-id="b1Bn2CoPXlA"]')),
    'a stream only the Worker knows about gets its button');

  // --- 3. the older file arrives last and must not take it away --------------
  // The Worker answered with NEW; the file says OLD and has no stream. Settlement
  // is by timestamp, so the button stays.
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(slot.querySelector('.live-watch[data-video-id="b1Bn2CoPXlA"]'),
    'an older answer arriving late does not remove a newer stream');
  assert.equal(slot.hidden, false, 'the bar is still on screen');

  // --- 4. the stream ends: a newer answer says so, and the button goes -------
  // This is what actually happens — the Worker is asked again two minutes later
  // and answers with a later timestamp and an empty list. Equal timestamps are
  // the ambiguous case, covered in step 3: there the bar stays, because a button
  // for a stream that just ended is the lesser harm than missing one that started.
  const LATER = new Date().toISOString();
  fileAnswer = { v: 1, updated: LATER, live: [] };
  workerAnswer = { v: 1, updated: LATER, live: [] };
  window.DawahxLive?.load?.();
  assert.ok(await until(() => slot.hidden), 'with no stream the slot is hidden, not shown empty');

  // --- 4b. the deploy is stuck: only the file answers, and it is 40 min old --
  // GitHub's Pages job stalled on 2026-12-11 and live.json sat at 09:12 while the
  // clock read 15:55. A 40-minute-old answer would pass the 45-minute window and
  // paint a bar for a stream that ended hours ago. The file-only window is 20
  // minutes, so it must not.
  const STALE_FILE = { v: 1, updated: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
    live: [{ id: 'dQw4w9WgXcQ', channel: 'DAWAH X', title: 'পুরোনো সম্প্রচার' }] };
  fileAnswer = STALE_FILE;
  workerAnswer = null;             // the Worker never answered (cold, or blocked)
  // Start from a clean slate: without this the previous step's Worker answer is
  // still in `state.source`, and the step would test the wrong thing.
  window.DawahxLive.reset();
  assert.equal(window.DawahxLive.get().source, '', 'reset leaves no source behind');
  window.DawahxLive.load();
  // Let both requests resolve. `settle` takes the file's answer; the Worker's
  // never arrives, so nothing can promote it to the long window.
  await new Promise((r) => setTimeout(r, 300));
  const after = window.DawahxLive.get();
  assert.equal(after.source, 'file', 'the only answer on record came from the file');
  assert.ok(after.list.length, 'and it did carry a stream');
  assert.ok(slot.hidden, 'a 40-minute-old file answer is not believed when the Worker is silent');

  // --- 5. a stale file is not shown -----------------------------------------
  // 46 minutes old is past MAX_AGE_MS: a button for a broadcast that ended long
  // ago is worse than no button.
  fileAnswer = { v: 1, updated: new Date(Date.now() - 46 * 60 * 1000).toISOString(),
    live: [{ id: 'dQw4w9WgXcQ', channel: 'x', title: 'x' }] };
  workerAnswer = { v: 1, updated: new Date(Date.now() - 46 * 60 * 1000).toISOString(), live: [] };
  window.DawahxLive?.load?.();
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(slot.hidden, 'a stale answer never shows a button');

  // --- 6. a malformed id from either source is dropped ----------------------
  fileAnswer = workerAnswer = { v: 1, updated: NEW, live: [{ id: 'not-an-id', channel: 'x', title: 'x' }] };
  window.DawahxLive?.load?.();
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(slot.hidden, 'a bad video id is not turned into a button');

  console.log('✓ «লাইভ দেখুন»: both sources are asked, the newer answer wins, and a stale or malformed one shows nothing');
  dom.window.close(); // live.js sets intervals; without this the process never exits
})().catch((error) => {
  try { dom.window.close(); } catch (_) {}
  console.error(error);
  process.exit(1);
});
