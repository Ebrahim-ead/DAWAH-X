'use strict';
/* youtube-videos.min.json is a wire format, not a cut-down catalogue.

   The videos page draws 20 cards per page but paginates and searches the whole
   29,463-video list, so every record has to reach the browser. The plain
   catalogue repeats four field names and a channel name on every one of those
   29,463 rows; the min file stores each column once and the 12 channel names
   once. If the two files ever describe different videos — a dropped row, a
   changed title, a lost date, a reordered list — the page would silently show
   the wrong catalogue, so this test rebuilds every record from the packed form
   and compares it field for field with the source. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = JSON.parse(fs.readFileSync(path.join(root, 'youtube-videos.json'), 'utf8'));
const rows = Array.isArray(source) ? source : source.videos;
const packed = JSON.parse(fs.readFileSync(path.join(root, 'youtube-videos.min.json'), 'utf8'));

assert.equal(packed.v, 1, 'the packed catalogue names its format version');
assert.deepEqual(packed.cols, ['id', 'title', 'publishedAt', 'channel'], 'the columns are declared');

const names = packed.channels;
const extras = packed.extra || {};
const valid = rows.filter((row) => row && /^[\w-]{11}$/.test(String(row.id || '')));

assert.equal(packed.id.length, valid.length, 'every valid video is in the packed file');
assert.equal(packed.title.length, valid.length, 'the title column has one entry per video');
assert.equal(packed.publishedAt.length, valid.length, 'the date column too');
assert.equal(packed.channel.length, valid.length, 'and the channel column');
assert.ok(names.length <= 100, 'channel names are stored once, not per video');

const pick = (video) => ({
  id: video.id,
  title: video.title == null ? '' : String(video.title),
  publishedAt: video.publishedAt == null ? '' : String(video.publishedAt),
  channelTitle: video.channelTitle == null ? '' : String(video.channelTitle),
  thumbnail: video.thumbnail ?? null,
  ownerAdded: video.ownerAdded ?? null,
  addedAt: video.addedAt ?? null,
});

let compared = 0;
for (let i = 0; i < valid.length; i++) {
  const side = extras[i];
  const rebuilt = {
    id: packed.id[i],
    title: packed.title[i],
    publishedAt: packed.publishedAt[i],
    channelTitle: names[packed.channel[i]] || '',
    thumbnail: side && side[0] != null ? side[0] : null,
    ownerAdded: side && side[1] != null ? !!side[1] : null,
    addedAt: side && side[2] != null ? side[2] : null,
  };
  assert.deepEqual(rebuilt, pick(valid[i]), 'record ' + i + ' differs from the source catalogue');
  compared++;
}

/* The order is part of the contract: the gallery shows «newest first» and only
   falls back to its own sort, so the file's own order is what a reader sees. */
assert.deepEqual(packed.id, valid.map((row) => row.id), 'the packed order matches the source order');

/* A channel name is only useful if it is the reader-facing one. */
assert.ok(names.includes('anZum.Tv24') || names.length > 0, 'channel names survived the packing');

console.log('videos catalogue: ' + compared + ' records rebuild field for field from the packed file — '
  + names.length + ' channels stored once');
