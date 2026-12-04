'use strict';
// «ব্যর্থ প্রশ্ন» — the questions the assistant could not answer, as a section of the
// console rather than a card on the dashboard.
//
// What this pins down:
//   1. The list is read from the same KV records the Worker already writes, so no
//      table, migration or second binding was added, and the thirty-day expiry stays.
//   2. A record without the mark is «নতুন» — the default is «not read yet», never the
//      other way round, or a failed write would hide a question.
//   3. «দেখা হয়েছে» changes one field, keeps the question and the day, and does not
//      extend the retention it was written with.
//   4. Only the password-protected route can mark anything, and the console draws the
//      queue in two groups — new first, read after — with plain text and no markup.
//   5. The live-answer feature that used to sit here is gone: no route, no switch, no
//      transcript, no «টিমের উত্তর» box anywhere in the shipped files.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const origin = 'https://ebrahim-ead.github.io';

// A KV that remembers the options each write carried, so the retention rule can be
// checked instead of assumed.
function memoryStore(seed = []) {
  const map = new Map();
  const ttl = new Map();
  for (const [key, value] of seed) map.set(key, JSON.stringify(value));
  return {
    map,
    ttl,
    async put(key, value, options) {
      map.set(key, String(value));
      ttl.set(key, Number(options && options.expirationTtl) || 0);
    },
    async get(key, type) {
      if (!map.has(key)) return null;
      return type === 'json' ? JSON.parse(map.get(key)) : map.get(key);
    },
    async delete(key) { map.delete(key); ttl.delete(key); },
    async list({ prefix, limit } = {}) {
      const keys = [...map.keys()].filter((key) => !prefix || key.startsWith(prefix)).slice(0, limit || 1000).map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
}

const d1 = () => ({
  prepare: () => ({
    bind() { return this; },
    async run() { return { success: true }; },
    async all() { return { results: [] }; },
    async first() { return null; },
  }),
});

const allow = { limit: async () => ({ success: true }) };
const day = (offset) => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);

(async () => {
  const { readFailed, markFailed, queueUnanswered, RETENTION_SECONDS } = await import('../ai-worker/unanswered.mjs');
  const { default: worker } = await import('../ai-worker/worker.mjs');
  const oldFetch = global.fetch;

  const env = (store) => ({
    COMMENTS: d1(),
    ALLOWED_ORIGINS: origin,
    RATE_LIMITER: allow,
    ADMIN_LIMITER: allow,
    UNANSWERED_LIMITER: allow,
    ADMIN_PASSWORD: 'সঠিক-গোপন-শব্দ',
    UNANSWERED_QUESTIONS: store,
  });

  const post = (pathname, body) => new Request('https://worker.test' + pathname, {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.9', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  try {
    // --- 1. the reader, on its own ------------------------------------------
    {
      const store = memoryStore([
        ['unanswered/' + day(2) + '/b', { version: 1, day: day(2), reason: 'no_candidates', question: 'প্রশ্ন দুদিন আগের', search: 'bounded' }],
        ['unanswered/' + day(1) + '/a', { version: 1, day: day(1), reason: 'model_abstained', question: 'প্রশ্ন একদিন আগের', search: 'bounded' }],
      ]);
      const found = await readFailed({ UNANSWERED_QUESTIONS: store });
      assert.equal(found.counts.total, 2);
      assert.equal(found.counts.fresh, 2, 'nothing is read by default');
      assert.equal(found.counts.seen, 0);
      assert.equal(found.rows[0].question, 'প্রশ্ন একদিন আগের', 'newest first');
      assert.equal(found.rows[0].seen, false);
      assert.equal(found.rows[0].reason, 'model_abstained', 'the reason travels so the panel can name it');

      // A record with no question is not a row: it would be a blank line.
      store.map.set('unanswered/' + day(0) + '/z', JSON.stringify({ day: day(0), reason: 'no_candidates', question: '   ' }));
      assert.equal((await readFailed({ UNANSWERED_QUESTIONS: store })).counts.total, 2);

      // No store is an empty list, never a crash.
      const empty = await readFailed({});
      assert.deepEqual(empty.counts, { total: 0, fresh: 0, seen: 0 });
    }

    // --- 2. the mark ---------------------------------------------------------
    {
      const store = memoryStore([
        ['unanswered/' + day(1) + '/a', { version: 1, day: day(1), reason: 'no_candidates', question: 'প্রশ্ন এক', search: 'bounded' }],
      ]);
      const marked = await markFailed({ UNANSWERED_QUESTIONS: store }, 'unanswered/' + day(1) + '/a');
      assert.equal(marked.ok, true);
      assert.equal(marked.marked, 1);
      const record = JSON.parse(store.map.get('unanswered/' + day(1) + '/a'));
      assert.equal(record.seen, true, 'one field is added');
      assert.equal(record.question, 'প্রশ্ন এক', 'the question is untouched');
      assert.equal(record.day, day(1), 'and so is the day');
      assert.equal(record.reason, 'no_candidates');
      // Retention is not extended by the mark: the original deadline is kept.
      const left = store.ttl.get('unanswered/' + day(1) + '/a');
      assert(left <= RETENTION_SECONDS && left > RETENTION_SECONDS - 3 * 86400,
        'the mark keeps the record\'s own thirty-day deadline');

      // The queue now splits, and the read one is no longer «নতুন».
      const after = await readFailed({ UNANSWERED_QUESTIONS: store });
      assert.deepEqual(after.counts, { total: 1, fresh: 0, seen: 1 });

      // Marking an unknown key is a refusal, not a silent success.
      assert.equal((await markFailed({ UNANSWERED_QUESTIONS: store }, 'unanswered/nope')).error, 'invalid');
      assert.equal((await markFailed({}, 'unanswered/nope')).error, 'unavailable');

      // «সব দেখা হয়েছে» marks every unread row in one pass.
      store.map.set('unanswered/' + day(0) + '/n', JSON.stringify({ day: day(0), reason: 'model_abstained', question: 'প্রশ্ন দুই' }));
      const all = await markFailed({ UNANSWERED_QUESTIONS: store }, null, true);
      assert.equal(all.marked, 1);
      assert.deepEqual((await readFailed({ UNANSWERED_QUESTIONS: store })).counts, { total: 2, fresh: 0, seen: 2 });
    }

    // --- 3. the routes -------------------------------------------------------
    {
      const store = memoryStore([
        ['unanswered/' + day(1) + '/a', { version: 1, day: day(1), reason: 'no_candidates', question: 'ওজুর ফরজ কয়টি', search: 'bounded' }],
        ['unanswered/' + day(0) + '/b', { version: 1, day: day(0), reason: 'model_abstained', question: 'কোর্ট বিবাহ', search: 'bounded' }],
      ]);
      const online = env(store);

      // The dashboard carries the list only when the section asks for it.
      const quiet = await (await worker.fetch(post('/owner/dashboard', { password: 'সঠিক-গোপন-শব্দ' }), online)).json();
      assert.equal(quiet.failed, undefined, 'a console that did not ask pays nothing');

      const asked = await (await worker.fetch(post('/owner/dashboard', { failed: true, password: 'সঠিক-গোপন-শব্দ' }), online)).json();
      assert.equal(asked.failed.counts.total, 2);
      assert.equal(asked.failed.rows.length, 2);
      assert.deepEqual(asked.failed.rows.map((row) => row.seen), [false, false]);

      // Marking is behind the password, like every other write in the console.
      const unauthorised = await worker.fetch(post('/owner/actions', { action: 'failed-seen', key: 'unanswered/' + day(1) + '/a' }), online);
      assert.equal(unauthorised.status, 401, 'a wrong or missing password marks nothing');
      assert.equal(JSON.parse(store.map.get('unanswered/' + day(1) + '/a')).seen, undefined);

      const ok = await (await worker.fetch(post('/owner/actions', {
        action: 'failed-seen', key: 'unanswered/' + day(1) + '/a', password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(ok.ok, true);
      assert.equal(ok.marked, 1);

      const after = await (await worker.fetch(post('/owner/dashboard', { failed: true, password: 'সঠিক-গোপন-শব্দ' }), online)).json();
      assert.deepEqual(after.failed.counts, { total: 2, fresh: 1, seen: 1 });
      // New first: the marked row moved below the unread one.
      assert.equal(after.failed.rows[0].seen, false, 'the queue puts the unread question on top');
      assert.equal(after.failed.rows[1].seen, true);

      // A missing binding is an empty list with counts of zero, never a 503.
      const noStore = env({});
      const empty = await (await worker.fetch(post('/owner/dashboard', { failed: true, password: 'সঠিক-গোপন-শব্দ' }), noStore)).json();
      assert.deepEqual(empty.failed.counts, { total: 0, fresh: 0, seen: 0 });
    }

    // --- 4. writing side unchanged ------------------------------------------
    {
      const store = memoryStore();
      const writes = [];
      const bucket = {
        async put(key, value, options) { writes.push({ key, value: JSON.parse(value), options }); },
        async get() { return null; },
        async list() { return { keys: [] }; },
      };
      const waits = [];
      queueUnanswered(
        { UNANSWERED_QUESTIONS: bucket, UNANSWERED_LIMITER: allow },
        { waitUntil: (p) => waits.push(p) },
        'রোজার অতিবিরল বিষয় test@example.com',
        'no_candidates',
        '192.0.2.9',
      );
      await Promise.all(waits);
      assert.equal(writes.length, 1);
      assert.equal(writes[0].options.expirationTtl, RETENTION_SECONDS, 'still thirty days');
      assert(!writes[0].value.question.includes('test@example.com'), 'still masked');
      assert.equal(writes[0].value.seen, undefined, 'a new record is unread by construction');
      void store;
    }

    // --- 5. the console, the page, and what is gone --------------------------
    {
      const admin = read('admin.js');
      const html = read('admin.html');
      const cms = read('admin-cms.js');
      const workerText = read('ai-worker/worker.mjs');

      assert(/data-manage="failed"/.test(html), 'the rail has «ব্যর্থ প্রশ্ন» as its own entry');
      assert(/data-admin-failed-panel/.test(html) && /data-admin-failed-panel/.test(admin), 'with a panel of its own');
      assert(/data-admin-failed-list/.test(html), 'a list of the questions');
      assert(/data-admin-failed-count/.test(html), 'a badge on the rail');
      assert(/data-admin-failed-all/.test(html) && /data-admin-failed-refresh/.test(html), 'and two plain controls');
      assert(/failed: \{ title: 'ব্যর্থ প্রশ্ন' \}/.test(cms), 'the console can open the section by name');

      // The queue is drawn in two groups, new first.
      assert(/ad-failed-divider/.test(admin) && /আগে দেখা হয়েছে/.test(admin), 'the read questions are separated, not coloured only');
      assert(/words\.textContent = String\(row\.question \|\| ''\)\.slice\(0, 240\)/.test(admin), 'a question is drawn as plain text');
      assert(/reasonText\(row\.reason\)/.test(admin), 'the reason is words, not a code');
      assert(/action: 'failed-seen'/.test(admin), 'the mark goes through the one write route');
      assert(/setInterval\([\s\S]{0,200}?30000\)/.test(admin), 'and the list refreshes on the panel\'s own clock');
      assert(/panel\.hidden \|\| !password/.test(admin), 'the clock does nothing while the section is closed');

      // Opening the queue must not also spend a review-list request: the section
      // reads its own list and hides the list it would otherwise fill.
      assert(/failed: \[\]/.test(admin), 'the queue has no status filters of its own');
      assert(/if \(queue\) return paintFailed\(\);/.test(admin), 'opening it reads the queue instead of the review list');

      // The section replaced the dashboard card rather than sitting beside it.
      assert(!/data-admin-supply/.test(html), 'the old dashboard card is gone, not duplicated');
      assert(!/paintSupply/.test(admin));

      // The live-answer feature is gone, completely.
      for (const [name, text] of [['admin.js', admin], ['assistant.js', read('assistant.js')], ['admin.html', html], ['worker.mjs', workerText]]) {
        assert(!/questions\/live|live-ask|admin-live-toggle|offerLive|live-say/.test(text), 'no live-answer leftovers in ' + name);
      }
      assert(!fs.existsSync(path.join(root, 'ai-worker', 'live-ask.mjs')), 'the live module is deleted');
      for (const toml of ['wrangler.toml', 'ai-worker/wrangler.toml']) {
        assert(!/LIVE_LIMITER/.test(read(toml)), 'and its rate-limit binding with it — ' + toml);
      }
      assert(!/সরাসরি কথোপকথন/.test(read('policy.html')), 'the privacy page no longer promises a conversation');
    }

    console.log('failed questions: one KV queue read by its own console section, a mark that changes one field and keeps the deadline, and no trace of the live-answer feature pass');
  } finally {
    global.fetch = oldFetch;
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
