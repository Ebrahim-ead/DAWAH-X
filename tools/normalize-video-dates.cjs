#!/usr/bin/env node
/* YouTube's RSS feed writes timestamps as «2026-12-12T18:49:41+00:00»; every
   other writer in this repo stores «….000Z». A catalogue that mixes the two
   breaks the newest-first rule (string and Date.parse comparisons disagree
   across the two forms) and the fake-date audit.

   tools/update-videos.cjs normalises on the way in, but a catalogue committed by
   an older run — or one merged from another branch — can still carry the feed
   form. This rewrites such rows and re-sorts, and is safe to run any number of
   times.

   চালানো: node tools/normalize-video-dates.cjs [--dry] */
'use strict';
const fs = require('fs');
const path = require('path');
const FILE = path.join(__dirname, '..', 'youtube-videos.json');
const DRY = process.argv.includes('--dry');

const rows = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const iso = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
let fixed = 0;
let blanked = 0;
for (const v of rows) {
  const s = v.publishedAt;
  if (!s || iso.test(s)) continue;
  const t = Date.parse(s);
  if (Number.isNaN(t)) { v.publishedAt = ''; blanked++; } else { v.publishedAt = new Date(t).toISOString(); fixed++; }
}
/* the catalogue's own rule: newest first, dateless rows last */
const when = (v) => (v.publishedAt ? Date.parse(v.publishedAt) : 0);
rows.sort((a, b) => when(b) - when(a));

let broken = -1;
let previous = Infinity;
rows.forEach((v, i) => { const t = when(v); if (t > previous && broken < 0) broken = i; previous = t; });

if (!DRY) fs.writeFileSync(FILE, JSON.stringify(rows));
console.log(JSON.stringify({ rows: rows.length, normalised: fixed, blanked, newestFirst: broken === -1, dry: DRY }));
if (broken >= 0) process.exitCode = 1;
