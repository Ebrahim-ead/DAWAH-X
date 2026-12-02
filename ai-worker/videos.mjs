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
  if (!(await withinLimit(env, 'ADMIN_LIMITER', ip))) return json({ error: 'rate_limit' }, 429, origin);

  const parsed = await readJson(request, 8000);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;
  if (!(await samePassword(env, input.password))) return json({ error: 'incorrect' }, 401, origin);

  try {
    if (input.action === 'list') {
      const { results } = await db.prepare(
        'SELECT id, title, channel, published_at, added_at FROM videos ORDER BY added_at DESC, id DESC LIMIT ?',
      ).bind(LIST_MAX).all();
      return json({ videos: (results || []).map(shape) }, 200, origin);
    }

    if (input.action === 'add') {
      const id = videoIdFrom(input.url ?? input.id);
      if (!id) return json({ error: 'invalid_link' }, 400, origin);
      const manualTitle = cleanText(input.title, TITLE_MAX);
      const found = manualTitle ? null : await lookUp(id);
      const title = manualTitle || found?.title || '';
      const published = cleanText(input.published_at, 40);
      await db.prepare(
        // The table has a channel column from an earlier version. It is left
        // empty on every write now: the owner adds a video, not a channel.
        `INSERT INTO videos (id, title, channel, published_at, added_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET title = excluded.title, channel = excluded.channel`,
      ).bind(id, title, NO_CHANNEL, published, nowSeconds()).run();
      const { results } = await db.prepare(
        'SELECT id, title, channel, published_at, added_at FROM videos WHERE id = ?',
      ).bind(id).all();
      return json({ ok: true, video: shape((results || [])[0] || { id }), looked_up: Boolean(found) }, 200, origin);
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
