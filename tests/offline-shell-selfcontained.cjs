/* The offline shell is what a reader sees when the network is gone and the page
   they asked for was never cached. It is built inside sw.js, so it cannot fetch
   anything — no stylesheet, no logo file, no favicon request. That is why the
   icon it carried was the browser's blank-tab placeholder: a `<link rel=icon
   href="favicon.svg">` would have been one more request that fails exactly when
   this page runs.

   The icon is now an inline data: SVG. This test keeps the shell self-contained
   (any external subresource would be a broken promise) and keeps it branded and
   usable: a title, the site name, and a way back to the site. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

/* Evaluate only the two constants, under a fake `self`, so the shell can be
   inspected as markup rather than as a string. */
const start = sw.indexOf('const OFFLINE_ICON=');
assert.ok(start > 0, 'the offline shell icon is gone from sw.js');
const end = sw.indexOf("';", sw.indexOf('const OFFLINE=') + 40) + 2;
const scope = 'https://ebrahim-ead.github.io/DAWAH-X/';
const built = new Function('self', sw.slice(start, end) + '\nreturn { OFFLINE_ICON, OFFLINE };')({
  registration: { scope },
});
const html = built.OFFLINE;
assert.ok(html.startsWith('<!doctype html>'), 'the shell is not a document');
assert.ok(/<title>[^<]*DAWAH X[^<]*<\/title>/.test(html), 'the offline shell lost its title');

/* Branding must survive with no network: the icon has to be inline. */
assert.ok(/rel="icon"/.test(html), 'the offline shell has no icon link again — the tab goes blank when it matters most');
const icon = html.match(/<link rel="icon" href="([^"]+)"/);
assert.ok(icon, 'the icon link is not in the shape this test reads');
assert.ok(
  icon[1].startsWith('data:image/svg+xml,'),
  'the offline icon is not inline: ' + icon[1].slice(0, 40) + ' — a separate request cannot be relied on here'
);
const svg = decodeURIComponent(icon[1].slice('data:image/svg+xml,'.length));
assert.ok(/^<svg[\s>]/.test(svg), 'the inline icon is not an SVG document');
assert.ok(/<path|<rect|<circle/.test(svg), 'the inline icon draws nothing');

/* Nothing else may be fetched: no stylesheet, script, image or font URL. */
for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  const url = m[1];
  if (url.startsWith('data:')) continue;
  assert.ok(
    !/\.(?:css|js|png|jpe?g|webp|woff2?|svg)(?:[?#]|$)/i.test(url),
    'the offline shell depends on an external file: ' + url
  );
}
assert.ok(!/<link[^>]+stylesheet/i.test(html), 'the offline shell loads a stylesheet');

/* And it must lead somewhere: the site itself. */
assert.ok(
  new RegExp('href="' + scope.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(html),
  'the offline shell has no link back to the site scope'
);

console.log(
  'Offline shell: title, inline data: SVG icon, no external subresource, links back to ' + scope
);
