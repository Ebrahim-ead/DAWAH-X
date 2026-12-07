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
 *  1. The question pages become one entry, «প্রশ্নোত্তর», with a disclosure
 *     holding the real destinations (ইসলামিক প্রশ্নোত্তর, আমার প্রশ্ন, সব উত্তর)
 *     — six links in the bar instead of ten.
 *  2. «প্রশ্ন করুন» leaves the bar and becomes the gold button in the actions,
 *     because it is the one thing a reader most often comes to do.
 *  3. The current page is marked on the entry that leads to it: the question
 *     pages light «প্রশ্নোত্তর», a sub-page also carries `aria-current="true"`
 *     inside the panel, and read.html/saved.html keep their `data-read-nav` hook.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// The bar, in order. `panel` entries get a disclosure and no `aria-current` of
// their own; `read` marks the anchor app.js uses on the reader pages.
const MENU = [
  { href: 'index.html', label: 'হোম' },
  { href: 'quran.html', label: 'কুরআন' },
  { href: 'hadith.html', label: 'হাদিস' },
  { href: 'islamic-books.html', label: 'বই' },
  {
    href: 'answers.html', label: 'প্রশ্নোত্তর', panel: [
      // «নাস্তিকতা বিষয়ক প্রশ্নোত্তর» is gone: its 929 entries now live in
      // ইসলামিক প্রশ্নোত্তর, so there is one list of questions and one row here.
      { href: 'fatwa.html', label: 'ইসলামিক প্রশ্নোত্তর' },
      { href: 'ask.html', label: 'আমার প্রশ্ন করুন' },
      { href: 'answers.html', label: 'সব উত্তর' },
    ],
  },
  { href: 'videos.html', label: 'ভিডিও' },
  { href: 'contact.html', label: 'যোগাযোগ' },
];


// The pages that render the reader hook on the questions link (app.js moves it).
const READ_HOOK_PAGES = ['read.html', 'saved.html'];

const SKIP = new Set([
  '404.html', '__forms.html', 'admin.html', 'cms.html',
]);

function item(page, entry) {
  // A page is "inside" the questions entry when any of its destinations is this
  // page. The entry itself takes `aria-current="page"`; a sub-page marks the
  // entry as current but puts `aria-current="page"` on its own row instead.
  const isEntry = entry.href === page.href;
  const inPanel = Boolean(entry.panel && entry.panel.some((sub) => sub.href === page.href));
  // A reader page (read.html, saved.html) is not a menu page: it carries the hook
  // but lights nothing, because saved articles are not a section of the site.
  const current = (isEntry || inPanel) && !page.readHook;
  const marks = [];
  if (isEntry) marks.push(['aria-current', 'page']);
  else if (inPanel) marks.push(['aria-current', 'true']);
  if (current) marks.push(['class', 'on']);
  // `data-read-nav` marks the row that leads to the questions list, for the two
  // reader pages that re-point it (app.js). It is not a "current page" marker:
  // a saved article is not the questions page.
  if (entry.read && page.readHook) marks.push(['data-read-nav', '']);
  const attrs = (list) => list.map(([name, value]) => ` ${name}="${value}"`).join('');
  if (!entry.panel) {
    // Keep the attribute order the site already ships (href first) so the diff
    // stays a menu change and nothing else.
    return `<a href="${entry.href}"${attrs(marks)}>${entry.label}</a>`;
  }
  const panelId = 'menu-' + entry.href.replace('.html', '');
  const list = entry.panel
    .map((sub) => {
      const chosen = sub.href === page.href;
      const hook = sub.href === 'fatwa.html' && page.readHook ? ' data-read-nav=""' : '';
      return `<li><a href="${sub.href}"${chosen ? ' aria-current="page"' : ''}${hook}>${sub.label}</a></li>`;
    })
    .join('');
  return `<details class="menu-group"${current ? ' data-current="true"' : ''}>`
    + `<summary${current ? ' class="on"' : ''}>${entry.label}`
    + '<svg aria-hidden="true" class="menu-caret" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></summary>'
    + `<div class="menu-panel" id="${panelId}"><ul>${list}</ul></div>`
    + '</details>';
}

function build(page) {
  // The reader hook app.js moves (read.html / saved.html) belongs on the entry
  // that leads to the questions list, which is now the «প্রশ্নোত্তর» disclosure.
  const entries = MENU.map((entry) => item(page, { ...entry, read: entry.href === 'answers.html' }));
  return entries.join('');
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
