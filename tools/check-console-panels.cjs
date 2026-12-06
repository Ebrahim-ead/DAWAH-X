'use strict';
// Walks every panel of the owner console at phone and laptop widths, in both
// themes, with stubbed Worker answers. It is the sweep the owner asked for
// ("once everything is done, check the console again for bugs"), turned into
// something that runs on every push.
//
// It checks four things that jsdom cannot see:
//   1. nothing inside a panel sticks out past the viewport or the page sideways
//   2. exactly one panel is open at a time and the rail lights one entry
//   3. the status chips are never squeezed into an ellipsis
//   4. no script error of our own (network failures for the Worker preview are
//      expected in this sandbox and ignored)
const path = require('node:path');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME_PATH || '';
const ARTIFACTS = process.env.TEST_ARTIFACT_DIR || '';

let playwright;
try {
  playwright = require('playwright-core');
} catch (_) {
  console.log('console panels: skipped (playwright-core is not installed here; the responsive-browser CI job runs it)');
  process.exit(0);
}

const http = require('node:http');
const fs = require('node:fs');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg', '.png': 'image/png',
};

const serve = () => http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  fs.readFile(file, (error, body) => {
    if (error) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
});

const NOW = Date.now();
// The shapes the Worker really returns in the console: comments carry an
// article, questions a question, writings a title, own writing a status.
const DATA = {
  comments: [{ id: 'c1', name: 'আব্দুল্লাহ', article: 'আল-কুরআন', body: 'আলহামদুলিল্লাহ, খুব উপকারী লেখা।', status: 'pending', created_at: NOW - 3600e3 }],
  questions: [{ id: 'q1', name: 'সাকিব', email: '', question: 'নামাজের সময় কীভাবে ঠিক রাখব? এই প্রশ্নটি লম্বা হলে সারিতে ভেঙে যাবে।', answer: '', status: 'pending', created_at: NOW - 86e6 }],
  writings: [{ id: 'w1', name: 'ফাতিমা', title: 'সাবর ও শোকর', body: 'লেখাটির মূলভাব এখানে দেখা যাবে।', status: 'pending', created_at: NOW - 172e6 }],
  own: [{ id: 'o1', title: 'আমার লেখা', status: 'draft', kind: 'প্রবন্ধ', created_at: NOW - 600e3 }],
  videos: [],
};

async function run() {
  const server = serve().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await playwright.chromium.launch(CHROME ? { executablePath: CHROME } : {});
  const failures = [];
  const note = (text) => failures.push(text);

  for (const [width, height, tag] of [[390, 844, 'phone'], [1440, 950, 'laptop']]) {
    for (const scheme of ['dark', 'light']) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message.slice(0, 160)));
      page.on('console', (message) => {
        const text = message.text();
        // Resource failures are reported as errors too; they are not console bugs.
        if (message.type() !== 'error' || /Failed to load resource|ERR_|net::|https?:\/\//.test(text)) return;
        errors.push(text.slice(0, 160));
      });
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        // The console POSTs JSON with an `X-Dawahx-Token` header, which makes every
        // request non-simple: the browser asks with OPTIONS first. Answering that
        // with the full allow-list is what lets the stubbed answers below be read
        // at all — without it the record looked empty in CI while it painted fine
        // in jsdom, which answers without CORS.
        if (route.request().method() === 'OPTIONS') {
          return route.fulfill({
            status: 204,
            headers: {
              'access-control-allow-origin': '*',
              'access-control-allow-headers': '*',
              'access-control-allow-methods': 'GET, POST, OPTIONS',
            },
          });
        }
        // The Worker lives on another origin: its /admin/* routes are stubbed
        // here, whatever the host. Everything else outside the local server (the
        // AI gossip, YouTube stills) is aborted, so a half-open outside request
        // cannot report its own failure as if it were the console's.
        // «সাইট বন্ধকরণ» asks the owner route, which is not under /admin/: answer
        // it with "open, nothing booked" so the section is checked with a real
        // state instead of an error.
        if (url.pathname === '/owner/site-status') {
          // «বন্ধ-খোলার রেকর্ড» asks with `action: 'history'`: answer with a few
          // rows shaped exactly like the timeline view, so the panel is checked
          // filled rather than empty. The rest of the route answers "open".
          let asked = {};
          try { asked = JSON.parse(route.request().postData() || '{}'); } catch (_) { asked = {}; }
          const state = { ok: true, closed: false, until: 0, reason: '', since: 0, opened_at: 0, scheduled: false, starts_at: 0, starts_in: 0, now: Date.now() };
          if (asked.action === 'history') {
            state.events = [
              { id: 3, at: Date.now() - 600e3, at_dhaka: '2026-12-01 21:47:00', action: 'closed', what_happened: 'সাইট বন্ধ করা হলো', reason: 'রক্ষণাবেক্ষণ', start_dhaka: '2026-12-01 21:47:00', open_dhaka: '2026-12-01 22:47:00', prev_open_dhaka: '', source: 'trigger' },
              { id: 2, at: Date.now() - 86400e3, at_dhaka: '2026-11-30 08:05:00', action: 'scheduled', what_happened: 'ভবিষ্যতের জন্য বন্ধ নির্ধারিত হলো', reason: '', start_dhaka: '2026-12-01 21:47:00', open_dhaka: '2026-12-01 22:47:00', prev_open_dhaka: '', source: 'trigger' },
              { id: 1, at: Date.now() - 172800e3, at_dhaka: '2026-11-29 16:20:00', action: 'opened_early', what_happened: 'নির্ধারিত সময়ের আগেই চালু করা হলো', reason: '', start_dhaka: '', open_dhaka: '2026-11-29 16:20:00', prev_open_dhaka: '2026-11-29 19:00:00', source: 'trigger' },
            ];
          }
          return route.fulfill({
            status: 200, contentType: 'application/json',
            headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
            body: JSON.stringify(state),
          });
        }
        if (!url.pathname.startsWith('/admin/')) {
          if (url.origin !== base) return route.abort();
          return route.continue();
        }
        const key = url.pathname.split('/').pop();
        const payload = {
          ok: true, pendingComments: 1, pendingQuestions: 1, pendingWritings: 1,
          comments: DATA.comments, questions: DATA.questions, writings: DATA.writings, videos: DATA.videos,
        };
        if (key === 'own') payload.writings = DATA.own;
        await route.fulfill({
          status: 200, contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(payload),
        });
      });

      await page.goto(base + '/admin.html', { waitUntil: 'networkidle' });
      // The day/night switch exists on the sign-in card as well, so the console can
      // be made dark before the password is typed. It is clicked through the DOM,
      // like the rail entries below: the gate stacks decorative layers over it and a
      // real mouse press can land on one of them instead.
      const themeState = () => page.evaluate(() => document.documentElement.getAttribute('data-theme') || 'dark');
      if (await page.evaluate(() => Boolean(document.querySelector('#admin-gate [data-admin-theme]')))) {
        const before = await themeState();
        await page.evaluate(() => document.querySelector('#admin-gate [data-admin-theme]').click());
        const after = await themeState();
        if (before === after) note(`${tag}/${scheme}: the sign-in theme switch does nothing`);
        await page.reload({ waitUntil: 'domcontentloaded' });
        if ((await themeState()) !== after) note(`${tag}/${scheme}: the chosen theme is not kept after a reload`);
        // And the section's own choice wins over the site's, as it should.
        await page.evaluate((t) => localStorage.setItem('dawahx-theme', t), scheme);
        await page.reload({ waitUntil: 'networkidle' });
        if ((await themeState()) !== scheme) note(`${tag}/${scheme}: the console ignores the site's theme choice`);
      } else {
        note(`${tag}/${scheme}: the sign-in card has no day/night switch`);
      }
      await page.fill('#admin-password', 'owner-secret');
      await page.click('#admin-enter');
      await page.waitForFunction(() => !document.getElementById('admin-panel').hidden, null, { timeout: 8000 })
        .catch(() => {});
      if (await page.evaluate(() => document.getElementById('admin-panel').hidden)) {
        note(`${tag}/${scheme}: the console did not open with a correct password`);
      }

      const entries = await page.evaluate(() => [...document.querySelectorAll('.ad-link[data-cms-view]')]
        .map((link) => [link.dataset.cmsView, link.dataset.manage || '']));
      for (const [view, manage] of entries) {
        await page.evaluate(([wantedView, wantedManage]) => {
          const link = [...document.querySelectorAll('.ad-link[data-cms-view]')]
            .find((item) => item.dataset.cmsView === wantedView && (item.dataset.manage || '') === wantedManage);
          link.click();
        }, [view, manage]);
        await page.waitForTimeout(420);
        const audit = await page.evaluate(() => {
          const viewportWidth = document.documentElement.clientWidth;
          const wide = [];
          for (const element of document.querySelectorAll('#admin-panel *')) {
            const box = element.getBoundingClientRect();
            if (!box.width || !box.height) continue;
            if (element.closest('[hidden]') || element.closest('.ad-rail')) continue;
            if (box.right > viewportWidth + 1.5 || box.left < -1.5) {
              wide.push((element.tagName + '.' + String(element.className)).slice(0, 44) + ' ' + Math.round(box.left) + '..' + Math.round(box.right));
            }
          }
          const chips = [...document.querySelectorAll('#admin-filters button')]
            .filter((chip) => chip.scrollWidth > chip.clientWidth + 1)
            .map((chip) => chip.textContent.trim());
          return {
            overflow: document.documentElement.scrollWidth - viewportWidth,
            wide: wide.slice(0, 4),
            open: [...document.querySelectorAll('#admin-panel .cm-view')].filter((panel) => !panel.hidden).length,
            chips,
            lit: [...document.querySelectorAll('.ad-link[aria-pressed="true"]')].length,
          };
        });
        const where = `${tag}/${scheme} ${view}${manage ? '/' + manage : ''}`;
        if (audit.overflow > 0) note(`${where}: the page scrolls sideways by ${audit.overflow}px`);
        if (audit.wide.length) note(`${where}: past the edge — ${audit.wide.join(', ')}`);
        if (audit.open !== 1) note(`${where}: ${audit.open} panels are open at once`);
        if (audit.lit > 1) note(`${where}: ${audit.lit} rail entries are lit at once`);
        if (audit.chips.length) note(`${where}: cut-off status chip ${audit.chips.join(', ')}`);
        // «বন্ধ-খোলার রেকর্ড» lives inside the closure panel: it must have painted
        // the rows it was handed, with Bengali words and no Latin digits.
        if (view === 'closure') {
          const record = await page.evaluate(() => {
            const rows = [...document.querySelectorAll('[data-admin-closed-history] li')];
            const text = document.querySelector('[data-admin-closed-history]')?.textContent || '';
            return {
              rows: rows.length,
              emptyHidden: Boolean(document.querySelector('[data-admin-closed-history-empty]')?.hidden),
              latin: /[0-9]/.test(text),
              hasReason: /রক্ষণাবেক্ষণ/.test(text),
              count: document.querySelector('[data-admin-closed-history-state]')?.textContent || '',
            };
          });
          if (record.rows !== 3) note(`${where}: the record shows ${record.rows} rows instead of 3`);
          if (record.rows && !record.emptyHidden) note(`${where}: the record's empty line is still showing`);
          // The record's rows are a dot plus one text cell. jsdom cannot see this:
          // grid auto-placement once put the second child in the dot's 10px column
          // and every row read one letter per line, while the words were all present
          // — so this sweep passed. A browser can see it, and this is the sweep.
          const vertical = await page.evaluate(() => {
            const row = document.querySelector('[data-admin-closed-history] li b');
            const line = row?.closest('li');
            const bad = [];
            if (row && line) {
              const w = row.getBoundingClientRect().width;
              const lw = line.getBoundingClientRect().width;
              if (lw > 120 && w < lw * 0.6) bad.push('the change text is ' + Math.round(w) + 'px wide inside a ' + Math.round(lw) + 'px row');
            }
            // The general shape of the same mistake: a short box holding long text.
            for (const node of document.querySelectorAll('[data-admin-closed-history] b,[data-admin-closed-history] time,[data-admin-closed-history] small')) {
              const box = node.getBoundingClientRect();
              if (box.width > 0 && box.width < 60 && box.height > box.width * 3 && node.textContent.trim().length >= 8) {
                bad.push('“' + node.textContent.trim().slice(0, 20) + '” is stacked in ' + Math.round(box.width) + 'px');
              }
            }
            return bad;
          });
          for (const problem of vertical) note(`${where}: the record wraps vertically — ${problem}`);
          if (record.latin) note(`${where}: the record prints Latin digits`);
          if (!record.hasReason) note(`${where}: the record dropped the reason`);
          if (record.rows && !/[০-৯]/.test(record.count)) note(`${where}: the record's count is not in Bengali digits`);
        }
        if (ARTIFACTS) {
          await page.screenshot({ path: path.join(ARTIFACTS, `console-${tag}-${scheme}-${view}${manage ? '-' + manage : ''}.png`) });
        }
      }
      // The colour-filled quick actions must stay readable in day mode too.
      // The rail is a closed drawer on a phone, so the entry is clicked through
      // the DOM exactly as the previous loop does.
      await page.evaluate(() => document.querySelector('.ad-link[data-cms-view="overview"]').click());
      await page.waitForTimeout(350);
      const contrast = await page.evaluate(() => {
        const row = document.querySelector('.ad-quick-list .ad-shortcut[data-tone]');
        if (!row) return [];
        const background = getComputedStyle(row).backgroundImage;
        return background === 'none' ? ['the coloured quick action lost its gradient'] : [];
      });
      for (const problem of contrast) note(`${tag}/${scheme}: ${problem}`);
      if (errors.length) note(`${tag}/${scheme}: script errors — ${errors.slice(0, 3).join(' | ')}`);
      await page.close();
    }
  }

  await browser.close();
  server.close();
  if (ARTIFACTS) {
    try {
      fs.mkdirSync(ARTIFACTS, { recursive: true });
      fs.writeFileSync(path.join(ARTIFACTS, 'console-panels-report.txt'),
        failures.length ? 'problems:\n - ' + failures.join('\n - ') + '\n' : 'no problems found\n');
    } catch (_) {}
  }
  if (failures.length) {
    // Also as workflow annotations: a failing job's log can be hard to reach, but
    // annotations are visible in the run summary and through the API.
    for (const problem of failures.slice(0, 20)) console.log(`::error::console panels: ${problem}`);
    console.error('console panels found problems:\n - ' + failures.join('\n - '));
    process.exit(1);
  }
  console.log('console panels: phone and laptop, both themes — every panel fits, one at a time, the rail lights one entry, the status chips stay whole and the coloured quick actions keep their colour');
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
