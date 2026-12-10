'use strict';
/* Every rule that paints the site gold and puts text on it.

   In the light theme --gold becomes the dark #8a5a00 — that is what makes gold
   readable as *text* on a cream page. But a rule that paints gold as a
   BACKGROUND and keeps the dark ink written for the bright dark-theme gold ends
   up with dark-on-dark. Nine separate buttons were failing that way, and each one
   had to be found by eye or by axe because the bug is split across two rules: the
   background in one place, the colour override in another.

   This test closes the hole. For each stylesheet the site loads, it collects every
   rule that paints --gold (or its light-theme value) as a background, then applies
   the light-theme overrides in order — the same cascade the browser uses — and
   checks the resulting pair against 4.5:1. A new gold button with dark ink in the
   light theme fails here instead of shipping. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const SHEETS = ['style.css', 'unified-search.css', 'scripture-style.css',
  'islamic-books.css', 'assistant.css', 'own-writing.css'];

const GOLD_LIGHT = '#8a5a00';
const hex = (value) => {
  let h = String(value).replace('#', '').trim();
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const luminance = (rgb) => {
  const f = rgb.map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
};
const ratio = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const FLOOR = 4.5;

/* Selectors are compared in the form the overrides use: no theme prefix, one
   selector at a time, whitespace collapsed. */
const normalise = (selector) => {
  /* Comments sit between rules and belong to the selector text the regex caught.
     Strip them first, then the theme prefix is genuinely at the start. */
  const withoutComments = selector.replace(/\/\*[\s\S]*?\*\//g, '');
  return withoutComments
    .replace(/^\s*html\[data-theme="light"\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
};

let painted = 0;
let lightOverrides = 0;
const failures = [];

for (const sheet of SHEETS) {
  const file = path.join(root, sheet);
  if (!fs.existsSync(file)) continue;
  /* Comments are removed up front: several of them narrate a fix and mention a
     colour, and a comment sitting between two rules would otherwise be glued to
     the next selector — splitting a multi-selector rule on commas then cuts the
     comment in half and invents selectors that do not exist. */
  const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  /* Pass 1: which selectors get a gold background, and what ink do they set?
     Everything is collected before anything is judged, so an override written
     after the background rule — or in a later block of the same file — is
     applied just as the browser would apply it. */
  const ink = new Map();
  for (const [, selectorList, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const background = (body.match(/background(?:-color)?\s*:\s*([^;]+)/i) || [])[1] || '';
    const isGold = /var\(--gold\)/i.test(background) || new RegExp(GOLD_LIGHT, 'i').test(background);
    const colour = (body.match(/(?:^|;|\s)color\s*:\s*(#[0-9a-f]{3,6})/i) || [])[1];
    const themed = /data-theme="light"/.test(selectorList);
    for (const one of selectorList.split(',')) {
      const key = normalise(one);
      if (!key) continue;
      if (!ink.has(key)) ink.set(key, { background: null, colour: null, lightColour: null });
      const entry = ink.get(key);
      if (isGold) { entry.background = background; painted++; }
      /* A later light-theme colour wins over an earlier plain one, as in CSS. */
      if (colour) {
        if (themed) { entry.lightColour = colour; lightOverrides++; }
        else entry.colour = colour;
      }
    }
  }

  /* Pass 2: judge each gold-backed selector on the ink the light theme ends with. */
  for (const [selector, entry] of ink) {
    if (!entry.background) continue;
    const finalInk = entry.lightColour || entry.colour;
    if (!finalInk) continue;                       /* inherits; nothing to judge */
    const value = ratio(hex(finalInk), hex(GOLD_LIGHT));
    if (value < FLOOR) {
      failures.push({ sheet, selector, ink: finalInk, value: value.toFixed(2) });
    }
  }
}

assert.ok(painted > 10, 'the scan found the gold rules at all (' + painted + ')');
assert.ok(lightOverrides > 5, 'and the light-theme overrides (' + lightOverrides + ')');
assert.deepEqual(failures, [],
  'dark ink on the light-theme gold:\n' + failures.map((f) =>
    '  ' + f.sheet + ' ' + f.selector + ' -> ' + f.ink + ' = ' + f.value + ':1').join('\n'));

/* The nine that were fixed must stay fixed — a named list here means a future
   stylesheet shuffle cannot quietly drop one of the overrides. */
const style = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const unified = fs.readFileSync(path.join(root, 'unified-search.css'), 'utf8');
for (const selector of ['.ask-cta', '.joinbtn', '.qmore:hover', '.sub button',
  '.comments-form button[type="submit"]', '.submit-actions button', '.sug-send button',
  '.site-closed-mark']) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  assert.ok(new RegExp('html\\[data-theme="light"\\] ' + escaped).test(style),
    selector + ' keeps its light-theme ink override');
}
assert.ok(/html\[data-theme="light"\] \.unified-form button\{color:#fffdf8\}/.test(unified),
  'the unified search button keeps its light-theme ink override');

console.log('gold surfaces: ' + painted + ' rules checked across ' + SHEETS.filter((s) => fs.existsSync(path.join(root, s))).length
  + ' stylesheets — every light-theme ink clears ' + FLOOR + ':1');
