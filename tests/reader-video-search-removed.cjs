'use strict';
// The reader page used to offer a «ভিডিও খুঁজুন» box that called SUGGEST.find
// from features.js, where SUGGEST does not exist, so every search failed with
// «খোঁজা যায়নি». The owner asked for the whole block to go: it is gone from the
// page, and no script may still look for it.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

const reader = read('read.html');
assert(!/video-search-suggestions/.test(reader), 'the search box block is gone from read.html');
assert(!/read-find-videos/.test(reader), 'the dead button is gone');
assert(!/read-suggested-videos/.test(reader), 'its results container is gone');
// The neighbouring, working section must stay: it is fed by cross-links.json.
assert(/id="read-videos"/.test(reader) && /id="read-video-links"/.test(reader), 'the related-video section stays');
assert(/id="read-series"/.test(reader) && /id="read-report"/.test(reader), 'series and the correction link stay');

for (const file of ['app.js', 'features.js']) {
  const source = read(file);
  assert(!/read-find-videos|read-suggested-videos|video-search-suggestions/.test(source), `${file} no longer references the removed block`);
}
const features = read('features.js');
assert(!/SUGGEST\.find/.test(features), 'features.js must not call a SUGGEST helper it never had');

// The remaining reader controls keep their disabled/loaded behaviour.
const app = read('app.js');
const list = app.match(/for\(const id of \[([^\]]*)\]\)/g) || [];
assert(list.some(m => /"read-save"/.test(m) && /"read-complete"/.test(m) && !/find-videos/.test(m)),
  'app.js still enables the save, quote and complete controls');

// The videos page has its own working search and must keep it.
const videos = read('videos.html');
assert(/id="video-search"/.test(videos), 'the videos page keeps its own search box');

console.log('reader video-search block: removed from read.html, its dead handler removed with it, the real video and series sections untouched pass');
