'use strict';
/* The owner's second bug list (2026-12): floating buttons, the ask form, the
   search panel, the surah filter, reveal flashes, external links and the
   double arrow. Each item is pinned here so it cannot come back quietly. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const css = read('style.css');
const assistantCss = read('assistant.css');
const app = read('app.js');

// --- 1. nothing floats on top of the page's own words -------------------------
// The bottom band is no longer paid for with empty page: the footer ends with its
// text and the floating buttons are tucked away while that text is on screen.
assert(!/footer#footer\{padding-bottom:1[34][0-9]px\}/.test(css), 'the empty strip under the last footer line is gone');
assert(/footer#footer\{padding-bottom:34px\}/.test(css), 'the page ends where its text ends');
assert(/@media \(max-width:700px\)\{footer \.copy\{padding-right:58px;min-height:44px\}footer#footer\{padding-bottom:30px\}\}/.test(css), 'phones end the same way');
assert(/footer \.copy\{padding-right:62px;min-height:44px\}/.test(css), 'the rights line still keeps clear of the back-to-top button during the fade');
assert(/html\.footer-end :is\(\.back-to-top,\.dxa-trigger\)\{opacity:0;visibility:hidden;pointer-events:none/.test(css), 'the arrow and the AI card step out of the last strip');
assert(/html\.footer-end body\.dxa-open \.dxa-trigger\{opacity:1;visibility:visible;pointer-events:auto\}/.test(css), 'an open conversation is not page furniture — its card stays');
assert(/documentElement\.classList\.toggle\('footer-end'/.test(read('effects.js')), 'effects.js marks the last 140px of the scroll');
assert(/documentElement\.classList\.toggle\('footer-end'/.test(read('assistant.js')), 'the two reader pages, which never load effects.js, tuck the card themselves');
// The AI button shrinks on a phone and gets smaller still on the narrowest ones.
assert(/@media\(max-width:700px\)\{\.dxa-trigger\{width:46px;height:46px;left:14px;bottom:14px\}\}/.test(assistantCss));
assert(/@media\(max-width:380px\)\{\.dxa-trigger\{width:42px;height:42px\}\}/.test(assistantCss));
// The chat panel stays inside a phone viewport and starts below the header.
assert(/@media\(max-width:700px\)\{\.dxa-panel\{left:8px;right:8px;width:auto/.test(assistantCss), 'the panel is inset from both edges on a phone');
/* The height used to subtract a hard-coded 104/118px guess at the header. It
   now subtracts the measured `--topbar-h` (set by effects.js from the real
   header box), so it is correct even when the header wraps to two lines. */
assert(/height:min\(7\d?dvh,calc\(100dvh - var\(--topbar-h,66px\) - \d+px\)\)/.test(assistantCss),
  'and never taller than the room under the header');
// One focus ring, not two: the textarea hands the ring to its frame.
assert(/\.dxa-form:focus-within\{outline:2px solid #c49a36/.test(assistantCss), 'the input frame draws the ring');
assert(/\.dxa-form textarea:focus-visible\{outline:0!important;box-shadow:none!important\}/.test(assistantCss), 'the textarea itself does not draw a second one');
assert(/body\.dxa-open \.dxa-trigger\{bottom:max\(6px,env\(safe-area-inset-bottom\)\)\}/.test(assistantCss), 'the button steps out of the way when the panel is open');
assert(/classList\.add\('dxa-open'\)/.test(read('assistant.js')) && /classList\.remove\('dxa-open'\)/.test(read('assistant.js')));

// --- 2. the ask form is a real form ------------------------------------------
const ask = read('ask.html');
assert(/<form class="askbox"[^>]*id="ask-form"[^>]*novalidate=""/.test(ask), 'the ask fields live in a <form>');
assert(/id="askbtn" type="submit"/.test(ask), 'the button submits that form');
assert(/form\.addEventListener\("submit",event=>\{event\.preventDefault\(\);send\(\)\}\)/.test(app), 'one submit handler, and it never navigates');
assert(/else btn\.addEventListener\("click",send\)/.test(app), 'an older cached page without the form still works');

// --- 3. the search panel: the real count from the first paint, no duplicate chip
assert(!/20005/.test(app), 'the stale «২০,০০৫» guess is gone');
assert(/total\(\)\{return this\.n\|\|0\}/.test(app), 'the count is the real one, or nothing');
assert(/countText\(\)\{const n=this\.total\(\)/.test(app), 'and it is written by one helper');
assert(/const seen=new Set\(rec\.map\(t=>foldBn\(t\)\)\)/.test(app), 'a recent search is not repeated under popular topics');
assert(/if\(this\.dlg&&this\.dlg\.open&&this\.input&&!this\.input\.value\.trim\(\)\)this\.idle\(\)/.test(app), 'the open panel repaints that line when the number arrives');

// --- 4. the Quran surah list filters as you type -----------------------------
const scripture = read('scripture-app.js');
assert(/data-action="surah-find"/.test(scripture), 'the surah list has a name box');
assert(/addEventListener\('input', function \(e\)/.test(scripture), 'and it filters on every keystroke');
assert(/function foldSurahText/.test(scripture), 'Bengali marks are folded so «ফাতিহা» matches');
assert(/state\.surahFilter/.test(scripture), 'the box also works after a re-render');
assert(/surah-find/.test(read('scripture-style.css')), 'and it is styled');

// --- 5. no blank flash while a reveal settles --------------------------------
const effects = read('effects.js');
assert(/const revealSoon=\(\)=>/.test(effects), 'a viewport-proximity pass shows what is about to scroll in');
assert(/if\(r\.top<limit&&r\.bottom>-window\.innerHeight\)/.test(effects), 'it looks one screen ahead, not at the whole page');
assert(/if\(reduceMotion\)return;/.test(effects), '«চলাচল কম» is respected');
assert(/document\.fonts\.ready\.then\(revealSoon\)/.test(effects), 'a late web font cannot leave a hole');

// --- 6. external links all open a new tab, consistently ---------------------
assert(!/target="_self"/.test(read('index.html')), 'the home page has no same-tab external link');
for (const page of ['contact.html', 'about.html', 'answers.html']) {
  const html = read(page);
  for (const m of html.matchAll(/<a\b[^>]*href="https?:\/\/[^"]*"[^>]*>/g)) {
    assert(/target="_blank"/.test(m[0]), `${page}: ${m[0].slice(0, 60)} should open a new tab`);
  }
}

// --- 7. no double arrow on the search selects -------------------------------
const usCss = read('unified-search.css');
const i = usCss.indexOf('.unified-filters select{-webkit-appearance:none');
assert(i >= 0, 'the custom arrow is still drawn');
assert(/-moz-appearance:none/.test(usCss.slice(i, i + 200)), 'every engine hides its own arrow first');
// One real choice per option value: no two «value="all"» rows.
const unified = read('tools/build-unified-page.cjs');
assert(!/সব প্রশ্নোত্তর<\/option>/.test(unified), 'the duplicate «সব প্রশ্নোত্তর» option is gone');

// --- 8. a static heading is never empty -------------------------------------
assert(!/লোড হচ্ছে…<\/h1>/.test(read('islamic-book-read.html')), 'the book reader has a heading before the script runs');
assert(!/লোড হচ্ছে…<\/h1>/.test(read('islamic-book-collection.html')), 'so does the collection page');

console.log('reader polish: floating buttons, ask form, search panel, surah filter, reveal, links and arrows pass');
