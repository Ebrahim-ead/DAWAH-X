'use strict';
// «সাইট সাময়িক বন্ধ» — the owner's one button, and what every reader gets.
//
// What this proves, in the order a reader would meet it:
//   1. The public read answers "open" on a database that has never been touched,
//      so a deploy alone never closes the site.
//   2. Only the owner's password can close it, and a wrong one does no schema
//      work and writes nothing.
//   3. Closing stores one row, the public read repeats it, and `until` is what
//      the page trusts — a row that says closed but whose time has passed must
//      read back as open (forgetting «চালু করুন» cannot shut the site for good).
//   4. «চালু করুন» opens at once and clears the reason.
//   5. The lengths are bounded: under five minutes and over seven days are both
//      refused with a code the console turns into Bengali.
//   6. The reader's overlay lives in app.js, the console's page does not load
//      app.js (so the owner can never lock themselves out), and the notice text
//      is the one the owner asked for.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const workerDir = path.join(root, 'ai-worker');

// A D1 stand-in that can hold rows: enough for one row of `site_status`, and it
// refuses a query on a table it does not have (as the real database does).
function makeDb() {
  const tables = new Set();
  const rows = [];
  const sqlSeen = [];
  const statement = (sql) => {
    let args = [];
    const api = {
      bind: (...next) => { args = next; return api; },
      all: async () => run(sql, args),
      run: async () => run(sql, args),
      first: async () => (await run(sql, args)).results[0] || null,
    };
    return api;
  };
  async function run(sql, args) {
    sqlSeen.push(sql.replace(/\s+/g, ' ').trim());
    const created = /CREATE\s+(?:TABLE|INDEX)\s+IF\s+NOT\s+EXISTS\s+([a-z_]+)/i.exec(sql);
    if (created) { tables.add(created[1]); return { results: [] }; }
    const used = /(?:FROM|INTO|UPDATE)\s+([a-z_]+)/i.exec(sql);
    if (used && !tables.has(used[1])) throw new Error('D1_ERROR: no such table: ' + used[1]);
    if (/^SELECT/i.test(sql.trim())) return { results: rows.slice() };
    if (/^INSERT/i.test(sql) || /^UPDATE/i.test(sql)) {
      // Columns from either statement; `?1` means the first bound value, exactly
      // as D1 reads it, so the route may bind three values and set six columns.
      const row = { id: 1, closed: 0, until: 0, reason: '', since: 0, opened_at: 0, ...(rows[0] || {}) };
      const pairs = [];
      const insert = /INSERT\s+INTO\s+site_status\s*\(([^)]+)\)\s*VALUES\s*\(([^)]+)\)/i.exec(sql);
      if (insert) {
        const cols = insert[1].split(',').map((c) => c.trim());
        const vals = insert[2].split(',').map((v) => v.trim());
        cols.forEach((col, i) => pairs.push([col, vals[i]]));
      }
      const update = /SET\s+([\s\S]+?)(?:\s+ON\s+CONFLICT|$)/i.exec(sql);
      if (update) {
        update[1].split(',').forEach((part) => {
          const [col, val] = part.split('=').map((x) => x.trim());
          if (col && val) pairs.push([col, val]);
        });
      }
      const value = (token) => {
        const slot = /^\?(\d*)$/.exec(token);
        if (slot) return args[(slot[1] ? Number(slot[1]) - 1 : 0)];
        if (/^'.*'$/.test(token)) return token.slice(1, -1);
        return Number(token);
      };
      for (const [col, token] of pairs) {
        if (!(col in row)) continue;
        const raw = value(token);
        row[col] = col === 'reason' ? String(raw == null ? '' : raw) : Number(raw || 0);
      }
      rows[0] = row;
    }
    return { results: rows.slice() };
  }
  return { tables, rows, sqlSeen, prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

function request(method, body, headers) {
  const merged = { 'content-type': 'application/json', ...(headers || {}) };
  const bytes = new TextEncoder().encode(JSON.stringify(body || {}));
  return {
    method,
    headers: { get: (name) => merged[String(name).toLowerCase()] || null },
    body: {
      getReader() {
        let sent = false;
        return {
          read: async () => {
            if (sent) return { done: true, value: undefined };
            sent = true;
            return { done: false, value: bytes };
          },
          cancel: async () => {},
        };
      },
    },
  };
}

const ORIGIN = 'https://dawahx.example';
const env = (db) => ({
  ADMIN_PASSWORD: 'right',
  ADMIN_LIMITER: { limit: async () => ({ success: true }) },
  OWN_WRITING: db,
});
const owner = (body, db) => ownerSiteStatus(
  request('POST', { ...body, password: body.password || 'right' }, { 'cf-connecting-ip': '203.0.113.9' }),
  env(db),
  ORIGIN,
);

let ownerSiteStatus;
const ownerRoute = (body, db) => ownerSiteStatus(
  request('POST', { password: 'right', ...body }, { 'cf-connecting-ip': '203.0.113.9' }),
  env(db),
  ORIGIN,
);

(async () => {
  const mod = await import(pathToFileURL(path.join(workerDir, 'site-status.mjs')).href);
  ownerSiteStatus = mod.ownerSiteStatus;
  const siteStatus = mod.siteStatus;

  // 1. Nothing set up yet: the site answers open, and the read costs one query.
  const fresh = makeDb();
  const cold = await siteStatus(request('GET'), env(fresh), ORIGIN);
  assert.equal(cold.status, 200, 'a public read must never fail');
  const coldBody = await cold.json();
  assert.equal(coldBody.closed, false, 'an empty database means the site is open');
  assert.equal(coldBody.until, 0);
  assert.equal(cold.headers.get('Cache-Control'), 'public, max-age=30', 'the answer is cached briefly, then re-read');

  // 2. A wrong password changes nothing — and does no schema work.
  const guarded = makeDb();
  const denied = await ownerRoute({ action: 'close', minutes: 60, password: 'wrong' }, guarded);
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).error, 'incorrect');
  assert.equal(guarded.sqlSeen.length, 0, 'no schema or row work before the password is checked');

  // 3. Close for two hours: one row, the reason kept, the public read repeats it.
  const db = makeDb();
  const closed = await ownerRoute({ action: 'close', minutes: 120, reason: 'রক্ষণাবেক্ষণ' }, db);
  assert.equal(closed.status, 200, 'the owner must be able to close the site');
  const closedBody = await closed.json();
  assert.equal(closedBody.closed, true);
  assert.equal(closedBody.reason, 'রক্ষণাবেক্ষণ');
  const twoHours = 120 * 60 * 1000;
  assert.ok(Math.abs(closedBody.until - Date.now() - twoHours) < 5000, 'until is two hours from now');
  assert.equal(db.rows.length, 1, 'the site has one state, so there is one row');

  const publicClosed = await (await siteStatus(request('GET'), env(db), ORIGIN)).json();
  assert.equal(publicClosed.closed, true, 'every reader must see the same answer');
  assert.equal(publicClosed.reason, 'রক্ষণাবেক্ষণ');

  // 4. A time that has passed opens the site even though the row still says closed.
  db.rows[0].until = Date.now() - 1000;
  const expired = await (await siteStatus(request('GET'), env(db), ORIGIN)).json();
  assert.equal(expired.closed, false, 'the set time decides, not the flag alone');
  assert.equal(expired.reason, '', 'an expired pause must not keep showing its reason');

  // 5. «চালু করুন» opens at once, and the reason goes with it.
  db.rows[0].closed = 1;
  db.rows[0].until = Date.now() + twoHours;
  db.rows[0].reason = 'রক্ষণাবেক্ষণ';
  const opened = await ownerRoute({ action: 'open' }, db);
  assert.equal(opened.status, 200);
  const openedBody = await opened.json();
  assert.equal(openedBody.closed, false, 'the second button must open the site at once');
  assert.equal(openedBody.reason, '');
  assert.ok(openedBody.opened_at > 0, 'an early release is remembered for the console');
  assert.equal(db.rows[0].until, 0, 'the old end time must be cleared, not left to fire later');

  // 6. Bounds: below five minutes and beyond seven days are refused by code.
  const tooShort = await ownerRoute({ action: 'close', minutes: 2 }, db);
  assert.equal(tooShort.status, 400);
  assert.equal((await tooShort.json()).error, 'too_short');
  const tooLong = await ownerRoute({ action: 'close', minutes: 60 * 24 * 30 }, db);
  assert.equal(tooLong.status, 400);
  assert.equal((await tooLong.json()).error, 'too_long');
  assert.equal(db.rows[0].closed, 0, 'a refused press must not change the state');

  // 6b. An exact moment is accepted in place of a length.
  const until = Date.now() + 90 * 60 * 1000;
  const byMoment = await (await ownerRoute({ action: 'close', until }, db)).json();
  assert.equal(byMoment.closed, true);
  assert.equal(byMoment.until, until, 'the exact moment the owner typed is kept');
  await ownerRoute({ action: 'open' }, db);

  // 7. The console's read: the same row, with the password, plus `now`.
  db.rows[0].closed = 1;
  db.rows[0].until = Date.now() + 60000;
  const readBody = await (await ownerRoute({ action: 'read' }, db)).json();
  assert.equal(readBody.closed, true);
  assert.ok(Math.abs(readBody.now - Date.now()) < 5000, 'the console is told the Worker clock');

  // 8. The reader side: app.js draws the notice, admin.html does not load it.
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.ok(app.includes("'/site-status'"), 'app.js must read the status route');
  assert.ok(app.includes('ওয়েবসাইটটি সাময়িকভাবে বন্ধ'), "the notice must be the owner's wording");
  assert.ok(app.includes('!data.closed'), 'app.js must act on the closed flag');
  assert.ok(app.includes('.catch(function () { open(); })'), 'a failed request must leave the site open');
  const adminHtml = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  assert.ok(!/<script[^>]+src="app\.js"/.test(adminHtml), 'the console must never load the overlay');
  const adminJs = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
  assert.ok(adminJs.includes("'/owner/site-status'"), 'the console must talk to the owner route');
  assert.ok(adminHtml.includes('data-admin-closed-close') && adminHtml.includes('data-admin-closed-open'),
    'both presses must exist in the console markup');
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.ok(css.includes('#site-closed'), 'the notice needs its styles');
  const ensure = await import(pathToFileURL(path.join(workerDir, 'ensure-tables.mjs')).href);
  assert.ok(ensure.TABLE_NAMES.includes('site_status'), 'the table must be created on deploy, with no terminal');

  // 9. The notice itself, in a DOM. jsdom is not installed by tools/run-tests.cjs;
  //    the console-page CI job installs it and runs this file with NODE_PATH, so
  //    here it prints an honest skip instead of failing.
  let JSDOM = null;
  try { ({ JSDOM } = require('jsdom')); } catch (_) { /* skipped below */ }
  if (!JSDOM) {
    console.log('site status: the DOM half is skipped (jsdom is not installed here; CI runs it)');
  } else {
    const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
    const page = async (status, body) => {
      const dom = new JSDOM(
        '<!doctype html><html><body><header id="head">site</header><main id="main">content</main></body></html>',
        { url: 'https://dawahx.example/', runScripts: 'outside-only' },
      );
      const win = dom.window;
      win.fetch = () => (status ? Promise.resolve({ ok: true, json: async () => body }) : Promise.reject(new Error('offline')));
      win.eval(app);
      await new Promise((r) => setTimeout(r, 50));
      return win;
    };

    // a. Closed: the notice is up, the page behind it is inert, the countdown is Bengali.
    const closedWin = await page(200, { ok: true, closed: true, until: Date.now() + 90 * 60 * 1000, reason: 'রক্ষণাবেক্ষণ' });
    const doc = closedWin.document;
    const notice = doc.getElementById('site-closed');
    assert.ok(notice, 'a closed site must show the notice');
    assert.ok(notice.textContent.includes('ওয়েবসাইটটি সাময়িকভাবে বন্ধ'), 'the notice says it in Bengali');
    assert.ok(/খুলবে:/.test(notice.textContent) && /বাকি/.test(notice.textContent), 'and says when it opens again');
    assert.ok(notice.textContent.includes('রক্ষণাবেক্ষণ'), 'the owner\'s reason is shown');
    assert.ok(doc.getElementById('main').hasAttribute('inert'), 'the page behind the notice must not take clicks');
    assert.ok(/সাময়িক বন্ধ/.test(doc.title), 'the tab says the site is closed');
    const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
    assert.ok(/#site-closed\{[^}]*position:fixed/.test(css), 'the notice covers the page');

    // b. Open: no notice, nothing inert, the title untouched.
    const openWin = await page(200, { ok: true, closed: false, until: 0, reason: '' });
    assert.equal(openWin.document.getElementById('site-closed'), null, 'an open site shows nothing');
    assert.ok(!openWin.document.getElementById('main').hasAttribute('inert'));

    // c. A time that has already passed: still open, even if the row says closed.
    const staleWin = await page(200, { ok: true, closed: true, until: Date.now() - 60000, reason: 'পুরোনো' });
    assert.equal(staleWin.document.getElementById('site-closed'), null, 'an expired pause must not hide the site');

    // d. Fail open: no answer from the Worker keeps the site up, and trying again
    //    after an answer that is gone takes the notice away.
    const offlineWin = await page(0, null);
    assert.equal(offlineWin.document.getElementById('site-closed'), null, 'an unreachable Worker means open');
    const flipWin = await page(200, { ok: true, closed: true, until: Date.now() + 60000, reason: '' });
    assert.ok(flipWin.document.getElementById('site-closed'), 'the notice is up while closed');
    flipWin.fetch = () => Promise.reject(new Error('offline'));
    await flipWin.DawahxSiteStatus.check();
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(flipWin.document.getElementById('site-closed'), null, 'losing the Worker opens the site, never locks it');
    assert.ok(!flipWin.document.getElementById('main').hasAttribute('inert'), 'and the page becomes usable again');

    // e. A page that must never be covered — the console, if it ever loads this
    //    file — opts out with one attribute, so the owner cannot be locked out.
    const exemptDom = new JSDOM(
      '<!doctype html><html data-no-site-closed><body><main id="main">console</main></body></html>',
      { url: 'https://dawahx.example/', runScripts: 'outside-only' },
    );
    exemptDom.window.fetch = () => Promise.resolve({ ok: true, json: async () => ({ ok: true, closed: true, until: Date.now() + 60000, reason: '' }) });
    exemptDom.window.eval(app);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(exemptDom.window.document.getElementById('site-closed'), null, 'an exempt page must never be covered');
    exemptDom.window.close();

    // Every window opened above must be closed, or the countdown keeps the
    // process alive and the suite sits there after printing "passed".
    [closedWin, openWin, staleWin, offlineWin, flipWin].forEach((win) => win.close());
  }

  console.log('✓ site status: one switch, one notice, and time alone reopens the site');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
