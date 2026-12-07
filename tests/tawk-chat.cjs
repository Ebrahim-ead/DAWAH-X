'use strict';
// tawk.to চ্যাট — tawk.to-র নিজের ভাসমান বাটন, আর সাইটের নিজের কোনো বাটন নেই।
//
// যেটা পিন করা আছে:
//   1. সাইটে ours কোনো চ্যাট বাটন/স্টাইল নেই — ছবিতে যে গোল বাটনটি দেখা যাচ্ছে সেটাই
//      tawk.to-র, তাই সেটি ছাড়া সাইটে দ্বিতীয় কিছু নেই।
//   2. একবারই embed লোড হয়, async, মালিকের property/widget দিয়ে।
//   3. চ্যাট অ্যাডমিন প্যানেলে যায় না (ওই পাতা app.js লোড করে না)।
//   4. স্ক্রিপ্ট না এলে একটা সরল বাক্য, আর বাকি সাইট অটুট।
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const chat = read('tawk-chat.js');
const app = read('app.js');
const sw = read('sw.js');

// --- 1. only tawk.to's own bubble ------------------------------------------
assert(!fs.existsSync(path.join(root, 'tawk-chat.css')), 'the site\'s own chat button stylesheet is gone');
assert(!/dxc-trigger|dxc-label|dxc-note/.test(chat), 'no button of ours is drawn');
assert(!/hideWidget/.test(chat), 'tawk.to\'s own bubble is not hidden — it is the button the owner wants');
assert(/PROPERTY = '6b13105ce2258aa1a44594eb'/.test(chat) && /WIDGET = '1k917frbb'/.test(chat),
  'the owner\'s property and widget are the ones loaded');
assert(/script\.async = true/.test(chat), 'the embed is async, so the page never waits for it');
assert(/requestIdleCallback/.test(chat) && /addEventListener\('load', schedule/.test(chat),
  'the embed waits for the page to go quiet instead of competing with the first paint');
assert(/data-tawk-open/.test(chat), 'and a click on our own chat button loads it at once');
assert(!/tawk-chat\.css/.test(sw), 'and nothing caches a stylesheet that no longer exists');

// --- 2. one embed per page --------------------------------------------------
(async () => {
  const { JSDOM } = (() => { try { return require('jsdom'); } catch (_) { return {}; } })();
  if (!JSDOM) {
    console.log('tawk chat: contracts hold (jsdom is not installed here; the reader job loads the widget)');
    return;
  }

  const dom = new JSDOM('<!doctype html><html><head><title>DAWAH X</title></head><body><button data-tawk-open type="button">চ্যাট</button></body></html>',
    { url: 'https://example.test/DAWAH-X/index.html', runScripts: 'outside-only' });
  const w = dom.window;
  const idle = [];
  w.requestIdleCallback = (callback) => { idle.push(callback); return idle.length; };
  w.eval(chat);
  w.eval(chat);                 // a second copy (two app.js on one page) must be a no-op
  const embeds = () => [...w.document.querySelectorAll('script')].filter((one) => /embed\.tawk\.to/.test(one.src));
  // nothing is fetched while the reader is still looking at the first paint
  assert.equal(embeds().length, 0, 'the embed is not requested during the first paint');
  await new Promise((r) => setTimeout(r, 30));   // jsdom finishes parsing its own document
  // a quiet moment, or the reader asking for chat — either one loads it
  assert(idle.length >= 1, 'the loader waits for an idle moment');
  idle[0]();
  assert.equal(embeds().length, 1, 'one embed, however many times the loader runs');
  assert.equal(embeds()[0].src, 'https://embed.tawk.to/6b13105ce2258aa1a44594eb/1k917frbb');
  assert.equal(embeds()[0].async, true);
  assert.equal(typeof w.Tawk_API.setTitle, 'function', 'tawk.to may not rename the tab');

  // the tab keeps the page's own name when tawk.to tries to write its counter
  w.Tawk_API.setTitle('1 new message');
  w.document.title = '1 নতুন মেসেজ';
  await new Promise((r) => setTimeout(r, 20));
  assert.notEqual(w.document.title, '1 নতুন মেসেজ', 'the counter never replaces the page title');
  dom.window.close();

  // and a click on our own button loads it immediately, before any idle callback
  const eager = new JSDOM('<!doctype html><html><head></head><body><button data-tawk-open type="button">চ্যাট</button></body></html>',
    { url: 'https://example.test/DAWAH-X/index.html', runScripts: 'outside-only' });
  const e = eager.window;
  e.requestIdleCallback = () => 0;
  e.eval(chat);
  e.document.querySelector('[data-tawk-open]').click();
  assert([...e.document.querySelectorAll('script')].some((one) => /embed\.tawk\.to/.test(one.src)),
    'the reader who asks for chat does not wait for the idle callback');
  eager.window.close();

  // --- 3. app.js is what loads it, beside the assistant --------------------
  const page = new JSDOM(read('index.html'),
    { url: 'https://example.test/DAWAH-X/index.html', runScripts: 'outside-only' });
  const p = page.window;
  const added = [];
  const append = p.Element.prototype.appendChild;
  p.Element.prototype.appendChild = function (node) {
    if (node.tagName === 'SCRIPT') added.push(node.src);
    return append.call(this, node);
  };
  p.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
  p.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  p.scrollTo = () => {};
  Object.defineProperty(p.document, 'currentScript', { value: { src: 'https://example.test/DAWAH-X/app.js' } });
  // The assistant's button is not on the critical path any more: it is attached
  // after `load` (or idle), so the test fires that event instead of sleeping.
  p.requestIdleCallback = (fn) => setTimeout(fn, 0);
  p.eval(app);
  p.dispatchEvent(new p.Event('load'));
  await new Promise((r) => setTimeout(r, 60));
  assert(added.some((one) => /assistant\.js$/.test(one)), 'the assistant is still loaded, just not during the first paint');
  assert(added.some((one) => /tawk-chat\.js$/.test(one)), 'and the chat loader sits beside it');
  page.window.close();

  // --- 4. the console stays chat-free -------------------------------------
  assert(!/tawk/i.test(read('admin.html')), 'admin.html carries no chat');

  console.log('tawk chat: tawk.to\'s own bubble, one async embed loaded when the page is quiet or the reader asks, the tab keeps its own title, and the console stays chat-free');
})().catch((error) => { console.error(error); process.exit(1); });
