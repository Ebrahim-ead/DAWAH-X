// «নিরাপত্তা» — what the console knows about people trying the owner's door.
//
// The brief was direct: whoever types the wrong password, bring back as much
// information about them as can honestly be had. This module collects that.
//
// What is stored, and why each field earns its place:
//
//   at            — when the attempt happened (epoch seconds)
//   ip            — the address Cloudflare saw, as text. This is the field the
//                   owner actually asked for.
//   country       — cf-ipcountry: a two-letter ISO code, no lookup needed
//   city, region  — cf-ipcity / cf-region, when the plan carries them
//   asn, org      — cf-asn / cf-asnorg: the network, which is often more useful
//                   than the city (an ISP or a VPN is recognisable here)
//   ua, browser…  — the User-Agent, plus what it parses to: kind, OS, version
//   device        — a short build string from Client Hints, when the browser sent it
//   lang, tz      — Accept-Language and the browser's own timezone
//   screen        — display size, if the client-side probe reached us
//   path, method  — which route was tried
//   outcome       — 'fail' or 'ok'
//   attempts      — how many failures from this IP in the last ten minutes
//
// What is NEVER stored, in any form, hashed or not: the password that was
// typed. A digest of a wrong guess is still a password — people mistype another
// site's password here, and a short wrong password can be brute-forced back from
// its hash. The comparison in `samePassword` stays exactly as it was: digests,
// compared in fixed time, then thrown away.
//
// The IP is the one field with a deliberate memory limit: a daily sweep clears
// the raw address after RETENTION_DAYS and keeps a salted hash instead, so a
// returning attacker can still be recognised without the owner holding a
// stranger's address forever. Everything else is kept, because it is what makes
// the log useful months later.
import { json, preflight, readJson } from './feedback-common.mjs';
import { ensureTables } from './ensure-tables.mjs';
import { recordAttempt, RETENTION_DAYS, WINDOW_MINUTES, MAX_ROWS } from './admin-log.mjs';

// --- the owner's read route -------------------------------------------------

// Addresses older than RETENTION_DAYS lose their raw form. The hash keeps the
// pattern visible («the same address came back») without keeping the address.
async function sweep(db, now) {
  const cutoff = now - RETENTION_DAYS * 24 * 60 * 60;
  try {
    const { results } = await db.prepare(
      `SELECT id, ip FROM admin_logins WHERE ip <> '' AND at < ? LIMIT 200`,
    ).bind(cutoff).all();
    for (const row of results || []) {
      const digest = await crypto.subtle.digest(
        'SHA-256', new TextEncoder().encode('dawahx-log|' + row.ip),
      );
      const hash = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
      await db.prepare('UPDATE admin_logins SET ip = ?, ip_hashed = 1 WHERE id = ?')
        .bind('h:' + hash.slice(0, 24), row.id).run();
    }
  } catch (_) {}
}

// The one header this route needs. The collector has its own copy for the same
// reason the modules are split: neither should reach into the other for a line.
function header(request, name) {
  const value = request.headers.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

async function samePassword(env, supplied) {
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return false;
  if (typeof supplied !== 'string' || !supplied || supplied.length > 200) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(supplied)),
    crypto.subtle.digest('SHA-256', encoder.encode(env.ADMIN_PASSWORD)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/**
 * `POST /admin/security` — { password, limit? } → the newest rows, plus a summary
 * the panel can put above them. Reading the log is itself an admin action, so it
 * costs one limiter token and needs the password like every other admin route.
 */
export async function adminSecurity(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const db = env?.COMMENTS || env?.WRITINGS;
  if (!db || typeof db.prepare !== 'function') return json({ error: 'unavailable' }, 503, origin);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);

  const limiter = env?.ADMIN_LIMITER;
  const ip = header(request, 'CF-Connecting-IP');
  if (typeof limiter?.limit === 'function' && ip) {
    try {
      if (!(await limiter.limit({ key: ip })).success) return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);
    } catch (_) {}
  }

  const parsed = await readJson(request, 4000);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value || {};
  if (!(await samePassword(env, input.password))) {
    // A wrong password here is also a knock, and it is recorded as one — the same
    // as a wrong password at the sign-in form.
    await recordAttempt(env, request, 'fail', { hit: input.hit });
    return json({ error: 'incorrect' }, 401, origin);
  }

  await ensureTables(db);
  const now = Math.floor(Date.now() / 1000);
  await sweep(db, now);
  const limit = Math.min(Math.max(Number(input.limit) || 200, 1), MAX_ROWS);

  let rows = [];
  try {
    const out = await db.prepare(
      `SELECT * FROM admin_logins ORDER BY at DESC, id DESC LIMIT ?`,
    ).bind(limit).all();
    rows = out.results || [];
  } catch (_) {
    rows = []; // no table yet on a brand-new database: an empty log, not an error
  }

  // Summary: what the owner wants to know at a glance, from the same rows. Only
  // failures are written now, so there is no success count and no «last sign-in»:
  // the log is the list of wrong passwords, and a number that can only ever be
  // zero would be a lie dressed as information.
  const dayAgo = now - 24 * 60 * 60;
  const hourAgo = now - 60 * 60;
  const failures = rows.filter((r) => r.outcome === 'fail');
  const addresses = new Map();
  for (const row of rows) {
    const key = row.ip || '';
    if (!key) continue;
    const seen = addresses.get(key);
    if (seen) seen.fails += 1;
    else addresses.set(key, {
      ip: key,
      hashed: Boolean(row.ip_hashed),
      country: row.country || '',
      city: row.city || '',
      org: row.org || '',
      fails: 1,
      last: row.at,
    });
  }
  // The addresses that tried most often, newest first among equals — the one
  // question the list of rows cannot answer without counting by hand.
  const worst = [...addresses.values()].sort((a, b) => b.fails - a.fails || b.last - a.last).slice(0, 10);
  const summary = {
    total: failures.length,
    fails: failures.length,
    fails_24h: failures.filter((r) => r.at >= dayAgo).length,
    fails_1h: failures.filter((r) => r.at >= hourAgo).length,
    // Distinct addresses in the last day — the difference between one curious
    // person and a crowd.
    ips_24h: new Set(failures.filter((r) => r.at >= dayAgo && r.ip).map((r) => r.ip)).size,
    ips_total: addresses.size,
    last_fail: failures[0] || null,
    first_fail: failures[failures.length - 1] || null,
    worst,
    retention_days: RETENTION_DAYS,
    window_minutes: WINDOW_MINUTES,
  };

  return json({ log: rows, summary, now }, 200, origin);
}
