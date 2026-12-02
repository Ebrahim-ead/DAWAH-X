'use strict';
/* প্রতিটি পাতার ধরন একবার DOM-এ চালিয়ে দেখা (2026-12)।
   ব্রাউজার ছাড়াই আসল ফাইলগুলো চলে: app.js, youtube-gallery.js, effects.js,
   assistant.js — এবং দেখা হয় (ক) কোনো script-ত্রুটি নেই, (খ) পাতার মূল লেখা
   তৈরি হয়েছে, (গ) h1 আছে।
   এই পরীক্ষাটি আগে একটি আসল বাগ ধরেছিল: app.js `document.currentScript.src`
   পড়ত, আর assistant.js একই ভাবে নিজের অ্যাসেট খুঁজত — যেখানে currentScript
   খালি, সেখানে সহকারীর উইজেট চুপচাপ লোডই হতো না। এখন দুইটিতেই ফলব্যাক আছে।
   চালানো: node tests/page-scripts.cjs   (jsdom থাকলে) */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

// --- 1. both loaders have a fallback path ----------------------------------
const app = read('app.js');
assert(/document\.querySelector\('script\[src\$="app\.js"\]'\)/.test(app), 'app.js can find itself without currentScript');
assert(/new URL\('app\.js',location\.href\)/.test(app), 'and falls back to the page address');
assert(!/script\.src=new URL\('assistant\.js',document\.currentScript\.src\)\.href/.test(app),
  'the brittle currentScript-only loader is gone');
const assistant = read('assistant.js');
assert(/document\.querySelector\('script\[src\$="assistant\.js"\]'\)/.test(assistant), 'assistant.js can find its own tag');
assert(/new URL\('assistant\.js',location\.href\)/.test(assistant), 'and falls back to the page address');
assert(!/const assetBase=new URL\('\.',document\.currentScript\.src\);/.test(assistant),
  'the brittle asset base is gone');
// the secret is still never part of these files
assert(!/ADMIN_PASSWORD/.test(app) && !/ADMIN_PASSWORD=\s*['"`]/.test(assistant), 'no password in the page scripts');

// --- 2. every page type with a DOM, when jsdom is available ----------------
let JSDOM;
try {
  ({ JSDOM } = require('jsdom'));
} catch (_) {
  // jsdom is not a project dependency; the structural checks above still ran.
  console.log('page scripts: loader fallbacks pinned (jsdom not installed — DOM run skipped)');
  process.exit(0);
}

const pages = ['index.html', 'videos.html', 'ask.html', 'submit-writing.html', 'own-writing.html',
  'faq.html', 'fatwa.html', 'questions.html', 'sources.html', 'recent.html', 'search-all.html',
  'quran.html', 'hadith.html', 'policy.html', 'series.html', 'read.html', 'saved.html'];

(async () => {
  const results = [];
  for (const name of pages) {
    const raw = read(name);
    const html = raw.replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/g, '');
    const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/' + name });
    const { window } = dom;
    const errors = [];
    window.addEventListener('error', (event) => errors.push(String(event.message).slice(0, 120)));
    window.matchMedia = () => ({ matches: false, media: '', addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
    window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    window.requestIdleCallback = (fn) => setTimeout(() => fn({ timeRemaining: () => 40 }), 0);
    window.scrollTo = () => {};
    window.fetch = async (url) => {
      const target = String(url);
      let body = null;
      if (target.includes('youtube-videos.json')) body = [{ id: 'AAAAAAAAAAA', title: 'ভিডিও', channelTitle: 'DAWAH X', publishedAt: '2026-12-02T15:00:00Z' }];
      else if (target.includes('/videos')) body = { videos: [] };
      else if (target.includes('cross-links.json')) body = { links: [] };
      else if (target.includes('index.json')) body = { texts: [], items: [] };
      else if (target.includes('stats.json')) body = { texts: 1, fatwas: 1, articles: 1, questions: 1, videos: 1, updated: '2026-12-02' };
      if (body === null) return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
    };
    for (const match of raw.matchAll(/<script[^>]*src="([^"]+)"[^>]*>/g)) {
      const file = match[1];
      if (file.startsWith('http') || !fs.existsSync(path.join(root, file))) continue;
      try {
        window.eval(read(file));
      } catch (error) {
        errors.push(file + ': ' + String(error.message).slice(0, 120));
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    const text = (dom.window.document.body.textContent || '').replace(/\s+/g, ' ').trim().length;
    results.push({ name, text, errors, h1: !!dom.window.document.querySelector('h1') });
    window.close();
  }
  for (const row of results) {
    assert.deepEqual(row.errors, [], row.name + ' ran without a script error');
    assert(row.text > 300, row.name + ' rendered its content (' + row.text + ' characters)');
    assert(row.h1, row.name + ' has a heading');
  }
  console.log('page scripts: ' + results.length + ' page types run their own scripts with no error');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
