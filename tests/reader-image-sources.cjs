/* The reader writes each article's stored HTML into the page after checking it.
   Two sources write protocol-relative image addresses («//cdn.printfriendly.com/…»)
   and the check used to require «https://» exactly, so any picture written that
   way was dropped silently. Protocol-relative and same-site paths now resolve
   against the page; anything that is not http(s) — file:, javascript:, data: —
   is still refused.

   This test runs the shipped sanitiser over real stored article HTML.

   It also names what it counts. A stored address the sanitiser refuses on
   purpose is not a defect in the reader — the <img> is dropped and the article
   reads on — so the report separates «refused by design» from «would have
   rendered and was lost». Only the second is a fault. */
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
const refused = new Map(); // address -> how many articles store it
for (const f of fs.readdirSync(textsDir)) {
  if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
  const o = JSON.parse(fs.readFileSync(path.join(textsDir, f), 'utf8'));
  for (const k in o) {
    const h = String((o[k] && o[k].h) || '');
    for (const m of h.matchAll(/<img[^>]+src="([^"]+)"/g)) {
      tags++;
      const u = m[1].trim();
      /* The sanitiser keeps http(s), turns «//host/…» into https, and resolves a
         same-site «/path» against the page — exactly the three shapes below.
         Anything else (file:, javascript:, data:) is refused before an <img>
         reaches the article, so it can never show a broken image. */
      const ok = /^https?:\/\//i.test(u) || /^\/\//.test(u) || /^\/(?!\/)/.test(u);
      if (!ok) refused.set(u.slice(0, 60), (refused.get(u.slice(0, 60)) || 0) + 1);
    }
  }
}
/* A refusal is correct behaviour, but a large share of them would mean the
   sanitiser is eating article content — that is the line worth failing on. */
const refusedCount = [...refused.values()].reduce((a, b) => a + b, 0);
assert.ok(refusedCount < tags * 0.01,
  'the sanitiser refuses ' + refusedCount + ' of ' + tags + ' stored images: ' + [...refused.keys()].slice(0, 5).join(' | '));
/* And those addresses must genuinely disappear rather than render broken:
   drive the shipped sanitiser over the one article that stores a file: src. */
const appsrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const start = appsrc.indexOf('const READ_TAGS='), end = appsrc.indexOf('const readTitle=', start);
assert.ok(start >= 0 && end > start, 'the article sanitiser moved out of app.js');
const { JSDOM } = require('jsdom');
const sandbox = new JSDOM('<!doctype html>', {
  url: 'https://ebrahim-ead.github.io/DAWAH-X/read.html',
  runScripts: 'outside-only',
});
sandbox.window.eval(appsrc.slice(start, end) + '\nwindow.__safeArticle=safeArticle;');
let checkedFileSrc = 0;
for (const f of fs.readdirSync(textsDir)) {
  if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
  const o = JSON.parse(fs.readFileSync(path.join(textsDir, f), 'utf8'));
  for (const k in o) {
    const r = o[k] || {};
    const h = String(r.h || '');
    if (!/<img[^>]+src="(?:file|javascript|data):/i.test(h)) continue;
    checkedFileSrc++;
    const out = sandbox.window.__safeArticle(h, r.u || '', r.s || '');
    for (const img of out.querySelectorAll('img')) {
      assert.ok(
        /^https?:\/\//i.test(img.getAttribute('src') || ''),
        k + ' rendered a non-http(s) image: ' + img.getAttribute('src')
      );
    }
    assert.ok(!/(?:file|javascript|data):/i.test(out.innerHTML), k + ' kept a refused address in the article HTML');
  }
}
sandbox.window.close();
assert.ok(checkedFileSrc > 0, 'no stored article has a refused address any more — this check has gone stale');

console.log('Reader images: ' + tags + ' stored <img> addresses, ' +
  (refusedCount
    ? refusedCount + ' refused by the sanitiser on purpose (' +
      [...refused.keys()].map((u) => (/^file:/i.test(u) ? 'file: ' : /^data:/i.test(u) ? 'data: ' : 'other ') + u.slice(0, 46)).slice(0, 3).join(' | ') + ') — none can render as a broken image'
    : 'all renderable') + '.');
