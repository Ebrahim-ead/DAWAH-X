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
  // The newest columns `ALTER TABLE` adds; a stand-in row is built from them, so
  // the shape here follows the real schema without the test naming each column.
  const columns = ['id', 'closed', 'until', 'reason', 'since', 'opened_at'];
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
    // Triggers and views are accepted as-is: SQLite reads them as code and only
    // fails when they run, so the stand-in does not try to interpret their bodies.
    if (/^\s*CREATE\s+(?:TRIGGER|VIEW)\s+IF\s+NOT\s+EXISTS/i.test(sql)) return { results: [] };
    const created = /CREATE\s+(?:TABLE|INDEX)\s+IF\s+NOT\s+EXISTS\s+([a-z_]+)/i.exec(sql);
    if (created) { tables.add(created[1]); return { results: [] }; }
    // `ALTER TABLE site_status ADD COLUMN x …` — the migration that lets an old
    // row learn a new field. A second run must not fail (the real D1 says
    // "duplicate column" and the Worker ignores it).
    const altered = /ALTER\s+TABLE\s+([a-z_]+)\s+ADD\s+COLUMN\s+([a-z_]+)/i.exec(sql);
    if (altered) {
      if (!tables.has(altered[1])) throw new Error('D1_ERROR: no such table: ' + altered[1]);
      const name = altered[2];
      if (columns.includes(name)) {
        if (process.env.STRICT_D1) throw new Error('D1_ERROR: duplicate column name: ' + name);
        return { results: [] };
      }
      columns.push(name);
      for (const row of rows) row[name] = 0;
      return { results: [] };
    }
    const used = /(?:FROM|INTO|UPDATE)\s+([a-z_]+)/i.exec(sql);
    if (used && !tables.has(used[1])) throw new Error('D1_ERROR: no such table: ' + used[1]);
    if (/^SELECT/i.test(sql.trim())) return { results: rows.slice() };
    if (/^INSERT/i.test(sql) || /^UPDATE/i.test(sql)) {
      // Columns from either statement; `?1` means the first bound value, exactly
      // as D1 reads it, so the route may bind three values and set six columns.
      const row = { ...Object.fromEntries(columns.map((c) => [c, c === 'reason' ? '' : 0])), id: 1, ...(rows[0] || {}) };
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
  assert.equal(cold.headers.get('Cache-Control'), 'public, max-age=5', 'a press must reach the next page view, not a minute later');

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

  // 6. Bounds: five minutes is the floor. The ceiling is not a week — the owner
  //    asked for the pause to last as long as he decides — but one year, so a
  //    mistyped number cannot shut the site for good.
  const tooShort = await ownerRoute({ action: 'close', minutes: 2 }, db);
  assert.equal(tooShort.status, 400);
  assert.equal((await tooShort.json()).error, 'too_short');
  // A month, half a year: both are real pauses and both are accepted now.
  for (const minutes of [60 * 24 * 30, 60 * 24 * 180, 60 * 24 * 365]) {
    const longPause = await ownerRoute({ action: 'close', minutes }, db);
    assert.equal(longPause.status, 200, `${minutes / 1440} days must be allowed`);
    assert.equal((await longPause.json()).closed, true);
  }
  const tooLong = await ownerRoute({ action: 'close', minutes: 60 * 24 * 400 }, db);
  assert.equal(tooLong.status, 400);
  const tooLongBody = await tooLong.json();
  assert.equal(tooLongBody.error, 'too_long');
  assert.equal(tooLongBody.max_minutes, 60 * 24 * 365, 'and says the real ceiling');
  await ownerRoute({ action: 'open' }, db);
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

  // 7b. A booked window: «৫ তারিখ ২২:০০-এ বন্ধ, ৮ তারিখ ০৮:০০-এ খুলবে». Until the
  //     start moment the site stays open — a schedule is a promise, not a closure
  //     — and the console is told when it begins.
  const booked = makeDb();
  const startAt = Date.now() + 3 * 24 * 60 * 60 * 1000;
  const endAt = startAt + 2 * 24 * 60 * 60 * 1000;
  const bookedBody = await (await ownerRoute({ action: 'close', from: startAt, until: endAt, reason: 'ঈদের ছুটি' }, booked)).json();
  assert.equal(bookedBody.closed, false, 'a booked closure must not cover the site before its time');
  assert.equal(bookedBody.scheduled, true, 'the console must see that a window is booked');
  assert.equal(bookedBody.starts_at, startAt, 'and exactly when it begins');
  assert.equal(bookedBody.starts_in, startAt - bookedBody.now, 'with the wait in ms');
  const readerEarly = await (await siteStatus(request('GET'), env(booked), ORIGIN)).json();
  assert.equal(readerEarly.closed, false, 'a reader must not be covered early');

  // Inside the window it is closed; after it, open again — by the clock alone.
  booked.rows[0].starts_at = Date.now() - 1000;
  booked.rows[0].until = Date.now() + 60 * 60 * 1000;
  const readerInside = await (await siteStatus(request('GET'), env(booked), ORIGIN)).json();
  assert.equal(readerInside.closed, true, 'the window closes the site when it starts');
  assert.equal(readerInside.starts_at, 0, 'a started window is no longer "upcoming": no start time is sent');
  booked.rows[0].until = Date.now() - 1000;
  const readerAfter = await (await siteStatus(request('GET'), env(booked), ORIGIN)).json();
  assert.equal(readerAfter.closed, false, 'the window opens the site when it ends');
  // The public answer is what every page downloads, so it carries only what a
  // notice needs — no `opened_at`, no `since`, no `starts_in`.
  assert.deepEqual(Object.keys(readerAfter).sort(), ['closed', 'now', 'ok', 'reason', 'starts_at', 'until'],
    'the reader payload stays small');

  // Bounds for a booked window, and a start that is after its own end.
  const badOrder = await ownerRoute({ action: 'close', from: Date.now() + 2 * 60 * 60 * 1000, until: Date.now() + 60 * 60 * 1000 }, booked);
  assert.equal(badOrder.status, 400);
  assert.equal((await badOrder.json()).error, 'invalid_window');
  const badLong = await ownerRoute({ action: 'close', from: Date.now() + 60000, until: Date.now() + 60000 + 2 * 60 * 1000 }, booked);
  assert.equal((await badLong.json()).error, 'too_short', 'the window itself must be at least five minutes');
  const farAway = await ownerRoute({ action: 'close', from: Date.now() + 400 * 24 * 60 * 60 * 1000, until: Date.now() + 401 * 24 * 60 * 60 * 1000 }, booked);
  assert.equal((await farAway.json()).error, 'too_far', 'a start more than a year away is a typo');

  // «চালু করুন» cancels a booked window as well as a running one.
  booked.rows[0].closed = 1;
  booked.rows[0].starts_at = Date.now() + 60 * 60 * 1000;
  booked.rows[0].until = Date.now() + 2 * 60 * 60 * 1000;
  const cancelled = await (await ownerRoute({ action: 'open' }, booked)).json();
  assert.equal(cancelled.scheduled, false, 'opening cancels the booking');
  assert.equal(booked.rows[0].starts_at, 0, 'and clears the booked start');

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
  // The closure is a section of the console, not a card in a corner: one rail
  // entry opens it, and the router knows the view by name.
  assert.ok(/id="cms-view-closure"/.test(adminHtml), 'the closure must have its own console section');
  // It has to be a *sibling* of the other views: nested inside one, the router
  // would hide it with its parent and the section would never open. (That is a
  // real bug this test caught after the first attempt.)
  {
    let JSDOMx = null;
    try { ({ JSDOM: JSDOMx } = require('jsdom')); } catch (_) {}
    if (JSDOMx) {
      const doc = new JSDOMx(adminHtml).window.document;
      const overview = doc.getElementById('cms-view-overview');
      const closure = doc.getElementById('cms-view-closure');
      assert.ok(closure && overview, 'both views must exist');
      assert.equal(closure.parentElement, overview.parentElement,
        'the closure view must sit beside the other views, not inside one');
      assert.equal(doc.querySelectorAll('.cm-view').length, 6,
        'six views, one visible at a time — «নিরাপত্তা» joined overview, collection, youtube, closure and manage');
      assert.ok(doc.querySelector('.ad-link[data-cms-view="closure"]'), 'and the rail opens it');
    }
  }
  assert.ok(/data-cms-view="closure"/.test(adminHtml), 'the rail must open that section');
  assert.ok(/VIEWS = \[[^\]]*'closure'/.test(fs.readFileSync(path.join(root, 'admin-cms.js'), 'utf8')),
    'the console router must accept the closure view');
  assert.ok(adminHtml.includes('data-admin-closed-from') && adminHtml.includes('data-admin-closed-cancel'),
    'a booked window needs a start field and a cancel press');
  // The sign-in card has the day/night switch too, so a light console can be made
  // dark before the password is typed.
  assert.ok(/class="ad-theme ad-gate-theme" data-admin-theme/.test(adminHtml),
    'the sign-in card must carry the same theme switch');
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.ok(css.includes('#site-closed'), 'the notice needs its styles');
  const ensure = await import(pathToFileURL(path.join(workerDir, 'ensure-tables.mjs')).href);
  assert.ok(ensure.TABLE_NAMES.includes('site_status'), 'the table must be created on deploy, with no terminal');
  // The record is the database's job: the table, its triggers and its views are all
  // created by the same migration that a deploy runs.
  assert.ok(ensure.TABLE_NAMES.includes('site_status_events'), 'the history table is part of the migration');
  const statements = ensure.STATEMENTS.join('\n');
  assert.equal((statements.match(/CREATE TRIGGER/g) || []).length, 2, 'two triggers write the history');
  for (const view of ensure.VIEW_NAMES) {
    assert.ok(statements.includes('CREATE VIEW IF NOT EXISTS ' + view), `${view} is created by the migration`);
  }
  // Views read columns the ALTERs add, so they must come after every ALTER: SQLite
  // validates a view when it is created, and one out of order stops the migration.
  const lastAlter = statements.lastIndexOf('ALTER TABLE');
  const firstView = statements.indexOf('CREATE VIEW');
  assert.ok(lastAlter < firstView, 'every ALTER must run before the first CREATE VIEW');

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
    assert.ok(/আবার খুলবে:/.test(notice.textContent) && /বাকি/.test(notice.textContent), 'and says when it opens again');
    assert.ok(notice.querySelector('.site-closed-count'), 'the countdown is on the card');
    assert.ok(notice.querySelectorAll('.site-closed-cell').length === 3, 'days, hours and minutes');
    assert.ok(/পড়াশোনা বন্ধ হয়নি/.test(notice.textContent), 'and the reader is told what still works');
    // Bengali time, always: Intl data is incomplete in some browsers and prints
    // «5:13 PM»; the card formats the date itself.
    const when = notice.querySelector('[data-closed-when]').textContent;
    assert.ok(!/\d/.test(when), 'no Latin digit in the Bengali time: ' + when);
    assert.ok(!/(AM|PM|am|pm)/.test(when), 'and no Latin AM/PM: ' + when);
    assert.ok(/(সকাল|দুপুর|বিকাল|সন্ধ্যা|রাত|ভোর)/.test(when), 'the time of day is Bengali: ' + when);
    assert.ok(notice.textContent.includes('রক্ষণাবেক্ষণ'), 'the owner\'s reason is shown');
    assert.ok(doc.getElementById('main').hasAttribute('inert'), 'the page behind the notice must not take clicks');
    assert.ok(/সাময়িক বন্ধ/.test(doc.title), 'the tab says the site is closed');
    const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
    assert.ok(/#site-closed\{[^}]*position:fixed/.test(css), 'the notice covers the page');

    // a2. A window booked for later is shown, and says so instead of counting down
    //     a closure that has not begun.
    const bookedWin = await page(200, { ok: true, closed: false, scheduled: true, starts_at: Date.now() + 3 * 60 * 60 * 1000, until: Date.now() + 6 * 60 * 60 * 1000, reason: 'শিডিউল' });
    const bookedNotice = bookedWin.document.getElementById('site-closed');
    assert.ok(bookedNotice, 'a booked closure is announced ahead of time');
    assert.ok(/বন্ধ হবে:/.test(bookedNotice.textContent), 'and names the moment it begins');
    assert.equal(bookedNotice.querySelector('[data-closed-count]').hidden, true, 'no countdown before it starts');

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

    // d2. An open page asks again cheaply: the notice's own poll is a few seconds
    //     (the owner asked for «সাথে সাথে»), and no standing interval runs — one
    //     timer, only while the notice stands.
    {
      assert.equal(closedWin.DawahxSiteStatus.interval, 5000, 'a covered page re-asks every five seconds');
      const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
      // The notice's whole IIFE, from its first line to the closing `})()` that
      // ends it — the tests below read it rather than the rest of app.js.
      const start = source.lastIndexOf('(function () {', source.indexOf("var API = window.DAWAHX_API"));
      const block = source.slice(start);
      assert.ok(!/setInterval/.test(block), 'the notice polls with one timeout, never a standing interval');
      assert.ok(/setTimeout\(tick, ASK_MS\)/.test(block), 'and that timer is the one that re-asks');
      // The console and the site share an origin, so a press reaches an open reader
      // tab through a message — instantly, and at no request cost. Nothing is
      // stored: the console still never touches web storage.
      assert.ok(/new BroadcastChannel\('dawahx-site-status'\)/.test(block),
        'a press in the console wakes an open reader tab at once');
      const adminJs = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
      assert.ok(/siteChannel\.postMessage/.test(adminJs), 'and the console posts that message when it presses');
      assert.ok(!/localStorage|sessionStorage/.test(adminJs), 'the console still stores nothing in the browser');
    }

    // d3. A booked window becomes a real closure the moment its start arrives,
    //     and a closure lifts the moment its time is up — both by the clock alone,
    //     between two requests. This is read from the notice's own timer: the
    //     countdown must start without waiting for an answer, because asking first
    //     is what made a booked window sit one poll (twenty seconds) behind its time.
    {
      const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
      const tick = source.slice(source.indexOf('function tick()'), source.indexOf('function paint('));
      // The exact lines, so a later refactor cannot quietly move the clock check
      // after the draw (which is how a booked window used to lag its own start).
      const promote = tick.indexOf('state.starts_at = 0');
      const draw = tick.indexOf('render(state)');
      assert.ok(promote > -1, 'the booked start is promoted to a running closure by the clock');
      assert.ok(promote < draw, 'before the card is drawn, so the countdown appears at the start moment');
      assert.ok(/if \(Date\.now\(\) >= state\.until\) \{ open\(\); return; \}/.test(tick),
        'and the set end lifts the notice by the clock');
    }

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
    [closedWin, bookedWin, openWin, staleWin, offlineWin, flipWin].forEach((win) => win.close());
  }

  // 10. The console page's own logic, in the same browser: the window the owner
  //     types is read in Dhaka time, and the presses send what they say.
  if (JSDOM) {
    const consoleHtml = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
    const dom = new JSDOM(consoleHtml, { url: 'https://dawahx.example/admin.html', runScripts: 'outside-only', pretendToBeVisual: true });
    const win = dom.window;
    // No network: every Worker call answers "open", the shapes the console expects.
    win.fetch = () => Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, closed: false, until: 0, reason: '', scheduled: false, starts_at: 0, now: Date.now() }) });
    // The console's request lane is its own script; load it first, as the page does.
    win.eval(fs.readFileSync(path.join(root, 'admin-queue.js'), 'utf8'));
    win.eval(fs.readFileSync(path.join(root, 'admin.js'), 'utf8'));
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(win.document.getElementById('cms-view-closure'), 'the closure section is on the page');
    assert.ok(win.document.querySelector('[data-cms-view="closure"]'), 'and the rail opens it');
    const send = [];
    win.fetch = (url, options) => {
      const body = JSON.parse((options && options.body) || '{}');
      if (/\/site-status$/.test(String(url))) send.push([String(url).split('/').pop(), body]);
      return Promise.resolve({
        ok: true, status: 200,
        json: async () => ({
          ok: true, closed: true, until: Date.now() + 3600000, reason: 'পরীক্ষা',
          scheduled: false, starts_at: 0, now: Date.now(),
          comments: [], questions: [], writings: [], articles: [], events: [], videos: [],
          suggestions: [], suggestion_counts: {}, counts: { questions: 0, writings: 0, drafts: 0 },
          log: [], unsubscribed: [], week: [],
        }),
      });
    };
    // The page's own helper reads a `datetime-local` as Dhaka wall-clock time.
    // Sign in the way the page does it: a password in the field, then the button.
    const field = win.document.getElementById('admin-password');
    if (field) field.value = 'right';
    win.document.getElementById('admin-enter')?.click();
    await new Promise((r) => setTimeout(r, 80));
    const from = win.document.querySelector('[data-admin-closed-from]');
    const until = win.document.querySelector('[data-admin-closed-until]');
    from.value = '2026-12-05T22:00';
    until.value = '2026-12-08T08:00';
    win.document.querySelector('[data-admin-closed-reason]').value = 'পরীক্ষা';
    // The fields hold the owner's wall clock; the page converts them to absolute
    // moments before sending (asserted below through the helper's own conversion).
    assert.equal(typeof win.DawahxConsole.closure.press, 'function', 'the section exposes its press');
    // The press goes through the page's own button handler, so the fields the owner
    // typed are what travels. The button is only disabled while the site is already
    // closed; here the stub says open on read, so the press is allowed.
    win.document.querySelector('[data-admin-closed-close]').click();
    await new Promise((r) => setTimeout(r, 80));
    const closeCall = send.find(([path, body]) => path === 'site-status' && body.action === 'close');
    assert.ok(closeCall, 'pressing «সাইট বন্ধ করুন» must reach the Worker');
    // 22:00 in Bangladesh is 16:00 UTC: the stored moment is absolute, not local.
    assert.equal(new Date(closeCall[1].from).toISOString(), '2026-12-05T16:00:00.000Z', 'the start is read as Dhaka time');
    assert.equal(new Date(closeCall[1].until).toISOString(), '2026-12-08T02:00:00.000Z', 'and so is the end');
    assert.equal(closeCall[1].reason, 'পরীক্ষা', 'the reason the owner typed travels with it');
    assert.equal(closeCall[1].action, 'close', 'and the press names what it is');
    dom.window.close();
  }

  // 11. The record: the console paints the database's own history, newest first,
  //     with the Bengali words the view supplies — and it can be driven without a
  //     Worker by handing it the same shape the route returns.
  if (JSDOM) {
    const dom = new JSDOM(fs.readFileSync(path.join(root, 'admin.html'), 'utf8'),
      { url: 'https://dawahx.example/admin.html', runScripts: 'outside-only', pretendToBeVisual: true });
    const win = dom.window;
    const events = [
      { id: 3, at: Date.parse('2026-12-06T10:00:00Z'), at_dhaka: '2026-12-06 16:00:00', action: 'opened', what_happened: 'সাইট চালু করা হলো', reason: '' },
      { id: 2, at: Date.parse('2026-12-06T04:00:00Z'), at_dhaka: '2026-12-06 10:00:00', action: 'closed', what_happened: 'সাইট বন্ধ করা হলো', reason: 'রক্ষণাবেক্ষণ', open_dhaka: '2026-12-06 16:00:00' },
      { id: 1, at: Date.parse('2026-12-05T18:00:00Z'), at_dhaka: '2026-12-06 00:00:00', action: 'scheduled', what_happened: 'ভবিষ্যতের জন্য বন্ধ নির্ধারিত হলো', start_dhaka: '2026-12-06 10:00:00', open_dhaka: '2026-12-06 16:00:00' },
    ];
    win.fetch = () => Promise.resolve({
      ok: true, status: 200,
      json: async () => ({ ok: true, events, closed: false, until: 0, reason: '', scheduled: false, starts_at: 0, now: Date.now() }),
    });
    win.eval(fs.readFileSync(path.join(root, 'admin-queue.js'), 'utf8'));
    win.eval(fs.readFileSync(path.join(root, 'admin.js'), 'utf8'));
    await new Promise((r) => setTimeout(r, 60));
    win.document.getElementById('admin-password').value = 'right';
    win.document.getElementById('admin-enter').click();
    await new Promise((r) => setTimeout(r, 80));
    await win.DawahxConsole.closure.history();
    await new Promise((r) => setTimeout(r, 60));
    const list = win.document.querySelector('[data-admin-closed-history]');
    const rows = [...list.children];
    assert.equal(rows.length, 3, 'every event the database returned is shown');
    assert.equal(rows[0].dataset.action, 'opened', 'newest first, as the view returns them');
    assert.ok(rows[0].textContent.includes('সাইট চালু করা হলো'), 'with the Bengali sentence');
    assert.ok(/\d/.test(rows[0].textContent) === false, 'and a Bengali date, no Latin digits: ' + rows[0].textContent);
    assert.ok(rows[1].textContent.includes('কারণ: রক্ষণাবেক্ষণ'), 'the reason travels with the line');
    // One cell per row. The row is a two-column grid (dot | text), so loose children
    // would be auto-placed into the dot's narrow column — that is exactly how this
    // list once rendered one letter per line. jsdom has no layout, so this is the
    // half of the guard that can be checked without a browser.
    for (const row of rows) {
      assert.equal(row.children.length, 1, 'a row holds one cell, not loose pieces');
      assert.ok(row.firstElementChild.classList.contains('ad-closed-history-row'), 'and that cell is the wrapper');
    }
    assert.equal(rows[1].firstElementChild.querySelector('time').textContent, '৬ ডিসেম্বর, সকাল ১০:০০',
      'the wrapper keeps the Bengali time inside it');
    const adminCss = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
    assert.ok(/\.ad-closed-history-row\{grid-column:2;grid-row:1/.test(adminCss),
      'the cell is pinned to the wide column, not auto-placed');
    assert.ok(/\.ad-closed-history li::before\{[^}]*grid-column:1/.test(adminCss),
      'and the dot owns column one');
    assert.ok(rows[2].textContent.includes('শুরু'), 'a booking shows when it begins');
    assert.equal(win.document.querySelector('[data-admin-closed-history-empty]').hidden, true, 'the empty note stays away');
    assert.equal(win.document.querySelector('[data-admin-closed-history-state]').textContent.includes('টি সারি'), true, 'the count is Bengali too');
    // Opening the section is what re-reads it: the router in admin-cms.js sends
    // `view`, and admin.js must act on the section, not only on a review `mode`.
    assert.ok(/\{ mode: view === 'manage' \? manageKind : '', view \}/.test(fs.readFileSync(path.join(root, 'admin-cms.js'), 'utf8')),
      'the router tells admin.js which view opened, not only which review section');
    assert.ok(/detail\.view === 'closure'/.test(fs.readFileSync(path.join(root, 'admin.js'), 'utf8')),
      'and the closure section re-reads its record when the router opens it');
    // A second read with the router's own event paints again, so the panel is never
    // showing an older moment than the switch above it.
    list.textContent = '';
    win.document.dispatchEvent(new win.CustomEvent('dawahx:section', { detail: { view: 'closure', mode: '' } }));
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(list.children.length, 3, 'opening the section re-reads the record');
    dom.window.close();
  }

  console.log('✓ site status: one switch, its own section, a booked window, a written record, and time alone reopens the site');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
