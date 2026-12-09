'use strict';
// The owner's report: «এটা অনেক ল্যাগ করছে। ওয়েবসাইট যেন স্মুথ ভাবে চলে।»
//
// Nothing here changes how the site looks. Every rule below removes work the
// browser was doing over and over — on the very first visit, or on every frame
// while the reader scrolls. Measured on this machine before the change:
//   • the video page spent ~800 ms classifying 13,898 titles with 19 unicode
//     regular expressions (19 regexes × 13,898 titles, 115 hits each) — the page
//     was frozen while it did that, on top of parsing a 3720 KB catalogue;
//   • the first visit downloaded a 5.5 MB offline precache (the 1.3 MB Quran
//     text, the 440 KB hadith index, 108 surah shards) beside the home picture;
//   • `read.html` and `features.js` re-read the whole article's text and wrote
//     localStorage on every scrolled frame;
//   • the «উপরে যান» ring was repainted on every scrolled pixel, and the hero's
//     background moved with the pointer under a transition.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

// --- 1. the video topic classifier: a Set lookup, not 19 regexes ------------
const gallery = read('youtube-gallery.js');
assert(!/vtRules=VIDEO_TOPICS\.map\([\s\S]{0,200}new RegExp/.test(gallery),
  'the topic classifier no longer builds a regular expression per topic');
assert(/const vtRules=VIDEO_TOPICS\.map\([\s\S]{0,300}exact\.add\(word\)/.test(gallery),
  'topic words are kept in a Set');
assert(/const VT_SUFFIXES=\[/.test(gallery) && /endsWith\(suffix\)/.test(gallery),
  'the Bengali endings are stripped from the title word instead of being matched');
assert(/startsWith\(stem\)/.test(gallery), 'prefix rules («নামাজ*») still match by prefix');

// The classifier must answer exactly what it answered before on the real
// catalogue. This runs the file's own code over every published title.
const s0 = gallery.indexOf('const VIDEO_TOPICS=['), s1 = gallery.indexOf('\n  ];', s0) + 5;
assert(s0 > 0 && s1 > s0, 'the topic table is where this test looks for it');
const VIDEO_TOPICS = new Function('return ' + gallery.slice(s0, s1).replace('const VIDEO_TOPICS=', ''))();
const SUFFIX = '(?:ের|র|ে|য়|তে|কে|টি|টা|ও|ই|য়ে|য়ের|দের|গুলো|সমূহ|টাই|টিও)?';
const esc = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const before = VIDEO_TOPICS.map(([label, words]) => ({
  label,
  re: new RegExp(' (?:' + words.split(/\s+/).filter(Boolean).map((word) =>
    word.endsWith('*') ? esc(word.slice(0, -1).toLowerCase()) + '[^ ]*' : esc(word.toLowerCase()) + SUFFIX).join('|') + ')(?= )', 'u'),
}));
const vtFold = (t) => ' ' + String(t || '').normalize('NFC').toLowerCase().replace(/[\u200c\u200d]/g, '')
  .replace(/[।,!?|()\[\]{}:;"“”…┇•·\/\\#*~=+<>—–_.]+/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
const b0 = gallery.indexOf('  const vtRules=VIDEO_TOPICS.map');
const b1 = gallery.indexOf('  let topic=topicState;');
assert(b0 > 0 && b1 > b0, 'the classifier body is where this test looks for it');
const videoTopics = new Function('VIDEO_TOPICS', 'vtFold', 'VT_SUFFIX',
  gallery.slice(b0, b1) + '\n return videoTopics;')(VIDEO_TOPICS, vtFold, SUFFIX);
const catalogue = JSON.parse(read('youtube-videos.json'));
let different = 0;
for (const video of catalogue) {
  const folded = vtFold(video.title);
  const known = before.filter((rule) => rule.re.test(folded)).map((rule) => rule.label);
  const now = videoTopics(video);
  if (JSON.stringify(known) !== JSON.stringify(now)) different++;
}
assert.equal(different, 0, 'every one of the ' + catalogue.length + ' titles lands in the same topics as before');
if (process.env.SMOOTH_BENCH) {
  let t = process.hrtime.bigint();
  for (const video of catalogue) videoTopics(video);
  const fast = Number(process.hrtime.bigint() - t) / 1e6;
  console.log('classify ' + catalogue.length + ' titles: ' + fast.toFixed(1) + ' ms');
}

// --- 2. the first visit is not a 5 MB download ------------------------------
const sw = read('sw.js');
const pre = (sw.match(/const PRECACHE=\[([\s\S]*?)\];/) || [])[1] || '';
const files = [...pre.matchAll(/'([^']+)'/g)].map((m) => m[1]);
const bytes = files.reduce((sum, name) => sum + (fs.existsSync(path.join(root, name)) ? fs.statSync(path.join(root, name)).size : 0), 0);
assert(bytes < 3.2e6, 'the offline shell stays under 3.2 MB (was 5.5 MB), now ' + (bytes / 1e6).toFixed(2) + ' MB');
for (const heavy of ['quran.html', 'hadith.html']) {
  assert(!files.includes(heavy), heavy + ' is cached on its own first open, not downloaded on spec');
}
assert(!files.some((name) => /^scripture-quran-data\.js$|^scripture-hadith-index\.js$/.test(name)),
  'the Quran text and the hadith index do not ride along with every visit');
/* The console used to be installed with the shell. Measured: 13 files, 622 KB raw
   / 161 KB gzipped — 15% of the first-visit payload for a page only the owner can
   open. It is cached on its own first open now, so it is offline from visit two,
   and the shell it no longer occupies is only reachable by the owner. */
assert(!files.includes('admin.html'), 'the owner console is cached on its own first open, not on spec');
assert(files.includes('admin.webmanifest'), 'but its manifest rides along, so it can be installed offline');
assert(files.includes('style.css') && files.includes('app.js') && files.includes('index.html'),
  'the shell still holds the page, its styles and its scripts');
/* A cached page is instant, but only inside the hour the pages' Cache-Control
   promises. Before this, a page kept in the cache was served forever, so a phone
   could run yesterday's HTML against today's stylesheet — the same "it feels
   broken / it feels slow" family as the rest of this file. This runs the real
   worker in a bare context: fresh copy wins, old copy loses to the network. */
const vm = require('node:vm');
const swRun = async (ageMs) => {
  const listeners = {};
  const cached = { headers: { get: () => (ageMs === null ? null : String(Date.now() - ageMs)) } };
  const ctx = {
    self: { addEventListener: (type, cb) => { listeners[type] = cb; }, skipWaiting() {}, clients: { claim() {} },
      registration: { scope: 'https://example.test/' }, location: { origin: 'https://example.test' } },
    caches: { open: async () => ({ put: async () => {}, match: async () => cached, keys: async () => [] }),
      keys: async () => [], delete: async () => {} },
    Request: class { constructor(url) { this.url = url; this.method = 'GET'; this.mode = 'navigate'; this.headers = { has: () => false }; } },
    fetch: async () => { const r = { ok: true, type: 'basic', status: 200, headers: { get: () => null }, body: 'NETWORK', clone() { return r; } }; return r; },
    Response: class { constructor(body, init) { this.body = body; this.headers = new ctx.Headers(); this.ok = true; } },
    Headers: class { constructor() { this.m = {}; } set(k, v) { this.m[k] = v; } get(k) { return this.m[k] || null; } forEach(cb) { for (const k of Object.keys(this.m)) cb(this.m[k], k); } },
    setTimeout, clearTimeout, Promise, Set, Map, URL, Date, console,
  };
  vm.runInNewContext(sw, ctx);
  let responded = null;
  listeners.fetch({ request: new ctx.Request('https://example.test/DAWAH-X/index.html'), waitUntil() {}, respondWith(p) { responded = p; } });
  return (await responded) === cached ? 'cache' : 'network';
};
/* (the waits run at the end of the file, so the rest of the checks stay synchronous) */
assert(/const PAGE_FRESH=60\*60\*1000;/.test(sw), 'the freshness window is stated once, in minutes');
// Run time caching still promises the readers offline: sw.js stores every
// successful same-origin response it serves.
assert(/event\.waitUntil\(store\(name,request,res\.clone\(\)\)\)/.test(sw),
  'a page fetched at run time is kept for offline use');
// The list is generated, so it cannot drift back by hand.
assert(fs.existsSync(path.join(root, 'tools/build-sw-precache.cjs')), 'the precache list has a generator');

// --- 3. scrolling does no bookkeeping --------------------------------------
const effects = read('effects.js');
assert(/if\(pct!==lastPct\)/.test(effects), 'the progress ring is written only when its percentage changes');
assert(/if\(visible!==lastVisible\)/.test(effects), 'the back-to-top button is toggled only when it changes');
assert(/const setAway=value=>\{if\(value!==isAway\)/.test(effects), 'the header class is written only when it changes');
assert(!/hero-shift/.test(effects) && !/cursor-light'\)/.test(effects),
  'no pointer-move handler writes to the page any more');
const app = read('app.js');
assert(!/requestAnimationFrame\(\(\)=>\{queued=0;saveNow\(\)\}\)/.test(app),
  'the reading position is no longer saved on every scrolled frame');
assert(/timer=setTimeout\(later,400\)/.test(app), 'the reading position is saved once the reader stops');
assert(/const saveNow=\(\)=>\{/.test(app) && /const later=\(\)=>\{timer=0;saveNow\(\)\}/.test(app),
  'the save function it calls still exists (a browser run caught it missing once)');
assert(/const text=readBody\.innerText\|\|readBody\.textContent\|\|'';/.test(app),
  'the reading position never trusts a browser-only property (jsdom has no innerText)');
/* Every function a scroll or load handler names must be defined in the same file:
   the first version of this change called a `saveNow` it had just deleted, and
   only the real-browser job noticed. This reads the file, not a string match. */
const called = [...app.matchAll(/(?:setTimeout|requestIdleCallback)\(\s*([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
const undefinedCalls = [...new Set(called)].filter((name) =>
  !new RegExp('(?:const|let|var|function)\\s+' + name + '\\b').test(app));
assert.deepEqual(undefinedCalls, [], 'every callback named to a timer is defined: ' + undefinedCalls.join(', '));
const features = read('features.js');
assert(!/requestAnimationFrame\(update\)\}/.test(features), 'reading progress is not computed per frame');
assert(/scrollTimer=setTimeout/.test(features), 'reading progress is computed after the scroll settles');
assert(/pagehide',update/.test(features), 'leaving the page still records the progress');
// The clocks stop while the tab is in the background.
assert(/if\(document\.hidden\)return/.test(effects), 'the site clock stops in a background tab');
const scripture = read('scripture-app.js');
assert(/var clockFormat = null/.test(scripture) && /clockFormat\.format\(new Date\(\)\)/.test(scripture),
  'the reader clock builds one formatter instead of one per second');
assert(/function tick\(\) \{\s*\n\s*if \(document\.hidden\) return;/.test(scripture),
  'the reader clock stops in a background tab');

// --- 4. off-screen rows are skipped, with an honest size hint --------------
const css = read('style.css');
assert(/footer\{content-visibility:auto;contain-intrinsic-size:auto 900px\}/.test(css),
  'the footer reserves its real height instead of 600px, so the page does not jump');
assert(/\.guidance-card,\.discover-card,\.scripture-card,\.prayer-card,\.video-card,\.lrow,\.qcard,\.ccard\{\s*content-visibility:auto/.test(css),
  'long card rows skip layout and paint until they are near the screen');
assert(/@media\(prefers-reduced-motion:reduce\)\{[\s\S]{0,220}content-visibility:visible/.test(css),
  '«চলাচল কম» turns the skipping off');
assert(/\.hero\{background-position:right center\}/.test(css), 'the hero picture no longer slides with the pointer');
assert(/contain:paint\}/.test(css), 'the pointer sheen stays inside the card it belongs to');

// --- 5. the assistant button is not on the critical path -------------------
assert(/const idle=\(\)=>\{if\('requestIdleCallback' in window\)requestIdleCallback\(attach,/.test(app),
  'the assistant script is attached after load, on idle');
assert(/addEventListener\('load',idle,\{once:true\}\)/.test(app), 'it is still loaded by itself');

// --- 6. one preload per script --------------------------------------------
const home = read('index.html');
assert(!/rel="preload" as="script" href="effects\.js"/.test(home),
  'effects.js is not both preloaded and deferred (one reference per file)');

(async () => {
  try {
    assert.equal(await swRun(5 * 60 * 1000), 'cache', 'a page inside the hour is served without waiting');
    assert.equal(await swRun(3 * 60 * 60 * 1000), 'network', 'an older page asks the network first');
    assert.equal(await swRun(null), 'cache', 'a copy from an older worker has no stamp and is still shown');
  } catch (error) {
    console.error('page freshness: ' + error.message);
    process.exitCode = 1;
    return;
  }
  console.log('performance: topics are a Set lookup (identical on every title), the first visit is '
    + (bytes / 1e6).toFixed(2) + ' MB instead of 5.5 MB, scrolling writes nothing per frame, '
    + 'and a cached page goes stale after an hour');
})();
