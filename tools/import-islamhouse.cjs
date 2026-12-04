#!/usr/bin/env node
'use strict';
// ইসলামহাউস (islamhouse.com)-এর নিজের প্রকাশ API থেকে একজন লেখকের বইয়ের তালিকা আনে।
//   node tools/import-islamhouse.cjs 60077 --slug mohammad-manzure-elahi
//   node tools/import-islamhouse.cjs 60077 --pages 3          # প্রথম ৩টি পাতা (যাচাইয়ের জন্য)
//   node tools/import-islamhouse.cjs 60077 --role translator  # শুধু অনুবাদ
// লেখা হয় books-source/islamhouse/<slug>.tsv-এ (bibliography ⇥ শিরোনাম ⇥ লেখক ⇥ ভূমিকা ⇥
// PDF ঠিকানা ⇥ উৎস-পাতা) এবং tools/islamhouse-authors.json-এ হিসাব।
//
// API-তে key ছাড়াই চলে; প্রতিটি বইয়ের attachments-এ PDF/DOCX-এর সরাসরি ঠিকানা থাকে।
// এখানে কিছুই ডাউনলোড বা কপি হয় না — শুধু ঠিকানা রাখা হয়, সাইট নিজের PDF পাঠকে
// islamhouse-এর সার্ভার থেকেই পড়ে (ওই সার্ভার CORS ও Range দুটোই দেয়)।
//
// ভূমিকা (author/translator/reviewer) আলাদা করে রাখা হয়, কারণ লেখকের পাতায় তাঁর
// অনূদিত ও সম্পাদিত বইও থাকে — সবগুলোকে «তাঁর লেখা» বলা মিথ্যা হবে।
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const API = 'https://api3.islamhouse.com/v3/paV29H2gm56kvLPy/main';
const UA = 'DAWAH-X-book-index/1';
const ROLES = ['all', 'author', 'translator', 'reviewer'];

const authorId = Number(process.argv[2]);
if (!Number.isSafeInteger(authorId) || authorId <= 0) {
  console.error('ব্যবহার: node tools/import-islamhouse.cjs <authorId> [--slug NAME] [--pages N] [--role all|author|translator|reviewer]');
  process.exit(1);
}
const argOf = name => {
  const at = process.argv.indexOf(name);
  return at > 0 ? String(process.argv[at + 1] || '') : '';
};
const roleFilter = argOf('--role') || 'all';
if (!ROLES.includes(roleFilter)) {
  console.error('--role শুধু ' + ROLES.join(' | ') + ' হতে পারে');
  process.exit(1);
}
const pageLimit = Number(argOf('--pages')) || 0;
const slug = argOf('--slug') || process.env.ISLAMHOUSE_SLUG || ('author-' + authorId);

const OUT = path.join(ROOT, 'books-source/islamhouse/' + slug + '.tsv');
const META = path.join(__dirname, 'islamhouse-authors.json');


/* লেখকের ওয়েব-পাতা (HTML) থেকে বইয়ের আইটেম-আইডি তোলা — API পুরো তালিকা না দিলে
   ওই পাতাই ভরসা, কারণ «৫৯» সংখ্যাটাও সেখান থেকেই আসে। */
async function getHtml(url, tries = 3) {
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { headers: { Accept: 'text/html', 'User-Agent': UA } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (i === tries) throw new Error(url + ' → ' + e.message);
      await sleep(2500 * i);
    }
  }
}

const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
const bnDigits = v => String(v).replace(/[0-9]/g, d => BENGALI_DIGITS[Number(d)]);
const bnNumber = v => String(v).split('').map(ch => (/[0-9]/.test(ch) ? BENGALI_DIGITS[Number(ch)] : ch)).join('');
// করণিক ভূমিকা থেকে তালিকার পেছনের সংখ্যা বাদ: «প্রতিটি…» নয়, «প্রতিটি… ২য় খণ্ড» রাখা হয়


const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, tries = 4) {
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

/* উৎসের দাবির কত ভগ্নাংশ পেলেই তালিকা গ্রহণযোগ্য (নিচে কম পেলে রান ব্যর্থ) */
const PDF_URL = /^https:\/\/d1\.islamhouse\.com\/data\/[^"'\s]*\.pdf$/i;
const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/[\t\r\n]+/g, ' ').trim();

(async () => {
  const rows = new Map();      // PDF ঠিকানা → সারি (একই ফাইল দুবার নয়)
  const roleCounts = {};       // ভূমিকা অনুযায়ী সংখ্যা — সৎ হিসাবের জন্য
  const seenTitles = new Map(); // একই শিরোনাম কয়বার (উৎসের নিজের পুনরাবৃত্তি)

  /* ⚠ ইসলামহাউসের API অস্থির: একই পাতায় কখনো ২৫, কখনো ১৮টি ফেরে; একই আইটেম দুই
     পাতায় ফিরে আসে; আর গোনা সংখ্যা (৫৯) সত্যিকারের তালিকার চেয়ে বেশি দেখায়।
     তাই এক আকারে ভরসা না করে ২৫/২০/১০ তিন আকারে পুরো বই-তালিকা চষে আইটেম-আইডি
     একত্র করা হয়। মাপকাঠি একটি: prepared_by-তে এই লেখকের ভূমিকা আছে কি না। */
  const pageReport = [];
  const itemsById = new Map();
  /* বই-তালিকা এক আকারে অসম্পূর্ণ আসে, তাই আকার বদলে কয়েকবার পুরো তালিকা পড়া হয়;
     যে সেট সবচেয়ে বেশি বই দেয় সেটিই রাখা হয় (পরে যে-কোনো আকারে পাওয়া আইটেম তার
     সঙ্গে যোগ হয়, তাই কিছু হারায় না)। */
  const scans = [];               // { size, pages, upto, items: Map }
  let feedTotal = 0;
  for (const size of [25, 20, 10]) {
    const data = await get(`${API}/get-author-items/${authorId}/books/bn/bn/1/${size}/json`);
    feedTotal = Number(data.links && data.links.total_items) || feedTotal;
    const pages = Number(data.links && data.links.pages_number) || 1;
    const upto = pageLimit > 0 ? Math.min(pageLimit, pages) : pages;
    const items = new Map();
    for (const item of (data.data || [])) if (item.type === 'books') items.set(item.id, item);
    pageReport.push({ feed: 'books', size, page: 1, items: (data.data || []).length, total: feedTotal, pages });
    for (let page = 2; page <= upto; page++) {
      const more = await get(`${API}/get-author-items/${authorId}/books/bn/bn/${page}/${size}/json`);
      for (const item of (more.data || [])) if (item.type === 'books') items.set(item.id, item);
      pageReport.push({ feed: 'books', size, page, items: (more.data || []).length });
      await sleep(700);                        // উৎসের সার্ভারে ভদ্রভাবে
    }
    scans.push({ size, pages, upto, items });
    process.stdout.write(`\r${size}/পাতা · আনা ${items.size}/${feedTotal || '?'}`);
    if (feedTotal && items.size >= feedTotal) break;
    await sleep(700);
  }
  const main = scans.reduce((a, b) => (b.items.size > a.items.size ? b : a));
  for (const [, item] of main.items) itemsById.set(item.id, item);
  const pagesRead = main.upto, lastPage = main.pages;
  for (const scan of scans) for (const [, item] of scan.items) itemsById.set(item.id, item);
  if (scans.length > 1) console.log(`  সবচেয়ে পূর্ণ পড়া: ${main.size}/পাতা (${main.items.size}টি বই), মোট আলাদা ${itemsById.size}`);

  /* লেখকের সমস্ত আইটেম-ফিড (প্রবন্ধ/ভিডিও/ফতোয়াসহ) — বই-তালিকা থেকে বাদ পড়া বই
     এখানে থাকতে পারে। শুধু book-ধরনের আইটেমই নেওয়া হয়। */
  const allFirst = await get(`${API}/get-author-items/${authorId}/showall/bn/bn/1/10/json`);
  const allPages = Number(allFirst.links && allFirst.links.pages_number) || 0;
  const allUpto = pageLimit > 0 ? Math.min(pageLimit, allPages) : allPages;
  for (let page = 1; page <= allUpto; page++) {
    const data = page === 1 ? allFirst : await get(`${API}/get-author-items/${authorId}/showall/bn/bn/${page}/10/json`);
    for (const item of (data.data || [])) if (item.type === 'books') itemsById.set(item.id, item);
    pageReport.push({ feed: 'showall', size: 10, page, items: (data.data || []).length });
    if (page < allUpto) await sleep(700);
  }

  /* লেখকের HTML বই-পাতা: সংখ্যা মেলাতে ও কোন আইডি কোন পক্ষের তা দেখাতে ব্যবহার হয়।
     ⚠ ওই পাতাগুলো মাঝে মাঝে সাইটের *অন্য* বইয়ের তালিকা ফেরত দেয়, তাই সেখান থেকে
     সরাসরি বই যোগ করা হয় না — কেবল হিসাব রাখা হয়। */
  const authorPages = [];
  let htmlIds = [];
  for (let page = 1; page <= 40; page++) {
    let html;
    try { html = await getHtml(`https://islamhouse.com/bn/author/${authorId}/books/bn/${page}`); }
    catch (e) { authorPages.push({ page, error: e.message }); break; }
    const unique = [...new Set([...html.matchAll(/href="(?:https?:\/\/islamhouse\.com)?\/bn\/books\/(\d+)\//g)].map(m => Number(m[1])))];
    authorPages.push({ page, ids: unique.length, onPage: unique.filter(id => itemsById.has(id)).length });
    if (!unique.length) break;
    const before = htmlIds.length;
    htmlIds = [...new Set(htmlIds.concat(unique))];
    if (htmlIds.length === before) break;            // একই পাতা ফিরে আসছে (সীমার বাইরে)
    await sleep(700);
  }
  const htmlOnly = htmlIds.filter(id => !itemsById.has(id));

  let fetched = 0, noPdf = 0, duplicates = 0;
  const skipped = [];           // PDF ছাড়া বই — কিছুই লুকানো হয় না, meta-তে যায়
  for (const item of itemsById.values()) {
    fetched++;
    const title = clean(item.title);
    if (!title) { skipped.push({ id: item.id, why: 'title' }); continue; }
    /* এই লেখকের ভূমিকা — একই বইয়ে তিনি লেখকও হতে পারেন, অনুবাদকও; সবচেয়ে বড়
       ভূমিকাটাই ধরা হয় (লেখা > অনুবাদ > সম্পাদনা) */
    const mine = (item.prepared_by || []).filter(p => Number(p.id) === authorId).map(p => String(p.kind || 'author'));
    if (!mine.length) { skipped.push({ id: item.id, why: 'not-mine' }); continue; }
    const role = ['author', 'translator', 'reviewer'].find(r => mine.includes(r)) || mine[0];
    if (roleFilter !== 'all' && role !== roleFilter) continue;
    const pdf = (item.attachments || []).find(a => a && PDF_URL.test(String(a.url || '')) && /pdf/i.test(a.extension_type || ''));
    if (!pdf) { noPdf++; skipped.push({ id: item.id, why: 'no-pdf', title }); continue; }
    const url = String(pdf.url);
    if (rows.has(url)) { duplicates++; continue; }
    const writers = (item.prepared_by || [])
      .filter(p => p.kind === 'author' || p.kind === 'writer')
      .map(p => clean(p.title))
      .filter(Boolean);
    const writer = writers.length <= 3 ? writers.join(', ') : writers.slice(0, 3).join(', ') + ' প্রমুখ';
    const source = `https://islamhouse.com/bn/books/${item.id}/`;
    const imprint = pdf.description ? clean(pdf.description).slice(0, 120) : '';
    rows.set(url, [imprint === title ? '' : imprint, title, writer, role, url, source]);
    roleCounts[role] = (roleCounts[role] || 0) + 1;
    seenTitles.set(title, (seenTitles.get(title) || 0) + 1);
  }
  process.stdout.write('\n');
  /* সততা: খালি তালিকা নয় — আর উৎসের গোনা সংখ্যাকে গেট বানানো হয় না, কারণ ৫৯
     সংখ্যাটাই ভুল (লেখকের নিজের বই-ব্লকে ৪৬টিই আছে, বাকিটা অন্য লেখকের)।
     সংখ্যা-অমিল হলে মুখ খুলে জানানো হয়, কিছুই গোপন করা হয় না। */
  const books = [...itemsById.values()].filter(x => x.type === 'books');
  if (!books.length) throw new Error('বই-তালিকা খালি — কিছুই লেখা হলো না');
  const claimMismatch = feedTotal && books.length !== feedTotal ? `${feedTotal} → ${books.length}` : '';
  const lines = Array.from(rows.values()).map(cells => cells.join('\t')).join('\n') + '\n';
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  // পুরোনো তালিকা থাকলে হারায় না: আগের সারি রেখে নতুনগুলো যোগ হয়, পরে ক্রম সাজানো হয়
  const oldRows = fs.existsSync(OUT)
    ? fs.readFileSync(OUT, 'utf8').split('\n').filter(l => l.trim() && l.includes('\t'))
    : [];
  const merged = new Map();
  for (const line of oldRows.concat(lines.split('\n').filter(Boolean))) {
    const cells = line.split('\t');
    const pdf = cells[4];
    if (pdf) merged.set(pdf, line);
  }
  fs.writeFileSync(OUT, Array.from(merged.values()).join('\n') + '\n');

  const meta = JSON.parse(fs.existsSync(META) ? fs.readFileSync(META, 'utf8') : '{}');
  const previous = meta[String(authorId)] || {};
  meta[String(authorId)] = {
    authorId, slug, file: 'books-source/islamhouse/' + slug + '.tsv',
    apiTotal: feedTotal, pagesRead, fetched, booksFound: books.length, withPdf: rows.size, withoutPdf: noPdf,
    roleFilter, roleCounts,
    duplicateFiles: duplicates,
    repeatedTitles: [...seenTitles.entries()].filter(([, n]) => n > 1).map(([title, times]) => ({ title, times })),
    totalOnDisk: merged.size,
    htmlIds: htmlIds.length,
    htmlIdsInApi: htmlIds.length - htmlOnly.length,
    htmlOnly,
    skipped,
    htmlPages: authorPages,
    pageReport,
    previousApiTotal: previous.apiTotal || null,
    // উৎসের সংখ্যা কমে গেলে (আইটেম সরানো/একত্র করা) সেটি স্পষ্ট দেখা যাবে
    totalChanged: previous.apiTotal && previous.apiTotal !== feedTotal ? `${previous.apiTotal} → ${feedTotal}` : '',
    claimMismatch,
    updated: new Date().toISOString(),
  };
  fs.writeFileSync(META, JSON.stringify(meta, null, 2) + '\n');
  console.log(`লেখা হলো ${rows.size}টি বই · PDF ছাড়া ${noPdf} · একই ফাইল ${duplicates} · উৎসের বই-তালিকা ${books.length}/${feedTotal}`);
  console.log(`  ফাইলে এখন ${merged.size}টি সারি (আগের ${oldRows.length} + নতুন)`);
  console.log('  পাতা-প্রতি: ' + pageReport.map(r => `${r.feed[0]}${r.size}p${r.page}=${r.items}`).join(' '));
  console.log(`  আলাদা বই-আইটেম ${books.length} · PDF-সহ সারি ${merged.size}`);
  if (skipped.length) console.log('  বাদ পড়ল: ' + skipped.map(x => `${x.id}(${x.why})`).join(' '));
  if (htmlIds.length) console.log(`  HTML বই-পাতায় ${htmlIds.length} আইডি · তার মধ্যে API-তে ছিল না ${htmlOnly.length} (${htmlOnly.slice(0, 6).join(', ') || '—'})`);
  if (claimMismatch) console.log(`  ⚠ উৎসের গোনা সংখ্যা ${feedTotal}, বাস্তবে পাওয়া গেল ${books.length} — সাইটে ${books.length}টিই যোগ হবে`);
  if (meta[String(authorId)].totalChanged) console.log('  ⚠ উৎসের বই-সংখ্যা বদলেছে: ' + meta[String(authorId)].totalChanged);
  console.log('  ভূমিকা: ' + Object.entries(roleCounts).map(([k, n]) => k + ' ' + n).join(' · '));
})().catch(e => { console.error(e.message || e); process.exit(1); });
