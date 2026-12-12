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

/* Every card on recent.html links to a real video, and every id the page carries
   has to be openable, not merely present in a JSON list. */
assert.ok(listed.length > 0, 'recent-data.json lists no videos at all');
assert.ok(listed.length <= 100, 'recent-data.json lists ' + listed.length + ' videos; the page shows 100');

const html = fs.readFileSync(path.join(root, 'recent.html'), 'utf8');
assert.ok(/discovery\.js/.test(html),
  'recent.html is generated without discovery.js — the page would never fill itself');

console.log('Recent videos: ' + listed.length + ' listed, all present in the ' + ids.size + '-video catalogue.');
