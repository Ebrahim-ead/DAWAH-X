'use strict';
/* Arabic inside an article must say it is Arabic.

   A hadith or an ayah arrives inside a Bengali sentence, and the landing pages
   used to serve it with no language marking at all — so a screen reader read
   Qur'anic Arabic with a Bengali voice, and a browser picked the wrong font and
   the wrong word-breaking rules for it.

   read.html marks these runs at run time. A landing page is static, so
   tools/build-site-data.cjs does it while writing the page: a paragraph that is
   Arabic throughout takes lang+dir on the block, and Arabic quoted inside Bengali
   gets the run wrapped in <span lang="ar" dir="rtl">.

   This test walks every landing page that has Arabic in its visible text and
   insists each one marks it. It also proves the marking is well-formed — an
   unclosed span would break the rest of the page's markup. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dir = path.join(root, 's');
assert.ok(fs.existsSync(dir), 'the landing pages are built');

const files = fs.readdirSync(dir);
const ARABIC = /[\u0600-\u06FF]{12,}/;

let withArabic = 0;
let marked = 0;
const bare = [];

for (const name of files) {
  const source = fs.readFileSync(path.join(dir, name), 'utf8');
  /* Only what a reader sees: the head carries Arabic inside a meta description,
     which is not rendered. */
  const visible = source.replace(/<head[\s\S]*?<\/head>/i, '').replace(/<meta[^>]*>/gi, '');
  if (!ARABIC.test(visible)) continue;
  withArabic++;
  if (/lang="ar"/.test(visible)) marked++;
  else bare.push(name);

  /* Balanced spans, so the wrapping cannot have broken the document. */
  const open = (visible.match(/<span\b/g) || []).length;
  const close = (visible.match(/<\/span>/g) || []).length;
  assert.equal(open, close, 'unbalanced <span> in s/' + name);
}

assert.ok(withArabic > 0, 'at least one landing page shows Arabic');
assert.deepEqual(bare, [], 'every landing page marks its Arabic');
assert.equal(marked, withArabic, 'marked count matches');

/* The two shapes the builder produces, both present in the output. */
let blockMarked = 0;
let runMarked = 0;
for (const name of files) {
  const visible = fs.readFileSync(path.join(dir, name), 'utf8');
  if (/<p lang="ar" dir="rtl">/.test(visible)) blockMarked++;
  if (/<span lang="ar" dir="rtl">/.test(visible)) runMarked++;
}
assert.ok(blockMarked > 0, 'an all-Arabic paragraph takes the language on the block');
assert.ok(runMarked > 0, 'Arabic quoted inside Bengali is wrapped as a run');

/* And the builder keeps doing it: the helper must still be called on both the
   body and the heading, or the next rebuild would quietly undo all of this. */
const builder = fs.readFileSync(path.join(root, 'tools', 'build-site-data.cjs'), 'utf8');
assert(/function markArabic/.test(builder), 'the builder has one place for the marking');
assert((builder.match(/markArabic\(/g) || []).length >= 3, 'the builder marks paragraphs and headings');
assert(/<h1>'\+markArabic\(esc\(t\)\)/.test(builder), 'the article heading is marked too');

console.log('Arabic marking: ' + withArabic + ' landing pages show Arabic and all of them declare it ('
  + blockMarked + ' whole paragraphs, ' + runMarked + ' inline runs)');
