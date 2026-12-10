'use strict';
/* assistant-share.html draws its footer social links with <use href="#fb"> and
   friends, but it had no icon definitions, so those three icons were blank. A
   <use> must always have a matching <symbol> on the same page. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const roots = fs.readdirSync(root).filter(f => f.endsWith('.html'));
const articles = fs.readdirSync(path.join(root, 's')).filter(f => f.endsWith('.html'));
const pages = [...roots, ...articles.map(f => 's/' + f)];
let uses = 0;
for (const page of pages) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const referenced = [...html.matchAll(/<use\s+href="#([^"]+)"/g)].map(m => m[1]);
  if (!referenced.length) continue;
  const defined = new Set([...html.matchAll(/<symbol[^>]*\bid="([^"]+)"/g)].map(m => m[1]));
  const missing = [...new Set(referenced.filter(id => !defined.has(id)))];
  assert.deepEqual(missing, [], `${page} uses icons it never defines: ${missing.join(', ')}`);
  uses += referenced.length;
}
/* A floor, not a target: it just proves the sweep looked at real pages. It was
   1000 while the footer carried a second icon row; that row repeated the same
   Facebook and YouTube addresses the follow buttons beside it already had, so
   it came out and the count settled at 555 across 266 pages. */
assert(uses > 400, 'the icon sheets are really on the pages');
// The share page in particular: its footer is the one place those icons carry meaning.
const share = fs.readFileSync(path.join(root, 'assistant-share.html'), 'utf8');
for (const id of ['fb', 'yt', 'wa']) assert.match(share, new RegExp(`<symbol[^>]*id="${id}"`), `share page defines #${id}`);
console.log(`Icons: ${uses} <use> references across ${roots.length} pages and ${articles.length} articles all resolve.`);
