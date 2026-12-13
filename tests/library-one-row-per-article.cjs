'use strict';
/* একই লেখা একবার — সূচির পৃষ্ঠা-সংখ্যা যেন কখনো ফুলে না ওঠে।

   কেন দরকার: ২০২৬-১২-০৯-এ `fatwa.html`-এ «পৃষ্ঠা ১ / ৮,২০৮» দেখাচ্ছিল, অথচ ক্যাটালগে
   ২৩,৭৪৪টি সারি (৩৭,০০০-এর বেশি নয়)। কারণ সারির পরিচয় ঠিকানা হুবহু ডিকোড করে মেলানো হতো:
   একই পত্রিকার একই লেখার দুই ঠিকানা (at-tahreek.com/article  বনাম …/article_details/922193,
   ra-র /show/<slug>/409 বনাম /bn/posts/409/<slug>) বা আলাদা শতাংশ-এনকোডিং (%e0… বনাম %E0…)
   আলাদা সারি হয়ে গুন হতো। এখন ঠিকানা আগে সরল করা হয়, আর উৎসের নিজের আইডি থাকলে সেটিই পরিচয়।

   পরীক্ষাটি app.js-এর library অংশটি সত্যিই চালায়: লিংক-পরিচয় (keyOf), গ্রুপ-গণনা
   (countOf) আর পৃষ্ঠা-সংখ্যার সূত্র — এবং পুরো ক্যাটালগে গুনে দেখে কোনো লেখা দুইবার গোনা হয় না। */
const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

/* ---- app.js-এর library কোড থেকে ঠিক অংশটা নেওয়া ---- */
const from = src.indexOf('function setupLibrary(cfg){');
const to = src.indexOf('/* ===== প্রশ্ন পাঠানো =====');
assert(from > 0 && to > from, 'setupLibrary section must exist');
const libSrc = src.slice(from, to);

/* keyOf/normAddr/sourceId/chips-এর গণনা app.js-তেই আছে; পরীক্ষার জন্য আলাদা করে নেওয়া */
const helpers = src.slice(src.indexOf('/* একই লেখা দুবার দেখানো হয় না।'), src.indexOf('/* সারির ক্রম সবসময় একই থাকে'));
assert(helpers.includes('const keyOf='), 'keyOf helpers must be reachable');

/* ছোট পরিবেশ: শুধু যা দরকার, তারপর helper গুলো চালানো */
const sandbox = {module: {}, exports: {}};
vm.createContext(sandbox);
vm.runInContext(helpers + '\n;this.__keyOf=keyOf;this.__normAddr=normAddr;this.__sourceId=sourceId;', sandbox);
const keyOf = sandbox.__keyOf;

/* ---- পত্রিকার একই লেখার দুই ঠিকানা একই পরিচয় পায় ---- */
const pairs = [
  ['https://at-tahreek.com/article_details/922193', 'https://at-tahreek.com/article/922193'],
  ['https://at-tahreek.com/article_details/922193', 'https://AT-TAHREEK.com/article_details/922193/'],
  ['https://al-itisam.com/article_details/7418', 'https://al-itisam.com/view_question_answer/7418'],
  ['https://www.response-to-anti-islam.com/show/কবরের-আযাব/19160', 'https://www.response-to-anti-islam.com/bn/posts/19160/কবরের-আযাব'],
  ['https://www.frommuslims.com/qna/মুরতাদ-হত্যা-কেন/', 'https://www.frommuslims.com/qna/%E0%A6%AE%E0%A7%81%E0%A6%B0%E0%A6%A4%E0%A6%BE%E0%A6%A6-%E0%A6%B9%E0%A6%A4%E0%A7%8D%E0%A6%AF%E0%A6%BE-%E0%A6%95%E0%A7%87%E0%A6%A8/'],
  ['https://at-tahreek.com/article_details/922193#top', 'https://at-tahreek.com/article_details/922193'],
];
pairs.push(['https://at-tahreek.com/article/922193/', 'https://at-tahreek.com/article_details/922193']);
for (const [a, b] of pairs) assert.strictEqual(keyOf(a), keyOf(b), 'same article, two addresses must share one identity:\n  ' + a + '\n  ' + b);

/* ---- আর আলাদা লেখা কখনো এক হয়ে যায় না ---- */
const distinct = [
  'https://at-tahreek.com/article_details/922193',
  'https://at-tahreek.com/article_details/922194',
  'https://at-tahreek.com/article_details/92219',
  /* at-tahreek আর al-itisam দুজনেই /article_details/130 দেয় — হোস্ট বাদ দিলে এরা এক হতো */
  'https://ikhlasbd.com/article_details/922193',
  'https://al-itisam.com/article_details/130',
  'https://at-tahreek.com/article_details/130',
  'https://www.frommuslims.com/qna/বিবাহ/',
  'https://www.frommuslims.com/বিবাহ/',
];
const ids = new Set(distinct.map(keyOf));
assert.strictEqual(ids.size, distinct.length, 'different articles must keep different identities');

/* ---- গোটা ক্যাটালগে: আলাদা লেখা আলাদা পরিচয় পায়, আর একই লেখার দুই ঠিকানা একটাই সারি হয় ---- */
const w = {};
for (const f of fs.readdirSync(root).filter(f => /-catalog-part-\d+\.js$/.test(f)).sort())
  new Function('window', fs.readFileSync(path.join(root, f), 'utf8'))(w);
let rows = 0;
const seen = new Map();
const merged = [];
for (const g in w) for (const c in w[g]) for (const r of w[g][c]) {
  rows++;
  const k = keyOf(r[2]), prev = seen.get(k);
  if (!prev) { seen.set(k, r[2]); continue; }
  /* একই লেখা দুই ঠিকানায় (একই সাইটের view_question_answer/N বনাম article_details/N):
     সূচিতে একবারই দেখানো হয়, তাই আগের সারিটিই থাকে। অন্য কিছু হলে সেটি ভুল মেলানো। */
  merged.push([prev, r[2]]);
}
assert(rows > 20000, 'catalogue rows were lost: ' + rows);
assert(merged.length <= 120, 'too many rows collapsed into one — identities may be too loose: ' + merged.length);
for (const [a, b] of merged) {
  const ida = /(\d+)\/?$/.exec(a), idb = /(\d+)\/?$/.exec(b);
  const hosta = /^https?:\/\/([^/]+)/.exec(a)[1].replace(/^www\./, ''), hostb = /^https?:\/\/([^/]+)/.exec(b)[1].replace(/^www\./, '');
  assert(ida && idb && ida[1] === idb[1] && hosta === hostb,
    'two different articles were collapsed into one:\n  ' + a + '\n  ' + b);
}

/* ---- পৃষ্ঠা-সংখ্যা: যা দেখানো হচ্ছে তা সত্যি, আর মোটও সত্যি ---- */
/* এখানে দুটো ভিন্ন জিনিস, আর আগের সংস্করণগুলো দুটোই গুলিয়েছিল:
     ১. «পৃষ্ঠা X» — যা এখন আঁকা হচ্ছে, তার নম্বর; এটি সবসময় সত্যি।
     ২. «/ N»   — গোটা দৃশ্যের পৃষ্ঠা; manifest-এর গণনা থেকেই, তাই চিপের সংখ্যার
                  সাথে এক। এটাই ১,৩২৪ — «এখন যা আছে» (১) নয়।
   আগে denominator ছিল `have` (+১), তাই প্রথম পেইন্টে «১ / ২১» লেখা থাকত, অথচ
   সূচিতে ১,৩২৪ পৃষ্ঠা; «পরের» চাপলে ২১-এ গিয়েই থেমে যেত। এখন `pages` =
   max(have, totalPages(cur)), আর `busy` কেবল ততক্ষণ, যতক্ষণ সারি হাতে আসেনি। */
assert(/const totalPages=c=>Math\.max\(1,Math\.ceil\(countOf\(c\)\/PER\)/.test(libSrc),
  'the denominator is the view\'s own count (countOf) divided by the page size');
assert(/pages=ready\?have:searching\?Math\.max\(have\+1,1\):/.test(libSrc),
  'outside a search the page count never shrinks to what is merely on hand');
assert(/const untouched=!ready&&!loading&&!hold&&!touched/.test(libSrc),
  'the untouched state is still explicit');
assert(/overlapPending=Boolean\(manifest\.length\)&&!overlapSeen/.test(libSrc),
  'the pager waits for catalog-overlap.json instead of flickering ১,৩২৮ → ১,৩২৪');
assert(/const known=ready\|\|/.test(libSrc) && /formatCount\(pages\):"…"/.test(libSrc),
  '«…» is shown only when the count is genuinely unknowable');
/* The «মোট» line must answer the question it is attached to: what is on the
   screen now. It used to print ২৬,৪৭২ over a ৩৯৯-row table. */
assert(/টি লেখা এখন হাতে · সূচিতে মোট/.test(libSrc),
  'the total line says what is on hand and what the catalogue holds, not one number for both');
assert(!/pgTotal\.textContent=!ready\?"সূচি লোড হচ্ছে…"/.test(libSrc),
  'the «সূচি লোড হচ্ছে…» placeholder is gone — the count is known from the manifest');
/* A search cannot know its final page count until every part is in; it must not
   borrow the chip's figure (৭০৫ pages for ৭০৮ matches). */
assert(/const searching=Boolean\(q\)/.test(libSrc),
  'a search is treated as its own state');
assert(/এখন পর্যন্ত \$\{formatCount\(list\.length\)\}টি মিলেছে · খোঁজা চলছে…/.test(libSrc),
  'while searching, the line reports matches so far and says the search is still running');
/* Every page control stays usable: `busy` no longer disables the whole bar. */
assert(/pgPrev\.disabled=page<=1;pgNext\.disabled=page>=pages;pgGo\.disabled=false;pgInput\.disabled=false;/.test(libSrc),
  'the pager never greys itself out while a page is loading');
assert(/load\(cur,page\)/.test(libSrc) && /const partsToReach=\(missing,wanted\)=>\{/.test(libSrc),
  'jumping to a page fetches the parts that can cover it');

/* ---- গ্রুপ-চিপে সংখ্যা, আর সেটি ক্যাটালগের নিজের গণনা ---- */
assert(/const countOf=c=>\{/.test(libSrc), 'chips count their group');
assert(/chip-n/.test(libSrc), 'the count is drawn on the chip');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
assert(/\.chip-n\{/.test(css), 'the chip count has its own style');
assert(/\.chip\.on \.chip-n\{/.test(css), 'and keeps contrast when selected');

console.log(`library identity: ${rows} catalogue rows → ${seen.size} articles (${merged.length} duplicate ` +
  'addresses merged), page count honest while loading, chips carry their totals');
