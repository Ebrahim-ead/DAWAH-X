/* পুরোনো-জানালার শিকার: RSS ফিডের বাইরে পড়ে যাওয়া নতুন ভিডিও খুঁজে আনা।

   কেন দরকার: youtube.com/feeds/videos.xml সর্বশেষ ১৫টি এন্ট্রি দেয়, pagination নেই।
   update-videos.cjs প্রতি রানে শুধু ওই ১৫টি দেখে — চ্যানেল একদিনে ১৫টির বেশি ভিডিও দিলে
   (প্রফেসর চ্যানেলে প্রায়ই ৫–৭টি/দিন) বা রান কয়েক ঘণ্টা দেরিতে চললে মাঝের ভিডিওগুলো
   জানালা থেকে বেরিয়ে ফাইলে ঢোকার আগেই হারিয়ে যায়, আর বারবার চললে ক্ষতি বাড়তেই থাকে।

   এই ফাইলটি চ্যানেলের "/videos" তালিকা ধরে ধরে (youtubei/v1/browse + continuation token,
   কোনো API key বা নতুন dependency ছাড়া) পেছনে হাঁটে, কিন্তু শুধু ততটুকু যতটুকু দরকার:
   তালিকায় এমন কোনো videoId পেলে থেমে যায় যেটি ইতিমধ্যেই youtube-videos.json-এ আছে
   (তার আগের সব পুরোনো, তাই তালিকা তারিখ অনুযায়ী সাজানো)। প্রতিটি নতুন videoId-র
   প্রকাশের তারিখ YouTube-এর নিজের RSS থেকে নেওয়া হয় — ভুয়া তারিখ লেখা হয় না;
   তারিখ না মিললে সারিটির publishedAt ফাঁকা থাকে (তালিকার শেষে যায়)। */

'use strict';
const ID_RE = /^[\w-]{11}$/, CH_RE = /^UC[\w-]{22}$/;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cookie': 'CONSENT=YES+cb; SOCS=CAI',
};
const sleep = ms => new Promise(r => setTimeout(r, ms));

const FIXTURES = process.env.VIDEO_FIXTURES || ''; // পরীক্ষায় নেটওয়ার্কের বদলে ফাইল (update-videos.cjs-এর মতো)

async function request(url, opts = {}, tries = 3) {
  if (FIXTURES) {
    const fs = require('fs'), path = require('path');
    const f = path.join(FIXTURES, encodeURIComponent(url));
    if (!fs.existsSync(f)) throw new Error('fixture missing: ' + url);
    return fs.readFileSync(f, 'utf8');
  }
  let last;
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(1200 * i);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(url, { headers: Object.assign({}, HEADERS, opts.headers || {}), method: opts.method || 'GET', body: opts.body, signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) { last = e; } finally { clearTimeout(timer); }
  }
  throw new Error(url.replace(/\?.*/, '') + ' → ' + (last && last.message || last));
}

/* পৃষ্ঠার ভেতরের বড় JSON অবজেক্ট (বন্ধনী গুনে) */
function jsonAfter(text, marker) {
  const at = text.indexOf(marker);
  if (at < 0) return null;
  const start = text.indexOf('{', at);
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) { try { return JSON.parse(text.slice(start, i + 1)); } catch (e) { return null; } } }
  }
  return null;
}
const cfgValue = (html, key) => {
  const m = new RegExp('"' + key + '":"([^"]+)"').exec(html);
  return m ? m[1] : '';
};

/* ytInitialData / browse উত্তরের তালিকা থেকে {id,title} (পুরোনো ও নতুন দুই কাঠামো) */
function titleOf(node) {
  const vr = node.videoRenderer || node.gridVideoRenderer || node.playlistVideoRenderer;
  if (vr) {
    if (vr.title && vr.title.runs) return vr.title.runs.map(r => r.text).join('');
    if (vr.title && vr.title.simpleText) return vr.title.simpleText;
  }
  const lv = node.lockupViewModel;
  const md = lv && lv.metadata && lv.metadata.lockupMetadataViewModel;
  if (md && md.title) return md.title.content || (md.title.runs || []).map(r => r.text).join('') || '';
  return '';
}
function collect(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) collect(n, out); return; }
  const vr = node.videoRenderer || node.gridVideoRenderer || node.playlistVideoRenderer;
  if (vr && ID_RE.test(vr.videoId || '')) out.push({ id: vr.videoId, title: titleOf(node) });
  const lv = node.lockupViewModel;
  if (lv && ID_RE.test(lv.contentId || '') && !/PLAYLIST|CHANNEL|ALBUM/.test(String(lv.contentType || ''))) out.push({ id: lv.contentId, title: titleOf(node) });
  for (const k in node) collect(node[k], out);
}
function collectTokens(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) collectTokens(n, out); return; }
  const cmd = node.continuationCommand || (node.continuationEndpoint && node.continuationEndpoint.continuationCommand);
  if (cmd && cmd.token) out.push(cmd.token);
  for (const k in node) collectTokens(node[k], out);
}
/* শুধু গ্রিডের token — উপরের সারির token ধরলে একই পাতা বারবার আসে */
function gridTokens(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) gridTokens(n, out); return; }
  const grid = node.richGridRenderer || node.gridRenderer;
  if (grid) { collectTokens(grid, out); return; }
  for (const k in node) gridTokens(node[k], out);
}

async function openChannel(channelId) {
  const url = 'https://www.youtube.com/channel/' + channelId + '/videos?hl=en&gl=US';
  const html = await request(url);
  const data = jsonAfter(html, 'ytInitialData');
  if (!data) throw new Error('ytInitialData নেই (পাতার কাঠামো বদলেছে?)');
  const ids = []; collect(data, ids);
  const tokens = []; gridTokens(data, tokens);
  if (!tokens.length) collectTokens(data, tokens);
  return {
    key: cfgValue(html, 'INNERTUBE_API_KEY'),
    clientVersion: cfgValue(html, 'INNERTUBE_CLIENT_VERSION') || '2.20240101.00.00',
    visitor: cfgValue(html, 'VISITOR_DATA'),
    ids, tokens: Array.from(new Set(tokens)),
  };
}

async function browse(ch, token) {
  const body = JSON.stringify({
    context: { client: { clientName: 'WEB', clientVersion: ch.clientVersion, hl: 'en', gl: 'US', ...(ch.visitor ? { visitorData: ch.visitor } : {}) } },
    continuation: token,
  });
  const url = 'https://www.youtube.com/youtubei/v1/browse' + (ch.key ? '?key=' + ch.key : '') + '&prettyPrint=false';
  const data = JSON.parse(await request(url, {
    method: 'POST', body,
    headers: { 'Content-Type': 'application/json', 'X-YouTube-Client-Name': '1', 'X-YouTube-Client-Version': ch.clientVersion, 'Origin': 'https://www.youtube.com' },
  }));
  const ids = []; collect(data, ids);
  const tokens = []; gridTokens(data, tokens);
  if (!tokens.length) collectTokens(data, tokens);
  return { ids, tokens };
}

/* প্রকাশের তারিখ: YouTube-এর নিজের RSS (authoritative, API key লাগে না)।
   maxPages=1 — কোনো চ্যানেল কয়েক ঘণ্টায় ১৫টির বেশি ভিডিও দেয় না, তাই এক পাতা যথেষ্ট। */
async function datesFromFeed(channelId) {
  const map = new Map();
  const xml = await request('https://www.youtube.com/feeds/videos.xml?channel_id=' + channelId);
  const decode = s => String(s || '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const id = (/<yt:videoId>([\s\S]*?)<\/yt:videoId>/.exec(m[1]) || [])[1] || '';
    const at = (/<published>([\s\S]*?)<\/published>/.exec(m[1]) || [])[1] || '';
    const t = Date.parse(at);
    if (ID_RE.test(id) && !Number.isNaN(t)) map.set(id, new Date(t).toISOString());
  }
  void decode;
  return map;
}

/* ৫০টি করে সঠিক প্রকাশের তারিখ — YouTube Data API-র প্রতিলিপি, key ছাড়া (tools/backfill-videos.cjs-এর মতো)। */
async function lemnosDates(ids) {
  const found = new Map();
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    for (const base of ['https://yt.lemnoslife.com/noKey/videos', 'https://yt.lemnoslife.com/videos']) {
      try {
        const url = base + '?part=snippet&id=' + chunk.join(',');
        /* fixture মোডে request() ফাইল পড়ে; নইলে সরাসরি fetch (Accept হেডারসহ) */
        const j = FIXTURES ? JSON.parse(await request(url)) : await (async () => {
          const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': HEADERS['User-Agent'] } });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })();
        for (const it of (j && j.items) || []) {
          const iso = it && it.snippet && it.snippet.publishedAt;
          const t = iso ? Date.parse(iso) : NaN;
          if (it.id && !Number.isNaN(t)) found.set(it.id, new Date(t).toISOString());
        }
        if (found.size) break;
      } catch (e) { /* পরের base */ }
    }
  }
  return found;
}

/* এক চ্যানেলের জন্য: ফাইলে না থাকা নতুন videoId + তাদের তারিখ।
   known = ইতিমধ্যে থাকা id-র Set (bypass করলে এতে যোগ হবে), max = সর্বোচ্চ নতুন।
   ফেরে {items:[{id,publishedAt,time}], stopAt, truncated, pages} — stopAt হলো যে পরিচিত
   videoId-তে হাঁটা থেমেছে (null হলে পুরো তালিকা শেষ/সীমা ছুঁয়েছে)। */
async function catchUp(channelId, known, max = 60, maxPages = 8) {
  const ch = await openChannel(channelId);
  const seen = new Set();
  const found = [];
  const queue = ch.tokens.slice();
  const used = new Set();
  let pages = 0, stopAt = null, truncated = false;

  const take = rows => {
    for (const row of rows) {
      const id = row.id;
      if (seen.has(id)) continue;
      seen.add(id);
      if (known.has(id)) { if (stopAt === null) stopAt = id; continue; }
      if (stopAt !== null) continue;          // সীমান্তের পরে সবই পুরোনো
      if (found.length >= max) { truncated = true; continue; }
      found.push({ id, title: row.title || '' });
    }
  };
  take(ch.ids);

  while (stopAt === null && queue.length && pages < maxPages && found.length < max) {
    const token = queue.shift();
    if (used.has(token)) continue;
    used.add(token);
    let res;
    try { res = await browse(ch, token); } catch (e) { break; }
    pages++;
    take(res.ids);
    for (const t of res.tokens) if (!used.has(t) && !queue.includes(t)) queue.push(t);
    await sleep(120);
  }
  if (found.length >= max) truncated = true;

  const feed = found.length ? await datesFromFeed(channelId).catch(() => new Map()) : new Map();
  const items = found.map(row => {
    const iso = feed.get(row.id) || '';
    const t = iso ? Date.parse(iso) : NaN;
    return { id: row.id, title: row.title, publishedAt: iso, time: Number.isNaN(t) ? 0 : t };
  });

  /* ফিডের জানালা থেকে একেবারে বেরিয়ে যাওয়া ভিডিওর সঠিক প্রকাশের তারিখ সেখানে থাকে না।
     তখন YouTube-এর নিজের মেটাডেটা (key-হীন প্রতিলিপি) থেকে তারিখ আনা হয় — না মিললে
     তারিখ ফাঁকা রাখা হয়, বানানো কোনো তারিখ লেখা হয় না।
     ফিডের তারিখও একই সূত্রের সাথে মিলিয়ে নেওয়া হয় (এক অনুরোধে ৫০টি)। */
  const blank = items.map(it => it.id);
  if (blank.length) {
    const real = await lemnosDates(blank);
    for (const it of items) {
      const iso = real.get(it.id);
      if (iso) { it.publishedAt = iso; it.time = Date.parse(iso) || 0; }
    }
  }
  return { items, stopAt, truncated, pages };
}

module.exports = { catchUp, openChannel, browse, datesFromFeed, CH_RE, ID_RE };
