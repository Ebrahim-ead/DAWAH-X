'use strict';
// The owner's console used to be two pages: admin.html (review) and cms.html
// (management). They are one page now, and this test drives that page in a real
// DOM the way the owner uses it: type the password once, then press every
// entry in the rail and the section bar and check what is on screen.
//
// It needs jsdom, which tools/run-tests.cjs does not install. In CI the
// `console-page` job installs it and runs this file with NODE_PATH; run by hand
// it prints one honest skip line instead of failing the suite.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

let JSDOM;
let VirtualConsole;
try {
  ({ JSDOM, VirtualConsole } = require('jsdom'));
} catch (_) {
  console.log('one console: skipped (jsdom is not installed here; the console-page CI job runs it)');
  process.exit(0);
}

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const html = read('admin.html');

const errors = [];
const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => {
  // jsdom has no 2D canvas; the decorative horizon already guards against that.
  if (!/getContext|Not implemented/.test(error.message)) errors.push(String(error.message));
});
virtualConsole.on('error', (...parts) => errors.push(parts.join(' ')));

const dom = new JSDOM(html, {
  runScripts: 'outside-only',
  url: 'https://ebrahim-ead.github.io/DAWAH-X/admin.html',
  pretendToBeVisual: true,
  virtualConsole,
});
const { window } = dom;
const { document } = window;

// The Worker, stubbed with the shape the real routes return.
const calls = [];
window.fetch = async (url, options = {}) => {
  const pathname = new URL(String(url), 'https://worker.example/').pathname;
  const body = options.body ? JSON.parse(options.body) : {};
  calls.push(pathname);
  const reply = (payload, status = 200) => ({ ok: status < 400, status, json: async () => payload });
  if (pathname === '/version') {
    return reply({ ok: true, build: 'test', routes: ['comments', 'admin/comments', 'admin/own', 'videos', 'admin/videos'] });
  }
  if (pathname === '/admin/comments') {
    const rows = body.status && body.status !== 'pending'
      ? []
      : [{ id: 1, name: 'পাঠক', body: 'একটি মন্তব্য', article: 'abc', created_at: 1764000000, status: 'pending' }];
    return reply({ comments: rows });
  }
  if (pathname === '/admin/questions') return reply({ questions: [] });
  if (pathname === '/admin/writings') return reply({ submissions: [] });
  if (pathname === '/admin/own') return reply({ articles: [], events: [] });
  if (pathname === '/admin/videos') return reply({ videos: [] });
  if (pathname.startsWith('/comments')) return reply({ comments: [] });
  return reply({ error: 'not_found' }, 404);
};

// content-index.json and content-history.json are the site's own files; the
// dashboard reads them with a plain fetch.
const workerFetch = window.fetch;
window.fetch = async (url, options) => {
  const name = String(url).split('/').pop();
  if (name === 'content-index.json' || name === 'content-history.json') {
    return { ok: true, status: 200, json: async () => JSON.parse(read(name)) };
  }
  return workerFetch(url, options);
};

window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
window.scrollTo = () => {};
window.HTMLElement.prototype.scrollIntoView = () => {};

// The page's own scripts, in the order its tags load them.
const scripts = [...html.matchAll(/<script src="([^"]+)" defer><\/script>/g)].map((match) => match[1]);
assert(scripts.includes('admin.js') && scripts.includes('admin-cms.js'), 'the page loads both halves of the console');
for (const src of scripts) {
  try {
    window.eval(read(src));
  } catch (error) {
    errors.push(src + ': ' + error.message);
  }
}

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));
const $ = (selector) => document.querySelector(selector);
const visible = () => [...document.querySelectorAll('.cm-view')].filter((node) => !node.hidden).map((node) => node.id);

(async () => {
  await tick(200);
  const problems = [];
  const check = (ok, label) => { if (!ok) problems.push(label); };

  // --- 1. one page, closed until the password is right ----------------------
  check(!fs.existsSync(path.join(root, 'cms.html')), 'there is no second console page');
  check(document.querySelectorAll('#admin-gate').length === 1, 'the page has exactly one sign-in card');
  check(!$('#cms-gate') && !$('#cms-password'), 'the second page\'s gate is gone');
  check(document.documentElement.getAttribute('data-admin-auth') === 'out', 'the page starts closed');
  check($('#admin-panel').hidden === true, 'the panels are hidden before the password');
  check(window.getComputedStyle($('#admin-rail')).display === 'none', 'the rail stays hidden before the password');
  // The owner asked for one navigation: signed in on a wide screen there is no
  // top bar at all (it exists only as the phone's drawer button strip), and the
  // tab strip that repeated the rail is gone.
  check(!$('.cm-bar'), 'no second tab strip repeats the rail');
  check($('.ad-top') !== null, 'the phone bar exists for the drawer button');
  // ... and it behaves: the burger opens the drawer, a rail entry closes it.
  $('.ad-top').style.display = 'flex';
  Object.defineProperty(window, 'innerWidth', { value: 480, configurable: true });
  $('#admin-burger').click();
  await tick(40);
  check(document.body.classList.contains('ad-rail-open'), 'the burger opens the rail on a phone');
  check(document.querySelector('.ad-scrim') !== null, 'and puts a scrim behind it');
  $('#admin-burger').click();
  await tick(40);
  check(!document.body.classList.contains('ad-rail-open'), 'the same button closes it again');
  check(document.querySelector('.ad-scrim') === null, 'and the scrim goes with it');
  Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });

  // --- 2. one unlock opens everything --------------------------------------
  $('#admin-password').value = 'secret';
  $('#admin-gate').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await tick(250);
  check(document.documentElement.getAttribute('data-admin-auth') === 'in', 'a correct password unlocks the page');
  check($('#admin-panel').hidden === false, 'the panels appear');
  check(document.body.classList.contains('admin-unlocked'), 'the body is marked unlocked');
  check(window.getComputedStyle($('#admin-rail')).display !== 'none', 'the rail appears');
  // One unlock, and the dashboard behind it reads its lists once: the review
  // list, the pending badges and the activity feed all come from these calls.
  check(calls.filter((p) => p === '/admin/comments').length <= 2, 'unlocking does not double every request');
  for (const route of ['/admin/questions', '/admin/writings', '/admin/own']) {
    check(calls.includes(route), 'the dashboard loads ' + route);
  }

  // --- 3. every entry shows one panel and hides the rest -------------------
  const targets = [
    ['overview', 'cms-view-overview'],
    ['collection', 'cms-view-collection'],
    ['youtube', 'cms-view-youtube'],
    ['comments', 'cms-view-manage'],
    ['questions', 'cms-view-manage'],
    ['writings', 'cms-view-manage'],
    ['own', 'cms-view-manage'],
  ];
  for (const [key, expected] of targets) {
    const button = document.querySelector(`.ad-link[data-manage="${key}"]`)
      || document.querySelector(`.ad-link[data-cms-view="${key}"]`)
      || document.querySelector(`[data-manage="${key}"]`)
      || document.querySelector(`[data-cms-view="${key}"]`);
    check(Boolean(button), 'the rail offers ' + key);
    if (!button) continue;
    button.click();
    await tick(160);
    const shown = visible();
    check(shown.length === 1 && shown[0] === expected, `${key} shows only ${expected} (got ${shown.join(',') || 'none'})`);
    const lit = [...document.querySelectorAll('.ad-link[aria-pressed="true"]')];
    check(lit.length === 1, key + ' leaves exactly one rail entry lit (got ' + lit.length + ')');
    check(lit[0] === button, key + ' is the entry that is lit');
    if (expected === 'cms-view-manage') {
      // The four-chip tab strip is gone (the owner asked for it); the rail entry
      // is the only thing that says which review section is open.
      check(document.querySelectorAll('.admin-tabs [data-mode]').length === 0, 'no tab strip repeats the four sections');
      check(button.getAttribute('aria-pressed') === 'true', key + ' is the rail entry that is lit');
    }
  }

  // --- 4. the owner's editor belongs to its section ------------------------
  document.querySelector('.ad-link[data-manage="own"]').click();
  await tick(160);
  check($('#admin-own-editor').hidden === false, 'own writing opens the editor');
  check($('#admin-list').hidden === true, 'and hides the plain review list');
  document.querySelector('.ad-link[data-manage="comments"]').click();
  await tick(160);
  check($('#admin-own-editor').hidden === true, 'another section closes the editor');

  // --- 5. the top bar says where the owner is ------------------------------
  document.querySelector('.ad-link[data-cms-view="youtube"]').click();
  await tick(80);
  check(/ইউটিউব/.test($('[data-console-pill]').textContent), 'the pill names the open panel');
  document.querySelector('.ad-link[data-cms-view="overview"]').click();
  await tick(80);
  check($('[data-console-pill]').textContent.trim().length > 0, 'the pill is never empty');

  // --- 8. the quick-action rows open their sections ------------------------
  // They are plain rows in the overview, not rail entries; before this they did
  // nothing at all.
  document.querySelector('.ad-link[data-cms-view="overview"]').click();
  await tick(120);
  const quick = document.querySelector('.ad-shortcut[data-manage="questions"]');
  check(Boolean(quick), 'the overview offers quick rows');
  quick.click();
  await tick(160);
  check(visible()[0] === 'cms-view-manage', 'a quick row opens the review panel');
  check([...document.querySelectorAll('.ad-link[data-manage][aria-pressed="true"]')].length === 1, 'and exactly one rail entry is lit for it');

  // «সংযোগ পরীক্ষা» unhides and opens the probe panel.
  const diag = $('#admin-diagnostics');
  // admin-diagnostics.js unhides it as soon as the page is unlocked (the probes
  // run in the background); the row must open it, whatever its state.
  check(diag.open === false, 'the probe panel starts closed');
  document.querySelector('[data-admin-jump="diagnostics"]').click();
  await tick(160);
  check(diag.hidden === false && diag.open === true, 'the rail entry opens it');

  // --- 6. signing out closes the whole page --------------------------------
  $('#admin-signout').click();
  await tick(120);
  check(document.documentElement.getAttribute('data-admin-auth') === 'out', 'signing out closes the page');
  check($('#admin-panel').hidden === true, 'and hides every panel again');
  check(window.getComputedStyle($('#admin-rail')).display === 'none', 'the rail goes away too');

  // --- 7. one handler per control -----------------------------------------
  // The burger, the bell and sign-out each had listeners in both console
  // scripts, so one press ran two actions. Only one script may write the
  // shell's state; the other reuses it.
  const cms = read('admin-cms.js');
  const review = read('admin.js');
  check(/window\.DawahxRail/.test(cms) && /window\.DawahxRail/.test(review), 'the drawer has one owner and one shared handle');
  check(!/classList\.toggle\('ad-rail-open'/.test(review), 'the review half never touches the drawer itself');
  check(!/admin-bell'\).*addEventListener/.test(review), 'the bell is wired once, in the shell');
  check(!/panel\.hidden/.test(review.slice(0, review.indexOf('function signIn'))), 'no path hides the panel before it exists');

  // --- 9. the page stays a clean document ----------------------------------
  const ids = [...document.querySelectorAll('[id]')].map((node) => node.id);
  check(new Set(ids).size === ids.length, 'no duplicate ids');
  check(document.querySelectorAll('h1').length === 1, 'exactly one <h1>');
  if (errors.length) problems.push('script errors: ' + errors.join(' | '));

  if (problems.length) {
    for (const problem of problems) console.error(' - ' + problem);
    throw new Error('the merged console did not behave: ' + problems.length + ' problem(s)');
  }
  console.log('one console: one gate, one rail, one panel at a time, the editor opens with its section, sign-out closes everything (jsdom, stubbed Worker)');
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
