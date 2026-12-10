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
 *  1. Every entry is a plain link — there is no dropdown anywhere in the bar.
 *  2. The two questions sections are separate entries, because they answer two
 *     different things: «ইসলামিক প্রশ্নোত্তর» is the library of every published
 *     piece (fatwa.html, 23,744 rows), and «প্রশ্নোত্তর» is what readers asked on
 *     this site and the owner answered (answers.html). The owner asked for both
 *     in the header and the footer.
 *  3. «প্রশ্ন করুন» is the gold button in the actions, because it is the one
 *     thing a reader most often comes to do.
 *  4. The current page is marked on its own link (`aria-current="page"` plus the
 *     gold pill); a reader page (read.html, saved.html) marks nothing, because a
 *     saved article is not a section of the site.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// The bar, in order: eight plain links. `read` marks the anchor app.js re-points
// on the two reader pages; `drawerOnly` marks an entry that is in the phone menu
// only (the desktop bar already carries it as the gold button).
const MENU = [
  { href: 'index.html', label: 'হোম' },
  { href: 'quran.html', label: 'কুরআন' },
  { href: 'hadith.html', label: 'হাদিস' },
  { href: 'islamic-books.html', label: 'বই' },
  // The library of every published fatwa and article. The 929 reader questions
  // that used to have their own page are part of it, in its last six sources.
  { href: 'fatwa.html', label: 'ইসলামিক প্রশ্নোত্তর', read: true },
  // What readers asked on this site, published once the owner answers. A
  // different section, so it gets its own entry rather than a second name for
  // the library above.
  { href: 'answers.html', label: 'প্রশ্নোত্তর' },
  { href: 'videos.html', label: 'ভিডিও' },
  { href: 'contact.html', label: 'যোগাযোগ' },
  // In the phone menu only. On a desktop the gold «প্রশ্ন করুন» button in the
  // actions is one click from every page, but inside the drawer that button is
  // the icon-only circle — so the list itself has to name the form.
  { href: 'ask.html', label: 'প্রশ্ন করুন', drawerOnly: true },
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
  /* Classes are collected in one place and written as a single attribute.
     They used to be pushed as separate ['class', …] marks, so a page that was
     both current and drawer-only (ask.html) got two class attributes on one
     tag — `class="on" class="menu-drawer-only"`. HTML keeps the first and drops
     the second, which is why «প্রশ্ন করুন» stayed in ask.html's desktop bar as a
     stray link beside the gold button. */
  const classes = [];
  if (current) classes.push('on');
  // A drawer-only entry is hidden on a desktop, where the gold button already
  // does the job; below 1100px the same anchor is a normal line in the drawer.
  if (entry.drawerOnly) classes.push('menu-drawer-only');
  const marks = [];
  if (isEntry) marks.push(['aria-current', 'page']);
  if (classes.length) marks.push(['class', classes.join(' ')]);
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
