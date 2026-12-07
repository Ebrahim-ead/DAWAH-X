#!/usr/bin/env node
/* The shared menu, written from one file to every page that carries it.
 *
 * Why this exists: every page carries its own copy of the header, so a menu
 * change used to be a 240-file search-and-replace with a different variant on
 * the pages that mark themselves current (and two more for the reader pages).
 * That is how the bar drifted to ten links whose last four read almost the same
 * («প্রশ্ন করুন / প্রশ্নোত্তর / ইসলামিক প্রশ্নোত্তর»).
 *
 * The rule now: **the menu is generated.** This script owns it, the pages receive
 * it, and `tests/menu-order.cjs` checks that every page agrees. Running it twice
 * changes nothing.
 *
 *  1. Every entry is a plain link. The «প্রশ্নোত্তর» disclosure that used to hold
 *     the four question pages is gone at the owner's request — a dropdown in the
 *     header was one click more than a link, and the panel hid pages a reader
 *     was looking for. ইসলামিক প্রশ্নোত্তর and সব উত্তর sit in the footer, and the
 *     gold button in the actions is the way to ask.
 *  2. «প্রশ্ন করুন» is the gold button in the actions, because it is the one
 *     thing a reader most often comes to do.
 *  3. The current page is marked on its own link (`aria-current="page"` plus the
 *     gold pill); a reader page (read.html, saved.html) marks nothing, because a
 *     saved article is not a section of the site.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// The bar, in order: seven plain links. `read` marks the anchor app.js re-points
// on the two reader pages.
const MENU = [
  { href: 'index.html', label: 'হোম' },
  { href: 'quran.html', label: 'কুরআন' },
  { href: 'hadith.html', label: 'হাদিস' },
  { href: 'islamic-books.html', label: 'বই' },
  // One questions list, and it is the page itself — the 929 questions that used
  // to have their own page are part of it now.
  { href: 'fatwa.html', label: 'প্রশ্নোত্তর', read: true },
  { href: 'videos.html', label: 'ভিডিও' },
  { href: 'contact.html', label: 'যোগাযোগ' },
];


// The pages that render the reader hook on the questions link (app.js moves it).
const READ_HOOK_PAGES = ['read.html', 'saved.html'];

const SKIP = new Set([
  '404.html', '__forms.html', 'admin.html', 'cms.html',
]);

function item(page, entry) {
  // Every entry is one anchor. `read` marks the row app.js re-points on the two
  // reader pages; it is not a "current page" marker (a saved article is not the
  // questions page), so those pages light nothing.
  const isEntry = entry.href === page.href;
  const current = isEntry && !page.readHook;
  const marks = [];
  if (isEntry) marks.push(['aria-current', 'page']);
  if (current) marks.push(['class', 'on']);
  if (entry.read && page.readHook) marks.push(['data-read-nav', '']);
  const attrs = (list) => list.map(([name, value]) => ` ${name}="${value}"`).join('');
  return `<a href="${entry.href}"${attrs(marks)}>${entry.label}</a>`;
}

function build(page) {
  return MENU.map((entry) => item(page, entry)).join('');
}

// One page's anchor: which entry may claim it, whether the drawer needs anything.
function pageFor(rel) {
  const name = path.basename(rel);
  return { href: name, readHook: READ_HOOK_PAGES.includes(name) };
}

const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).sort()
  .concat(fs.readdirSync(path.join(ROOT, 's')).filter((f) => f.endsWith('.html')).map((f) => 's/' + f).sort());

let changed = 0, same = 0, skipped = [];
for (const rel of pages) {
  const name = path.basename(rel);
  if (SKIP.has(name)) continue;
  const file = path.join(ROOT, rel);
  const html = fs.readFileSync(file, 'utf8');
  const nav = html.match(/<nav\b[^>]*\bid="menu"[^>]*>([\s\S]*?)<\/nav>/);
  if (!nav) { skipped.push(rel); continue; }
  const wanted = build(pageFor(rel));
  if (nav[1] === wanted) { same++; continue; }
  fs.writeFileSync(file, html.replace(nav[0], nav[0].replace(nav[1], wanted)));
  changed++;
}

console.log(`menu: ${changed} pages updated, ${same} already current, ${skipped.length} without a shared menu`);
for (const rel of skipped.filter((f) => !f.startsWith('s/') && !f.startsWith('google'))) {
  console.log('  check by hand:', rel);
}
