'use strict';
/* tools/import-discover.cjs — উৎস তালিকা পড়ার নিয়ম যাচাই (আসল সাইট ছাড়া, সংরক্ষিত HTML দিয়ে)।
   সাইটগুলো স্যান্ডবক্স থেকে খোলে না, তাই এখানে তালিকা-পাতার কাঠামোর ছোট নমুনা দিয়ে দেখা হয়:
   সংখ্যা/বিভাগ-পাতার লেখা-লিংক, /bn/posts?page=N এর কার্ড, islamicauthors-এর /article?page=N। */
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const assert = require('assert');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'tools', 'import-discover.cjs'), 'utf8');

/* নেটওয়ার্ক ছাড়া চালানোর জন্য: fetch প্রতিস্থাপিত, deadlines বাড়ানো */
const pending = [];
async function run(fixtures, args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'disc-'));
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
    }
  };
  sandbox.__dirname = dir;
  sandbox.globalThis = sandbox;
  pending.push(vm.runInNewContext(src, sandbox, { filename: file }).catch(() => {}));
  return { dir, calls };
}

/* ---- ১) সংখ্যা + বিভাগ ধরে হাঁটা (at-tahreek ধাঁচ) ---- */
const issuePage = n => `<html><body><div class="issue">
  <a href="/article_details/92${n}1"><img alt="নতুন সংখ্যার প্রশ্নোত্তর ${n}"></a>
  <a href="/article_details/92${n}2">নতুন সংখ্যার প্রবন্ধ ${n}</a>
  <a href="/article_details/92${n}2">নতুন সংখ্যার প্রবন্ধ ${n}</a>
  <a href="/category_archive/3">ফিকহ</a>
</div></body></html>`;
const catPage = (id, title) => `<html><body><div><a href="/article_details/77${id}7">${title}</a></div></body></html>`;
const fixtures = {
  'https://at-tahreek.com/monthly_archive': `<html><body>
    <a href="/monthly_archive/363">সংখ্যা ৩৬৩</a><a href="/monthly_archive/364">সংখ্যা ৩৬৪</a>
    <a href="/monthly_archive">সকল সংখ্যা</a></body></html>`,
  'https://at-tahreek.com/category-list': `<html><body><a href="/category_archive/3">ফিকহ</a><a href="/category_archive/7">আকীদা</a></body></html>`,
  'https://at-tahreek.com/monthly_archive/363': issuePage(363),
  'https://at-tahreek.com/monthly_archive/364': issuePage(364),
  'https://at-tahreek.com/category_archive/3': catPage(3, 'বিভাগের পুরোনো লেখা'),
  'https://at-tahreek.com/category_archive/7': catPage(7, 'আকীদার লেখা')
};

(async () => {
  const { dir, calls } = await run(fixtures, ['at']);
  await pending.at(-1);
  const out = JSON.parse(fs.readFileSync(path.join(dir, 'discovered.json'), 'utf8'));
  const site = out.sites.at;
  assert(site, 'at সাইটের ফল নেই');
  assert.deepStrictEqual(site.counts.issues, 2, 'সংখ্যা দুটি পাওয়া যায়নি: ' + JSON.stringify(site.counts));
  assert.deepStrictEqual(site.counts.cats, 2, 'বিভাগ দুটি পাওয়া যায়নি');
  const urls = site.items.map(i => i.u).sort();
  assert.deepStrictEqual(urls, [
    'https://at-tahreek.com/article_details/7737',
    'https://at-tahreek.com/article_details/7777',
    'https://at-tahreek.com/article_details/923631',
    'https://at-tahreek.com/article_details/923632',
    'https://at-tahreek.com/article_details/923641',
    'https://at-tahreek.com/article_details/923642'
  ], 'তালিকার ঠিকানা মেলেনি: ' + JSON.stringify(urls));
  const q = site.items.find(i => i.u.endsWith('923631'));
  assert.strictEqual(q.t, 'নতুন সংখ্যার প্রশ্নোত্তর 363', 'ছবির alt থেকে শিরোনাম নেওয়া হয়নি');
  assert.strictEqual(site.items.filter(i => i.u.endsWith('923632')).length, 1, 'একই ঠিকানা দুইবার ঢুকেছে');
  assert(calls.some(u => u.endsWith('/monthly_archive/364')), 'শেষ সংখ্যার পাতা পড়া হয়নি');

  /* ---- ২) /bn/posts?page=N (response-to-anti-islam ধাঁচ) ---- */
  const card = (id, t) => `<article><a href="/show/${encodeURIComponent(t)}--/${id}">${t}</a><time datetime="2026-11-0${id % 9 + 1}"></time></article>`;
  const ra = {
    'https://www.response-to-anti-islam.com/bn/posts': `<html><body>${card(401, 'নারীর উত্তরাধিকার প্রসঙ্গে একটি দীর্ঘ শিরোনাম')}${card(402, 'হাদিস ও বিজ্ঞান প্রসঙ্গে আরেকটি শিরোনাম')}<a rel="next" href="?page=2">পরবর্তী</a></body></html>`,
    'https://www.response-to-anti-islam.com/bn/posts?page=2': `<html><body>${card(403, 'তৃতীয় পাতার একটি নতুন শিরোনাম')}</body></html>`
  };
  const r2 = await run(ra, ['ra']);
  await pending.at(-1);
  const out2 = JSON.parse(fs.readFileSync(path.join(r2.dir, 'discovered.json'), 'utf8')).sites.ra;
  assert.strictEqual(out2.items.length, 3, 'দুই পাতার লেখা একসাথে পাওয়া যায়নি: ' + out2.items.length);
  assert.strictEqual(out2.items[0].d, '2026-11-06', 'কার্ডের তারিখ নেওয়া হয়নি');
  /* শেষ পাতা: নতুন লেখা শূন্য — কিন্তু সব ঠিকানা ইতিমধ্যে পাওয়া, তাই সেটি সীমা নয় */
  assert.strictEqual(out2.errors.length, 0, 'শেষ পাতা (404) ভুল ধরায় ব্যর্থ দেখাচ্ছে: ' + out2.errors.join(' · '));
  assert.strictEqual(out2.counts.pages, 2, 'পাতা গণনা ভুল');
  assert(out2.errors.every(e => !/HTTP/.test(e)), 'অকারণে অনুরোধ ব্যর্থ: ' + out2.errors.join(' · '));

  /* ---- ৩) islamicauthors /article?page=N ---- */
  const ia = {
    'https://islamicauthors.com/article': `<html><body><a class="list-row" href="/article/tulnamulok"><span class="rank">০১</span> তুলনামূলক আলোচনা</a>
      <a class="page-link" href="/article?page=2">পরবর্তী</a></body></html>`,
    'https://islamicauthors.com/article?page=2': `<html><body><a class="list-row" href="/article/dwitiyo">০২ দ্বিতীয় লেখা</a></body></html>`
  };
  const r3 = await run(ia, ['ia']);
  await pending.at(-1);
  const out3 = JSON.parse(fs.readFileSync(path.join(r3.dir, 'discovered.json'), 'utf8')).sites.ia;
  assert.deepStrictEqual(out3.items.map(i => i.t).sort((a, b) => a.localeCompare(b, 'bn')), ['তুলনামূলক আলোচনা', 'দ্বিতীয় লেখা'], 'ক্রমিক নম্বর বাদ দেওয়া হয়নি: ' + JSON.stringify(out3.items.map(i => i.t)));
  assert.deepStrictEqual(out3.items.map(i => i.u).sort(), ['https://islamicauthors.com/article/dwitiyo', 'https://islamicauthors.com/article/tulnamulok'], 'লেখার ঠিকানা মেলেনি');

  /* ---- ৪) import-texts.cjs সেই তালিকা পড়তে পারে ---- */
  const imp = fs.readFileSync(path.join(root, 'tools', 'import-texts.cjs'), 'utf8');
  assert(/function discoveredRows\(\)/.test(imp), 'import-texts.cjs-এ discoveredRows নেই');
  assert(/REQ\.set==='discovered'/.test(imp) && /\.\.\.found/.test(imp), 'discovered তালিকা সারিতে যোগ হয়নি');
  assert(!/const rows=REQ\.set==='all'\?\[\.\.\.builtinRows\(\),\.\.\.catalogRows\(\)\]/.test(imp), 'পুরোনো সারি-নিয়ম রয়ে গেছে');

  console.log('discover: সংখ্যা/বিভাগ, পাতা-ধরে-পাতা তালিকা ও শিরোনাম নেওয়া যাচাই হলো');
})().catch(e => { console.error(e); process.exit(1); });
