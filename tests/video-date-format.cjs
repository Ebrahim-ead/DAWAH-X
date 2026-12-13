/* YouTube's RSS feed writes its timestamps as «2026-12-12T15:00:07+00:00».
   tools/update-videos.cjs used to copy that string straight into
   youtube-videos.json, while every other writer stores «….000Z». The mixed
   formats made string comparisons wrong: hundreds of rows sat in the middle of
   the catalogue out of order, the newest uploads fell below 2020 videos, and
   audit-fixes.cjs caught it as a broken newest-first rule.
   This test pins one date format and one ordering rule. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const rows = JSON.parse(fs.readFileSync(path.join(root, 'youtube-videos.json'), 'utf8'));

const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
const odd = rows.filter((v) => v.publishedAt && !ISO.test(v.publishedAt));
assert.deepStrictEqual(odd.slice(0, 5).map((v) => [v.id, v.publishedAt]), [],
  odd.length + ' catalogue dates are not in the «….000Z» form every writer produces — ' +
  'tools/update-videos.cjs must store new Date(t).toISOString(), not the raw feed string');

/* Newest first, dateless rows last. */
let previous = Infinity;
let broken = -1;
rows.forEach((v, i) => {
  const t = v.publishedAt ? Date.parse(v.publishedAt) : 0;
  if (t > previous && broken < 0) broken = i;
  previous = t;
});
assert.strictEqual(broken, -1, 'row ' + broken + ' breaks newest-first ordering');
assert.ok(rows[0].publishedAt, 'the first card must carry a real date');

/* The parser half: the feed string and the stored string must agree. */
const src = fs.readFileSync(path.join(root, 'tools/update-videos.cjs'), 'utf8');
assert.ok(/publishedAt:\s*iso/.test(src) && /new Date\(t\)\.toISOString\(\)/.test(src),
  'tools/update-videos.cjs must normalise the feed timestamp before storing it');

/* The self-healing half: a catalogue that arrives with the feed form — merged
   from another branch, or committed by an older run — must be fixable without
   hand-editing. tools/normalize-video-dates.cjs does that and is safe to repeat. */
const normalizer = path.join(root, 'tools', 'normalize-video-dates.cjs');
assert.ok(fs.existsSync(normalizer), 'tools/normalize-video-dates.cjs is gone — a merged catalogue can no longer be repaired');
const out = require('child_process').execFileSync(process.execPath, [normalizer, '--dry'], { cwd: root, encoding: 'utf8' });
const report = JSON.parse(out.trim().split('\n').pop());
assert.strictEqual(report.normalised, 0, 'the normaliser would still change ' + report.normalised + ' rows — run it');
assert.strictEqual(report.newestFirst, true, 'the normaliser reports the catalogue is out of order');

console.log('Video dates: ' + rows.length + ' rows, one «….000Z» format, newest-first ordering holds.');
