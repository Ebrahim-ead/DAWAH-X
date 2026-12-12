/* s/ holds three kinds of page and one workflow that builds them all:

     landing  — the newest SHARE_MAX articles get a real page with an excerpt
     stub     — every other article gets a ~1.2 KB noindex redirect page
     alias    — every retired key gets a page that redirects to the survivor

   The shape is set by two environment variables. build-data.yml sets them; the
   three import workflows used to call build-site-data.cjs with neither, which
   made every article a full landing page: s/ went from 56 MB to 277 MB and the
   sitemap claimed pages that were meant to be stubs. This test requires every
   caller to pass the same pair. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const dir = path.join(root, '.github/workflows');

const callers = [];
for (const f of fs.readdirSync(dir)) {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  if (!/tools\/build-site-data\.cjs/.test(s)) continue;
  callers.push({ f, s });
}
assert.ok(callers.length >= 4, 'expected build-data plus three import workflows to build share pages, found ' + callers.length);

const shapes = new Set();
const value = (s, name) => {
  /* either a literal (SHARE_MAX: '2500') or a GitHub expression with a default
     (SHARE_MAX: ${{ github.event.inputs.share_max || '2500' }}) — take the
     default, which is what a scheduled run uses. */
  const line = s.split('\n').find((l) => new RegExp('^\\s*' + name + ':').test(l));
  if (!line) return null;
  const quoted = [...line.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  return quoted.length ? quoted[quoted.length - 1] : (line.split(':')[1] || '').trim();
};
for (const { f, s } of callers) {
  const max = value(s, 'SHARE_MAX');
  const excerpt = value(s, 'SHARE_EXCERPT');
  assert.ok(max, f + ' runs build-site-data.cjs without SHARE_MAX — every article would become a full landing page');
  assert.ok(excerpt, f + ' runs build-site-data.cjs without SHARE_EXCERPT — pages would differ from every other run');
  shapes.add(max + '/' + excerpt);
}
assert.strictEqual(shapes.size, 1,
  'the workflows build share pages in different shapes: ' + [...shapes].join(' vs ') +
  ' — the same commit would then produce different s/ contents depending on which job ran');

/* The published s/ must look like what those settings produce: a minority of
   landing pages, and a stub for everything else. */
const shareDir = path.join(root, 's');
const files = fs.readdirSync(shareDir).filter((x) => /^[0-9a-f]{14}\.html$/.test(x));
let landing = 0;
let stub = 0;
let alias = 0;
for (const f of files) {
  const h = fs.readFileSync(path.join(shareDir, f), 'utf8');
  if (h.includes('http-equiv="refresh"')) alias++;
  else if (/content="index,follow/.test(h)) landing++;
  else stub++;
}
assert.ok(landing > 0 && landing <= 5000, 'landing pages: ' + landing + ' — the share budget is 2,500');
assert.ok(stub > landing, 'stubs (' + stub + ') should outnumber landing pages (' + landing + ')');
assert.ok(alias > 0, 'no alias pages in s/ — retired keys would 404 again');

const mb = files.reduce((n, f) => n + fs.statSync(path.join(shareDir, f)).size, 0) / 1e6;
assert.ok(mb < 120, 's/ is ' + mb.toFixed(1) + ' MB — the share-page budget is being overrun');

console.log('Share pages: ' + landing + ' landing, ' + stub + ' stubs, ' + alias +
  ' alias, ' + mb.toFixed(1) + ' MB — every caller uses the same SHARE_MAX/SHARE_EXCERPT.');
