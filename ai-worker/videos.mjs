// Videos the owner adds by pasting a YouTube link, stored in the comments D1
// database (table `videos`) so the site can show them without a redeploy.
//
// Two routes:
//
//   GET  /videos        public. Returns the owner-added rows, newest first, so
//                       videos.html can put them at the top of the list.
//   POST /admin/videos  owner only, with the same ADMIN_PASSWORD secret and the
//                       same fixed-length digest comparison as the other review
//                       routes. Actions: list | add | delete.
//
// What is stored is deliberately minimal and safe: the eleven-character video
// id, a plain-text title and (when it is known) the published instant. No HTML,
// no iframe, no embed code — the page builds its own player from the id, so a
// pasted link can never become a script. The title is read from YouTube's own
// oEmbed endpoint at add time; if that fails (offline, a private video) the link
// is still kept, with an honest empty title.
//
// The channel name is deliberately NOT stored and NOT shown for these videos
// (owner's decision, 2026-12): the owner adds the video, the video is what the
// page shows. oEmbed also returns the channel, so the lookup throws it away here
// instead of carrying it into the database and the gallery.
import { json, preflight, readJson, withinLimit, cleanText } from './feedback-common.mjs';
import { recordAttempt } from './admin-log.mjs';
import { ensureTables } from './ensure-tables.mjs';

const ID = /^[\w-]{11}$/;
const TITLE_MAX = 300;
const LIST_MAX = 60;
// The column still exists in the table (older rows carry a name); every row this
// module writes leaves it empty, and the public shape never returns it.
const NO_CHANNEL = '';
// The owner's own picks, newest first. This is not a second copy of the
// 9,000-video catalogue in youtube-videos.json; it is what was added by hand.
const OWNER_LIST_MAX = 200;

function store(env) {
  // The comments database already exists and is bound; a fifth binding would
  // mean another manual step, so the table lives beside the comments. OWN_WRITING
  // is the same database under its own name; either binding will do.
  for (const name of ['COMMENTS', 'OWN_WRITING']) {
    const db = env?.[name];
    if (db && typeof db.prepare === 'function') return db;
  }
  return null;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

function shape(row) {
  // A row with an empty title only means «YouTube did not answer at that moment» —
  // the console says so and offers one retry instead of leaving a blank row that
  // looks broken. Nothing is guessed at the video's name.
  return {
    id: String(row.id || ''),
    title: String(row.title || ''),
    published_at: String(row.published_at || ''),
    added_at: Number(row.added_at) || 0,
  };
}


// Accept every shape of YouTube address the owner is likely to paste: watch
// links with extra parameters, youtu.be short links, /shorts/, /embed/, /live/,
// and a bare id. Anything else is rejected rather than guessed at.
export function videoIdFrom(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (ID.test(raw)) return raw;
  let url;
  try {
    url = new URL(/^[a-z][\w+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw);
  } catch (_) {
    return '';
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const parts = url.pathname.split('/').filter(Boolean);
  let candidate = '';
  if (host === 'youtu.be') candidate = parts[0] || '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.searchParams.get('v')) candidate = url.searchParams.get('v');
    else if (['shorts', 'embed', 'live', 'v'].includes(parts[0])) candidate = parts[1] || '';
  }
  candidate = String(candidate || '').trim();
  return ID.test(candidate) ? candidate : '';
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

// YouTube's public oEmbed endpoint needs no key and answers with the real title
// (and a channel name this module ignores). A failure is not an error: the video
// is still added.
async function lookUp(id) {
  const endpoint = 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id);
  try {
    const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });
    if (!response.ok) return null;
    const data = await response.json();
    return { title: cleanText(data?.title, TITLE_MAX) };
  } catch (_) {
    return null;
  }
}

// When was it published? The owner's site sorts everything by date, so a video
// added by hand needs its own date and not the moment it was pasted in. There is
// no API key here, so the date is read from the watch page's own metadata, in
// this order: the player response, then the microformat block. Anything that
// does not parse is left empty — a missing date is honest, an invented one is
// not.
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
export function cleanInstant(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  // YouTube's microformat sometimes gives the day only. The day is real, so it is
  // kept — placed at noon in Dhaka, the same convention the panel's date field
  // uses, so it can never slide to the day before or after on the site.
  const day = DAY.exec(raw);
  if (day) {
    const t = Date.parse(day[1] + '-' + day[2] + '-' + day[3] + 'T12:00:00+06:00');
    // 31 February parses in some engines; the day must survive a round trip.
    if (Number.isNaN(t) || dhakaDay(t) !== raw) return '';
    if (t > Date.now() + 36 * 3600 * 1000) return '';
    if (t < Date.parse('2005-01-01T00:00:00Z')) return '';
    return new Date(t).toISOString();
  }
  if (!ISO.test(raw)) return '';
  const t = Date.parse(raw);
  if (Number.isNaN(t)) return '';
  // A date in the future is almost always a typo; keep the record honest.
  if (t > Date.now() + 36 * 3600 * 1000) return '';
  if (t < Date.parse('2005-01-01T00:00:00Z')) return '';
  return new Date(t).toISOString();
}

// The calendar day a Dhaka reader sees for an instant, as YYYY-MM-DD.
const DHAKA_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit' });
function dhakaDay(instant) {
  try {
    return DHAKA_DAY.format(new Date(instant));
  } catch (_) {
    return '';
  }
}

function instantFrom(html) {
  const text = String(html || '');
  const tries = [
    /"publishDate"\s*:\s*"([^"]+)"/,
    /"uploadDate"\s*:\s*"([^"]+)"/,
    /<meta[^>]+itemprop=["']datePublished["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+itemprop=["']datePublished["']/i,
  ];
  for (const re of tries) {
    const m = re.exec(text);
    const iso = m && cleanInstant(m[1]);
    if (iso) return iso;
  }
  return '';
}

async function publishedAt(id) {
  const endpoint = 'https://www.youtube.com/watch?v=' + encodeURIComponent(id) + '&hl=en&gl=US';
  try {
    const response = await fetch(endpoint, {
      headers: { Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9', 'User-Agent': 'Mozilla/5.0 (compatible; DAWAHX/1.0)' },
    });
    if (!response.ok) return '';
    return instantFrom(await response.text());
  } catch (_) {
    return '';
  }
}

export async function publicVideos(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'GET, OPTIONS');
  if (request.method !== 'GET') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  await ensureTables(db);
  try {
    const { results } = await db.prepare(
      'SELECT id, title, channel, published_at, added_at FROM videos ORDER BY added_at DESC, id DESC LIMIT ?',
    ).bind(OWNER_LIST_MAX).all();
    return json({ videos: (results || []).map(shape) }, 200, origin);
  } catch (_) {
    // A database that has not had the new table applied yet: the site shows its
    // own catalogue, exactly as before, instead of failing the page.
    return json({ videos: [] }, 200, origin);
  }
}

export async function reviewVideos(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  await ensureTables(db);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (!(await withinLimit(env, 'ADMIN_LIMITER', ip))) return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);

  const parsed = await readJson(request, 8000);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;
  if (!(await samePassword(env, input.password))) {
    // «নিরাপত্তা»: a wrong password here is a knock on the owner's door, and the
    // log is the only place it is remembered. Recording never throws and never
    // delays the 401 the caller has always received.
    await recordAttempt(env, request, 'fail', { hit: input.hit });
    return json({ error: 'incorrect' }, 401, origin);
  }

  try {
    if (input.action === 'list') {
      const { results } = await db.prepare(
        // `title_at` only exists after the migration in ensure-tables; without it the
        // list still answers (the console then simply has no «last tried» time).
        'SELECT id, title, channel, published_at, added_at FROM videos ORDER BY added_at DESC, id DESC LIMIT ?',
      ).bind(LIST_MAX).all();
      return json({
        videos: (results || []).map(shape),
        // Counted here, from the same answer: a row with no title is not an error,
        // it is a lookup that did not answer, and the console offers one retry.
        untitled: (results || []).filter((row) => !String(row.title || '').trim()).length,
      }, 200, origin);
    }

    if (input.action === 'add') {
      const id = videoIdFrom(input.url ?? input.id);
      if (!id) return json({ error: 'invalid_link' }, 400, origin);
      const manualTitle = cleanText(input.title, TITLE_MAX);
      const found = manualTitle ? null : await lookUp(id);
      const title = manualTitle || found?.title || '';
      // A date the owner typed wins; otherwise YouTube's own published date is
      // read once, at add time. Nothing is guessed.
      const typed = cleanInstant(input.published_at);
      const published = typed || (await publishedAt(id));
      await db.prepare(
        // The table has a channel column from an earlier version. It is left
        // empty on every write now: the owner adds a video, not a channel.
        `INSERT INTO videos (id, title, channel, published_at, added_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET title = excluded.title, channel = excluded.channel,
             published_at = CASE WHEN excluded.published_at <> '' THEN excluded.published_at ELSE videos.published_at END`,
      ).bind(id, title, NO_CHANNEL, published, nowSeconds()).run();
      const { results } = await db.prepare(
        'SELECT id, title, channel, published_at, added_at FROM videos WHERE id = ?',
      ).bind(id).all();
      return json({ ok: true, video: shape((results || [])[0] || { id }), looked_up: Boolean(found) }, 200, origin);
    }

    if (input.action === 'retitle') {
      // One retry for a video whose title never arrived: YouTube was slow or the
      // lookup was rate-limited. Only a missing title is retried, so an owner's
      // own title can never be replaced by a guess.
      const id = videoIdFrom(input.id);
      if (!id) return json({ error: 'invalid' }, 400, origin);
      const found = await lookUp(id);
      if (!found || !found.title) return json({ error: 'no_title' }, 200, origin);
      await db.prepare('UPDATE videos SET title = ? WHERE id = ?').bind(found.title, id).run();
      const { results } = await db.prepare(
        'SELECT id, title, channel, published_at, added_at FROM videos WHERE id = ?',
      ).bind(id).all();
      return json({ ok: true, video: shape((results || [])[0] || { id, title: found.title }) }, 200, origin);
    }

    if (input.action === 'delete') {
      const id = videoIdFrom(input.id) || String(input.id || '').trim();
      if (!ID.test(id)) return json({ error: 'invalid' }, 400, origin);
      await db.prepare('DELETE FROM videos WHERE id = ?').bind(id).run();
      return json({ ok: true }, 200, origin);
    }

    return json({ error: 'invalid_action' }, 400, origin);
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
}
