'use strict';
/* The phone drawer must never ride up with the smart header.

   What the owner saw: with the menu open, scrolling lifted the whole menu —
   the burger button and the panel — off the top of the screen, and the page
   text showed through the gap. Three separate things were wrong together:

     1. the drawer was `position:absolute` inside the sticky header, so it was
        positioned against the header and moved with it;
     2. the shared header hides itself while the reader scrolls down
        (`header.top.is-away{transform:translateY(-102%)}`), and an open drawer
        went with it;
     3. the scroll handler only cleared `is-away` on its next animation frame,
        so between the tap and that frame the reader saw the panel already
        slipping away.

   This test reads the two stylesheets and the two shell scripts for the
   arrangement that fixes it. It is deliberately about the *shape* of the fix
   rather than a pixel value: the bar's height is measured at runtime, because
   it is 58–72px depending on the breakpoint.

   The browser check that would prove it visually is
   tools/check-responsive-browser.cjs; this one runs everywhere, including here,
   where no browser can start. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const effects = fs.readFileSync(path.join(root, 'effects.js'), 'utf8');
const shell = fs.readFileSync(path.join(root, 'scripture-shell.js'), 'utf8');

/* --- 1. the drawer is fixed, not positioned against the header ------------- */
const phone = css.slice(css.indexOf('@media(max-width:1099px)'));
assert(phone.includes('#menu{position:fixed'), 'the phone drawer is position:fixed');
assert(!/#menu\{position:absolute/.test(css),
  'no rule puts the drawer back under the header\'s own coordinate space');

/* --- 1b. nothing re-anchors it afterwards -------------------------------- */
/* A later rule set `top:calc(100% + 8px)` on the same id for sizing, which
   quietly undid the fix: `top:100%` is measured against the header's own box,
   so the drawer went back to riding the sliding header. Exactly one `top` may
   target #menu itself. */
{
  const tops = [...css.matchAll(/#menu\{[^}]*?\btop\s*:/g)].length;
  assert.equal(tops, 1, 'only one rule sets the drawer\'s top (found ' + tops + ')');
  assert(!/#menu\{[^}]*\btop:calc\(100%/.test(css),
    'no rule anchors the drawer to the header box with top:100%');
}

/* --- 2. and it hangs below the bar by the bar's measured height ------------ */
assert(/\-\-topbar-h/.test(phone), 'the drawer top is offset by a measured height');
assert(/top:calc\(env\(safe-area-inset-top,0px\) \+ var\(--topbar-h,/.test(phone),
  'the offset falls back to something sane before the first measurement');

/* --- 3. the header cannot slide away while the drawer is open -------------- */
assert(/header\.top:has\(#menu\.open\)\{transform:none\}/.test(css),
  'an open drawer pins the header open (CSS backstop)');

/* --- 4. both shells measure the bar and pin it ---------------------------- */
for (const [name, source] of [['effects.js', effects], ['scripture-shell.js', shell]]) {
  assert(/--topbar-h/.test(source), name + ': measures the bar height');
  assert(/getBoundingClientRect\(\)\.height/.test(source), name + ': from the real box');
  assert(/is-away/.test(source), name + ': knows the header can slide away');
  assert(/classList\.remove\('is-away'\)/.test(source), name + ': and clears it for the drawer');
}

/* --- 5. the scroll handler resets its accumulator, not just the class ------ */
assert(/setAway\(false\);away=0/.test(effects),
  'effects.js: returning the header also resets the scroll accumulator');

/* --- 6. the drawer is pinned the moment it opens, not a frame later -------- */
const pinAt = effects.indexOf('pinHeader');
assert(pinAt > 0, 'effects.js: opening the drawer pins the header in the same frame');
assert(/const syncMenu=\(\)=>\{[^}]*menuNode\.classList\.contains\('open'\)[^}]*pinHeader\(\)/.test(effects),
  'effects.js: the pin happens inside the open check');

/* --- 7. the desktop bar is untouched -------------------------------------- */
const desktop = css.indexOf('@media(min-width:1100px)');
assert(desktop > 0, 'the desktop block still exists');
const desktopBlock = css.slice(desktop, css.indexOf('@media(max-width:1099px)', desktop) + 1 || undefined);
const fixedBeforeDesktop = css.slice(0, desktop).includes('#menu{position:fixed');
assert(!fixedBeforeDesktop, 'no fixed drawer leaks into the desktop layout');

/* --- 8. the lock is on the root element, where scrolling actually happens -- */
/* `body{overflow:hidden}` never stopped the page from scrolling: the scrolling
   element is <html>, so the body rule was honoured as a block box, not as a
   viewport lock. The drawer therefore locked nothing and the page scrolled
   under it — the second half of the reported bug. */
assert(/html\.menu-open[^{]*\{[^}]*overflow:hidden/.test(css) || /html\.menu-open,body\.menu-open\{overflow:hidden\}/.test(css),
  'the root element is locked while the drawer is open');
assert(/html\.menu-open\{[^}]*overscroll-behavior:contain/.test(css),
  'and the rubber-band scroll is stopped too');
assert(/html\.menu-open\{[^}]*scrollbar-gutter:stable/.test(css),
  'and the scrollbar gutter is reserved while open, so the page does not shift');
for (const [name, source] of [['effects.js', effects], ['scripture-shell.js', shell]]) {
  assert(/\.classList\.toggle\('menu-open',\s*open\)/.test(source),
    name + ': sets the lock class from the same open state');
  assert(/documentElement\.classList\.toggle\('menu-open'/.test(source) || /root\.classList\.toggle\('menu-open'/.test(source),
    name + ': writes it on the root element, not only the body');
}

console.log('phone drawer: fixed below the measured bar, header pinned while open,'
  + ' scroll accumulator reset — both shells');
