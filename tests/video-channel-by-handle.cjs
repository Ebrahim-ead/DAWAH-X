'use strict';
/* A new channel is one line in tools/video-channels.json — a handle and nothing
   else. The owner should not have to look up a channel id or type the channel's
   name; the run itself finds the id on the channel's own page and reads the name
   out of the feed. This was not true until now: a channel with an empty `title`
   was skipped before the lookup could even run, so a new line did nothing.

   The whole run is done against local fixture files, so no network is touched.
   চালানো: node tests/video-channel-by-handle.cjs */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawahx-byhandle-'));
const tools = path.join(dir, 'tools');
const fixtures = path.join(dir, 'fixtures');
fs.mkdirSync(tools);
fs.mkdirSync(fixtures);
const write = (rel, data) => fs.writeFileSync(path.join(dir, rel), typeof data === 'string' ? data : JSON.stringify(data));
const enc = (url) => encodeURIComponent(url);

const HANDLE = '@anZumTv24';
const CHANNEL = 'UC' + 'zZ9'.repeat(7) + 'q'; // the real shape: UC + 22 characters
const KNOWN = 'KnownVideo1';
const NEW = 'NewVideo001';

try {
  for (const name of ['update-videos.cjs', 'video-catchup.cjs', 'video-blocklist.cjs']) {
    fs.copyFileSync(path.join(__dirname, '../tools', name), path.join(tools, name));
  }
  write('tools/video-blocklist.json', { v: 1, ids: [] });
  // Only a handle. No channelId, no title — exactly what the owner adds.
  write('tools/video-channels.json', {
    addSince: '2020-01-01T00:00:00Z',
    channels: [{ title: '', handle: HANDLE, channelId: '', backfill: true }],
  });
  const videos = Array.from({ length: 1000 }, (_, i) => ({
    id: String(i).padStart(11, '0'), title: 'পুরোনো', channelTitle: 'অন্য চ্যানেল', publishedAt: '2026-01-01T00:00:00Z',
  }));
  write('youtube-videos.json', videos);
  write('stats.json', { videos: 1000 });

  // The channel's own page carries its id where YouTube always puts it.
  fs.writeFileSync(path.join(fixtures, enc('https://www.youtube.com/' + HANDLE)),
    '<html><head><meta itemprop="channelId" content="' + CHANNEL + '"></head></html>');

  // The feed carries the channel's name in its own <title>, and one new upload.
  const feed = '<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">'
    + '<title>আন যুম টিভি</title>'
    + '<entry><yt:videoId>' + NEW + '</yt:videoId><yt:channelId>' + CHANNEL + '</yt:channelId>'
    + '<title>নতুন আলোচনা</title><published>2026-12-10T10:00:00+00:00</published></entry>'
    + '<entry><yt:videoId>' + KNOWN + '</yt:videoId><yt:channelId>' + CHANNEL + '</yt:channelId>'
    + '<title>পুরোনো আলোচনা</title><published>2019-05-01T10:00:00+00:00</published></entry>'
    + '</feed>';
  for (const url of ['https://www.youtube.com/feeds/videos.xml?channel_id=' + CHANNEL,
    'https://www.youtube.com/feeds/videos.xml?playlist_id=UU' + CHANNEL.slice(2)]) {
    fs.writeFileSync(path.join(fixtures, enc(url)), feed);
  }

  const run = spawnSync(process.execPath, [path.join(tools, 'update-videos.cjs')], {
    cwd: dir, encoding: 'utf8', env: Object.assign({}, process.env, { VIDEO_FIXTURES: fixtures }),
  });
  assert.equal(run.status, 0, 'the run succeeds:\n' + run.stdout + run.stderr);

  const config = JSON.parse(fs.readFileSync(path.join(tools, 'video-channels.json'), 'utf8'));
  const channel = config.channels[0];
  assert.equal(channel.channelId, CHANNEL, 'the channel id is found from the handle alone');
  assert.equal(channel.title, 'আন যুম টিভি', 'and the name comes from the channel’s own feed — nobody typed it');

  const list = JSON.parse(fs.readFileSync(path.join(dir, 'youtube-videos.json'), 'utf8'));
  const added = list.find((row) => row.id === NEW);
  assert(added, 'the new upload is in the catalogue');
  assert.equal(added.channelTitle, 'আন যুম টিভি', 'filed under the channel’s real name');
  /* The feed writes «+00:00»; the catalogue stores the «….000Z» form every
     other writer produces, so newest-first ordering and the fake-date audit
     work on all rows alike. */
  assert.equal(added.publishedAt, '2026-12-10T10:00:00.000Z', 'with the date YouTube gave, not the moment it was read, in the one stored format');
  assert(!list.some((row) => row.id === KNOWN), 'an upload from before addSince stays out of the standing collection, as the owner set it');

  const stats = JSON.parse(fs.readFileSync(path.join(dir, 'stats.json'), 'utf8'));
  assert.equal(stats.videos, list.length, 'the home page counter follows the list');

  // --- the bookkeeping the pipeline reads --------------------------------
  // update-videos.cjs decides whether a channel has fallen behind from
  // `lastLatest`/`lastCount` in the same file. A backfill that adds thousands of
  // videos but leaves those numbers at the old value makes every filled channel
  // look stuck. The block is lifted out of the real script and run on a stale
  // config, so what is tested is the code that runs, not a copy of it.
  const real = fs.readFileSync(path.join(__dirname, '../tools/backfill-videos.cjs'), 'utf8');
  const start = real.indexOf('  const newest = new Map(), counts = new Map();');
  const end = real.indexOf('if (configChanged) fs.writeFileSync(CONFIG', start);
  assert(start > 0 && end > start, 'the bookkeeping block is in the backfill script');
  const block = real.slice(start, end);
  const rows = [
    { id: 'aaaaaaaaaaa', channelTitle: 'চ্যানেল ক', publishedAt: '2026-12-09T10:00:00Z' },
    { id: 'bbbbbbbbbbb', channelTitle: 'চ্যানেল ক', publishedAt: '2026-12-08T10:00:00Z' },
    { id: 'ccccccccccc', channelTitle: 'চ্যানেল ক', publishedAt: '' },
    { id: 'ddddddddddd', channelTitle: 'চ্যানেল খ', publishedAt: '2026-11-01T10:00:00Z' },
  ];
  const stale = { channels: [
    { title: 'চ্যানেল ক', lastLatest: '2026-01-01T00:00:00.000Z', lastCount: 15 },
    { title: 'চ্যানেল খ', lastLatest: '2026-11-01T10:00:00.000Z', lastCount: 1 },
    { title: 'এখনো কিছু নেই', lastCount: 0 },
  ] };
  const bookkeep = new Function('videos', 'config', 'configChanged', block + '\nreturn { config, configChanged };');
  const result = bookkeep(rows, stale, false);
  const filled = result.config.channels[0];
  assert.equal(filled.lastCount, 3, 'the count follows the catalogue, undated rows included');
  assert.equal(filled.lastLatest, '2026-12-09T10:00:00.000Z', 'and the newest date is the newest one with a date');
  assert.equal(result.config.channels[1].lastCount, 1, 'a channel that did not change is left exactly as it was');
  assert.equal(result.config.channels[2].lastCount, 0, 'a channel with no videos is not given an invented date');
  assert.equal(result.configChanged, true, 'and the file is written because something changed');
  const settled = bookkeep(rows, JSON.parse(JSON.stringify(result.config)), false);
  assert.equal(settled.configChanged, false, 'running again on the settled config writes nothing');

  console.log('Channel by handle: a single line with a handle becomes a real channel — id found, name read from the feed, new upload added, bookkeeping kept true.');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
