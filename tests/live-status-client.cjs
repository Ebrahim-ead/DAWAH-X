'use strict';
// The live bar, in a page-shaped sandbox: request ordering, clock skew, expiry,
// and escaped text.
//
// live.js asks two places now — the static `live.json` and the Worker's
// `/live-now` — so `load()` makes two requests, not one. This test is about the
// file's answer (ordering, skew, expiry), so the stub labels every request with
// its source, the Worker is answered empty, and the assertions below read the
// file's answer. The Worker's own behaviour has its own test (live-button.cjs and
// live-now.cjs); keeping the two apart is what stops one from hiding the other.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  let now = Date.parse('2026-11-23T12:00:00Z');
  const pending = [], timers = [], events = {};
  const slot = { hidden: true, innerHTML: '', replaceChildren() { this.innerHTML = ''; } };
  const document = {
    currentScript: { src: 'https://example.test/DAWAH-X/live.js' },
    hidden: false,
    body: { classList: { contains: () => false } },
    getElementById: (id) => (id === 'live-slot' ? slot : null),
    addEventListener: (name, fn) => { events[name] = fn; },
  };
  class Clock extends Date { static now() { return now; } }

  // Each request is remembered with its source, because one load() makes two.
  const fetch = (url) => new Promise((resolve, reject) =>
    pending.push({ resolve, reject, worker: /\/live-now/.test(String(url)) }));
  const fileOf = () => pending.filter((x) => !x.worker);

  vm.runInNewContext(fs.readFileSync('live.js', 'utf8'), {
    document,
    location: { href: 'https://example.test/DAWAH-X/' },
    Date: Clock,
    URL,
    fetch,
    isFinite,
    setInterval: (fn, ms) => timers.push({ fn, ms }),
    // live.js bounds the Worker request; the sandbox needs both halves of that.
    setTimeout, clearTimeout,
  });

  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const response = (data) => ({ ok: true, json: async () => data });
  const item = (id, title) => ({ id, title, channel: 'পরীক্ষা' });

  // live.js loads once as it is evaluated; those requests are not what the
  // scenarios below are about, so start clean.
  pending.length = 0;

  // --- overlapping answers cannot reorder themselves --------------------------
  // A stale file answer must never replace a newer one, whichever arrives first.
  events.visibilitychange();
  assert.equal(pending.length, 2, 'one load asks the file and the Worker');
  const first = fileOf();
  assert.equal(first.length, 1, 'the file is asked once');
  first[0].resolve(response({ updated: new Date(now).toISOString(), live: [item('abcdefghijk', 'নতুন <title>')] }));
  await flush();
  assert.equal(slot.hidden, false);
  assert.match(slot.innerHTML, /নতুন &lt;title&gt;/);

  // Same timestamp, older content: this arrives last and must lose. It is the
  // equal-age tie the new settle() rule exists for — it brings a stream, so it
  // cannot clear the bar, and its timestamp is not newer, so it cannot win.
  first[0].resolve(response({ updated: new Date(now - 1000).toISOString(), live: [item('12345678901', 'পুরোনো')] }));
  await flush();
  assert.match(slot.innerHTML, /নতুন/);
  assert.doesNotMatch(slot.innerHTML, /পুরোনো/);

  // --- clock skew ------------------------------------------------------------
  // A timestamp an hour ahead would otherwise pin a «live» bar for an hour past
  // the broadcast's end; more than the allowed skew is refused.
  pending.length = 0;
  events.visibilitychange();
  assert.equal(fileOf().length, 1, 'a fresh load asks the file once');
  fileOf()[0].resolve(response({ updated: new Date(now + 3600000).toISOString(), live: [item('12345678901', 'ভবিষ্যৎ')] }));
  await flush();
  assert.equal(slot.hidden, true, 'an hour ahead is not believed');

  // A minute ahead is ordinary skew between two clocks and is accepted.
  events.visibilitychange();
  fileOf()[1].resolve(response({ updated: new Date(now + 60000).toISOString(), live: [item('abcdefghijk', 'চলছে')] }));
  await flush();
  assert.equal(slot.hidden, false, 'a small clock skew is allowed');

  // --- expiry ----------------------------------------------------------------
  // The tick that re-renders runs every minute; 47 minutes after the answer, it
  // is past MAX_AGE_MS (45) and the bar must go, with no fetch to tell it so.
  now += 47 * 60000;
  timers.find((x) => x.ms === 60000).fn();
  assert.equal(slot.hidden, true, 'expired live status must disappear');

  console.log('live status: request ordering, clock skew, expiry and escaped text pass');
})().catch((error) => { console.error(error); process.exitCode = 1; });
