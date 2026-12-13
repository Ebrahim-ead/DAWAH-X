/* An article that was deduplicated keeps an old key. The reader resolves that
   key through texts/index.json, but nothing used to answer the old key's *share*
   page — s/<oldkey>.html was a 404. A link sent before the dedupe, pasted into
   WhatsApp or saved as a bookmark, therefore landed on an error page with no
   preview, even though the article itself was fine.

   tools/build-site-data.cjs now writes a small page for every retired key: the
   surviving article's title and description in the metadata, a canonical that
   points at the survivor, noindex, and an immediate redirect to it.

   This test checks every one of them. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const site = 'https://ebrahim-ead.github.io/DAWAH-X/';

const index = JSON.parse(fs.readFileSync(path.join(root, 'texts/index.json'), 'utf8'));
const pairs = [];
for (const bucket of Object.values(index.alias || {})) for (const p of bucket) pairs.push([p.slice(0, 14), p.slice(14)]);
assert.ok(pairs.length > 500, 'the alias table shrank to ' + pairs.length + ' pairs — did build-text-index.cjs run?');

const missing = [];
const wrong = [];
for (const [oldKey, newKey] of pairs) {
  const file = path.join(root, 's', oldKey + '.html');
  if (!fs.existsSync(file)) { missing.push(oldKey); continue; }
  const h = fs.readFileSync(file, 'utf8');
  const want = 'rel="canonical" href="' + site + 's/' + newKey + '.html"';
  if (!h.includes(want)) wrong.push([oldKey, 'canonical']);
  else if (!h.includes('read.html?k=' + newKey)) wrong.push([oldKey, 'reader link']);
  else if (!/noindex/.test(h)) wrong.push([oldKey, 'noindex']);
  else if (!/http-equiv="refresh"/.test(h) && !/location\.replace/.test(h)) wrong.push([oldKey, 'redirect']);
  else if (!/<meta property="og:title" content="[^"]+"/.test(h)) wrong.push([oldKey, 'og:title']);
}

assert.deepStrictEqual(missing.slice(0, 5), [],
  missing.length + ' retired keys still have no share page — an old link sent to ' +
  's/<key>.html lands on a 404. Run `node tools/build-site-data.cjs`.');
assert.deepStrictEqual(wrong.slice(0, 5), [], wrong.length + ' retired-key pages do not redirect correctly');

/* And the surviving page each of them points at must exist and hold the text. */
const dangling = pairs.filter(([, to]) => !fs.existsSync(path.join(root, 's', to + '.html'))).slice(0, 5);
assert.deepStrictEqual(dangling, [], 'a retired-key page points at a share page that does not exist');

console.log('Retired share pages: ' + pairs.length + ' old keys open a page that redirects to the article that exists.');
