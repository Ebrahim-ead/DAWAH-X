'use strict';
// «পরামর্শ» — the suggestion box in the shared footer, and the console section
// that reads it.
//
// Three contract points, all of them the owner's own words:
//
//   1. Any reader can send one. No password, no account, no permission: the
//      public route is open, throttled and honeypotted like the comment route.
//   2. The owner can read them, in Bengali, newest first, in the console.
//   3. The owner can put one away («বাতিল») — a real write to D1, not a hidden
//      flag in the page — and read it again from «সংগ্রহ».
//
// The Worker code is the real thing; only D1 is an in-memory double, so a wrong
// column list, a missing status filter or a public leak would fail here.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const root = path.resolve(__dirname, '..');
  const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
  const { default: worker } = await import('../ai-worker/worker.mjs');

  const origin = 'https://ebrahim-ead.github.io';
  const rows = [];
  let nextId = 1;

  // The statements the Worker actually sends, and nothing else: an unexpected
  // query fails the test instead of silently answering {}.
  function d1() {
    const db = { wal: [] };
    db.prepare = (sql) => {
      const statement = {
        sql,
        args: [],
        bind(...args) { this.args = args; return this; },
        async run() {
          db.wal.push({ sql, args: this.args });
          if (/^INSERT INTO suggestions/i.test(sql)) {
            const [name, kind, body, created_at, ip_hash, salt] = this.args;
            rows.push({ id: nextId++, name, kind, body, created_at, status: 'pending', note: '', ip_hash, salt });
            return { success: true };
          }
          if (/^UPDATE suggestions SET status = \?, note = \? WHERE id = \?/i.test(sql)) {
            const [status, note, id] = this.args;
            const row = rows.find((x) => x.id === Number(id));
            if (row) { row.status = status; row.note = note; }
            return { success: true };
          }
          if (/^UPDATE suggestions SET status = \? WHERE id = \?/i.test(sql)) {
            const [status, id] = this.args;
            const row = rows.find((x) => x.id === Number(id));
            if (row) row.status = status;
            return { success: true };
          }
          if (/^DELETE FROM suggestions WHERE id = \?/i.test(sql)) {
            const id = Number(this.args[0]);
            const at = rows.findIndex((x) => x.id === id);
            if (at >= 0) rows.splice(at, 1);
            return { success: true };
          }
          throw Error('unexpected statement: ' + sql);
        },
        async all() {
          db.wal.push({ sql, args: this.args });
          if (/^SELECT id FROM suggestions WHERE ip_hash/i.test(sql)) {
            const [hash, body, since] = this.args;
            return { results: rows.filter((x) => x.ip_hash === hash && x.body === body && x.created_at > since).slice(0, 1) };
          }
          if (/FROM suggestions\s+WHERE status = \?/i.test(sql)) {
            const [status, limit] = this.args;
            return {
              results: rows
                .filter((x) => x.status === status)
                .slice()
                .sort((a, b) => b.created_at - a.created_at || b.id - a.id)
                .slice(0, limit),
            };
          }
          if (/GROUP BY status/i.test(sql)) {
            const tally = new Map();
            for (const row of rows) tally.set(row.status, (tally.get(row.status) || 0) + 1);
            return { results: [...tally].map(([status, n]) => ({ status, n })) };
          }
          throw Error('unexpected query: ' + sql);
        },
      };
      return statement;
    };
    // ensure-tables.mjs runs its batch of CREATE statements through this.
    db.batch = async (statements) => Promise.all(statements.map((one) => one.run()));
    return db;
  }

  let limited = false;
  const env = (over) => Object.assign({
    ALLOWED_ORIGINS: origin,
    ADMIN_PASSWORD: 'সঠিক-পাসওয়ার্ড-১২৩',
    COMMENTS: d1(),
    SUGGESTION_LIMITER: { limit: async () => ({ success: !limited }) },
    ADMIN_LIMITER: { limit: async () => ({ success: !limited }) },
  }, over || {});

  const request = (route, method, body, ip = '192.0.2.9') => new Request('https://worker.test' + route, {
    method,
    headers: { Origin: origin, 'Content-Type': 'application/json', ...(ip ? { 'CF-Connecting-IP': ip } : {}) },
    ...(body ? { body: JSON.stringify(body) } : { body: method === 'POST' ? '' : undefined }),
  });
  const post = (route, body, e, ip) => worker.fetch(request(route, 'POST', body, ip), e || env())
    .then(async (r) => ({ status: r.status, data: await r.json().catch(() => ({})) }));

  // --- 1. the route exists and is public -------------------------------------
  const version = await worker.fetch(request('/version', 'GET', null), env());
  const published = await version.json();
  assert.equal(version.status, 200);
  assert(published.routes.includes('suggestions'), 'the public suggestion route is served');
  assert(published.routes.includes('admin/suggestions'), 'and the owner route beside it');

  // --- 2. a reader with no password can send one -----------------------------
  let out = await post('/suggestions', {
    name: 'পাঠক',
    kind: 'সাইটে সমস্যা',
    body: 'ভিডিও পাতায় পুরোনো ভিডিওগুলো দেখা যাচ্ছে না।',
  });
  assert.equal(out.status, 200);
  assert.equal(out.data.saved, true);
  assert.equal(rows.length, 1, 'the row is stored');
  assert.equal(rows[0].status, 'pending', 'and it waits for the owner');
  assert.equal(rows[0].kind, 'সাইটে সমস্যা');

  // A name is optional; the kind is one of the form's three words.
  out = await post('/suggestions', { body: 'অনুগ্রহ করে লেখার অক্ষর একটু বড় করুন।' });
  assert.equal(out.data.saved, true);
  assert.equal(rows[1].name, '', 'no name is a valid, anonymous suggestion');
  assert.equal(rows[1].kind, 'সাইট সুন্দর করার পরামর্শ', 'a missing kind falls back to a real choice');
  out = await post('/suggestions', { body: 'অন্য কিছু বলি', kind: '<script>alert(1)</script>' });
  assert.equal(rows[2].kind, 'সাইট সুন্দর করার পরামর্শ', 'an invented kind is never stored');

  // Nothing a reader writes becomes markup, and short/blank text is refused.
  out = await post('/suggestions', { body: '<img src=x onerror=alert(1)> লিংক ভাঙা' });
  assert.equal(rows[3].body, '<img src=x onerror=alert(1)> লিংক ভাঙা', 'stored verbatim as text');
  out = await post('/suggestions', { body: 'ক' });
  assert.equal(out.status, 400);
  assert.equal(out.data.error, 'too_short');
  out = await post('/suggestions', { body: 'http://a.example http://b.example http://c.example লিংক' });
  assert.equal(out.data.error, 'rejected_text', 'link spam is refused');

  // A hidden field filled in stores nothing and still answers «saved».
  const before = rows.length;
  out = await post('/suggestions', { body: 'বিজ্ঞাপন https://spam.example', website: 'http://spam' });
  assert.equal(out.data.saved, true);
  assert.equal(rows.length, before, 'a bot gets no signal and no row');

  // The same press twice does not create a second row.
  out = await post('/suggestions', { body: 'ভিডিও পাতায় পুরোনো ভিডিওগুলো দেখা যাচ্ছে না।' });
  assert.equal(out.data.duplicate, true);
  assert.equal(rows.length, before, 'a repeated submit is one row');

  // A limit and a missing database both fail closed, with nothing written.
  limited = true;
  out = await post('/suggestions', { body: 'আরেকটি পরামর্শ যা সীমায় আটকাবে' });
  assert.equal(out.status, 429);
  limited = false;
  out = await post('/suggestions', { body: 'আরেকটি পরামর্শ' }, env({ COMMENTS: null }));
  assert.equal(out.status, 503, 'no database is «unavailable», never a false «saved»');

  // There is no public read: a GET is refused, so a reader can never see another
  // reader's words.
  const getOut = await worker.fetch(request('/suggestions', 'GET', null), env());
  assert.equal(getOut.status, 405, 'the suggestion route has no public list');

  // --- 3. the owner reads them ----------------------------------------------
  const ownerEnv = env({ ADMIN_PASSWORD: 'সঠিক-পাসওয়ার্ড-১২৩' });
  out = await post('/admin/suggestions', { password: 'ভুল', action: 'list' }, ownerEnv);
  assert.equal(out.status, 401, 'a wrong password is refused');
  out = await post('/admin/suggestions', { action: 'list' }, ownerEnv);
  assert.equal(out.status, 400, 'and a missing one is an invalid body, not a read');

  const listed = await post('/admin/suggestions', { password: 'সঠিক-পাসওয়ার্ড-১২৩', action: 'list' }, ownerEnv);
  assert.equal(listed.status, 200);
  assert(Array.isArray(listed.data.suggestions));
  assert.equal(listed.data.suggestions.length, 4, 'every pending suggestion is listed');
  // newest first
  const times = listed.data.suggestions.map((row) => row.created_at);
  assert.deepEqual(times, times.slice().sort((a, b) => b - a), 'newest first');
  assert.equal(listed.data.counts.pending, 4, 'the head line can count the queue');
  assert.equal(listed.data.suggestions[0].body.length > 0, true, 'the reader’s own words come back');

  // --- 4. «বাতিল» is a real write, and «সংগ্রহ» brings it back ---------------
  const target = listed.data.suggestions[0];
  out = await post('/admin/suggestions', { password: 'সঠিক-পাসওয়ার্ড-১২৩', action: 'set', id: target.id, status: 'rejected' }, ownerEnv);
  assert.equal(out.status, 200);
  assert.equal(rows.find((row) => row.id === target.id).status, 'rejected', 'the dismissal is written to the row');

  const pending = await post('/admin/suggestions', { password: 'সঠিক-পাসওয়ার্ড-১২৩', action: 'list' }, ownerEnv);
  assert.equal(pending.data.suggestions.some((row) => row.id === target.id), false, 'a dismissed suggestion leaves the queue');
  assert.equal(pending.data.counts.rejected, 1, 'and is counted where it went');

  const archive = await post('/admin/suggestions', { password: 'সঠিক-পাসওয়ার্ড-১২৩', action: 'list', status: 'rejected' }, ownerEnv);
  assert.equal(archive.data.suggestions.some((row) => row.id === target.id), true, '«সংগ্রহ» still holds it');

  out = await post('/admin/suggestions', { password: 'সঠিক-পাসওয়ার্ড-১২৩', action: 'set', id: target.id, status: 'pending' }, ownerEnv);
  assert.equal(out.status, 200);
  assert.equal(rows.find((row) => row.id === target.id).status, 'pending', 'and it can be brought back');

  // «দেখা হয়েছে» is a second real state, and a bogus one is refused.
  out = await post('/admin/suggestions', { password: 'সঠিক-পাসওয়ার্ড-১২৩', action: 'set', id: target.id, status: 'seen' }, ownerEnv);
  assert.equal(out.status, 200);
  assert.equal(rows.find((row) => row.id === target.id).status, 'seen');
  out = await post('/admin/suggestions', { password: 'সঠিক-পাসওয়ার্ড-১২৩', action: 'set', id: target.id, status: 'whatever' }, ownerEnv);
  assert.equal(out.status, 400, 'only the three real states are accepted');

  // A real delete exists for a line that is not a suggestion at all.
  const doomed = rows[rows.length - 1];
  out = await post('/admin/suggestions', { password: 'সঠিক-পাসওয়ার্ড-১২৩', action: 'delete', id: doomed.id }, ownerEnv);
  assert.equal(out.status, 200);
  assert.equal(rows.some((row) => row.id === doomed.id), false, 'delete removes the row');

  // --- 5. the console reads it in the one dashboard request ------------------
  const dashboard = await post('/owner/dashboard', { password: 'সঠিক-পাসওয়ার্ড-১২৩' }, ownerEnv);
  assert.equal(dashboard.status, 200);
  assert(Array.isArray(dashboard.data.suggestions), 'the dashboard carries the queue');
  assert(dashboard.data.suggestion_counts && typeof dashboard.data.suggestion_counts.pending === 'number',
    'with the counts the rail badge needs');
  assert(dashboard.data.backup === undefined, 'a normal read is not a backup');
  const backup = await post('/owner/dashboard', { password: 'সঠিক-পাসওয়ার্ড-১২৩', backup: true }, ownerEnv);
  assert(Array.isArray(backup.data.backup.tables.suggestions), 'and a backup keeps them');

  // --- 6. the table is created without a terminal step ----------------------
  const tables = read('ai-worker/ensure-tables.mjs');
  assert(/CREATE TABLE IF NOT EXISTS suggestions/.test(tables), 'the suggestions table is created on first use');
  assert(/TABLE_NAMES\s*=\s*\[[^\]]*'suggestions'/.test(tables), 'and health counts it like the others');
  assert(/CREATE TABLE IF NOT EXISTS suggestions/.test(read('ai-worker/comments-schema.sql')),
    'the manual schema file documents it too');

  // --- 7. the footer links to the page; the form lives there ---------------
  // The owner asked for the suggestion box to open as a page of its own instead
  // of a form squeezed into the footer. So every page carries the invitation and
  // a real link, and the fields live on `suggest.html` alone.
  const pages = fs.readdirSync(root).filter((name) => name.endsWith('.html'));
  const withFooter = pages.filter((name) => /<footer id="footer">/.test(read(name)));
  assert(withFooter.length > 200, 'the shared footer is on every page');
  for (const name of withFooter) {
    const html = read(name);
    // The page the footer opens carries the form itself, so the two "not in the
    // footer" rules below do not apply to it.
    const isOwnPage = name === 'suggest.html';
    assert(/class="fg-suggest"/.test(html), name + ': the «পরামর্শ» block is in the footer');
    assert(/<a class="fg-suggest-btn" data-suggest-open href="suggest\.html">/.test(html),
      name + ': and it opens the suggestion page');
    assert(/<h2><a href="suggest\.html">পরামর্শ<\/a><\/h2>/.test(html), name + ': the heading is a link as well');
    // The form itself must not be duplicated into every page again.
    if (isOwnPage) continue;
    assert(!/name="sug-body"|id="sug-body"/.test(html), name + ': the form is not repeated in the footer');
    assert(!/src="suggestions\.js"/.test(html), name + ': the page keeps the payload, not the footer');
  }

  const page = read('suggest.html');
  assert(/<form[^>]*data-suggest/.test(page), 'suggest.html carries the form');
  assert(/id="sug-body"/.test(page) && /id="sug-name"/.test(page) && /id="sug-kind"/.test(page),
    'with the fields a reader fills in');
  assert(/name="website"/.test(page), 'the honeypot field is there');
  assert(/src="suggestions\.js"/.test(page), 'and the script that sends it');
  assert(/<h1>পরামর্শ<\/h1>/.test(page), 'the page has its own title');
  assert(/href="ask\.html"/.test(page), 'a real question is still pointed at ask.html');
  assert(!/<input[^>]*name="name"[^>]*required/.test(page), 'the name is optional — anyone may send');
  assert(/data-page="suggest"/.test(page) && /<section id="suggest"/.test(page), 'the page names its own section');
  assert(/<link href="https:\/\/ebrahim-ead\.github\.io\/DAWAH-X\/suggest\.html" rel="canonical"/.test(page),
    'and its canonical address is the page itself');
  assert(/data-suggest-count/.test(page), 'the box counts what has been typed');
  assert(/suggest\.html/.test(read('sitemap-static.xml')), 'the page is in the static sitemap');
  assert(/'suggest\.html'/.test(read('sw.js')), 'and in the offline shell');

  const adminHtml = read('admin.html');
  const adminJs = read('admin.js');
  assert(/data-manage="suggestions"/.test(adminHtml), 'the rail names the section');
  assert(/data-admin-suggest-list/.test(adminHtml), 'and the page has somewhere to put the list');
  assert(/data-admin-suggest-refresh/.test(adminHtml), 'with a refresh control');
  assert(!/data-admin-suggest-all/.test(adminHtml), 'and no batch button that could mark rows the owner has not read');
  assert(/'suggestions'/.test(adminJs), 'the console routes the section');
  assert(/mode === 'suggestions'/.test(adminJs), 'and paints it as its own panel');
  assert(/confirmOnce\(drop, 'নিশ্চিত\? আবার চাপুন'/.test(adminJs), '«বাতিল» asks once, then writes');
  assert(/suggestions: 'পরামর্শ'/.test(adminJs), 'the change log says «পরামর্শ», not a code');
  assert(/failed: 'ব্যর্থ প্রশ্ন'/.test(adminJs), 'and the older failed-question lines are in Bengali too');
  // The console must never store anything in the browser.
  assert(!/localStorage|sessionStorage/.test(adminJs), 'admin.js still never touches web storage');


  // --- 8. the form itself, in a DOM ----------------------------------------
  // Structure only (jsdom has no layout): does a press send the right payload,
  // is a short text refused before the network, and does a filled honeypot send
  // nothing. The file is skipped honestly when jsdom is not installed.
  let JSDOM = null;
  try { ({ JSDOM } = require('jsdom')); } catch (_) {}
  if (!JSDOM) {
    console.log('suggestions: the Worker contract passes (jsdom is not installed here, so the form itself was not driven)');
    return;
  }
  const pageHtml = read('suggest.html');
  const start = pageHtml.indexOf('<form autocomplete="off" class="sug-form" data-suggest');
  const end = pageHtml.indexOf('</form>', start) + '</form>'.length;
  const dom = new JSDOM('<!doctype html><html lang="bn"><body>' + pageHtml.slice(start, end) + '</body></html>', {
    runScripts: 'outside-only',
    url: 'https://ebrahim-ead.github.io/DAWAH-X/suggest.html',
  });
  const { window } = dom;
  const calls = [];
  window.fetch = async (url, init) => { calls.push({ url: String(url), body: init && init.body }); return { ok: true, status: 200, json: async () => ({ saved: true }) }; };
  window.eval(read('suggestions.js'));
  const doc = window.document;
  const form = doc.querySelector('form[data-suggest]');
  const statusOf = () => doc.querySelector('[data-suggest-status]').textContent;
  const submit = () => form.dispatchEvent(new window.Event('submit', { cancelable: true, bubbles: true }));
  submit();
  assert.equal(calls.length, 0, 'an empty box does not reach the network');
  assert(/লিখুন/.test(statusOf()), 'and says what is missing');
  doc.querySelector('#sug-body').value = 'ক';
  submit();
  assert.equal(calls.length, 0, 'a one-letter suggestion is refused before it is sent');
  doc.querySelector('#sug-body').value = 'ভিডিও পাতায় পুরোনো ভিডিও দেখা যাচ্ছে না, ঠিক করুন।';
  doc.querySelector('#sug-name').value = 'করিম';
  doc.querySelector('#sug-kind').value = 'সাইটে সমস্যা';
  submit();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(calls.length, 1, 'a real suggestion is sent once');
  assert(/\/suggestions$/.test(calls[0].url), 'to the suggestion route');
  const sent = JSON.parse(calls[0].body);
  assert.equal(sent.name, 'করিম');
  assert.equal(sent.kind, 'সাইটে সমস্যা');
  assert.equal(sent.website, '');
  assert.equal(doc.querySelector('#sug-body').value, '', 'the box is cleared after it is sent');
  doc.querySelector('#sug-body').value = 'আরেকটি পরামর্শ যা পাঠানো হবে না';
  doc.querySelector('#sug-website').value = 'http://bot';
  submit();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.equal(calls.length, 1, 'a filled honeypot sends nothing, and still says «ধন্যবাদ»');

  console.log('suggestions: an open footer box for any reader, a Bengali owner queue, and «বাতিল» as a real write pass');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
