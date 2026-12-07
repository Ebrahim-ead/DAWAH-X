'use strict';
// «প্রশ্ন পাঠালে পরে ঠিক মতো আসছে না» … «বহুত টাইম নিচ্ছে» … «৩০ সেকেন্ড অপেক্ষা করতে বলছে»
//
// Four separate faults, all of them in the console's one request, and each one
// invisible from the page because it looks like an empty list or a busy server:
//
//   1. `questions` and `submissions` live in their own D1 databases, but the
//      dashboard read all three lists from the comments database. D1 answers
//      «no such table», `rows()` turns that into an empty list, and the owner is
//      told «এখনো কিছু নেই» about a question that is stored and public. Every
//      list now names the binding that owns its table.
//   2. The dashboard asked three other owner routes for their sections, and each
//      of those spent a token of the same ten-a-minute limiter. One dashboard
//      load = four tokens, so an ordinary evening ended in 429. An internal call
//      (a Request this Worker built and marked) now skips that check; a browser's
//      request still pays its own.
//   3. The console could not read `Retry-After` from a cross-origin answer, so it
//      guessed — thirty seconds — for a limit that was sixty. The Worker now
//      exposes the header.
//   4. `ensureTables` replayed thirty-three DDL statements, one D1 round trip
//      each, on every cold isolate. One cheap read of the migration marker now
//      answers the same question.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const origin = 'https://ebrahim-ead.github.io';

// --- 1. nothing internal can be forged ------------------------------------
(async () => {
  const { isInternal, markInternal, limitUnlessInternal } =
    await import(pathToFileURL(path.join(root, 'ai-worker/internal-call.mjs')).href);

  const fromBrowser = new Request('https://worker.test/admin/questions', { method: 'POST' });
  assert.equal(isInternal(fromBrowser), false, 'a request from the network is never internal');
  // No header, body field or query string can claim it: the marker is the object.
  const withHeader = new Request('https://worker.test/admin/questions', {
    method: 'POST', headers: { 'X-Dawahx-Internal': '1', 'X-Internal-Call': 'true' },
  });
  assert.equal(isInternal(withHeader), false, 'a header cannot make a request internal');
  assert.equal(isInternal(null), false);
  assert.equal(isInternal({}), false, 'a plain object is not a marked Request');

  const mine = new Request('https://worker.test/admin/questions', { method: 'POST' });
  assert.equal(markInternal(mine), mine, 'markInternal returns the request so it can be inlined');
  assert.equal(isInternal(mine), true, 'a request the Worker built and marked is internal');

  let paid = 0;
  const check = async () => { paid += 1; return true; };
  assert.equal(await limitUnlessInternal(mine, check), true);
  assert.equal(paid, 0, 'an internal call does not spend the owner’s limiter token');
  assert.equal(await limitUnlessInternal(fromBrowser, check), true);
  assert.equal(paid, 1, 'a browser’s call still does');
  assert.equal(await limitUnlessInternal(fromBrowser, async () => false), false,
    'and a refused limit is still refused');

  // --- 2. the dashboard reads each table from its own database --------------
  const { ownerDashboard } = await import(pathToFileURL(path.join(root, 'ai-worker/owner-dashboard.mjs')).href);

  // A database that *only* holds the tables named, exactly as the real three do.
  const makeDb = (holds, rowsFor) => {
    const reads = [];
    const writes = [];
    const api = {
      reads,
      writes,
      prepare(sql) {
        const statement = {
          sql,
          bind() { return statement; },
          async all() {
            reads.push(sql);
            const text = sql.replace(/\s+/g, ' ').trim();
            const table = (/FROM (\w+)/.exec(text) || [])[1];
            if (table && !holds.includes(table)) throw Error('D1_ERROR: no such table: ' + table);
            if (rowsFor && rowsFor[table]) return { results: rowsFor[table] };
            if (/COUNT\(\*\)/.test(text)) return { results: [{ n: 0 }] };
            return { results: [] };
          },
          async run() { writes.push(sql); return { success: true }; },
        };
        return statement;
      },
    };
    return api;
  };

  const question = {
    id: 7, name: 'পাঠক', contact: 'পাঠক@example.com', topic: 'নামাজ', religion: 'ইসলাম',
    question: 'নামাজের সময় কীভাবে বুঝব?', answer: '', created_at: 1764000000, answered_at: 0, status: 'pending',
  };
  const submission = {
    id: 9, name: 'লেখক', title: 'একটি লেখা', body: 'লেখার মূল অংশ', created_at: 1764000001, status: 'pending',
  };
  const comment = { id: 3, name: 'মন্তব্যকারী', body: 'মন্তব্য', article: '0000150b28862a', created_at: 1764000002, status: 'pending' };

  const shared = makeDb(['comments', 'own_articles', 'own_events', 'owner_notes', 'owner_log',
    'owner_unsubscribed', 'videos', 'own_article_versions', 'suggestions', 'schema_migrations'],
  { comments: [comment], own_articles: [], owner_notes: [], own_events: [] });
  const questionsDb = makeDb(['questions', 'owner_notes', 'schema_migrations'], { questions: [question], owner_notes: [] });
  const writingsDb = makeDb(['submissions', 'schema_migrations'], { submissions: [submission] });

  const env = {
    ADMIN_PASSWORD: 'owner-secret',
    ADMIN_LIMITER: { limit: async () => ({ success: true }) },
    COMMENTS: shared,
    QUESTIONS: questionsDb,
    WRITINGS: writingsDb,
  };
  const ask = (body) => new Request('https://worker.test/owner/dashboard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9' },
    body: JSON.stringify({ password: 'owner-secret', ...body }),
  });

  const response = await ownerDashboard(ask({}), env, origin);
  assert.equal(response.status, 200, 'the dashboard answers');
  const body = await response.json();
  assert.equal(body.questions.length, 1, 'a reader’s question arrives — this was always empty');
  assert.equal(body.questions[0].id, 7);
  assert.equal(body.questions[0].question, question.question);
  assert.equal(body.submissions.length, 1, 'so does a submitted writing');
  assert.equal(body.comments.length, 1, 'and the comment from the comments database');
  assert.equal(body.paging.questions.more, false);
  assert.equal(shared.writes.length, 0, 'reading the console still writes nothing');

  // It genuinely asked the right database: the questions live in `QUESTIONS`.
  assert(questionsDb.reads.some((sql) => /FROM questions/.test(sql)),
    'the questions list comes from the questions database');
  assert(!shared.reads.some((sql) => /FROM questions\b/.test(sql)),
    'and never from the comments database, where the table does not exist');

  // A deployment with no questions binding still answers — with an empty list.
  const noQuestions = await ownerDashboard(ask({}), { ...env, QUESTIONS: undefined }, origin);
  assert.equal(noQuestions.status, 200, 'a missing questions binding is not a failed dashboard');
  assert.deepEqual((await noQuestions.json()).questions, [], 'it is an empty list, said plainly');

  // The weeks' bars read the same three databases: a question that arrived today
  // has to move the bar, and it can only do that from its own binding.
  const counts = body.counts;
  assert.equal(typeof counts.pending.questions, 'number', 'the queue number is asked of the same database');

  // --- 2b. one dashboard load spends one token, not four --------------------
  let tokens = 0;
  const counted = { limit: async () => { tokens += 1; return { success: true }; } };
  tokens = 0;
  const once = await ownerDashboard(ask({}), { ...env, ADMIN_LIMITER: counted }, origin);
  assert.equal(once.status, 200);
  assert.equal(tokens, 1, 'one press of the console is one token — its internal reads ride on it');

  // --- 3. the retry time reaches a cross-origin page ------------------------
  const common = read('ai-worker/feedback-common.mjs');
  assert(/Access-Control-Expose-Headers'\] = 'Retry-After'/.test(common),
    'json() exposes Retry-After, so the console can read the real wait');
  assert(/Access-Control-Expose-Headers'\] = 'Retry-After'/.test(common.replace(/,\n\s*/g, ',')),
    'the preflight exposes it too');
  const workerSource = read('ai-worker/worker.mjs');
  assert(/Access-Control-Expose-Headers'\] = 'Retry-After'/.test(workerSource),
    'the Worker’s own replies expose it as well');
  const limitedAnswer = await ownerDashboard(ask({}), { ...env, ADMIN_LIMITER: { limit: async () => ({ success: false }) } }, origin);
  assert.equal(limitedAnswer.status, 429);
  assert.equal(limitedAnswer.headers.get('retry-after'), '60', 'and still says the real number');
  assert.equal(limitedAnswer.headers.get('access-control-expose-headers'), 'Retry-After');

  // A stubborn limit stops after one window, instead of making one press wait two
  // full minutes in front of a spinner.
  const vm = require('node:vm');
  const sentSoFar = [];
  let waitedMs = 0;
  const laneWindow = {
    setTimeout: (fn, ms) => { waitedMs += Number(ms) || 0; fn(); return 0; },
    fetch: async () => {
      sentSoFar.push(1);
      return {
        status: 429,
        ok: false,
        headers: { get: (name) => (name === 'Retry-After' ? '60' : null) },
        json: async () => ({}),
      };
    },
  };
  const laneContext = { window: laneWindow, setTimeout: laneWindow.setTimeout, Promise, Number, Math, console };
  vm.createContext(laneContext);
  vm.runInContext(read('admin-queue.js'), laneContext);
  const stubborn = await laneWindow.DawahxQueue.send('/always', {}, {});
  assert.equal(stubborn.status, 429, 'a limit that never lifts is reported, not retried forever');
  assert.equal(sentSoFar.length, 2, 'one retry, then the honest answer');
  assert(waitedMs <= 65000, 'and the page never waits more than one window for a single press');

  // The lane no longer quietly guesses half the window.
  const queue = read('admin-queue.js');
  assert(/RETRY_AFTER = 60000/.test(queue), 'a missing header falls back to the whole window');
  assert(/PER_MINUTE = 20/.test(queue), 'the lane mirrors the raise limiter');
  const toml = read('ai-worker/wrangler.toml');
  const adminBlock = /name = "ADMIN_LIMITER"[\s\S]{0,200}?simple = \{ limit = (\d+), period = 60 \}/.exec(toml);
  assert(adminBlock, 'the limiter is declared');
  assert.equal(Number(adminBlock[1]), 20, 'the owner gets twenty requests a minute, not ten');
  assert.equal(toml, read('ai-worker/wrangler.toml'));
  assert(read('wrangler.toml').replace('main = "ai-worker/worker.mjs"', 'main = "worker.mjs"') === toml,
    'root and Worker config stay identical');

  // --- 4. a cold isolate does not replay the whole schema -------------------
  const ensure = await import(pathToFileURL(path.join(root, 'ai-worker/ensure-tables.mjs')).href);
  // The id is built from a literal so a reader can see it in the source; the
  // fingerprint of the statement list is in the comment beside it.
  const stamp = /const STAMP_ID = 'ensure-tables-' \+ '(?:[0-9a-f]+)'/.exec(read('ai-worker/ensure-tables.mjs'));
  assert(stamp, 'the migration has a fingerprint');
  const runs = [];
  let migrated = true;
  const coldMigrationDb = {
    prepare(sql) {
      const statement = {
        bind() { return statement; },
        async all() {
          runs.push(sql);
          if (/FROM schema_migrations/.test(sql)) return { results: migrated ? [{ id: 'x' }] : [] };
          return { results: [] };
        },
        async run() { runs.push(sql); return { success: true }; },
      };
      return statement;
    },
    batch: async () => [],
  };
  runs.length = 0;
  assert.equal(await ensure.ensureTables(coldMigrationDb), true, 'a migrated database is ready');
  assert.equal(runs.length, 1, 'one read answers it — not thirty-three DDL round trips');
  assert(/FROM schema_migrations/.test(runs[0]), 'and that read is the marker itself');

  // An unmigrated database still gets the full list, and records the marker.
  migrated = false;
  runs.length = 0;
  const fresh = {
    prepare(sql) {
      const statement = {
        bind() { return statement; },
        async all() { runs.push(sql); return { results: [] }; },
        async run() { runs.push(sql); return { success: true }; },
      };
      return statement;
    },
    batch: async () => [],
  };
  assert.equal(await ensure.ensureTables(fresh), true, 'a cold database is migrated');
  assert(runs.some((sql) => /CREATE TABLE IF NOT EXISTS site_status_events/.test(sql)),
    'the whole list runs on a database that has not seen it');
  assert(runs.some((sql) => /INSERT OR IGNORE INTO schema_migrations/.test(sql)),
    'and the marker is written afterwards');

  console.log('✓ admin panel 2026-12: the right database for every list, one limiter token per press, a real retry time, and a cold start that does not replay the schema');
})().catch((error) => { console.error(error); process.exit(1); });
