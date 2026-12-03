'use strict';
// «আগের সংস্করণ দেখুন» — the text an article had before the last save.
//
// Publishing overwrites an article in place, so the version that was there before
// an edit existed nowhere afterwards; one wrong paste and the old body was gone.
// This file holds the promises of the fix:
//
//   1. every edit copies the text it is about to replace into
//      own_article_versions, under the same article id;
//   2. saving the identical text again does not add a version (a publish, a
//      withdraw, a publish must not bury the one text that differed);
//   3. `action: 'versions'` answers the kept versions, newest first, and needs the
//      same password and limiter as every other owner action;
//   4. the list is bounded — a long-lived article cannot fill the database;
//   5. the console shows them under the row, and taking one into the editor is a
//      save like any other.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto;

// A database shaped like the four tables the editor touches, with the SQL it
// actually sends: the module's own statements decide how this behaves.
function makeD1(seed) {
  const articles = seed.map((row) => ({ ...row }));
  const versions = [];
  let nextId = Math.max(0, ...articles.map((row) => row.id)) + 1;
  // AUTOINCREMENT, like D1: an id is never reused after a row is dropped.
  let nextVersionId = 1;
  const run = (sql, args) => {
    const text = sql.replace(/\s+/g, ' ').trim().toLowerCase();
    if (text.startsWith('insert into own_articles')) {
      const [title, kind, excerpt, body, source_url, created_at, updated_at, publish_at, status] = args;
      const row = { id: nextId++, title, kind, excerpt, body, source_url, created_at, updated_at, publish_at, status };
      articles.push(row);
      return { meta: { last_row_id: row.id }, results: [] };
    }
    if (text.startsWith('update own_articles set title')) {
      const [title, kind, excerpt, body, source_url, updated_at, publish_at, status, id] = args;
      const row = articles.find((item) => item.id === Number(id));
      if (row) Object.assign(row, { title, kind, excerpt, body, source_url, updated_at, publish_at, status });
      return { meta: {}, results: [] };
    }
    if (text.startsWith('update own_articles set status')) {
      const [status, updated_at, published, stamp, clear, id] = args;
      const row = articles.find((item) => item.id === Number(id));
      if (row) {
        row.status = status;
        row.updated_at = updated_at;
        if (published === 'published' && row.publish_at > stamp && clear === 1) row.publish_at = 0;
      }
      return { meta: {}, results: [] };
    }
    if (text.startsWith('insert into own_article_versions')) {
      const [article_id, title, body, status, created_at] = args;
      versions.push({ id: nextVersionId++, article_id: Number(article_id), title, body, status, created_at });
      return { meta: {}, results: [] };
    }
    if (text.startsWith('delete from own_article_versions')) {
      // "keep the newest N per article": the two ids and the limit are bound.
      const id = Number(args[0]);
      const keep = Number(args[2]);
      const mine = versions.filter((row) => row.article_id === id).sort((a, b) => b.id - a.id);
      for (const gone of mine.slice(keep)) versions.splice(versions.indexOf(gone), 1);
      return { meta: {}, results: [] };
    }
    if (text.includes('select title, body from own_article_versions')) {
      const mine = versions.filter((row) => row.article_id === Number(args[0])).sort((a, b) => b.id - a.id);
      return { results: mine.slice(0, 1) };
    }
    if (text.includes('from own_article_versions')) {
      const mine = versions.filter((row) => row.article_id === Number(args[0])).sort((a, b) => b.id - a.id);
      return { results: mine.slice(0, Number(args[1]) || 20) };
    }
    if (text.startsWith('insert into own_events')) return { meta: {}, results: [] };
    if (text.startsWith('delete from own_events')) return { meta: {}, results: [] };
    if (text.includes('from own_events')) return { results: [] };
    if (text.startsWith('select id, updated_at from own_articles')) {
      const row = articles.find((item) => item.id === Number(args[0]));
      return { results: row ? [{ id: row.id, updated_at: row.updated_at }] : [] };
    }
    if (text.startsWith('select title, body, status from own_articles')) {
      const row = articles.find((item) => item.id === Number(args[0]));
      return { results: row ? [{ title: row.title, body: row.body, status: row.status }] : [] };
    }
    if (text.startsWith('select id, body from own_articles')) {
      const row = articles.find((item) => item.id === Number(args[0]));
      return { results: row ? [{ id: row.id, body: row.body }] : [] };
    }
    if (text.includes('from own_articles')) return { results: articles.slice() };
    throw new Error('unhandled SQL: ' + sql);
  };
  return {
    articles,
    versions,
    // A statement runs immediately for `run()`, and is awaited for `all()`.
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

const row = (over) => ({
  id: 1, title: 'মূল শিরোনাম', kind: 'নিজস্ব প্রবন্ধ', excerpt: 'সংক্ষিপ্ত', body: 'মূল পাঠ',
  source_url: '', created_at: 1700000000, updated_at: 1700000000, publish_at: 0, status: 'published', ...over,
});

(async () => {
  const { reviewOwnArticles } = await import('../ai-worker/own-articles.mjs');
  const origin = 'https://ebrahim-ead.github.io';
  const env = (db) => ({ OWN_WRITING: db, ADMIN_PASSWORD: 'owner-only', ADMIN_LIMITER: { limit: async () => ({ success: true }) } });
  const post = (body, extra = {}) => new Request('https://worker.test/admin/own', {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/json', ...extra },
    body: JSON.stringify(body),
  });

  // --- 1. an edit keeps what it replaced -----------------------------------
  const db = makeD1([row({ id: 1 })]);
  let response = await reviewOwnArticles(post({
    password: 'owner-only', action: 'save', id: 1, title: 'নতুন শিরোনাম', body: 'নতুন পাঠ', status: 'published',
  }), env(db), origin);
  assert.equal(response.status, 200);
  assert.equal(db.versions.length, 1, 'the replaced text is kept');
  assert.equal(db.versions[0].title, 'মূল শিরোনাম', 'with the title it had');
  assert.equal(db.versions[0].body, 'মূল পাঠ', 'and the body it had');
  assert.equal(db.versions[0].article_id, 1, 'under its own article');
  assert.equal(db.versions[0].status, 'published', 'and the state it was in');
  assert.equal(db.articles[0].body, 'নতুন পাঠ', 'while the article itself carries the new text');

  // --- 2. the same text saved twice is not a version -----------------------
  const before = db.versions.length;
  await reviewOwnArticles(post({ password: 'owner-only', action: 'set', id: 1, status: 'draft' }), env(db), origin);
  response = await reviewOwnArticles(post({
    password: 'owner-only', action: 'save', id: 1, title: 'নতুন শিরোনাম', body: 'নতুন পাঠ', status: 'published',
  }), env(db), origin);
  assert.equal(response.status, 200);
  assert.equal(db.versions.length, before, 'saving the identical text adds nothing');
  // …while a real change does.
  await reviewOwnArticles(post({
    password: 'owner-only', action: 'save', id: 1, title: 'তৃতীয় শিরোনাম', body: 'তৃতীয় পাঠ', status: 'published',
  }), env(db), origin);
  assert.equal(db.versions.length, before + 1, 'a different text is a version');

  // --- 3. reading them back -------------------------------------------------
  response = await reviewOwnArticles(post({ password: 'owner-only', action: 'versions', id: 1 }), env(db), origin);
  assert.equal(response.status, 200);
  const answer = await response.json();
  assert(Array.isArray(answer.versions));
  assert.equal(answer.versions.length, 2, 'both kept versions come back');
  assert.equal(answer.versions[0].body, 'নতুন পাঠ', 'newest first — it is the text replaced last');
  assert.equal(answer.versions[1].body, 'মূল পাঠ', 'then the one before it');
  assert(answer.versions[0].at > 0, 'each carries the instant it was replaced');
  assert.equal((await reviewOwnArticles(post({ password: 'wrong', action: 'versions', id: 1 }), env(db), origin)).status, 401,
    'the history is as private as the editor');
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'versions', id: 0 }), env(db), origin)).status, 400);
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'versions', id: 1 }),
    { ...env(db), ADMIN_LIMITER: { limit: async () => ({ success: false }) } }, origin)).status, 429,
    'and it pays the same limiter');
  const empty = await (await reviewOwnArticles(post({ password: 'owner-only', action: 'versions', id: 1 }), env(makeD1([row({})])), origin)).json();
  assert.deepEqual(empty.versions, [], 'an article that was never edited has no versions, and that is not an error');

  // --- 4. bounded ------------------------------------------------------------
  const long = makeD1([row({ id: 1 })]);
  for (let i = 0; i < 30; i += 1) {
    await reviewOwnArticles(post({
      password: 'owner-only', action: 'save', id: 1, title: 'শিরোনাম ' + i, body: 'পাঠ ' + i, status: 'published',
    }), env(long), origin);
  }
  await new Promise((resolve) => setTimeout(resolve, 5));
  const kept = await (await reviewOwnArticles(post({ password: 'owner-only', action: 'versions', id: 1 }), env(long), origin)).json();
  assert.equal(kept.versions.length, 20, 'only the newest twenty versions are kept');
  assert.equal(long.versions.length, 20, 'and the rest were dropped from the table');
  assert.equal(kept.versions[0].body, 'পাঠ 28', 'the newest kept version is the one replaced last');

  // --- 5. the button is on the page and does not re-fetch on its own --------
  const admin = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  assert(/action: 'versions'/.test(admin), 'the console asks for the versions');
  assert(/আগের সংস্করণ/.test(admin), 'the button says «আগের সংস্করণ»');
  assert(/এই সংস্করণটি এডিটরে নিন/.test(admin), 'and taking one into the editor is offered, not done');
  assert(/ad-own-versions-panel/.test(html), 'the panel has styles');
  // Nothing is restored silently: the text goes into the editor and waits there.
  assert(/ownBody\.value = version\.body/.test(admin) && /«প্রকাশ করুন»/.test(admin),
    'the old text lands in the editor unsaved');

  console.log('article versions: every edit keeps the text it replaced, identical saves are not versions, the history is bounded, private, and shown on demand');
})().catch((error) => { console.error(error); process.exit(1); });
