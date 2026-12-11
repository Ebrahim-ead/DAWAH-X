// Reader comments on an article, stored in the dawahx_comments database.
//
// Moderation is on by default: a new comment is written with status 'pending'
// and is only returned by the public list after the owner approves it in
// admin.html. Nothing a reader writes is ever inserted into the page as HTML;
// the browser uses textContent only.
import {json, preflight, readJson, withinLimit, hashedIp, cleanText, looksLikeSpam} from './feedback-common.mjs';
import { recordAttempt } from './admin-log.mjs';

const KEY = /^[a-f0-9]{14}$/;
const BODY_MAX = 1200;
const NAME_MAX = 60;
const LIST_MAX = 100;

// Long enough to outwait a double submit, short enough to allow a real reply.
const DUPLICATE_SECONDS = 10 * 60;

function store(env) {
  const db = env?.COMMENTS;
  return db && typeof db.prepare === 'function' ? db : null;
}

function shape(row) {
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    body: String(row.body || ''),
    created_at: Number(row.created_at) || 0,
  };
}

async function publicList(db, article, origin) {
  const { results } = await db.prepare(
    `SELECT id, name, body, created_at FROM comments
      WHERE article = ? AND status = 'approved'
      ORDER BY created_at ASC, id ASC LIMIT ?`,
  ).bind(article, LIST_MAX).all();
  return json({ article, comments: (results || []).map(shape) }, 200, origin);
}

async function addComment(db, env, request, origin) {
  const parsed = await readJson(request, 8000);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;

  // Honeypot: a hidden field no person fills in. Answer as if saved so a bot
  // gets no signal, but store nothing.
  if (typeof input.website === 'string' && input.website.trim()) return json({ saved: true, pending: true }, 200, origin);

  const article = typeof input.article === 'string' ? input.article.trim().toLowerCase() : '';
  if (!KEY.test(article)) return json({ error: 'invalid_article' }, 400, origin);
  const body = cleanText(input.body, BODY_MAX);
  const name = cleanText(input.name, NAME_MAX) || '';
  if (body.length < 2) return json({ error: 'too_short' }, 400, origin);
  if (looksLikeSpam(body)) return json({ error: 'rejected_text' }, 400, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (!(await withinLimit(env, 'COMMENT_LIMITER', ip))) return json({ error: 'rate_limit' }, 429, origin);

  const now = Math.floor(Date.now() / 1000);
  const { hash, salt } = await hashedIp(ip);

  // The same reader pressing "send" twice (or a scripted repeat) must not get
  // two identical rows; the first one is still waiting for approval.
  const { results: recent } = await db.prepare(
    `SELECT id FROM comments WHERE ip_hash = ? AND article = ? AND body = ? AND created_at > ? LIMIT 1`,
  ).bind(hash, article, body, now - DUPLICATE_SECONDS).all();
  if (recent && recent.length) return json({ saved: true, pending: true, duplicate: true }, 200, origin);

  await db.prepare(
    `INSERT INTO comments (article, name, body, created_at, status, ip_hash, salt)
     VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
  ).bind(article, name, body, now, hash, salt).run();

  return json({ saved: true, pending: true }, 200, origin);
}

export async function comments(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'GET, POST, OPTIONS');
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  const article = (new URL(request.url).searchParams.get('article') || '').trim().toLowerCase();

  if (request.method === 'GET') {
    if (!KEY.test(article)) return json({ error: 'invalid_article' }, 400, origin);
    try {
      return await publicList(db, article, origin);
    } catch (_) {
      return json({ error: 'unavailable' }, 503, origin);
    }
  }
  if (request.method === 'POST') {
    try {
      return await addComment(db, env, request, origin);
    } catch (_) {
      // A schema problem and a storage problem must both fail closed and stay
      // indistinguishable to the caller; the text is never shown on the site
      // without the owner's approval anyway.
      return json({ error: 'unavailable' }, 503, origin);
    }
  }
  return json({ error: 'method' }, 405, origin);
}

// Owner-only moderation, used by admin.html. The password is a Worker secret
// and is compared through fixed-length digests, never echoed back.
export async function moderateComments(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return json({ error: 'invalid' }, 415, origin);
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);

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
      const status = ['pending', 'approved', 'rejected'].includes(input.status) ? input.status : 'pending';
      const { results } = await db.prepare(
        `SELECT id, article, name, body, created_at, status FROM comments
          WHERE status = ? ORDER BY created_at ASC, id ASC LIMIT 200`,
      ).bind(status).all();
      return json({ comments: (results || []).map(r => ({ ...shape(r), article: r.article, status: r.status })) }, 200, origin);
    }
    if (input.action === 'set') {
      const id = Number(input.id);
      const status = input.status;
      if (!Number.isInteger(id) || id <= 0 || !['pending', 'approved', 'rejected'].includes(status)) return json({ error: 'invalid' }, 400, origin);
      await db.prepare(`UPDATE comments SET status = ? WHERE id = ?`).bind(status, id).run();
      return json({ ok: true }, 200, origin);
    }
    if (input.action === 'delete') {
      const id = Number(input.id);
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'invalid' }, 400, origin);
      await db.prepare(`DELETE FROM comments WHERE id = ?`).bind(id).run();
      return json({ ok: true }, 200, origin);
    }
    return json({ error: 'invalid_action' }, 400, origin);
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
}
