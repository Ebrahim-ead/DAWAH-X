#!/usr/bin/env node
'use strict';
// «সাইট সাময়িক বন্ধ» in the real Worker runtime: the actual `worker.mjs` is
// mounted in workerd, with an in-memory D1, and the two buttons are pressed the
// way the console presses them. Nothing leaves this process.
//
// Why this exists beside tests/site-status.cjs: that test drives the route code
// with a hand-made database and a hand-made Request. This one proves the wiring
// the route code cannot see — that `/site-status` is reachable **without an
// Origin header** (a preview host, a copied domain, an offline reader's page),
// that `/owner/site-status` still needs the password, and that the row the owner
// writes is the row every reader reads.
//
// Skipped with one honest line when miniflare is not installed; the
// `worker-runtime` CI job installs it and runs this file.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let Miniflare;
try {
  ({ Miniflare } = require('miniflare'));
} catch (_) {
  console.log('site status in workerd: skipped (miniflare is not installed here; the worker-runtime CI job runs it)');
  process.exit(0);
}

const ORIGIN = 'https://dawahx.example';
const JSON_HEADERS = { Origin: ORIGIN, 'Content-Type': 'application/json' };
const post = (body) => ({ method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) });

(async () => {
  const dir = path.join(__dirname, '..', 'ai-worker');
  const mf = new Miniflare({
    modules: true,
    modulesRoot: dir,
    scriptPath: path.join(dir, 'worker.mjs'),
    compatibilityDate: '2025-04-01',
    bindings: { ADMIN_PASSWORD: 'right', ALLOWED_ORIGINS: ORIGIN },
    ratelimits: { ADMIN_LIMITER: { simple: { limit: 100, period: 60 } } },
    d1Databases: { OWN_WRITING: 'status-db', COMMENTS: 'status-db' },
  });
  try {
    // 1. The reader's read works with no Origin at all, and says "open" first.
    const plain = await mf.dispatchFetch('http://test/site-status');
    assert.equal(plain.status, 200, 'a reader with no Origin header must still get the answer');
    const first = await plain.json();
    assert.equal(first.closed, false, 'a fresh deployment is open');

    // 2. The console closes the site; the reader sees the same row, with the reason.
    const closed = await mf.dispatchFetch('http://test/owner/site-status', post({ password: 'right', action: 'close', minutes: 60, reason: 'রক্ষণাবেক্ষণ' }));
    assert.equal(closed.status, 200, 'the owner must be able to close the site');
    const closedBody = await closed.json();
    assert.equal(closedBody.closed, true);
    assert.ok(closedBody.until > Date.now() + 55 * 60 * 1000, 'an hour from now, give or take a minute');
    const reader = await (await mf.dispatchFetch('http://test/site-status')).json();
    assert.equal(reader.closed, true, 'every reader sees the closure the owner set');
    assert.equal(reader.reason, 'রক্ষণাবেক্ষণ', 'and the reason the owner typed');

    // 3. A wrong password is refused and changes nothing.
    const denied = await mf.dispatchFetch('http://test/owner/site-status', post({ password: 'no', action: 'open' }));
    assert.equal(denied.status, 401);
    assert.equal((await denied.json()).error, 'incorrect');
    assert.equal((await (await mf.dispatchFetch('http://test/site-status')).json()).closed, true,
      'a refused press must not open the site');

    // 4. «চালু করুন» opens at once.
    const opened = await mf.dispatchFetch('http://test/owner/site-status', post({ password: 'right', action: 'open' }));
    assert.equal(opened.status, 200);
    const openedBody = await opened.json();
    assert.equal(openedBody.closed, false);
    assert.equal((await (await mf.dispatchFetch('http://test/site-status')).json()).closed, false,
      'the site is open again for everyone, immediately');

    // 4b. A booked window: closed between two moments, open on both sides — and
    //     a second start that is after its own end is refused.
    const startAt = Date.now() + 2 * 60 * 60 * 1000;
    const endAt = startAt + 3 * 60 * 60 * 1000;
    const booked = await mf.dispatchFetch('http://test/owner/site-status', post({ password: 'right', action: 'close', from: startAt, until: endAt, reason: 'শিডিউল' }));
    assert.equal(booked.status, 200, 'the owner must be able to book a window');
    const bookedBody = await booked.json();
    assert.equal(bookedBody.closed, false, 'a booked window does not close the site yet');
    assert.equal(bookedBody.scheduled, true);
    assert.equal(bookedBody.starts_at, startAt);
    assert.equal((await (await mf.dispatchFetch('http://test/site-status')).json()).closed, false,
      'readers are not covered before the start');
    const badWindow = await mf.dispatchFetch('http://test/owner/site-status', post({ password: 'right', action: 'close', from: endAt, until: startAt }));
    assert.equal(badWindow.status, 400, 'a start after its own end is a typo');
    assert.equal((await badWindow.json()).error, 'invalid_window');
    await mf.dispatchFetch('http://test/owner/site-status', post({ password: 'right', action: 'open' }));

    // 4c. Every press is recorded — by the database, not by the code that pressed.
    //     The history route reads the timeline view, and the trigger has already
    //     written a row for the close and for the open above.
    const after = await mf.dispatchFetch('http://test/owner/site-status', post({ password: 'right', action: 'history', limit: 20 }));
    assert.equal(after.status, 200, 'the owner must be able to read the record');
    const history = await after.json();
    assert.ok(Array.isArray(history.events) && history.events.length >= 3,
      'closing, opening and the booked window must each leave a line');
    const kinds = history.events.map((event) => event.action);
    assert.ok(kinds.includes('closed'), 'the close is recorded: ' + kinds.join(','));
    assert.ok(kinds.includes('opened') || kinds.includes('opened_early'),
      'the open is recorded (early or on time): ' + kinds.join(','));
    assert.ok(kinds.includes('scheduled'), 'the booked window is recorded: ' + kinds.join(','));
    assert.ok(kinds.includes('cancelled'), 'and its cancellation: ' + kinds.join(','));
    assert.ok(!kinds.includes('rescheduled'),
      'cancelling must not also read as a rescheduling: ' + kinds.join(','));
    for (const event of history.events) {
      assert.ok(event.at_dhaka, 'every line carries a Dhaka timestamp');
      assert.ok(event.what_happened, 'and a Bengali sentence for what happened');
    }
    // Newest first, so the console can show it without sorting.
    const stamps = history.events.map((event) => Number(event.at) || 0);
    assert.deepEqual(stamps, stamps.slice().sort((a, b) => b - a), 'the record reads newest first');
    // Nothing about an address is stored: the column keeps a salted hash only.
    const raw = await mf.getD1Database('OWN_WRITING');
    const stored = await raw.prepare('SELECT by_ip_hash, version, created_at, updated_at FROM site_status WHERE id = 1').first();
    assert.ok(stored && stored.version >= 3, 'the row counts its writes');
    assert.ok(stored.created_at > 0 && stored.updated_at >= stored.created_at, 'and remembers when it first and last changed');
    assert.ok(!/\d+\.\d+\.\d+\.\d+/.test(String(stored.by_ip_hash || '')),
      'no IP address is ever stored — only a hash');

    // 5. The deployment advertises the routes the console checks for.
    const version = await (await mf.dispatchFetch('http://test/version')).json();
    assert.ok(version.routes.includes('site-status') && version.routes.includes('owner/site-status'),
      'a build without these routes is an old deploy, and the console says so');

    console.log('site status in workerd: public read, owner presses, expiry semantics pass');
  } finally {
    await mf.dispose();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
