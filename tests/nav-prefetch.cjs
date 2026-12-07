'use strict';
/* A click should land on the page at once. The page under the pointer (or under
   keyboard focus) is fetched while the reader is still deciding, so by the time
   the click comes the file is already in the browser's cache. It must stay
   cheap: one fetch per page, and never on a metered/slow connection. */
const assert = require('node:assert/strict');
// jsdom is installed where the browser-facing checks need it; the structural
// half of this file runs everywhere, the interaction half only with jsdom.
let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (_) {}
const fs = require('node:fs');
const app = fs.readFileSync(__dirname + '/../app.js', 'utf8');

// The behaviour lives in app.js; drive it in a bare page with the same DOM.
async function boot(connection) {
  const page = `<!doctype html><html lang="bn"><body data-page="home">
    <nav id="menu"><a href="index.html">হোম</a><a href="quran.html">কুরআন</a>
    <a href="videos.html?v=1">ভিডিও</a><a href="#top">উপরে</a>
    <a href="https://www.facebook.com/x">ফেসবুক</a><a href="admin.html">কনসোল</a></nav>
    <a id="hash" href="#top">দাগ</a></body></html>`;
  const asked = [];            // every request the page made
  const pages = () => asked.filter(u => /\.html(?:$|\?)/.test(u) && !/\/site-status/.test(u));
  const dom = new JSDOM(page, {
    url: 'https://example.test/DAWAH-X/index.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.fetch = (url) => { asked.push(String(url)); return Promise.resolve({ ok: true }); };
  Object.defineProperty(w.navigator, 'connection', { value: connection, configurable: true });
  w.eval(app);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  w.dispatchEvent(new w.Event('load'));
  return { dom, w, asked, pages };
}
const hover = (w, el) => el.dispatchEvent(new w.Event('pointerover', { bubbles: true }));
const wait = () => new Promise(r => setTimeout(r, 20));

// Structural rules that hold with or without jsdom installed.
{
  assert.match(app, /pointerover/, 'the pointer warms a link');
  assert.match(app, /focusin/, 'keyboard focus warms a link');
  assert.match(app, /saveData/, 'a metered connection is respected');
  assert.match(app, /effectiveType/, 'a slow connection is respected');
  assert.match(app, /addEventListener\("load",\{?\)?/, 'nothing is fetched before the page has loaded');
  assert.match(app, /admin\|cms/, 'the owner console is never prefetched');
  assert.match(app, /priority:"low"/, 'a prefetch never outranks the page being read');
}
if (!JSDOM) {
  console.log('navigation prefetch: structure verified here (no jsdom); behaviour is covered where jsdom is installed');
  process.exit(0);
}
(async () => {
  // A fast connection: the page under the pointer is fetched exactly once.
  {
    const { dom, w, asked, pages } = await boot({ saveData: false, effectiveType: '4g' });
    await wait();
    const quran = w.document.querySelector('#menu a[href="quran.html"]');
    hover(w, quran); await wait();
    hover(w, quran); await wait();           // hovering again must not fetch twice
    assert.equal(pages().filter(u => /quran\.html$/.test(u)).length, 1, 'one fetch per page');

    hover(w, w.document.querySelector('#menu a[href="index.html"]'));  // the page we are on
    hover(w, w.document.querySelector('#menu a[href^="#"]'));          // an in-page anchor
    hover(w, w.document.querySelector('#menu a[href^="https://"]'));   // another origin
    hover(w, w.document.querySelector('#menu a[href="admin.html"]'));  // the owner's console
    await wait();
    assert.equal(pages().length, 1, 'the current page, anchors, other origins and the console are never prefetched');

    // A link with a query string is a different view of a page; it is left alone too.
    hover(w, w.document.querySelector('#menu a[href^="videos.html"]'));
    await wait();
    assert.equal(pages().length, 1, 'query-string links are not prefetched');
    dom.window.close();
  }
  // Keyboard focus warms the link as well, so tab + Enter is instant too.
  {
    const { dom, w, asked, pages } = await boot({ saveData: false, effectiveType: '4g' });
    await wait();
    w.document.querySelector('#menu a[href="videos.html?v=1"]').focus();
    await wait();
    const link = w.document.querySelector('#menu a[href="quran.html"]');
    link.dispatchEvent(new w.Event('focusin', { bubbles: true }));
    await wait();
    assert.equal(pages().filter(u => /quran\.html$/.test(u)).length, 1, 'keyboard focus prefetches too');
    dom.window.close();
  }
  // A metered or slow connection must not download anything extra.
  {
    const { dom, w, asked, pages } = await boot({ saveData: true, effectiveType: '4g' });
    await wait();
    hover(w, w.document.querySelector('#menu a[href="quran.html"]'));
    await wait();
    assert.equal(pages().length, 0, 'save-data connections are left alone');
    dom.window.close();
  }
  {
    const { dom, w, asked, pages } = await boot({ saveData: false, effectiveType: '2g' });
    await wait();
    hover(w, w.document.querySelector('#menu a[href="quran.html"]'));
    await wait();
    assert.equal(pages().length, 0, 'a slow connection is left alone');
    dom.window.close();
  }
  console.log('navigation prefetch: one page at a time, pointer and keyboard, never on a slow or metered connection');
})().catch(e => { console.error(e); process.exitCode = 1; });
