'use strict';
// The submission form and the owner review page carry a decorative motion
// layer (entrance, stagger, hover, busy and error states). Nothing here may
// change the contract the Worker depends on: the same ids and field names,
// plain-text rendering, no storage of the password, and every animation must
// switch off for readers who ask for reduced motion.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const css = read('style.css');
const submitHtml = read('submit-writing.html');
const submitJs = read('submit-writing.js');
const adminHtml = read('admin.html');
const adminJs = read('admin.js');

// 1. The motion layer exists and every custom animation is declared.
assert(/\/\* ===== .*অ্যানিমেশন স্তর/.test(css), 'the motion layer is a named block in style.css');
for (const name of ['peIn', 'pePop', 'peSheen', 'peRule', 'peBeat', 'peSpin', 'peShake', 'peSweep', 'peAurora', 'peLine']) {
  assert(new RegExp(`@keyframes ${name}\\{`).test(css), `@keyframes ${name} is declared`);
}
// Every animation the file uses must resolve to a declared keyframe.
const declared = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map(m => m[1]));
const used = new Set([...css.matchAll(/animation:\s*([\w-]+)\s/g)].map(m => m[1]).filter(n => !/^(none|inherit|initial)$/.test(n)));
const missing = [...used].filter(n => !declared.has(n));
assert.deepEqual(missing, [], 'no animation refers to a missing keyframe: ' + missing.join(', '));

// 2. Reduced motion is honoured for the whole layer, and the styled headline
//    falls back to a solid colour so the text can never disappear.
const reduced = css.slice(css.lastIndexOf('@media(prefers-reduced-motion:reduce){'));
assert(/\.submit-row,/.test(reduced), 'the reduced-motion block covers the form rows');
assert(/\.submit-actions button\[data-busy\]::after/.test(reduced), 'the busy spinner is switched off');
assert(/\.submit-intro h1\{-webkit-text-fill-color:currentColor;background:none\}/.test(reduced), 'the gradient headline becomes solid text');
// The console has its own scoped sheet now; its motion must honour the same
// preference there, or the review page would be the one page that ignores it.
const consoleReduced = adminHtml.slice(adminHtml.indexOf('@media(prefers-reduced-motion:reduce)'));
assert(/\.admin-card\.is-fresh/.test(consoleReduced), 'the console switches off its review-card entrance');
assert(/\.admin-head/.test(consoleReduced) && /animation:none!important/.test(consoleReduced), 'the console switches off its own entrance');
assert(!/animation:[^!]*!important/.test(reduced.replace(/animation:none!important/g, '')), 'reduced motion only ever sets animation:none');

// 3. The submission form keeps every field the Worker validates, plus the new
//    decorative progress bar, which must stay out of the accessibility tree.
for (const name of ['name', 'email', 'title', 'section', 'body', 'own', 'website']) {
  assert(new RegExp(`name="${name}"`).test(submitHtml), `submit-writing.html still posts ${name}`);
}
assert(/id="submit-form"/.test(submitHtml) && /id="sw-submit"/.test(submitHtml));
assert(/<div aria-hidden="true" class="submit-progress" data-submit-progress><\/div>/.test(submitHtml), 'the progress bar is decorative and hidden from screen readers');
assert(submitHtml.indexOf('data-submit-progress') < submitHtml.indexOf('data-submit-count'), 'the bar sits above the character count');

// 4. The counter animates but stays plain text, and the number format is Bengali.
assert(/textContent = `\$\{bn\.format/.test(submitJs), 'the counter writes text, never markup');
assert(!/innerHTML/.test(submitJs), 'submit-writing.js must not build markup');
assert(/new Intl\.NumberFormat\('bn-BD'\)/.test(submitJs), 'counts are formatted in Bengali digits');
assert(/--read-progress/.test(submitJs), 'the progress bar is driven by the same character count');
assert(/reduceMotion/.test(submitJs) && /prefers-reduced-motion: reduce/.test(submitJs), 'the script honours reduced motion before animating');
assert(/submitBtn\.dataset\.busy/.test(submitJs) && /form\.setAttribute\('aria-busy', 'true'\)/.test(submitJs), 'sending shows a busy state');
assert(/delete submitBtn\.dataset\.busy/.test(submitJs) && /form\.removeAttribute\('aria-busy'\)/.test(submitJs), 'the busy state is always cleared');
assert(/is-error/.test(submitJs), 'a rejected submit shakes the form');

// 5. The review page still gates on the password, stores nothing and shakes on
//    a wrong one; its cards are still built with textContent only.
assert(!/localStorage|sessionStorage/.test(adminJs), 'the owner password is never stored');
assert(/shakeGate/.test(adminJs) && /prefers-reduced-motion: reduce/.test(adminJs), 'the shake is optional and disabled for reduced motion');
assert(/textContent = text/.test(adminJs) && !/innerHTML/.test(adminJs), 'review cards are plain text');
assert(/id="admin-password"/.test(adminHtml) && /type="password"/.test(adminHtml));
assert(/id="admin-gate"/.test(adminHtml) && /id="admin-panel"/.test(adminHtml) && /id="admin-list"/.test(adminHtml));
assert(/noindex,nofollow/.test(adminHtml), 'the review page stays out of search engines');
// Every id the review script asks for still exists in its page.
const ids = [...adminJs.matchAll(/getElementById\('([^']+)'\)/g)].map(m => m[1]);
for (const id of new Set(ids)) assert(adminHtml.includes(`id="${id}"`), `admin.html still has #${id}`);

// 6. The pages keep the theme hooks the motion layer styles against.
for (const page of [submitHtml, adminHtml]) assert(/data-theme/.test(page), 'theme is set before paint');
assert(/html\[data-theme="light"\] \.submit-writing/.test(css), 'the layer has light-theme colours');
assert(/html\[data-theme="light"\] \.ad-page\{/.test(adminHtml), 'the console has its own light theme too');
assert(/color-mix\(in srgb/.test(css) || /--pe:/.test(css), 'the layer borrows the page palette');

// 7. The service worker cache version was bumped, so returning readers get the
//    new stylesheet instead of the previous one.
assert(/const VERSION='v\d+'/.test(read('sw.js')));

console.log('reader pages motion: entrance/stagger layer, Bengali counter and progress bar, busy and error states, reduced-motion fallback and unchanged form contract pass');
