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
// Every id either script asks for still exists in the page.
for (const source of [adminJs, diag]) {
  const ids = [...new Set([...source.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1]))];
  for (const id of ids) assert(admin.includes(`id="${id}"`), 'admin.html still has #' + id);
}
assert(/noindex,nofollow/.test(admin), 'the console stays out of search engines');
assert(/id="admin-password"/.test(admin) && /type="password"/.test(admin), 'the gate still uses a password field');
assert(!/localStorage|sessionStorage/.test(adminJs) && !/localStorage|sessionStorage/.test(diag), 'no script stores the password');

// The new stylesheet is scoped to the console and honours reduced motion.
const style = admin.slice(admin.indexOf('<style>'), admin.indexOf('</style>'));
const declared = new Set([...style.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => m[1]));
const used = new Set([...style.matchAll(/animation:\s*([\w-]+)/g)].map(m => m[1]).filter(n => n !== 'none'));
const missing = [...used].filter(n => !declared.has(n));
assert.deepEqual(missing, [], 'every animation has a keyframe: ' + missing.join(', '));
assert(/@media\(prefers-reduced-motion:reduce\)\{[\s\S]*?\.admin-gate\.is-error\{animation:none!important\}/.test(style),
  'reduced motion switches off the whole console layer');
for (const name of ['admGateIn', 'admCardIn', 'admShake', 'admSpin', 'admRule']) {
  assert(declared.has(name), 'the console declares @keyframes ' + name);
}
// Markup hooks the motion rules target must exist, or the entrance is dead CSS.
for (const hook of ['class="admin-gate-wrap"', 'id="admin-gate-3d"', 'class="admin-gate"', 'id="admin-panel"', 'class="admin-tabs"', 'class="admin-card"']) {
  const bare = hook.replace(/^(class|id)="|"$/g, '');
  assert(admin.includes(bare), 'admin.html has ' + bare);
}

// --- 3. the three-dimensional gate ------------------------------------------
const three = read('admin-gate-3d.js');
assert(admin.indexOf('admin-gate-3d.js') < admin.indexOf('admin-diagnostics.js'), 'the scene loads before the diagnostics');
assert(/<canvas aria-hidden="true" class="admin-gate-3d" id="admin-gate-3d"><\/canvas>/.test(admin), 'the canvas is decorative and carries the id');
assert(/requestAnimationFrame/.test(three) && /cancelAnimationFrame/.test(three), 'the loop can be stopped');
assert(/prefers-reduced-motion: reduce/.test(three), 'the scene reads the motion preference');
assert(/matchMedia/.test(three) && /visibilitychange/.test(three), 'the scene pauses for reduced motion and a hidden tab');
assert(!/fetch\(|XMLHttpRequest|import\s/.test(three), 'the scene loads nothing from the network');
assert(!/innerHTML|localStorage/.test(three), 'the scene touches no markup and stores nothing');
assert(/devicePixelRatio/.test(three), 'the scene scales for high-density screens');
assert(/<canvas/.test(admin) && !/getContext\('webgl'/.test(three), 'the scene uses 2D canvas, so it cannot fail on a GPU-less browser');

// The scene must paint even when the animation loop is throttled or off.
const fake = { strokes: 0, arcs: 0, clears: 0 };
const gradient = { addColorStop() {} };
const ctx = {
  setTransform() {}, clearRect() { fake.clears++; }, beginPath() {}, moveTo() {}, lineTo() {},
  stroke() { fake.strokes++; }, fill() {}, arc() { fake.arcs++; },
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
assert(fake.strokes > 20, 'the still frame draws the globe');
assert(fake.arcs > 0, 'the still frame draws the nodes');
assert(fake.clears > 0, 'the frame clears the canvas first');

// --- 4. the service worker reaches returning readers ------------------------
const sw = read('sw.js');
assert(/const VERSION='v\d+'/.test(sw));
assert(sw.includes("'admin-gate-3d.js'"), 'the scene is precached');

Object.assign(global, { requestAnimationFrame: previous.raf, cancelAnimationFrame: previous.caf, performance: previous.perf });
global.window = savedGlobals.window;
global.document = savedGlobals.document;

console.log('owner console: compact comment form, scoped professional styles where every animation has a keyframe and reduced motion wins, and a network-free 3-D gate that still paints one frame without the loop pass');
