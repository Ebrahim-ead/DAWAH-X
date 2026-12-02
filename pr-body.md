The four screenshots the owner sent, plus what the audit found underneath them.

## Picture by picture

1. **The burger did nothing.** The drawer is now one function (`window.DawahxRail`) owned by `admin-cms.js`, with 42px controls on a phone. It closes on the scrim, Escape, any rail entry, or a wider window, and an open drawer locks page scroll behind it.
2. **The sign-in card was broken.** A stretched `100vh` grid pulled the card open and let its horizon canvas show as a stray band above it. The card is centred by a flex column now and the canvas is clipped to it, with a one-shot premium entrance (a lift, a soft gold edge, a single sheen) that is switched off entirely under `prefers-reduced-motion`.
3. **The header strip is gone.** The horizontal tab strip (`.cm-bar`) was a second copy of the rail, so it is removed; the top bar survives only below 900px as the drawer button strip. The signed-in name, the theme switch and «বেরিয়ে যান» moved into the rail.
4. **The overlapping text is fixed.** The rail's four-line note is a small `<details>` with its own padding and the last entry is no longer hidden under the scrollbar.

## Real bugs found in the audit

- `admin.js` set `panel.hidden` on a binding that did not exist yet, so **every 401 path threw**: the console stayed half open with a dead secret and no message.
- The burger, bell, sign-out and diagnostics entry each had a listener in **both** console scripts — one press ran two different actions.
- `window.DawahxConsole` was overwritten rather than merged, which dropped the panel router: the overview's «দ্রুত কাজ» rows were dead buttons.
- The review half's wrong-password path never closed the page; a failed video fetch wiped the rows already on screen; `loadCounts()` asked `/admin/own` for `status:pending` (no such state) so that badge always read zero; «সংযোগ পরীক্ষা» opened nothing at all.

## Checks

- `node tools/run-tests.cjs` → All 95 regression tests passed.
- `tests/one-console.cjs` (jsdom, stubbed Worker) now drives the drawer, the quick rows and the probe panel, and pins the one-handler-per-control rule.
- `node tools/check-site.cjs` → ✓ 248 pages.
- `sw.js` → v109.
