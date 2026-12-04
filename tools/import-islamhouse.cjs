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
/* ⚠ ইসলামহাউসের API-তে limit=50 ভাঙা — ৫৯টি বইয়ের লেখকের পাতায় মাত্র ৪৭টি
   ফেরত দেয় (পাতা-১-এ ৪০, পাতা-২-এ ৭; links-এ তবু total 59)। limit=25-এ হিসাব
   মেলে (২৫+২৫+৯ = ৫৯), তাই সবসময় ২৫-ই ব্যবহার করা হয়। */
const PAGE_SIZE = 25;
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

const PDF_URL = /^https:\/\/d1\.islamhouse\.com\/data\/[^"'\s]*\.pdf$/i;
const clean = v => String(v == null ? '' : v).replace(/\s+/g, ' ').replace(/[\t\r\n]+/g, ' ').trim();

(async () => {
  const first = await get(`${API}/get-author-items/${authorId}/books/bn/bn/1/${PAGE_SIZE}/json`);
  const total = Number(first.links && first.links.total_items) || (first.data || []).length;
  const lastPage = Number(first.links && first.links.pages_number) || Math.ceil(total / PAGE_SIZE);
  const usePages = pageLimit > 0 ? Math.min(pageLimit, lastPage) : lastPage;
  const rows = new Map();      // PDF ঠিকানা → সারি (একই ফাইল দুবার নয়)
  const roleCounts = {};       // ভূমিকা অনুযায়ী সংখ্যা — সৎ হিসাবের জন্য
  const seenTitles = new Map(); // একই শিরোনাম কয়বার (উৎসের নিজের পুনরাবৃত্তি)
  let fetched = 0, noPdf = 0, duplicates = 0;

  const pageReport = [];
  for (let page = 1; page <= usePages; page++) {
    const data = page === 1 ? first : await get(`${API}/get-author-items/${authorId}/books/bn/bn/${page}/${PAGE_SIZE}/json`);
    pageReport.push({ page, items: (data.data || []).length, ids: (data.data || []).map(x => x.id), total: Number(data.links && data.links.total_items) || null, pages: Number(data.links && data.links.pages_number) || null });
    for (const item of data.data || []) {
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
    process.stdout.write(`\rপাতা ${page}/${usePages} · পড়া ${fetched} · PDF ${rows.size}`);
    if (page < usePages) await sleep(900);   // উৎসের সার্ভারে ভদ্রভাবে
  }
  process.stdout.write('\n');

  if (!rows.size) throw new Error('একটিও PDF-ঠিকানা পাওয়া যায়নি — থেমে গেলাম');
  /* সততা: উৎস যতগুলো বলছে, তার চেয়ে অনেক কম এলেই থামা — নইলে অসম্পূর্ণ তালিকা
     চুপচাপ সাইটে ঢুকে যাবে (limit=50 ভাঙা ছিল বলেই এই ফাঁদটা ধরা পড়েছিল)। */
  /* একটিও PDF-ঠিকানা ছাড়া আইটেম থাকলে সেটি ঠিকানা-হীন, ত্রুটি নয় — শুধু গুনে জানানো হয়। */
  /* একই আইটেম একাধিক পাতায় ফিরে এলে (API-র নিজের খুঁত) সেটি স্পষ্ট দেখা যাবে */
  const seenIds = new Map(), repeatedIds = [];
  for (const r of pageReport) for (const id of r.ids || []) {
    if (seenIds.has(id)) repeatedIds.push({ id, pages: [seenIds.get(id), r.page] });
    else seenIds.set(id, r.page);
  }
  const readingPages = pageReport.filter(r => r.items > 0 && r.items === PAGE_SIZE).length;
  const reachedLast = pageReport.length > 0 && pageReport[pageReport.length - 1].page === lastPage;
  if (!reachedLast) console.log(`  ⚠ শেষ পাতা (${lastPage}) পর্যন্ত যাওয়া গেল না — তালিকা অসম্পূর্ণ`);
  if (readingPages === pageReport.length && usePages < lastPage) console.log('  ⚠ প্রথম কয়েকটি পাতা থেকেই সব পূর্ণ — --pages ছাড়া চালালে ভালো');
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
    apiTotal: total, pagesRead: usePages, fetched, withPdf: rows.size, withoutPdf: noPdf,
    roleFilter, roleCounts,
    duplicateFiles: duplicates,
    repeatedTitles: [...seenTitles.entries()].filter(([, n]) => n > 1).map(([title, times]) => ({ title, times })),
    totalOnDisk: merged.size,
    uniqueItems: seenIds.size,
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
