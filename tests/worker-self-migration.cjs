'use strict';
// The owner never opens a terminal. So a deploy has to be enough: the first
// request that needs the videos / «নিজের লেখা» tables must create them.
//
// This runs the real Worker modules against a stubbed D1 database that starts
// empty and remembers which tables exist. If the code ever stops creating its
// own schema, the routes here start returning "no such table" and the test
// fails — which is exactly what would otherwise only show up in production,
// silently, as an empty list on the site.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const workerDir = path.join(root, 'ai-worker');

// A tiny D1 stand-in: it knows a set of table names, refuses a query that names
// a table it does not have, and learns a table from CREATE TABLE.
function makeDb() {
  const tables = new Set();
  const queries = [];
  const columns = new Set();
  const tableOf = (sql) => {
    const created = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([a-z_]+)/i.exec(sql);
    if (created) return { created: created[1] };
    // A view or a trigger is code the database stores and only checks when it
    // runs; the stub accepts it without interpreting the body.
    if (/^\s*CREATE\s+(?:TRIGGER|VIEW)\s+IF\s+NOT\s+EXISTS/i.test(sql)) return { ok: true };
    const altered = /ALTER\s+TABLE\s+([a-z_]+)\s+ADD\s+COLUMN\s+([a-z_]+)/i.exec(sql);
    if (altered) return { altered: altered[1], column: altered[2] };
    const used = /(?:FROM|INTO|UPDATE)\s+([a-z_]+)/i.exec(sql);
    return { used: used ? used[1] : '' };
  };
  const statement = (sql) => ({
    bind: () => statement(sql),
    all: async () => run(sql),
    run: async () => run(sql),
    first: async () => (await run(sql)).results[0] || null,
  });
  async function run(sql) {
    queries.push(sql);
    const { created, used, ok, altered, column } = tableOf(sql);
    if (created) { tables.add(created); return { results: [] }; }
    if (ok) return { results: [] };
    if (altered) {
      if (!tables.has(altered)) throw new Error(`D1_ERROR: no such table: ${altered}`);
      // "duplicate column" is the real database's answer to a migration run twice,
      // and the Worker ignores it — so the stub accepts it too.
      if (!columns.has(column)) columns.add(column);
      return { results: [] };
    }
    if (used && !tables.has(used)) throw new Error(`D1_ERROR: no such table: ${used}`);
    return { results: [] };
  }
  return {
    tables,
    queries,
    prepare: (sql) => statement(sql),
    batch: async (stmts) => Promise.all(stmts.map((s) => s.run())),
  };
}

// Enough of a Request for the real route code: JSON content type, and a body
// stream carrying the payload as the Worker would receive it.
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

(async () => {
  // 1. The module itself advertises every table it creates.
  const ensureMod = await import(pathToFileURL(path.join(workerDir, 'ensure-tables.mjs')).href);
  assert.deepEqual(
    ensureMod.TABLE_NAMES.slice().sort(),
    // `owner_notes` is the owner's private note on a question: a second table
    // rather than a new column, because every migration here is IF NOT EXISTS.
    // `site_status_events` is the closure's history (written by SQL triggers) and
    // `schema_migrations` says which migration ran: both arrive with the deploy.
    // `admin_logins` is «নিরাপত্তা»: the record of every knock on the owner's door.
    ['admin_logins', 'own_articles', 'own_events', 'owner_notes', 'schema_migrations',
      'site_status', 'site_status_events', 'suggestions', 'videos'],
    'ensure-tables must create exactly the tables the console writes to',
  );

  // 2. A cold database (no tables at all) must not break the public routes.
  const { publicOwnArticles } = await import(pathToFileURL(path.join(workerDir, 'own-articles.mjs')).href);
  const db = makeDb();
  const readResponse = await publicOwnArticles(
    request('GET'),
    { OWN_WRITING: db },
    'https://dawahx.example',
  );
  // The route used to answer 503 here; with the migration in place it answers
  // 200 and an empty list, and the tables now exist for everyone after it.
  assert.equal(readResponse.status, 200, 'a cold database must serve an empty list, not fail');
  for (const name of ensureMod.TABLE_NAMES) {
    assert.ok(db.tables.has(name), `the first read must create the ${name} table`);
  }

  // 3. The videos route does the same, and works through either binding name —
  //    COMMENTS and OWN_WRITING point at the same database, and a deployment
  //    that only sets one of them must still serve.
  const { publicVideos } = await import(pathToFileURL(path.join(workerDir, 'videos.mjs')).href);
  for (const binding of ['COMMENTS', 'OWN_WRITING']) {
    const fresh = makeDb();
    const response = await publicVideos(
      request('GET'),
      { [binding]: fresh },
      'https://dawahx.example',
    );
    assert.equal(response.status, 200, `the videos route must work with only ${binding} bound`);
    assert.ok(fresh.tables.has('videos'), `${binding}: the videos table must be created on demand`);
  }

  // 4. The owner's review route must not do schema work for someone who has not
  //    entered the password, and must not need a terminal once they have.
  const { reviewOwnArticles } = await import(pathToFileURL(path.join(workerDir, 'own-articles.mjs')).href);
  const guarded = makeDb();
  const denied = await reviewOwnArticles(
    request('POST', { action: 'list', password: 'wrong' }, { 'cf-connecting-ip': '203.0.113.9' }),
    { OWN_WRITING: guarded, ADMIN_PASSWORD: 'right', ADMIN_LIMITER: { limit: async () => ({ success: true }) } },
    'https://dawahx.example',
  );
  assert.equal(denied.status, 401, 'a wrong password must be refused');
  assert.equal(guarded.queries.length, 0, 'no schema work before the password is checked');

  const allowed = makeDb();
  const listed = await reviewOwnArticles(
    request('POST', { action: 'list', password: 'right' }, { 'cf-connecting-ip': '203.0.113.9' }),
    { OWN_WRITING: allowed, ADMIN_PASSWORD: 'right', ADMIN_LIMITER: { limit: async () => ({ success: true }) } },
    'https://dawahx.example',
  );
  assert.equal(listed.status, 200, 'the owner must be able to list articles on a fresh database');
  assert.ok(allowed.tables.has('own_articles'), 'the owner route creates what it needs');

  // 5. Every table named in the SQL file is also created by the module, so the
  //    manual command and the automatic path can never drift apart.
  const sqlFile = fs.readFileSync(path.join(workerDir, 'comments-schema.sql'), 'utf8');
  const inFile = [...sqlFile.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+([a-z_]+)/gi)]
    .map((m) => m[1]);
  for (const name of ensureMod.TABLE_NAMES) {
    assert.ok(
      inFile.includes(name),
      `comments-schema.sql must still document the ${name} table`,
    );
  }

  console.log('✓ the Worker creates its own tables — a deploy is the only step the owner needs');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
