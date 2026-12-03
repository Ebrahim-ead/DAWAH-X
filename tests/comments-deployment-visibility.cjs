'use strict';
// A failed comment can mean five different things, and for a long time every one
// of them looked identical from the site. These tests pin the two things that
// make the difference visible and, in the allow-list case, non-blocking:
//
//   1. GET /version answers without an Origin header, so a browser tab can ask
//      the Worker what build it is and which routes it serves.
//   2. The owner's secret also travels as X-Dawahx-Token, which lets the review
//      routes answer even when ALLOWED_ORIGINS no longer matches the site.
//   3. admin-diagnostics.js turns each real status into one honest sentence.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

(async () => {
  const root = path.resolve(__dirname, '..');
  const { default: worker } = await import('../ai-worker/worker.mjs');
  const origin = 'https://ebrahim-ead.github.io';

  // The smallest D1 double that answers the two read paths the probes use.
  const d1 = rows => ({
    prepare(sql) {
      const st = {
        args: [],
        bind(...a) { this.args = a; return this; },
        async all() {
          if (/FROM comments\s+WHERE article = \? AND status = 'approved'/i.test(sql)) return { results: [] };
          if (/FROM comments\s+WHERE status = \?/i.test(sql)) return { results: rows.comments.filter(r => r.status === this.args[0]) };
          if (/FROM submissions WHERE status = \?/i.test(sql)) return { results: rows.submissions.filter(r => r.status === this.args[0]) };
          if (/FROM questions WHERE status = \?/i.test(sql)) return { results: rows.questions.filter(r => r.status === this.args[0]) };
          throw Error('unexpected query: ' + sql);
        },
        async run() { throw Error('unexpected run: ' + sql); },
      };
      return st;
    },
  });
  const rows = { comments: [{ id: 1, article: '0000150b28862a', name: 'পাঠক', body: 'ঠিক আছে', created_at: 1, status: 'pending' }], submissions: [], questions: [] };
  const baseEnv = () => ({
    ALLOWED_ORIGINS: origin,
    ADMIN_PASSWORD: 'সঠিক-পাসওয়ার্ড',
    COMMENTS: d1(rows),
    WRITINGS: d1(rows),
    QUESTIONS: d1(rows),
    QUESTION_LIMITER: { limit: async () => ({ success: true }) },
    COMMENT_LIMITER: { limit: async () => ({ success: true }) },
    SUBMIT_WRITING_LIMITER: { limit: async () => ({ success: true }) },
    ADMIN_LIMITER: { limit: async () => ({ success: true }) },
  });
  const req = (p, init = {}) => new Request('https://worker.test' + p, init);

  // 1. /version works with no Origin at all (a plain browser tab).
  let res = await worker.fetch(req('/version'), baseEnv());
  assert.equal(res.status, 200, 'a browser tab can read /version');
  const version = await res.json();
  assert.equal(version.ok, true);
  assert(typeof version.build === 'string' && version.build.length > 0, 'the build id is reported');
  for (const route of ['comments', 'submit-writing', 'questions', 'admin/comments', 'admin/writings', 'admin/questions']) {
    assert(version.routes.includes(route), '/version lists ' + route);
  }
  // It must not leak configuration.
  const text = JSON.stringify(version);
  assert(!/ADMIN_PASSWORD|DATABASE|database_id|ALLOWED_ORIGINS|token/i.test(text), '/version exposes no configuration');

  // 1b. The console reads /version with fetch(..., {mode:'cors'}), so the answer
  //     must be readable to the browser: without the header it is discarded and
  //     the diagnostics panel said «Worker-এ পৌঁছানো গেল না» about a healthy
  //     deploy. The allow-listed origin is echoed; anyone else gets nothing.
  const site = 'https://ebrahim-ead.github.io';
  const reader = baseEnv();
  reader.ALLOWED_ORIGINS = site;
  let answer = await worker.fetch(req('/version', { headers: { Origin: site } }), reader);
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get('Access-Control-Allow-Origin'), site, '/version is readable from the site itself');
  assert(answer.headers.get('Vary') === 'Origin', 'and it varies by origin, so a cache cannot replay one answer');
  assert.equal((await answer.json()).build.length > 0, true, 'the JSON is still the build report');

  answer = await worker.fetch(req('/version', { headers: { Origin: 'https://elsewhere.example' } }), reader);
  assert.equal(answer.headers.get('Access-Control-Allow-Origin'), null, 'an origin that is not allowed gets no header');
  answer = await worker.fetch(req('/version'), reader);
  assert.equal(answer.status, 200, 'a plain tab still reads it with no Origin at all');
  assert.equal(answer.headers.get('Access-Control-Allow-Origin'), null, 'and is not handed a header it did not ask for');

  // A preflight is answered, and answered only for an allowed origin.
  answer = await worker.fetch(req('/version', { method: 'OPTIONS', headers: { Origin: site, 'Access-Control-Request-Method': 'GET' } }), reader);
  assert.equal(answer.status, 204, 'the preflight is answered');
  assert.equal(answer.headers.get('Access-Control-Allow-Origin'), site);
  assert(/GET/.test(answer.headers.get('Access-Control-Allow-Methods') || ''), 'and names the method');
  answer = await worker.fetch(req('/version', { method: 'OPTIONS', headers: { Origin: 'https://elsewhere.example' } }), reader);
  assert.equal(answer.headers.get('Access-Control-Allow-Origin'), null, 'a foreign preflight grants nothing');

  // It stays a read: posting to it is refused.
  answer = await worker.fetch(req('/version', { method: 'POST', headers: { Origin: site }, body: '{}' }), reader);
  assert.equal(answer.status, 405, '/version accepts no body');

  // 2. The Origin gate still holds for everything else.
  res = await worker.fetch(req('/comments?article=0000150b28862a'), baseEnv());
  assert.equal(res.status, 403, 'a request with no Origin and no token is still refused');
  assert.equal((await res.json()).error, 'Origin not allowed');

  // 3. The owner's token passes the gate even when the Origin is not allowed,
  //    which is what keeps the review page usable after an allow-list mistake.
  const wrongOrigin = baseEnv();
  wrongOrigin.ALLOWED_ORIGINS = 'https://example.invalid';
  res = await worker.fetch(req('/admin/comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.9', 'X-Dawahx-Token': encodeURIComponent('সঠিক-পাসওয়ার্ড') },
    body: JSON.stringify({ password: 'সঠিক-পাসওয়ার্ড', action: 'list', status: 'pending' }),
  }), wrongOrigin);
  assert.equal(res.status, 200, 'the owner token bypasses the origin gate');
  assert.equal((await res.json()).comments.length, 1);

  // A wrong token with a wrong origin stays out, and the route still checks the
  // password for itself: the gate is not the only lock.
  res = await worker.fetch(req('/admin/comments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.9', 'X-Dawahx-Token': encodeURIComponent('ভুল-টোকেন') },
    body: JSON.stringify({ password: 'ভুল', action: 'list', status: 'pending' }),
  }), wrongOrigin);
  assert.equal(res.status, 403, 'an unknown token does not open the gate');

  // A reader can never use the token header to reach reader routes from an
  // unlisted origin: only the owner's secret matches.
  res = await worker.fetch(req('/comments?article=0000150b28862a', { headers: { 'X-Dawahx-Token': encodeURIComponent('অনুমান') } }), wrongOrigin);
  assert.equal(res.status, 403);

  // The preflight still advertises the token header, otherwise the browser
  // would never send it.
  res = await worker.fetch(req('/admin/comments', { method: 'OPTIONS', headers: { Origin: origin } }), baseEnv());
  assert.equal(res.status, 204);
  assert(/X-Dawahx-Token/.test(res.headers.get('Access-Control-Allow-Headers') || ''), 'preflight allows the token header');

  // 4. admin.js sends the token with every review call.
  const adminJs = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
  assert(/X-Dawahx-Token/.test(adminJs), 'admin.js sends the token');
  assert(!/localStorage|sessionStorage/.test(adminJs), 'the password is still never stored');

  // 5. The diagnostics classify every status the Worker can answer with.
  const diag = fs.readFileSync(path.join(root, 'admin-diagnostics.js'), 'utf8');
  assert(!/innerHTML/.test(diag), 'the diagnostics build no markup');
  for (const [status, phrase] of [
    ['404', 'পুরোনো সংস্করণ'],
    ['503', 'D1'],
    ['403', 'ALLOWED_ORIGINS'],
    ['401', 'ADMIN_PASSWORD'],
    ['429', 'অনেকবার'],
  ]) {
    assert(diag.includes(status), 'the diagnostics mention status ' + status);
    assert(diag.includes(phrase), 'status ' + status + ' has a plain-Bengali explanation');
  }
  assert(/json/.test(diag) && /notJson/.test(diag), 'a non-JSON 200 is not reported as healthy');
  assert(/\/version/.test(diag), 'the diagnostics ask for the build id');
  const adminHtml = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  assert(/admin-diagnostics\.js/.test(adminHtml) && /data-admin-diag-body/.test(adminHtml));
  assert(/\/version/.test(adminHtml), 'the page links the build check');
  const setup = fs.readFileSync(path.join(root, 'ai-worker/d1-setup.md'), 'utf8');
  // Every database id in the guide must be a real one. A placeholder id once
  // sat in wrangler.toml, and while it did, every Workers Build refused to
  // deploy — so the guide now has none, and the bindings point at databases
  // that really exist.
  const placeholders = setup.split('\n').filter((line) => /database_id\s*=\s*"REPLACE_WITH/.test(line));
  assert.equal(placeholders.length, 0, 'the guide names no placeholder id');
  const tomlFiles = ['wrangler.toml', 'ai-worker/wrangler.toml'].map((name) => fs.readFileSync(path.join(root, name), 'utf8'));
  for (const toml of tomlFiles) {
    assert(!/REPLACE_WITH/.test(toml), 'no binding in wrangler.toml is a placeholder');
    for (const [, id] of toml.matchAll(/database_id\s*=\s*"([^"]+)"/g)) {
      assert(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id), 'every bound database id is a real one: ' + id);
    }
    // The owner's own articles share the comments database on purpose; a fifth
    // database would be another manual step that can refuse a deploy.
    const own = toml.split('[[d1_databases]]').find((part) => part.includes('binding = "OWN_WRITING"'));
    assert(/database_name = "dawahx_comments"/.test(own), 'OWN_WRITING points at the comments database');
  }
  // The owner never opens a terminal, so the guide must say plainly that the
  // Worker creates its own tables and that a deploy is the only step left.
  assert(/Worker creates the\s+`videos`, `own_articles` and `own_events` tables itself/.test(setup), 'the guide says the Worker creates its own tables');
  assert(/d1 execute dawahx_comments --remote --file=ai-worker\/comments-schema\.sql/.test(setup), 'the guide shows the one schema command, for a fresh database');
  assert(/\/version/.test(setup), 'the setup guide explains how to prove a deployment');

  console.log('deployment visibility: /version answers without Origin and is readable from the allowed one, its preflight is answered, the owner token survives an allow-list mistake without opening anything else, and every failure status maps to one honest sentence pass');
})();
