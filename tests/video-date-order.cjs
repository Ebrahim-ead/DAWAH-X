'use strict';
/* প্যানেল থেকে যোগ করা ভিডিওর তারিখ (2026-12)।
   সাইটের সব কিছু তারিখ অনুযায়ী সাজানো, তাই হাতে যোগ করা ভিডিওও উপরে নয় —
   তার নিজের প্রকাশের তারিখের জায়গায় বসে। এই পরীক্ষা তিনটি প্রতিশ্রুতি ধরে:
     1. তারিখ থাকলে সেই তারিখেই স্থান, না থাকলে যোগ করার সময়েই (ভুয়া তারিখ নয়);
     2. ক্যাটালগে আগেই থাকা ভিডিও দ্বিতীয়বার আসে না;
     3. তারিখ ও দিন→মুহূর্তের হিসাব বাংলাদেশ সময়ে, এক দিন এদিক-ওদিক হয় না।
   চালানো: node tests/video-date-order.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

// 1. the merge rule, taken straight out of the gallery so this follows the real code
const source = read('youtube-gallery.js');
const start = source.indexOf('const instantOf=video=>');
const end = source.indexOf('videos=merged;') + 'videos=merged;'.length;
assert(start > 0 && end > start, 'the merge block is still where this test looks for it');

function merge(own, extras, fresh = []) {
  const block = source.slice(start, end);
  const seen = new Set(own.map((video) => video.id));
  // `fresh` is the newest uploads the Worker answers (/new-videos); an empty list
  // is the old behaviour, so the rest of this file still runs as it did.
  return new Function('own', 'extras', 'fresh', 'seen', block + '; return merged;')(own, extras, fresh, seen);
}

const at = (iso) => Date.parse(iso) / 1000;
const catalogue = [
  { id: 'AAAAAAAAAAA', publishedAt: '2026-12-02T15:00:00Z' },
  { id: 'BBBBBBBBBBB', publishedAt: '2026-11-30T10:00:00Z' },
  { id: 'CCCCCCCCCCC', publishedAt: '2026-11-20T10:00:00Z' },
];
const panel = [
  // a real published date — it decides the place
  { id: 'DDDDDDDDDDD', publishedAt: '2026-12-01T06:00:00Z', ownerAdded: true, addedAt: at('2026-11-25T00:00:00Z') },
  // no date at all — the day it was added decides, and nothing is invented
  { id: 'EEEEEEEEEEE', publishedAt: '', ownerAdded: true, addedAt: at('2026-11-28T00:00:00Z') },
  // added today but published long ago — it must sit by its date, not on top
  { id: 'FFFFFFFFFFFF'.slice(0, 11), publishedAt: '2026-11-15T06:00:00Z', ownerAdded: true, addedAt: at('2026-12-02T00:00:00Z') },
  // an id the catalogue already has — never shown twice
  { id: 'AAAAAAAAAAA', publishedAt: '2026-12-02T15:00:00Z', ownerAdded: true, addedAt: at('2026-12-02T00:00:00Z') },
];

const merged = merge(catalogue, panel);
const order = merged.map((video) => video.id.slice(0, 3));
assert.deepEqual(order, ['AAA', 'DDD', 'BBB', 'EEE', 'CCC', 'FFF'],
  'owner videos are placed by date, not pasted on top: ' + order.join(','));
assert.equal(merged.length, 6, 'a video already in the catalogue is not added twice');
assert.equal(merged.filter((video) => video.id === 'AAAAAAAAAAA').length, 1, 'no duplicate of a catalogue id');
// the newest is still first and the oldest last, as the rest of the site is
const instants = merged.map((video) => {
  const published = Date.parse(video.publishedAt || '');
  return Number.isNaN(published) ? video.addedAt * 1000 : published;
});
for (let i = 1; i < instants.length; i += 1) {
  assert(instants[i - 1] >= instants[i], 'the merged list is newest first at position ' + i);
}

// 1b. the live feed: a video published minutes ago is placed by its own date
const live = merge(catalogue, panel, [
  { id: 'ZZZZZZZZZZZ', publishedAt: '2026-12-02T18:40:00Z', title: 'সদ্য প্রকাশিত' },
]);
assert.equal(live[0].id, 'ZZZZZZZZZZZ', 'the newest upload is first, by its published instant');
assert.equal(live.length, 7, 'and it is added once');

// 2. the card prints the date it has, or says the video was added — never a fake date
const cardDate = /if\(video\.publishedAt\)\{[\s\S]*?\}else if\(video\.ownerAdded&&video\.addedAt\)\{[\s\S]*?যোগ হয়েছে[\s\S]*?\}/;
assert(cardDate.test(source), 'a card with no published date says "যোগ হয়েছে" instead of inventing one');
assert(/time\.dateTime=video\.publishedAt;/.test(source), 'the card exposes the real instant in <time datetime>');

// 3. day → instant: noon in Dhaka, so the calendar day never drifts
const panelSource = read('admin-cms.js');
assert(/T12:00:00\+06:00/.test(panelSource), 'a typed day becomes noon in Dhaka');
const fmt = new Intl.DateTimeFormat('bn-BD-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' });
const shown = (day) => fmt.format(new Date(day + 'T12:00:00+06:00'));
for (const day of ['2026-01-01', '2026-06-15', '2026-12-31', '2026-02-28']) {
  const text = shown(day);
  const back = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(day + 'T12:00:00+06:00'));
  assert.equal(back, day, 'the day survives the round trip: ' + day + ' → ' + text);
}

// 4. the Worker never invents one either
(async () => {
  const { cleanInstant } = await import(require('node:url').pathToFileURL(path.join(root, 'ai-worker/videos.mjs')).href);
  assert.equal(cleanInstant('2026-12-01T14:30:25Z'), '2026-12-01T14:30:25.000Z', 'a full instant is kept as it is');
  assert.equal(cleanInstant('2026-11-30'), '2026-11-30T06:00:00.000Z', 'a day-only value becomes noon in Dhaka');
  assert.equal(cleanInstant('2026-02-30'), '', 'a day that does not exist is refused');
  assert.equal(cleanInstant(''), '', 'an empty value stays empty');
  assert.equal(cleanInstant('next tuesday'), '', 'words are refused');
  assert.equal(cleanInstant('2099-01-01T00:00:00Z'), '', 'a future date is refused');
  console.log('video dates: sort order, no duplicates, no invented date, Bangladesh-time days — all pass');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

// --- the many-extras shortcut keeps the same order -------------------------
// `place()` splices one row at a time into a 13,898-row list, which is fine for
// the usual handful of owner videos and slow for a hundred. Above 24 rows the
// gallery sorts once instead. Both paths must produce the same list.
const bulkStart = source.indexOf('if(fresh.length+extras.length>24){');
assert(bulkStart > 0 && source.indexOf('videos=merged;', bulkStart) > bulkStart,
  'the many-extras path is where this test looks for it');
const bulkBlock = source.slice(start, source.indexOf('videos=merged;'));
const iOf = (video) => { const p = Date.parse(video.publishedAt || ''); return Number.isNaN(p) ? (video.addedAt ? video.addedAt * 1000 : 0) : p; };
const many = (n, offset, prefix) => Array.from({ length: n }, (_, i) => ({
  id: prefix + i, publishedAt: new Date(Date.UTC(2026, 11, 1) - i * 3600e3 + offset).toISOString(),
}));
const catalogueRows = many(200, 0, 'ID'), ownerRows = many(60, 3 * 3600e3, 'EX');
const viaFastPath = new Function('own', 'extras', 'fresh', 'seen',
  'return (()=>{' + bulkBlock + 'return merged.map(v=>v.id)})()')(catalogueRows, ownerRows, [], new Set(catalogueRows.map((v) => v.id)));
const viaPlace = new Function('own', 'extras', 'fresh', 'seen', 'instantOf',
  'return (()=>{const merged=own.slice();const place=(extra)=>{if(!extra||seen.has(extra.id))return;seen.add(extra.id);const at=instantOf(extra);let i=0;while(i<merged.length&&instantOf(merged[i])>=at)i++;merged.splice(i,0,extra)};fresh.forEach(place);extras.forEach(place);return merged.map(v=>v.id)})()'
)(catalogueRows, ownerRows, [], new Set(catalogueRows.map((v) => v.id)), iOf);
assert.deepEqual(viaFastPath, viaPlace, '60 owner videos land in exactly the same order, in one sort');
