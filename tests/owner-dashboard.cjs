'use strict';
// `/owner/dashboard` — the one request that replaced five.
//
// The owner's console used to ask for four lists and a health probe the moment he
// signed in. The Worker limits admin requests to ten a minute per address, so a
// busy evening ended in 429 and the page said «আবার চেষ্টা হয়েছে; একটু পরে আবার
// করুন» on screens where nothing was actually wrong. This file holds the summary
// route to the same promises as the routes it reads:
//
//   1. no password, wrong password, no address: refused, and nothing read;
//   2. the same limiter as every other owner route — a missing binding refuses;
//   3. it answers all four sections plus the counts, and never writes;
//   4. a 429 carries Retry-After, so the page can wait instead of giving up.
const assert = require('node:assert/strict');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const moduleUrl = require('node:url').pathToFileURL(path.join(root, 'ai-worker/owner-dashboard.mjs')).href;
const origin = 'https://ebrahim-ead.github.io';

// A tiny D1: enough to answer the three SELECTs this route makes.
//
// `only` is the set of tables this *database* actually holds, because the
// production deployment has three of them: comments and the owner's articles in
// `dawahx_comments`, questions in `dawahx_questions`, submitted writings in
// `dawahx_writings`. A fake that answered every table from one binding is what
// let the real bug — the dashboard reading questions and submissions from the
// comments database, where they do not exist — pass this file for months.
function makeD1(only) {
  const holds = only ? new Set(only) : null;
  const tables = {
    comments: [{ id: 1, name: 'পাঠক', body: 'মন্তব্য', article: 'a', created_at: 1764000000, status: 'pending' }],
    questions: [{
      id: 2, name: 'প্রশ্নকর', contact: 'পাঠক@example.com', topic: 'নামাজ', religion: 'ইসলাম',
      question: 'প্রশ্ন?', answer: '', created_at: 1764000000, answered_at: 0, status: 'pending',
    }],
    submissions: [{ id: 3, name: 'লেখক', title: 'শিরোনাম', body: 'লেখা', created_at: 1764000000, status: 'pending' }],
    own_articles: [
      { id: 4, title: 'খসড়া', kind: '', excerpt: '', source_url: '', body: 'লেখা', created_at: 1764000000, updated_at: 1764000000, publish_at: 0, status: 'draft' },
    ],
    own_events: [],
  };
  const writes = [];
  return {
    writes,
    prepare(sql) {
      const statement = {
        sql,
        bind(...values) { statement.values = values; return statement; },
        async all() {
          const from = /FROM (\w+)/.exec(sql);
          const table = from ? from[1] : '';
          // A table this database does not hold is an error, exactly as D1 answers
          // it — and the route turns that into an empty list, which is why the
          // wrong binding showed «এখনো কিছু নেই» instead of a failure.
          if (holds && table && !holds.has(table)) {
            throw new Error('D1_ERROR: no such table: ' + table);
          }
          if (/COUNT\(\*\)/.test(sql)) {
            const status = statement.values && statement.values[0];
            const list = tables[table] || [];
            return { results: [{ n: list.filter((row) => row.status === status).length }] };
          }
          if (/FROM comments/.test(sql)) return { results: tables.comments };
          if (/FROM questions/.test(sql)) return { results: tables.questions };
          if (/FROM submissions/.test(sql)) return { results: tables.submissions };
          if (/FROM own_articles/.test(sql)) return { results: tables.own_articles };
          if (/FROM own_events/.test(sql)) return { results: tables.own_events };
          return { results: [] };
        },
        async run() {
          writes.push(sql);
          return { success: true };
        },
      };
      return statement;
    },
  };
}

const request = (body, headers = {}, url = 'https://worker.test/owner/dashboard') => new Request(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

(async () => {
  const { ownerDashboard } = await import(moduleUrl);
  // The deployment's real shape: three databases, not one.
  const env = () => ({
    ADMIN_PASSWORD: 'owner-secret',
    ADMIN_LIMITER: { limit: async () => ({ success: true }) },
    COMMENTS: makeD1(['comments', 'own_articles', 'own_events', 'owner_notes', 'schema_migrations']),
    QUESTIONS: makeD1(['questions', 'owner_notes', 'schema_migrations']),
    WRITINGS: makeD1(['submissions', 'schema_migrations']),
  });

  // --- 1. the door ----------------------------------------------------------
  assert.equal((await ownerDashboard(request({ password: 'nope' }), env(), origin)).status, 401, 'a wrong secret is refused');
  assert.equal((await ownerDashboard(request({}), env(), origin)).status, 401, 'no secret is refused');
  assert.equal((await ownerDashboard(request({ password: 'owner-secret' }), { ...env(), ADMIN_PASSWORD: '' }, origin)).status, 503,
    'a Worker with no secret configured answers nothing');
  assert.equal((await ownerDashboard(request({ password: 'owner-secret' }, { 'CF-Connecting-IP': '' }), env(), origin)).status, 403,
    'no address, no answer: the limiter needs one');
  assert.equal((await ownerDashboard(request({ password: 'owner-secret' }), { ...env(), COMMENTS: undefined }, origin)).status, 503,
    'no database, no answer');
  assert.equal((await ownerDashboard(request({ password: 'owner-secret' }), { ...env(), ADMIN_LIMITER: undefined }, origin)).status, 429,
    'a missing limiter refuses, as on every other owner route');
  assert.equal((await ownerDashboard(request({ password: 'owner-secret' }), { ...env(), ADMIN_LIMITER: { limit: async () => ({ success: false }) } }, origin)).status, 429,
    'a spent limit refuses');

  const limited = await ownerDashboard(request({ password: 'owner-secret' }), { ...env(), ADMIN_LIMITER: { limit: async () => ({ success: false }) } }, origin);
  assert.equal(limited.headers.get('retry-after'), '60', 'and says how long to wait');
  assert.equal((await limited.json()).retry_after, 60, 'in the body as well, for a page that cannot read headers');

  // --- 2. one call, four sections ------------------------------------------
  const database = makeD1(['comments', 'own_articles', 'own_events', 'owner_notes', 'schema_migrations']);
  const response = await ownerDashboard(request({ password: 'owner-secret' }), { ...env(), COMMENTS: database }, origin);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.comments.length, 1, 'pending comments arrive');
  assert.equal(body.questions.length, 1, 'pending questions arrive');
  assert.equal(body.submissions.length, 1, 'pending writings arrive');
  assert.equal(body.articles.length, 1, 'the owner’s articles arrive');
  assert.equal(body.articles[0].status, 'draft');
  assert.equal(body.counts.comments, 1);
  assert.equal(body.counts.questions, 1);
  assert.equal(body.counts.writings, 1);
  assert.equal(body.counts.drafts, 1, 'the rail counts the drafts, not every article');
  assert.equal(database.writes.length, 0, 'reading the console writes nothing');

  // The queue numbers are counted, not taken from the visible list: a filter must
  // never make the «today» strip say zero.
  assert.equal(body.counts.pending.comments, 1, 'the pending comment is counted');
  assert.equal(body.counts.pending.questions, 1);
  assert.equal(body.counts.pending.writings, 1);
  assert.equal(body.counts.pending.drafts, 1);
  assert.equal(body.counts.published, 0);
  assert.equal(body.shown.comments, 'pending', 'and the page is told which filter it is showing');

  // A filter is honoured, and a nonsense filter falls back instead of failing.
  const filtered = await (await ownerDashboard(request({ password: 'owner-secret', comments: 'approved' }),
    { ...env(), COMMENTS: makeD1(['comments', 'own_articles', 'own_events', 'owner_notes', 'schema_migrations']) }, origin)).json();
  assert.equal(filtered.shown.comments, 'approved', 'a real filter is used');
  assert.equal(filtered.counts.pending.comments, 1, 'while the queue count stays true');
  const nonsense = await (await ownerDashboard(request({ password: 'owner-secret', comments: 'DROP TABLE' }),
    { ...env(), COMMENTS: makeD1(['comments', 'own_articles', 'own_events', 'owner_notes', 'schema_migrations']) }, origin)).json();
  assert.equal(nonsense.shown.comments, 'pending', 'an unknown filter is refused, not run');

  // The shapes match the routes this replaced, so the page needs no second shape.
  assert.deepEqual(Object.keys(body.comments[0]).sort(),
    ['article', 'body', 'created_at', 'id', 'name', 'status'], 'a comment row is the same shape as the review list');
  // A question row carries what the panel prints: the reply address, the topic and
  // religion it was filed under, and when it was answered. Without them the panel
  // said «যোগাযোগ দেওয়া হয়নি» about a reader who had left one.
  // Plus `note`/`note_at` (the owner's private note) and `similar` (the earlier
  // questions that look like this one), so a card paints complete first time.
  assert.deepEqual(Object.keys(body.questions[0]).sort(),
    ['answer', 'answered_at', 'contact', 'created_at', 'id', 'name', 'note', 'note_at', 'question', 'religion', 'similar', 'status', 'topic'],
    'so is a question row, with the fields the panel shows');
  assert(typeof body.counts.pending.oldestQuestion === 'number',
    'and the age of the oldest unanswered question, for the daily strip');
  assert.deepEqual(Object.keys(body.submissions[0]).sort(),
    ['body', 'created_at', 'id', 'name', 'status', 'title'], 'and a submitted writing');

  // --- 2b. the backup asks for everything, and only when asked --------------
  // The console can download the rows on screen as CSV; that is a working file.
  // A backup has to be all of it, or it is not a backup: every table, every
  // status, no page. Asking is one flag, and the flag is not free — it reads seven
  // tables, so a dashboard load that did not ask must not pay for it.
  assert.equal(body.backup, undefined, 'a normal dashboard carries no backup');
  const backupDb = makeD1(['comments', 'own_articles', 'own_events', 'owner_notes', 'schema_migrations']);
  const backupAnswer = await ownerDashboard(request({ password: 'owner-secret', backup: true }),
    { ...env(), COMMENTS: backupDb }, origin);
  assert.equal(backupAnswer.status, 200);
  const withBackup = await backupAnswer.json();
  const backup = withBackup.backup;
  assert.equal(backup.format, 'dawahx-backup', 'the file says what it is');
  assert.equal(backup.version, 1);
  assert(/^\d{4}-\d{2}-\d{2}T/.test(backup.taken_at), 'and when it was taken');
  assert.deepEqual(Object.keys(backup.tables).sort(),
    ['comments', 'own_article_versions', 'own_articles', 'own_events', 'owner_log', 'owner_notes',
      'owner_unsubscribed', 'questions', 'submissions', 'suggestions', 'videos'],
    'every table the panel writes to is in it');
  assert.equal(backup.counts.comments, 1, 'with the count of each');
  assert.equal(backup.counts.questions, 1);
  assert.equal(backup.counts.submissions, 1);
  assert.equal(backup.counts.own_articles, 1);
  assert.equal(backup.tables.questions[0].answer, '', 'and the rows themselves, undeleted and unfiltered');
  assert.equal(backupDb.writes.length, 0, 'a backup reads; it never writes');
  // The first page still arrives beside the backup, so one press gives the owner
  // both the file and a working page.
  assert.equal(withBackup.comments.length, 1, 'the dashboard itself still answers');

  // --- 3. the route exists in the deployed Worker ---------------------------
  const fs = require('node:fs');
  const worker = fs.readFileSync(path.join(root, 'ai-worker/worker.mjs'), 'utf8');
  assert(/owner\/dashboard/.test(worker), 'the Worker advertises the route in /version');
  assert(/path==='\/owner\/dashboard'\)return ownerDashboard/.test(worker), 'and dispatches it');

  console.log('owner dashboard: one guarded call answers four sections, writes nothing, and says how long a limit lasts');
})().catch((error) => { console.error(error); process.exit(1); });
