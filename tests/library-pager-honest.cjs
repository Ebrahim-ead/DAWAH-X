'use strict';
/* The fatwa pager, driven for real.
 *
 * Three separate lies have lived in this one control, and each needed a browser to
 * see: the static checks in `library-one-row-per-article.cjs` pin the shapes, this
 * file pins the behaviour.
 *
 *   ১. «পৃষ্ঠা ১ / ২১» — ২১ is `ceil(৩৯৯/২০)`, the rows `app.js` carries itself,
 *      printed as if it were the whole catalogue's ১,৩২৪ pages.
 *   ২. «পরের →» went ১ → ২১ and then greys out, because `pages` stopped where the
 *      three smallest fetched parts stopped (2 + 3 + 5 rows).
 *   ৩. «সূচি লোড হচ্ছে…» printed under a table that was already showing twenty
 *      rows, and `busy` disabled every button in the bar, so the reader could not
 *      even step forward.
 *
 * What must hold: the page number under «পৃষ্ঠা» is the page actually drawn, the
 * denominator is the view's real size, «পরের» always leads somewhere, and a jump
 * to page 900 lands on page 900 with twenty cards — not on page 21 with eight.
 *
 * The DOM half needs jsdom; the source half always runs.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (_) {}

const root = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const overlap = JSON.parse(fs.readFileSync(path.join(root, 'catalog-overlap.json'), 'utf8'));
const PAGE_SIZE = 20;
const CATALOGUE_PAGES = Math.ceil(overlap.distinctTotal / PAGE_SIZE);

/* --- the source half, always ------------------------------------------------ */
/* The denominator is the view's own count, and it never collapses to what is on
   hand. ৩৯৯ rows must not be able to print ২১ as the catalogue's size. */
assert(/const totalPages=c=>Math\.max\(1,Math\.ceil\(countOf\(c\)\/PER\)/.test(app),
  'the denominator comes from countOf(), the same figure the chip prints');
assert(/pages=ready\?have:searching\?Math\.max\(have\+1,1\):/.test(app),
  'outside a search, `pages` is never merely `have`');
/* A jump must fetch parts that can cover it, and keep going until they do. */
assert(/load\(cur,page\)/.test(app), 'paging forward tells load() which page is wanted');
assert(/const partsToReach=\(missing,wanted\)=>\{/.test(app),
  'a deep jump selects the parts that cover the wanted page');
assert(/if\(!isReady\(category\)&&!failed&&\(have<pages\|\|page>have\)\)return load\(category,page\);/.test(app),
  'load() rounds continue until the wanted page is on hand');
/* And the bar must stay usable while a page is on its way. */
assert(/pgGo\.disabled=false;pgInput\.disabled=false;/.test(app),
  'a loading page never disables the pager');

if (!JSDOM) {
  console.log('library pager: contract pinned (jsdom not installed — browser run skipped)');
  process.exit(0);
}

/* --- the browser half ------------------------------------------------------- */
let scriptBytes = 0;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = path.join(root, decodeURIComponent(url.pathname));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end('x');
  }
  const buf = fs.readFileSync(file);
  if (/catalog-part/.test(file)) scriptBytes += buf.length;
  res.writeHead(200, {
    'content-type': file.endsWith('.js') ? 'text/javascript'
      : file.endsWith('.css') ? 'text/css' : 'text/html'
  });
  res.end(buf);
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let window, document;
  try {
    const dom = await JSDOM.fromURL(base + '/fatwa.html', {
      resources: 'usable', runScripts: 'dangerously', pretendToBeVisual: true,
      virtualConsole: new (require('jsdom').VirtualConsole)(),
      beforeParse(w) {
        w.scrollTo = () => {};
        w.Element.prototype.scrollIntoView = () => {};
        w.fetch = (u, o) => fetch(new URL(u, w.location.href), o);
      },
    });
    window = dom.window;
    document = window.document;

    const pager = () => document.querySelector('#fpager');
    const info = () => pager().querySelector('.pg-info').textContent.trim();
    const total = () => pager().querySelector('.pg-total').textContent.trim();
    const cards = () => document.querySelectorAll('#fgrid .qcard').length;
    const pageShown = () => Number(info().replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).match(/পৃষ্ঠা\s*(\d+)/)[1]);
    const denomShown = () => Number(info().replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).split('/')[1].replace(/[^\d]/g, ''));

    const settle = async (ms = 3000) => {
      const end = Date.now() + ms;
      while (Date.now() < end && /লোড হচ্ছে/.test(document.querySelector('#fgrid').textContent)) await wait(100);
      await wait(150);
    };

    for (let i = 0; i < 100 && !cards(); i++) await wait(50);
    assert.ok(cards() > 0, 'the first page draws');
    await wait(2500);                        // catalog-overlap.json must arrive

    /* ১. The denominator is the catalogue, not the ৩৯৯ rows in app.js. */
    assert.strictEqual(pageShown(), 1, 'the page number is the page drawn');
    assert.strictEqual(denomShown(), CATALOGUE_PAGES,
      `the pager says /${denomShown()} but the catalogue is /${CATALOGUE_PAGES} — ` +
      'a bounded fetch must not cap the advertised size');

    /* ২. Nothing claims to be loading under a table that is already full. */
    assert.ok(!/সূচি লোড হচ্ছে/.test(total()),
      'the total line says what is on hand — «সূচি লোড হচ্ছে…» with ২০ cards shown was a lie');
    assert.ok(/এখন হাতে/.test(total()) && total().includes('২৬,৪৭২'),
      'the total line names both the rows on hand and the catalogue size');

    /* ৩. «পরের» leads somewhere, and the page number follows it. */
    const next = pager().querySelector('.pg-next');
    assert.strictEqual(next.disabled, false, '«পরের» is offered on page ১');
    next.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await settle();
    assert.strictEqual(pageShown(), 2, 'pressing «পরের» lands on page ২ and says so');
    assert.strictEqual(cards(), PAGE_SIZE, 'and draws a full page of cards');
    assert.ok(!/লোড হচ্ছে/.test(document.querySelector('#fgrid').textContent),
      'the rows for page ২ arrive without a «লোড হচ্ছে» wait');

    /* ৪. A jump to a deep page lands there, with cards — not on page ২১ with eight. */
    const input = pager().querySelector('.pg-input');
    input.value = '900';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    pager().querySelector('.pg-go').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    await settle(60000);
    assert.strictEqual(pageShown(), 900, 'the pager numbers the page it actually draws');
    assert.strictEqual(cards(), PAGE_SIZE, 'page ৯০০ shows twenty cards, not the tail of part three');
    const first = document.querySelector('#fgrid .qcard b').textContent.trim();
    assert.ok(first.length > 0, 'and the cards carry their titles');

    /* ৫. Every control in the bar stayed usable throughout. */
    for (const k of ['.pg-go', '.pg-input', '.pg-prev']) {
      assert.strictEqual(pager().querySelector(k).disabled, false, `${k} is never greyed out`);
    }

    console.log('library pager: /' + CATALOGUE_PAGES + ' pages advertised, page ২ and page ৯০০ both real, ' +
      'no «সূচি লোড হচ্ছে…» over drawn rows (' + (scriptBytes / 1048576).toFixed(2) + ' MB fetched)');
  } finally {
    try { window && window.close(); } catch (_) {}
    server.close();
  }
})().catch((e) => { console.error(e); server.close(); process.exit(1); });
