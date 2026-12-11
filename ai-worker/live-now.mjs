// Live now? Asked of YouTube at the moment a reader opens the videos page.
//
// Why this exists: `live.json` is written by a GitHub Actions cron every ten
// minutes — and GitHub's scheduler is not a clock. On a bad day the file is half
// an hour old, so a stream that started four minutes ago has no button, and the
// button a reader sees may point at a broadcast that ended twenty minutes ago.
// The owner's question was «যদি লাইভ শুরু হয় তাহলে কি লাইভ বাটন আসবে?» — the
// honest answer used to be «২–১২ মিনিট পরে, কখনো কখনো অনেক পরে». This module
// makes it «প্রায় সাথে সাথে», by asking YouTube from the Worker the moment the
// page is opened.
//
// The same three facts the cron uses, without an API key:
//   · `/channel/<id>/live` answers `302 Location: watch?v=<id>` while live, and
//     `200` with the channel page when it is not;
//   · a body that says `"isLive": true` (or `"isLiveBroadcast"`) counts too,
//     because some networks drop the redirect;
//   · a redirect to `/channel/<id>` or to a bare `/watch` is *not* a stream.
//
// The cache is what keeps 12 fetches off a burst of readers: a warm isolate
// answers from memory, and the edge cache answers across isolates. Both expire in
// less than the window a stream is worth showing, so a stream that just ended
// stops being advertised in a minute or two rather than in an hour.
//
// Nothing here is trusted from the network beyond an eleven-character id and a
// title: the id is re-checked before it is sent, the title is cleaned, and the
// client re-validates both before it builds any markup (live.js already did).
import { json, preflight, cleanText } from './feedback-common.mjs';
import { videoChannels } from './video-channels.mjs';

// A stream is checked at most this often per channel across all readers.
const CACHE_SECONDS = 90;
const FETCH_TIMEOUT_MS = 5000;
const TITLE_MAX = 200;
const ID_RE = /^[\w-]{11}$/;

// YouTube's own page is happy to answer a plain browser request; this is the
// same identity the Actions job uses, so a stream that the cron can see, the
// Worker can see too.
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'bn,en;q=0.9',
  // Without a consent cookie YouTube redirects European requests to a
  // consent wall, which would look like «no stream» for every channel.
  Cookie: 'CONSENT=YES+cb; SOCS=CAI',
};

async function get(url, { follow = true } = {}) {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: HEADERS,
      redirect: follow ? 'follow' : 'manual',
      signal: control.signal,
    });
    const text = follow ? await response.text().catch(() => '') : '';
    return {
      status: response.status,
      location: response.headers.get('location') || '',
      text,
    };
  } catch (_) {
    return { status: 0, location: '', text: '' };
  } finally {
    clearTimeout(timer);
  }
}

// A redirect to a video is a live stream — unless YouTube sent us to a channel,
// or to a `/watch` with no id, which is what it does for a scheduled premiere or
// a channel with no stream at all.
function liveIdFrom(location) {
  const match = /[?&]v=([\w-]{11})/.exec(location || '');
  if (!match) return '';
  if (!ID_RE.test(match[1])) return '';
  return match[1];
}

function liveInBody(text) {
  if (!/"isLive"\s*:\s*true/.test(text) && !/"isLiveBroadcast"\s*:\s*true/.test(text)) return '';
  const canonical = /<link rel="canonical" href="([^"]+)"/.exec(text);
  const match = canonical ? /[?&]v=([\w-]{11})/.exec(canonical[1]) : null;
  return match && ID_RE.test(match[1]) ? match[1] : '';
}

// `videoChannels(env)` gives every entry an `id` (the UC… id) and a title; a
// handle is not part of that shape, so the channel-id URL is the only one asked.
// It is also the more reliable of the two: a handle can be changed, the id
// cannot.
async function liveIdOf(channel) {
  const targets = [];
  if (channel.id) targets.push('https://www.youtube.com/channel/' + channel.id + '/live?hl=en&gl=BD');
  for (const url of targets) {
    const head = await get(url, { follow: false });
    if (head.status >= 300 && head.status < 400) {
      const id = liveIdFrom(head.location);
      if (id) return id;
      continue;
    }
    if (head.status === 200) {
      // No redirect: read the page once and look for the flag. This is the slow
      // path, so it is only taken when the fast one said nothing.
      const body = await get(url);
      const id = liveInBody(body.text);
      if (id) return id;
    }
  }
  return '';
}

// The title, from oEmbed — no key, no bot check. A stream that oEmbed does not
// know yet (it can lag a minute behind a broadcast) still gets a button, named
// after its channel rather than left blank.
async function titleOf(id) {
  const url = 'https://www.youtube.com/oembed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id) + '&format=json';
  const response = await get(url);
  if (response.status !== 200) return '';
  try {
    const parsed = JSON.parse(response.text);
    return cleanText(parsed.title || '', TITLE_MAX);
  } catch (_) {
    return '';
  }
}

async function checkOne(channel) {
  const id = await liveIdOf(channel);
  if (!id) return null;
  const title = await titleOf(id);
  return {
    id,
    channelId: channel.id || '',
    channel: channel.title || '',
    title: title || channel.title || 'লাইভ সম্প্রচার',
    live: true,
  };
}

// In-memory, per isolate: a warm Worker answers without a network hop.
let memory = null;

/**
 * `GET|POST /live-now` → { updated, from, live: [{ id, title, channel, channelId }] }
 *
 * `from` says where the answer came from — `worker` when YouTube was asked,
 * `cache` when the edge cache answered. The client does not care; a person
 * reading a bug report will.
 */
export async function liveNow(request, env, origin, ctx) {
  if (request.method === 'OPTIONS') return preflight(origin, 'GET, POST, OPTIONS');

  const now = Date.now();
  // The whole payload is kept, not a few of its fields: every branch answers the
  // same shape, so the client never has to ask which one replied.
  if (memory && now - memory.at < CACHE_SECONDS * 1000) {
    return json({ ...memory.payload, from: 'worker' }, 200, origin);
  }

  // The edge cache is the second layer: another isolate, or a reader whose
  // request missed the memory copy, gets the same answer without twelve fetches.
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request('https://dawahx.internal/live-now:v1', { method: 'GET' });
  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const data = await hit.json();
        memory = { at: now, payload: data };
        return json({ ...data, from: 'cache' }, 200, origin);
      }
    } catch (_) {}
  }

  const channels = videoChannels(env);
  const found = (await Promise.all(channels.map((channel) => checkOne(channel).catch(() => null))))
    .filter(Boolean);

  const payload = {
    updated: new Date(now).toISOString(),
    live: found,
    // The same shape live.json uses, so a client can merge the two without
    // caring which one answered.
    v: 1,
    checked: channels.length,
  };
  memory = { at: now, payload };

  if (cache) {
    const response = new Response(JSON.stringify(payload), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=' + CACHE_SECONDS,
      },
    });
    const task = cache.put(cacheKey, response);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(task.catch(() => {}));
  }

  return json({ ...payload, from: 'worker' }, 200, origin);
}

// For the test: a cold isolate is a real state — it is what every deploy starts
// as — and it is the only way to reach the edge-cache branch from a warm one.
// Nothing in production calls this.
liveNow.__resetMemory = () => { memory = null; };
