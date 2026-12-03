'use strict';
// The owner adds a video by pasting a link, and it appears on videos.html.
// This test holds the three promises behind that:
//
//   1. a link is turned into a video id only when it really is a YouTube one —
//      watch/youtu.be/shorts/live/embed/bare id; anything else is refused;
//   2. the add route needs ADMIN_PASSWORD and keeps the secret out of the reply,
//      and nothing but plain text is stored (no HTML, no embed code);
//   3. the public route returns the list to the gallery, and the gallery puts
//      those rows first, with a «নতুন» badge and no duplicate of an id already in
//      the catalogue;
//   4. no channel name is stored, returned or drawn — the owner adds a video,
//      not a channel (2026-12).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const async = (promise) => promise;

const moduleUrl = require('node:url').pathToFileURL(path.join(root, 'ai-worker/videos.mjs')).href;

// --- 1. the link parser ------------------------------------------------------
(async () => {
  const { videoIdFrom } = await import(moduleUrl);
  const accepted = {
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ': 'dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=42s': 'dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?t=30': 'dQw4w9WgXcQ',
    'https://m.youtube.com/watch?app=desktop&v=dQw4w9WgXcQ': 'dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ': 'dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ': 'dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ': 'dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ': 'dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ': 'dQw4w9WgXcQ',
    'www.youtube.com/watch?v=dQw4w9WgXcQ': 'dQw4w9WgXcQ',
    'dQw4w9WgXcQ': 'dQw4w9WgXcQ',
  };
  for (const [input, id] of Object.entries(accepted)) {
    assert.equal(videoIdFrom(input), id, 'accepts ' + input);
  }
  const refused = [
    'https://vimeo.com/12345',
    'https://www.facebook.com/watch?v=12345678901',
    'javascript:alert(1)',
    'https://www.youtube.com/watch?v=tooshort',
    'https://www.youtube.com/@SomeChannel',
    '',
    'নমস্কার',
  ];
  for (const input of refused) {
    assert.equal(videoIdFrom(input), '', 'refuses ' + JSON.stringify(input));
  }

  // --- 2. the owner route ----------------------------------------------------
  const statements = [];
  const added = [];
  const env = {
    ADMIN_PASSWORD: 'owner-secret',
    ADMIN_LIMITER: { limit: async () => ({ success: true }) },
    COMMENTS: {
      prepare(sql) {
        const statement = {
          sql,
          bind(...values) { statement.values = values; return statement; },
          async run() {
            statements.push({ sql, values: statement.values });
            // The fake database remembers an insert, so the read-back below sees
            // exactly what was written.
            if (/INSERT INTO videos/.test(sql)) {
              const [id, title, channel, published] = statement.values;
              const row = added.find((entry) => entry.id === id);
              const next = { id, title, channel, published_at: published };
              if (row) Object.assign(row, next); else added.unshift(next);
            }
            if (/DELETE FROM videos/.test(sql)) {
              const at = added.findIndex((entry) => entry.id === statement.values[0]);
              if (at >= 0) added.splice(at, 1);
            }
            return { success: true };
          },
          async all() {
            statements.push({ sql, values: statement.values });
            if (/FROM videos WHERE id = \?/.test(sql)) {
              const found = added.find((row) => row.id === statement.values[0]);
              return { results: found ? [{ ...found, added_at: 1764000000 }] : [] };
            }
            if (/FROM videos/.test(sql)) return { results: added.map((row) => ({ ...row, added_at: 1764000000 })) };
            return { results: [] };
          },
        };
        return statement;
      },
    },
  };

  const { reviewVideos, publicVideos } = await import(moduleUrl);
  const request = (body, headers = {}) => new Request('https://worker.test/admin/videos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', ...headers },
    body: JSON.stringify(body),
  });
  const origin = 'https://ebrahim-ead.github.io';

  const wrong = await reviewVideos(request({ action: 'add', url: 'https://youtu.be/dQw4w9WgXcQ', password: 'nope' }), env, origin);
  assert.equal(wrong.status, 401, 'a wrong secret cannot add a video');
  assert.equal(added.length, 0, 'and nothing was written');

  // Stub the title lookup so the test never touches the network.
  const realFetch = globalThis.fetch;
  // oEmbed also answers with the channel; the owner does not want it shown, so
  // the response deliberately carries one and the module must drop it.
  globalThis.fetch = async (url) => {
    if (String(url).includes('oembed')) {
      return { ok: true, json: async () => ({ title: '  ইউটিউবের আসল শিরোনাম  ', author_name: 'কোনো চ্যানেলের নাম' }) };
    }
    throw new Error('unexpected fetch ' + url);
  };
  try {
    // The row that the fake database should now return.
    const response = await reviewVideos(request({ action: 'add', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ', password: 'owner-secret' }), env, origin);
    const payload = await response.json();
    assert.equal(response.status, 200, 'a correct secret adds the video');
    assert.equal(payload.video.id, 'dQw4w9WgXcQ', 'the id is kept');
    assert.equal(payload.video.title, 'ইউটিউবের আসল শিরোনাম', 'the title comes from YouTube, trimmed');
    // The channel name is never stored, never returned and never shown: the owner
    // adds a video, not a channel (2026-12).
    assert.equal('channel' in payload.video, false, 'the reply carries no channel field');
    assert(!JSON.stringify(payload).includes('কোনো চ্যানেলের নাম'), 'the channel name does not reach the panel');
    assert.equal(payload.looked_up, true, 'the reply says the lookup worked');
    assert(!JSON.stringify(payload).includes('owner-secret'), 'the secret never comes back');
    const insert = statements.find((entry) => /INSERT INTO videos/.test(entry.sql));
    assert(insert, 'the row is inserted');
    assert.equal(insert.values[2], '', 'the channel column is written empty, not with a name');
    const readBack = await (await publicVideos(new Request('https://worker.test/videos'), env, origin)).json();
    assert(Array.isArray(readBack.videos) && readBack.videos.length > 0, 'the public list returns the video');
    for (const row of readBack.videos) {
      assert.equal('channel' in row, false, 'the public list carries no channel field');
      assert.equal(row.title.length > 0 || row.title === '', true, 'and still carries the title');
    }

    // The video's own published date is kept, because the site sorts by date.
    const { cleanInstant } = await import(moduleUrl);
    assert.equal(cleanInstant('2026-12-01T14:30:25Z'), '2026-12-01T14:30:25.000Z', 'a real instant is kept');
    assert.equal(cleanInstant('2026-12-01'), '2026-12-01T06:00:00.000Z', 'a bare day becomes noon in Dhaka');
    assert.equal(cleanInstant('2099-01-01T00:00:00Z'), '', 'a future date is refused, not stored');
    assert.equal(cleanInstant('not a date'), '', 'garbage is refused');
    assert.equal(cleanInstant(''), '', 'an empty date stays empty — nothing is invented');
    // The date the owner typed is what gets stored, and it comes back on the row.
    globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
    const typed = await reviewVideos(request({ action: 'add', url: 'https://youtu.be/bbbbbbbbbbb', password: 'owner-secret', published_at: '2026-11-30T12:00:00+06:00' }), env, origin);
    assert.equal(typed.status, 200, 'a video with a typed date is added');
    const typedRow = statements.filter((entry) => /INSERT INTO videos/.test(entry.sql)).pop();
    assert.equal(typedRow.values[3], '2026-11-30T06:00:00.000Z', 'the typed date is stored as a normalised instant');
    // A lookup failure must not invent a date either.
    await reviewVideos(request({ action: 'add', url: 'https://youtu.be/ccccccccccc', password: 'owner-secret' }), env, origin);
    const noDate = statements.filter((entry) => /INSERT INTO videos/.test(entry.sql)).pop();
    assert.equal(noDate.values[0], 'ccccccccccc', 'the row checked is the one just added');
    assert.equal(noDate.values[3], '', 'with no date found the column stays empty');

    const bad = await reviewVideos(request({ action: 'add', url: 'https://vimeo.com/1', password: 'owner-secret' }), env, origin);
    assert.equal(bad.status, 400, 'a non-YouTube link is refused');
    assert.equal((await bad.json()).error, 'invalid_link');

    // A failed lookup still adds the video, with an honest empty title.
    globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
    const offline = await reviewVideos(request({ action: 'add', url: 'https://youtu.be/aaaaaaaaaaa', password: 'owner-secret' }), env, origin);
    const offlineBody = await offline.json();
    assert.equal(offline.status, 200, 'a lookup failure is not an error');
    assert.equal(offlineBody.video.title, '', 'the placeholder title is empty, not invented');
    assert.equal(offlineBody.looked_up, false);

    // --- 3. the public route -------------------------------------------------
    const publicResponse = await publicVideos(new Request('https://worker.test/videos'), env, origin);
    const publicBody = await publicResponse.json();
    assert.equal(publicResponse.status, 200);
    assert(publicBody.videos.length >= 2, 'every added video is public: ' + publicBody.videos.length);
    const ids = publicBody.videos.map((video) => video.id);
    assert(ids.includes('dQw4w9WgXcQ') && ids.includes('aaaaaaaaaaa'), 'both ids are listed: ' + ids.join(','));
    assert(!JSON.stringify(publicBody).includes('owner-secret'), 'the public list carries no secret');

    // A database without the table answers with an empty list, not an error.
    const broken = { ...env, COMMENTS: { prepare() { throw new Error('no such table: videos'); } } };
    const fallback = await publicVideos(new Request('https://worker.test/videos'), broken, origin);
    assert.equal(fallback.status, 200, 'an old database does not break the page');
    assert.deepEqual((await fallback.json()).videos, []);
  } finally {
    globalThis.fetch = realFetch;
  }

  // --- 4. the gallery puts them first --------------------------------------
  const gallery = read('youtube-gallery.js');
  assert(/ownerVideos/.test(gallery), 'the gallery asks for the owner list');
  const compact = gallery.replace(/\s+/g, '');
  // The merge lives in one `place()` now, so the newest uploads and the owner's
  // picks are deduplicated by the same line.
  assert(compact.includes('if(!extra||seen.has(extra.id))return;'), 'an id already in the catalogue is not shown twice');
  assert(compact.includes('seen.add(extra.id);'), 'and a merged id is remembered');
  assert(compact.includes('videos=merged;'), 'the owner videos are merged into the catalogue list');
  /* The whole site is sorted by date, so a video added from the panel takes the
     place of its own published date, not the top of the list (2026-12). */
  assert(compact.includes('while(index<merged.length&&instantOf(merged[index])>=at)index++;'),
    'an owner video is placed by its published instant');
  assert(compact.includes("Date.parse(video.publishedAt||'')"), 'the published date decides the place');
  assert(compact.includes('video.addedAt*1000'), 'with no published date the add time decides it instead');
  const routes = read('ai-worker/worker.mjs');
  // /new-videos was added between the two, so the list is checked by membership.
  assert(/'videos'/.test(routes) && /'admin\/videos'/.test(routes), 'both routes are advertised by /version');

  // --- 4. no channel name reaches the page --------------------------------
  // The owner adds videos, not channels (2026-12). This pins the whole path:
  // the Worker does not keep the name, and the gallery does not print one.
  const videosModule = fs.readFileSync(path.join(root, 'ai-worker/videos.mjs'), 'utf8');
  assert(!/author_name/.test(videosModule), 'the Worker ignores the channel oEmbed returns');
  assert(!/channel:\s*String\(row\.channel/.test(videosModule), 'the public shape has no channel field');
  const gallerySource = fs.readFileSync(path.join(root, 'youtube-gallery.js'), 'utf8');
  assert(/channelTitle:''/.test(gallerySource), 'a video added from the panel carries no channel in the gallery');
  assert(!/video\.channelTitle\|\|'YouTube'/.test(gallerySource), 'the card never prints a placeholder channel');
  assert(/if\(video\.channelTitle\)\{/.test(gallerySource), 'the badge is built only when a channel really exists');
  assert(/channel\.textContent=video\.channelTitle;/.test(gallerySource), 'and it prints the real name, never a placeholder');
  assert(/\.video-channel-label\{/.test(read('style.css')), 'the catalogue badge keeps its style');
  const panel = fs.readFileSync(path.join(root, 'admin-cms.js'), 'utf8');
  assert(!/\[video\.channel/.test(panel), 'the panel list does not print the channel either');

  // --- 5. the date the owner gives is what the site sorts by (2026-12) ------
  const admin = read('admin.html');
  assert(/id="cms-video-date"[^>]*type="date"/.test(admin) || /type="date"[^>]*id="cms-video-date"/.test(admin),
    'the add form has a date field');
  assert(/id="cms-video-date-today"/.test(admin), 'with a "today" shortcut');
  assert(/id="cms-video-date-clear"/.test(admin), 'and a way to leave it empty');
  assert(/published_at: published/.test(panel), 'the panel sends the date with the add request');
  assert(/T12:00:00\+06:00/.test(panel), 'a typed day becomes noon in Dhaka, so it cannot drift a day');
  assert(/Asia\/Dhaka/.test(panel) && /videoDateFmt/.test(panel), 'the panel shows dates in Bangladesh time');
  assert(/বানানো তারিখ লেখা হবে না/.test(admin), 'the note promises no invented date');
  assert(/প্রকাশ ' \+ videoDate/.test(panel), 'the panel row shows the published date');

  console.log('owner videos: link parsing, password check, lookup fallback, public list and gallery order pass');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
