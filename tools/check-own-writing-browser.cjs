'use strict';
// Local Chromium flow for «নিজের লেখা»: a mocked Worker, no secret and no live
// request. The section is open now, so the checks are about what a reader sees,
// how the article text is rendered, and that the page never asks for a password.
const assert = require('node:assert/strict'), fs = require('node:fs'), http = require('node:http'), path = require('node:path'), { chromium } = require('playwright-core');
const root = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/DAWAH-X\//, '');
  const file = path.resolve(root, name || 'index.html');
  if (!file.startsWith(root + path.sep)) return res.writeHead(404).end();
  fs.readFile(file, (err, data) => {
    if (err) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

// The published article deliberately contains markup that must be treated as
// text: a script, an image with a javascript: URL, an iframe and an onerror
// attribute. The renderer must show all of it literally and execute none of it.
const ARTICLES = [
  {
    id: 7,
    title: 'পরীক্ষার প্রবন্ধ সংকলন',
    kind: 'নিজস্ব প্রবন্ধ',
    excerpt: 'উদাহরণ সংক্ষেপ',
    source: 'https://ebrahim-ead.github.io/ead/example.html',
    created_at: 1764000000,
    publish_at: 0,
    body: [
      '# প্রথম উপশিরোনাম',
      '',
      'একটি **গাঢ়** শব্দ আর একটি *হালকা* শব্দ।',
      '',
      '- প্রথম পয়েন্ট',
      '- দ্বিতীয় পয়েন্ট',
      '',
      '> একটি উদ্ধৃতি',
      '',
      '<script>window.evil = true</script>',
      '<img src="javascript:alert(1)" onerror="window.evil2=true">',
      '<iframe src="https://example.test"></iframe>',
      '',
      '[বাইরের লিংক](https://example.com/read) এবং [খারাপ লিংক](javascript:alert(2))',
    ].join('\n'),
  },
  {
    id: 8,
    title: 'আগামীকালের লেখা',
    kind: 'নিজস্ব প্রবন্ধ',
    excerpt: 'এখনও প্রকাশিত নয়',
    source: '',
    created_at: 1764000000,
    publish_at: 4102444800,
    body: 'এখনই দেখা যাবে না',
  },
];

// An older article, exactly the shape the archive route returns.
const ARCHIVE = {
  id: 'makkah-1979',
  title: 'মক্কা ১৯৭৯',
  kind: 'ইতিহাস',
  excerpt: 'পুরোনো সংগ্রহের একটি নমুনা',
  publishAt: '2026-01-01T00:00:00+06:00',
  source: 'https://ebrahim-ead.github.io/ead/makkah-1979.html',
  html: '<h2>পুরোনো লেখা</h2><p>মূল পাঠ <strong>গাঢ়</strong>।</p><img src=x onerror="window.evil4=true"><script>window.evil5=true</script><iframe src="https://example.test"></iframe><a href="javascript:alert(1)">খারাপ</a><a href="https://example.org/ref">ভালো</a>',
};

const json = (route, status, body) => route.fulfill({
  status,
  headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' },
  contentType: 'application/json',
  body: JSON.stringify(body),
});

(async () => {
  let browser;
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
    const base = `http://127.0.0.1:${server.address().port}/DAWAH-X/own-writing.html`;

    for (const width of [320, 360, 390, 768, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      let listCalls = 0;
      let anyPost = 0;
      await context.route('**/*', async (route) => {
        const u = new URL(route.request().url());
        if (u.hostname === '127.0.0.1') return route.continue();
        if (u.hostname === 'dawahx-assistant.www-mdrazu55555.workers.dev' && u.pathname === '/own-articles/archive') {
          // The older EAD collection arrives as HTML; the reader must strip it
          // down before it reaches the page.
          return json(route, 200, { articles: [ARCHIVE] });
        }
        if (u.hostname === 'dawahx-assistant.www-mdrazu55555.workers.dev' && u.pathname === '/own-articles') {
          if (route.request().method() === 'POST') anyPost += 1;
          listCalls += 1;
          return json(route, 200, { articles: ARTICLES });
        }
        return route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      // Report loudly which width and step failed; the CI log is the only view
      // of this run, so a bare timeout would say nothing.
      page.on('pageerror', (error) => console.error('page error at ' + width + 'px:', error.message));
      page.on('console', (message) => { if (message.type() === 'error') console.error('console at ' + width + 'px:', message.text()); });
      await page.goto(base);

      // No gate: the collection is on the page from the first paint.
      assert.equal(await page.locator('input[type="password"]').count(), 0, 'the page must not ask for a password');
      await page.locator('.own-card').first().waitFor();
      assert.equal(listCalls, 1, 'the list is fetched once, without a password');
      assert.equal(anyPost, 0, 'the reader never posts');
      assert.equal(await page.locator('.own-card').count(), 3, 'new articles and the archive share one list');
      assert.equal(await page.locator('#own-count').textContent(), '৩টি লেখা');

      // Opening an article renders the text, and only the text.
      await page.locator('.own-card button').first().click();
      await page.locator('#own-article h2').first().waitFor();
      assert.equal(await page.locator('#own-article script').count(), 0, 'a script in the text is text, not a script');
      assert.equal(await page.locator('#own-article img').count(), 0, 'an image tag in the text is text');
      assert.equal(await page.locator('#own-article iframe').count(), 0, 'an iframe in the text is text');
      assert.equal(await page.evaluate(() => window.evil), undefined, 'nothing in the text executes');
      assert.equal(await page.evaluate(() => window.evil2), undefined);
      assert.equal(await page.locator('#own-article strong').count(), 1);
      assert.equal(await page.locator('#own-article em').count(), 1);
      assert.equal(await page.locator('#own-article ul li').count(), 2);
      assert.equal(await page.locator('#own-article blockquote').count(), 1);
      assert.equal(await page.locator('#own-article a[href="https://example.com/read"]').count(), 1);
      assert.equal(await page.locator('#own-article a[href^="javascript:"]').count(), 0, 'a javascript: link is not a link');
      assert.equal(await page.locator('#own-article').innerText().then((t) => t.includes('<script>')), true, 'the tag is shown as written');
      assert.equal(await page.locator('#own-source-wrap').isVisible(), true);
      assert.equal(await page.evaluate(() => location.hash), '#w/7', 'an article has a shareable address');

      const sizes = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
      assert(sizes[1] <= sizes[0] + 1, `overflow at ${width}`);

      // The older collection renders as words only: its tags are stripped, and
      // the element carrying a javascript: href loses the link.
      await page.locator('#own-back').click();
      await page.locator('.own-card').filter({ hasText: 'মক্কা ১৯৭৯' }).locator('button').click();
      await page.locator('#own-article h2').first().waitFor();
      assert.equal(await page.locator('#own-article').innerText().then((t) => t.includes('পুরোনো লেখা')), true);
      assert.equal(await page.locator('#own-article script, #own-article img, #own-article iframe').count(), 0);
      assert.equal(await page.evaluate(() => [window.evil4, window.evil5].filter(Boolean).length), 0);
      assert.equal(await page.locator('#own-article a[href="https://example.org/ref"]').count(), 1);
      assert.equal(await page.locator('#own-article a[href^="javascript:"]').count(), 0, 'a javascript: link is not a link');
      assert.equal(await page.locator('#own-article').innerText().then((t) => t.includes('খারাপ')), true, 'its words are still shown');

      // Back to the list, and a deep link opens the same article after a reload.
      await page.locator('#own-back').click();
      assert.equal(await page.locator('#own-reader').isHidden(), true);
      await page.goto(base + '#w/7');
      await page.reload();
      await page.locator('#own-article h2').first().waitFor();
      assert.equal(await page.locator('#own-list').isHidden(), true, 'a permalink opens the article directly');
      await context.close();
    }

    // Nothing published yet reads as one plain sentence in the list; the Worker
    // being down reads as one plain sentence above it. Neither is a blank page.
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 850 }, serviceWorkers: 'block' });
      await context.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue() : json(route, 200, { articles: [] }));
      const page = await context.newPage();
      await page.goto(base);
      await page.locator('.own-empty').waitFor({ timeout: 15000 }).catch(async () => {
        const state = await page.evaluate(() => ({
          status: document.getElementById('own-status')?.textContent,
          cards: document.querySelectorAll('.own-card').length,
          listHidden: document.getElementById('own-list')?.hidden,
        }));
        throw new Error('empty state never appeared: ' + JSON.stringify(state));
      });
      const text = await page.locator('.own-empty').textContent();
      assert(text.trim().length > 10, 'empty: the list explains itself');
      assert.equal(await page.locator('.own-card').count(), 0);
      await context.close();
    }
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 850 }, serviceWorkers: 'block' });
      await context.route('**/*', (route) => new URL(route.request().url()).hostname === '127.0.0.1'
        ? route.continue() : json(route, 503, { error: 'unavailable' }));
      const page = await context.newPage();
      await page.goto(base);
      await page.waitForFunction(() => {
        const node = document.getElementById('own-status');
        return Boolean(node && node.dataset.tone === 'error' && node.textContent.trim().length > 10);
      }, null, { timeout: 15000 }).catch(async () => {
        // A readable failure instead of an opaque timeout.
        const state = await page.evaluate(() => ({
          status: document.getElementById('own-status')?.textContent,
          tone: document.getElementById('own-status')?.dataset.tone,
          cards: document.querySelectorAll('.own-card').length,
        }));
        throw new Error('offline state never appeared: ' + JSON.stringify(state));
      });
      const text = await page.locator('#own-status').textContent();
      assert(text.trim().length > 10, 'offline: the page explains itself');
      assert.equal(await page.locator('#own-status').getAttribute('data-tone'), 'error');
      await context.close();
    }

    // Themes, reduced motion and the article's own typography.
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 850 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
      await context.addInitScript((t) => localStorage.setItem('dawahx-theme', t), theme);
      await context.route('**/*', (route) => {
        const u = new URL(route.request().url());
        if (u.hostname === '127.0.0.1') return route.continue();
        if (u.pathname === '/own-articles') return json(route, 200, { articles: ARTICLES });
        if (u.pathname === '/own-articles/archive') return json(route, 200, { articles: [ARCHIVE] });
        return route.abort();
      });
      const page = await context.newPage();
      await page.goto(base);
      await page.locator('.own-card').first().waitFor();
      assert.equal(await page.locator('.own-main').evaluate((el) => getComputedStyle(el).animationName), 'none', 'reduced motion is honoured');
      const sizes = await page.evaluate(() => [document.documentElement.clientWidth, document.documentElement.scrollWidth]);
      assert(sizes[1] <= sizes[0] + 1, `overflow in ${theme} theme`);
      await context.close();
    }

    console.log('Own writing browser: open collection (database + archive), safe rendering of both, permalinks, empty/offline states, reduced motion, themes and 320/360/390/768/1280 widths pass (mocked).');
  } finally {
    if (browser) await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  // One annotation per line: GitHub truncates a long single annotation, and the
  // first lines often say nothing useful on their own.
  const report = (line) => console.log('::error::' + String(line).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'));
  report(String(e && e.message ? e.message : e).slice(0, 900));
  for (const line of String(e && e.stack ? e.stack : '').split('\n').slice(0, 6)) report(line);
  process.exitCode = 1;
});
