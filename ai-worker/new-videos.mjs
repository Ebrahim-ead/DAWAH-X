// The newest uploads, asked of YouTube at the moment someone opens the page.
//
// Why this exists: the site's catalogue (youtube-videos.json) is built by a
// GitHub Actions cron, and GitHub's scheduler is not a clock — it can be ten
// minutes late, and in December 2026 it was eighteen hours late. So a video the
// owner published in the morning could be missing from the site all day, which is
// the complaint this module answers: «ভিডিও ছাড়ার ৫ মিনিটের ভিতরেই সাইটে দেখাবে».
//
// A Worker runs on demand, not on a schedule, so here the clock is the reader:
// each request to /new-videos asks YouTube's public per-channel feed (no API key)
// for each channel, keeps the entries it has just seen in a cache for a few
// minutes so a burst of readers costs one fetch, and answers with the newest
// uploads. The gallery merges those into its list, so a new video appears within
// one page-load-plus-cache-window — usually a minute, never more than five.
//
// What is deliberately NOT stored: nothing but the eleven-character id, the
// title, the channel and the published instant — the same shape the catalogue
// already uses. No HTML, no iframe, no embed code.
import { json, preflight, cleanText } from './feedback-common.mjs';
import { videoChannels } from './video-channels.mjs';

const TITLE_MAX = 300;
// A reader who reloads ten times must not cause ten runs of six feed fetches.
const CACHE_SECONDS = 240;
const FETCH_TIMEOUT_MS = 6000;
const MAX_ENTRIES = 26; // newest-first, across every channel

const CACHE_KEY = 'https://dawahx.internal/new-videos:v1';
// In-memory, per isolate: a warm Worker answers instantly, a cold one asks again.
let memory = null;

const rx = {
  entry: /<entry>([\s\S]*?)<\/entry>/g,
  id: /<yt:videoId>([\w-]{11})<\/yt:videoId>/,
  title: /<title>([\s\S]*?)<\/title>/,
  published: /<published>([^<]+)<\/published>/,
  channel: /<name>([\s\S]*?)<\/name>/,
  author: /<author>[\s\S]*?<name>([\s\S]*?)<\/name>/,
};

const decode = (value) => String(value || '')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .replace(/&amp;/g, '&')
  .trim();

export function parseFeed(xml, channelTitle) {
  const text = String(xml || '');
  const entries = [];
  let match;
  rx.entry.lastIndex = 0;
  while ((match = rx.entry.exec(text))) {
    const block = match[1];
    const id = (rx.id.exec(block) || [])[1] || '';
    if (!id) continue;
    const title = decode(cleanText(decode((rx.title.exec(block) || [])[1] || ''), TITLE_MAX));
    const published = (rx.published.exec(block) || [])[1] || '';
    const at = Date.parse(published);
    const author = channelTitle || decode((rx.author.exec(block) || [])[1] || '');
    entries.push({
      id,
      title: title || 'শিরোনামহীন ভিডিও',
      channelTitle: author,
      publishedAt: Number.isNaN(at) ? '' : new Date(at).toISOString(),
    });
  }
  return entries;
}

async function askFeed(channelId) {
  const endpoint = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + encodeURIComponent(channelId);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/atom+xml,application/xml', 'User-Agent': 'DAWAHX/1.0 (+https://ebrahim-ead.github.io/DAWAH-X/)' },
      signal: abort.signal,
      cf: { cacheTtl: 120, cacheEverything: true },
    });
    if (!response.ok) return [];
    return parseFeed(await response.text(), '');
  } catch (_) {
    // One slow or missing channel must not empty the answer: the others are kept.
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function build(env) {
  const channels = videoChannels(env);
  if (!channels.length) return { at: Date.now(), videos: [] };
  const answers = await Promise.all(channels.map((channel) => askFeed(channel.id)));
  const seen = new Set();
  const videos = [];
  answers.forEach((entries, index) => {
    const title = channels[index].title;
    for (const entry of entries) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      videos.push(Object.assign({}, entry, { channelTitle: entry.channelTitle || title }));
    }
  });
  videos.sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
  return { at: Date.now(), videos: videos.slice(0, MAX_ENTRIES) };
}

// The cache is the edge cache, so every reader in a location shares one fetch,
// and the Worker's own memory, so a warm isolate does not even ask the edge.
async function cached(env, ctx) {
  if (memory && Date.now() - memory.at < CACHE_SECONDS * 1000) return memory.value;
  if (typeof caches !== 'undefined' && caches.default) {
    try {
      const hit = await caches.default.match(CACHE_KEY);
      if (hit) {
        const value = await hit.json();
        memory = { at: Number(value.at) || Date.now(), value };
        return value;
      }
    } catch (_) {}
  }
  const value = await build(env);
  memory = { at: Date.now(), value };
  if (typeof caches !== 'undefined' && caches.default) {
    const put = caches.default.put(CACHE_KEY, new Response(JSON.stringify(value), {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'max-age=' + CACHE_SECONDS },
    })).catch(() => {});
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(put);
  }
  return value;
}

export async function publicNewVideos(request, env, origin, ctx) {
  if (request.method === 'OPTIONS') return preflight(origin, 'GET, OPTIONS');
  if (request.method !== 'GET') return json({ error: 'method' }, 405, origin);
  const value = await cached(env, ctx);
  return json({
    ok: true,
    fetched_at: Math.floor((value.at || Date.now()) / 1000),
    videos: Array.isArray(value.videos) ? value.videos : [],
  }, 200, origin);
}
