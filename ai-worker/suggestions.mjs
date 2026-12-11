// «পরামর্শ» — a suggestion, or a report about something broken on the site.
//
// The form lives in the shared footer, so it is on every page and open to every
// reader: no account, no password, no permission. Two kinds are welcome and the
// copy says so — an idea that would make the site better, and a problem the
// reader ran into (a broken link, a page that will not load, a wrong number).
//
// The owner reads the list in admin.html and either marks it «দেখা হয়েছে» or
// dismisses it with «বাতিল». A dismissal is a real write: the row moves to
// 'rejected' and leaves the queue, so the list only ever shows what is still
// waiting. Nothing a reader writes is ever published anywhere: this section has
// no public list at all, only a reply to the person who sent it.
//
// The table is created by the same request that needs it (ensure-tables.mjs), so
// there is no terminal step and no manual migration for the owner.
import {json, preflight, readJson, withinLimit, hashedIp, cleanText, looksLikeSpam} from './feedback-common.mjs';
import { recordAttempt } from './admin-log.mjs';
import {ensureTables} from './ensure-tables.mjs';
import {limitUnlessInternal} from './internal-call.mjs';

const BODY_MAX = 1200;
const BODY_MIN = 5;
const NAME_MAX = 80;
const KIND_MAX = 60;
const NOTE_MAX = 1000;
const LIST_MAX = 100;

// The same reader pressing «পাঠান» twice must not create two rows. The first one
// is already waiting for the owner, so answering «saved» again is honest.
const DUPLICATE_SECONDS = 10 * 60;

// The three choices the footer form offers. A free-text `kind` is refused rather
// than stored: the console groups the list by these words.
const KINDS = ['সাইট সুন্দর করার পরামর্শ', 'সাইটে সমস্যা', 'অন্য কিছু'];

const STATUSES = ['pending', 'seen', 'rejected'];

// The table shares the comments database, so either binding answers for it: some
// deployments set only one of them and both point at the same D1 database.
function store(env) {
  for (const name of ['COMMENTS', 'OWN_WRITING']) {
    const db = env?.[name];
    if (db && typeof db.prepare === 'function') return db;
  }
  return null;
}

function shape(row) {
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    kind: String(row.kind || ''),
    body: String(row.body || ''),
    created_at: Number(row.created_at) || 0,
    status: String(row.status || 'pending'),
    note: String(row.note || ''),
  };
}

async function addSuggestion(db, env, request, origin) {
  const parsed = await readJson(request, BODY_MAX * 3 + 2048); // বাংলা ৩ বাইট/অক্ষর
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;

  // Honeypot: a hidden field no person fills in. Answer as if saved so a bot
  // learns nothing, and store nothing.
  if (typeof input.website === 'string' && input.website.trim()) return json({ saved: true }, 200, origin);

  const body = cleanText(input.body, BODY_MAX);
  const name = cleanText(input.name, NAME_MAX);
  const asked = cleanText(input.kind, KIND_MAX);
  const kind = KINDS.includes(asked) ? asked : KINDS[0];

  if (body.length < BODY_MIN) return json({ error: 'too_short' }, 400, origin);
  if (looksLikeSpam(body)) return json({ error: 'rejected_text' }, 400, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (!(await withinLimit(env, 'SUGGESTION_LIMITER', ip))) return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);

  const now = Math.floor(Date.now() / 1000);
  const { hash, salt } = await hashedIp(ip);

  const { results: recent } = await db.prepare(
    `SELECT id FROM suggestions WHERE ip_hash = ? AND body = ? AND created_at > ? LIMIT 1`,
  ).bind(hash, body, now - DUPLICATE_SECONDS).all();
  if (recent && recent.length) return json({ saved: true, duplicate: true }, 200, origin);

  await db.prepare(
    `INSERT INTO suggestions (name, kind, body, created_at, status, note, ip_hash, salt)
     VALUES (?, ?, ?, ?, 'pending', '', ?, ?)`,
  ).bind(name, kind, body, now, hash, salt).run();

  return json({ saved: true, pending: true }, 200, origin);
}

/**
 * The footer's one route. A POST stores a suggestion; there is deliberately no
 * GET: nothing here is public, so a reader can never read what another reader
 * sent — or learn that a row exists.
 */
export async function submitSuggestion(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  // The table is created on first use; a failure here is reported by the insert
  // below, so a cold database still answers honestly instead of 500-ing.
  if (typeof ensureTables === 'function') await ensureTables(db);
  try {
    return await addSuggestion(db, env, request, origin);
  } catch (_) {
    // A storage fault and a missing table both fail closed and look the same: the
    // reader is told to try later, and nothing half-written is reported as saved.
    return json({ error: 'unavailable' }, 503, origin);
  }
}

/**
 * Owner-only: the list, and the one write the section needs.
 *
 *   `list` — one status (pending by default), newest first, with the counts of
 *            each status so the section's head can say «৩ নতুন · ১১ মোট».
 *   `set`  — `status` is 'seen' (looked at) or 'rejected' (the «বাতিল» press);
 *            `pending` puts a dismissed suggestion back in the queue.
 *
 * The same password secret and the same fixed-length digest comparison as every
 * other owner route; nothing is echoed back.
 */
export async function reviewSuggestions(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return json({ error: 'invalid' }, 415, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  // See questions.mjs: an internal read rides on the token the dashboard spent.
  if (!(await limitUnlessInternal(request, () => withinLimit(env, 'ADMIN_LIMITER', ip)))) {
    return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);
  }

  // A suggestion's own text and the owner's note are both bounded, so this is a
  // little larger than the comment route's body.
  const parsed = await readJson(request, (NOTE_MAX + BODY_MAX) * 3 + 4096);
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

  // Schema work only after the password is right, like every other owner route.
  if (typeof ensureTables === 'function') await ensureTables(db);

  try {
    if (input.action === 'list') {
      const status = STATUSES.includes(input.status) ? input.status : 'pending';
      const { results } = await db.prepare(
        `SELECT id, name, kind, body, created_at, status, note FROM suggestions
          WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
      ).bind(status, LIST_MAX).all();
      const counts = { pending: 0, seen: 0, rejected: 0 };
      try {
        const { results: tally } = await db.prepare(
          'SELECT status, COUNT(*) AS n FROM suggestions GROUP BY status',
        ).all();
        for (const row of tally || []) {
          const key = String(row.status || '');
          if (key in counts) counts[key] = Number(row.n) || 0;
        }
      } catch (_) {
        // A count that cannot be read is a missing number, never a failed list.
      }
      return json({ suggestions: (results || []).map(shape), status, counts }, 200, origin);
    }

    if (input.action === 'set') {
      const id = Number(input.id);
      const status = String(input.status || '');
      if (!Number.isInteger(id) || id <= 0 || !STATUSES.includes(status)) return json({ error: 'invalid' }, 400, origin);
      // The note is the owner's own working text; it never reaches any public
      // route because there is none for this table.
      if (typeof input.note === 'string') {
        const note = cleanText(input.note, NOTE_MAX);
        await db.prepare('UPDATE suggestions SET status = ?, note = ? WHERE id = ?').bind(status, note, id).run();
      } else {
        await db.prepare('UPDATE suggestions SET status = ? WHERE id = ?').bind(status, id).run();
      }
      return json({ ok: true, status }, 200, origin);
    }

    // «মুছে ফেলা» — offered beside «বাতিল» for something that is not a suggestion
    // at all (a machine-written line, a string of numbers). It is a real delete.
    if (input.action === 'delete') {
      const id = Number(input.id);
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'invalid' }, 400, origin);
      await db.prepare('DELETE FROM suggestions WHERE id = ?').bind(id).run();
      return json({ ok: true }, 200, origin);
    }

    return json({ error: 'invalid_action' }, 400, origin);
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
}
