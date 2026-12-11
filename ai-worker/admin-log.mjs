// Remembering a knock on the owner's door — the writing half of «নিরাপত্তা».
//
// Kept apart from admin-security.mjs (which reads the log for the console) for one
// reason: every admin route imports this, and the read route should not be pulled
// into that import graph. There is no circular dependency here — this module needs
// only `ensure-tables`, which needs nothing.
//
// Only failures are kept. A correct password is not a knock on the door, and the
// owner asked for the wrong ones — so a successful sign-in writes nothing at all.
// `recordAttempt` is called from the failure branches and nowhere else; the table
// still accepts `outcome = 'ok'` so rows written by an earlier build read back
// without a migration.
//
// The rule that shapes the whole file: **the typed password is never stored, in
// any form, hashed or not.** A digest of a wrong guess is still a password —
// people autofill another site's password here, and a short wrong password can be
// brute-forced back from its hash. So the comparison elsewhere stays exactly as it
// was (two digests, compared in fixed time, then thrown away) and only the
// circumstances of the attempt are written down.
import { ensureTables } from './ensure-tables.mjs';

export const RETENTION_DAYS = 30;
export const MAX_ROWS = 500;
export const WINDOW_MINUTES = 10;

// --- reading the request ----------------------------------------------------

function header(request, name) {
  const value = request.headers.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

// Cloudflare is generous with what it will tell us about a request. Take what is
// there and leave the rest empty: a field the plan does not carry is not a
// failure, and an empty string is honest about never having received it.
function location(request) {
  const decode = (v) => {
    if (!v) return '';
    // Some of these arrive percent-encoded (a city with a space, for example).
    try { return decodeURIComponent(v).slice(0, 120); } catch (_) { return v.slice(0, 120); }
  };
  return {
    ip: header(request, 'CF-Connecting-IP') || '',
    country: header(request, 'CF-IPCountry').toUpperCase().slice(0, 2),
    region: decode(header(request, 'CF-Region')),
    city: decode(header(request, 'CF-IPCity') || header(request, 'CF-City')),
    postal: decode(header(request, 'CF-Postal-Code')).slice(0, 20),
    lat: header(request, 'CF-IPLatitude').slice(0, 12),
    lon: header(request, 'CF-IPLongitude').slice(0, 12),
    timezone: decode(header(request, 'CF-Timezone')).slice(0, 60),
    asn: header(request, 'CF-ASN').slice(0, 12),
    org: decode(header(request, 'CF-ASNOrg')).slice(0, 120),
    continent: header(request, 'CF-IPContinent').slice(0, 2),
  };
}

const BROWSERS = [
  [/Edg\/([\d.]+)/, 'Edge'],
  [/OPR\/([\d.]+)/, 'Opera'],
  [/SamsungBrowser\/([\d.]+)/, 'Samsung Internet'],
  [/Firefox\/([\d.]+)/, 'Firefox'],
  [/Chrome\/([\d.]+)/, 'Chrome'],
  [/Version\/([\d.]+).*Safari/, 'Safari'],
  [/MSIE |Trident\//, 'Internet Explorer'],
];

const SYSTEMS = [
  [/Android[ /]([\d.]+)/, 'Android'],
  [/iPhone OS ([\d_]+)/, 'iOS'],
  [/iPad;.*OS ([\d_]+)/, 'iPadOS'],
  [/Windows NT ([\d.]+)/, 'Windows'],
  [/Mac OS X ([\d_]+)/, 'macOS'],
  [/CrOS [^)]* ([\d.]+)/, 'ChromeOS'],
  [/Ubuntu/, 'Ubuntu'],
  [/Linux/, 'Linux'],
];

// What kind of thing made the request. Order matters, and the old order was
// wrong: `Mozilla/` matches every phone as well, so it has to come last. The
// `Mobile` token is the one that tells an Android phone from an Android tablet,
// and it is present in the phone UA the tests use — `Mozilla/5.0 (Linux; Android
// 13; …) … Chrome/120.0.0.0 Mobile Safari/537.36`.
const BOT_RE = /bot|crawl|spider|slurp|curl|wget|python|scrapy|headless|phantom|selenium|httpclient|okhttp/i;
function deviceKind(text) {
  if (BOT_RE.test(text)) return 'বট/স্ক্রিপ্ট';
  if (/iPad/.test(text) || /Tablet/.test(text)) return 'ট্যাবলেট';
  if (/iPhone|iPod|Windows Phone/.test(text)) return 'মোবাইল';
  if (/Android/.test(text)) return /Mobile/.test(text) ? 'মোবাইল' : 'ট্যাবলেট';
  if (/Mobile/.test(text)) return 'মোবাইল';
  if (/Mozilla\//.test(text)) return 'কম্পিউটার';
  return 'অজানা';
}

// Turn a User-Agent into the three things a person wants from it. Kept here rather
// than in the browser: an attacker's own browser is not going to help us label it.
export function parseAgent(ua) {
  const text = String(ua || '').slice(0, 400);
  const find = (table) => {
    for (const [re, name] of table) {
      const m = re.exec(text);
      if (m) return { name, version: (m[1] || '').replace(/_/g, '.') };
    }
    return { name: '', version: '' };
  };
  const browser = find(BROWSERS);
  const system = find(SYSTEMS);
  return {
    browser: browser.name,
    browser_version: browser.version,
    system: system.name,
    system_version: system.version,
    kind: deviceKind(text),
  };
}

// --- writing an attempt -----------------------------------------------------

// A failed attempt from this address counts towards an escalation, so the panel
// can say «একই IP থেকে ৭ বার» without the owner doing arithmetic.
async function recentFailures(db, ip, now) {
  if (!ip) return 0;
  try {
    const { results } = await db.prepare(
      `SELECT COUNT(*) AS n FROM admin_logins
        WHERE ip = ? AND outcome = 'fail' AND at >= ?`,
    ).bind(ip, now - WINDOW_MINUTES * 60).all();
    return Number(results?.[0]?.n) || 0;
  } catch (_) {
    return 0;
  }
}

/**
 * Record one door-knock. Never throws: a log that fails must not turn a wrong
 * password into a 500, and must not turn a correct one into a break-in refused.
 * `hit` is whatever the client-side probe sent; every field is optional.
 */
export async function recordAttempt(env, request, outcome, extra = {}) {
  // A successful sign-in is not recorded: the log is the list of people who got
  // the password wrong, and mixing the owner's own entries into it would bury
  // them. The refusal is here rather than only in the callers, so a future caller
  // cannot add successes back by accident.
  if (outcome !== 'fail') return false;
  try {
    const db = env?.COMMENTS || env?.WRITINGS;
    if (!db || typeof db.prepare !== 'function') return false;
    await ensureTables(db);
    const now = Math.floor(Date.now() / 1000);
    const where = location(request);
    const agent = parseAgent(header(request, 'User-Agent'));
    const hit = extra.hit && typeof extra.hit === 'object' ? extra.hit : {};
    const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    const attempts = outcome === 'fail' ? (await recentFailures(db, where.ip, now)) + 1 : 0;

    await db.prepare(
      `INSERT INTO admin_logins
        (at, ip, country, region, city, postal, lat, lon, timezone, continent, asn, org,
         ua, browser, browser_version, system, system_version, kind,
         device, lang, client_tz, screen, path, method, outcome, attempts, hit)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(
      now, where.ip, where.country, where.region, where.city, where.postal,
      where.lat, where.lon, where.timezone, where.continent, where.asn, where.org,
      clip(header(request, 'User-Agent'), 400),
      agent.browser, clip(agent.browser_version, 20),
      agent.system, clip(agent.system_version, 20), agent.kind,
      clip(hit.device, 200), clip(header(request, 'Accept-Language'), 120),
      clip(hit.tz, 60), clip(hit.screen, 20),
      clip(new URL(request.url).pathname, 80), clip(request.method, 8),
      outcome, attempts, hit.ok ? 1 : 0,
    ).run();

    // Keep the table bounded: a script that hammers the door must not be able to
    // grow the database. The oldest rows go first, and a delete that fails is not
    // worth a word — the next attempt tries again.
    try {
      await db.prepare(
        `DELETE FROM admin_logins WHERE id NOT IN (
           SELECT id FROM admin_logins ORDER BY at DESC, id DESC LIMIT ${MAX_ROWS})`,
      ).run();
    } catch (_) {}
    return true;
  } catch (_) {
    return false;
  }
}
