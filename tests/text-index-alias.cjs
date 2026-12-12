'use strict';
/* সূচির প্রতিটি কার্ড সাইটের পাঠেই খোলে — এটি তার প্রমাণ।

   কেন দরকার: ২০২৬-১২-০৯-এ দেখা গেল ৬২১টি কার্ড (আল-ইতিছাম ১৪, Response to Anti-Islam ১৮,
   From Muslims ৫৮৯) সাইটে লেখা থাকা সত্ত্বেও উৎস সাইটে চলে যাচ্ছিল, কারণ সূচির ঠিকানার key আর
   সংরক্ষিত লেখার key মিলছিল না — পুরোনো ঠিকানা (article_details/N → view_question_answer/N),
   মাঝপথে কাটা ঠিকানা, বা বাংলা যুক্তাক্ষরের ভিন্ন Unicode রূপ। texts/index.json-এর `alias`
   তালিকা সেই ফাঁক বন্ধ করে; এখানে app.js-এর localKeyOf()-এর নিয়ম হুবহু নকল করে দেখা হয়।

   নিয়ম: `full`-এ থাকা উৎসের প্রতিটি সূচি-সারি হয় নিজের key, নয় alias, নয় missing — তিনটির
   একটিতে থাকতেই হবে; আর alias-এর দুই পাশের key সত্যিই texts/-এ থাকতে হবে। */
const fs = require('fs'), path = require('path'), assert = require('assert'), vm = require('vm');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

/* app.js-এর textKey() হুবহু */
const textKey = u => {
  try { u = decodeURI(u); } catch (e) {}
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
};
const TEXT_HOSTS = { ai: 'al-itisam.com', at: 'at-tahreek.com', ik: 'ikhlasbd.com', ra: 'www.response-to-anti-islam.com', fm: 'www.frommuslims.com', ia: 'islamicauthors.com', iz: 'www.insightzonebd.com' };

/* ---- সাইটে সত্যিই কী আছে ---- */
const stored = new Set();
for (const f of fs.readdirSync(path.join(root, 'texts'))) {
  if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
  for (const k of Object.keys(JSON.parse(read(path.join('texts', f))))) stored.add(k);
}

const idx = JSON.parse(read('texts/index.json'));
assert.strictEqual(idx.n, stored.size, 'texts/index.json-এর n লেখার সংখ্যার সাথে মেলে না');

/* app.js-এর localKeyOf() — ঠিক এই নিয়মেই কার্ড «এখানেই পড়ুন» হয় */
const full = new Set(Object.keys(idx.full || {}));
const alias = new Map();
for (const s in (idx.alias || {})) for (const pair of idx.alias[s]) {
  assert(/^[0-9a-f]{14}[0-9a-f]{14}$/.test(pair), 'alias এন্ট্রির গঠন ভুল: ' + pair);
  const from = pair.slice(0, 14), to = pair.slice(14);
  assert(stored.has(to), 'alias যেদিকে পাঠাচ্ছে সেই লেখাটি texts/-এ নেই: ' + to);
  assert(!stored.has(from), 'alias অপ্রয়োজনীয় — সারির নিজের লেখাই সাইটে আছে: ' + from);
  assert(!alias.has(from), 'একই সারির জন্য দুইবার alias: ' + from);
  alias.set(from, to);
}
const keys = new Set(idx.keys || []), missing = new Set(idx.missing || []);
const localKeyOf = u => {
  const k = textKey(u);
  if (keys.has(k)) return k;
  if (alias.has(k)) return alias.get(k);
  let h = '', code = '';
  try { const url = new URL(u); h = url.host; code = Object.keys(TEXT_HOSTS).find(c => TEXT_HOSTS[c] === h) || ''; } catch (e) {}
  const covered = code ? full.has(code) : Object.values(idx.full || {}).includes(h);
  return covered && !missing.has(k) ? k : '';
};

/* ---- সূচির প্রতিটি সারি ---- */
const w = {};
for (const f of fs.readdirSync(root).filter(f => /-catalog-part-\d+\.js$/.test(f)).sort())
  new Function('window', read(f))(w);
let rows = 0, own = 0, viaAlias = 0, sourceSite = 0, seen = new Set(), selfCard = 0;
const lost = [];
for (const g in w) for (const c in (w[g] || {})) for (const r of w[g][c]) {
  if (!r || !r[2]) continue;
  rows++;
  seen.add(String(r[2]));
  const k = localKeyOf(String(r[2]));
  if (k && stored.has(k)) { own++; if (textKey(String(r[2])) !== k) viaAlias++; }
  else { sourceSite++; lost.push([c, String(r[1] || '').slice(0, 40), String(r[2])]); }
}
assert(rows > 20000, 'সূচির সারি কমে গেছে: ' + rows);
/* alias কেবল আসল কার্ডের জন্যই — যে key নিজেই কোনো কার্ড নয়, তার alias থাকলে app.js-এর
   সারিগুলোতে ভুল বদল ঘটতে পারে। তাই alias-এর বাঁ দিকের প্রতিটি key সূচিতে থাকতেই হবে। */
/* alias-এর বাঁ দিকের key আসলে সূচিতে আছে কি না — addrOf()-এর ঠিকানা-রূপান্তরের পরেও */
let { addrOf } = require(path.join(root, 'tools/source-id.cjs'));
const aliasRows = new Set();
for (const g in w) for (const c in (w[g] || {})) for (const r of w[g][c]) {
  if (!r || !r[2]) continue;
  /* build-text-index.cjs-এর মতোই: addrOf() তারপর keyOfUrl() */
  const a = addrOf(String(r[2]));
  aliasRows.add(textKey(a));
}
/* An alias has two honest origins and no third:
     · the row's own key stopped matching (al-itisam changed the address), so the
       left side IS a catalogue row, or
     · the article was deduplicated (tools/dedupe-texts.cjs): the retired key is
       recorded in texts/_duplicates.json and is deliberately NOT a catalogue row
       any more — the catalogue points at the surviving copy.
   Anything else would let app.js swap a row it should be showing for another. */
const dupRows = JSON.parse(read('texts/_duplicates.json'));
const retired = new Set(dupRows.filter(r => r && /^[0-9a-f]{14}$/.test(String(r.key))).map(r => r.key));
let deduped = 0;
for (const from of alias.keys()) {
  if (aliasRows.has(from)) { selfCard++; continue; }
  if (retired.has(from)) { deduped++; continue; }
  assert(false, 'alias-এর বাঁ দিকের key কোনো সূচি-সারি বা বাদ পড়া ডুপ্লিকেট নয়: ' + from);
}
assert.strictEqual(selfCard + deduped, alias.size);
assert.strictEqual(own + sourceSite, rows);
/* ওয়েবসাইটের নিজের সারিগুলোও (app.js-এর তালিকা) alias পায় কি না — একই নিয়মে দেখা হয় */
const appSrc = read('app.js');
let appRows = 0;
for (const m of appSrc.matchAll(/\["([^"]*)","([^"]*)","(https:\/\/[^"]*)"\]/g)) {
  /* ইউটিউব ভিডিওর কার্ড আলাদা পথ (read.html?v=), লেখার key নয় */
  if (/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//.test(m[3])) continue;
  appRows++;
  const k = localKeyOf(m[3]);
  assert(k && stored.has(k), 'app.js-এর সারির লেখা সাইটে নেই: ' + m[3]);
}
assert(appRows > 0);

/* alias-এর বাইরে যা বাকি, তার প্রত্যেকটি `missing`-এ নাম লেখা থাকতে হবে — নীরবে হারানো চলবে না */
for (const [c, t, u] of lost) {
  const k = textKey(u);
  assert(missing.has(k) || !full.has(Object.keys(TEXT_HOSTS).find(x => TEXT_HOSTS[x] === (() => { try { return new URL(u).host } catch (e) { return '' } })()) || ''),
    'সূচির সারি কোনো তালিকাতেই নেই: ' + c + ' · ' + t);
}
console.log(`text index: ${rows} catalogue cards — ${own} open the site's own reader (${viaAlias} via alias), ` +
  `${sourceSite} listed as missing (text not imported yet), ${appRows} site rows verified`);
