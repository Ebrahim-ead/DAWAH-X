#!/usr/bin/env node
'use strict';
// একবারের অনুসন্ধান: islamhouse-এর বাংলা বই-তালিকা (৫৬২টি) পাতা ধরে ধরে পড়ে
// কোন কোন লেখক (নাম + আইডি) কতটি করে বই নিয়ে আছেন তা গুনে রাখে। কিছুই লেখা হয় না,
// শুধু tools/islamhouse-catalog-authors.json-এ হিসাব জমা হয় — পরে কারা আমাদের
// সাইটের লেখক তা মিলিয়ে দেখা হবে।
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'islamhouse-catalog-authors.json');
const PAGES = Number(process.env.PAGES) || 120;
const UA = 'DAWAH-X-book-index/1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
const bn = v => String(v).replace(/[0-9]/g, d => BENGALI_DIGITS[Number(d)]);

async function getHtml(url, tries = 4) {
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: 'text/html', 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (i === tries) throw new Error(url + ' → ' + e.message);
      await sleep(3000 * i);
    }
  }
}

/* পাতার ব্লক ভাগ: প্রতিটি বই «<a href=".../bn/books/<id>/">» দিয়ে শুরু, তার ব্লকে
   লেখক/অনুবাদ/সম্পাদনা লিংক থাকে। পুরো পাতার HTML থেকে তাই ব্লক করে পড়া হয়। */
const BOOK_LINK = /href="(?:https?:\/\/islamhouse\.com)?\/bn\/books\/(\d+)\/"/g;
const AUTHOR_LINK = /(?:লেখক|অনুবাদ|সম্পাদনা)\s*:\s*<a[^>]*href="[^"]*\/bn\/author\/(\d+)\/?"[^>]*>([^<]+)</g;
const DISPLAY_COUNT = /আইটেম সংখ্যা[\s\S]{0,200}?<strong>\s*([\d,]+)\s*<\/strong>/;

function blocksOf(html) {
  const cuts = [];
  let m;
  BOOK_LINK.lastIndex = 0;
  while ((m = BOOK_LINK.exec(html))) cuts.push({ id: Number(m[1]), at: m.index });
  const out = [];
  for (let i = 0; i < cuts.length; i++) {
    const end = i + 1 < cuts.length ? cuts[i + 1].at : html.length;
    out.push({ id: cuts[i].id, html: html.slice(cuts[i].at, end) });
  }
  return out;
}

(async () => {
  const books = new Map();      // bookId → { titleCanonical, authors:Set }
  const authors = new Map();    // authorId → { name, books:Set, roles:{} }
  const pageReport = [];
  let displayCount = 0;

  for (let page = 1; page <= PAGES; page++) {
    let html;
    try {
      html = await getHtml(`https://islamhouse.com/bn/books/bn/${page}`);
    } catch (e) {
      pageReport.push({ page, error: e.message });
      break;
    }
    if (page === 1) {
      const found = html.match(DISPLAY_COUNT);
      displayCount = found ? Number(found[1].replace(/,/g, '')) : 0;
    }
    const raw = blocksOf(html);
    // ⚠ একটি বইয়ের ব্লকে বইয়ের লিংক একাধিকবার (শিরোনাম + আইকন + বিস্তারিত অংশ),
    // তাই একই আইডির ব্লক জোড়া লাগানো হয় — নইলে লেখকের বই-সংখ্যা দ্বিগুণ দেখায়
    const merged = new Map();
    for (const b of raw) merged.set(b.id, (merged.get(b.id) || '') + b.html);
    const blocks = [...merged.entries()].map(([id, h]) => ({ id, html: h }));
    // সীমার বাইরের পাতা হলে সাইট নিজের মূল পাতা ফেরত দেয় — বই-লিংকের ধরনেই চেনা যায়
    if (!blocks.length) { pageReport.push({ page, empty: true }); break; }
    const fresh = blocks.filter(b => !books.has(b.id));
    pageReport.push({ page, blocks: blocks.length, fresh: fresh.length });
    for (const b of fresh) {
      books.set(b.id, { page });
      AUTHOR_LINK.lastIndex = 0;
      let m;
      while ((m = AUTHOR_LINK.exec(b.html))) {
        const id = Number(m[1]), name = m[2].replace(/&amp;/g, '&').trim();
        if (!authors.has(id)) authors.set(id, { name, books: new Set() });
        const a = authors.get(id);
        if (!a.name && name) a.name = name;
        a.books.add(b.id);
      }
    }
    if (!fresh.length) break;                    // নতুন কিছু নেই ⇒ তালিকা শেষ
    if (displayCount && books.size >= displayCount) break;
    await sleep(700);                            // উৎসের সার্ভারে ভদ্রভাবে
  }

  const ordered = [...authors.entries()]
    .map(([id, a]) => ({ id, name: a.name, books: a.books.size }))
    .sort((x, y) => y.books - x.books || x.name.localeCompare(y.name, 'bn'));

  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  fs.writeFileSync(OUT, JSON.stringify({
    source: 'https://islamhouse.com/bn/books/bn/1',
    displayCount,
    booksRead: books.size,
    authorCount: ordered.length,
    previousBooksRead: prev.booksRead || null,
    previousAuthorCount: prev.authorCount || null,
    pageReport,
    authors: ordered,
    updated: new Date().toISOString(),
  }, null, 2) + '\n');

  console.log(`বই পড়া হলো ${books.size}/${displayCount || '?'} · লেখক ${ordered.length}`);
  console.log('শীর্ষ ২৫ লেখক: ' + ordered.slice(0, 25).map(a => `${a.name} (${a.id}) ${a.books}`).join(' · '));
  console.log('পাতা: ' + pageReport.map(p => p.blocks || p.error || '—').join(' '));
})().catch(e => { console.error(e.message || e); process.exit(1); });
