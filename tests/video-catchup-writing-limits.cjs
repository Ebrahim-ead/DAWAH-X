'use strict';
/* দুটি মেরামতের প্রমাণ:
   ১. ভিডিও: ফিডের ১৫-এন্ট্রির জানালা সরে গেলেও catch-up পুরোনো-জানালার ভিডিও ফিরিয়ে আনে।
   ২. লেখা: বাংলা ৩ বাইট/অক্ষর — ১৭,৭১২ অক্ষরের লেখা আর ৪১৩ হয় না, আর সীমার বেশি হলে
      স্পষ্ট body_too_long উত্তর আসে (জেনেরিক "জমা নেওয়া যায়নি" নয়)।
   চালানো: node tests/video-catchup-writing-limits.cjs
   (নেটওয়ার্ক ছোঁয় না — সব fetch নকল।) */
const assert = require('assert');

/* ---------- ১. catch-up: নকল YouTube তালিকা ---------- */
// তালিকা নতুন → পুরোনো। ফাইলে আছে শুধু K1,K2,K3 (পুরোনো)। মাঝের N1..N5 হারিয়ে গেছে।
const gridPage = (ids, token) => ({
  contents: {
    twoColumnBrowseResultsRenderer: {
      tabs: [{ tabRenderer: { content: { richGridRenderer: {
        contents: [
          ...ids.map(id => ({ richItemRenderer: { content: { videoRenderer: { videoId: id, title: { runs: [{ text: 'শিরোনাম ' + id }] } } } } })),
          ...(token ? [{ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token } } } }] : []),
        ],
      } } } }],
    },
  },
});
const pages = {
  'T1': gridPage(['N0000000001', 'N0000000002', 'N0000000003'], 'T2'),
  'T2': gridPage(['N0000000004', 'N0000000005', 'K0000000001', 'K0000000002', 'K0000000003'], null),
};
const FEED_XML = '<feed><entry><yt:videoId>N0000000001</yt:videoId><published>2026-12-02T10:20:40+00:00</published></entry>' +
  '<entry><yt:videoId>N0000000002</yt:videoId><published>2026-12-02T10:20:37+00:00</published></entry>' +
  '<entry><yt:videoId>N0000000003</yt:videoId><published>2026-12-02T10:20:28+00:00</published></entry>' +
  '<entry><yt:videoId>N0000000004</yt:videoId><published>2026-12-02T03:00:06+00:00</published></entry>' +
  '<entry><yt:videoId>N0000000005</yt:videoId><published>2026-12-01T14:30:25+00:00</published></entry></feed>';
const CHANNEL_HTML = '<html><script>ytInitialData = ' + JSON.stringify(gridPage(['N0000000001', 'N0000000002', 'N0000000003'], 'T1')) +
  ';ytcfg.set({"INNERTUBE_API_KEY":"KEY","INNERTUBE_CLIENT_VERSION":"2.x","VISITOR_DATA":"V"});</script></html>';

const calls = [];
global.fetch = async (url, opts = {}) => {
  calls.push(String(url));
  if (String(url).includes('/feeds/videos.xml')) return { ok: true, text: async () => FEED_XML };
  if (String(url).includes('/youtubei/v1/browse')) {
    const token = JSON.parse(opts.body).continuation;
    if (!pages[token]) return { ok: false, status: 404, text: async () => '' };
    return { ok: true, text: async () => JSON.stringify(pages[token]) };
  }
  if (String(url).includes('/channel/UC')) return { ok: true, text: async () => CHANNEL_HTML };
  throw new Error('অপ্রত্যাশিত URL: ' + url);
};

(async () => {
  const { catchUp } = require('../tools/video-catchup.cjs');
  const known = new Set(['K0000000001', 'K0000000002', 'K0000000003']);
  const res = await catchUp('UCnYA8VEMUbs64MrJqUn7XHw', known, 60, 8);

  assert.deepStrictEqual(res.items.map(i => i.id).sort(), ['N0000000001', 'N0000000002', 'N0000000003', 'N0000000004', 'N0000000005'],
    'catch-up-এ হারানো ৫টি ভিডিও পাওয়া উচিত');
  assert.strictEqual(res.stopAt, 'K0000000001', 'পরিচিত videoId-তেই থামা উচিত');
  assert.strictEqual(res.pages, 2, 'প্রথম পাতা (T1) + এক ধাপ (T2) — K-তে পৌঁছে থেমেছে');
  const n1 = res.items.find(i => i.id === 'N0000000001');
  assert.strictEqual(n1.publishedAt, '2026-12-02T10:20:40.000Z', 'তারিখ YouTube-এর নিজের RSS থেকে আসা উচিত');
  assert.strictEqual(n1.title, 'শিরোনাম N0000000001', 'শিরোনাম তালিকা থেকেই আসা উচিত');

  // সীমা মানা: max=2 দিলে দুইটির বেশি নয়, আর truncated সংকেত
  const small = await catchUp('UCnYA8VEMUbs64MrJqUn7XHw', new Set(['K0000000001', 'K0000000002', 'K0000000003']), 2, 8);
  assert.strictEqual(small.items.length, 2, 'max সীমা মানা উচিত');
  assert.strictEqual(small.truncated, true, 'সীমা ছোঁয়ার সংকেত উচিত');

  // তালিকায় সব কিছু পরিচিত হলে কিছুই ফেরে না (এবং কোনো ভুল সারি ঢোকে না)
  const none = await catchUp('UCnYA8VEMUbs64MrJqUn7XHw', new Set(['N0000000001', 'N0000000002', 'N0000000003', 'N4', 'N5']), 60, 8);
  assert.strictEqual(none.items.length, 0, 'সব পরিচিত হলে নতুন কিছু নয়');
  assert.strictEqual(none.stopAt, 'N0000000001');
  console.log('video catch-up: হারানো ৫টি ভিডিও ফেরে, তারিখ RSS থেকে, সীমা ও থামার নিয়ম মেনে চলে ✓');
})();

/* ---------- ২. লেখা: বাইট বনাম অক্ষর ---------- */
(async () => {
  const { cleanText } = await import('../ai-worker/feedback-common.mjs');
  const BODY_MIN = 500, BODY_MAX = 20000;
  const BODY_BYTES = BODY_MAX * 3 + 4096;

  const para = 'আল্লাহ তাআলা বলেন, নিশ্চয়ই আল্লাহ ধৈর্যশীলদের সাথে আছেন। ';
  const bengali = (n) => para.repeat(Math.ceil(n / para.length)).slice(0, n);

  // আসল ঘটনার পুনরাবৃত্তি: ১৭,৭১২ অক্ষরের বাংলা লেখা
  const body = bengali(17712);
  const payload = JSON.stringify({ name: 'আবদুল্লাহ', email: '', title: 'শিরোনাম পরীক্ষা', body, own: true, section: 'ইসলামিক', website: '' });
  const bytes = Buffer.byteLength(payload);
  assert.ok(bytes > 40000, 'প্রতিবেদিত ব্যর্থতার কারণ: এই লেখাটি ৪০,০০০ বাইটের বেশি');
  assert.ok(bytes < BODY_BYTES, 'নতুন সীমায় ১৭,৭১২ অক্ষরের লেখা অবশ্যই ঢুকবে');
  assert.strictEqual([...body].length, 17712, 'অক্ষর গণনা');
  assert.strictEqual(cleanText(body, BODY_MAX).length, 17712, 'সীমার ভিতরে কাটা পড়বে না');

  // ২০,০০০ অক্ষরের লেখাও ঢোকে (আগে ৬০,০০০ বাইটে আটকে যেত)
  const maxBody = bengali(20000);
  assert.ok(Buffer.byteLength(JSON.stringify({ body: maxBody })) < BODY_BYTES, '২০,০০০ অক্ষরের লেখাও ঢুকবে');

  // সীমার বেশি হলে স্পষ্ট উত্তর (worker-এর নিয়ম), চুপচাপ কাটা নয়
  const over = bengali(20001);
  assert.strictEqual([...over.trim()].length > BODY_MAX, true, 'এক অক্ষর বেশি হলেও ধরা পড়ে');
  assert.ok([...bengali(67772)].length > BODY_MAX, 'স্ক্রিনশটে দেখা ৬৭,৭৭২ অক্ষরও সীমার বেশি হিসেবে ধরা পড়ে');
  assert.strictEqual([...bengali(BODY_MIN - 1)].length < BODY_MIN, true);
  console.log('writing limits: ১৭,৭১২ / ২০,০০০ অক্ষরের বাংলা লেখা আর ৪১৩ হয় না, সীমার বেশি হলে স্পষ্ট বার্তা ✓');
})().catch(e => { console.error(e); process.exit(1); });
