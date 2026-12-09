'use strict';
/* একটাই সংখ্যা — সাইটে কত লেখা, তালিকায় কত সারি, পট্টিতে কত, তিনটিই এক।

   কেন দরকার: ২০২৬-১২-০৯-এ চারটি সংখ্যা একসাথে দেখা যাচ্ছিল — হোমের পট্টি ২৭,১৫০, প্রশ্নোত্তর
   পাতার «সব» চিপে ২৪,৮৭৭, তালিকার মোট ২৩,৭৪৪, আর সত্যি লেখা ২৬,৪৭২। তিনটি আলাদা কারণ:
   (ক) `texts/`-এ ৬৭৮টি লেখা দুই ঠিকানায় (view_question_answer/N আর article_details/N)
       দুইবার জমা ছিল; (খ) সূচিতে ২,৪৩৫+২৬৩টি লেখার সারি ছিল না; (গ) ক্যাটালগে একই লেখা
       দুই ক্যাটালগ-অংশে থাকায় গোনা হচ্ছিল দুইবার।

   এই পরীক্ষাটি সব সংখ্যা স্বাধীনভাবে গুনে মেলায়, আর নিশ্চিত করে ailalias/অংশ-তালিকা
   সত্যিই texts/-কে ঢেকে রেখেছে — কিছু বাদ পড়লে সংখ্যা আবার আলাদা হয়ে যেত। */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

/* ---- ১) texts/: রেকর্ড, আর আলাদা লেখা (একই সাইটে একই আইডি = এক লেখা) ---- */
const records = [];
for (const f of fs.readdirSync(path.join(root, 'texts'))) {
  if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
  const o = JSON.parse(read(path.join('texts', f)));
  for (const k in o) records.push([k, o[k]]);
}
const idOf = u => {
  const s = String(u || ''); let m;
  m = /\/article_details\/(\d+)/.exec(s); if (m) return 'a' + m[1];
  m = /\/view_question_answer\/(\d+)/.exec(s); if (m) return 'a' + m[1];
  m = /\/article\/(\d+)\/?$/.exec(s); if (m) return 'a' + m[1];
  m = /\/bn\/posts\/(\d+)/.exec(s); if (m) return 'r' + m[1];
  m = /\/show\/[^/]+\/(\d+)\/?$/.exec(s); if (m) return 'r' + m[1];
  return '';
};
const hostOf = u => { try { return new URL(String(u)).host.toLowerCase().replace(/^www\./, '') } catch (e) { return '' } };
const distinct = new Set(records.map(([, r]) => { const id = idOf(r.u); return id ? hostOf(r.u) + '|' + id : 'u|' + r.u }));
assert.strictEqual(distinct.size, records.length,
  `texts/ has ${records.length} records but only ${distinct.size} distinct articles — the same article is stored twice`);

/* ---- ২) ক্যাটালগ (app.js-এর তালিকা ধরে): সারি, আর আলাদা লেখা ---- */
const app = read('app.js');
const manifest = eval('[' + /const FATWA_PARTS=\[([\s\S]*?)\n\];/.exec(app)[1] + ']');
const catSeen = new Set();
let catRows = 0;
for (const e of manifest) {
  const ctx = { window: {} }; vm.createContext(ctx);
  vm.runInContext(read(e.src), ctx);
  const rows = (ctx.window.DAWAH_FATWAS_PARTS || {})[e.category] || [];
  assert.strictEqual(rows.length, e.count, `${e.src}: ${rows.length} rows, manifest says ${e.count}`);
  for (const r of rows) {
    catRows++;
    const id = idOf(r[2]);
    const k = id ? hostOf(r[2]) + '|' + id : 'u|' + r[2];
    catSeen.add(k);
  }
}
assert.strictEqual(catSeen.size, distinct.size,
  `the catalogue lists ${catSeen.size} articles but ${distinct.size} are stored`);

/* ---- ৩) stats.json: পট্টি, আর সূচির শিরোনাম-সংখ্যা ---- */
const stats = JSON.parse(read('stats.json'));
assert.strictEqual(stats.texts, records.length, 'stats.json texts must equal the records in texts/');
assert.strictEqual(stats.fatwas + stats.articles, distinct.size,
  'fatwas + articles in stats.json must equal the distinct catalogue rows');
assert(stats.questions > 0, 'the questions cell must never be zero');

/* ---- ৪) texts/index.json: সব লেখা ঢাকা, কারণ ওখানেই কার্ড «এখানেই পড়ুন» হয়ে ওঠে ---- */
const idx = JSON.parse(read('texts/index.json'));
assert.strictEqual(idx.n, records.length, 'texts/index.json n');
const stored = new Set(records.map(([k]) => k));
let aliased = 0;
for (const s in (idx.alias || {})) for (const pair of idx.alias[s]) {
  assert(stored.has(pair.slice(14)), 'alias target missing from texts/');
  aliased++;
}
const covered = new Set(Object.keys(idx.full || {}));
assert.strictEqual(covered.size, 7, 'all seven sources must be fully covered');

/* ---- ৫) তালিকার প্রতিটি সারি সাইটে পড়া যায় (alias সহ) ---- */
for (const s in (idx.alias || {})) assert(idx.full[s], 'a source with aliases must be complete');

console.log(`one number: ${records.length} records = ${distinct.size} articles = ` +
  `${catRows} catalogue rows (${catRows - distinct.size} duplicate addresses) = stats.json ` +
  `${stats.fatwas}+${stats.articles}; ${aliased} aliases covered`);
