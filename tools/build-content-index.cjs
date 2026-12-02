#!/usr/bin/env node
/* কনটেন্ট সূচি তৈরি — admin.html-এর ড্যাশবোর্ড ও প্রতিটি ব্যবস্থাপনা-তালিকা এখান থেকেই
   সংখ্যা ও সারি পায়। ব্রাউজার ব্যবহারকারীর কাছে ২.৬ MB youtube-videos.json পাঠানোর
   দরকার নেই, তাই সব গোনা ও ছাঁটাই এখানে একবার হয়।

   কী কী গোনা হয় (সবই সাইটের নিজের ফাইল থেকে):
     - কুরআন, হাদিস, ফতোয়া, প্রবন্ধ, প্রশ্নোত্তর, ভিডিও, বই — মোট ও ধরনভেদে
     - হাদিসের كتابগুলো (scripture-manifest.json)
     - ভিডিও: চ্যানেলভেদে মোট, শেষ ২৪ ঘণ্টা/৭ দিনে নতুন, সর্বশেষ কী যোগ হলো,
       কতগুলো তারিখ-অজানা, ব্লকলিস্টে কতগুলো, সিঙ্ক কখন চলেছে (workflow সারি)
     - বই: সংগ্রহ ও খণ্ড

   লেখা হয় content-index.json (বর্তমান অবস্থা) ও content-history.json
   (দিনপ্রতি ভিডিও-সংখ্যা — ড্যাশবোর্ডের লেখচিত্র এখান থেকেই আঁকে; বানানো সংখ্যা নয়)।

   চালানো: node tools/build-content-index.cjs            (ফাইল লেখে)
            node tools/build-content-index.cjs --check  (কেবল যাচাই, কিছু লেখে না) */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'content-index.json');
const HISTORY = path.join(ROOT, 'content-history.json');
const CHECK = process.argv.includes('--check');
const DAY = 86400000;

const readJson = (rel, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  } catch (_) {
    return fallback;
  }
};
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));

// --- the site's own counters (stats.json is written by the import tools) ----
const stats = readJson('stats.json', {});
const searchMeta = readJson('search/meta.json', { n: 0 });
const series = readJson('series.json', { s: [] });
const recent = readJson('recent-data.json', { texts: [], videos: [] });
const manifest = readJson('scripture-manifest.json', { books: {}, total: 0 });
const videos = readJson('youtube-videos.json', []);
const channelsConfig = readJson('tools/video-channels.json', { channels: [] });
const blocklist = readJson('tools/video-blocklist.json', { ids: [] });
const datesUnknown = readJson('tools/video-dates-unknown.json', []);
const live = readJson('live.json', { live: [] });
const updateRun = readJson('tools/video-sync-state.json', {});

// islamic-books-catalog.js assigns window.ISLAMIC_BOOKS; read it without a DOM.
let books = [];
try {
  const source = fs.readFileSync(path.join(ROOT, 'islamic-books-catalog.js'), 'utf8');
  const holder = {};
  new Function('window', source)(holder);
  books = Array.isArray(holder.ISLAMIC_BOOKS) ? holder.ISLAMIC_BOOKS : [];
} catch (_) {
  books = [];
}

const booksCount = stats.books || books.length || 0;
const volumes = books.reduce((sum, book) => sum + (Array.isArray(book.items) ? book.items.length : 0), 0);

// --- hadith books ----------------------------------------------------------
const hadithBooks = Object.entries(manifest.books || {})
  .map(([key, count]) => ({ key, count: Number(count) || 0 }))
  .sort((a, b) => b.count - a.count);

// --- videos ----------------------------------------------------------------
const now = Date.now();
const publishedAt = (video) => {
  const at = Date.parse(video.publishedAt || '');
  return Number.isFinite(at) ? at : null;
};
const within = (video, ms) => {
  const at = publishedAt(video);
  return at !== null && now - at <= ms && now >= at;
};

const channelStats = new Map();
for (const video of videos) {
  const name = String(video.channelTitle || '').trim() || 'অজানা চ্যানেল';
  const entry = channelStats.get(name) || { name, total: 0, day: 0, week: 0, latest: 0 };
  entry.total += 1;
  if (within(video, DAY)) entry.day += 1;
  if (within(video, 7 * DAY)) entry.week += 1;
  const at = publishedAt(video);
  if (at !== null && at > entry.latest) entry.latest = at;
  channelStats.set(name, entry);
}
// A channel that has published nothing in the window is still part of the set.
for (const channel of channelsConfig.channels || []) {
  if (!channelStatisticsHas(channel.title)) {
    channelStats.set(channel.title, { name: channel.title, total: 0, day: 0, week: 0, latest: 0 });
  }
}
function channelStatisticsHas(title) {
  return channelStats.has(String(title || '').trim());
}

// The newest videos that actually carry a date, newest first.
const newest = videos
  .map((video) => ({ id: video.id, title: video.title, channel: video.channelTitle, at: publishedAt(video) }))
  .filter((video) => video.at !== null)
  .sort((a, b) => b.at - a.at)
  .slice(0, 8);
const newestAdded = videos
  .slice(0, 6)
  .map((video) => ({ id: video.id, title: video.title, channel: video.channelTitle, at: publishedAt(video) }));

// Each number keeps its own meaning: the search index size is not the number of
// questions, and a hadith count is not a text count.
const sources = {
  quran: Number(stats.quran) || 6236,
  hadith: Number(manifest.total) || Number(stats.hadith) || 0,
  fatwa: Number(stats.fatwas) || 0,
  articles: Number(stats.articles) || 0,
  questions: Number(stats.questions) || 0,
  texts: Number(searchMeta.n) || 0,
  videos: videos.length,
  books: volumes || booksCount,
};

const index = {
  v: 1,
  generated: new Date(now).toISOString(),
  // Files this index actually read, so the panel can say where a number came from.
  inputs: ['stats.json', 'search/meta.json', 'series.json', 'scripture-manifest.json',
    'youtube-videos.json', 'islamic-books-catalog.js', 'tools/video-channels.json',
    'tools/video-blocklist.json', 'tools/video-dates-unknown.json', 'live.json'].filter(exists),
  sources,
  series: {
    count: Array.isArray(series.s) ? series.s.length : Number(series.n) || 0,
    episodes: series.m && typeof series.m === 'object' ? Object.keys(series.m).length : Number(series.m) || 0,
  },
  recent: {
    texts: Array.isArray(recent.texts) ? recent.texts.length : 0,
    videos: Array.isArray(recent.videos) ? recent.videos.length : 0,
  },
  hadith: {
    total: sources.hadith,
    books: hadithBooks.length ? hadithBooks : Object.entries(manifest.books || {}).map(([key, count]) => ({ key, count })),
  },
  videos: {
    total: videos.length,
    day: videos.filter((video) => within(video, DAY)).length,
    week: videos.filter((video) => within(video, 7 * DAY)).length,
    withDate: videos.filter((video) => publishedAt(video) !== null).length,
    datesUnknown: datesUnknown.length,
    blocked: Array.isArray(blocklist.ids) ? blocklist.ids.length : 0,
    liveNow: Array.isArray(live.live) ? live.live.length : 0,
    channels: [...channelStats.values()].sort((a, b) => b.total - a.total),
    newest,
    newestAdded,
    sync: {
      schedule: 'প্রতি ৫ মিনিটে চেক (GitHub Actions)',
      state: updateRun.state || '',
      ranAt: updateRun.ranAt || '',
      added: Number(updateRun.added) || 0,
      checked: Number(updateRun.checked) || 0,
      auditCursor: readJson('tools/video-audit-state.json', {}).cursor || '',
    },
  },
  books: {
    collections: books.length || booksCount,
    volumes,
    list: books.map((book) => ({
      id: book.id,
      name: book.name,
      volumes: Array.isArray(book.items) ? book.items.length : 0,
    })),
  },
};

// --- the history the chart draws ------------------------------------------
// Daily video counts, oldest first. Real dates only: a video without a date is
// counted in `noDate`, never placed on a day it did not happen.
const perDay = new Map();
let noDate = 0;
for (const video of videos) {
  const at = publishedAt(video);
  if (at === null) {
    noDate += 1;
    continue;
  }
  const key = new Date(at).toISOString().slice(0, 10);
  perDay.set(key, (perDay.get(key) || 0) + 1);
}
const history = readJson('content-history.json', { v: 1, days: {}, counts: {} });
history.v = 1;
history.days = history.days || {};
history.counts = history.counts || {};
const today = new Date(now).toISOString().slice(0, 10);
history.days[today] = perDay.get(today) || 0;
// Keep the most recent 60 days of the site's own counters, one row per day.
const tally = [...perDay.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-60);
history.series = tally.map(([date, count]) => ({ date, count }));
history.days = Object.fromEntries(tally);
history.counts = { ...history.counts, ...sources, noDate, updated: today };
history.updated = new Date(now).toISOString();

if (CHECK) {
  const problems = [];
  for (const [name, value] of Object.entries(sources)) {
    if (!Number.isFinite(value) || value < 0) problems.push(`${name}: ${value}`);
  }
  if (!Array.isArray(index.videos.channels) || !index.videos.channels.length) problems.push('videos.channels is empty');
  if (!index.hadith.total) problems.push('hadith.total is 0');
  if (!index.books.volumes) problems.push('books.volumes is 0');
  if (problems.length) {
    console.error('content index problems:\n - ' + problems.join('\n - '));
    process.exitCode = 1;
  } else {
    console.log(`content index ok: ${Object.entries(sources).map(([key, value]) => key + '=' + value).join(' ')}; ` +
      `${index.videos.channels.length} channels, ${index.hadith.books.length} hadith books, ${history.series.length} days of history.`);
  }
} else {
  fs.writeFileSync(OUT, JSON.stringify(index) + '\n');
  fs.writeFileSync(HISTORY, JSON.stringify(history) + '\n');
  console.log(`content-index.json written (${(JSON.stringify(index).length / 1024).toFixed(1)} KB), ` +
    `content-history.json written (${history.series.length} days).`);
}
