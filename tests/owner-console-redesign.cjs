'use strict';
// The owner console got a visual overhaul: a compact comment form on the article
// pages, a professional review page, and a three-dimensional scene behind the
// password gate. All three are decoration, so these tests pin two things:
// the new presentation is there, and the contract the scripts rely on is not.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

// --- 1. the comment form is smaller than it was -----------------------------
const css = read('style.css');
const form = css.match(/\.comments-form\{([^}]*)\}/);
assert(form, 'the comment form has a rule');
assert(/max-width:5[0-6]0px/.test(form[1]), 'the form is narrower than the old 640px');
assert(/grid-template-columns/.test(form[1]), 'the form is a compact grid');
const area = css.match(/\.comments-form textarea\{([^}]*)\}/);
assert(area && /min-height:7[0-9]px/.test(area[1]), 'the textarea is shorter than the old 110px');
const panel = css.match(/\.comments\{([^}]*)\}/);
assert(panel && /padding:1[6-9]px/.test(panel[1]), 'the comment panel is tighter than the old 22px');
assert(/@media\(max-width:620px\)\{\.comments-form\{grid-template-columns:minmax\(0,1fr\)\}/.test(css), 'the form falls back to one column on a phone');
// A grid child defaults to min-content; without these the 320px article column
// can be pushed wider than the screen by an unbreakable word.
assert(/min-width:0/.test(panel[1]) && /max-width:100%/.test(panel[1]), 'the comment panel may shrink inside a narrow column');
assert(/min-width:0/.test(form[1]) && /width:100%/.test(form[1]), 'the form may shrink inside its panel');
// The fields and hooks the script needs are untouched.
for (const hook of ['[name="name"]', '[name="body"]', '[name="website"]', 'data-comments-list', 'data-comments-status']) {
  assert(read('comments.js').includes(hook), 'comments.js still uses ' + hook);
}

// --- 2. the review page ------------------------------------------------------
const admin = read('admin.html');
const adminJs = read('admin.js');
const diag = read('admin-diagnostics.js');
// Every id either script asks for still exists in the page that loads it. The
// console used to be two pages; it is one now, so this is a single check.
const cmsJs = read('admin-cms.js');
for (const source of [adminJs, cmsJs, diag]) {
  const ids = [...new Set([...source.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1]))];
  for (const id of ids) {
    assert(admin.includes(`id="${id}"`), 'the console still has #' + id);
  }
}
assert(/noindex,nofollow/.test(admin), 'the console stays out of search engines');
assert(/id="admin-password"/.test(admin) && /type="password"/.test(admin), 'the gate still uses a password field');
// Neither page logic nor diagnostics touches web storage. The shared session
// module is the one place that may use sessionStorage (never localStorage), and
// it only keeps the tab's own copy; the Worker still verifies every request.
assert(!/localStorage|sessionStorage/.test(adminJs) && !/localStorage|sessionStorage/.test(diag), 'no script stores the password');
const session = read('admin-session.js');
assert(!/localStorage\.(get|set|remove)Item/.test(session), 'the session never reads or writes localStorage');
assert(/sessionStorage/.test(session), 'the session keeps its copy in this tab only');

// The new stylesheet is scoped to the console and honours reduced motion.
const style = admin.slice(admin.indexOf('<style>'), admin.indexOf('</style>'));
const declared = new Set([...style.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => m[1]));
const used = new Set([...style.matchAll(/animation:\s*([\w-]+)/g)].map(m => m[1]).filter(n => n !== 'none'));
const missing = [...used].filter(n => !declared.has(n));
assert.deepEqual(missing, [], 'every animation has a keyframe: ' + missing.join(', '));
// Every animated selector must be switched off together, not one at a time.
const reduced = style.slice(style.indexOf('@media(prefers-reduced-motion:reduce)'));
for (const selector of ['.admin-head', '#admin-panel', '.admin-card.is-fresh', '.admin-gate.is-error', '.admin-status.is-fresh']) {
  assert(reduced.includes(selector), 'reduced motion also covers ' + selector);
}
assert(/animation:none!important/.test(reduced) && /transition:none!important/.test(reduced),
  'reduced motion switches off the whole console layer');
for (const name of ['admRise', 'admCardIn', 'admNudge', 'admSpin', 'admRule']) {
  assert(declared.has(name), 'the console declares @keyframes ' + name);
}
// The page is a console, not a poster: a rail, a top bar, a greeting panel, the
// sign-in card beside a short brief, then the review desk beside a right rail.
assert(/class="admin-head"/.test(admin), 'the title sits in a laid-out header');
assert(/class="admin-desk"/.test(admin), 'the sign-in card and the brief share one desk');
assert(/class="admin-brief"/.test(admin), 'a short brief explains the page beside the card');
assert(/class="ad-rail" id="admin-rail"/.test(admin), 'the console has a left rail');
// check-site pairs data-page="admin" with an element of that id.
assert(/<section id="admin" class="ad-shell">/.test(admin), 'the console page is the #admin section');
assert(/class="ad-top"/.test(admin), 'the console has a sticky top bar');
assert(/class="ad-stats"/.test(admin) && (admin.match(/class="ad-stat"/g) || []).length >= 3, 'the desk leads with count cards');
assert(/class="ad-grid"/.test(admin) && /class="ad-grid-rail"/.test(admin), 'the review list sits beside a right rail');
assert(/\.ad-shell\{display:grid;grid-template-columns:264px minmax\(0,1fr\)/.test(style), 'the rail and the main column share one grid');
// The phone rule has to carry the signed-in selector too: `html[data-admin-auth="in"]
// .ad-shell` is more specific, and while it was left out the whole main column was
// laid out inside the rail's 264px on a phone.
assert(/@media\(max-width:900px\)\{\s*\.ad-shell,html\[data-admin-auth="in"\] \.ad-shell\{grid-template-columns:minmax\(0,1fr\)\}/.test(style), 'the rail becomes a drawer on a tablet, signed in too');
assert(/grid-template-columns:minmax\(0,400px\) minmax\(0,1fr\)/.test(style), 'the desk is two columns on a wide screen');
assert(/@media\(max-width:820px\)\{\s*\.admin-desk\{grid-template-columns:minmax\(0,1fr\)\}/.test(style), 'and one column on a phone');
// A <section> is padded 56px by style.css; the console panels must reset that
// or every panel head floats in empty space.
assert(/\.ad-panel\{[^}]*padding:0/s.test(style), 'the console panels reset the page-section padding');
// Nothing decorative may be permanently animating behind the password field.
assert(!/admHalo|admEdge/.test(style), 'no endlessly pulsing halo or edge around the form');
assert(/\.admin-horizon\{[^}]*height:92px/s.test(style), 'the canvas is a thin strip under the card, not a floating box');
// Markup hooks the motion rules target must exist, or the entrance is dead CSS.
for (const hook of ['class="admin-gate-wrap"', 'id="admin-gate-3d"', 'class="admin-horizon"', 'class="admin-gate"', 'id="admin-panel"', 'class="admin-tabs"', 'class="admin-card"', 'class="admin-answer"']) {
  const bare = hook.replace(/^(class|id)="|"$/g, '');
  assert(admin.includes(bare), 'admin.html has ' + bare);
}
// The rail mirrors the same sections as the tabs, so both carry data-mode.
assert((admin.match(/class="ad-link" data-cms-view="manage" data-manage=/g) || []).length === 4, 'the rail has one entry per review section, including the owner\'s own writing');
assert((admin.match(/data-mode="(comments|questions|writings|own)"/g) || []).length >= 4, 'the tab strip names the same four sections');
assert(/data-manage="(comments|questions|writings|own)"/.test(admin), 'the rail now speaks to the section code in admin.js');
// Counts are written by admin.js into every node that carries the hook.
assert(/setCount\('comments'/.test(adminJs) && /setCount\('questions'/.test(adminJs) && /setCount\('writings'/.test(adminJs), 'each section reports its own count');
// The editor lives in the console and can write, publish and remove articles.
assert(/id="admin-own-editor"/.test(admin) && /id="own-body"/.test(admin) && /data-own-preview/.test(admin), 'the console carries the article editor');
assert(/id="own-publish"/.test(admin) && /saveOwn\('published'\)/.test(adminJs), 'the editor has a publish button');
assert(/function saveOwn/.test(adminJs) && /action: 'delete'/.test(adminJs), 'the editor saves and deletes through the Worker');
assert(/writing-markdown\.js/.test(admin), 'the editor previews with the same renderer as the reader');
assert(/data-admin-count="visible"/.test(admin) && /setCount\('visible'/.test(adminJs), 'the list reports how many rows it shows');
// One function owns the drawer, in the half that owns the shell (admin.js calls
// it through window.DawahxRail). Two copies meant two listeners on one button.
assert(/ad-rail-open/.test(cmsJs) && /window\.DawahxRail/.test(cmsJs) && /id="admin-burger"/.test(admin),
  'the drawer opens and closes');
// `body.admin-unlocked .ad-rail{animation:adRailIn}` ends on transform:none, which
// beats the drawer's translateX(-104%) — so it may only exist above 900px.
assert(/@media\(min-width:901px\)\{body\.admin-unlocked \.ad-rail\{animation:adRailIn/.test(style),
  'the rail entrance animation is kept off the drawer breakpoint');
assert(!/^body\.admin-unlocked \.ad-rail\{animation/m.test(style), 'no unguarded rail animation');
assert(/DawahxRail/.test(adminJs) && !/body\.classList\.toggle\('ad-rail-open'/.test(adminJs),
  'the review half reuses it instead of keeping a second copy');
// The reference layout also has a working top bar: a notification bell that
// counts real pending rows, and an account chip.
assert(/id="admin-bell"/.test(admin) && /data-admin-count="pending"/.test(admin), 'the top bar has a pending-work bell');
assert(/function syncPending/.test(adminJs) && /pendingTotals/.test(adminJs), 'the bell counts the rows that loaded');
// The signed-in owner is named in the rail now (the header bar the owner asked
// to remove used to carry it); the same avatar chip marks the account.
assert(/class="ad-who"/.test(admin) && /class="ad-user-avatar"/.test(admin), 'the rail names the signed-in owner');
assert(/data-admin-activity/.test(admin) && /function noteRecent/.test(adminJs), 'recent activity lists real submissions');
assert((admin.match(/data-tone="(blue|green|purple|gold)"/g) || []).length >= 3, 'quick actions are coloured buttons, not plain rows');
assert(/admin-unlocked/.test(adminJs) && /\.ad-unlocked/.test(style), 'signed in, the page makes room for the review desk');
assert(/id="admin-signout"/.test(admin) && /passwordEl\.value = ''/.test(adminJs), 'signing out forgets the password');

// --- 3. the horizon behind the card -----------------------------------------
const three = read('admin-gate-3d.js');
// Compare the script TAGS, not the first mention: the file name also appears
assert(admin.lastIndexOf('<script src="admin-gate-3d.js"') > 0 &&
  admin.lastIndexOf('<script src="admin-gate-3d.js"') < admin.lastIndexOf('<script src="admin-diagnostics.js"'),
  'the scene loads before the diagnostics');
assert(/<canvas aria-hidden="true" class="admin-horizon" id="admin-gate-3d"><\/canvas>/.test(admin), 'the canvas is decorative and carries the id');
assert(/requestAnimationFrame/.test(three) && /cancelAnimationFrame/.test(three), 'the loop can be stopped');
assert(/prefers-reduced-motion: reduce/.test(three), 'the scene reads the motion preference');
assert(/matchMedia/.test(three) && /visibilitychange/.test(three), 'the scene pauses for reduced motion and a hidden tab');
assert(!/fetch\(|XMLHttpRequest|import\s/.test(three), 'the scene loads nothing from the network');
assert(!/innerHTML|localStorage/.test(three), 'the scene touches no markup and stores nothing');
assert(/devicePixelRatio/.test(three), 'the scene scales for high-density screens');
assert(/<canvas/.test(admin) && !/getContext\('webgl'/.test(three), 'the scene uses 2D canvas, so it cannot fail on a GPU-less browser');

// The scene must paint even when the animation loop is throttled or off.
const fake = { strokes: 0, arcs: 0, clears: 0, fills: 0, lines: 0 };
const gradient = { addColorStop() {} };
const ctx = {
  setTransform() {}, clearRect() { fake.clears++; }, beginPath() {}, moveTo() {}, lineTo() {},
  stroke() { fake.strokes++; }, fill() { fake.fills++; }, fillRect() { fake.fills++; },
  lineTo() { fake.lines++; }, closePath() {}, arc() { fake.arcs++; },
  createRadialGradient: () => gradient, set strokeStyle(v) {}, set fillStyle(v) {}, set lineWidth(v) {},
};
const canvas = {
  width: 0, height: 0, style: {}, getContext: () => ctx,
  getBoundingClientRect: () => ({ width: 420, height: 150, left: 0, top: 0 }), addEventListener() {},
  parentElement: { getBoundingClientRect: () => ({ width: 420, height: 150, left: 0, top: 0 }), addEventListener() {} },
};
const previous = { raf: global.requestAnimationFrame, caf: global.cancelAnimationFrame, perf: global.performance };
global.requestAnimationFrame = () => 1;
global.cancelAnimationFrame = () => {};
global.performance = { now: () => 16 };
global.ResizeObserver = class { observe() {} };
const savedGlobals = { window: global.window, document: global.document };
// reduced motion: exactly one still frame, no loop
global.window = {
  devicePixelRatio: 2, setTimeout: fn => fn(), addEventListener() {},
  matchMedia: () => ({ matches: true, addEventListener() {} }),
};
global.document = { getElementById: id => (id === 'admin-gate-3d' ? canvas : null), addEventListener() {}, hidden: false };
new Function(three)();
assert(fake.strokes >= 2, 'the still frame draws both ridge lines');
assert(fake.lines > 50, 'the ridges are smooth curves, not a box');
assert(fake.fills >= 3, 'the glow and both ridge bodies are filled');
assert(fake.clears > 0, 'the frame clears the canvas first');

// --- 4. the service worker reaches returning readers ------------------------
const sw = read('sw.js');
assert(/const VERSION='v\d+'/.test(sw));
assert(sw.includes("'admin-gate-3d.js'"), 'the scene is precached');

Object.assign(global, { requestAnimationFrame: previous.raf, cancelAnimationFrame: previous.caf, performance: previous.perf });
global.window = savedGlobals.window;
global.document = savedGlobals.document;

console.log('owner console: compact comment form, a laid-out review page (head + desk + brief) where every animation has a keyframe and reduced motion wins, and a quiet network-free horizon that still paints one frame without the loop');
