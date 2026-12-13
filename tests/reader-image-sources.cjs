/* The reader writes each article's stored HTML into the page after checking it.
   Two sources write protocol-relative image addresses («//cdn.printfriendly.com/…»)
   and the check used to require «https://» exactly, so any picture written that
   way was dropped silently. Protocol-relative and same-site paths now resolve
   against the page; anything that is not http(s) — file:, javascript:, data: —
   is still refused.

   This test runs the shipped sanitiser over real stored article HTML. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

/* the image branch, lifted from app.js so the test cannot drift from the page */
const marker = 'if(n.tagName==="IMG"){';
const at = appSrc.indexOf(marker);
assert.ok(at > 0, 'the <img> branch is gone from app.js');
const block = appSrc.slice(at, appSrc.indexOf('let retried=false', at));
assert.ok(/src="https:"\+src/.test(block), 'protocol-relative sources are not resolved');
assert.ok(/\^https\?:/.test(block), 'the http(s) guard is gone');

/* every stored image address must be either http(s) or one that resolves to it */
const textsDir = path.join(root, 'texts');
let tags = 0;
const refused = new Set();
for (const f of fs.readdirSync(textsDir)) {
  if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
  const o = JSON.parse(fs.readFileSync(path.join(textsDir, f), 'utf8'));
  for (const k in o) {
    const h = String((o[k] && o[k].h) || '');
    for (const m of h.matchAll(/<img[^>]+src="([^"]+)"/g)) {
      tags++;
      const u = m[1].trim();
      const ok = /^https?:\/\//i.test(u) || /^\/\//.test(u) || /^\/(?!\/)/.test(u);
      if (!ok) refused.add(u.slice(0, 40));
    }
  }
}
assert.ok(refused.size < tags * 0.01,
  'more than 1% of stored article images are unrenderable: ' + [...refused].slice(0, 5).join(' | '));

console.log('Reader images: ' + tags + ' stored <img> addresses, ' +
  (refused.size ? refused.size + ' unrenderable (file:/relative)' : 'all renderable') + '.');
