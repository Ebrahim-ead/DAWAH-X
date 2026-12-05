#!/usr/bin/env node
'use strict';
/* The owner's console on a phone and on a laptop, in a real browser.
 *
 * The bugs this pins, all seen on the owner's phone screenshot:
 *   - after the password the rail was *stuck over* the panel: `body.admin-unlocked
 *     .ad-rail{animation:adRailIn}` ends on transform:none, which beats the
 *     drawer's translateX(-104%), so a fixed 264px rail covered the whole screen
 *     and the menu button underneath could not be pressed;
 *   - the panel itself was laid out inside the rail's 264px, because
 *     `html[data-admin-auth="in"] .ad-shell{264px 1fr}` is more specific than the
 *     phone's `.ad-shell{1fr}` — the content was a narrow strip, the rest empty;
 *   - the review tab strip ran off the right edge of the panel.
 *
 * It needs playwright-core and a Chromium. In CI the responsive job installs
 * both; run by hand without them it prints an honest skip line.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

let chromium;
try {
  ({ chromium } = require('playwright-core'));
} catch (_) {
  console.log('console responsive: skipped (playwright-core is not installed here)');
  process.exit(0);
}

const root = path.resolve(__dirname, '..');
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  const file = path.join(root, url);
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  fs.readFile(file, (error, data) => {
    if (error) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const chromePath = process.env.CHROME_PATH || (fs.existsSync('/tmp/chromium') ? '/tmp/chromium' : '/usr/bin/google-chrome');

const SHOT_DIR = process.env.TEST_ARTIFACT_DIR || null;
const shot = async (page, name) => {
  if (!SHOT_DIR) return;
  try {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(SHOT_DIR, name + '.png') });
  } catch (_) {}
};

(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  let browser;
  const problems = [];
  const check = (ok, label) => { if (!ok) problems.push(label); };
  try {
    browser = await chromium.launch({ executablePath: chromePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    for (const width of [320, 390, 430, 768, 1024, 1440]) {
      const phone = width <= 900;
      const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' });
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.hostname === '127.0.0.1') return route.continue();
        if (url.hostname === 'dawahx-assistant.www-mdrazu55555.workers.dev') {
          const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Dawahx-Token' };
          if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
          const body = { ok: true, build: 'test', routes: ['admin/own'], comments: [], questions: [], submissions: [], articles: [], events: [], videos: [], suggestions: [], suggestion_counts: { pending: 0, seen: 0, rejected: 0 } };
          return route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(body) });
        }
        return route.abort();
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => console.error('   [' + width + 'px] script error: ' + String(error.message).slice(0, 300)));
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') console.error('   [' + width + 'px] console: ' + String(message.text()).slice(0, 300));
      });
      await page.goto(base + 'admin.html', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#admin-password');

      // --- before the password: the rail is not on screen at all -------------
      const gate = await page.evaluate(() => ({
        rail: getComputedStyle(document.getElementById('admin-rail')).display,
        panel: document.getElementById('admin-panel').hidden,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }));
      check(gate.rail === 'none', `${width}: the rail is hidden before the password`);
      check(gate.panel === true, `${width}: the panels are hidden before the password`);
      check(gate.overflow <= 1, `${width}: the sign-in page does not scroll sideways (${gate.overflow}px)`);
      await shot(page, `console-${width}-gate`);

      // --- one unlock -------------------------------------------------------
      await page.fill('#admin-password', 'secret');
      await page.click('#admin-enter');
      await page.waitForFunction(() => document.documentElement.dataset.adminAuth === 'in', null, { timeout: 15000 });
      await page.waitForTimeout(400);

      // The rail must never sit over the panel unasked. This was the phone bug:
      // signed in, a fixed full-height rail covered everything.
      const opened = await page.evaluate(() => {
        const rail = document.getElementById('admin-rail');
        const box = rail.getBoundingClientRect();
        const main = document.querySelector('.ad-main').getBoundingClientRect();
        return {
          railOpen: document.body.classList.contains('ad-rail-open'),
          railRight: Math.round(box.right),
          railWidth: Math.round(box.width),
          mainWidth: Math.round(main.width),
          viewport: innerWidth,
        };
      });
      check(!opened.railOpen, `${width}: signing in does not leave the drawer open`);
      if (phone) {
        check(opened.railRight <= 0, `${width}: the rail starts off-canvas (right edge ${opened.railRight})`);
        check(opened.mainWidth >= opened.viewport - 2, `${width}: the panel uses the full width (${opened.mainWidth}/${opened.viewport})`);
      } else {
        check(opened.railWidth >= 260 && opened.railWidth <= 300, `${width}: the rail is docked at its own width (${opened.railWidth})`);
        check(opened.mainWidth >= opened.viewport - opened.railWidth - 2, `${width}: the panel fills the rest of the screen`);
      }
      await shot(page, `console-${width}-overview`);

      // --- the burger, only where the rail is a drawer ----------------------
      if (phone) {
        const burger = await page.locator('#admin-burger').boundingBox();
        check(burger && burger.height >= 40 && burger.width >= 40, `${width}: the drawer button is a real touch target`);
        await page.locator('#admin-burger').click();
        await page.waitForTimeout(400);
        const drawer = await page.evaluate(() => {
          const box = document.getElementById('admin-rail').getBoundingClientRect();
          return { open: document.body.classList.contains('ad-rail-open'), left: Math.round(box.left), width: Math.round(box.width), scrim: Boolean(document.querySelector('.ad-scrim')) };
        });
        check(drawer.open && drawer.left === 0, `${width}: the burger opens the drawer`);
        check(drawer.scrim, `${width}: a scrim sits behind the drawer`);
        check(drawer.width <= Math.round(0.85 * width) + 1, `${width}: the drawer leaves the page visible (${drawer.width} of ${width}px)`);
        const entry = await page.locator('#admin-rail .ad-link').first().boundingBox();
        check(entry && entry.height >= 44, `${width}: every drawer entry is a 44px target`);
        await shot(page, `console-${width}-drawer`);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(350);
        check(!(await page.evaluate(() => document.body.classList.contains('ad-rail-open'))), `${width}: Escape closes the drawer`);

        // A tap on an entry opens its panel *and* puts the drawer away, so the
        // owner never has to close it by hand to see what they picked.
        await page.locator('#admin-burger').click();
        await page.waitForTimeout(350);
        await page.locator('#admin-rail .ad-link[data-cms-view="collection"]').click();
        await page.waitForTimeout(450);
        const afterPick = await page.evaluate(() => ({
          open: document.body.classList.contains('ad-rail-open'),
          shown: [...document.querySelectorAll('.cm-view')].filter((node) => !node.hidden).map((node) => node.id),
        }));
        check(!afterPick.open, `${width}: picking an entry closes the drawer`);
        check(afterPick.shown.length === 1 && afterPick.shown[0] === 'cms-view-collection', `${width}: the entry it picked is the panel on screen`);
      }

      // --- every section, measured -----------------------------------------
      // «failed» and «suggestions» are queues of their own inside the manage view;
      // they are measured like the rest so a new panel cannot overflow a phone.
      for (const [key, view] of [['overview', 'cms-view-overview'], ['collection', 'cms-view-collection'], ['youtube', 'cms-view-youtube'], ['comments', 'cms-view-manage'], ['questions', 'cms-view-manage'], ['writings', 'cms-view-manage'], ['own', 'cms-view-manage'], ['failed', 'cms-view-manage'], ['suggestions', 'cms-view-manage']]) {
        const selector = ['.ad-link[data-manage="' + key + '"]', '.ad-link[data-cms-view="' + key + '"]'].join(',');
        await page.evaluate((sel) => document.querySelector(sel).click(), selector);
        await page.waitForTimeout(500);
        const measured = await page.evaluate(() => {
          const out = { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [], small: [], shown: [] };
          out.shown = [...document.querySelectorAll('.cm-view')].filter((node) => !node.hidden).map((node) => node.id);
          for (const el of document.querySelectorAll('.cm-view *, .ad-top *')) {
            const box = el.getBoundingClientRect();
            if (!box.width || !box.height) continue;
            if (box.right > innerWidth + 1 || box.left < -1) out.wide.push((el.tagName + '.' + String(el.className)).slice(0, 60) + ' ' + Math.round(box.left) + '→' + Math.round(box.right));
            // Only real controls count: inline links in prose have no box of
            // their own, and a wide screen is worked with a mouse, so a 32px
            // button there is fine (WCAG asks for 24px). A phone must offer 40.
            const interactive = el.matches('button, input[type="submit"], select, textarea')
              || (el.matches('a, summary') && getComputedStyle(el).display !== 'inline');
            const floor = innerWidth <= 900 ? 40 : 24;
            // A link that wraps inside a sentence is prose, not a control.
            // A link that is a plain line of text inside a sentence is prose, not
            // a control: it has no padding, background or border of its own.
            const style = getComputedStyle(el);
            const prose = el.tagName === 'A' && style.backgroundColor === 'rgba(0, 0, 0, 0)'
              && style.borderTopWidth === '0px' && style.paddingTop === '0px';
            // A checkbox is not pressed with the thumb but ticked with «x» or a
            // deliberate tap: WCAG's 24px floor applies, not the 40px button one.
            const tick = el.matches('input[type="checkbox"], input[type="radio"]');
            const own = tick ? Math.min(box.height, box.width) : box.height;
            const need = tick ? 24 : floor;
            if (interactive && !prose && !el.matches('.ad-top-brand') && own < need) out.small.push((el.tagName + '.' + String(el.className)).slice(0, 60) + ' h=' + Math.round(box.height) + ' w=' + Math.round(box.width));
          }
          return out;
        });
        check(measured.shown.length === 1 && measured.shown[0] === view, `${width}/${key}: one panel at a time (${measured.shown.join(',')})`);
        check(measured.overflow <= 1, `${width}/${key}: no sideways scroll (${measured.overflow}px)`);
        check(measured.wide.length === 0, `${width}/${key}: nothing runs off the screen — ${measured.wide.join(' | ')}`);
        // Small decorative links are allowed; the *controls* the owner presses
        // in a panel must be usable with a thumb.
        const tiny = measured.small.filter((line) => !/\.ad-theme|\.ad-top-brand/.test(line));
        check(tiny.length === 0, `${width}/${key}: controls are thumb-sized — ${tiny.join(' | ')}`);
        await shot(page, `console-${width}-${key}`);
      }

      // --- the review tab strip stays inside its panel ----------------------
      const tabs = await page.evaluate(() => {
        const strip = document.querySelector('.admin-tabs');
        if (!strip) return null;
        const panel = strip.parentElement.getBoundingClientRect();
        const box = strip.getBoundingClientRect();
        const buttons = [...strip.querySelectorAll('button')].map((button) => button.getBoundingClientRect());
        return {
          inside: box.left >= panel.left - 1 && box.right <= panel.right + 1,
          clipped: strip.scrollWidth > strip.clientWidth + 1,
          buttonsInside: buttons.every((b) => b.right <= panel.right + 1 && b.left >= panel.left - 1),
          tallest: Math.round(Math.min(...buttons.map((b) => b.height))),
        };
      });
      if (tabs) {
        check(tabs.inside && tabs.buttonsInside, `${width}: the review tabs stay inside the panel`);
        check(!tabs.clipped, `${width}: no review tab is hidden off the edge`);
        check(tabs.tallest >= (phone ? 40 : 24), `${width}: review tabs are pressable (${tabs.tallest}px)`);
      }

      if (phone) {
        // --- the rest of the drawer works with a thumb --------------------
        // The bar is above the drawer, so the bell is always tappable.
        // the bell goes where the work is, and it is reachable on a phone
        await page.locator('#admin-bell').click();
        await page.waitForTimeout(450);
        const afterBell = await page.evaluate(() => ({
          shown: [...document.querySelectorAll('.cm-view')].filter((node) => !node.hidden).map((node) => node.id),
          open: document.body.classList.contains('ad-rail-open'),
        }));
        check(afterBell.shown.length === 1 && afterBell.shown[0] === 'cms-view-manage', `${width}: the bell opens the work list`);

        // the theme button flips the page and stays inside the drawer
        const before = await page.evaluate(() => document.documentElement.dataset.theme || 'dark');
        if (!(await page.evaluate(() => document.body.classList.contains('ad-rail-open')))) {
          await page.locator('#admin-burger').click();
          await page.waitForTimeout(350);
        }
        await page.locator('.ad-rail .ad-theme').click();
        await page.waitForTimeout(300);
        const after = await page.evaluate(() => document.documentElement.dataset.theme || 'dark');
        check(after !== before, `${width}: the theme button in the drawer flips the theme`);

        // signing out closes everything and the drawer is gone with it
        await page.locator('#admin-signout').click();
        await page.waitForTimeout(400);
        const out = await page.evaluate(() => ({
          auth: document.documentElement.dataset.adminAuth,
          rail: getComputedStyle(document.getElementById('admin-rail')).display,
          open: document.body.classList.contains('ad-rail-open'),
          scrim: Boolean(document.querySelector('.ad-scrim')),
          gate: !document.getElementById('admin-gate').hidden,
        }));
        check(out.auth === 'out' && out.gate, `${width}: signing out brings the password card back`);
        check(out.rail === 'none' && !out.open && !out.scrim, `${width}: signing out closes the drawer and its scrim`);
      }

      check(errors.length === 0, `${width}: no script errors — ${errors.join(' | ')}`);
      await context.close();
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
  if (problems.length) {
    for (const problem of problems) console.error(' - ' + problem);
    throw new Error(`the console does not work at every width: ${problems.length} problem(s)`);
  }
  console.log('console responsive: 320/390/430/768/1024/1440 — drawer closed on unlock, burger/entry/Escape/sign-out all work by touch, one panel at a time, nothing off-screen, thumb-sized controls');
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
