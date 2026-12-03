'use strict';
/* অ্যাডমিন গেটের 3-D দৃশ্য (2026-12)।
   মালিক চেয়েছিলেন পাসওয়ার্ডের জায়গায় আরও অ্যানিমেশন, আরও 3D। এই পরীক্ষা
   সেই কাজের চুক্তিগুলো ধরে রাখে:
     1. নতুন স্তরগুলো (তিনটি রিং, কোর, স্পার্ক, শার্ড-ল্যাটিস) পাতায় আছে এবং
        প্রতিটি animation-এর @keyframes আছে;
     2. পয়েন্টার কার্ডে এলে দৃশ্যটি গভীরতা নিয়ে নড়ে, সরে গেলে থেমে যায়;
     3. prefers-reduced-motion-এ গঠন থাকে, নড়াচড়া থাকে না;
     4. ফোনে দৃশ্য কমে, ইনপুট ঢেকে যায় না;
     5. অলঙ্করণ কখনো পাসওয়ার্ড পড়ে না, লেখে না, পাঠায় না, লগ করে না।
   চালানো: node tests/admin-gate-3d.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const page = read('admin.html');
const fx = read('admin-gate-fx.js');
const css = page.slice(page.indexOf('<style'), page.lastIndexOf('</style>'));

// --- 1. the scene is in the page ---------------------------------------------
for (const layer of ['ad-gate-depth', 'ad-depth-ring-1', 'ad-depth-ring-2', 'ad-depth-ring-3', 'ad-depth-core', 'ad-depth-spark', 'ad-gate-shards']) {
  assert(page.includes(layer), 'the card still has its ' + layer + ' layer');
}
assert.equal((page.match(/class="ad-depth-ring /g) || []).length, 3, 'three rings on three depth planes');
assert.equal((page.match(/class="ad-depth-spark /g) || []).length, 3, 'three sparks travel through the scene');
assert.equal((page.match(/<i><b><\/b><b><\/b><b><\/b><b><\/b><b><\/b><b><\/b><\/i>/g) || []).length, 3,
  'three six-faced boxes drift through the card');
// every animation used has a keyframes block
const used = [...new Set([...css.matchAll(/animation:\s*(?:[^;{}]*?\s)?(ad[A-Za-z]+)\s/g)].map((match) => match[1]))];
const missing = used.filter((name) => !css.includes('@keyframes ' + name));
assert.deepEqual(missing, [], 'every animation has @keyframes: ' + missing.join(','));
for (const name of ['adRingA', 'adRingB', 'adRingC', 'adCore', 'adSparkA', 'adSparkB', 'adSparkC', 'adShardA', 'adShardB', 'adShardC', 'adRecoil']) {
  assert(css.includes('@keyframes ' + name), 'the ' + name + ' motion is defined');
}

// --- 1b. the second pass: a room, a lattice and shadow stars ------------------
for (const layer of ['ad-gate-vault', 'ad-gate-nodes', 'ad-gate-stars', 'ad-gate-sweep']) {
  assert(page.includes(layer), 'the card has the new ' + layer + ' layer');
  assert(css.includes('.' + layer), 'the ' + layer + ' layer has its own styles');
}
assert.equal((page.match(/class="ad-gate-vault"><i><\/i><i><\/i><i><\/i><i><\/i><i><\/i><i><\/i><\/div>/g) || []).length, 1,
  'the room is a six-walled wireframe cube');
assert.equal((page.match(/<b style="--x:/g) || []).length, 27,
  'the lattice is a 3x3x3 grid of 27 breathing cells');
assert.equal((page.match(/<div class="ad-gate-stars">\s*(?:<i><\/i>\s*){8}<\/div>/g) || []).length, 1,
  'eight shadow stars orbit the lock');
for (const name of ['adVaultSpin', 'adNodeBreathe', 'adStarOrbit', 'adSweep']) {
  assert(css.includes('@keyframes ' + name), 'the ' + name + ' motion is defined');
}
// the new layers turn on all three axes, not just one
assert(/rotateX\(90deg\) translateZ/.test(css) && /rotateY\(90deg\) translateZ/.test(css),
  'the room has floor, ceiling and side walls, not a flat frame');
// every cell carries its own place in space and its own timing
assert(/--x:-?\d+px;--y:-?\d+px;--z:-?\d+px;--t:/.test(page), 'each cell is placed in 3-D with its own tempo');
// the pointer reaches the new layers, furthest first
assert(/ad-vault-x/.test(fx) && /vault\.style\.setProperty/.test(fx), 'the room leans with the pointer');
assert(/nodes\.style\.setProperty/.test(fx) && /stars\.style\.setProperty/.test(fx),
  'the lattice and the stars lean too, by different amounts');

// --- 1c. the third pass: an orrery, monoliths, a beacon and a scan shell ------
for (const layer of ['ad-gate-orrery', 'ad-gate-monoliths', 'ad-gate-beacon', 'ad-gate-shell']) {
  assert(page.includes(layer), 'the card has the ' + layer + ' layer');
  assert(css.includes('.' + layer), 'the ' + layer + ' layer has its own styles');
}
assert.equal((page.match(/<div class="ad-gate-orrery"><i><\/i><i><\/i><i><\/i><\/div>/g) || []).length, 1,
  'the orrery is three orbits, each carrying its own moon');
assert.equal((page.match(/<div class="ad-gate-monoliths">/g) || []).length, 1,
  'three monoliths stand around the card');
assert.equal((page.match(/<div class="ad-gate-shell"><i><\/i><i><\/i><i><\/i><\/div>/g) || []).length, 1,
  'the scan shell sends three pings out of the lock');
for (const name of ['adOrreryPitch', 'adOrbitA', 'adOrbitB', 'adOrbitC', 'adMonoA', 'adMonoB', 'adMonoC', 'adBeacon', 'adShell', 'adBriefDrift', 'adBriefSweep']) {
  assert(css.includes('@keyframes ' + name), 'the ' + name + ' motion is defined');
}
// the beacon rides the card's own edge, so it needs the conic sweep to be masked
assert(/\.ad-gate-beacon::before\{[^}]*conic-gradient/.test(css), 'the beacon is a conic sweep along the edge');
assert(/mask:radial-gradient\(farthest-side,transparent calc\(100% - 2px\)/.test(css), 'the beacon is clipped to a rim, not a wash');
// the instrument answers the pointer, and reduced motion keeps its geometry
assert(/--ad-ory-x/.test(fx) && /orrery\.style\.setProperty/.test(fx), 'the orrery leans with the pointer');
assert(/monoliths\.style\.setProperty/.test(fx), 'the monoliths answer the pointer too');
assert(/\.ad-gate-orrery,\.ad-gate-orrery i,\.ad-gate-monoliths i,\s*\n?\s*\.ad-gate-beacon::before,\.ad-gate-shell i/.test(css),
  'the whole instrument stops under reduced motion');

// --- 2. the pointer drives it ------------------------------------------------
assert(/gate\.addEventListener\('pointermove', parallax\)/.test(fx), 'the card listens for the pointer');
assert(/--ad-depth-rx/.test(fx) && /--ad-depth-ry/.test(fx), 'the scene is turned by the pointer');
assert(/--ad-depth-x/.test(fx) && /--ad-depth-y/.test(fx), 'and moved sideways with it');
// three layers, three amounts — that is what makes it read as depth
assert(/is-parallax \.ad-gate-depth\{transform:translate3d\(var\(--ad-depth-x/.test(css), 'the rings move by one amount');
assert(/\* -1\.4\)/.test(css), 'the shard lattice moves the other way, further');
assert(/is-parallax \.ad-gate-lock\{transform:translateZ\(40px\) rotateY/.test(css), 'the lock keeps its depth and turns with the pointer');

// --- 3. reduced motion keeps the shape, loses the motion ---------------------
const reduced = css.slice(css.indexOf('@media(prefers-reduced-motion:reduce)'));
assert(/\.ad-depth-ring[^{]*\{animation:none!important\}/.test(reduced), 'the rings stop');
assert(/\.ad-gate-shards i\{animation:none!important\}/.test(reduced), 'the boxes stop');
assert(/\.admin-gate\.is-parallax[^{]*\{transform:none!important/.test(reduced), 'the pointer no longer moves anything');
assert(/animation:none!important/.test(reduced) && /\.ad-depth-core\{opacity:\.8\}/.test(reduced),
  'the core is still drawn, only still');
assert(!/\.ad-depth-ring\{display:none\}/.test(reduced), 'no layer is removed for reduced motion — only halted');

// --- 4. a phone keeps depth without crowding the field ----------------------
const phone = css.slice(css.indexOf('@media(max-width:520px)'));
assert(/\.ad-depth-ring-3[^{]*\{display:none\}/.test(phone), 'the outermost ring is dropped on a phone');
assert(/\.ad-depth-ring-2\{width:148px/.test(phone), 'the middle ring is kept smaller, not removed');
assert(/\.ad-gate-shards i:nth-child\(2\)/.test(phone), 'two of the three boxes are dropped');
assert(!/\.ad-depth-ring-1\{display:none\}/.test(phone), 'the main ring stays on a phone');

// --- 5. light theme is styled too -------------------------------------------
assert(/html\[data-theme="light"\] \.ad-depth-ring\{/.test(css), 'the rings have light-theme colours');
assert(/html\[data-theme="light"\] \.ad-depth-core\{/.test(css), 'so does the core');

// --- 6. decoration never touches the secret ---------------------------------
assert(!/\.value/.test(fx), 'the decoration file never reads a field value');
assert(!/fetch\(|XMLHttpRequest|sendBeacon/.test(fx), 'it never sends a request');
assert(!/console\.(log|warn|error|info)/.test(fx), 'it never logs');
assert(!/localStorage|sessionStorage|document\.cookie/.test(fx), 'it stores nothing');
assert(!/ADMIN_PASSWORD|password\s*===|password\s*==/.test(fx), 'it never compares a password');
// and the console contract the rest of the site depends on is still there
for (const id of ['admin-gate', 'admin-password', 'admin-enter', 'admin-rail', 'admin-burger', 'admin-bell']) {
  assert(new RegExp('id="' + id + '"').test(page), 'the console contract #' + id + ' is unchanged');
}
assert(/class="ad-link/.test(page), 'the rail link contract is unchanged');
assert(/data-cms-view/.test(page) && /data-manage/.test(page) && /ad-scrim/.test(page), 'the console view contracts are unchanged');

// --- 7. the controls added with the date field are thumb-sized --------------
// The console check measures every control at phone widths and asks for 40px;
// these two shortcuts and the date field are 44px so they pass by design.
assert(/\.cm-video-form \.cm-video-ghost\{min-height:44px/.test(page), 'the date shortcuts are 44px tall');
assert(/input\[type="date"\]\{min-height:44px/.test(page), 'the date field is 44px tall');
assert(/id="cms-video-date-today"/.test(page) && /id="cms-video-date-clear"/.test(page), 'both shortcuts are present');
assert(/aria-label="ভিডিওটি প্রকাশের তারিখ"/.test(page), 'the date field has a name for a screen reader');

// --- 8. the deploy workflow is honest without the Cloudflare secrets ------
// The Worker is deployed by Cloudflare's own Workers Builds on push (proved by
// /version), so the wrangler workflow must not sit red when the secrets are
// simply absent — it must say who deploys and still verify the live Worker.
const deploy = read('.github/workflows/deploy-worker.yml');
assert(/id: creds/.test(deploy), 'the deploy workflow reads its credentials into an output');
assert(/has=false/.test(deploy), 'a missing secret is reported, not assumed');
assert((deploy.match(/steps\.creds\.outputs\.has == 'true'/g) || []).length >= 3,
  'the wrangler steps only run when the secrets exist');
assert(/::notice/.test(deploy), 'it says which deploy is doing the work');
assert(/Prove the new routes are live/.test(deploy) && !/if:.*Prove the new routes/.test(deploy),
  'the live-route proof always runs, secrets or not');

// --- 8. one screen, and a scene that stays (2026-12) ------------------------
// The owner's screenshots: a whole second screen of empty colour under the card,
// then — after the first fix took the scenery away to win frames — a gate with
// nothing around it. Both are pinned here.
//
// A min-height cannot cancel a min-height on another element, so the page, the
// shell and the wrapper may only own a screen where they should:
assert(!/^\.ad-shell\{[^}]*min-height:100vh/m.test(page), 'the shell does not always claim a full screen');
assert(/\.ad-shell\{min-height:0\}/.test(page), 'the shell claims a screen only when signed in');
assert(/html\[data-admin-auth="in"\] \.ad-shell\{min-height:100vh/.test(page), 'the signed-in console still fills the screen');
assert(/html:not\(\[data-admin-auth="in"\]\) \.admin-desk\{min-height:0\}/.test(page),
  'the desk does not add a second screen of height');
// Exactly ONE element may own the screen, and it must not also carry a vertical
// padding: the round-3 screenshot showed the gap was two paddings of two
// "screen" boxes added together, not a missing rule.
const oneScreen = /html:not\(\[data-admin-auth="in"\]\) \.ad-main\{[^}]*min-height:100vh;min-height:100dvh\}/.test(page);
assert(oneScreen, 'the main owns exactly one screen for the sign-in card');
assert(/html:not\(\[data-admin-auth="in"\]\) \.ad-main\{[^}]*padding:0 16px;min-height:100vh/.test(page),
  'and owns it with no vertical padding of its own');
assert(/html:not\(\[data-admin-auth="in"\]\) \.ad-wrap\{[^}]*\n? ?padding:clamp\(18px,5vh,48px\) 16px;max-width:100%\}/.test(page),
  'the wrapper keeps the gutter');
assert(!/html:not\(\[data-admin-auth="in"\]\) \.ad-wrap\{[^}]*min-height:100v/.test(page),
  'the wrapper is not a second screen (this was the dead strip)');
assert(!/html:not\(\[data-admin-auth="in"\]\) #admin,\n?html:not\(\[data-admin-auth="in"\]\) \.ad-main\{min-height:100vh\}/.test(page),
  'the old sign-in pass no longer stacks a second 100vh on the same chain');
// a window shorter than the card must start at the top, never hide the field
assert(/@media\(max-height:680px\)\{\s*html:not\(\[data-admin-auth="in"\]\) \.ad-main\{place-items:start center;padding-block:10px\}/.test(page),
  'a short window scrolls from the top instead of centring the card off-screen');

// the scene around the card is back, and cheap:
for (const layer of ['ad-gate-floor', 'ad-gate-fog', 'ad-gate-globe', 'ad-gate-shield', 'ad-gate-dust']) {
  assert(page.includes(`html:not([data-admin-auth="in"]) .${layer}`), `the ${layer} is placed behind the card again`);
  // …and no rule of this pass turns it off again (the phone block may: a
  // phone has no room for a page-sized scene and says so at its breakpoint)
  // (the phone block inside the same pass hides three of them on purpose: a
  // phone has no room for a page-sized scene. Only the desktop rule matters.)
  const desktop = page.split('@media(max-width:1099px)')[0].slice(page.indexOf('ONE SCREEN, AND A SCENE THAT STAYS'));
  const hiddenForGate = new RegExp(`html:not\\(\\[data-admin-auth="in"\\]\\) \\.${layer}\\{[^}]*display:none`);
  assert(!hiddenForGate.test(desktop), `the ${layer} is not hidden behind the door`);
}
assert(/\.ad-gate-dust i\{filter:none!important\}/.test(page), 'no per-particle blur filter');
assert(/html:not\(\[data-admin-auth="in"\]\) \.ad-gate-floor\{animation-duration:3\.6s\}/.test(page),
  'the widest paint on the page pans at half speed');

// the lag fixes that stay:
assert(/\.ad-top\{backdrop-filter:none/.test(page), 'the sticky bar keeps no full-screen blur');
assert(/\.ad-gate-burst\{contain:layout paint\}/.test(page), 'the burst canvas is isolated for paint, not collapsed');
assert(!/contain:strict/.test(page.replace(/\/\*[\s\S]*?\*\//g, '')), 'size containment is never used on a sized canvas');
assert(/requestAnimationFrame\(function \(\) \{\s*parallax\.queued = false;/.test(fx), 'the card parallax is frame-throttled');
assert(/deep\.queued/.test(fx) && /instrument\.queued/.test(fx), 'every pointer handler is frame-throttled');
assert(/globeCanvas\.clientWidth \? window\.requestAnimationFrame\(drawGlobe\) : 0/.test(fx),
  'a globe with no box does not keep painting');
assert(/resize', function \(\) \{\s*side = sizeGlobe\(\);/.test(fx), 'the globe is measured again when the window grows');

// --- 9. a still door, and a page that cannot scroll (2026-12) --------------
// «অ্যানিমেশন নাই বললেই চলে» and «সম্পূর্ণ পেজই স্ক্রল ডাউন করা যাচ্ছে».
// Every looping layer is stopped, the two canvas loops draw one frame and exit,
// and the screen is owned by one element that clips what does not fit.
const gateCss = page.slice(page.indexOf('4. a still door'));
for (const layer of ['.ad-gate-floor', '.ad-gate-fog', '.ad-gate-globe', '.ad-gate-shield',
  '.ad-gate-dust', '.ad-gate-vault', '.ad-gate-stars', '.ad-gate-orrery', '.ad-gate-shards',
  '.ad-gate-cube', '.ad-cube', '.ad-gate-beams', '.ad-gate-scan', '.ad-gate-pedestal',
  '.ad-gate-lock', '.ad-gate-rain']) {
  assert(gateCss.includes(layer), 'the still door names ' + layer);
}
assert(/animation:none!important\}\n\/\* one frame of the scene/.test(gateCss), 'and stops them together');
// the two one-off cues that answer something the owner did are kept
assert(/html:not\(\[data-admin-auth="in"\]\) \.admin-gate\{animation:adGateIn \.3s ease-out both\}/.test(gateCss),
  'the card still arrives once');
assert(/\.admin-gate\.is-error\{border-color:#ff9685;animation:admNudge/.test(page)
  || /animation:admNudge/.test(page), 'a wrong password still shakes once');

// the page cannot scroll where the card fits, and can where it does not
assert(/html\[data-admin-page="fixed"\]/ .test(page), 'the page has a fixed state');
assert(/html\[data-admin-page="fixed"\] \.ad-main\{overflow:clip;height:100%;max-height:100dvh\}/.test(page),
  'and clips every scroll range');
assert(/html\[data-admin-page="scroll"\] \.ad-main\{place-items:start center/.test(page),
  'a short window starts at the top instead of hiding the field');
// the decision is made before the first paint, and again on resize
assert(/data-admin-page/.test(page) && /function fit\(\)/.test(page), 'one inline function decides it');
assert(/window.addEventListener\('resize', fit/.test(page), 'and re-decides on resize');
assert(/orientationchange', fit/.test(page), 'and on a rotation');

// the loops are switched off in the script, not only in the stylesheet
assert(/var still = function \(\) \{ return true; \}/.test(fx), 'the script has one still switch');
assert(/if \(still\(\)\) drawRain\(\);/.test(fx), 'the rain draws one frame and stops');
assert(/if \(reduce\(\) \|\| still\(\) \|\| document\.hidden\)/.test(fx), 'the globe draws one frame and stops');

console.log('admin gate 3-D: layers, keyframes, pointer depth, reduced motion, phone and the secret boundary pass');
