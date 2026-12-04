'use strict';
// «কথা বলুন» — the tawk.to chat button.
//
// What this pins down, in the terms the owner asked for it:
//   1. No third-party code is fetched before the reader asks for it; the page the
//      reader lands on pays nothing for a chat they may never open.
//   2. When they do ask, exactly one tawk.to embed is loaded, with the owner's
//      property and widget, and the chat opens by itself.
//   3. tawk.to's own floating bubble stays hidden, so the site never shows two
//      chat buttons; the assistant's is on the left, this one on the right.
//   4. A blocked or slow embed leaves a plain sentence — never a button that
//      says «লোড হচ্ছে» forever — and the rest of the page untouched.
//   5. The console has no chat: admin.html does not load app.js, and the page is
//      not in the shell that pulls this file in.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const chat = read('tawk-chat.js');
const css = read('tawk-chat.css');
const app = read('app.js');
const admin = read('admin.html');

const EMBED = 'https://embed.tawk.to/6b13105ce2258aa1a44594eb/1k917frbb';
const flush = async () => { for (let i = 0; i < 12; i += 1) await new Promise((r) => setImmediate(r)); };

// --- 1. static contracts (no DOM needed) ------------------------------------
assert(/PROPERTY = '6b13105ce2258aa1a44594eb'/.test(chat) && /WIDGET = '1k917frbb'/.test(chat),
  'the owner\'s property and widget are the ones the button uses');
assert(/EMBED = 'https:\/\/embed\.tawk\.to\/' \+ PROPERTY \+ '\/' \+ WIDGET/.test(chat), 'and they form tawk.to\'s embed address');
assert(/async = true/.test(chat) && /charset = 'UTF-8'/.test(chat), 'the embed is loaded asynchronously with its charset');
assert(!/<script[^>]+tawk/.test(read('index.html')), 'no tawk.to tag was pasted into every page');
assert(/tawk-chat\.js/.test(app), 'app.js is the one place that adds it, so 239 pages stay untouched');
assert(!/tawk/.test(admin), 'the console has no chat button');
assert(/tawk-chat\.js/.test(read('sw.js')), 'the shell caches the button, so it is there offline too');
assert(/tawk-chat\.css/.test(read('sw.js')), 'and its stylesheet');

// The two buttons sit on opposite corners: the assistant holds the left one.
assert(/\.dxc-trigger\{position:fixed;right:22px;bottom:22px/.test(css), 'the chat button is on the right');
assert(/\.dxa-trigger\{position:fixed;left:22px;bottom:22px/.test(read('assistant.css')), 'and the assistant keeps the left');
assert(/@media\(max-width:480px\)/.test(css), 'the phone gets its own size, not the desktop one squeezed in');
// The one control that already lived in that corner («উপরে যান») moves up above it,
// on the phone too, or the chat button would cover it.
assert(/\.back-to-top\{position:fixed;[^}]*bottom:calc\(max\(20px,env\(safe-area-inset-bottom\)\) \+ 68px\)/.test(read('style.css')),
  '«উপরে যান» sits above the chat button, not under it');
assert(/@media\(max-width:560px\)\{\.back-to-top\{[^}]*bottom:calc\(max\(16px,env\(safe-area-inset-bottom\)\) \+ 62px\)/.test(read('style.css')),
  'and stays above it on a phone');

(async () => {
  const { JSDOM } = (() => { try { return require('jsdom'); } catch (_) { return {}; } })();
  if (!JSDOM) {
    console.log('tawk chat: contracts hold (jsdom is not installed here; the reader job drives the button)');
    return;
  }

  // --- 2. nothing is fetched until the reader presses ----------------------
  {
    const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>',
      { url: 'https://example.test/DAWAH-X/index.html', runScripts: 'outside-only' });
    const w = dom.window;
    const asked = [];
    // Any script/link the page adds is recorded instead of being fetched.
    const append = w.Element.prototype.appendChild;
    w.Element.prototype.appendChild = function (node) {
      if (node.tagName === 'SCRIPT' || node.tagName === 'LINK') asked.push(node.src || node.href);
      return append.call(this, node);
    };
    Object.defineProperty(w.document, 'currentScript', { value: { src: 'https://example.test/DAWAH-X/tawk-chat.js' } });
    w.eval(chat);

    const trigger = w.document.querySelector('.dxc-trigger');
    assert(trigger, 'the button is on the page');
    assert.equal(trigger.dataset.state, 'idle', 'and it has done nothing yet');
    assert(asked.every((one) => !/tawk\.to/.test(one)), 'tawk.to is not fetched before the reader asks');
    assert(asked.some((one) => /tawk-chat\.css$/.test(one)), 'only the button\'s own stylesheet came with it');

    // --- 3. one press loads it, and again does not load it twice ----------
    trigger.click();
    const loaded = [...w.document.querySelectorAll('script')].filter((one) => /tawk\.to/.test(one.src));
    assert.equal(loaded.length, 1, 'the reader\'s press is what loads tawk.to');
    assert.equal(loaded[0].src, EMBED, 'and it is the owner\'s own widget');
    assert.equal(loaded[0].async, true);
    assert.equal(trigger.disabled, true, 'the button says it is working, without a second press');
    trigger.click();
    assert.equal([...w.document.querySelectorAll('script')].filter((one) => /tawk\.to/.test(one.src)).length, 1,
      'a second press does not add a second embed');

    // tawk.to's hooks are in place before its script runs, and its bubble is off.
    assert.equal(typeof w.Tawk_API.hideWidget, 'function', 'tawk.to\'s own bubble is told to stay hidden');
    let opened = 0;
    w.Tawk_API.maximize = () => { opened += 1; };
    w.Tawk_API.onLoad();
    assert.equal(opened, 1, 'when tawk.to is ready the chat opens by itself');
    assert.equal(trigger.dataset.state, 'ready');
    assert.equal(w.document.getElementById('tawk-unavailable').hidden, true, 'no error is shown for a working chat');
    trigger.click();
    assert.equal(opened, 2, 'and later presses reopen it instead of reloading');
    dom.window.close();
  }

  // --- 4. a blocked embed is said out loud, once -------------------------
  {
    const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>',
      { url: 'https://example.test/DAWAH-X/index.html', runScripts: 'outside-only' });
    const w = dom.window;
    Object.defineProperty(w.document, 'currentScript', { value: { src: 'https://example.test/DAWAH-X/tawk-chat.js' } });
    w.eval(chat);
    const trigger = w.document.querySelector('.dxc-trigger');
    trigger.click();
    const script = [...w.document.querySelectorAll('script')].find((one) => /tawk\.to/.test(one.src));
    script.onerror();                       // the request was refused
    await flush();
    assert.equal(trigger.dataset.state, 'failed');
    assert.equal(trigger.disabled, false, 'the reader may try again');
    assert.equal(w.document.getElementById('tawk-unavailable').hidden, false, 'and is told in one plain sentence');
    assert(/আবার/.test(w.document.getElementById('tawk-unavailable').textContent));
    // A second press adds a new attempt rather than giving up forever.
    trigger.click();
    assert.equal([...w.document.querySelectorAll('script')].filter((one) => /tawk\.to/.test(one.src)).length, 2,
      'a retry is a fresh attempt');
    dom.window.close();
  }

  // --- 5. app.js is what adds it, next to the assistant --------------------
  {
    const dom = new JSDOM(read('index.html'), { url: 'https://example.test/DAWAH-X/index.html', runScripts: 'outside-only' });
    const w = dom.window;
    const added = [];
    const append = w.Element.prototype.appendChild;
    w.Element.prototype.appendChild = function (node) {
      if (node.tagName === 'SCRIPT') added.push(node.src);
      return append.call(this, node);
    };
    // app.js is the real site script: it needs a few browser globals that jsdom
    // leaves out, but no request is answered here (nothing is being tested about it).
    w.fetch = async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' });
    w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    w.scrollTo = () => {};
    Object.defineProperty(w.document, 'currentScript', { value: { src: 'https://example.test/DAWAH-X/app.js' } });
    w.eval(app);
    await flush();
    assert(added.some((one) => /assistant\.js$/.test(one)), 'the assistant is still loaded as before');
    assert(added.some((one) => /tawk-chat\.js$/.test(one)), 'and the chat button is loaded beside it');
    dom.window.close();
  }

  console.log('tawk chat: nothing loads before the reader asks, one embed with the owner\'s widget, tawk.to\'s own bubble hidden, a blocked embed said out loud, and the console kept chat-free pass');
})().catch((error) => { console.error(error); process.exit(1); });
