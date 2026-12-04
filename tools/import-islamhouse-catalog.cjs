#!/usr/bin/env node
'use strict';
// একবারের উৎস-সংগ্রহ: islamhouse-এর বাংলা বই-তালিকা (৫৬২টি) একবার পড়ে
//   • কোন বই কোন লেখকের (সাইটের লেখক-তালিকা মিলিয়ে)
//   • কোন বই আগে থেকেই আমাদের সাইটে (শিরোনাম মিলিয়ে, নকল এড়াতে)
// তার হিসাব জমা করে। বই ডাউনলোড হয় না — শুধু islamhouse-এর PDF ঠিকানা রাখা হয়।
//
//   node tools/import-islamhouse-series.cjs --author 25506
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const UA = 'DAWAH-X-book-index/1';
const API = 'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const argOf = name => { const at = process.argv.indexOf(name); return at > 0 ? String(process.argv[at + 1] || '') : ''; };
const onlyAuthor = Number(argOf('--author')) || 0;
const PAGES = Number(argOf('--pages')) || 200;
const OUT_FILE = path.join(ROOT, 'books-source/islamhouse/from-catalog.tsv');
const OUT_META = path.join(ROOT, 'tools/islamhouse-catalog-import.json');

/* সাইটে যাঁদের বই আছে — কারা «আমাদের লেখক» তা ঠিক করা হয় এখানে একবার, হাতে যাচাই করে।
   islamhouse-এর নামের বানান আলাদা, তাই নাম-মিলিয়ে স্বয়ংক্রিয় সিদ্ধান্ত নয়। */
const OUR_AUTHORS = require('./islamhouse-our-authors.json');

const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
const toBn = v => String(v).replace(/[0-9]/g, d => BENGALI_DIGITS[Number(d)]);
/* শিরোনাম-তুলনার জন্য: বাংলা/আরবি সংখ্যা, যুক্তাক্ষর-ভেদ ও বাড়তি চিহ্ন বাদ */
function titleKey(v) {
  return String(v || '')
    .replace(/[০-৯]/g, d => String(BENGALI_DIGITS.indexOf(d)))
    .replace(/[ًٌٍَُِّْـ\u09BC\u09CD]/g, '')
    .replace(/য়/g, 'য').replace(/ড়/g, 'ড').replace(/ঢ়/g, 'ঢ')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();
}

async function get(url, tries = 5) {
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) {
      if (i === tries) throw new Error(url + ' → ' + e.message);
      await sleep(3000 * i);
    }
  }
}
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

const BOOK_LINK = /href="(?:https?:\/\/islamhouse\.com)?\/bn\/books\/(\d+)\/"/g;
const TITLE = /\/bn\/books\/\d+\/"[^>]*>([\s\S]{0,400}?)<\/a>/;

/*.catalogueoflifePage: বই-তালিকার এক পাতা → [{id, title}] (প্রতিটি বই একবার) */
function booksOfPage(html) {
  const cuts = [];
  let m;
  BOOK_LINK.lastIndex = 0;
  while ((m = BOOK_LINK.exec(html))) cuts.push({ id: Number(m[1]), at: m.index });
  const merged = new Map();
  for (let i = 0; i < cuts.length; i++) {
    const end = i + 1 < cuts.length ? cuts[i + 1].at : html.length;
    merged.set(cuts[i].id, (merged.get(cuts[i].id) || '') + html.slice(cuts[i].at, end));
  }
  const out = [];
  for (const [id, block] of merged) {
    const t = block.match(TITLE);
    const title = t ? clean(t[1].replace(/<[^>]+>/g, '')) : '';
    out.push({ id, title, html: block });
  }
  return out;
}

(async () => {
  /* ---------- ১. উৎসের ৫৬২টি বই: আইডি + শিরোনাম ---------- */
  const catalog = new Map();      // id → title
  const pages = [];
  for (let page = 1; page <= PAGES; page++) {
    const html = await getHtml(`https://islamhouse.com/bn/books/bn/${page}`);
    const books = booksOfPage(html);
    const fresh = books.filter(b => !catalog.has(b.id));
    pages.push({ page, books: books.length, fresh: fresh.length });
    if (!books.length) break;
    for (const b of books) if (!catalog.has(b.id)) catalog.set(b.id, b.title);
    if (!fresh.length) break;
    await sleep(700);
  }
  console.log(`উৎসের বই-তালিকা: ${catalog.size}টি (/bn/books/bn/1)`);

  /* ---------- ২. এই লেখকের বই-আইডি (write-up-এর তালিকা) ---------- */
  const candidates = new Map();   // id → title (এই লেখকের, তালিকায় আছে)
  for (const authorId of OUR_AUTHORS.authors.map(a => a.id)) {
    if (onlyAuthor && authorId !== onlyAuthor) continue;
    for (let page = 1; page <= 60; page++) {
      const data = await get(`${API}/get-author-items/${authorId}/books/bn/bn/${page}/25/json`).catch(() => null);
      if (!data || !data.data) break;
      for (const item of data.data) {
        if (item.type !== 'books' || candidates.has(item.id)) continue;
        if (!(item.prepared_by || []).some(p => Number(p.id) === authorId)) continue;
        candidates.set(item.id, clean(item.title));
      }
      const pages_ = Number(data.links && data.links.pages_number) || page;
      if (page >= pages_) break;
      await sleep(700);
    }
  }
  console.log(`লেখক-তালিকা: ${candidates.size}টি বই`);

  /* ---------- ৩. কোনটা আগে থেকেই সাইটে আছে ---------- */
  const catalogJs = fs.readFileSync(path.join(ROOT, 'islamic-books-catalog.js'), 'utf8');
  const siteGroups = JSON.parse(catalogJs.match(/window\.ISLAMIC_BOOKS\s*=\s*(\[[\s\S]*\])\s*;\s*$/)[1]);
  const siteTitles = new Set(siteGroups.flatMap(g => g.items.map(i => titleKey(i.name))));
  const existingPdf = new Set(siteGroups.flatMap(g => g.items.filter(i => i.pdf).map(i => i.pdf)));
  const seenPdf = new Set(fs.existsSync(OUT_FILE)
    ? fs.readFileSync(OUT_FILE, 'utf8').split('\n').filter(l => l.includes('\t')).map(l => l.split('\t')[3])
    : []);

  /* ---------- ৪. প্রতিটি বইয়ের বিস্তারিত (PDF ঠিকানা, ভূমিকা) ---------- */
  const rows = new Map();          // pdf → row
  const report = { fetched: 0, onSite: [], onCatalog: [], noPdf: [], noSiteAuthor: [], errors: [] };
  for (const [id, listTitle] of candidates) {
    if (!catalog.has(id)) { report.notOnCatalog = (report.notOnCatalog || 0) + 1; continue; }
    report.fetched++;
    let item;
    try { item = await get(`${API}/get-item/${id}/bn/json`); }
    catch (e) { report.errors.push({ id, error: e.message }); await sleep(600); continue; }
    const title = clean(item.title) || listTitle;
    if (siteTitles.has(titleKey(title))) { report.onSite.push({ id, title }); await sleep(400); continue; }
    const mine = (item.prepared_by || []).filter(p => OUR_AUTHORS.authors.some(a => a.id === Number(p.id)))
      .map(p => ({ id: Number(p.id), kind: String(p.kind || 'author') }));
    if (!mine.length) { report.noSiteAuthor.push({ id, title }); await sleep(400); continue; }
    const pdf = (item.attachments || []).find(a => a && /^https:\/\/d1\.islamhouse\.com\/data\/[^"'\s]+\.pdf$/i.test(String(a.url || '')) && /pdf/i.test(a.extension_type || ''));
    if (!pdf) { report.noPdf.push({ id, title }); await sleep(400); continue; }
    if (existingPdf.has(pdf.url) || seenPdf.has(pdf.url) || rows.has(pdf.url)) { report.onSite.push({ id, title, samePdf: true }); await sleep(400); continue; }
    const owner = mine.find(m => m.kind === 'author') || mine[0];
    const writerOf = OUR_AUTHORS.authors.find(a => a.id === owner.id);
    const writers = (item.prepared_by || []).filter(p => p.kind === 'author' || p.kind === 'writer').map(p => clean(p.title)).filter(Boolean);
    const writer = writers.length <= 3 ? writers.join(', ') : writers.slice(0, 3).join(', ') + ' প্রমুখ';
    const imprint = pdf.description ? clean(pdf.description).slice(0, 120) : '';
    rows.set(pdf.url, {
      imprint: imprint === title ? '' : imprint,
      title, writer: writer || (writerOf ? writerOf.name : ''),
      role: owner.kind, owner: owner.id, ownerName: writerOf ? writerOf.name : '',
      pdf: pdf.url, source: `https://islamhouse.com/bn/books/${item.id}/`, itemId: item.id,
    });
    await sleep(500);
  }

  /* ---------- ৫. লেখার আগে যাচাই: সব বই কি হিসাবে আছে ---------- */
  const accounted = rows.size + report.onSite.length + report.noPdf.length + report.noSiteAuthor.length;
  if (candidates.size && accounted < candidates.size) {
    throw new Error(`হিসাব মিলছে না: ${candidates.size}টির মধ্যে ${accounted}টি হিসাবে এসেছে — কিছুই লেখা হলো না`);
  }

  const prevMeta = fs.existsSync(OUT_META) ? JSON.parse(fs.readFileSync(OUT_META, 'utf8')) : {};
  const bundle = { source: 'https://islamhouse.com/bn/books/bn/1', authors: OUR_AUTHORS.authors, report, rows: [...rows.values()], updated: new Date().toISOString() };
  fs.writeFileSync(path.join(__dirname, 'islamhouse-catalog-bundle.json'), JSON.stringify(bundle, null, 2) + '\n');
  fs.writeFileSync(OUT_META, JSON.stringify({
    ...prevMeta, source: bundle.source, pages, catalogBooks: catalog.size, candidates: candidates.size,
    written: rows.size, alreadyOnSite: report.onSite.length, noPdf: report.noPdf.length,
    notByOurAuthor: report.noSiteAuthor.length, updated: bundle.updated,
  }, null, 2) + '\n');

  console.log(`নতুন: ${rows.size} · আগে থেকেই সাইটে: ${report.onSite.length} · PDF ছাড়া: ${report.noPdf.length} · লেখক মেলেনি: ${report.noSiteAuthor.length} · ভুল: ${report.errors.length}`);
  console.log('বিস্তারিত: tools/islamhouse-catalog-bundle.json');
})().catch(e => { console.error(e.message || e); process.exit(1); });
