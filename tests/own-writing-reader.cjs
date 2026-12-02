'use strict';
// Drive own-writing.js itself against a deliberately small DOM, with a stubbed
// Worker. This is the reader end to end without a browser: both sources merge
// into one list, a card opens an article, the archive's HTML is filtered, and a
// permalink opens the same article. The Chromium check
// (tools/check-own-writing-browser.cjs) covers layout; this one covers logic and
// runs everywhere.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

// --- the smallest DOM that own-writing.js actually uses -------------------
function makeElement(tag) {
  const node = {
    tag: tag.toUpperCase(),
    attrs: {},
    children: [],
    dataset: {},
    className: '',
    hidden: false,
    _text: '',
    _listeners: {},
    // nodeType is what the allow-list walk switches on.
    get nodeType() { return this.tag === '#text' ? 3 : this.tag === '#fragment' ? 11 : 1; },
    get nodeValue() { return this._text; },
    get tagName() { return this.tag; },
    // A real DOM turns textContent into a single text child; mirror that so the
    // allow-list walk sees the words as children, exactly as it would in a page.
    set textContent(value) {
      this.children = [{ tag: '#text', _text: String(value), children: [], nodeType: 3, get nodeValue() { return this._text; }, get textContent() { return this._text; } }];
      this._text = '';
    },
    get textContent() { return this._text + this.children.map((child) => child.textContent).join(''); },
    get innerText() { return this.textContent; },
    get childNodes() { return this.children; },
    get firstChild() { return this.children[0]; },
    set href(value) { this.attrs.href = value; },
    get href() { return this.attrs.href; },
    set target(value) { this.attrs.target = value; },
    set rel(value) { this.attrs.rel = value; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return this.attrs[name] === undefined ? null : this.attrs[name]; },
    removeAttribute(name) { delete this.attrs[name]; },
    appendChild(child) { this.children.push(child); return child; },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; this._text = ''; },
    addEventListener(type, handler) { this._listeners[type] = handler; },
    focus() {}, blur() {}, scrollIntoView() {}, click() { this._listeners.click?.(); },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  };
  return node;
}

const IDS = ['own-list', 'own-status', 'own-reader', 'own-article', 'own-title', 'own-meta',
  'own-source', 'own-source-wrap', 'own-back', 'own-count'];

function makeDom() {
  const nodes = {};
  for (const id of IDS) nodes[id] = makeElement('div');
  nodes['own-reader'].hidden = true;
  const document = {
    getElementById: (id) => nodes[id] || null,
    createElement: (tag) => makeElement(tag),
    createTextNode: (text) => Object.assign(makeElement('#text'), { _text: String(text) }),
    createDocumentFragment: () => makeElement('#fragment'),
    querySelector: () => null,
  };
  return { nodes, document };
}

// A DOM parser stub that returns the tags as plain elements, so the allow-list
// in the reader can be exercised without a browser.
class DOMParserStub {
  parseFromString(html) {
    const body = makeElement('body');
    const pattern = /<(h2|h3|p|strong|script|img|iframe|a|div|span)((?:\s[^>]*)?)>([\s\S]*?)<\/\1>|<(img|iframe)((?:\s[^>]*)?)\/?>/g;
    let match;
    while ((match = pattern.exec(html))) {
      if (match[4]) {
        body.appendChild(makeElement(match[4]));
        continue;
      }
      const element = makeElement(match[1]);
      const attrs = match[2] || '';
      for (const [, name, value] of attrs.matchAll(/([a-z-]+)="([^"]*)"/g)) element.setAttribute(name, value);
      element.textContent = match[3];
      body.appendChild(element);
    }
    return { body, documentElement: body };
  }
}

const DB_ARTICLES = [
  { id: 7, title: 'নতুন লেখা', kind: 'প্রবন্ধ', excerpt: '', body: '# শিরোনাম\n\nনতুন পাঠ', created_at: 1764000000, publish_at: 0 },
  { id: 8, title: 'দ্বিতীয় লেখা', kind: '', excerpt: 'সংক্ষেপ', body: '- এক\n- দুই', created_at: 1764000100, publish_at: 0 },
];
const ARCHIVE = [
  {
    id: 'makkah-1979', title: 'মক্কা ১৯৭৯', kind: 'ইতিহাস', excerpt: 'পুরোনো সংগ্রহ',
    publishAt: '2026-01-01T00:00:00+06:00',
    source: 'https://ebrahim-ead.github.io/ead/makkah-1979.html',
    html: '<h2>পুরোনো লেখা</h2><p>পাঠ</p><script>window.evil = 1</script><img src="x" onerror="window.evil2=1"><iframe src="https://example.test"></iframe><a href="javascript:alert(1)">খারাপ</a><a href="https://example.org/ref">ভালো</a>',
  },
];

function boot(options = {}) {
  const { nodes, document } = makeDom();
  const calls = [];
  const sandbox = {
    document,
    console,
    Intl,
    URL,
    DOMParser: DOMParserStub,
    setTimeout,
    matchMedia: () => ({ matches: Boolean(options.reducedMotion) }),
    history: { replaceState(_state, _title, url) { sandbox.location.hash = String(url).includes('#') ? '#' + String(url).split('#')[1] : ''; } },
    location: { hash: options.hash || '', pathname: '/own-writing.html', search: '' },
    addEventListener(type, handler) { sandbox._hashHandlers = sandbox._hashHandlers || {}; sandbox._hashHandlers[type] = handler; },
    fetch: async (url) => {
      const target = new URL(url);
      calls.push(target.pathname);
      const fail = options.fail || {};
      if (fail[target.pathname]) return { ok: false, json: async () => ({ error: 'unavailable' }) };
      if (target.pathname === '/own-articles') return { ok: true, json: async () => ({ articles: options.db === undefined ? DB_ARTICLES : options.db }) };
      if (target.pathname === '/own-articles/archive') return { ok: true, json: async () => ({ articles: options.archive === undefined ? ARCHIVE : options.archive }) };
      throw new Error('unexpected request ' + url);
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'writing-markdown.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(root, 'own-writing.js'), 'utf8'), context);
  return { nodes, calls, sandbox };
}

const wait = () => new Promise((resolve) => setTimeout(resolve, 30));
const cardTitles = (list) => list.children.map((card) => card.children[1].textContent);

(async () => {
  // --- both sources, one list ---------------------------------------------
  const run = boot();
  await wait();
  assert.deepEqual(run.calls, ['/own-articles', '/own-articles/archive'], 'the page asks both sources, once each');
  const list = run.nodes['own-list'];
  assert.equal(list.children.length, 3, 'new articles and archived ones share one list');
  assert.deepEqual(cardTitles(list), ['নতুন লেখা', 'দ্বিতীয় লেখা', 'মক্কা ১৯৭৯']);
  assert.equal(run.nodes['own-count'].textContent, '৩টি লেখা');
  assert.equal(run.nodes['own-status'].textContent, '', 'nothing is said when everything loaded');
  assert.equal(list.children[2].children[0].dataset.origin, 'archive', 'an archived card says where it came from');
  assert.equal(list.children[0].children[2].textContent, 'শিরোনাম নতুন পাঠ', 'an empty excerpt falls back to the text');

  // --- opening an article --------------------------------------------------
  list.children[0].children[3].children[0].click();
  assert.equal(run.nodes['own-reader'].hidden, false);
  assert.equal(list.hidden, true);
  assert.equal(run.nodes['own-title'].textContent, 'নতুন লেখা');
  const article = run.nodes['own-article'];
  assert.equal(article.children.length, 1, 'the body is wrapped in one fragment');
  assert.equal(article.textContent.includes('শিরোনাম'), true);
  assert.equal(run.sandbox.location.hash, '#w/7', 'an article has a shareable address');
  assert.equal(run.nodes['own-source-wrap'].hidden, true, 'no source link when there is no source');

  // --- back, then an archived article -------------------------------------
  run.nodes['own-back']._listeners.click();
  assert.equal(list.hidden, false);
  assert.equal(run.nodes['own-reader'].hidden, true);
  list.children[2].children[3].children[0].click();
  assert.equal(run.nodes['own-meta'].textContent.includes('ইতিহাস'), true);
  assert.equal(run.nodes['own-source-wrap'].hidden, false, 'the original source is offered');
  assert.equal(run.nodes['own-source'].attrs.href, ARCHIVE[0].source);
  const archiveText = run.nodes['own-article'].textContent;
  const flat = (node) => [node.tag, ...node.children.flatMap(flat)];
  const tags = flat(run.nodes['own-article']);
  for (const forbidden of ['SCRIPT', 'IMG', 'IFRAME']) {
    assert(!tags.includes(forbidden), `${forbidden} must not survive the allow-list`);
  }
  assert.equal(archiveText.includes('পুরোনো লেখা'), true, 'the words survive');
  assert.equal(archiveText.includes('window.evil'), false, 'a script is dropped with its contents, not shown');
  // A javascript: address keeps its words but loses the link.
  const collect = (node, out) => { if (node.tag === 'A') out.push(node.attrs.href || null); node.children.forEach((child) => collect(child, out)); };
  const links = [];
  collect(run.nodes['own-article'], links);
  assert.deepEqual(links, [null, 'https://example.org/ref'], 'only a plain web link stays a link');

  // --- a permalink opens straight into the article ------------------------
  const permalink = boot({ hash: '#w/makkah-1979' });
  await wait();
  assert.equal(permalink.nodes['own-reader'].hidden, false, 'a permalink skips the list');
  assert.equal(permalink.nodes['own-title'].textContent, 'মক্কা ১৯৭৯');

  // --- one source down still shows the other ------------------------------
  const half = boot({ fail: { '/own-articles': true } });
  await wait();
  assert.deepEqual(cardTitles(half.nodes['own-list']), ['মক্কা ১৯৭৯'], 'the archive still renders when the database is down');
  assert.equal(half.nodes['own-status'].textContent, '', 'a partial failure is not announced as an outage');

  const empty = boot({ db: [], archive: [] });
  await wait();
  assert.equal(empty.nodes['own-list'].children.length, 1);
  assert.equal(empty.nodes['own-list'].children[0].className, 'own-empty', 'an empty collection explains itself');

  const down = boot({ fail: { '/own-articles': true, '/own-articles/archive': true } });
  await wait();
  assert(down.nodes['own-status'].textContent.length > 10, 'both sources down reads as one plain sentence');
  assert.equal(down.nodes['own-status'].dataset.tone, 'error');

  // The reader still knows nothing about a password.
  const source = fs.readFileSync(path.join(root, 'own-writing.js'), 'utf8');
  assert(!/password|localStorage/i.test(source), 'the reader stores nothing and asks for nothing');

  console.log('Own writing reader: two sources merge, cards and articles open, permalinks work, archive HTML is filtered and an outage degrades gracefully pass.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
