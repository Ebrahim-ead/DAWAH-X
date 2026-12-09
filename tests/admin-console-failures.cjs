'use strict';
// «আবার চেষ্টা হয়েছে; একটু পরে আবার করুন» — the console's whole complaint.
//
// The screenshots that started this pass showed four different failures wearing
// the same words: a rate limit, an old Worker with no route, a database that has
// not had its table made, and a save that asked for the list twice. This file
// pins the three things that make those words true instead of decorative:
//
//   1. the Worker answers the whole dashboard in one request, and the four old
//      routes are still there for a page that has not updated yet;
//   2. a 429 carries Retry-After, and the page waits it out instead of giving up;
//   3. every console message names its real cause and the next step.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

// --- 1. the one-call dashboard route ----------------------------------------
const worker = read('ai-worker/worker.mjs');
assert(/owner\/dashboard/.test(worker), 'the Worker lists the summary route');
assert(/path==='\/owner\/dashboard'\)return ownerDashboard/.test(worker), 'the summary route is wired');
assert(/import \{ownerDashboard\} from '\.\/owner-dashboard\.mjs'/.test(worker), 'and imported');

const dashboard = read('ai-worker/owner-dashboard.mjs');
for (const part of ['comments', 'questions', 'submissions', 'articles', 'counts']) {
  assert(dashboard.includes(part), 'the summary carries ' + part);
}
assert(/withinOwnerLimit/.test(dashboard), 'the summary route has its own limiter check');
// Write *statements* are what is forbidden — a column may well be called
// `updated_at`, as the notes table's is.
assert(!/INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM/i.test(dashboard), 'the summary route never writes');
assert(/samePassword/.test(dashboard), 'the summary route checks the same secret');
assert(/retry_after/.test(dashboard), 'a limit says how long to wait');

// --- 2. Retry-After on every owner limit ------------------------------------
const common = read('ai-worker/feedback-common.mjs');
assert(/headers\['Retry-After'\]/.test(common), 'json() sends Retry-After for a 429');
for (const file of ['comments.mjs', 'questions.mjs', 'own-articles.mjs', 'submit-writing.mjs', 'videos.mjs']) {
  assert(/retry_after: 60/.test(read('ai-worker/' + file)), file + ' says how long the limit lasts');
}

// --- 3. the lane, driven for real -------------------------------------------
const sent = [];
let now = 0;
const clock = { setTimeout: (fn) => { now += 1; fn(); return 0; } };
const window = {
  setTimeout: clock.setTimeout,
  fetch: async (url) => {
    sent.push(String(url));
    const status = url === '/slow' && sent.filter((u) => u === '/slow').length < 3 ? 429 : 200;
    return {
      status,
      ok: status < 400,
      headers: { get: (name) => (name === 'Retry-After' && status === 429 ? '1' : null) },
      json: async () => ({ ok: status < 400 }),
    };
  },
};
const context = { window, setTimeout: clock.setTimeout, Promise, Number, Math, console };
vm.createContext(context);
vm.runInContext(read('admin-queue.js'), context);
const queue = window.DawahxQueue;
assert(queue && typeof queue.send === 'function', 'the lane is published on the window');

const waits = [];
(async () => {
  const res = await queue.send('/slow', { method: 'POST' }, { onWait: (s) => waits.push(s) });
  assert.equal(res.status, 200, 'a 429 is retried, not reported');
  assert.equal(sent.length, 3, 'exactly three attempts: two refusals, then the answer');
  assert.deepEqual(waits, [1, 1], 'the page is told the seconds while it waits');

  // A limit that never lifts is returned honestly, not retried forever.
  sent.length = 0;
  window.fetch = async (url) => {
    sent.push(String(url));
    return { status: 429, ok: false, headers: { get: () => '1' }, json: async () => ({}) };
  };
  const last = await queue.send('/always', {}, {});
  assert.equal(last.status, 429, 'a permanent limit comes back as an answer');
  assert.equal(sent.length, 3, 'and it stopped after three attempts');

  // Four at a time, never more.
  let live = 0;
  let peak = 0;
  window.fetch = async () => {
    live += 1; peak = Math.max(peak, live);
    await new Promise((resolve) => context.setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    live -= 1;
    return { status: 200, ok: true, headers: { get: () => null }, json: async () => ({}) };
  };
  await Promise.all(Array.from({ length: 12 }, () => queue.send('/burst', {}, {})));
  assert.equal(peak, 4, 'at most four requests are in flight');

  // --- 4. the console uses it everywhere ------------------------------------
  const admin = read('admin.js');
  const cms = read('admin-cms.js');
  assert(/DawahxQueue\.send/.test(admin) && /DawahxQueue\.send/.test(cms), 'both halves of the console use the lane');
  assert(!/await fetch\(BASE/.test(admin), 'admin.js has no bare fetch to the Worker left');
  assert(/openDashboard/.test(admin), 'sign-in takes the one-call path');
  assert(/\/owner\/dashboard/.test(admin), 'and names the summary route');
  assert(/dashboard\.single/.test(admin), 'the fallback path is told apart from the fast one');
  assert(/mergeOwnRow/.test(admin), 'a save patches the list instead of refetching it');
  // Saving and changing status each patch the list from their own answer; only
  // the two loaders (the first open, and the fallback after an old Worker) read it.
  assert.equal((admin.match(/call\('\/admin\/own', \{ action: 'list' \}\)/g) || []).length, 2,
    'the console reads the article list twice at most: opening it, and the fallback');

  // --- 5. the words name the cause ------------------------------------------
  assert(/function consoleErrorText/.test(admin), 'the console has one place for its words');
  assert(/function videoErrorText/.test(cms), 'the video rows have one place for theirs');
  assert(!/'যোগ করা যায়নি।'/.test(cms), 'the catch-all «যোগ করা যায়নি» is gone');
  assert(!/'সরানো যায়নি।'/.test(cms), 'the catch-all «সরানো যায়নি» is gone');
  assert(!/একটু পরে আবার করুন।' : 'লোড করা যায়নি/.test(admin), 'a limit no longer reads as a load failure');

  // --- 6. the page loads the lane, and the shell caches it -------------------
  const html = read('admin.html');
  assert(/admin-queue\.js/.test(html), 'admin.html loads the lane');
  assert(html.indexOf('admin-queue.js') > html.indexOf('admin-session.js'), 'after the session, before the halves');
  assert(html.indexOf('admin-queue.js') < html.indexOf('admin-cms.js'), 'and before either half uses it');
  /* The console is no longer installed with the shell (622 KB that only the owner
     ever opens); sw.js must still be able to serve the lane offline, which it does
     by caching every same-origin page and asset at run time. So the assertion now
     pins the lane to the runtime strategy instead of the install list. */
  const swSource = read('sw.js');
  const precache = (swSource.match(/const PRECACHE=\[([\s\S]*?)\];/) || [])[1] || '';
  assert(!/'admin-queue\.js'/.test(precache), 'the lane is not forced on every first visit');
  assert(/caches\.open\(PAGES\)|store\(name,request/.test(swSource), 'the service worker caches it at run time');

  console.log('console failures: one summary call, a lane that waits out a limit, and words that name the cause pass');
})().catch((error) => { console.error(error); process.exit(1); });
