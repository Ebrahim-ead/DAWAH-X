'use strict';
// Run the real questions routes in disposable workerd, so Web Crypto, Request,
// ReadableStream body reading and JSON responses are the runtime's own code
// rather than Node's. The database is a small in-memory double.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Miniflare } = require('miniflare');

(async () => {
  let mf;
  try {
    const common = fs.readFileSync('ai-worker/feedback-common.mjs', 'utf8').replace(/^export /gm, '');
    // The internal-call marker is its own module (the dashboard uses it to skip a
    // second limiter token); the harness splices it in like the shared helpers.
    const internal = fs.readFileSync('ai-worker/internal-call.mjs', 'utf8').replace(/^export /gm, '');
    // `import` lines are stripped below, so the «নিরাপত্তা» logger they bring in
    // has to exist as a name: a no-op, because this test is about the route's
    // answers and the log has its own test (tests/admin-security-log.cjs).
    const logStub = 'const recordAttempt = async () => false;\n';
    const module = logStub + fs.readFileSync('ai-worker/questions.mjs', 'utf8')
      .replace(/^import .*$/gm, '').replace(/^export /gm, '');
    const db = `
const rows = []; let nextId = 1;
const QUESTIONS = { prepare(sql) {
  const text = sql.replace(/\\s+/g, ' ').trim(); let args = [];
  const st = {
    bind(...v) { args = v; return st; },
    async run() {
      if (/^INSERT INTO questions/i.test(text)) {
        const [name, contact, topic, religion, question, created_at, ip_hash, salt] = args;
        rows.push({ id: nextId++, name, contact, topic, religion, question, created_at, ip_hash, salt, answer: '', answered_at: 0, status: 'pending' });
        return { success: true };
      }
      if (/^UPDATE questions SET answer/i.test(text)) { const [answer, status, answered_at, id] = args; const r = rows.find(x => x.id === Number(id)); if (r) Object.assign(r, { answer, status, answered_at }); return { success: true }; }
      if (/^UPDATE questions SET status/i.test(text)) { const [status, id] = args; const r = rows.find(x => x.id === Number(id)); if (r) r.status = status; return { success: true }; }
      if (/^DELETE FROM questions/i.test(text)) { const i = rows.findIndex(x => x.id === Number(args[0])); if (i >= 0) rows.splice(i, 1); return { success: true }; }
      throw Error('unexpected statement');
    },
    async all() {
      if (/^SELECT id FROM questions WHERE ip_hash/i.test(text)) { const [hash, question, since] = args; return { results: rows.filter(r => r.ip_hash === hash && r.question === question && r.created_at > since) }; }
      if (/^SELECT id, name, topic, question, answer, answered_at FROM questions/i.test(text)) { const [min, limit] = args; return { results: rows.filter(r => r.status === 'approved' && r.answer.length >= min).sort((a, b) => b.answered_at - a.answered_at).slice(0, limit) }; }
      if (/^SELECT id, name, contact, topic, religion, question, answer, created_at, answered_at, status/i.test(text)) { const [status] = args; return { results: rows.filter(r => r.status === status) }; }
      if (/^SELECT length\\(answer\\) AS n FROM questions WHERE id/i.test(text)) { const r = rows.find(x => x.id === Number(args[0])); return { results: r ? [{ n: r.answer.length }] : [] }; }
      throw Error('unexpected query');
    },
  };
  return st;
} };
`;
    const script = common + '\n' + internal + '\n' + module + '\n' + db + `
export default {
  async fetch(req) {
    const env = {
      QUESTIONS,
      ADMIN_PASSWORD: 'disposable-only',
      QUESTION_LIMITER: { limit: async () => ({ success: true }) },
      ADMIN_LIMITER: { limit: async () => ({ success: true }) },
    };
    const path = new URL(req.url).pathname;
    const origin = 'https://ebrahim-ead.github.io';
    if (path === '/questions') return questions(req, env, origin);
    if (path === '/admin/questions') return reviewQuestions(req, env, origin);
    return new Response(JSON.stringify({ rows, count: rows.length }), { headers: { 'Content-Type': 'application/json' } });
  },
};`;

    mf = new Miniflare({ modules: true, script, compatibilityDate: '2025-04-01' });
    const post = (path, body) => mf.dispatchFetch('http://test' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.9' },
      body: JSON.stringify(body),
    });

    let res = await post('/questions', { name: 'পরীক্ষা', contact: 'a@b.test', topic: 'কুরআন', question: 'কুরআন কীভাবে পড়ব?' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { saved: true, pending: true });
    assert.equal(res.headers.get('Cache-Control'), 'no-store');

    res = await mf.dispatchFetch('http://test/questions', { headers: { Origin: 'https://ebrahim-ead.github.io' } });
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).questions, [], 'nothing public before the answer');

    // The real crypto comparison rejects a wrong password.
    res = await post('/admin/questions', { password: 'wrong', action: 'list', status: 'pending' });
    assert.equal(res.status, 401);

    res = await post('/admin/questions', { password: 'disposable-only', action: 'list', status: 'pending' });
    assert.equal(res.status, 200);
    const listed = (await res.json()).questions;
    assert.equal(listed.length, 1);
    assert.equal(listed[0].contact, 'a@b.test', 'the owner sees the reply address');

    res = await post('/admin/questions', { password: 'disposable-only', action: 'answer', id: listed[0].id, answer: 'প্রথমে সহীহ পাঠ শিখুন।', status: 'approved' });
    assert.equal(res.status, 200);

    res = await mf.dispatchFetch('http://test/questions');
    const published = await res.json();
    assert.equal(published.questions.length, 1);
    assert.equal(published.questions[0].answer, 'প্রথমে সহীহ পাঠ শিখুন।');
    assert.equal(JSON.stringify(published).includes('a@b.test'), false, 'the contact never leaves the review route');

    // OPTIONS is answered for the browser's CORS preflight.
    res = await mf.dispatchFetch('http://test/questions', { method: 'OPTIONS', headers: { Origin: 'https://ebrahim-ead.github.io' } });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://ebrahim-ead.github.io');

    console.log('questions in workerd: real crypto and body parsing, pending stays private, approval publishes, contact never leaves the review route');
  } finally {
    if (mf) await mf.dispose();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
