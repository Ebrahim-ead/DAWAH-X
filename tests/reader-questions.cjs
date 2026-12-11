'use strict';
// Reader questions -> owner answer -> publication, exercised against the real
// Worker module with an in-memory database double.
//
// What this pins, in order of how much it matters:
//   1. a question is stored 'pending' and is NOT public;
//   2. approving without an answer is refused (no empty answers on the site);
//   3. after the owner writes the answer and approves, the question appears in
//      the public list, with the asker's name and without the contact address;
//   4. unpublishing removes it again immediately;
//   5. the admin route refuses a wrong password and never echoes it back.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
// The module's shared helpers live in feedback-common.mjs; concatenate both so
// the test runs the same code the Worker runs, with nothing stubbed.
const common = fs.readFileSync(path.join(root, 'ai-worker/feedback-common.mjs'), 'utf8')
  .replace(/^export /gm, '');
// `internal-call.mjs` decides whether a request came from the Worker itself (the
// dashboard's own reads) or from a browser; it is a module of its own, so the
// harness splices it in the same way it splices the shared helpers.
const internal = fs.readFileSync(path.join(root, 'ai-worker/internal-call.mjs'), 'utf8')
  .replace(/^export /gm, '');
// «নিরাপত্তা» is imported by questions.mjs. `import` lines are stripped below, so
// the vm needs the name to exist: a no-op is the honest stand-in, because these
// tests are about the route's answers, not about the log — the log has its own
// test (tests/admin-security-log.cjs). The no-op goes INSIDE the spliced source;
// outside it, the vm would still not know the name.
const securityStub = 'const recordAttempt = async () => false;\n';
const source = securityStub + common + '\n' + internal + '\n' + fs.readFileSync(path.join(root, 'ai-worker/questions.mjs'), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/^export /gm, '');

// A tiny D1 double: it understands only the statements this module issues, and
// throws on anything else so a changed query cannot pass unnoticed.
function makeDb() {
  const rows = [];
  // প্রশ্নপ্রতি পরিচালকের নিজের নোট, আলাদা টেবিলে (owner_notes)।
  const notes = new Map();
  let nextId = 1;
  const prepare = sql => {
    const text = sql.replace(/\s+/g, ' ').trim();
    let args = [];
    const statement = {
      bind(...values) { args = values; return statement; },
      async run() {
        if (/^INSERT INTO questions/i.test(text)) {
          const [name, contact, topic, religion, question, created_at, ip_hash, salt] = args;
          rows.push({ id: nextId++, name, contact, topic, religion, question, created_at, ip_hash, salt, answer: '', answered_at: 0, status: 'pending' });
          return { success: true };
        }
        if (/^UPDATE questions SET answer/i.test(text)) {
          const [answer, status, answered_at, id] = args;
          const row = rows.find(r => r.id === Number(id));
          if (row) Object.assign(row, { answer, status, answered_at });
          return { success: true };
        }
        if (/^UPDATE questions SET status/i.test(text)) {
          const [status, id] = args;
          const row = rows.find(r => r.id === Number(id));
          if (row) row.status = status;
          return { success: true };
        }
        if (/^INSERT INTO owner_notes/i.test(text)) {
          const [question_id, note, updated_at] = args;
          notes.set(Number(question_id), { question_id: Number(question_id), note, updated_at });
          return { success: true };
        }
        if (/^DELETE FROM owner_notes/i.test(text)) {
          notes.delete(Number(args[0]));
          return { success: true };
        }
        if (/^DELETE FROM questions/i.test(text)) {
          const i = rows.findIndex(r => r.id === Number(args[0]));
          if (i >= 0) rows.splice(i, 1);
          return { success: true };
        }
        throw Error('unexpected statement: ' + text.slice(0, 60));
      },
      async all() {
        if (/^SELECT question_id, note, updated_at FROM owner_notes/i.test(text)) {
          return { results: [...notes.values()] };
        }
        if (/^SELECT id FROM questions WHERE ip_hash/i.test(text)) {
          const [hash, question, since] = args;
          return { results: rows.filter(r => r.ip_hash === hash && r.question === question && r.created_at > since) };
        }
        if (/^SELECT id, name, topic, question, answer, answered_at FROM questions/i.test(text)) {
          const [min, limit] = args;
          return { results: rows.filter(r => r.status === 'approved' && r.answer.length >= min)
            .sort((a, b) => b.answered_at - a.answered_at).slice(0, limit) };
        }
        if (/^SELECT id, name, contact, topic, religion, question, answer, created_at, answered_at, status/i.test(text)) {
          const [status] = args;
          return { results: rows.filter(r => r.status === status).sort((a, b) => a.created_at - b.created_at) };
        }
        if (/^SELECT length\(answer\) AS n FROM questions WHERE id/i.test(text)) {
          const row = rows.find(r => r.id === Number(args[0]));
          return { results: row ? [{ n: row.answer.length }] : [] };
        }
        throw Error('unexpected query: ' + text.slice(0, 60));
      },
    };
    return statement;
  };
  return { rows, notes, prepare };
}

const sandbox = {
  crypto: globalThis.crypto,
  TextEncoder,
  TextDecoder,
  Response,
  Request,
  URL,
  Date,
  console,
  JSON,
  Map,
  Set,
  Number,
  String,
  Array,
  Object,
  Boolean,
  Uint8Array,
  Promise,
  Error,
  setTimeout,
  clearTimeout,
  fetch: async () => { throw Error('network is not available in this test'); },
};
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const { questions, reviewQuestions } = sandbox;

const ORIGIN = 'https://ebrahim-ead.github.io';

function request(pathname, { method = 'GET', body, ip = '203.0.113.7' } = {}) {
  const headers = { 'CF-Connecting-IP': ip };
  const init = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request('https://worker.test' + pathname, init);
}

const call = async (fn, req, env) => {
  const res = await fn(req, env, ORIGIN);
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  return { status: res.status, data };
};

(async () => {
  const db = makeDb();
  const env = {
    QUESTIONS: db,
    ADMIN_PASSWORD: 'disposable-secret',
    QUESTION_LIMITER: { limit: async () => ({ success: true }) },
    ADMIN_LIMITER: { limit: async () => ({ success: true }) },
  };

  // ---- 1. a reader sends a question -------------------------------------
  const sent = await call(questions, request('/questions', {
    method: 'POST',
    body: { name: 'পরীক্ষার পাঠক', contact: 'reader@example.test', topic: 'কুরআন', religion: 'মুসলিম', question: 'নামাজ কয় ওয়াক্ত ফরজ?', website: '' },
  }), env);
  assert.equal(sent.status, 200);
  assert.deepEqual(sent.data, { saved: true, pending: true });
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].status, 'pending', 'a new question waits for the owner');
  assert.equal(db.rows[0].answered_at, 0);

  // Nothing is public yet, even though the row exists.
  let publicList = await call(questions, request('/questions'), env);
  assert.equal(publicList.status, 200);
  assert.deepEqual(publicList.data.questions, [], 'an unanswered question must not be public');

  // The public route must never expose the contact address.
  assert.equal(JSON.stringify(publicList.data).includes('reader@example.test'), false);

  // ---- 2. the owner sees it privately -----------------------------------
  const listed = await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'list', status: 'pending' },
  }), env);
  assert.equal(listed.status, 200);
  assert.equal(listed.data.questions.length, 1);
  assert.equal(listed.data.questions[0].contact, 'reader@example.test', 'the owner can reply to the address');
  assert.equal(listed.data.questions[0].question, 'নামাজ কয় ওয়াক্ত ফরজ?');
  const id = listed.data.questions[0].id;

  // ---- 3. approving without an answer is refused ------------------------
  const empty = await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'answer', id, answer: '   ', status: 'approved' },
  }), env);
  assert.equal(empty.status, 400);
  assert.equal(empty.data.error, 'answer_required');
  assert.equal(db.rows[0].status, 'pending', 'a refused approval changes nothing');

  const viaSet = await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'set', id, status: 'approved' },
  }), env);
  assert.equal(viaSet.status, 400, 'even a bare status change cannot publish an empty answer');

  // ---- 4. answer + approve publishes it ---------------------------------
  const published = await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'answer', id, answer: 'দিনে পাঁচ ওয়াক্ত ফরজ।\n\nজুমার নামাজ আলাদা বিধান।', status: 'approved' },
  }), env);
  assert.equal(published.status, 200);
  assert.equal(published.data.status, 'approved');
  assert.equal(db.rows[0].answered_at > 0, true, 'the publication time is recorded');

  publicList = await call(questions, request('/questions'), env);
  assert.equal(publicList.data.questions.length, 1);
  const shown = publicList.data.questions[0];
  assert.equal(shown.question, 'নামাজ কয় ওয়াক্ত ফরজ?');
  assert.equal(shown.name, 'পরীক্ষার পাঠক', 'the asker’s name is shown as agreed');
  assert.equal(shown.answer, 'দিনে পাঁচ ওয়াক্ত ফরজ।\n\nজুমার নামাজ আলাদা বিধান।');
  assert(shown.answered_at > 0);
  assert.equal(JSON.stringify(publicList.data).includes('reader@example.test'), false, 'contact stays private after publication');
  assert.equal('contact' in shown, false);
  assert.equal('status' in shown, false);

  // ---- 5. unpublishing hides it again -----------------------------------
  const hidden = await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'answer', id, answer: shown.answer, status: 'pending' },
  }), env);
  assert.equal(hidden.status, 200);
  publicList = await call(questions, request('/questions'), env);
  assert.deepEqual(publicList.data.questions, [], 'withdrawing removes it from the site immediately');

  // ---- 6. the password is checked and never echoed ----------------------
  const wrong = await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'not-the-password', action: 'list', status: 'pending' },
  }), env);
  assert.equal(wrong.status, 401);
  assert.equal(JSON.stringify(wrong.data).includes('disposable-secret'), false);
  assert.equal(JSON.stringify(wrong.data).includes('not-the-password'), false);

  // ---- 7. junk, honeypots and limits ------------------------------------
  const bot = await call(questions, request('/questions', { method: 'POST', body: { question: 'প্রশ্ন', website: 'http://spam' } }), env);
  assert.equal(bot.status, 200);
  assert.equal(bot.data.saved, true, 'a bot gets no signal');
  assert.equal(db.rows.length, 1, 'but nothing is stored for it');

  const short = await call(questions, request('/questions', { method: 'POST', body: { question: '' } }), env);
  assert.equal(short.status, 400);

  const badContact = await call(questions, request('/questions', { method: 'POST', body: { question: 'একটি বৈধ প্রশ্ন', contact: 'not-a-contact' } }), env);
  assert.equal(badContact.status, 400);
  assert.equal(badContact.data.error, 'invalid_contact');

  const limited = await call(questions, request('/questions', {
    method: 'POST', body: { question: 'আরেকটি বৈধ প্রশ্ন' },
  }), { ...env, QUESTION_LIMITER: { limit: async () => ({ success: false }) } });
  assert.equal(limited.status, 429);

  const unbound = await call(questions, request('/questions'), { ADMIN_PASSWORD: 'x' });
  assert.equal(unbound.status, 503, 'no database binding is reported, not guessed at');

  // A duplicate press from the same reader does not create a second row.
  await call(questions, request('/questions', { method: 'POST', body: { question: 'একই প্রশ্ন' } }), env);
  const again = await call(questions, request('/questions', { method: 'POST', body: { question: 'একই প্রশ্ন' } }), env);
  assert.equal(again.data.duplicate, true);
  assert.equal(db.rows.length, 2);

  // ---- the owner's own note on a question -------------------------------
  const noteWritten = await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'note', id, note: 'উত্তর খুঁজছি — তিরমিযী দেখতে হবে' },
  }), env);
  assert.equal(noteWritten.status, 200, 'a note can be written on an answered question');
  let noted = await call(reviewQuestions, request('/admin/questions', {
    // It was withdrawn above, so it is listed under `pending` — the note travels
    // with the row whatever its status.
    method: 'POST', body: { password: 'disposable-secret', action: 'list', status: 'pending' },
  }), env);
  const notedRow = noted.data.questions.find((row) => row.id === id);
  assert(notedRow, 'the question is listed under its own status');
  assert.equal(notedRow.note, 'উত্তর খুঁজছি — তিরমিযী দেখতে হবে', 'and it comes back with the row');
  assert(notedRow.note_at > 0, 'with the moment it was written');
  // It is the owner's: the reader's route never carries it.
  const publicAfterNote = await call(questions, request('/questions'), env);
  assert.equal(JSON.stringify(publicAfterNote.data).includes('তিরমিযী'), false, 'a note never reaches the reader');

  // An empty note clears it rather than storing a blank row.
  const cleared = await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'note', id, note: '   ' },
  }), env);
  assert.equal(cleared.status, 200);
  assert.equal(db.notes.size, 0, 'an emptied note is deleted, not kept as blank text');

  await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'note', id, note: 'আবার লিখলাম' },
  }), env);
  await call(reviewQuestions, request('/admin/questions', {
    method: 'POST', body: { password: 'disposable-secret', action: 'delete', id },
  }), env);
  assert.equal(db.notes.size, 0, 'deleting the question takes its note with it');

  console.log('reader questions: stored pending, private until answered, published on approval with the name and without the contact, withdrawable, and password-gated, and the owner\'s note on a question stays the owner\'s');
})().catch(error => { console.error(error); process.exitCode = 1; });
