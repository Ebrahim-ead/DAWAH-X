'use strict';
/* লেখার পাতার ঠিকানা নিজেই; উৎস যেখানে সংখ্যা দেয় সেখানে সেটিই (ra বাদে —
   তার নতুন ও পুরোনো ঠিকানা একই লেখা, তাই /show/<slug>/<id> ধাঁচে ফেরানো হয়)। */
function addrOf(u) {
  /* শতাংশ-এনকোডিং-এর পার্থক্য যেন তুলনায় বাধা না দেয়: দুই দিকই একই রূপে আনা হয় */
  let s = String(u || '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  try { s = decodeURI(s); } catch (e) {}
  const m = /\/bn\/posts\/(\d+)\/([^/?#]+)$/.exec(s);
  if (m) { try { return 'https://www.response-to-anti-islam.com/show/' + m[2] + '/' + m[1]; } catch (e) { return s; } }
  return s;
}

/* উৎস সাইটের নিজের সংখ্যা/আইডি — একই লেখা ঠিকানা বদলালেও (যেমন
   response-to-anti-islam.com-এর /show/<slug>/409 → /bn/posts/409/<slug>)
   একই লেখা হিসেবে চেনার জন্য। tools/import-discover.cjs ও tools/import-texts.cjs দুটোই এটি ব্যবহার করে। */
const fs = require('fs');
const path = require('path');

/* লেখার ঠিকানা থেকে সাইটের নিজের আইডি; না থাকলে ফাঁকা */
function sourceId(u) {
  const s = String(u || '');
  let m = /\/article_details\/(\d+)/.exec(s);            // at / ai / ik
  if (m) return 'a' + m[1];
  m = /\/bn\/posts\/(\d+)(?:\/|$)/.exec(s);               // ra (নতুন ঠিকানা)
  if (m) return 'r' + m[1];
  m = /\/show\/[^/]+\/(\d+)\/?$/.exec(s);                 // ra (পুরোনো ঠিকানা)
  if (m) return 'r' + m[1];
  /* al-itisam serves one piece at both /article_details/N and
     /view_question_answer/N — the same number, the same article. Two prefixes
     made them look like two articles: the catalogue links the question path
     while the import stored the article path, so 23 cards resolved to nothing
     and opened «এই লেখাটি এখনো সাইটে যোগ হয়নি» despite the text being on the
     site. tools/build-stats.cjs has always counted them as one ('a'+num), which
     is why the distinct total (26,472) already assumed they were one. */
  m = /\/view_question_answer\/(\d+)/.exec(s);            // al-itisam প্রশ্নোত্তর
  if (m) return 'a' + m[1];
  m = /islamicauthors\.com\/article\/([^/?#]+)$/.exec(s); // ia — স্লাগ আগে, এখন সংখ্যা (/article/457)
  if (m) return 'i' + decodeURIComponent(m[1]).toLowerCase();
  return '';
}

/* texts/ থেকে আগে-আনা সব লেখার আইডি (প্রতি উৎস ধরে) */
/* প্রতি উৎসের লেখার ঠিকানা — লেখাটি আগে আনা হয়েছে কি না দেখার সহজ তালিকা */
function haveUrls(textsDir) {
  const dir = textsDir || path.join(__dirname, '..', 'texts');
  const out = new Map();
  for (const f of fs.readdirSync(dir)) {
    if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
    const o = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const k in o) {
      const r = o[k];
      if (!r || !r.u) continue;
      if (!out.has(r.s)) out.set(r.s, new Set());
      out.get(r.s).add(addrOf(r.u));
    }
  }
  return out;
}

function haveIds(textsDir) {
  const dir = textsDir || path.join(__dirname, '..', 'texts');
  const out = new Map(); /* site → Set(id) */
  for (const f of fs.readdirSync(dir)) {
    if (!/^[0-9a-f]{3}\.json$/.test(f)) continue;
    const o = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const k in o) {
      const r = o[k];
      if (!r || !r.u) continue;
      const id = sourceId(r.u);
      if (!id) continue;
      if (!out.has(r.s)) out.set(r.s, new Set());
      out.get(r.s).add(id);
    }
  }
  return out;
}

module.exports = { sourceId, addrOf, haveIds, haveUrls };
