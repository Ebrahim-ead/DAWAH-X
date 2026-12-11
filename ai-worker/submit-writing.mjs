// Reader-submitted articles, stored in the dawahx_writings database.
//
// A submission is private by design: nothing here is ever published
// automatically and the public route never returns stored rows. The owner reads
// submissions in admin.html (or in the D1 dashboard) and, if a text is good,
// copies it into `tools/manual/` for the normal reviewed import.
//
// The email address is optional, is used only to reply, and is never returned
// to a browser that did not send the owner's password.
import {json, preflight, readJson, withinLimit, hashedIp, cleanText, looksLikeSpam} from './feedback-common.mjs';
import { recordAttempt } from './admin-log.mjs';

const BODY_MIN = 500;
const BODY_MAX = 20000;
// বাংলা UTF-8-এ প্রতি অক্ষরে ৩ বাইট — ২০,০০০ অক্ষরের লেখা JSON-খামসহ ~৬০,০০০ বাইট।
// আগে এই সীমা ছিল ৪০,০০০ বাইট, তাই ১৩,২৬৭ অক্ষরের বেশি প্রতিটি বাংলা লেখা
// সার্ভারে পৌঁছানোর আগেই ৪১৩ হয়ে ঝরে যেত (কাউন্টার ঠিক থাকলেও জমা হতো না)।
const BODY_BYTES = BODY_MAX * 3 + 4096;
const SECTIONS = new Set(['ইসলামিক', 'নাস্তিকতা', 'আকীদা', 'ইবাদত', 'পরিবার', 'সমাজ', 'অন্যান্য']);
const EMAIL = /^[^\s@]{1,64}@[^\s@.]+(?:\.[^\s@.]+)+$/;

function store(env) {
  const db = env?.WRITINGS;
  return db && typeof db.prepare === 'function' ? db : null;
}

export async function submitWriting(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);

  const parsed = await readJson(request, BODY_BYTES);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;

  // Hidden field: a filled value means a bot. Report success without writing.
  if (typeof input.website === 'string' && input.website.trim()) return json({ saved: true }, 200, origin);
  // অক্ষর-সীমা বাইট-সীমার আগে দেখানো হয়, যাতে বার্তাটি "অনেক বড়" নয় বরং "কত অক্ষর" বলে।
  if (typeof input.body === 'string' && [...input.body.trim()].length > BODY_MAX) {
    return json({ error: 'body_too_long', max: BODY_MAX, length: [...input.body.trim()].length }, 400, origin);
  }

  const name = cleanText(input.name, 80);
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const title = cleanText(input.title, 200);
  const section = typeof input.section === 'string' && SECTIONS.has(input.section.trim()) ? input.section.trim() : 'ইসলামিক';
  const body = cleanText(input.body, BODY_MAX);

  if (name.length < 2) return json({ error: 'name_required' }, 400, origin);
  if (title.length < 4) return json({ error: 'title_required' }, 400, origin);
  if (email && !EMAIL.test(email)) return json({ error: 'invalid_email' }, 400, origin);
  if (body.length < BODY_MIN) return json({ error: 'body_too_short', min: BODY_MIN }, 400, origin);
  if (looksLikeSpam(body)) return json({ error: 'rejected_text' }, 400, origin);
  // The consent checkbox is the reader's own statement; it is required and
  // stored as part of the record's meaning, not re-asked later.
  if (input.own !== true) return json({ error: 'consent_required' }, 400, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (!(await withinLimit(env, 'SUBMIT_WRITING_LIMITER', ip))) return json({ error: 'rate_limit' }, 429, origin);

  const now = Math.floor(Date.now() / 1000);
  const { hash, salt } = await hashedIp(ip);

  // One submission per reader per 10 minutes: a genuine second article is rare,
  // a repeated POST or an over-eager retry is not.
  const { results: recent } = await db.prepare(
    `SELECT id FROM submissions WHERE ip_hash = ? AND created_at > ? LIMIT 1`,
  ).bind(hash, now - 600).all();
  if (recent && recent.length) return json({ error: 'rate_limit' }, 429, origin);

  try {
    await db.prepare(
      `INSERT INTO submissions (name, email, title, section, body, created_at, status, ip_hash, salt)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    ).bind(name, email, title, section, body, now, hash, salt).run();
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
  return json({ saved: true, pending: true }, 200, origin);
}

// Owner-only review list. Same password as the comment moderation, compared by
// fixed-length digests; the response is the only place an email is returned.
export async function reviewWritings(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return json({ error: 'invalid' }, 415, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (!(await withinLimit(env, 'ADMIN_LIMITER', ip))) return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);

  const parsed = await readJson(request, 4000);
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

  try {
    if (input.action === 'list') {
      const status = ['pending', 'accepted', 'rejected'].includes(input.status) ? input.status : 'pending';
      // Oldest first for the queue, newest first for everything else: a writing
      // sent a minute ago must not hide below a hundred older rows.
      const order = status === 'pending' ? 'created_at ASC, id ASC' : 'created_at DESC, id DESC';
      const { results } = await db.prepare(
        `SELECT id, name, email, title, section, body, created_at, status, note
           FROM submissions WHERE status = ? ORDER BY ${order} LIMIT 100`,
      ).bind(status).all();
      return json({ submissions: (results || []).map(r => ({
        id: Number(r.id), name: r.name, email: r.email, title: r.title, section: r.section,
        body: r.body, created_at: Number(r.created_at) || 0, status: r.status, note: r.note,
      })) }, 200, origin);
    }
    if (input.action === 'set') {
      const id = Number(input.id);
      const status = input.status;
      const note = cleanText(input.note, 1000);
      if (!Number.isInteger(id) || id <= 0 || !['pending', 'accepted', 'rejected'].includes(status)) return json({ error: 'invalid' }, 400, origin);
      await db.prepare(`UPDATE submissions SET status = ?, note = ? WHERE id = ?`).bind(status, note, id).run();
      return json({ ok: true }, 200, origin);
    }
    return json({ error: 'invalid_action' }, 400, origin);
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
}
