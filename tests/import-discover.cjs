'use strict';
/* tools/import-discover.cjs — উৎস তালিকা পড়ার নিয়ম যাচাই (আসল সাইট ছাড়া, সংরক্ষিত HTML দিয়ে)।
   সাইটগুলো স্যান্ডবক্স থেকে খোলে না, তাই এখানে সাইটম্যাপ ও তালিকা-পাতার ছোট নমুনা দিয়ে দেখা হয়:
   magazine (সাইটম্যাপের সব লেখা + সংখ্যা/বিভাগ-পাতার শিরোনাম), তালিকা-পাতা ধরে ধরে হাঁটা,
   শিরোনামের আগের ক্রমিক নম্বর বাদ, কার্ডের তারিখ, এবং শেষ পাতা (404) চেনা। */
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const assert = require('assert');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'tools', 'import-discover.cjs'), 'utf8');

const pending = [];
async function run(fixtures, args, seed) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'disc-'));
  if (seed) fs.writeFileSync(path.join(dir, 'discovered.json'), JSON.stringify(seed));
  const file = path.join(dir, 'import-discover.cjs');
  fs.writeFileSync(file, src);
  const calls = [];
  const sandbox = {
    console: { log() {} },
    setTimeout, clearTimeout, AbortController, Date, URL, JSON, Math, String, Number, RegExp, Array, Object, Promise, Set, Map,
    process: { argv: ['node', file, ...args], env: {} },
    fetch: async (u) => {
      calls.push(u);
      const html = fixtures[u];
      if (html === undefined) return { status: 404, text: async () => '<html></html>', url: u };
      return { status: 200, text: async () => html, url: u };
    },
    require: (name) => (name === 'fs' ? sandbox.fs : name === 'path' ? path : require(name)),
    fs: {
      readFileSync: (f, enc) => (f === file ? src : fs.readFileSync(f, enc)),
      writeFileSync: (f, data) => fs.writeFileSync(path.join(dir, path.basename(f)), data)
    },
    __dirname: dir
  };
  sandbox.globalThis = sandbox;
  pending.push(vm.runInNewContext(src, sandbox, { filename: file }).catch(() => {}));
  return { dir, calls };
}
const read = dir => JSON.parse(fs.readFileSync(path.join(dir, 'discovered.json'), 'utf8'));

/* ---- ১) magazine: সাইটম্যাপে থাকে এমন লেখা, যা কোনো সংখ্যা/বিভাগ-পাতায় নেই ---- */
const smap = us => `<?xml version="1.0"?><urlset>${us.map(u => '<url><loc>' + u + '</loc></url>').join('')}</urlset>`;
const issuePage = n => `<html><body><div class="issue">
  <a href="/article_details/9${n}1"><img alt="নতুন সংখ্যার প্রশ্নোত্তর ${n}"></a>
  <a href="/article_details/8${n}2">নতুন সংখ্যার প্রবন্ধ ${n}</a>
  <a href="/article_details/8${n}2">নতুন সংখ্যার প্রবন্ধ ${n}</a>
</div></body></html>`;
const fixtures = {
  'https://at-tahreek.com/sitemap.xml': smap([
    'https://at-tahreek.com/', 'https://at-tahreek.com/page/contact',
    'https://at-tahreek.com/article_details/111111',
    'https://at-tahreek.com/article_details/93631'
  ]),
  'https://at-tahreek.com/monthly_archive': `<html><body><a href="/monthly_archive/2">২</a><a href="/monthly_archive/3">৩</a></body></html>`,
  'https://at-tahreek.com/monthly_archive/1': issuePage(1),
  'https://at-tahreek.com/monthly_archive/2': issuePage(2),
  'https://at-tahreek.com/monthly_archive/3': `<html><body>
    <a href="/article_details/93631"><img alt="নতুন সংখ্যার প্রশ্নোত্তর 3"></a>
    <a href="/article_details/831"><span class="postTitle">শেষ সংখ্যার প্রবন্ধ</span> - প্রফেসর ড. মুহাম্মাদ আসাদুল্লাহ আল-গালিব</a>
    <a href="/article_details/831"><span>শেষ সংখ্যার প্রবন্ধ</span> - প্রফেসর ড. মুহাম্মাদ আসাদুল্লাহ আল-গালিব</a>
  </body></html>`
  /* 4 নম্বর সংখ্যা নেই (404) — খোঁজা সেখানেই থামে */
};

(async () => {
  const { dir } = await run(fixtures, ['at']);
  await pending.at(-1);
  const at = read(dir).sites.at;
  assert(at, 'at-এর ফল নেই');
  assert.strictEqual(at.latestIssue, 3, 'সর্বশেষ সংখ্যা খোঁজা হয়নি: ' + at.latestIssue);
  assert.strictEqual(at.counts.issuePages, 3, 'প্রতিটি সংখ্যার পাতা পড়া হয়নি: ' + at.counts.issuePages);
  const urls = at.items.map(i => i.u);
  /* সাইটম্যাপে আছে কিন্তু কোনো তালিকা-পাতায় নেই — তবু তালিকায় থাকতে হবে */
  assert(urls.includes('https://at-tahreek.com/article_details/111111'), 'সাইটম্যাপের একমাত্র লেখাটি বাদ পড়েছে');
  assert(urls.includes('https://at-tahreek.com/article_details/93631'), 'শেষ সংখ্যার লেখা বাদ পড়েছে');
  assert(urls.includes('https://at-tahreek.com/article_details/911'), 'প্রথম সংখ্যার লেখা বাদ পড়েছে');
  assert(!urls.some(u => /\/page\/contact/.test(u)), 'অ-লেখার ঠিকানা ঢুকেছে');
  /* তালিকা-পাতার শিরোনাম সাইটম্যাপের শিরোনহীন এন্ট্রির সাথে মিলে যায় */
  assert.strictEqual(at.items.find(i => i.u.endsWith('93631')).t, 'নতুন সংখ্যার প্রশ্নোত্তর 3', 'ছবির alt থেকে শিরোনাম নেওয়া হয়নি');
  assert(at.items.some(i => i.u.endsWith('822') && i.t === 'নতুন সংখ্যার প্রবন্ধ 2'), 'শেষ সংখ্যার প্রবন্ধের শিরোনাম নেওয়া হয়নি: ' + JSON.stringify(at.items.map(i => i.t)));
  assert.strictEqual(at.items.find(i => i.u.endsWith('111111')).t, '', 'শিরোনহীন লেখা তালিকায় রাখা হয় না (পরে বাদ দেওয়ার জন্য)');
  assert.strictEqual(at.counts.found, at.items.filter(x => x.t).length, 'শিরোনামসহ সংখ্যা ভুল');
  assert(at.errors.every(e => !/HTTP/.test(e)), 'অকারণে অনুরোধ ব্যর্থ: ' + at.errors.join(' · '));

  /* ---- ২) তালিকা-পাতা ধরে ধরে হাঁটা + কার্ডের তারিখ + শেষ পাতা (404) ---- */
  const card = (id, t, badge) => `<article><div class="p-4"><a href="/bn/posts/${id}/${encodeURIComponent(t)}"><div class="flex items-center mb-2"><span class="inline-block bg-brand-100 text-brand-800 text-xs px-2 py-1 rounded-full mr-2 font-bengali">${badge}</span></div></a><h3 class="font-semibold"><a href="/bn/posts/${id}/${encodeURIComponent(t)}">${t}</a></h3><time datetime="2026-11-0${id % 9 + 1}"></time></div></article>`;
  const ra = {
    'https://www.response-to-anti-islam.com/bn/posts': `<html><body>${card(401, 'নারীর উত্তরাধিকার প্রসঙ্গে একটি দীর্ঘ শিরোনাম', 'রাসুলুল্লাহ (ﷺ) সম্পর্কিত অভিজ্ঞানের জবাব')}${card(402, 'হাদিস ও বিজ্ঞান প্রসঙ্গে আরেকটি শিরোনাম', 'বিজ্ঞান')}<a rel="next" href="?page=2">পরবর্তী</a></body></html>`,
    'https://www.response-to-anti-islam.com/bn/posts?page=2': `<html><body>${card(403, 'তৃতীয় পাতার একটি নতুন শিরোনাম')}<a href="?page=3">পরবর্তী</a></body></html>`
  };
  const r2 = await run(ra, ['ra']);
  await pending.at(-1);
  const out2 = read(r2.dir).sites.ra;
  assert.strictEqual(out2.items.length, 3, 'দুই পাতার লেখা একসাথে পাওয়া যায়নি: ' + out2.items.length);
  assert.strictEqual(out2.items.find(i => i.u.includes('/401/')).d, '2026-11-06', 'কার্ডের তারিখ নেওয়া হয়নি');
  /* কার্ডে বিভাগের ব্যাজ আর শিরোনাম আলাদা — শিরোনামে কেবল শিরোনামই থাকে */
  assert.strictEqual(out2.items.find(i => i.u.includes('/401/')).t, 'নারীর উত্তরাধিকার প্রসঙ্গে একটি দীর্ঘ শিরোনাম', 'বিভাগের ব্যাজ শিরোনামে রয়ে গেছে');
  assert.strictEqual(out2.items.find(i => i.u.includes('/402/')).t, 'হাদিস ও বিজ্ঞান প্রসঙ্গে আরেকটি শিরোনাম', 'বিভাগের ব্যাজ শিরোনামে রয়ে গেছে');
  assert.strictEqual(out2.items.find(i => i.u.includes('/402/')).d, '2026-11-07', 'কার্ডের তারিখ নেওয়া হয়নি');
  assert.strictEqual(out2.errors.length, 0, 'শেষ পাতা (404) ভুল ধরায় ব্যর্থ দেখাচ্ছে: ' + out2.errors.join(' · '));
  assert.strictEqual(out2.counts.pages, 2, 'পাতা গণনা ভুল');

  /* ---- ৩) ইসলামিক অথর্স: ক্রমিক নম্বর বাদ ---- */
  const ia = {
    'https://islamicauthors.com/article': `<html><body><a class="list-row" href="/article/tulnamulok"><span class="rank">০১</span> তুলনামূলক আলোচনা</a>
      <a class="page-link" href="/article?page=2">পরবর্তী</a></body></html>`,
    'https://islamicauthors.com/article?page=2': `<html><body><a class="list-row" href="/article/dwitiyo">০২ দ্বিতীয় লেখা</a></body></html>`
  };
  /* কোনো rel="next" নেই — pagination-এর "?page=2" লিংকই অনুসরণ করা হয় */
  const r3 = await run(ia, ['ia']);
  await pending.at(-1);
  const out3 = read(r3.dir).sites.ia;
  assert.deepStrictEqual(out3.items.map(i => i.t).sort(), ['তুলনামূলক আলোচনা', 'দ্বিতীয় লেখা'].sort(), 'ক্রমিক নম্বর বাদ দেওয়া হয়নি: ' + JSON.stringify(out3.items.map(i => i.t)));
  assert.deepStrictEqual(out3.items.map(i => i.u).sort(), ['https://islamicauthors.com/article/dwitiyo', 'https://islamicauthors.com/article/tulnamulok']);

  /* ---- ৪) যে সাইট এই রানে পড়া হয় না, তার আগের তালিকা হারায় না ---- */
  const seed = { v: 1, sites: { ra: { name: 'x', items: [{ u: 'https://www.response-to-anti-islam.com/bn/posts/1/x', t: 'পুরোনো' }] } } };
  const r4 = await run(ia, ['ia'], seed);
  await pending.at(-1);
  const out4 = read(r4.dir).sites;
  assert(out4.ra && out4.ra.items && out4.ra.items.length === 1, 'পড়া না-হওয়া সাইটের তালিকা মুছে গেছে');
  assert(out4.ia && out4.ia.items.length === 2, 'পড়া সাইটের নতুন তালিকা লেখা হয়নি');

  /* ---- ৪খ) সাইট উত্তর দিল না — আগের তালিকা হারায় না (একবার এভাবেই ৭ হাজার ঠিকানা মুছে গিয়েছিল) ---- */
  const many = Array.from({ length: 10 }, (_, i) => ({ u: 'https://al-itisam.com/article_details/' + (900 + i), t: 'পুরোনো লেখা ' + i }));
  const seed2 = { v: 1, sites: { ai: { name: 'মাসিক আল-ইতিছাম', items: many } } };
  const r4b = await run({}, ['ai'], seed2); /* কোনো পাতা নেই → সব অনুরোধ ব্যর্থ */
  await pending.at(-1);
  const out4b = read(r4b.dir).sites.ai;
  assert.strictEqual(out4b.items.length, 10, 'ব্যর্থ রানে আগের তালিকা মুছে গেছে: ' + out4b.items.length);
  assert(out4b.stale === true, 'এই রানে তালিকা অসম্পূর্ণ — তা চিহ্নিত হয়নি');
  assert(out4b.errors.some(e => /আগের তালিকা/.test(e)), 'আগের তালিকা রাখার কারণ লেখা হয়নি: ' + out4b.errors.join(' · '));

  /* ---- ৫) উৎসের নিজের আইডি: ঠিকানা বদলালেও একই লেখা দুইবার নয় ---- */
  const { sourceId } = require(path.join(root, 'tools', 'source-id.cjs'));
  assert.strictEqual(sourceId('https://at-tahreek.com/article_details/922193'), 'a922193');
  assert.strictEqual(sourceId('https://ikhlasbd.com/article_details/11619'), 'a11619');
  /* al-itisam serves one piece at both /article_details/N and
     /view_question_answer/N — the same number is the same article. Two prefixes
     made the catalogue's question link and the stored article link look like
     two articles, so the card resolved to nothing. build-stats.cjs has always
     counted them as one ('a'+num), which is what the 26,472 distinct figure
     assumes. */
  assert.strictEqual(sourceId('https://al-itisam.com/view_question_answer/4641'), 'a4641');
  assert.strictEqual(
    sourceId('https://al-itisam.com/view_question_answer/4641'),
    sourceId('https://al-itisam.com/article_details/4641'),
    'al-itisam-এর প্রশ্ন ও লেখার ঠিকানা একই লেখা হিসেবে চেনা যায় না');
  assert.strictEqual(
    sourceId('https://www.response-to-anti-islam.com/show/%E0%A6%B9%E0%A6%BE%E0%A6%A6%E0%A6%BF%E0%A6%B8--/409'),
    sourceId('https://www.response-to-anti-islam.com/bn/posts/409/%E0%A6%B9%E0%A6%BE%E0%A6%A6%E0%A6%BF%E0%A6%B8--'),
    'ra-এর পুরোনো ও নতুন ঠিকানা একই লেখা হিসেবে চেনা যায় না');
  assert.strictEqual(sourceId('https://islamicauthors.com/article/Tulnamulok'), sourceId('https://islamicauthors.com/article/tulnamulok'));
  assert.strictEqual(sourceId('https://www.frommuslims.com/some-post/'), '', 'আইডি ছাড়া সাইটে ভুয়া আইডি বানানো উচিত নয়');

  /* ra-এর নতুন ঠিকানা পুরোনো ধাঁচে ফেরানো হয়, যাতে key না বদলায় */
  const { addrOf } = require(path.join(root, 'tools', 'source-id.cjs'));
  assert.strictEqual(
    addrOf('https://www.response-to-anti-islam.com/bn/posts/409/%E0%A6%B9%E0%A6%A6%E0%A6%BF%E0%A6%B8--/?utm=x'),
    'https://www.response-to-anti-islam.com/show/হদিস--/409');
  assert.strictEqual(addrOf('https://at-tahreek.com/article_details/922193?x=1'), 'https://at-tahreek.com/article_details/922193');

  /* ---- ৬) import-texts.cjs সেই তালিকা পড়তে পারে ---- */
  const imp = fs.readFileSync(path.join(root, 'tools', 'import-texts.cjs'), 'utf8');
  assert(/function discoveredRows\(\)/.test(imp), 'import-texts.cjs-এ discoveredRows নেই');
  assert(/REQ\.set==='discovered'/.test(imp) && /\.\.\.found/.test(imp), 'discovered তালিকা সারিতে যোগ হয়নি');
  assert(/haveIds\(OUT\)/.test(imp) && /sourceId\(r\[2\]\)/.test(imp), 'ঠিকানা বদলানো লেখা ছাঁকা হয় না');
  assert(/\.\.\.found\]/.test(imp) && /for\(const r of\[\.\.\.builtinRows\(\),\.\.\.catalogRows\(\),\.\.\.found\]\)/.test(imp), 'WANT তালিকায় discovered যোগ হয়নি');
  assert(!/const rows=REQ\.set==='all'\?\[\.\.\.builtinRows\(\),\.\.\.catalogRows\(\)\]/.test(imp), 'পুরোনো সারি-নিয়ম রয়ে গেছে');

  console.log('discover: সাইটম্যাপ, সংখ্যা/বিভাগ, পাতা-ধরে-পাতা তালিকা ও শিরোনাম নেওয়া যাচাই হলো');
})().catch(e => { console.error(e); process.exit(1); });
