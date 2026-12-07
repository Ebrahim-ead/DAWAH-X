'use strict';
/* Opening a page that has been seen before must not wait for the network.
   The cached copy is answered at once and the fresh copy is fetched behind it,
   so a click lands immediately and a deploy still arrives on the next visit. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
(async () => {
  const base = 'https://example.test/DAWAH-X/';
  const listeners = {};
  const stores = new Map();
  let online = true;
  let networkHits = 0;
  const key = req => new URL(typeof req === 'string' ? req : req.url, base).href;
  const caches = {
    open: async name => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        put: async (req, res) => store.set(key(req), res),
        keys: async () => [...store.keys()],
        delete: async req => store.delete(key(req)),
        match: async (req, options = {}) => store.get(key(req)) || null,
      };
    },
    keys: async () => [...stores.keys()],
    delete: async name => stores.delete(name),
  };
  const response = text => ({ ok: true, type: 'basic', text: async () => text, clone() { return response(text); } });
  const ctx = {
    self: { addEventListener: (type, cb) => (listeners[type] = cb), registration: { scope: base }, location: { origin: 'https://example.test' } },
    caches, URL, Request, Response, Promise, Set, Headers, Error,
    fetch: async () => { networkHits++; if (!online) throw Error('offline'); return response('fresh copy'); },
  };
  const sw = fs.readFileSync('sw.js', 'utf8');
  vm.runInNewContext(sw, ctx);
  const version = sw.match(/const VERSION='(v\d+)'/)[1];
  const shell = await caches.open('dawahx-shell-' + version);
  async function navigate(url) {
    let result;
    const waits = [];
    listeners.fetch({
      request: { url: new URL(url, base).href, method: 'GET', mode: 'navigate', headers: new Headers() },
      respondWith: p => (result = p),
      waitUntil: p => waits.push(p),
    });
    const res = await result;
    return { text: await res.text(), status: res.status, settle: () => Promise.all(waits) };
  }
  // 1. Never seen: the network answers (a first visit still has to download).
  let page = await navigate('brand-new.html');
  assert.equal(page.text, 'fresh copy', 'an unseen page is fetched');
  assert.equal(networkHits, 1);
  // 2. Seen before and still online: the copy is served at once, network behind it.
  await shell.put('seen.html', response('cached copy'));
  networkHits = 0;
  page = await navigate('seen.html');
  assert.equal(page.text, 'cached copy', 'a seen page opens from the cache while online');
  await page.settle();
  assert.equal(networkHits, 1, 'the fresh copy is still fetched in the background');
  // 3. The background refresh rewrites the cache, so the deploy lands next time.
  page = await navigate('seen.html');
  assert.equal(page.text, 'fresh copy', 'the refreshed copy is what the next visit sees');
  // 4. Offline: cached page opens, unknown page shows the offline notice.
  online = false;
  assert.equal((await navigate('seen.html')).text, 'fresh copy', 'offline reads the newest cached copy');
  const missing = await navigate('never-seen.html');
  assert.equal(missing.status, 503, 'offline unknown page still shows the offline page');
  // 5. Other assets keep network-first: a cached CSS change is still picked up online.
  online = true;
  await shell.put('style.css', response('old styles'));
  let css;
  listeners.fetch({ request: { url: new URL('style.css', base).href, method: 'GET', mode: 'same-origin', headers: new Headers() }, respondWith: p => (css = p), waitUntil: () => {} });
  assert.equal(await (await css).text(), 'fresh copy', 'assets are still revalidated, not served stale');
  console.log('service worker: navigation answers from the cache, refreshes behind it, assets stay fresh');
})().catch(e => { console.error(e); process.exitCode = 1; });
