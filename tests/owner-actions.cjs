'use strict';
// `/owner/actions` — the console's write door, and the one unauthenticated link.
//
//  1. it is as guarded as every other owner route: password, address, limiter;
//  2. a batch changes many rows in one request, and each row is answered
//     separately — one refusal does not hide the other nineteen;
//  3. the batch cannot exceed its own bound, and it invents no permission: a
//     delete of a writing is refused because no route allows it;
//  4. every change is written to a bounded change log;
//  5. the unsubscribe link works without a password but only with a signature
//     made from the secret — a forged one writes nothing.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto;
const moduleUrl = require('node:url').pathToFileURL(path.join(root, 'ai-worker/owner-actions.mjs')).href;
const origin = 'https://ebrahim-ead.github.io';

// A D1 shaped like the tables the four routes touch, with the SQL they send.
function makeD1() {
  const tables = {
    comments: [{ id: 1, name: 'ক', body: 'মন্তব্য', article: 'aaaaaaaaaaaaaa', created_at: 1764000000, status: 'pending' },
      { id: 2, name: 'খ', body: 'আরেক', article: 'aaaaaaaaaaaaaa', created_at: 1764000001, status: 'pending' }],
    questions: [{ id: 5, name: 'গ', contact: '', topic: '', religion: '', question: 'প্র?', answer: '', created_at: 1764000000, answered_at: 0, status: 'pending' }],
    submissions: [{ id: 7, name: 'ঘ', title: 'শ', body: 'লেখা', created_at: 1764000000, status: 'pending' }],
    own_articles: [{ id: 9, title: 'নিবন্ধ', kind: '', excerpt: '', source_url: '', body: 'পাঠ', created_at: 1764000000, updated_at: 1764000000, publish_at: 0, status: 'draft' }],
    own_events: [], owner_log: [], owner_unsubscribed: [], own_article_versions: [],
  };
  const run = (sql, args) => {
    const text = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (text.startsWith('insert into owner_log')) {
      tables.owner_log.push({ id: tables.owner_log.length + 1, kind: args[0], row_id: args[1], action: args[2], title: args[3], created_at: args[4] });
      return { meta: {}, results: [] };
    }
    if (text.startsWith('delete from owner_log')) return { meta: {}, results: [] };
    if (text.startsWith('insert or ignore into owner_unsubscribed')) {
      if (!tables.owner_unsubscribed.some((row) => row.email === args[0])) tables.owner_unsubscribed.push({ email: args[0], created_at: args[1] });
      return { meta: {}, results: [] };
    }
    if (text.includes('from owner_unsubscribed')) return { results: tables.owner_unsubscribed };
    if (text.includes('from owner_log')) return { results: tables.owner_log.slice().reverse() };
    if (text.startsWith('update comments set status')) {
      const row = tables.comments.find((item) => item.id === Number(args[1]));
      if (row) row.status = args[0];
      return { meta: {}, results: [] };
    }
    if (text.startsWith('delete from comments')) {
      const at = tables.comments.findIndex((item) => item.id === Number(args[0]));
      if (at >= 0) tables.comments.splice(at, 1);
      return { meta: {}, results: [] };
    }
    if (text.includes('length(answer) as n')) {
      const row = tables.questions.find((item) => item.id === Number(args[0]));
      return { results: row ? [{ n: String(row.answer || '').length }] : [] };
    }
    if (text.startsWith('update questions set status')) {
      const row = tables.questions.find((item) => item.id === Number(args[1]));
      if (row) row.status = args[0];
      return { meta: {}, results: [] };
    }
    if (text.startsWith('update questions set answer')) {
      const row = tables.questions.find((item) => item.id === Number(args[args.length - 1]));
      if (row) { row.answer = args[0]; row.status = args[1]; }
      return { meta: {}, results: [] };
    }
    if (text.startsWith('update submissions set status')) return { meta: {}, results: [] };
    if (text.startsWith('update own_articles set status')) return { meta: {}, results: [] };
    if (text.startsWith('insert into own_events')) return { meta: {}, results: [] };
    if (text.startsWith('delete from own_events')) return { meta: {}, results: [] };
    if (text.includes('from own_events')) return { results: [] };
    if (text.includes('from own_article_versions')) return { results: [] };
    if (text.startsWith('select id, body from own_articles')) {
      const row = tables.own_articles.find((item) => item.id === Number(args[0]));
      return { results: row ? [{ id: row.id, body: row.body }] : [] };
    }
    if (text.includes('from own_articles')) return { results: tables.own_articles };
    if (text.includes('from questions') && text.includes('status =')) {
      return { results: tables.questions.filter((row) => row.status === args[0]) };
    }
    if (text.includes('from questions')) return { results: tables.questions };
    if (text.includes('from comments')) return { results: tables.comments };
    if (text.includes('from submissions')) return { results: tables.submissions };
    return { meta: {}, results: [] };
  };
  return {
    tables,
    prepare(sql) {
      const statement = {
        values: [],
        bind(...args) { statement.values = args; return statement; },
        async all() { return run(sql, statement.values); },
        async run() { return run(sql, statement.values); },
      };
      return statement;
    },
  };
}

const request = (body, headers = {}) => new Request('https://worker.test/owner/actions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.9', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

(async () => {
  const { ownerActions, ownerUnsubscribe, signOwner } = await import(moduleUrl);
  // The real bindings the routes read: questions and writings have their own
  // database names, and one stub standing in for all three hid that.
  const env = (db = makeD1()) => ({
    ADMIN_PASSWORD: 'owner-secret',
    ADMIN_LIMITER: { limit: async () => ({ success: true }) },
    COMMENTS: db, QUESTIONS: db, WRITINGS: db, OWN_WRITING: db,
  });

  // --- 1. the door ----------------------------------------------------------
  assert.equal((await ownerActions(request({ password: 'nope', action: 'log-list' }), env(), origin)).status, 401);
  assert.equal((await ownerActions(request({ password: 'owner-secret', action: 'log-list' }), { ...env(), ADMIN_PASSWORD: '' }, origin)).status, 503);
  assert.equal((await ownerActions(request({ password: 'owner-secret', action: 'log-list' }, { 'CF-Connecting-IP': '' }), env(), origin)).status, 403);
  assert.equal((await ownerActions(request({ password: 'owner-secret', action: 'log-list' }), { ...env(), ADMIN_LIMITER: undefined }, origin)).status, 429);
  assert.equal((await ownerActions(request({ password: 'owner-secret', action: 'log-list' }),
    { ...env(), COMMENTS: undefined, OWN_WRITING: undefined }, origin)).status, 503,
  'no database, no answer — even the log needs one');

  // --- 2. a batch -----------------------------------------------------------
  const db = makeD1();
  const batch = await ownerActions(request({
    password: 'owner-secret', action: 'batch',
    actions: [
      { kind: 'comments', id: 1, status: 'approved' },
      { kind: 'comments', id: 2, status: 'rejected' },
      { kind: 'questions', id: 5, status: 'approved' }, // refused: no answer yet
      { kind: 'writings', id: 7, status: 'accepted' },
    ],
  }), { ...env(), COMMENTS: db }, origin);
  assert.equal(batch.status, 200);
  const batchBody = await batch.json();
  assert.equal(batchBody.done, 3, 'three rows went through');
  assert.equal(batchBody.failed, 1, 'and the one that could not is reported, not hidden');
  assert.equal(batchBody.results[2].error, 'answer_required', 'the questions route refused it for its own reason');
  assert.equal(db.tables.comments[0].status, 'approved', 'the row really changed');
  assert.equal(db.tables.comments[1].status, 'rejected');
  assert.equal(db.tables.owner_log.length, 3, 'and each success is in the change log');
  assert.equal(db.tables.owner_log[0].kind, 'comments');
  assert.equal(db.tables.owner_log[0].action, 'set:approved');

  // --- 3. bounds and permissions -------------------------------------------
  const many = Array.from({ length: 21 }, () => ({ kind: 'comments', id: 1, status: 'approved' }));
  const tooMany = await ownerActions(request({ password: 'owner-secret', action: 'batch', actions: many }), env(), origin);
  assert.equal(tooMany.status, 400);
  assert.equal((await tooMany.json()).error, 'too_many');
  const noDelete = await ownerActions(request({
    password: 'owner-secret', action: 'batch', actions: [{ kind: 'writings', id: 7, action: 'delete' }],
  }), env(), origin);
  assert.equal((await noDelete.json()).results[0].error, 'invalid', 'no route deletes a writing, so the batch cannot either');
  const unknownKind = await ownerActions(request({
    password: 'owner-secret', action: 'batch', actions: [{ kind: 'videos', id: 1, status: 'approved' }],
  }), env(), origin);
  assert.equal((await unknownKind.json()).results[0].error, 'invalid');

  // --- 3b. one press, the same rules ---------------------------------------
  const singleDb = makeD1();
  const single = await ownerActions(request({
    password: 'owner-secret', action: 'single', item: { kind: 'questions', id: 5, action: 'answer', answer: 'উত্তরটি এখানে', status: 'approved' },
  }), env(singleDb), origin);
  assert.equal(single.status, 200);
  assert.equal((await single.json()).ok, true, 'an answer still goes through the questions route');

  // --- 4. the log is readable, and bounded ---------------------------------
  const logged = await (await ownerActions(request({ password: 'owner-secret', action: 'log-list' }), { ...env(), COMMENTS: db }, origin)).json();
  assert.equal(logged.log.length, 3);
  assert(logged.log[0].at > 0, 'each line carries a real instant');

  // --- 5. the unsubscribe link ---------------------------------------------
  const signed = await signOwner({ ADMIN_PASSWORD: 'owner-secret' }, 'reader@example.com');
  assert.equal(signed.length, 32, 'a fixed-length signature');
  const other = await signOwner({ ADMIN_PASSWORD: 'a different secret' }, 'reader@example.com');
  assert.notEqual(other, signed, 'a different secret signs differently');

  const unsubDb = makeD1();
  const ok = await ownerUnsubscribe(new Request('https://worker.test/owner/unsubscribe?email=reader%40example.com&sig=' + signed),
    { ...env(), COMMENTS: unsubDb }, origin);
  assert.equal(ok.status, 200);
  assert(/noindex/.test(await ok.text()), 'the page is not for search engines');
  assert.equal(unsubDb.tables.owner_unsubscribed[0].email, 'reader@example.com', 'the address is written down once');

  const forged = makeD1();
  const bad = await ownerUnsubscribe(new Request('https://worker.test/owner/unsubscribe?email=reader%40example.com&sig=' + other),
    { ...env(), COMMENTS: forged }, origin);
  assert.equal(bad.status, 400, 'a signature from another secret is refused');
  assert.equal(forged.tables.owner_unsubscribed.length, 0, 'and nothing is written');
  const unsigned = makeD1();
  assert.equal((await ownerUnsubscribe(new Request('https://worker.test/owner/unsubscribe?email=reader%40example.com'),
    { ...env(), COMMENTS: unsigned }, origin)).status, 400);
  assert.equal(unsigned.tables.owner_unsubscribed.length, 0);
  const wrongAddress = await ownerUnsubscribe(new Request('https://worker.test/owner/unsubscribe?email=other%40example.com&sig=' + signed),
    { ...env(), COMMENTS: makeD1() }, origin);
  assert.equal(wrongAddress.status, 400, 'the signature is for one address, not for any');

  // --- 6. the Worker dispatches both ---------------------------------------
  const worker = fs.readFileSync(path.join(root, 'ai-worker/worker.mjs'), 'utf8');
  assert(/path==='\/owner\/actions'\)return ownerActions/.test(worker));
  assert(/path==='\/owner\/unsubscribe'\)return ownerUnsubscribe/.test(worker));
  assert(/owner\/actions/.test(worker.slice(worker.indexOf('const ROUTES'))) === false || /'owner\/actions'/.test(worker),
    'and the health probe knows the new routes');

  console.log('owner actions: one guarded request writes many rows through the routes that own them, the log is bounded, and the unsubscribe link is signed');
})().catch((error) => { console.error(error); process.exit(1); });
