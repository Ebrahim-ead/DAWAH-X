/* The two credits pages are generated from Markdown. Two rendering bugs lived
   in that generator and both were visible to a reader:

   · only https:// links became anchors, so a link to a file in this repo —
     `[books-pdf-license.txt](books-pdf-license.txt)` — printed as raw
     «[books-pdf-license.txt](books-pdf-license.txt)» in the middle of a
     sentence;
   · code spans were expanded before the bold rule ran, so `` `**` `` was turned
     into a <code> element and then the bold pattern matched the ** inside it,
     leaving a loose </strong> in the markup and bolding half a sentence.

   This test renders through the same generator and checks the output. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');

/* run the generator (it is deterministic and rewrites the two pages) */
execFileSync(process.execPath, [path.join(root, 'tools/build-credits-pages.cjs')], { cwd: root, stdio: 'pipe' });

const pages = {
  'credits-books.html': 'islamic-books-credits.md',
  'credits-scripture.html': 'scripture-credits.md',
};

for (const [page, md] of Object.entries(pages)) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  const source = fs.readFileSync(path.join(root, md), 'utf8');

  /* 1. no Markdown link syntax survives into the page */
  const rawLinks = [...html.matchAll(/\[[^\]]{1,80}\]\((?!http)[^)\s]{1,80}\)/g)].map((m) => m[0]);
  assert.deepStrictEqual(rawLinks.slice(0, 5), [],
    page + ' still shows raw Markdown links: ' + JSON.stringify(rawLinks.slice(0, 5)));

  /* 2. every relative link in the Markdown became a real anchor to a real file */
  const rel = [...source.matchAll(/\[([^\]]+)\]\((?!https?:|mailto:|#)([^)\s]+)\)/g)];
  for (const [, label, href] of rel) {
    assert.ok(html.includes('href="' + href + '"'),
      page + ' has no anchor for the relative link ' + href);
    assert.ok(fs.existsSync(path.join(root, href.split('#')[0])),
      page + ' links to ' + href + ' but that file is not in the repo');
  }

  /* 3. no loose closing tag and no Markdown emphasis left inside <code> */
  assert.strictEqual((html.match(/<\/strong>/g) || []).length, (html.match(/<strong>/g) || []).length,
    page + ' has unbalanced <strong> tags — emphasis is leaking out of a code span');
  assert.strictEqual((html.match(/<\/code>/g) || []).length, (html.match(/<code>/g) || []).length,
    page + ' has unbalanced <code> tags');
  assert.ok(!/<code>[^<]*\*\*[^<]*<\/code>/.test(html.replace(/<code>\*\*<\/code>/g, '')),
    page + ' shows «**» inside a code span and then bolds what follows');

  /* 4. the visible text mentions no leftover Markdown emphasis markers */
  const text = html.replace(/<[^>]+>/g, ' ');
  assert.ok(!/\]\(/.test(text), page + ' shows «](» to the reader — a link did not render');
}

console.log('Credits: relative links render as anchors and code spans survive emphasis.');
