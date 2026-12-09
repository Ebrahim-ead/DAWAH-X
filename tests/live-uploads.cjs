'use strict';
// «ভিডিও ছাড়ার ৫ মিনিটের ভিতরেই সাইটে দেখাবে».
//
// The catalogue is built by a GitHub cron, and GitHub's scheduler is not a clock:
// on 2026-12-01 it was eighteen hours late. So the gallery no longer waits for
// it. When a reader opens videos.html the Worker is asked for the newest uploads
// (/new-videos), which it reads from YouTube's own per-channel feed — no API key
// — and the gallery merges them in by their real published date.
//
// This file holds that to four promises:
//   1. the feed parser reads YouTube's Atom XML, and refuses anything that is not
//      an eleven-character video id;
//   2. one channel that is slow or missing cannot empty the answer;
//   3. the cache keeps one fetch per channel per reader, not per page-view;
//   4. the channels are exactly the ones the cron uses (two lists, one truth).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const url = (name) => require('node:url').pathToFileURL(path.join(root, 'ai-worker', name)).href;

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
  <title>Attahreek TV</title>
  <author><name>Attahreek TV</name></author>
  <entry>
    <id>yt:video:aaaaaaaaaaa</id>
    <yt:videoId>aaaaaaaaaaa</yt:videoId>
    <title>নতুন ভিডিও — &amp; একটি শিরোনাম</title>
    <published>2026-12-04T09:30:00+00:00</published>
  </entry>
  <entry>
    <id>yt:video:bbbbbbbbbbb</id>
    <yt:videoId>bbbbbbbbbbb</yt:videoId>
    <title>পুরোনো ভিডিও</title>
    <published>2026-12-01T04:00:00+00:00</published>
  </entry>
  <entry>
    <id>yt:video:tooshort</id>
    <title>আইডি নেই</title>
    <published>2026-12-05T04:00:00+00:00</published>
  </entry>
</feed>`;

(async () => {
  const { parseFeed, publicNewVideos } = await import(url('new-videos.mjs'));
  const { videoChannels, CHANNELS } = await import(url('video-channels.mjs'));

  // --- 1. the parser ---------------------------------------------------------
  const rows = parseFeed(FEED, 'Attahreek TV');
  assert.equal(rows.length, 2, 'only entries with a real eleven-character id are kept');
  assert.equal(rows[0].id, 'aaaaaaaaaaa');
  assert.equal(rows[0].title, 'নতুন ভিডিও — & একটি শিরোনাম', 'the XML entity is decoded, not shown raw');
  assert.equal(rows[0].channelTitle, 'Attahreek TV');
  assert.equal(rows[0].publishedAt, '2026-12-04T09:30:00.000Z', 'the published instant is kept as an instant');
  assert.equal(parseFeed('not xml at all', 'x').length, 0, 'garbage is an empty list, never a crash');

  // --- 2. one slow channel does not empty the answer -------------------------
  const realFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (input) => {
    const href = String(input && input.url ? input.url : input);
    asked.push(href);
    if (href.includes('UCslow')) throw new Error('network down');
    if (href.includes('UCbroken')) return { ok: false, status: 500, text: async () => '' };
    return { ok: true, status: 200, text: async () => FEED };
  };

  // three channels: one throws, one answers 500, one works
  const env = { VIDEO_CHANNELS: JSON.stringify([
    { id: 'UCslowAAAAAAAAAAAAAAAA', title: 'ধীর চ্যানেল' },
    { id: 'UCbrokenAAAAAAAAAAAAAA', title: 'ভাঙা চ্যানেল' },
    { id: 'UCworkingAAAAAAAAAAAAA', title: 'কর্মী চ্যানেল' },
  ]) };
  const channels = videoChannels(env);
  assert.equal(channels.length, 3, 'a deployment can name its own channels');
  assert.equal(videoChannels({}).length, CHANNELS.filter((c) => /^UC[\w-]{20,24}$/.test(c.id)).length,
    'without an override every channel with a known id is used, and one still waiting for its id is skipped');

  const origin = 'https://ebrahim-ead.github.io';
  const request = new Request('https://worker.test/new-videos', { method: 'GET', headers: { Origin: origin } });
  const first = await publicNewVideos(request, env, origin, null);
  assert.equal(first.status, 200);
  const body = await first.json();
  assert.equal(body.videos.length, 2, 'the working channel is answered even though two others failed');
  assert.equal(body.videos[0].id, 'aaaaaaaaaaa', 'newest first');
  assert.equal(asked.length, 3, 'one fetch per channel');

  // --- 3. the cache ----------------------------------------------------------
  asked.length = 0;
  const second = await publicNewVideos(request, env, origin, null);
  assert.equal((await second.json()).videos.length, 2);
  assert.equal(asked.length, 0, 'a second reader inside the window costs no fetch at all');

  // An OPTIONS preflight is answered, a POST is refused: this route is read-only.
  assert.equal((await publicNewVideos(new Request('https://worker.test/new-videos', { method: 'OPTIONS', headers: { Origin: origin } }), env, origin, null)).status, 204);
  assert.equal((await publicNewVideos(new Request('https://worker.test/new-videos', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}',
  }), env, origin, null)).status, 405);

  globalThis.fetch = realFetch;

  // --- 4. two lists, one truth ----------------------------------------------
  const cron = JSON.parse(read('tools/video-channels.json')).channels;
  // A channel is added by its handle in one line. Until tools/update-videos.cjs
  // has run once, it has no channel id: it is listed on both sides, asked for by
  // neither, and the rest of the strip is unaffected. Once the id exists, the two
  // lists must agree on it exactly.
  const pending = (c) => !/^UC[\w-]{20,24}$/.test(c.channelId || c.id);
  const key = (c) => (pending(c) ? 'handle:' + String(c.handle || '').toLowerCase() : 'id:' + (c.channelId || c.id));
  assert.deepEqual(
    CHANNELS.map(key).sort(),
    cron.map(key).sort(),
    'the Worker and the cron watch exactly the same channels');
  for (const channel of CHANNELS) {
    if (pending(channel)) {
      const match = cron.find((row) => key(row) === key(channel));
      assert.equal(match.handle, channel.handle, 'a channel waiting for its id is named by its handle on both sides');
      continue;
    }
    const match = cron.find((row) => row.channelId === channel.id);
    assert.equal(channel.title, match.title, 'and they name them the same way: ' + channel.id);
  }

  // --- 5. the gallery and the Worker are wired together ---------------------
  const gallery = read('youtube-gallery.js');
  assert(/\/new-videos/.test(gallery), 'the gallery asks for the newest uploads');
  assert(/freshVideos/.test(gallery) && /fresh\.forEach\(place\)/.test(gallery),
    'and merges them by their own published date, ahead of the rest');
  assert(/await freshVideos/.test(gallery), 'the catalogue waits for them, so the merge is one render');
  const worker = read('ai-worker/worker.mjs');
  assert(/new-videos/.test(worker), 'the Worker advertises the route');
  assert(/path==='\/new-videos'\)return publicNewVideos/.test(worker), 'and dispatches it with the request context');

  // --- 6. the cron is back to five minutes ----------------------------------
  const workflow = read('.github/workflows/update-videos.yml');
  const cronLine = /- cron: '([^']+)'/.exec(workflow);
  const minutes = cronLine[1].split(' ')[0].split(',').map(Number).sort((a, b) => a - b);
  assert.equal(minutes.length, 12, 'the catalogue job now runs twelve times an hour');
  assert(minutes[11] - minutes[10] === 5 && minutes[0] === 2, 'every five minutes, off the hour so the queue is shorter');

  console.log('live uploads: feed parsed, one slow channel survived, the cache holds, and two channel lists agree');
})().catch((error) => { console.error(error); process.exit(1); });
