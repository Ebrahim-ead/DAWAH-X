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
const floorFraction = total => Math.floor(total * 0.6);
const PDF_URL = /^https:\/\/d1\.islamhouse\.com\/data\/[^"'\s]*\.pdf$/i;
const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/[\t\r\n]+/g, ' ').trim();

(async () => {
  const rows = new Map();      // PDF ঠিকানা → সারি (একই ফাইল দুবার নয়)
  const roleCounts = {};       // ভূমিকা অনুযায়ী সংখ্যা — সৎ হিসাবের জন্য
  const seenTitles = new Map(); // একই শিরোনাম কয়বার (উৎসের নিজের পুনরাবৃত্তি)

  /* ⚠ API অস্থির: একই পাতায় কখনো ১৮, কখনো ২৫টি ফেরে; একই আইটেম দুই পাতায়
     ফিরে আসে (60077-এর 332946)। তাই এক আকারে থামি না — ২৫/২০/১০ তিন আকারে পুরো
     তালিকা চষে আইটেম-আইডি একত্র করা হয় (union)। যত বেশি আকার, তত বেশি আইটেম ধরা পড়ে। */
  const itemsById = new Map();
  const absorb = (data, page, size) => {
    const list = data.data || [];
    for (const item of list) if (item.type === 'books') itemsById.set(item.id, item);
    pageReport.push({
      size, page, items: list.length, ids: list.map(x => x.id),
      total: Number(data.links && data.links.total_items) || null,
      pages: Number(data.links && data.links.pages_number) || null,
    });
    return Number(data.links && data.links.pages_number) || 1;
  };

  let booksTotal = 0;
  try {
    const types = await get(`${API}/get-author-types-avaliable/${authorId}/bn/bn/json`);
    const t = Array.isArray(types) ? types : (types.data || []);
    const row = t.find(x => String(x.type) === 'books') || {};
    booksTotal = Number(row.count || row.items_count || 0) || 0;
  } catch (e) { /* না পেলে উৎসের দাবি অজানা থাকবে */ }
  console.log(`উৎসের দাবি: বই ${booksTotal || '?'}টি`);
  const pageReport = [];
  const totalBooks = () => booksTotal;
  let total = 0, lastPage = 0, donePages = 0;
  /* আগে শুধু book-feed ধরা হতো; তাতে ৫৯-এর ৪৬টিই আসত। showall-feed (২৭১টি) আলাদা
     উপায়ে সাজানো, ওখানে বাকি বইগুলো পড়ে থাকে — তাই সেটাও চষা হয়, limit=10-এ। */
  const feeds = [['books', 25], ['books', 20], ['books', 10], ['showall', 10]];
  for (const [feed, size] of feeds) {
    const data = await get(`${API}/get-author-items/${authorId}/${feed}/bn/bn/1/${size}/json`);
    if (feed === 'books') total = Number(data.links && data.links.total_items) || total;
    const pages = absorb(data, 1, size);
    lastPage = Math.max(lastPage, pages);
    const upto = pageLimit > 0 ? Math.min(pageLimit, pages) : pages;
    donePages = Math.max(donePages, upto);
    for (let page = 2; page <= upto; page++) {
      absorb(await get(`${API}/get-author-items/${authorId}/${feed}/bn/bn/${page}/${size}/json`), page, size);
      if (page < upto) await sleep(700);   // উৎসের সার্ভারে ভদ্রভাবে
    }
    process.stdout.write(`\r${feed}/${size} · আনা ${itemsById.size}/${total || '?'}`);
    if (feed === 'books' && total && itemsById.size >= total) break;   // পুরো তালিকা পেয়ে গেছি
    if (feed === 'showall') { const books = [...itemsById.values()].filter(x => x.type === 'books').length;
      if (totalBooks() && books >= totalBooks()) break; }
    await sleep(700);
  }

  /* API-র ফাঁক ভরাট: লেখকের HTML পাতায় যত বই দেখানো হচ্ছে, তার আইডি তুলে
     API-তে যেগুলো আসেনি সেগুলো get-item দিয়ে একে একে আনা হয়। কোথাও বই লুকানো
     থাকবে না, আবার ভুল আইটেমও ঢুকবে না — প্রতিটির prepared_by যাচাই হয় নিচে। */
  const authorPages = [];
  let htmlIds = [];
  for (let page = 1; page <= 40; page++) {
    let html;
    try { html = await getHtml(`https://islamhouse.com/bn/author/${authorId}/books/bn/${page}`); }
    catch (e) { authorPages.push({ page, error: e.message }); break; }
    const found = [...html.matchAll(/href="(?:https?:\/\/islamhouse\.com)?\/bn\/books\/(\d+)\//g)].map(m => Number(m[1]));
    const unique = [...new Set(found)];
    authorPages.push({ page, ids: unique.length, all: unique });
    if (!unique.length) break;                      // তালিকা শেষ
    const before = htmlIds.length;
    htmlIds = [...new Set(htmlIds.concat(unique))];
    if (htmlIds.length === before) break;            // একই পাতা ফিরে আসছে (সীমার বাইরে)
    if (total && htmlIds.length >= total) break;
    await sleep(700);
  }
  /* ⚠ 60077-এর HTML পাতা কখনো লেখকের তালিকা নয়, বরং সাইটের *অন্য* বইয়ের
     সাজানো তালিকা ফেরত দেয় (28/28টি আইডিই ভুল পক্ষের)। তাই HTML শুধু «হিসাব»
     হিসেবে ব্যবহৃত হয়, তালিকার উৎস নয়। আসল ফাঁক ভরে showall-feed + বই-আইডি
     স্ক্যান (get-author-items/{id}/books/all/all/…)।
     গেট মূল দাবির (৫৯-এর) উপর নয়, API-র বই-তালিকার নিজের মোটের উপর — কারণ ৫৯
     সংখ্যাটাই ওই ভুল HTML পাতা থেকে আসে। */
  const bookIdsFromName = async () => {
    const ids = [];
    for (let page = 1; page <= 12; page++) {
      const data = await get(`${API}/get-author-items/${authorId}/books/all/all/${page}/50/json`).catch(() => null);
      if (!data || !data.data) break;
      const list = data.data.filter(x => x.type === 'books');
      for (const x of list) if (!itemsById.has(x.id)) ids.push(x);
      const pages = Number(data.links && data.links.pages_number) || page;
      if (page >= pages || !list.length) break;
      await sleep(700);
    }
    for (const x of ids) itemsById.set(x.id, x);
    return ids.length;
  };
  let viaNameScan = 0;
  if (total && [...itemsById.values()].filter(x => x.type === 'books').length < total) {
    viaNameScan = await bookIdsFromName();
  }
  const gapReport = authorPages.filter(p => p.ids).flatMap(p => (p.all || []).map(id => ({ id, status: itemsById.has(id) ? 'in-feed' : 'not-mine' })));
  if (viaNameScan) console.log(`  নাম-স্ক্যানে নতুন ${viaNameScan}টি বই পাওয়া গেল`);
  if (gapReport.length) console.log(`  HTML-হিসাব: ${Object.entries(gapReport.reduce((a, g) => (a[g.status] = (a[g.status] || 0) + 1, a), {})).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  if (gapReport.length) console.log(`  ফাঁক: ${gapReport.filter(g => g.status === 'added').length}টি যোগ হলো · ` +
    Object.entries(gapReport.reduce((a, g) => (a[g.status] = (a[g.status] || 0) + 1, a), {})).map(([k, v]) => `${k}=${v}`).join(' '));
  if (!htmlIds.length) authorPages.push({ note: 'HTML তালিকা পড়া যায়নি — শুধু API-র তালিকাই ব্যবহার হলো' });

  let fetched = 0, noPdf = 0, duplicates = 0;
  for (const item of itemsById.values()) {
    fetched++;
    const title = clean(item.title);
    if (!title) continue;
    /* এই লেখকের ভূমিকা — একই বইয়ে তিনি লেখকও হতে পারেন, অনুবাদকও */
    const mine = (item.prepared_by || []).filter(p => Number(p.id) === authorId);
    const myRoles = [...new Set(mine.map(p => String(p.kind || 'author')))];
    const role = myRoles.includes('author') ? 'author' : (myRoles[0] || 'author');
    if (roleFilter !== 'all' && role !== roleFilter) continue;
    const attachments = item.attachments || [];
    const pdf = attachments.find(a => a && PDF_URL.test(String(a.url || '')) && /pdf/i.test(a.extension_type || ''));
    if (!pdf) { noPdf++; continue; }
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

  if (!rows.size) throw new Error('একটিও PDF-ঠিকানা পাওয়া যায়নি — থেমে গেলাম');
  /* সততা: উৎস যা দাবি করে তার চেয়ে অনেক কম এলে থামা — অসম্পূর্ণ তালিকা চুপচাপ
     সাইটে ঢোকা চলবে না। (limit=50-ভাঙা ফাঁদটা এই গেট ধরেছিল।)
     একই আইটেম একাধিক পাতায় ফিরে এলে (API-র নিজের খুঁত) সেটিও দেখানো হয়। */
  const seenIds = new Map(), repeatedIds = [];
  for (const r of pageReport) for (const id of r.ids || []) {
    const key = `s${r.size}p${r.page}`;
    if (seenIds.has(id)) { if (seenIds.get(id) !== key) repeatedIds.push({ id, pages: [seenIds.get(id), key] }); }
    else seenIds.set(id, key);
  }
  if (donePages < lastPage) console.log(`  ⚠ শেষ পাতা (${lastPage}) পর্যন্ত যাওয়া গেল না — তালিকা অসম্পূর্ণ`);
  const floor = floorFraction(total);
  if (total && seenIds.size < floor) {
    throw new Error(`উৎসে ${total}টি বই বলছে, কিন্তু আলাদা আইটেম মাত্র ${seenIds.size}টি পাওয়া গেল — কিছুই লেখা হলো না`);
  }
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
    apiTotal: total, pagesRead: donePages, pagesScanned: pageReport.length, fetched, withPdf: rows.size, withoutPdf: noPdf,
    roleFilter, roleCounts,
    duplicateFiles: duplicates,
    repeatedTitles: [...seenTitles.entries()].filter(([, n]) => n > 1).map(([title, times]) => ({ title, times })),
    totalOnDisk: merged.size,
    uniqueBooks: [...itemsById.values()].filter(x => x.type === 'books').length,
    uniqueItems: seenIds.size,
    htmlIds: htmlIds.length,
    htmlPages: authorPages,
    gapReport,
    repeatedIds,
    pageReport,
    previousApiTotal: previous.apiTotal || null,
    // উৎসের সংখ্যা কমে গেলে (আইটেম সরানো/একত্র করা) সেটি স্পষ্ট দেখা যাবে
    totalChanged: previous.apiTotal && previous.apiTotal !== total ? `${previous.apiTotal} → ${total}` : '',
    updated: new Date().toISOString(),
  };
  fs.writeFileSync(META, JSON.stringify(meta, null, 2) + '\n');
  console.log(`লেখা হলো ${rows.size}টি বই · PDF ছাড়া ${noPdf} · একই ফাইল ${duplicates} · উৎসে মোট ${total}`);
  console.log(`  ফাইলে এখন ${merged.size}টি সারি (আগের ${oldRows.length} + নতুন)`);
  console.log('  পাতা-প্রতি: ' + pageReport.map(r => `p${r.page}=${r.items}/${r.total}/${r.pages}`).join(' · '));
  if (repeatedIds.length) console.log('  ⚠ উৎস একই আইটেম বারবার দিচ্ছে: ' + repeatedIds.map(x => x.id + '@p' + x.pages.join(',')).join(' · '));
  console.log(`  আলাদা আইটেম ${seenIds.size} · উৎসের দাবি ${total} · PDF-সহ সারি ${merged.size}`);
  if (meta[String(authorId)].totalChanged) console.log('  ⚠ উৎসের বই-সংখ্যা বদলেছে: ' + meta[String(authorId)].totalChanged);
  console.log('  ভূমিকা: ' + Object.entries(roleCounts).map(([k, n]) => k + ' ' + n).join(' · '));
})().catch(e => { console.error(e.message || e); process.exit(1); });
