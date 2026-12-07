'use strict';
/* Two whole-site bugs, both pinned here:
   1. Every page script that is not needed to paint must be deferred. A plain
      <script src> in the body stops the browser before it can draw, which is
      exactly what a section click used to feel like.
   2. A file that is deferred cannot read document.currentScript, so any script
      that derives its own address must fall back to its own tag — otherwise it
      resolves data beside the page instead of beside itself. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

// Pages are generated; the generators must emit defer as well as the pages.
for (const tool of ['tools/build-islamic-books.cjs', 'tools/build-unified-page.cjs']) {
  const src = fs.readFileSync(path.join(root, tool), 'utf8');
  for (const m of src.matchAll(/<script src="[^"]+"/g)) {
    assert.fail(`${tool} emits a render-blocking script: ${m[0]}`);
  }
  assert.match(src, /<script defer src="islamic-books-catalog\.js"/, `${tool} defers its data file`);
}
{
  const src = fs.readFileSync(path.join(root, 'tools/build-islamic-books.cjs'), 'utf8');
  assert.match(src, /<script defer src="islamic-books\.js"/, 'the books reader is deferred too');
}
// And the hand-written pages carry no render-blocking script at all. admin.html
// is the owner's console: it is one self-contained screen with no content to
// paint first, and every one of its scripts is already in the offline shell.
let checked = 0;
for (const page of fs.readdirSync(root).filter(f => f.endsWith('.html'))) {
  if (page.startsWith('admin')) continue;
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  for (const m of html.matchAll(/<script([^>]*\bsrc="[^"]+"[^>]*)>/g)) {
    const attrs = m[1];
    assert.match(attrs, /\bdefer\b|\basync\b|type="module"/,
      `${page} loads ${(attrs.match(/src="([^"]+)"/) || [])[1]} without defer — it blocks the first paint`);
    checked++;
  }
}
assert(checked > 200, 'every page was checked');
// A deferred file must not depend on document.currentScript alone.
for (const file of ['youtube-gallery.js']) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  assert.match(src, /script\[src\$="/, `${file} must find its own tag when currentScript is empty`);
  assert.doesNotMatch(src, /document\.currentScript\?\.src\|\|location\.href/,
    `${file} must not fall back to the page address`);
}
console.log(`Page scripts: ${checked} script tags defer their first paint and self-locate correctly.`);
