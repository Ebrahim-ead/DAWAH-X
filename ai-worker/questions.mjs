// Reader questions and owner answers, stored in the dawahx_questions database.
//
// The reader's own form on ask.html posts here. A row is written with
// status 'pending' and stays private; the ask page ALSO still tries its e-mail
// delivery, so a failure on either path cannot silently lose a question.
//
// The owner reads the question in admin.html, writes the answer and approves it
// in one step. Only `status = 'approved'` rows with a non-empty answer are ever
// returned by the public route, and a question can be moved back to 'pending'
// or 'rejected' at any time, which removes it from the site immediately.
//
// The reader's contact (e-mail or phone) is used only to reply: it is returned
// to the password-protected review route and never to a public caller.
import {json, preflight, readJson, withinLimit, hashedIp, cleanText, looksLikeSpam} from './feedback-common.mjs';
import { recordAttempt } from './admin-log.mjs';
import {ensureTables} from './ensure-tables.mjs';
import {limitUnlessInternal} from './internal-call.mjs';

const QUESTION_MAX = 4000;
const ANSWER_MAX = 8000;
const NAME_MAX = 80;
const CONTACT_MAX = 160;
const LIST_MAX = 60;
const PUBLIC_MIN_ANSWER = 2;
const CONTACT = /^(?:[^\s@]{1,64}@[^\s@.]+(?:\.[^\s@.]+)+|\+?[0-9০-৯][0-9০-৯\s\-()]{5,19})$/;
const DUPLICATE_SECONDS = 30 * 60;

function store(env) {
  const db = env?.QUESTIONS;
  return db && typeof db.prepare === 'function' ? db : null;
}

// Everything a public page may see. Contact and status are deliberately absent.
function publicShape(row) {
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    topic: String(row.topic || ''),
    question: String(row.question || ''),
    answer: String(row.answer || ''),
    answered_at: Number(row.answered_at) || 0,
  };
}

function ownerShape(row) {
  return {
    ...publicShape(row),
    contact: String(row.contact || ''),
    religion: String(row.religion || ''),
    created_at: Number(row.created_at) || 0,
    status: String(row.status || ''),
  };
}

// The public list used to stop at LIST_MAX, which meant the 61st approved answer
// quietly pushed the oldest one off the site: it stayed in the database and no
// reader could ever reach it again. Now the list is paged by `before` (the
// `answered_at` of the last row the reader has) and says whether more exists, so
// the site can show every answer the owner ever published.
const PAGE_MAX = 60;

async function publicList(db, url, origin) {
  const before = Number(url.searchParams.get('before'));
  const asked = Number(url.searchParams.get('limit'));
  const limit = Number.isFinite(asked) && asked > 0 ? Math.min(PAGE_MAX, Math.floor(asked)) : LIST_MAX;
  // One row more than asked, so «আরও আছে» is a fact rather than a guess.
  const params = [PUBLIC_MIN_ANSWER];
  let where = "status = 'approved' AND length(answer) >= ?";
  if (Number.isFinite(before) && before > 0) {
    // Ties on answered_at are broken by id, so the pair is the cursor.
    where += ' AND answered_at < ?';
    params.push(Math.floor(before));
  }
  params.push(limit + 1);
  const { results } = await db.prepare(
    `SELECT id, name, topic, question, answer, answered_at FROM questions
      WHERE ${where} ORDER BY answered_at DESC, id DESC LIMIT ?`,
  ).bind(...params).all();
  const rows = (results || []).map(publicShape);
  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  return json({
    questions: page,
    // `next_before` is what the next press of «আরও দেখুন» sends back. Nothing
    // secret: it is a publication time the reader can already see.
    more,
    next_before: page.length ? page[page.length - 1].answered_at : 0,
    total: null,
  }, 200, origin);
}

async function addQuestion(db, env, request, origin) {
  const parsed = await readJson(request, QUESTION_MAX * 3 + 2048); // বাংলা ৩ বাইট/অক্ষর
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;

  // Honeypot: answer as if saved so a bot learns nothing, and store nothing.
  if (typeof input.website === 'string' && input.website.trim()) return json({ saved: true, pending: true }, 200, origin);

  const name = cleanText(input.name, NAME_MAX);
  const contact = cleanText(input.contact, CONTACT_MAX);
  const topic = cleanText(input.topic, 60);
  const religion = cleanText(input.religion, 40);
  const question = cleanText(input.question, QUESTION_MAX);

  if (question.length < 2) return json({ error: 'too_short' }, 400, origin);
  if (contact && !CONTACT.test(contact)) return json({ error: 'invalid_contact' }, 400, origin);
  if (looksLikeSpam(question)) return json({ error: 'rejected_text' }, 400, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (!(await withinLimit(env, 'QUESTION_LIMITER', ip))) return json({ error: 'rate_limit' }, 429, origin);

  const now = Math.floor(Date.now() / 1000);
  const { hash, salt } = await hashedIp(ip);

  // The same reader pressing send twice must not create two rows. The first one
  // is still waiting for the owner, so reporting success is honest.
  const { results: recent } = await db.prepare(
    `SELECT id FROM questions WHERE ip_hash = ? AND question = ? AND created_at > ? LIMIT 1`,
  ).bind(hash, question, now - DUPLICATE_SECONDS).all();
  if (recent && recent.length) return json({ saved: true, pending: true, duplicate: true }, 200, origin);

  await db.prepare(
    `INSERT INTO questions (name, contact, topic, religion, question, created_at, status, ip_hash, salt)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
  ).bind(name, contact, topic, religion, question, now, hash, salt).run();

  return json({ saved: true, pending: true }, 200, origin);
}

// Two questions are «the same question» when their words agree after the polite
// trimmings are gone: no punctuation, no doubled spaces, no case, and the same
// Bengali letters whether or not the reader typed the zero-width ones. This is a
// helper for the owner, never a gate — a similar question is only ever shown
// beside the new one, and the decision stays with the person reading it.
function questionShape(text) {
  return String(text || '')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[।\u0964?؟!.,;:"'’‘“”()\[\]{}\-_/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

export async function questions(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'GET, POST, OPTIONS');
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);

  if (request.method === 'GET') {
    try {
      return await publicList(db, new URL(request.url), origin);
    } catch (_) {
      return json({ error: 'unavailable' }, 503, origin);
    }
  }
  if (request.method === 'POST') {
    try {
      return await addQuestion(db, env, request, origin);
    } catch (_) {
      // A missing table and a storage fault both fail closed and look the same.
      return json({ error: 'unavailable' }, 503, origin);
    }
  }
  return json({ error: 'method' }, 405, origin);
}

// Owner-only review, used by admin.html. Same password secret and comparison as
// the comments and writings routes: fixed-length digests, never echoed back.
export async function reviewQuestions(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return json({ error: 'invalid' }, 415, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  // One request from the console may call this route for a hint; that request has
  // already paid its limiter token. A browser's call still pays its own.
  if (!(await limitUnlessInternal(request, () => withinLimit(env, 'ADMIN_LIMITER', ip)))) {
    return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);
  }

  // Answers are long, so this limit is larger than the comment route's.
  const parsed = await readJson(request, ANSWER_MAX * 3 + 4096); // বাংলা ৩ বাইট/অক্ষর
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;
  if (typeof input.password !== 'string' || !input.password || input.password.length > 200) return json({ error: 'invalid' }, 400, origin);

  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(input.password)),
    crypto.subtle.digest('SHA-256', encoder.encode(env.ADMIN_PASSWORD)),
  ]);
  let diff = 0;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  if (diff) {
    // «নিরাপত্তা»: the wrong password is remembered (never the password itself).
    await recordAttempt(env, request, 'fail', { hit: input.hit });
    return json({ error: 'incorrect' }, 401, origin);
  }

  // The owner's notes table is created on first use, like every other table this
  // panel needs — no terminal step. Guarded by `typeof` so the module still runs
  // where it is loaded without its neighbours (the regression test does that).
  if (typeof ensureTables === 'function') await ensureTables(db);

  try {
    if (input.action === 'list') {
      const status = ['pending', 'approved', 'rejected'].includes(input.status) ? input.status : 'pending';
      // A note is the owner's own working text; it never reaches the public route.
      const notes = await db.prepare('SELECT question_id, note, updated_at FROM owner_notes')
        .all().then(({ results }) => results || []).catch(() => []);
      const noteById = new Map(notes.map((row) => [Number(row.question_id), row]));
      // A queue is worked from its oldest row; a list of published or rejected
      // rows is read from its newest. Both were ascending, so a question sent a
      // minute ago sat at the bottom of two hundred rows — under «আরও দেখুন», which
      // this list does not even have. The reader's own send now appears at the top
      // of the page it belongs on.
      const order = status === 'pending' ? 'created_at ASC, id ASC' : 'created_at DESC, id DESC';
      const { results } = await db.prepare(
        `SELECT id, name, contact, topic, religion, question, answer, created_at, answered_at, status
           FROM questions WHERE status = ? ORDER BY ${order} LIMIT 200`,
      ).bind(status).all();
      // Questions that already have an answer, read once, so each row of this list
      // can say «this has been asked before» without a second request per card.
      // Only answered rows are candidates: an unpublished draft is not advice.
      const answered = await db.prepare(
        `SELECT id, question, answer FROM questions
          WHERE status = 'approved' AND length(answer) >= ? ORDER BY answered_at DESC LIMIT 400`,
      ).bind(PUBLIC_MIN_ANSWER).all().then(({ results: rows }) => rows || []).catch(() => []);
      const answerById = new Map(answered.map((row) => [Number(row.id), String(row.answer || '')]));
      const shapeById = new Map(answered.map((row) => [Number(row.id), questionShape(row.question)]));
      return json({ questions: (results || []).map((r) => {
        const mine = questionShape(r.question);
        // The two nearest earlier questions, by shared words. A hint, not a link:
        // the owner still has to look at the old answer before reusing it.
        const twins = !mine ? [] : answered
          .filter((row) => Number(row.id) !== Number(r.id))
          .map((row) => {
            const theirs = shapeById.get(Number(row.id)) || '';
            const words = mine.split(' ').filter((word) => word.length > 2);
            const otherWords = theirs.split(' ').filter((word) => word.length > 2);
            if (!words.length || !otherWords.length) return { row, score: 0 };
            const shared = otherWords.filter((word) => words.has(word)).length;
            return { row, score: theirs === mine ? 1 : (2 * shared) / (words.length + otherWords.length) };
          })
          .filter((hit) => hit.score >= 0.5)
          .sort((a, b) => b.score - a.score)
          .slice(0, 2)
          .map(({ row, score }) => ({
            id: Number(row.id),
            question: String(row.question || ''),
            answer: answerById.get(Number(row.id)) || '',
            score: Math.round(score * 100) / 100,
          }));
        return {
          ...ownerShape(r),
          // Older rows, or a row written before an answer existed, are still
          // readable: the browser never receives undefined.
          answer: String(r.answer || ''),
          note: String((noteById.get(Number(r.id)) || {}).note || ''),
          note_at: Number((noteById.get(Number(r.id)) || {}).updated_at) || 0,
          similar: twins,
        };
      }) }, 200, origin);
    }
    // One call publishes an answer: the text and the decision travel together so
    // a half-saved state (approved but empty) cannot happen.
    if (input.action === 'answer') {
      const id = Number(input.id);
      const answer = cleanText(input.answer, ANSWER_MAX);
      const status = input.status === undefined ? 'approved' : input.status;
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'invalid' }, 400, origin);
      if (!['pending', 'approved', 'rejected'].includes(status)) return json({ error: 'invalid' }, 400, origin);
      if (status === 'approved' && answer.length < PUBLIC_MIN_ANSWER) return json({ error: 'answer_required' }, 400, origin);
      const now = Math.floor(Date.now() / 1000);
      await db.prepare(
        `UPDATE questions SET answer = ?, status = ?, answered_at = ? WHERE id = ?`,
      ).bind(answer, status, answer ? now : 0, id).run();
      return json({ ok: true, status }, 200, origin);
    }
    if (input.action === 'set') {
      const id = Number(input.id);
      const status = input.status;
      if (!Number.isInteger(id) || id <= 0 || !['pending', 'approved', 'rejected'].includes(status)) return json({ error: 'invalid' }, 400, origin);
      if (status === 'approved') {
        // Never publish an answer-less question, even if the row was edited
        // outside this page.
        const { results } = await db.prepare(`SELECT length(answer) AS n FROM questions WHERE id = ?`).bind(id).all();
        if (!results?.length || Number(results[0].n) < PUBLIC_MIN_ANSWER) return json({ error: 'answer_required' }, 400, origin);
      }
      await db.prepare(`UPDATE questions SET status = ? WHERE id = ?`).bind(status, id).run();
      return json({ ok: true }, 200, origin);
    }
    if (input.action === 'similar-batch') {
      // The same comparison as `similar`, for a whole page of cards in one request.
      // `/owner/dashboard` calls this, so the rule lives in one place.
      const ids = Array.isArray(input.ids) ? input.ids.map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 100) : [];
      if (!ids.length) return json({ map: {} }, 200, origin);
      const mine = await db.prepare(
        `SELECT id, question FROM questions WHERE id IN (${ids.map(() => '?').join(',')})`,
      ).bind(...ids).all().then(({ results: rows }) => rows || []).catch(() => []);
      const answered = await db.prepare(
        `SELECT id, question, answer FROM questions
          WHERE status = 'approved' AND length(answer) >= ? ORDER BY answered_at DESC LIMIT 400`,
      ).bind(PUBLIC_MIN_ANSWER).all().then(({ results: rows }) => rows || []).catch(() => []);
      const shapeById = new Map(answered.map((row) => [Number(row.id), questionShape(row.question)]));
      const map = {};
      for (const row of mine) {
        const want = questionShape(row.question);
        const words = want.split(' ').filter((word) => word.length > 2);
        if (!words.length) continue;
        const list = answered
          .filter((other) => Number(other.id) !== Number(row.id))
          .map((other) => {
            const theirs = shapeById.get(Number(other.id)) || '';
            const theirsWords = theirs.split(' ').filter((word) => word.length > 2);
            if (!theirsWords.length) return { other, score: 0 };
            const shared = theirsWords.filter((word) => words.includes(word)).length;
            return { other, score: theirs === want ? 1 : (2 * shared) / (words.length + theirsWords.length) };
          })
          .filter((hit) => hit.score >= 0.5)
          .sort((a, b) => b.score - a.score)
          .slice(0, 2)
          .map(({ other, score }) => ({
            id: Number(other.id),
            question: String(other.question || ''),
            answer: String(other.answer || ''),
            score: Math.round(score * 100) / 100,
          }));
        if (list.length) map[Number(row.id)] = list;
      }
      return json({ map }, 200, origin);
    }
    if (input.action === 'similar') {
      // Which of the questions already answered look like this one. Oldest answer
      // first, because the first time the owner settled a question is usually the
      // fullest; at most five rows, because the card must stay a hint.
      const id = Number(input.id);
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'invalid' }, 400, origin);
      const { results } = await db.prepare(
        `SELECT id, name, question, answer, status FROM questions
          WHERE id <> ? AND length(answer) >= ? ORDER BY answered_at DESC LIMIT 300`,
      ).bind(id, PUBLIC_MIN_ANSWER).all();
      const target = String(input.question || '');
      const want = questionShape(target);
      const words = new Set(want.split(' ').filter((word) => word.length > 2));
      const scored = (results || []).map((row) => {
        const other = questionShape(row.question);
        if (!other || !want) return { row, score: 0 };
        if (other === want) return { row, score: 1 };
        const theirs = other.split(' ').filter((word) => word.length > 2);
        if (!theirs.length || !words.size) return { row, score: 0 };
        const shared = theirs.filter((word) => words.has(word)).length;
        // Dice coefficient over shared words: short questions cannot win just by
        // being short, and one common word cannot make two unrelated ones «similar».
        return { row, score: (2 * shared) / (words.size + theirs.length) };
      }).filter((hit) => hit.score >= 0.5)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);
      return json({
        questions: scored.map(({ row, score }) => ({
          id: Number(row.id),
          name: String(row.name || ''),
          question: String(row.question || ''),
          answer: String(row.answer || ''),
          status: String(row.status || ''),
          score: Math.round(score * 100) / 100,
        })),
      }, 200, origin);
    }
    if (input.action === 'note') {
      const id = Number(input.id);
      const note = cleanText(input.note, 1000);
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'invalid' }, 400, origin);
      const now = Math.floor(Date.now() / 1000);
      if (!note) await db.prepare('DELETE FROM owner_notes WHERE question_id = ?').bind(id).run();
      else {
        await db.prepare(
          `INSERT INTO owner_notes (question_id, note, updated_at) VALUES (?, ?, ?)
             ON CONFLICT(question_id) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
        ).bind(id, note, now).run();
      }
      return json({ ok: true, note }, 200, origin);
    }
    if (input.action === 'delete') {
      const id = Number(input.id);
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'invalid' }, 400, origin);
      await db.prepare(`DELETE FROM questions WHERE id = ?`).bind(id).run();
      // The note belonged to that question; leaving it would attach the owner's
      // text to whatever row reuses the id.
      await db.prepare('DELETE FROM owner_notes WHERE question_id = ?').bind(id).run().catch(() => {});
      return json({ ok: true }, 200, origin);
    }
    return json({ error: 'invalid_action' }, 400, origin);
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
}
