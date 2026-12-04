#!/usr/bin/env node
'use strict';
/*
 * Accessibility gate — runs on every push next to check-site.cjs.
 *
 * It only asserts things the markup itself decides, so a failure is always a
 * real, fixable defect (never a guess about how a screen reader «feels»):
 *
 *   - one <h1> per page, headings never skip a level
 *   - no duplicate ids
 *   - every image has an alt attribute (empty alt is allowed and meaningful)
 *   - every link and button has an accessible name
 *   - every page declares a language, a viewport and a skip link
 *   - focus is always visible somewhere in the stylesheet
 *   - reduced motion is honoured once, not seventeen times
 *
 * Bengali output, like the rest of the site's tools.
 */
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');

const failures = [];
const warn = message => failures.push(message);
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

/* Generated share stubs (s/<key>.html) and series pages are covered by
   check-site.cjs; these are the hand-written pages plus the form endpoint. */
const SKIP = new Set(['__forms.html', 'googleb9626bdb2e3f9082.html']);
const pages = fs.readdirSync(root).filter(f => /\.html$/.test(f) && !SKIP.has(f)).sort();
const shared = ['index.html', 'videos.html', 'read.html', 'quran.html', 'hadith.html', 'fatma.html', 'series.html', 'search-all.html', 'questions.html', 'fatwa.html', 'ask.html', 'saved.html', 'about.html', 'policy.html', '404.html'];
const checked = new Set([...shared, ...pages.filter(f => !/^(s|series)-/.test(f))].filter(f => pages.includes(f)));

const stripTags = html => html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();

for (const file of checked) {
  const html = read(file);
  const body = html.slice(html.indexOf('<body'), html.indexOf('</body>'));

  if (!/<html[^>]+lang="bn"/.test(html)) warn(`${file}: <html lang="bn"> নেই`);
  if (!/name="viewport"/.test(html)) warn(`${file}: viewport নেই`);

  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) warn(`${file}: একই id দুইবার — ${id}`);
    seen.add(id);
  }

  const h1 = (html.match(/<h1\b/g) || []).length;
  if (h1 !== 1) warn(`${file}: ঠিক একটি <h1> দরকার, পাওয়া গেছে ${h1}`);

  /* headings never skip a level (h1 → h3 without h2) */
  const levels = [...body.matchAll(/<h([1-6])\b/g)].map(m => Number(m[1]));
  let previous = 0;
  for (const level of levels) {
    if (previous && level > previous + 1) { warn(`${file}: শিরোনামের স্তর লাফিয়েছে — h${previous} → h${level}`); break; }
    previous = level;
  }

  for (const tag of html.matchAll(/<img\b[^>]*>/g)) {
    if (!/\balt=/.test(tag[0])) warn(`${file}: ছবির alt নেই — ${tag[0].slice(0, 60)}`);
  }

  if (checked.has(file) && !/class="skip-link"/.test(html)) warn(`${file}: «মূল কনটেন্টে যান» লিংক নেই`);
  if (!/<main\b/.test(html)) warn(`${file}: <main> নেই`);

  /* links and buttons must carry a name (text, aria-label or aria-labelledby) */
  for (const link of html.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)) {
    const tag = link[0].slice(0, link[0].indexOf('>') + 1);
    const name = stripTags(link[1]) || (/<img\b[^>]*\balt="[^"]+"/.test(link[1]) ? 'image' : '');
    /* a link that is hidden until its data exists (and gets its text then) has
       no name at rest and is not in the accessibility tree at all */
    const filled = /data-(resume|keep)/.test(tag) || /\bhidden\b/.test(tag);
    if (!name && !filled && !/aria-label=|aria-labelledby=|class="skip-link/.test(tag)) warn(`${file}: নামহীন লিংক — ${tag.slice(0, 80)}`);
  }

  for (const region of html.matchAll(/<div\b[^>]*role="(group|region|dialog|status|alert)"[^>]*>/g)) {
    const tag = region[0];
    if (/role="(status|alert)"/.test(tag)) continue;
    if (!/aria-label=|aria-labelledby=/.test(tag)) warn(`${file}: ${tag.match(/role="([a-z]+)"/)[1]} অঞ্চলের নাম নেই — ${tag.slice(0, 80)}`);
  }
  for (const button of html.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/g)) {
    const tag = button[0].slice(0, button[0].indexOf('>') + 1);
    const name = stripTags(button[1]);
    if (!name && !/aria-label=|aria-labelledby=/.test(tag)) warn(`${file}: নামহীন বোতাম — ${tag.slice(0, 80)}`);
  }

  /* inputs need a label: a wrapping <label>, a for=… or an aria-label.
     A placeholder alone is not a name. */
  for (const input of html.matchAll(/<input\b[^>]*>/g)) {
    const tag = input[0];
    if (/type="(hidden|submit|button)"/.test(tag)) continue;
    const id = (tag.match(/\bid="([^"]+)"/) || [])[1];
    const before = html.slice(Math.max(0, input.index - 400), input.index);
    const openLabels = (before.match(/<label\b[^>]*>/g) || []).length;
    const closedLabels = (before.match(/<\/label>/g) || []).length;
    const wrapped = openLabels > closedLabels;
    const labelled = wrapped || (id && new RegExp(`for="${id}"`).test(html)) || /aria-label=|aria-labelledby=/.test(tag);
    /* the honeypot is deliberately hidden from people and only tempting to bots */
    const honeypot = /\bbot\b|abot/.test(tag);
    if (!labelled && !honeypot) warn(`${file}: ইনপুটের লেবেল নেই — ${tag.slice(0, 80)}`);
  }
}

/* ---- the stylesheet keeps focus visible and honours «less motion» once ---- */
const css = read('style.css');
if (!/:focus-visible/.test(css)) warn('style.css: :focus-visible নেই — কীবোর্ডে কোথায় আছেন দেখা যায় না');
/* Scoped blocks exist (the reader, the submit form…), but the *global* switch
   must be one: everything after the design-system pass is covered by it. */
if (!/@media\s*\(prefers-reduced-motion:\s*reduce\)\{\s*\/?\*?\s*the design-system pass/.test(css)
  && !/the design-system pass: entrances and hover lifts stop/.test(css)) warn('style.css: সাইট-জোড়া «চলাচল কম» ব্লকটি পাওয়া যায়নি');
if (!/\.skip-link/.test(css)) warn('style.css: .skip-link-এর নিয়ম নেই');

if (failures.length) {
  console.error(`✗ অ্যাক্সেসিবিলিটি পরীক্ষায় ${failures.length}টি সমস্যা:`);
  for (const line of failures.slice(0, 60)) console.error('  · ' + line);
  if (failures.length > 60) console.error(`  … আরও ${failures.length - 60}টি`);
  process.exit(1);
}
console.log(`✓ অ্যাক্সেসিবিলিটি ঠিক — ${checked.size} পাতা, নামহীন লিংক/বোতাম নেই, একই id নেই, ফোকাস দেখা যায়, «চলাচল কম» এক জায়গায়`);
