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
assert(/\.admin-desk\{display:grid;grid-template-columns:minmax\(0,43[0-9]px\) minmax\(0,1fr\)/.test(style), 'the desk is two columns on a wide screen');
assert(/@media\(max-width:820px\)\{\s*\.admin-desk\{grid-template-columns:minmax\(0,1fr\)\}/.test(style), 'and one column on a phone');
// A <section> is padded 56px by style.css; the console panels must reset that
// or every panel head floats in empty space.
assert(/\.ad-panel\{[^}]*padding:0/s.test(style), 'the console panels reset the page-section padding');
// Nothing decorative may be permanently animating behind the password field.
assert(!/admHalo|admEdge/.test(style), 'no endlessly pulsing halo or edge around the form');
// Markup hooks the motion rules target must exist, or the entrance is dead CSS.
// The wide scene the owner asked to be restored: floor, fog, globe, shield,
// dust and the brand line on the card's edge.
for (const hook of ['class="ad-gate-floor"', 'class="ad-gate-fog"', 'class="ad-gate-globe"', 'class="ad-gate-shield"', 'class="ad-gate-dust"', 'class="ad-gate-brand"']) {
  assert(admin.includes(hook), 'admin.html has the restored scene layer ' + hook);
}
for (const key of ['adFloor', 'adFloat', 'adRise']) {
  assert(style.includes('@keyframes ' + key + '{'), 'the restored scene declares @keyframes ' + key);
}
// Every layer that keeps moving has to be named in a reduced-motion block.
const stillLayer = style.slice(style.indexOf('@media(prefers-reduced-motion:reduce)'));
for (const key of ['ad-gate-floor', 'ad-gate-shield', 'ad-gate-dust']) {
  assert(stillLayer.includes(key), 'reduced motion stops ' + key);
}
for (const hook of ['class="admin-gate-wrap"', 'class="admin-gate"', 'class="ad-gate-field"', 'class="ad-gate-lock"', 'id="admin-panel"', 'class="admin-card"', 'class="admin-answer"']) {
  const bare = hook.replace(/^(class|id)="|"$/g, '');
  assert(admin.includes(bare), 'admin.html has ' + bare);
}
// The rail mirrors the same sections as the tabs, so both carry data-mode.
assert((admin.match(/class="ad-link" data-cms-view="manage" data-manage=/g) || []).length === 6, 'the rail has one entry per review section: the four queues, «ব্যর্থ প্রশ্ন» and «পরামর্শ»');
// The four-chip tab strip is gone: the rail's entries are the only navigation,
// at the owner's request; «ব্যর্থ প্রশ্ন» joined it as its own queue.
assert.equal((admin.match(/data-mode="/g) || []).length, 0, 'no tab strip repeats the rail');
assert.equal((admin.match(/class="ad-link" data-cms-view="manage" data-manage=/g) || []).length, 6, 'the rail alone names the six sections');
assert(/data-manage="(comments|questions|writings|own)"/.test(admin), 'the rail now speaks to the section code in admin.js');
assert(/data-manage="failed"/.test(admin), '«ব্যর্থ প্রশ্ন» is a rail entry of its own, not a card on the dashboard');
assert(/data-manage="suggestions"/.test(admin), 'and so is the footer\'s «পরামর্শ» queue');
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

// --- 3. the sign-in card's motion -------------------------------------------
// The card now plays the reference login screen's motion (the owner asked for
// exactly that file's animations): a 3-D lock on orbit rings, a turning conic
// edge, a scanning line, drifting digits, glass cubes, a pedestal, a card that
// leans with the pointer and a burst when the password is accepted. All of it
// is decoration and all of it stops for reduced motion.
for (const hook of ['class="ad-gate-fx"', 'class="ad-gate-grid"', 'class="ad-gate-scan"', 'class="ad-gate-field"',
  'class="ad-gate-rain"', 'class="ad-gate-beams"', 'class="ad-cube ad-cube-1"', 'class="ad-gate-pedestal"',
  'class="ad-gate-lock" data-ad-gate-lock', 'class="ad-lock-ring"', 'class="ad-gate-tag"',
  'class="ad-gate-show" data-ad-gate-show', 'class="ad-gate-burst" data-ad-gate-burst']) {
  assert(admin.includes(hook), 'the card carries ' + hook);
}
for (const name of ['adLockTurn', 'adLockOrbit', 'adTumble', 'adBeams', 'adGateConic', 'adGateSheen', 'adPring', 'adRz']) {
  assert(new RegExp('@keyframes ' + name + '\\{').test(style), '@keyframes ' + name + ' is declared');
}
assert(/@property --ad-gate-a\{syntax:"<angle>"/.test(style), 'the conic edge animates a registered angle');
assert(/\.admin-gate\.is-granted\{/.test(style) && /adGateSheen/.test(style), 'accepting the password lights the card');
assert(!/adGateFlip\{/.test(style), 'the card never turns edge-on and hides its own text');
assert(/\.ad-gate-field:focus-within\{[^}]*border-color:var\(--ad-gold\)/s.test(style), 'the field lights up gold on focus');
assert(/\.admin-gate button\[type="submit"\]\{[^}]*linear-gradient\(95deg,var\(--ad-gold\)/s.test(style), 'the button is the site gold, not a borrowed gradient');
// Every decorative loop that does exist is cancelled for reduced motion.
// The sheet has several reduced-motion blocks (one per era of the console); a
// rule only has to appear in one of them. Take everything from the first block.
const reducedLayer = style.slice(style.indexOf('@media(prefers-reduced-motion:reduce)'));
for (const hook of ['.ad-gate-scan', '.ad-gate-dot', '.ad-gate-beams', '.ad-cube', '.ad-lock-ring',
  '.ad-lock-body', '.ad-gate-pedestal i:nth-child(2)', '.admin-gate-wrap.is-tilting']) {
  assert(reducedLayer.includes(hook), 'reduced motion also stops ' + hook);
}
// The motion script: decoration only, network-free, storage-free, and it reads
// no secret — admin.js still owns the password.
const fx = read('admin-gate-fx.js');
assert(/dawahx:unlocked/.test(fx) && /dawahx:locked/.test(fx), 'the lock opens on the console\'s own signal');
assert(!/localStorage|sessionStorage/.test(fx), 'the motion layer stores nothing');
assert(!/fetch\(|XMLHttpRequest|import\s/.test(fx), 'the motion layer loads nothing from the network');
assert(!/password\.value/.test(fx), 'the motion layer never reads the password');
assert(/prefers-reduced-motion: reduce/.test(fx), 'the script reads the motion preference');
assert(/clientWidth/.test(fx) && !/getBoundingClientRect\(\)\s*;\s*var width =/.test(fx), 'the canvases measure layout, not a transformed box');
assert(admin.lastIndexOf('<script src="admin-gate-fx.js"') > admin.lastIndexOf('<script src="admin.js"'), 'the motion script runs after the console');

// --- 4. the service worker reaches returning readers ------------------------
const sw = read('sw.js');
assert(/const VERSION='v\d+'/.test(sw));
// The console left the install-time shell (622 KB that only the owner opens, 15%
// of the first-visit payload). sw.js must still reach the console's scripts for a
// returning reader — the run-time cache covers every same-origin asset.
const precache = (sw.match(/const PRECACHE=\[([\s\S]*?)\];/) || [])[1] || '';
assert(!precache.includes("'admin-cms.js'") && !precache.includes("'admin-gate-fx.js'"),
  'the console scripts and the motion layer are not forced on every first visit');
assert(/store\(name,request/.test(sw), 'the service worker still caches them at run time');

console.log('owner console: compact comment form, a laid-out review page (head + desk + brief), and a sign-in card that plays the reference motion in the site gold — every animation declared, reduced motion wins');
