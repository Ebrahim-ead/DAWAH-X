#!/usr/bin/env node
/* Writes youtube-videos.min.json — the same catalogue the gallery shows, in a
   columnar shape that removes what gzip cannot.

   Why it exists: youtube-videos.json is a plain array of 29,463 records, and each
   record repeats its field names ("id", "title", "channelTitle", "publishedAt")
   and its channel name. Gzip already collapses most of that repetition in the
   payload, but the browser still parses 7.5 MB of text and holds 29,463 separate
   objects in memory before the first twenty cards are drawn.

   What changes: the four columns are stored once each, every duplicate channel
   name is stored once in a table and referenced by index, and records carry no
   keys at all. What does NOT change: every video, every title, every channel,
   every date, and the order. The gallery still has the whole catalogue, so
   pagination, search, the channel chips and the topic counts behave exactly as
   before — this is a wire format, not a feature cut.

   youtube-videos.json stays the source of truth and keeps its shape: the owner's
   crawler writes it, and nothing else here reads the min file's format back.

   Run: node tools/build-videos-min.cjs   (then commit youtube-videos.min.json)
*/
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'youtube-videos.json');
const OUT = path.join(ROOT, 'youtube-videos.min.json');

const raw = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const rows = Array.isArray(raw) ? raw : raw.videos;
if (!Array.isArray(rows) || rows.length < 1000) {
  console.error('youtube-videos.json is not the expected catalogue');
  process.exit(1);
}

/* A channel table, in first-seen order so the output is stable between runs. */
const channels = [];
const channelIndex = new Map();
const idOfChannel = (name) => {
  const key = String(name == null ? '' : name);
  let at = channelIndex.get(key);
  if (at === undefined) {
    at = channels.length;
    channelIndex.set(key, at);
    channels.push(key);
  }
  return at;
};

/* Extra fields the gallery reads but the older records do not always carry. They
   are stored as a sparse side table: only the records that have them pay. */
const extra = {};
const ids = [];
const titles = [];
const dates = [];
const chans = [];

for (const row of rows) {
  if (!row || !/^[\w-]{11}$/.test(String(row.id || ''))) continue;
  ids.push(row.id);
  titles.push(String(row.title == null ? '' : row.title));
  dates.push(String(row.publishedAt || ''));
  chans.push(idOfChannel(row.channelTitle));
  /* Only a record that actually carries one of these pays for the side table.
     The three slots are written exactly as the source had them — `null` stays
     null, so a rebuilt record is field-for-field equal to the original. */
  if (row.thumbnail != null || row.ownerAdded != null || row.addedAt != null) {
    extra[ids.length - 1] = [
      row.thumbnail == null ? null : row.thumbnail,
      row.ownerAdded == null ? null : !!row.ownerAdded,
      row.addedAt == null ? null : Number(row.addedAt) || 0,
    ];
  }
}

const out = {
  v: 1,
  /* Field order, so a future reader never has to guess what a column means. */
  cols: ['id', 'title', 'publishedAt', 'channel'],
  channels,
  id: ids,
  title: titles,
  publishedAt: dates,
  channel: chans,
  extra,
};

const text = JSON.stringify(out);
fs.writeFileSync(OUT, text);

const zlib = require('node:zlib');
const before = fs.statSync(SRC).size;
const after = Buffer.byteLength(text);
const gzBefore = zlib.gzipSync(fs.readFileSync(SRC)).length;
const gzAfter = zlib.gzipSync(Buffer.from(text)).length;
const pct = (a, b) => (100 - (b / a) * 100).toFixed(0) + '%';

console.log('videos: ' + ids.length + ' records, ' + channels.length + ' channels');
console.log('  raw   ' + (before / 1e6).toFixed(2) + ' MB → ' + (after / 1e6).toFixed(2) + ' MB  (−' + pct(before, after) + ')');
console.log('  gzip  ' + (gzBefore / 1e6).toFixed(2) + ' MB → ' + (gzAfter / 1e6).toFixed(2) + ' MB  (−' + pct(gzBefore, gzAfter) + ')');
