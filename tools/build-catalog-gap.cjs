#!/usr/bin/env node
/* DAWAH X — সূচির ফাঁক বন্ধ: texts/-এ যে লেখা আছে কিন্তু তালিকার কোনো অংশে নেই, সেগুলোর জন্য
   ক্যাটালগ-অংশ বানানো হয়, যাতে সাইটের মোট সংখ্যা আর তালিকার সংখ্যা এক হয়।

   কেন দরকার: ২০২৬-১২-০৯-এ দেখা গেল ২৭,১৫০টি লেখা সাইটে আছে, অথচ প্রশ্নোত্তর পাতার সূচিতে
   গোনা হয় ২৪,১৪৩টি — আত-তাহরীকের ২,৪৩৫টি, আল-ইতিছামের ২৬৩টি, Islamic Authors-এর ৩২টি,
   Insight Zone-এর ১৮টি ও Response to Anti-Islam-এর ৩টি লেখা সাইটে পড়া যেত, কিন্তু তালিকা
   থেকে পাওয়া যেত না। কারণ আমদানি `texts/`-এ লেখা ফেলে, তালিকা (`*-catalog-part-*.js`) আলাদা
   ফাইল — নতুন লেখার সারি সেখানে কেউ যোগ করে না।

   নিরাপত্তার নিয়ম:
   1. মিলানো আন্দাজে নয় — উৎসের নিজের আইডি (/article_details/N, /view_question_answer/N,
      ra-র /show/…/N)। কোনো আইডি আগে থেকেই তালিকায় থাকলে সেই লেখা নতুন করে যোগ হয় না।
   2. নতুন অংশ কেবল তখনই, যখন ওই ঠিকানাগুলোর একটিও কোনো পুরোনো অংশে নেই। একটিও থাকলে
      নতুন করে যোগ করা হয় না — একই লেখা দুইবার গোনার ঝুঁকি নেই।
   3. ক্রম স্থির (আইডি-সংখ্যা, তারপর ঠিকানা) — একই ইনপুটে প্রতিবার হুবহু একই ফাইল, তাই
      গিট-এ অকারণ পরিবর্তন নেই।
   4. `app.js`-এর তালিকায় অংশ যোগ/বাদ শুধু নির্দিষ্ট `partsKey`-এর ভিতরে, অক্ষরে-অক্ষরে যাচাই
      করে, আর অংশফাইলের অংশটাই সেখানে লেখা হয়। তালিকার বাইরে আর কিছু বদলায় না।

   চালানো: node tools/build-catalog-gap.cjs [--dry] */
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), TEXTS = path.join(ROOT, 'texts');
const DRY = process.argv.includes('--dry');
const ROWS_PER_CHUNK = 800;   /* একটি অংশের সর্বোচ্চ সারি — পত্রিকার অংশগুলোর মতোই (~৮০০) */

/* উৎসের নিজের নাম → কোন অংশফাইলে যোগ হবে, নতুন অংশ কোন গোত্রের */
const SOURCES = {
  at: { name: 'আত-তাহরীক', prefix: 'fatwa', key: 'DAWAH_FATWAS_PARTS', group: 'আত-তাহরীক' },
  ai: { name: 'আল-ইতিছাম', prefix: 'fatwa', key: 'DAWAH_FATWAS_PARTS', group: 'আল-ইতিছাম' },
  ik: { name: 'মাসিক আল-ইখলাছ', prefix: 'fatwa', key: 'DAWAH_FATWAS_PARTS', group: 'মাসিক আল-ইখলাছ · প্রশ্নোত্তর' },
  fm: { name: 'From Muslims', prefix: 'questions', key: 'DAWAH_FATWAS_PARTS', group: 'From Muslims · প্রশ্নোত্তর' },
  ra: { name: 'Response to Anti-Islam', prefix: 'questions', key: 'DAWAH_FATWAS_PARTS', group: 'Response to Anti-Islam' },
  ia: { name: 'Islamic Authors', prefix: 'questions', key: 'DAWAH_FATWAS_PARTS', group: 'Islamic Authors · নতুন লেখা' },
  iz: { name: 'Insight Zone', prefix: 'questions', key: 'DAWAH_FATWAS_PARTS', group: 'Insight Zone · নতুন লেখা' },
};
const HOST_OF = {
  at: /at-tahreek\.com/, ai: /al-itisam\.com/, ik: /ikhlasbd\.com/, fm: /frommuslims\.com/,
  ra: /response-to-anti-islam\.com/, ia: /islamicauthors\.com/, iz: /insightzonebd\.com/,
};

/* ---- উৎসের নিজের আইডি ---- */
function sourceId(u, s) {
  const str = String(u || '');
  let m;
  m = /\/article_details\/(\d+)/.exec(str); if (m) return s + ':a' + m[1];
  m = /\/view_question_answer\/(\d+)/.exec(str); if (m) return s + ':a' + m[1];
  m = /\/bn\/posts\/(\d+)/.exec(str); if (m) return s + ':r' + m[1];
  m = /\/show\/[^/]+\/(\d+)\/?$/.exec(str); if (m) return s + ':r' + m[1];
  m = /islamicauthors\.com\/article\/([^/?#]+)$/i.exec(str); if (m) return s + ':i' + m[1].toLowerCase();
  return '';
}
const canon = u => { try { return decodeURI(String(u)) } catch (e) { return String(u) } };
const numOf = u => { const m = /(\d+)\/?$/.exec(String(u)); return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER };

/* ---- সাইটে যা আছে ---- */
const stored = [];
for (const f of fs.readdirSync(TEXTS)) {
  if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
  const o = JSON.parse(fs.readFileSync(path.join(TEXTS, f), 'utf8'));
  for (const k in o) stored.push([k, o[k]]);
}

/* ---- তালিকায় যা আছে ---- */
const partFiles = fs.readdirSync(ROOT).filter(f => /^(fatwa|questions)-catalog-part-\d+\.js$/.test(f)).sort();
const w = {};
for (const f of partFiles) new Function('window', fs.readFileSync(path.join(ROOT, f), 'utf8'))(w);
const listedUrls = new Set(), listedIds = new Set();
for (const g in w) for (const c in w[g]) for (const r of w[g][c]) {
  listedUrls.add(canon(r[2]));
  const code = Object.keys(HOST_OF).find(k => HOST_OF[k].test(String(r[2])));
  const id = code && sourceId(r[2], code);
  if (id) listedIds.add(id);
}

/* ---- কোন লেখা তালিকায় নেই ---- */
const missing = {};
for (const [k, r] of stored) {
  const code = r.s;
  if (!SOURCES[code]) continue;
  if (listedUrls.has(canon(r.u))) continue;
  const id = sourceId(r.u, code);
  if (id && listedIds.has(id)) continue;
  (missing[code] = missing[code] || []).push({ key: k, u: r.u, t: r.t, l: r.l || r.t, c: r.c });
}

/* ---- নতুন অংশের পরিকল্পনা ---- */
const plan = [];   /* {code, category, rows} */
const gaps = {};
for (const code of Object.keys(SOURCES)) {
  const list = (missing[code] || []).slice();
  if (!list.length) continue;
  list.sort((a, b) => numOf(a.u) - numOf(b.u) || (a.u < b.u ? -1 : a.u > b.u ? 1 : 0));
  /* একটিও ঠিকানা পুরোনো কোনো অংশে না থাকলে তবেই নতুন অংশ (দুইবার গোনার ঝুঁকি নয়) */
  const anyListed = list.filter(x => listedUrls.has(canon(x.u)));
  if (anyListed.length) { gaps[code] = { count: list.length, skippedBecauseListed: anyListed.length }; continue }
  for (let i = 0; i * ROWS_PER_CHUNK < list.length; i++) {
    const chunk = list.slice(i * ROWS_PER_CHUNK, (i + 1) * ROWS_PER_CHUNK);
    /* part = কোন অংশে রাখা হবে (অনন্য নাম), category = সারির নিজের বিভাগ — চিপ ও খোঁজ
       সারির `[0]` পড়ে, তাই সেটি পুরোনো অংশের মতোই একই নাম থাকতে হবে; নইলে নতুন চিপ তৈরি হতো। */
    /* অংশের নাম কখনো পুরোনো কোনো অংশের নামের সাথে মিলতে পারে না — নইলে পরের স্ক্রিপ্ট
       `window.DAWAH_FATWAS_PARTS[নাম]` লিখে আগের অংশকে মুছে দিত (হয়তো ৭,৯৯৬টি সারি)। */
    plan.push({ code, part: SOURCES[code].group + ' · সূচি ' + (i + 1),
      category: SOURCES[code].group, rows: chunk.map(x => [SOURCES[code].group, x.t, x.u]) });
  }
  gaps[code] = { count: list.length, parts: Math.ceil(list.length / ROWS_PER_CHUNK) };
}

const report = {
  dry: DRY, stored: stored.length,
  listedRows: Object.values(w).reduce((n, g) => n + Object.values(g).reduce((m, rows) => m + rows.length, 0), 0),
  plan: plan.map(p => [p.code, p.part, p.category, p.rows.length]), gaps,
};

/* ---- ফাইল লেখা: পরিকল্পনা অনুযায়ী নতুন অংশ, আর app.js-এ তালিকায় যোগ ---- */
const appPath = path.join(ROOT, 'app.js');
let app = fs.readFileSync(appPath, 'utf8');
/* বর্তমান অংশফাইল-তালিকা app.js থেকেই (নতুন অংশ বাদ দিয়ে, যাতে দুইবার না যোগ হয়) */
const manifestOf = key => {
  const re = new RegExp('const ' + key + '=\\[([\\s\\S]*?)\\n\\];');
  const m = re.exec(app);
  if (!m) throw new Error('cannot find ' + key + ' in app.js');
  return (0, eval)('[' + m[1] + ']');
};
const entries = manifestOf('FATWA_PARTS');

/* নতুন অংশের ফাইলনাম: বিদ্যমান prefix-NN-এর পরে, অংশ < ২০০ এর বেশি হলে নিজের মধ্যে ভাগ */
const nextName = () => {
  /* অংশফাইলের নম্বর: 10-এর পরে 19-23 (আগে একবার ভুল করে লেখা হয়েছিল), তাই 24 থেকে
     শুরু — যাতে কোনো পুরোনো নামের সাথে ধাক্কা না লাগে। */
  const used = new Set(partFiles.map(f => +(/part-(\d+)\.js$/.exec(f) || [])[1]).filter(Number.isFinite));
  let n = Math.max(24, Math.max(...used) + 1);
  return () => { const f = 'fatwa-catalog-part-' + String(n++).padStart(2, '0') + '.js'; return f; };
};

const existingParts = new Set(Object.keys(w));
for (const p of plan) if (existingParts.has(p.part)) throw new Error('part name would overwrite an existing part: ' + p.part);

if (!DRY) {
  const lastName = nextName();
  const written = [];
  /* এক অংশ = এক ফাইল: `check-site.cjs` প্রতিটি ফাইলের সারি সেই অংশের `count`-এর সাথে মেলায়,
     তাই এক ফাইলে কয়েকটি অংশ রাখলে সংখ্যা মিলত না। */
  for (const p of plan) {
    const file = lastName();
    const body = 'window.DAWAH_FATWAS_PARTS=window.DAWAH_FATWAS_PARTS||{};' +
      'window.DAWAH_FATWAS_PARTS[' + JSON.stringify(p.part) + ']=' + JSON.stringify(p.rows) + ';\n';
    fs.writeFileSync(path.join(ROOT, file), body);
    written.push(file);
    entries.push({ category: p.part, src: file, count: p.rows.length });
  }

  /* app.js-এর FATWA_PARTS নতুন করে লেখা: আগের এন্ট্রি আগে, নতুন অংশ শেষে */
  const start = app.indexOf('const FATWA_PARTS=[');
  const end = app.indexOf('];', start) + 2;
  const block = 'const FATWA_PARTS=[\n' + entries.map(e =>
    ` {category:${JSON.stringify(e.category)},src:${JSON.stringify(e.src)},count:${e.count}}`).join(',\n') + '\n];';
  app = app.slice(0, start) + block + app.slice(end);
  fs.writeFileSync(appPath, app);

  report.written = written;
  report.added = entries.length - manifestOf('FATWA_PARTS').length; /* sanity: must be 0 here */
}
console.log(JSON.stringify(report, null, 1));
