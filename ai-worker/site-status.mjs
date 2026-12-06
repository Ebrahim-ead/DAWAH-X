/**
 * «সাইট সাময়িক বন্ধ» — one switch in the console, and a notice for every reader.
 *
 * What the owner asked for: press **«সাইট বন্ধ করুন»**, choose how long, and
 * anyone opening the site sees a short page saying it is closed until then.
 * Press **«সাইট চালু করুন»** and the site is back at once, without waiting.
 *
 * A closure can also be **booked**: `from` is when the notice starts and `until`
 * when it lifts, so «৫ তারিখ রাত ১০টায় বন্ধ, ৮ তারিখ সকাল ৮টায় খুলবে» is one
 * row. Nothing has to run at the start moment — the browser compares the clock,
 * the same way it compares `until` at the end.
 *
 * Two honest limits, both by design:
 *
 *   1. A static site on GitHub Pages cannot be switched off at the server; there
 *      is no switch of ours to throw. So the notice is a screen drawn by the
 *      site's own `app.js`, on every page, while the Worker says "closed".
 *   2. The truth lives in D1, not in a page: `POST /owner/site-status` writes one
 *      row, `GET /site-status` reads it, and the timestamp decides. When the time
 *      the owner set has passed, the site opens by itself — forgetting to press
 *      «চালু করুন» cannot leave the site shut for good.
 *
 * Failure is open, never closed: if the Worker cannot be reached, the site keeps
 * working exactly as it did. An outage in the Worker is not a reason to hide the
 * site from readers.
 *
 * The console itself is never covered: `admin.html` does not load `app.js`.
 */
import { json, preflight, readJson, cleanText } from './feedback-common.mjs';
import { ensureTables } from './ensure-tables.mjs';
import { samePassword, withinOwnerLimit } from './owner-actions.mjs';

// How long the owner may close the site in one go. A day is the honest unit for
// maintenance; the cap keeps a mistyped number from shutting the site for a year.
const MIN_MINUTES = 5;
const MAX_MINUTES = 7 * 24 * 60;
const REASON_MAX = 140;
// The same owner pressing twice must not queue two writes.
const REPEAT_SECONDS = 5;

const HOUR = 60;
const DAY = 24 * HOUR;
// The one-click lengths the console offers, beside its own "until" field.
export const PRESETS = [30, 2 * HOUR, 1 * DAY, 3 * DAY];

function store(env) {
  for (const name of ['COMMENTS', 'OWN_WRITING']) {
    const db = env?.[name];
    if (db && typeof db.prepare === 'function') return db;
  }
  return null;
}

// The row is a single record (id = 1): there is one site, so there is one state.
// `until` is 0 when the site is open, and a pause never extends itself silently.
function normalise(row, now) {
  const until = Number(row && row.until) || 0;
  const from = Number(row && row.starts_at) || 0;
  const set = Boolean(row && Number(row.closed));
  // A booked closure is "not yet": the console shows it, the reader is not covered.
  const upcoming = set && from > now && until > from;
  const closed = set && until > now && !upcoming;
  return {
    closed,
    until: set && until > now ? until : 0,
    reason: set && until > now ? String(row.reason || '') : '',
    since: closed ? Number(row.since) || 0 : 0,
    // «চালু করুন» pressed early leaves a trace in the console, not in the notice.
    opened_at: Number(row && row.opened_at) || 0,
    // The booked window, for the console — and for a reader whose page opened
    // just before it: `starts_in` is how many ms are left before the notice.
    starts_at: upcoming ? from : 0,
    scheduled: upcoming,
    starts_in: upcoming ? from - now : 0,
  };
}

async function readState(db, now) {
  const row = await db.prepare(
    `SELECT closed, until, reason, since, opened_at, starts_at FROM site_status WHERE id = 1`,
  ).first().catch(() => null);
  return normalise(row, now);
}

/**
 * GET /site-status — what every page reads before it paints.
 *
 * Public, GET, no secret: the answer is the notice the owner wants readers to
 * see anyway. It is cached for no more than a minute so a page opened right after
 * a press is not told the old answer, while a busy site still waits on D1 rarely.
 */
export async function siteStatus(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'GET, OPTIONS');
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  const now = Date.now();
  // Nothing configured is not an error: the site is simply open.
  const state = db ? await readState(db, now) : { closed: false, until: 0, reason: '', since: 0, opened_at: 0, scheduled: false, starts_at: 0, starts_in: 0 };
  const response = json({ ok: true, ...state, now }, 200, origin);
  // Five seconds: a press must reach a reader who reloads, not a minute later.
  // The cost is one tiny D1 read per page view, which is nothing beside the
  // catalogue chunks the same page already downloads.
  response.headers.set('Cache-Control', 'public, max-age=5');
  return response;
}

/**
 * POST /owner/site-status — the two buttons.
 *
 *   { password, action: 'close', minutes }   close for `minutes` from now
 *   { password, action: 'close', until }     close until an absolute moment (ms)
 *   { password, action: 'close', from, until }  book a window that starts later
 *   { password, action: 'open' }             open now, ignoring the set time
 *   { password, action: 'read' }             what the console should show
 *
 * The owner's password is checked here the same way the other owner routes check
 * it: digest-compared, rate limited, and never stored.
 */
export async function ownerSiteStatus(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (typeof env?.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);
  if (ip && !(await withinOwnerLimit(env, ip))) return json({ error: 'rate_limit', retry_after: REPEAT_SECONDS }, 429, origin);

  const parsed = await readJson(request, 4096);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const body = parsed.value || {};
  if (!(await samePassword(env, body.password))) return json({ error: 'incorrect' }, 401, origin);

  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  await ensureTables(db).catch(() => {});
  const now = Date.now();
  const action = String(body.action || 'read');

  if (action === 'read') return json({ ok: true, ...(await readState(db, now)), now }, 200, origin);

  if (action === 'open') {
    await db.prepare(
      `INSERT INTO site_status (id, closed, until, reason, since, opened_at, starts_at)
       VALUES (1, 0, 0, '', 0, ?1, 0)
       ON CONFLICT(id) DO UPDATE SET closed = 0, until = 0, reason = '', since = 0,
         opened_at = ?1, starts_at = 0`,
    ).bind(now).run();
    return json({ ok: true, ...(await readState(db, now)), now }, 200, origin);
  }

  if (action !== 'close') return json({ error: 'invalid_action' }, 400, origin);

  // Either a length in minutes or a pair of absolute moments — never both, never
  // neither. `from` alone is legal: the owner booked the start, not the end.
  const start = Number(body.from) > 0 ? Math.round(Number(body.from)) : 0;
  let until = 0;
  if (Number.isFinite(Number(body.until)) && Number(body.until) > 0) until = Math.round(Number(body.until));
  else if (Number.isFinite(Number(body.minutes)) && Number(body.minutes) > 0) {
    until = (start || now) + Math.round(Number(body.minutes)) * 60 * 1000;
  }
  if (!until) return json({ error: 'invalid_time' }, 400, origin);
  if (start && start >= until) return json({ error: 'invalid_window' }, 400, origin);
  // The window, not the gap between the two presses, is what the limits bound.
  const minutes = Math.round((until - (start || now)) / 60000);
  if (minutes < MIN_MINUTES) return json({ error: 'too_short', min_minutes: MIN_MINUTES }, 400, origin);
  if (minutes > MAX_MINUTES) return json({ error: 'too_long', max_minutes: MAX_MINUTES }, 400, origin);
  // A booked start may be at most a year away; anything further is a typo.
  if (start && start - now > 366 * 24 * 60 * 60 * 1000) return json({ error: 'too_far', max_days: 366 }, 400, origin);

  const reason = cleanText(body.reason, REASON_MAX);
  const previous = await readState(db, now);
  await db.prepare(
    `INSERT INTO site_status (id, closed, until, reason, since, opened_at, starts_at)
     VALUES (1, 1, ?1, ?2, ?3, 0, ?4)
     ON CONFLICT(id) DO UPDATE SET closed = 1, until = ?1, reason = ?2, since = ?3,
       starts_at = ?4, opened_at = 0`,
  ).bind(until, reason, previous.closed && previous.since ? previous.since : now, start).run();
  return json({ ok: true, ...(await readState(db, now)), now }, 200, origin);
}

export { MIN_MINUTES, MAX_MINUTES, REASON_MAX };
