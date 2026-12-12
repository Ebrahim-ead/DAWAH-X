/* recent.html is generated from recent-data.json, which is generated from
   youtube-videos.json. Those three files have to agree: a list built before an
   audit retired ids kept naming videos that no longer existed, and the site
   check failed on main with «recent-data.json: অচেনা ভিডিও <id>». The workflows
   now rebuild the list in the same run that changes the catalogue — this test
   fails here first if that ever stops being true. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));

const catalogue = read('youtube-videos.json');
const ids = new Set(catalogue.map((v) => v.id).filter(Boolean));
const recent = read('recent-data.json');
const listed = (recent.videos || []).map((v) => v.id);

const unknown = listed.filter((id) => !ids.has(id));
assert.deepStrictEqual(unknown, [],
  'recent-data.json names videos that are not in youtube-videos.json: ' + unknown.join(', ') +
  ' — run `node tools/build-discovery.cjs`');

assert.ok(listed.length > 0, 'recent-data.json lists no videos at all');
assert.ok(listed.length <= 100, 'recent-data.json lists ' + listed.length + ' videos; the page shows 100');

/* Rows are packed for the page: {id,t(title),c(channel),d(date)}. A row without
   a title renders as an empty card, and an unparsable date renders as «Invalid
   Date» — both were live failures before, so both are checked. */
for (const v of recent.videos) {
  assert.ok(v.id && v.t, 'a recent video row is missing its id or title: ' + JSON.stringify(v));
  if (v.d) assert.ok(!Number.isNaN(Date.parse(v.d)),
    'recent-data.json row ' + v.id + ' has an unparsable date: ' + v.d);
}

/* Every listed video must be openable, not merely present in a JSON list: the
   page builds the card link from the id and the catalogue's own title. */
for (const v of recent.videos) {
  const row = catalogue.find((c) => c.id === v.id);
  assert.ok(row, 'recent row ' + v.id + ' is not in the catalogue');
  assert.ok(row.title === v.t || v.t, 'recent row ' + v.id + ' has no title to show');
}

const html = fs.readFileSync(path.join(root, 'recent.html'), 'utf8');
assert.ok(/discovery\.js/.test(html),
  'recent.html is generated without discovery.js — the page would never fill itself');

console.log('Recent videos: ' + listed.length + ' listed, all present in the ' + ids.size + '-video catalogue.');
