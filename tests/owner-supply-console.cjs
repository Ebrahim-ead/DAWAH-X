'use strict';
// Six things the owner asked for after using the panel, each checked for the
// thing that made it a request — not for a function's name:
//
//   1. the questions the automatic answer could not handle are shown, with a
//      press that starts an article from them;
//   2. a busy session cannot run into the limiter: the whole selection goes in
//      one request, and the page says how much of the minute is spent;
//   3. a dead link is caught before it is published;
//   4. there is a change log, with real times — and it is in the backup;
//   5. one press rebuilds the site, and the token that does it is never on the
//      page;
//   6. the small things: a copy-ready answer, a calm empty day, notes in the
//      search, an archive of what was turned away, and "Dhaka time" said out loud.
//
// The half that needs a DOM is driven in jsdom when it is installed; without it
// this file still holds the contracts, and says what it did not run.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('admin.html');
const admin = read('admin.js');
const cms = read('admin-cms.js');
const dashboard = read('ai-worker/owner-dashboard.mjs');
const actions = read('ai-worker/owner-actions.mjs');
const syncModule = read('ai-worker/owner-sync.mjs');
const worker = read('ai-worker/worker.mjs');

// --- 1. supply: the questions nobody answered -------------------------------
// The list is a section of its own now («ব্যর্থ প্রশ্ন»), read through the same
// dashboard request but only when that section is opened.
assert(/readFailed/.test(dashboard) && /input\.failed === true/.test(dashboard),
  'the dashboard reads the failed questions only when the section asks for them');
assert(/export async function readFailed/.test(read('ai-worker/unanswered.mjs')),
  'and the one reader lives beside the code that writes the records');
assert(/RETENTION_SECONDS|30 days|৩০ দিন/.test(read('ai-worker/unanswered.mjs')) || /30 days/.test(read('ai-worker/unanswered.mjs')),
  'and the file that writes them states how long they live');
assert(/৩০ দিন/.test(html), 'the panel says the records expire, so nobody reads an old list as complete');
assert(/এটা নিয়ে লিখুন/.test(admin), 'each question can start an article');
assert(/ownTitleInput\.value = String\(row\.question\)/.test(admin), 'which prefills the title from the question');
assert(/reasonText/.test(admin), 'the reason is turned into words rather than shown as a code');

// --- 2. the limiter ---------------------------------------------------------
assert(/BATCH_MAX = 20/.test(actions), 'the Worker takes at most twenty changes in one request');
assert(/too_many/.test(actions) && /limit: BATCH_MAX/.test(actions), 'and refuses more with the bound it used');
assert(/runBatch/.test(admin), 'the console sends a selection as one request');
assert(/runBatch\(ids\.map/.test(admin), 'both bulk bars use it');
assert(/batchUnsupported/.test(admin), 'an older Worker falls back to one press at a time instead of failing');
assert(/get lastMinute\(\)/.test(read('admin-queue.js')), 'the lane counts the requests this tab sent');
assert(/এই মিনিটে বাকি/.test(cms), 'and the health card says how many are left');

// --- 3. the link check ------------------------------------------------------
assert(/data-own-linkcheck/.test(html) && /function editorLinks/.test(admin),
  'the editor can check its own links');
assert(/method: 'HEAD'/.test(admin), 'it asks each address once, with no library');
assert(/LINK_MAX = 12/.test(admin), 'and stops at a sane number of links');
assert(!/<script[^>]+src="[^"]*link/i.test(html), 'no library was added for it');

// --- 4. the change log ------------------------------------------------------
assert(/INSERT INTO owner_log/.test(actions) && /LIMIT 500/.test(actions),
  'every press is written down, and the log is bounded');
assert(/owner_log/.test(dashboard), 'the dashboard reads it back');
assert(/log: Array\.isArray\(data\.log\)/.test(admin) && /কী কী করা হলো/.test(html),
  'and the page shows it under its own heading');
assert(/LOG_ACTIONS/.test(admin), 'with the action in words, not a status code');

// --- 5. one press, no token in the browser ----------------------------------
assert(/owner\/sync/.test(worker), 'the Worker has the route');
assert(/GITHUB_SYNC_TOKEN/.test(syncModule), 'the token is a Worker secret');
// The console may *name* the secret in the sentence that tells the owner how to
// set it — that is guidance. What it must never do is hold a token, send one, or
// talk to GitHub itself: the only door is `/owner/sync`.
assert(!/api\.github\.com|Authorization|Bearer |ghp_|github_pat_/.test(admin),
  'the console holds no token and never calls GitHub');
assert(!/api\.github\.com|GITHUB_SYNC_TOKEN/.test(html), 'and the page markup mentions neither');
assert((admin.match(/owner\/sync/g) || []).length === 1, 'exactly one place in the console asks for a rebuild');
assert(/sync_not_configured/.test(syncModule) && /sync_not_configured/.test(admin),
  'an unconfigured deploy says so instead of pretending');
assert(/const WORKFLOW = 'build-data\.yml'/.test(syncModule) && /const REF = 'main'/.test(syncModule),
  'the workflow and the branch are fixed in the Worker, not sent from the page');
assert(/data-admin-sync/.test(html), 'the panel has its one button');

// --- 6. the small things ----------------------------------------------------
assert(/copyAnswer/.test(admin) && /উত্তর কপি করুন/.test(admin), 'an answer can be copied as written');
assert(/আজ কিছু বাকি নেই/.test(admin), 'an empty day is said calmly');
assert(/notes: \{ label|'note'\]/.test(read('admin-find.js')), 'a private note is findable by search');
assert(/archive/.test(admin) && /'archive'/.test(dashboard), 'the archive of refused rows exists in both halves');
assert(/ঢাকা সময়ে/.test(html), 'the page says which clock it means');

// --- refused rows come back -------------------------------------------------
assert(/restore/.test(admin) || /আবার প্রকাশ|ফিরিয়ে আনুন/.test(admin), 'a refused row can be brought back');

// --- the DOM half, when jsdom is there --------------------------------------
let JSDOM;
try { ({ JSDOM } = require('jsdom')); } catch (_) {}
if (!JSDOM) {
  console.log('owner supply console: contracts hold (jsdom is not installed here; the console-page CI job drives the page)');
  process.exit(0);
}

const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://ebrahim-ead.github.io/DAWAH-X/admin.html', pretendToBeVisual: true });
const { window } = dom;
const { document } = window;

const now = Math.floor(Date.now() / 1000);
const calls = [];
window.fetch = async (url, options = {}) => {
  const pathname = new URL(String(url), 'https://worker.example/').pathname;
  const body = options.body ? JSON.parse(options.body) : {};
  calls.push({ pathname, body });
  const reply = (payload, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => payload });
  if (/version$/.test(pathname)) return reply({ ok: true, build: 'test', routes: ['owner/dashboard', 'owner/actions', 'owner/sync'] });
  if (/owner\/dashboard$/.test(pathname)) {
    if (body.failed) return reply({ ok: true, failed: {
      rows: [{ key: 'unanswered/2026-12-01/a', day: '2026-12-01', reason: 'no_candidates', question: 'কেন এমন হয়?', seen: false }],
      counts: { total: 1, fresh: 1, seen: 0 },
    } });
    return reply({
      ok: true,
      comments: [{ id: 1, name: 'পাঠক', body: 'মন্তব্য', article: 'abc', created_at: now - 100, status: 'pending' }],
      questions: [], submissions: [], articles: [], events: [],
      counts: { questions: 0, writings: 0, drafts: 0, pending: { comments: 1, questions: 0, writings: 0, drafts: 0 } },
      log: [{ id: 3, kind: 'comments', row_id: 1, action: 'set:approved', title: 'মন্তব্য', at: now - 120 }],
      week: [{ day: '2026-12-01', questions: 2, comments: 1, writings: 0, published: 1 }],
      unsubscribed: [{ email: 'reader@example.com', at: now - 500, unsub_link: 'owner/unsubscribe?email=x&sig=y' }],
      paging: {},
    });
  }
  if (/owner\/actions$/.test(pathname)) return reply({ ok: true, results: (body.actions || []).map((one) => ({ ok: true, id: one.id, status: one.status })), done: (body.actions || []).length, failed: 0 });
  if (/owner\/sync$/.test(pathname)) return reply({ ok: true, run: { number: 12, status: 'queued', url: 'https://github.com/x/y/actions/runs/12' } });
  return reply({ error: 'not_found' }, 404);
};
window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
window.scrollTo = () => {};
window.HTMLElement.prototype.scrollIntoView = () => {};
for (const src of [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map((match) => match[1])) {
  if (!fs.existsSync(path.join(root, src))) continue;
  try { window.eval(read(src)); } catch (_) {}
}

const tick = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));
const pick = (selector) => document.querySelector(selector);

(async () => {
  await tick(150);
  await window.DawahxConsole.signIn('secret');
  await tick(300);

  // the queue of questions the assistant could not answer, in its own section
  const rail = pick('.ad-link[data-manage="failed"]');
  assert(rail, 'the rail offers «ব্যর্থ প্রশ্ন» as its own entry');
  rail.click();
  await tick(400);
  const panel = pick('[data-admin-failed-panel]');
  assert(panel && !panel.hidden, '«ব্যর্থ প্রশ্ন» opens as a section of its own');
  const rows = [...document.querySelectorAll('[data-admin-failed-list] li b')].map((node) => node.textContent);
  assert.deepEqual(rows, ['কেন এমন হয়?'], 'the unanswered question is on the page');
  assert(/no_candidates/.test(pick('[data-admin-failed-list]').textContent) === false,
    'the reason is shown in Bengali, not as its code');
  assert(/মিলে যাওয়া/.test(pick('[data-admin-failed-list]').textContent), 'and it says what the reason was');
  assert.equal(pick('[data-admin-failed-count]').textContent, '১', 'the rail badge counts what nobody has read');
  assert(/নতুন ১ · মোট ১/.test(pick('[data-admin-failed-summary]').textContent), 'and the summary says new against total');
  const write = [...document.querySelectorAll('[data-admin-failed-list] button')].find((one) => /লিখুন/.test(one.textContent));
  assert(write, 'and there is a press to write about it');
  const seenButton = [...document.querySelectorAll('[data-admin-failed-list] button')].find((one) => one.textContent === 'দেখা হয়েছে');
  assert(seenButton, 'and one to mark it as read');
  const beforeSeen = calls.filter((one) => /owner\/actions$/.test(one.pathname)).length;
  seenButton.click();
  await tick(300);
  const marked = calls.filter((one) => /owner\/actions$/.test(one.pathname)).slice(beforeSeen);
  assert.equal(marked.length, 1, 'the mark is one request');
  assert.equal(marked[0].body.action, 'failed-seen');
  assert.equal(marked[0].body.key, 'unanswered/2026-12-01/a', 'and it names the record it marks');
  pick('.ad-link[data-manage="comments"]').click();
  await tick(150);

  // the change log, with a real time
  const log = [...document.querySelectorAll('[data-admin-log] li')].map((node) => node.textContent);
  assert(log.length === 1, 'the change log is on the page');
  assert(/মন্তব্য/.test(log[0]) && /অনুমোদিত/.test(log[0]) && /আগে/.test(log[0]), 'a line reads section, action, time');
  assert(/reader@example\.com/.test(pick('[data-admin-unsub]').textContent), 'the unsubscribe list is shown');

  // the week
  assert(/প্রশ্ন/.test(pick('[data-admin-week]').textContent), 'the seven days are counted from the Worker answer');

  // one press for many rows: the bulk bar sends one request
  const box = document.querySelector('.ad-pick') || document.querySelector('[data-admin-pick]') || document.querySelector('.admin-pick');
  box.checked = true;
  box.dispatchEvent(new window.Event('change', { bubbles: true }));
  await tick(60);
  const bulk = document.querySelector('[data-bulk-do="approved"]');
  assert(bulk && !bulk.hidden, 'the bulk bar appears with a selection');
  assert(/টি বেছে নেওয়া হয়েছে/.test(document.querySelector('[data-bulk-count]').textContent), 'and counts the selection in Bengali');
  const before = calls.filter((one) => /owner\/actions$/.test(one.pathname)).length;
  // The first press arms it and says how many rows it will change.
  bulk.click();
  await tick(60);
  bulk.click();
  await tick(400);
  const after = calls.filter((one) => /owner\/actions$/.test(one.pathname));
  assert.equal(after.length - before, 1, 'the whole selection is one request');
  assert.equal(after[after.length - 1].body.action, 'batch', 'and it is the batch action');

  // one press rebuilds the site
  const sync = pick('[data-admin-sync]');
  assert(Boolean(sync), 'the sync button is on the page');
  sync.click();
  await tick(250);
  assert(/রান|চালু হয়েছে/.test(pick('[data-admin-sync-state]').textContent),
    'the panel says the run started');
  // eslint-disable-next-line no-undef
  assert.equal(window.DawahxQueue.lastMinute >= 1, true, 'the lane counted the requests it sent');

  // The queue's own thirty-second clock is running now that its section was opened;
  // closing the window stops it so this file ends instead of waiting forever.
  dom.window.close();
  console.log('owner supply console: the «ব্যর্থ প্রশ্ন» queue and its seen mark, one-request batches, the change log, the signed unsubscribe list, the week and the sync button all work in a stubbed page');
})().catch((error) => { console.error(error); process.exit(1); });
