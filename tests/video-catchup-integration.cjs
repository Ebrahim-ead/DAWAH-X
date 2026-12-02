'use strict';
/* আসল ত্রুটির পুনরাবৃত্তি: চ্যানেলের নতুন ভিডিওগুলো ফিডের ১৫-এন্ট্রির জানালা থেকে সরে গেছে,
   শুধু পুরোনো ভিডিওগুলো ফিডে আছে। update-videos.cjs-কে সেটাই দেখানো হয় — তাকে catch-up
   ডাকতে হবে এবং হারানো ভিডিওগুলো youtube-videos.json-এ লিখতে হবে।
   চালানো: node tests/video-catchup-integration.cjs  (নেটওয়ার্ক ছোঁয় না) */
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawahx-catchup-'));
const tools = path.join(dir, 'tools'), fixtures = path.join(dir, 'fixtures');
fs.mkdirSync(tools); fs.mkdirSync(fixtures);
const write = (p, data) => fs.writeFileSync(path.join(dir, p), typeof data === 'string' ? data : JSON.stringify(data));
const CHANNEL = 'UC' + 'a'.repeat(22);
const STORED_ID = 'StoredOldV1';           // ফাইলে আছে, ফিডেও আছে — কিন্তু পুরোনো
const LOST = ['LostVideo01', 'LostVideo02', 'LostVideo03']; // ফিড থেকে সরে গেছে
try {
  for (const name of ['update-videos.cjs', 'video-catchup.cjs', 'video-blocklist.cjs']) {
    fs.copyFileSync(path.join(__dirname, '../tools', name), path.join(tools, name));
  }
  write('tools/video-blocklist.json', { v: 1, ids: [] });
  write('tools/video-channels.json', { addSince: '2020-01-01T00:00:00Z', channels: [{ title: 'DAWAH X', channelId: CHANNEL }] });
  // ফাইলের সবচেয়ে নতুন ভিডিও ২০২৬-১১-২৮ — STALE-এর অনেক আগে
  const videos = Array.from({ length: 1000 }, (_, i) => ({ id: String(i).padStart(11, '0'), title: 'পুরোনো', channelTitle: 'DAWAH X', publishedAt: '2026-01-01T00:00:00Z' }));
  videos[0] = { id: STORED_ID, title: 'সংরক্ষিত পুরোনো', channelTitle: 'DAWAH X', publishedAt: '2026-11-28T00:00:00Z' };
  write('youtube-videos.json', videos);
  write('stats.json', { videos: 1000 });

  // ফিডে সবচেয়ে নতুন এন্ট্রি ২০২৬-১১-২৯, কিন্তু তালিকার সর্বশেষ ২০২৬-১১-২৮ থেকে ২০ ঘণ্টাও দূরে নয়;
  // আসল ঘটনার মতো: ফিডে নতুন কিছু আছে (03:00Z), তালিকা ~২০ ঘণ্টা পিছিয়ে — মাঝের তিনটি সরে গেছে।
  const entry = (id, title, at) => `<entry><yt:videoId>${id}</yt:videoId><yt:channelId>${CHANNEL}</yt:channelId><title>${title}</title><published>${at}</published></entry>`;
  const feedUrl = 'https://www.youtube.com/feeds/videos.xml?channel_id=' + CHANNEL;
  fs.writeFileSync(path.join(fixtures, encodeURIComponent(feedUrl)),
    '<feed>' + entry('FreshFeed01', 'ফিডের নতুন', '2026-11-29T20:00:00Z') + entry(STORED_ID, 'সংরক্ষিত পুরোনো', '2026-11-28T00:00:00Z') + '</feed>');

  // "/videos" তালিকা: নতুন তিনটি আগে, তারপর পরিচিত পুরোনোটি → ওখানেই থামা উচিত
  const grid = (rows, token) => ({
    contents: { tabRenderer: { content: { richGridRenderer: { contents: [
      ...rows.map(r => ({ richItemRenderer: { content: { videoRenderer: { videoId: r.id, title: { runs: [{ text: r.title }] } } } } })),
      ...(token ? [{ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token } } } }] : []),
    ] } } } },
  });
  const channelHtml = '<html><script>ytInitialData = ' + JSON.stringify(grid(LOST.map((id, i) => ({ id, title: 'হারানো ' + (i + 1) })), 'TOK1')) +
    ';ytcfg.set({"INNERTUBE_API_KEY":"K","INNERTUBE_CLIENT_VERSION":"2.x","VISITOR_DATA":"V"});</script></html>';
  const channelUrl = 'https://www.youtube.com/channel/' + CHANNEL + '/videos?hl=en&gl=US';
  fs.writeFileSync(path.join(fixtures, encodeURIComponent(channelUrl)), channelHtml);
  const browseUrl = 'https://www.youtube.com/youtubei/v1/browse';
  fs.writeFileSync(path.join(fixtures, encodeURIComponent(browseUrl)),
    JSON.stringify(grid([{ id: STORED_ID, title: 'সংরক্ষিত পুরোনো' }], null)));
  // তারিখের জন্য key-হীন প্রতিলিপি
  const lemnosUrl = 'https://yt.lemnoslife.com/noKey/videos?part=snippet&id=' + LOST.join(',');
  fs.writeFileSync(path.join(fixtures, encodeURIComponent(lemnosUrl)), JSON.stringify({ items: LOST.map(id => ({ id, snippet: { publishedAt: '2026-12-02T10:20:40Z' } })) }));

  const out = cp.execFileSync(process.execPath, [path.join(tools, 'update-videos.cjs')], { env: { ...process.env, VIDEO_FIXTURES: fixtures }, stdio: 'pipe' }).toString();
  assert(/catch-up চলছে/.test(out), 'জানালা সরে গেলে catch-up ডাকা উচিত:\n' + out);
  const got = JSON.parse(fs.readFileSync(path.join(dir, 'youtube-videos.json'), 'utf8'));
  for (const id of LOST) assert(got.some(v => v.id === id), 'হারানো ভিডিও ফাইলে যোগ হওয়া উচিত: ' + id);
  assert.equal(got.length, 1004, 'তিনটি হারানো + ফিডের একটি নতুন সারি');
  const row = got.find(v => v.id === LOST[0]);
  assert.equal(row.title, 'হারানো 1', 'শিরোনাম তালিকা থেকে');
  assert.equal(row.channelTitle, 'DAWAH X');
  assert.equal(row.publishedAt, '2026-12-02T10:20:40.000Z', 'তারিখ আসল সূত্র থেকে — বানানো নয়');
  assert(LOST.includes(got[0].id), 'নতুনগুলো তালিকার শুরুতে (তারিখ অনুযায়ী)');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'stats.json'), 'utf8')).videos, 1004);

  // দ্বিতীয় রান: কিছুই নতুন নয় — আবার যোগ হওয়া উচিত নয়, আর রান সবুজ/নীরব থাকবে
  const out2 = cp.execFileSync(process.execPath, [path.join(tools, 'update-videos.cjs')], { env: { ...process.env, VIDEO_FIXTURES: fixtures }, stdio: 'pipe' }).toString();
  const again = JSON.parse(fs.readFileSync(path.join(dir, 'youtube-videos.json'), 'utf8'));
  assert.equal(again.length, 1004, 'দ্বিতীয় রানে ডুপ্লিকেট নয়');
  assert(!/::error::/.test(out2), 'পিছিয়ে নেই, তাই ::error:: নয়:\n' + out2);
  assert(/সব চ্যানেলের তালিকা হালনাগাদ/.test(out2), 'দ্বিতীয় রানে ফাঁক নেই — আর ::error:: নয়');
  console.log('video catch-up integration: ফিড থেকে সরে যাওয়া ৩টি ভিডিও নিজে থেকেই ফাইলে ফেরে, ডুপ্লিকেট ছাড়া ✓');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
