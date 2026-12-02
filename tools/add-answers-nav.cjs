#!/usr/bin/env node
/* One-off structural edit: put «প্রশ্নোত্তর» (answers.html) in the shared menu
 * and the shared footer quick links, immediately after «প্রশ্ন করুন»
 * (ask.html), and mark it current on answers.html itself.
 *
 * Every page carries its own copy of the header, so this runs over all of them
 * and refuses to touch a page whose menu does not match the expected shape.
 * Idempotent: running it twice changes nothing.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const SKIP = new Set(['404.html', '__forms.html', 'admin.html']);

// ask.html marks itself as the current page, so the anchor has two shapes.
const MENU_ANCHORS = [
  '<a href="ask.html">প্রশ্ন করুন</a>',
  '<a aria-current="page" class="on" href="ask.html">প্রশ্ন করুন</a>',
  '<a class="on" aria-current="page" href="ask.html">প্রশ্ন করুন</a>',
];
const FOOTER_ANCHORS = [
  '<li><a href="ask.html">প্রশ্ন করুন</a></li>',
  '<li><a aria-current="page" class="on" href="ask.html">প্রশ্ন করুন</a></li>',
];
const MENU_ANCHOR = MENU_ANCHORS[0];
const FOOTER_ANCHOR = FOOTER_ANCHORS[0];
const MENU_NEW = MENU_ANCHOR + '<a href="answers.html">প্রশ্নোত্তর</a>';
const FOOTER_NEW = FOOTER_ANCHOR + '<li><a href="answers.html">প্রশ্নোত্তর</a></li>';

const pages = fs.readdirSync(root).filter(f => f.endsWith('.html')).sort()
  .concat(fs.readdirSync(path.join(root, 's')).filter(f => f.endsWith('.html')).map(f => 's/' + f).sort());

let changed = 0, already = 0, skipped = [];
for (const rel of pages) {
  const name = path.basename(rel);
  if (SKIP.has(name)) continue;
  const file = path.join(root, rel);
  let html = fs.readFileSync(file, 'utf8');
  if (!/<nav\b[^>]*\bid="menu"/.test(html)) { skipped.push(rel + ' (no shared menu)'); continue; }
  // Look only inside the shared menu, then only inside the footer: ask.html's
  // footer repeats the same link text, so a whole-document search would put the
  // menu entry in the wrong place.
  const navOpen = html.indexOf('id="menu"');
  const navClose = html.indexOf('</nav>', navOpen);
  if (navOpen < 0 || navClose < 0) { skipped.push(rel + ' (menu not closed)'); continue; }
  const nav = html.slice(navOpen, navClose);
  if (nav.includes('href="answers.html"')) { already++; continue; }
  const menuAnchor = MENU_ANCHORS.find(anchor => nav.includes(anchor));
  if (!menuAnchor) { skipped.push(rel + ' (unexpected menu)'); continue; }
  html = html.slice(0, navOpen) + nav.replace(menuAnchor, menuAnchor + '<a href="answers.html">প্রশ্নোত্তর</a>') + html.slice(navClose);

  const footOpen = html.indexOf('<footer');
  const footClose = html.indexOf('</footer>', footOpen);
  if (footOpen >= 0 && footClose > footOpen) {
    const foot = html.slice(footOpen, footClose);
    const footerAnchor = !foot.includes('href="answers.html"') && FOOTER_ANCHORS.find(anchor => foot.includes(anchor));
    if (footerAnchor) {
      html = html.slice(0, footOpen) + foot.replace(footerAnchor, footerAnchor + '<li><a href="answers.html">প্রশ্নোত্তর</a></li>') + html.slice(footClose);
    }
  }
  if (rel === 'answers.html') html = html.replace('<a href="answers.html">প্রশ্নোত্তর</a>', '<a aria-current="page" class="on" href="answers.html">প্রশ্নোত্তর</a>');
  fs.writeFileSync(file, html);
  changed++;
}
// The 24k generated article landings (s/*.html) have no shared menu by design,
// so only the odd page that DOES have a menu but an unexpected shape is listed.
const odd = skipped.filter(entry => !entry.startsWith('s/') && !entry.startsWith('google'));
console.log(`menu: ${changed} pages updated, ${already} already had it, ${skipped.length} without a shared menu`);
for (const entry of odd) console.log('  check by hand:', entry);
if (odd.length) process.exitCode = 1;
