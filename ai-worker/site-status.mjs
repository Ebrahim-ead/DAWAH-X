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
 *
 * **Every change is recorded.** Two SQLite triggers on `site_status` write a row
 * of `site_status_events` for each press — what changed, what it was before, and
 * when — so the history survives even if this file ever forgets to write it. This
 * module adds the two things a trigger cannot know: who pressed (a salted hash,
 * never an IP) and the one event nobody presses — the clock passing `until`, which
 * is recorded the first time a public read notices it.
 */
import { json, preflight, readJson, cleanText, hashedIp } from './feedback-common.mjs';
import { recordAttempt } from './admin-log.mjs';
import { ensureTables } from './ensure-tables.mjs';
import { samePassword, withinOwnerLimit } from './owner-actions.mjs';

// How long the owner may close the site in one go.
//
// There used to be a seven-day ceiling here, and the console said so under the
// two buttons. The owner's answer was plain: he wants the site shut for as long
// as he decides, not for as long as the Worker decides — a long closure is his
// call, not a typo to guard against. So the length is now bounded by the clock
// itself rather than by an arbitrary week: a year is the furthest a single press
// may reach, and anything beyond it is a mistyped number (a 13-digit millisecond
// value pasted into a field, say). Pressing «সাইট বন্ধ করুন» again extends it, so
// even a longer pause needs no second ceiling.
const MIN_MINUTES = 5;
const MAX_DAYS = 365;
const MAX_MINUTES = MAX_DAYS * 24 * 60;
const REASON_MAX = 140;
// The same owner pressing twice must not queue two writes.
const REPEAT_SECONDS = 5;

const HOUR = 60;
const DAY = 24 * HOUR;
// The one-click lengths the console offers, beside its own "until" field. Short
// pauses for maintenance, then the long ones a pause can really need — a week, a
// month, a year — because the owner asked for it to be his decision, not a week's.
export const PRESETS = [30, 2 * HOUR, 1 * DAY, 3 * DAY, 7 * DAY, 30 * DAY, MAX_MINUTES];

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

// The console's history list: newest first, bounded. The timeline view turns the
// stored ms into Dhaka time and a Bengali sentence, so the console does not have
// to repeat that logic (and cannot drift from the database's own answer).
async function readHistory(db, limit) {
  const fromView = () => db.prepare(
    `SELECT id, at, at_dhaka, action, what_happened, reason, start_dhaka, open_dhaka, prev_open_dhaka, source
       FROM site_status_timeline LIMIT ?1`,
  ).bind(limit).all();
  // A database migrated by an older build may hold a view without `at`: the base
  // table is always right, so fall back to it rather than showing an empty list.
  const rows = await fromView().catch(() => db.prepare(
    `SELECT id, at, action,
            datetime(at/1000, 'unixepoch', '+6 hours') AS at_dhaka,
            reason,
            datetime(NULLIF(starts_at,0)/1000, 'unixepoch', '+6 hours') AS start_dhaka,
            datetime(NULLIF(until,0)/1000, 'unixepoch', '+6 hours') AS open_dhaka,
            datetime(NULLIF(prev_until,0)/1000, 'unixepoch', '+6 hours') AS prev_open_dhaka,
            source
       FROM site_status_events ORDER BY at DESC LIMIT ?1`,
  ).bind(limit).all().catch(() => ({ results: [] })));
  const list = (rows && rows.results) || [];
  // The view carries the Bengali sentence; the fallback does not, so add it here
  // with the same wording (one table of words, kept beside the schema's own).
  const words = {
    closed: 'সাইট বন্ধ করা হলো', opened: 'সাইট চালু করা হলো',
    opened_early: 'নির্ধারিত সময়ের আগেই চালু করা হলো',
    scheduled: 'ভবিষ্যতের জন্য বন্ধ নির্ধারিত হলো',
    rescheduled: 'নির্ধারিত সময় বদলানো হলো', extended: 'বন্ধের সময় বাড়ানো হলো',
    reason: 'কারণ বদলানো হলো', cancelled: 'নির্ধারিত বন্ধ বাতিল হলো',
    expired: 'সময় ফুরিয়ে সাইট নিজেই খুলে গেল', restored: 'সাইট চালু অবস্থায় ফেরানো হলো',
  };
  return list.map((row) => ({ ...row, what_happened: row.what_happened || words[row.action] || row.action }));
}

// Who pressed the switch. The IP is never stored: it is turned into a hash with a
// rotating salt (the same helper the comment box uses), so one address cannot be
// recognised across days and no address is ever written down.
async function pressHash(request) {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return '';
  try {
    const { hash } = await hashedIp(ip, Date.now());
    return hash;
  } catch (_) {
    return '';
  }
}

// The two lists the console shows must not tell different stories: the closure
// history is written by the database's triggers, and «কে কী করল» by the console's
// own log — but the switch was missing from the second one entirely, so an owner
// reading the change log would not see that they had closed the site. One row,
// bounded like every other line (`owner-actions.mjs` keeps the last five hundred).
const LOG_WORDS = {
  closed: 'সাইট বন্ধ', opened: 'সাইট চালু', opened_early: 'আগেই চালু',
  scheduled: 'বন্ধ নির্ধারিত', rescheduled: 'সময় বদলানো', cancelled: 'নির্ধারিত বন্ধ বাতিল',
  expired: 'সময় ফুরিয়ে খুলেছে',
};
async function logPress(db, action, state, now) {
  try {
    await db.prepare(
      'INSERT INTO owner_log (kind, row_id, action, title, created_at) VALUES (?, ?, ?, ?, ?)',
    ).bind('site_status', 1, String(action || ''),
      (LOG_WORDS[action] || 'সাইটের অবস্থা বদল') + (state && state.reason ? ' · ' + state.reason : ''),
      Math.floor(now / 1000)).run();
    await db.prepare('DELETE FROM owner_log WHERE id NOT IN (SELECT id FROM owner_log ORDER BY id DESC LIMIT 500)').run();
  } catch (_) { /* a missing log table is a missing line, never a failed press */ }
}

// Bookkeeping a trigger cannot do: who, which action, and how many writes. Kept
// separate from the state write so the trigger fires once, on the change itself.
async function stamp(db, byHash, action) {
  await db.prepare(
    `UPDATE site_status
        SET updated_at = ?1, version = version + 1, last_action = ?2,
            created_at = CASE WHEN created_at = 0 THEN ?1 ELSE created_at END,
            by_ip_hash = CASE WHEN ?3 <> '' THEN ?3 ELSE by_ip_hash END
      WHERE id = 1`,
  ).bind(Date.now(), action, byHash || '').run().catch(() => {});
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
  // The site is read by *every* page view, so this route is the one place where a
  // saved round trip is worth real milliseconds. The migration is not read here:
  // `site_status` has existed since the first deploy that shipped the switch, and
  // the columns this route reads are the original ones. Only the writes (below)
  // need the full migration, and they run it themselves.
  //
  // Nothing configured is not an error: the site is simply open.
  const state = db ? await readState(db, now) : { closed: false, until: 0, reason: '', since: 0, opened_at: 0, scheduled: false, starts_at: 0, starts_in: 0 };
  // The clock passing `until` is an event too, and it is the one nobody presses.
  // The first public read after it records it (once — the update leaves nothing
  // for the next read to record) and clears the row, so the history says «সময়
  // ফুরিয়ে সাইট নিজেই খুলে গেল» instead of the pause simply vanishing.
  if (db && state.closed === false && Number(state.until) === 0) {
    const stale = await db.prepare(
      `SELECT until, reason FROM site_status WHERE id = 1 AND closed = 1 AND until > 0 AND until <= ?1`,
    ).bind(now).first().catch(() => null);
    if (stale) {
      // The row is written first and the trigger then classifies it. A separate
      // INSERT afterwards used to add a *second* line for the same moment
      // («নিজেই খুলে গেল» beside «চালু করা হলো»), which made the record look like
      // two events. One UPDATE, one line, labelled `expired` by the trigger's own
      // `last_action`, and the old `until` kept in `prev_until` so the record still
      // says when the pause was supposed to end.
      await db.prepare(
        `UPDATE site_status SET closed = 0, until = 0, reason = '', since = 0, starts_at = 0,
           updated_at = ?1, version = version + 1, last_action = 'expired'
         WHERE id = 1 AND closed = 1 AND until <= ?1`,
      ).bind(now).run().catch(() => {});
    }
  }
  // Only what a notice needs. The full state also carries `opened_at` and
  // `starts_in`, which the console wants and a reader never reads; dropping them
  // keeps this answer at roughly a hundred bytes, and it is the one thing every
  // page of the site downloads.
  const brief = {
    closed: state.closed,
    until: state.closed || state.scheduled ? state.until : 0,
    starts_at: state.starts_at,
    reason: state.closed || state.scheduled ? state.reason : '',
  };
  const response = json({ ok: true, ...brief, now }, 200, origin);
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
 *   { password, action: 'history' }          every past press, newest first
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
  if (!(await samePassword(env, body.password))) {
    // «নিরাপত্তা»: a wrong password here is a knock on the owner's door, and the
    // log is the only place it is remembered. Recording never throws and never
    // delays the 401 the caller has always received.
    await recordAttempt(env, request, 'fail', { hit: body.hit });
    return json({ error: 'incorrect' }, 401, origin);
  }

  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  // The migration now survives a column that already exists (see ensure-tables.mjs),
  // so a false here means a real schema problem — a read-only binding, or a
  // database whose columns are older than this build. Saying so is the difference
  // between «কাজটি হলো না» and «ডাটাবেজ প্রস্তুত হয়নি» on the console, and it is
  // the one answer the owner can act on.
  const migrated = await ensureTables(db).catch(() => false);
  const now = Date.now();
  const action = String(body.action || 'read');

  if (action === 'read') return json({ ok: true, ...(await readState(db, now)), now }, 200, origin);

  // The record the owner asked for: when the site was closed, when it opened (or
  // will open), who pressed, and why — read from the view the triggers feed.
  if (action === 'history') {
    const limit = Math.min(Math.max(Number(body.limit) || 30, 1), 200);
    return json({ ok: true, events: await readHistory(db, limit), ...(await readState(db, now)), now }, 200, origin);
  }

  // A write is the one thing that cannot be faked: the columns the two UPSERTs
  // name (`cancelled_at`, `updated_at`, …) must exist. Better a clear refusal the
  // console can explain than a 500 that reads as «কাজটি হলো না».
  if (!migrated) return json({ error: 'schema_outdated' }, 503, origin);

  if (action === 'open') {
    // A booked (not yet started) closure is being cancelled, not opened early.
    // The marker travels in the same statement as the state change, so the trigger
    // fires once and writes one line — «বাতিল», not a phantom rescheduling first.
    const before = await readState(db, now);
    const cancelledAt = before.scheduled ? now : 0;
    await db.prepare(
      `INSERT INTO site_status (id, closed, until, reason, since, opened_at, starts_at, cancelled_at)
       VALUES (1, 0, 0, '', 0, ?1, 0, ?2)
       ON CONFLICT(id) DO UPDATE SET closed = 0, until = 0, reason = '', since = 0,
         opened_at = ?1, starts_at = 0,
         cancelled_at = CASE WHEN ?2 > 0 THEN ?2 ELSE site_status.cancelled_at END`,
    ).bind(now, cancelledAt).run();
    await stamp(db, await pressHash(request), cancelledAt ? 'cancel' : 'open');
    const after = await readState(db, now);
    // A cancelled booking and a running closure are different lines in the log,
    // exactly as they are in the history beside it.
    await logPress(db, cancelledAt ? 'cancelled' : (after.closed ? 'closed' : 'opened'), after, now);
    return json({ ok: true, ...after, now }, 200, origin);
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
    `INSERT INTO site_status (id, closed, until, reason, since, opened_at, starts_at, cancelled_at)
     VALUES (1, 1, ?1, ?2, ?3, 0, ?4, 0)
     ON CONFLICT(id) DO UPDATE SET closed = 1, until = ?1, reason = ?2, since = ?3,
       starts_at = ?4, opened_at = 0, cancelled_at = 0`,
  ).bind(until, reason, previous.closed && previous.since ? previous.since : now, start).run();
  await stamp(db, await pressHash(request), start > now ? 'scheduled' : 'closed');
  const after = await readState(db, now);
  await logPress(db, start > now ? 'scheduled' : 'closed', after, now);
  return json({ ok: true, ...after, now }, 200, origin);
}

export { MIN_MINUTES, MAX_MINUTES, REASON_MAX };
