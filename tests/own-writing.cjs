'use strict';
// «নিজের লেখা» is no longer locked: readers get the published articles without a
// password, and the owner writes them from admin.html. This test runs the real
// route module against a small in-memory D1 so the rules that matter — drafts
// never leak, dates hold an article back, an empty password never writes, a
// wrong password is refused — are checked against the shipped code.
const assert = require('node:assert/strict');
const fs = require('node:fs');

// --- a tiny D1 that understands only the statements this module issues -----
function makeD1(seed = []) {
  const articles = seed.map((row) => ({ ...row }));
  const events = [];
  let nextId = articles.reduce((max, row) => Math.max(max, row.id), 0) + 1;

  const lower = (sql) => sql.replace(/\s+/g, ' ').trim().toLowerCase();

  function run(sql, args) {
    const text = lower(sql);
    if (text.startsWith('insert into own_articles')) {
      const [title, kind, excerpt, body, source_url, created_at, updated_at, publish_at, status] = args;
      const row = { id: nextId++, title, kind, excerpt, body, source_url, created_at, updated_at, publish_at, status };
      articles.push(row);
      return { meta: { last_row_id: row.id }, results: [] };
    }
    // "update own_articles set title = ?" comes before the status-only update.
    if (text.startsWith('update own_articles set title')) {
      const [title, kind, excerpt, body, source_url, updated_at, publish_at, status, id] = args;
      const row = articles.find((item) => item.id === Number(id));
      if (row) Object.assign(row, { title, kind, excerpt, body, source_url, updated_at, publish_at, status });
      return { meta: {}, results: [] };
    }
    if (text.startsWith('update own_articles set status')) {
      const [status, updated_at, publishedWord, stamp, clearFlag, id] = args;
      const row = articles.find((item) => item.id === Number(id));
      if (row) {
        row.status = status;
        row.updated_at = updated_at;
        if (publishedWord === 'published' && row.publish_at > stamp && clearFlag === 1) row.publish_at = 0;
      }
      return { meta: {}, results: [] };
    }
    if (text.startsWith('delete from own_articles')) {
      const id = Number(args[0]);
      const at = articles.findIndex((item) => item.id === id);
      if (at >= 0) articles.splice(at, 1);
      return { meta: {}, results: [] };
    }
    if (text.startsWith('insert into own_events')) {
      events.push({ id: events.length + 1, article_id: args[0], action: args[1], created_at: args[2] });
      return { meta: {}, results: [] };
    }
    if (text.startsWith('delete from own_events')) return { meta: {}, results: [] };
    if (text.includes('from own_events')) {
      return { results: events.slice().reverse().slice(0, 20) };
    }
    if (text.includes('from own_articles')) {
      const byId = /where id = \?/.test(text);
      const wantsOne = byId;
      // The public single-row query also binds the clock, after the id.
      const nowSeconds = Number(/and \(publish_at/.test(text) ? args[1] : args[0]);
      const wantsPublishedOnly = text.includes("status = 'published'");
      let rows = articles.slice();
      if (wantsOne) rows = rows.filter((row) => row.id === Number(args[0]));
      if (wantsPublishedOnly) {
        rows = rows.filter((row) => row.status === 'published' && (!row.publish_at || row.publish_at <= nowSeconds));
      }
      const ordered = (row) => row.publish_at || row.created_at || 0;
      rows.sort((a, b) => ordered(b) - ordered(a) || b.id - a.id);
      if (wantsOne) return { results: rows };
      const limit = Number(args[args.length - 1]);
      return { results: rows.slice(0, Number.isFinite(limit) ? limit : 200) };
    }
    throw new Error('unhandled SQL: ' + sql);
  }

  return {
    prepare(sql) {
      return {
        bind(...args) {
          return { all: async () => run(sql, args), run: async () => run(sql, args) };
        },
      };
    },
    articles,
  };
}

const row = (over) => ({
  id: 1, title: 'একটি প্রকাশিত লেখা', kind: 'নিজস্ব প্রবন্ধ', excerpt: 'সংক্ষিপ্ত',
  body: '# শিরোনাম\n\nলেখা', source_url: '', created_at: 1700000000, updated_at: 1700000000,
  publish_at: 0, status: 'published', ...over,
});

(async () => {
  if (!globalThis.crypto) globalThis.crypto = require('node:crypto').webcrypto;
  const { publicOwnArticles, publicOwnArticle, reviewOwnArticles } = await import('../ai-worker/own-articles.mjs');
  const origin = 'https://ebrahim-ead.github.io';

  // --- the page itself is open ---------------------------------------------
  const html = fs.readFileSync('own-writing.html', 'utf8');
  const client = fs.readFileSync('own-writing.js', 'utf8');
  const markdown = fs.readFileSync('writing-markdown.js', 'utf8');
  assert(!html.includes('type="password"'), 'the reader page must not ask for a password any more');
  assert(!html.includes('own-gate'), 'the gate markup must be gone');
  assert(!/id="own-content"[^>]*hidden/.test(html), 'the collection must be visible without unlocking');
  assert.match(html, /id="own-list"/);
  assert.match(html, /writing-markdown\.js/);
  assert(!client.includes('localStorage'), 'nothing about the reader may be stored on the device');
  assert(!client.includes('password'), 'the reader must not know about a password at all');
  assert.match(client, /'\/own-articles'/);
  // Sanitising is structural: the renderer builds nodes and never injects HTML.
  for (const source of [markdown, client]) {
    // Comments may describe the rule; the code itself must obey it.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(code),
      'article text must never be inserted as HTML');
  }

  // --- the public list ------------------------------------------------------
  const db = makeD1([
    row({ id: 1, title: 'প্রকাশিত' }),
    row({ id: 2, title: 'খসড়া', status: 'draft' }),
    row({ id: 3, title: 'ভবিষ্যতে', publish_at: Math.floor(Date.now() / 1000) + 86400 }),
    row({ id: 4, title: 'সংরক্ষিত', status: 'archived' }),
  ]);
  const env = { OWN_WRITING: db };
  const get = (path) => new Request('https://worker.test' + path, { method: 'GET', headers: { Origin: origin } });

  let response = await publicOwnArticles(get('/own-articles'), env, origin);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const list = await response.json();
  assert.deepEqual(list.articles.map((item) => item.title), ['প্রকাশিত']);
  assert.equal(list.articles[0].status, undefined, 'the public list must not describe drafts or states');
  assert.equal(list.articles[0].body, '# শিরোনাম\n\nলেখা');

  assert.equal((await publicOwnArticles(get('/own-articles'), {}, origin)).status, 503, 'no database → no data');
  assert.equal((await publicOwnArticles(new Request('https://worker.test/own-articles', { method: 'POST' }), env, origin)).status, 405);
  assert.equal((await publicOwnArticles(new Request('https://worker.test/own-articles', { method: 'OPTIONS', headers: { Origin: origin } }), env, origin)).status, 204);

  // --- permalinks -----------------------------------------------------------
  assert.equal((await publicOwnArticle(get('/own-articles/1'), env, origin, '1')).status, 200);
  assert.equal((await publicOwnArticle(get('/own-articles/2'), env, origin, '2')).status, 404, 'a draft is not public');
  assert.equal((await publicOwnArticle(get('/own-articles/3'), env, origin, '3')).status, 404, 'a future article is not public yet');
  assert.equal((await publicOwnArticle(get('/own-articles/999'), env, origin, '999')).status, 404);
  assert.equal((await publicOwnArticle(get('/own-articles/abc'), env, origin, 'abc')).status, 404);

  // --- the owner's editor ---------------------------------------------------
  const adminEnv = () => ({ OWN_WRITING: makeD1([row({ id: 1 })]), ADMIN_PASSWORD: 'owner-only', ADMIN_LIMITER: { limit: async () => ({ success: true }) } });
  const post = (body, opts = {}) => new Request('https://worker.test/admin/own', {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/json', ...(opts.headers || {}) },
    body: JSON.stringify(body),
  });

  let e = adminEnv();
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'list' }), { ...e, ADMIN_PASSWORD: undefined }, origin)).status, 503, 'without a configured secret the editor stays shut');
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'list' }), { ...e, ADMIN_LIMITER: undefined }, origin)).status, 429, 'a missing limiter must not open the door');
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'list' }), { ...e, ADMIN_LIMITER: { limit: async () => ({ success: false }) } }, origin)).status, 429);
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'list' }, { headers: { 'CF-Connecting-IP': '' } }), e, origin)).status, 403);

  response = await reviewOwnArticles(post({ password: 'wrong', action: 'list' }), adminEnv(), origin);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert(!JSON.stringify(await response.json()).includes('owner-only'));

  e = adminEnv();
  response = await reviewOwnArticles(post({ password: 'owner-only', action: 'list' }), e, origin);
  assert.equal(response.status, 200);
  const owned = await response.json();
  assert.equal(owned.articles.length, 1);
  assert.equal(owned.articles[0].status, 'published');
  assert(Array.isArray(owned.events));

  // Creating: a new article starts as a draft and is invisible to readers…
  response = await reviewOwnArticles(post({
    password: 'owner-only', action: 'save', title: 'নতুন লেখা', kind: 'প্রবন্ধ',
    body: 'প্রথম অনুচ্ছেদ', source: 'javascript:alert(1)', status: 'draft',
  }), e, origin);
  assert.equal(response.status, 200);
  const created = await response.json();
  assert.equal(created.status, 'draft');
  assert(created.id > 0);
  const publicNow = await (await publicOwnArticles(get('/own-articles'), e, origin)).json();
  // Only the seeded article is public; the new draft is not.
  assert.equal(publicNow.articles.length, 1, 'a draft must never reach the reader');
  assert(!publicNow.articles.some((item) => item.title === 'নতুন লেখা'));
  assert.equal(e.OWN_WRITING.articles.find((item) => item.id === created.id).source_url, '', 'a non-http source is dropped');

  // …and publishing it makes it public at once.
  response = await reviewOwnArticles(post({ password: 'owner-only', action: 'set', id: created.id, status: 'published', clear_publish_at: true }), e, origin);
  assert.equal(response.status, 200);
  assert.equal((await (await publicOwnArticles(get('/own-articles'), e, origin)).json()).articles.length, 2);

  // …editing it keeps one row and bumps the revision.
  response = await reviewOwnArticles(post({
    password: 'owner-only', action: 'save', id: created.id, rev: created.updated_at,
    title: 'নতুন লেখা (সম্পাদিত)', body: 'দ্বিতীয় অনুচ্ছেদ', status: 'published',
  }), e, origin);
  assert.equal(response.status, 200);
  const edited = await response.json();
  assert(edited.updated_at >= created.updated_at);
  assert.equal(e.OWN_WRITING.articles.filter((item) => item.id === created.id).length, 1);

  // A stale revision is refused instead of overwriting a newer text.
  assert.equal((await reviewOwnArticles(post({
    password: 'owner-only', action: 'save', id: created.id, rev: created.updated_at - 1, title: 'পুরোনো', body: 'x', status: 'draft',
  }), e, origin)).status, 409);

  // Validation: no empty titles, no empty bodies, nothing unknown.
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'save', title: 'a', body: 'x' }), e, origin)).status, 400);
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'save', title: 'শিরোনাম', body: '   ' }), e, origin)).status, 400);
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'set', id: created.id, status: 'live' }), e, origin)).status, 400);
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'nonsense' }), e, origin)).status, 400);
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'set', id: 4242, status: 'draft' }), e, origin)).status, 404);

  // A future publication date holds the article back until its time.
  const later = Math.floor(Date.now() / 1000) + 3600;
  response = await reviewOwnArticles(post({ password: 'owner-only', action: 'save', title: 'আগামীকাল', body: 'পাঠ', status: 'published', publish_at: later }), e, origin);
  assert.equal(response.status, 200);
  assert.equal((await (await publicOwnArticles(get('/own-articles'), e, origin)).json()).articles.length, 2, 'a scheduled article stays hidden');

  // Deleting removes it from both sides.
  assert.equal((await reviewOwnArticles(post({ password: 'owner-only', action: 'delete', id: created.id }), e, origin)).status, 200);
  assert.equal(e.OWN_WRITING.articles.some((item) => item.id === created.id), false);

  // --- the worker routes the two audiences to the right handler -------------
  const { default: worker } = await import('../ai-worker/worker.mjs');
  const workerEnv = { ALLOWED_ORIGINS: origin, OWN_WRITING: makeD1([row({ id: 1 })]), ADMIN_PASSWORD: 'owner-only', ADMIN_LIMITER: { limit: async () => ({ success: true }) } };
  const workerGet = await worker.fetch(new Request('https://worker.test/own-articles', { headers: { Origin: origin } }), workerEnv);
  assert.equal(workerGet.status, 200, 'the reader list is reachable without any credential');
  assert.equal((await workerGet.json()).articles.length, 1);
  // The owner token lets the request past the origin gate, but it is not a
  // password: without the body secret the editor still refuses.
  const workerPost = await worker.fetch(new Request('https://worker.test/admin/own', {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/json', 'X-Dawahx-Token': encodeURIComponent('owner-only') },
    body: JSON.stringify({ action: 'list' }),
  }), workerEnv);
  assert.equal(workerPost.status, 401, 'the editor is not reachable without the owner secret');
  const foreign = await worker.fetch(new Request('https://worker.test/admin/own', {
    method: 'POST',
    headers: { Origin: 'https://attacker.example', 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'owner-only', action: 'list' }),
  }), workerEnv);
  assert.equal(foreign.status, 403, 'a foreign page cannot reach the editor at all');
  const workerPostOk = await worker.fetch(new Request('https://worker.test/admin/own', {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/json', 'X-Dawahx-Token': encodeURIComponent('owner-only') },
    body: JSON.stringify({ password: 'owner-only', action: 'list' }),
  }), workerEnv);
  assert.equal(workerPostOk.status, 200);

  console.log('Own writing: open reader, published-only data, owner editor (create/edit/publish/schedule/delete), refusals and worker routes pass.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
