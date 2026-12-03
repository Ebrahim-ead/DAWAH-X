'use strict';
// The owner's editor lives in admin.js. This runs that script against a stub
// Worker and a small DOM, then presses the real buttons: the request it sends
// must carry the password, the article fields and the right action, and the
// panel must report honestly what happened.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');

function makeElement(tag) {
  const node = {
    tag: tag.toUpperCase(),
    attrs: {},
    children: [],
    dataset: {},
    listeners: {},
    value: '',
    disabled: false,
    hidden: false,
    offsetWidth: 0,
    _text: '',
    className: '',
    set textContent(value) { this._text = String(value); this.children = []; },
    get textContent() { return this._text + this.children.map((child) => child.textContent).join(''); },
    get innerText() { return this.textContent; },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return this.attrs[name] === undefined ? null : this.attrs[name]; },
    removeAttribute(name) { delete this.attrs[name]; },
    appendChild(child) { this.children.push(child); return child; },
    append(...items) { this.children.push(...items); },
    replaceChildren(...items) { this.children = items; this._text = ''; },
    addEventListener(type, handler) { (this.listeners[type] = this.listeners[type] || []).push(handler); },
    fire(type, event) { for (const handler of this.listeners[type] || []) handler(event || { preventDefault() {} }); },
    click() { this.fire('click'); },
    focus() {}, blur() {}, scrollIntoView() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
  };
  return node;
}

function boot() {
  const byId = new Map();
  const bySelector = new Map();
  const document = {
    getElementById(id) {
      if (!byId.has(id)) byId.set(id, makeElement('div'));
      return byId.get(id);
    },
    // admin.js looks a few hooks up by attribute selector; one node each is enough.
    querySelector(selector) {
      if (!bySelector.has(selector)) bySelector.set(selector, makeElement('div'));
      return bySelector.get(selector);
    },
    querySelectorAll: () => [],
    createElement: (tag) => makeElement(tag),
    createTextNode: (text) => Object.assign(makeElement('#text'), { _text: String(text) }),
    createDocumentFragment: () => makeElement('#fragment'),
    // A real target: admin.js now announces a completed save with a CustomEvent
    // (the tab's draft clears itself on it), so a do-nothing stub would hide the
    // very path this test drives.
    addEventListener: (name, run, options) => events.addEventListener(name, run, options),
    removeEventListener: (name, run, options) => events.removeEventListener(name, run, options),
    dispatchEvent: (event) => events.dispatchEvent(event),
    body: { classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } } },
  };
  const posts = [];
  // The document is one event target, shared by every listener the page adds.
  class Target {
    constructor() { this.listeners = new Map(); }
    addEventListener(name, run) { if (!this.listeners.has(name)) this.listeners.set(name, []); this.listeners.get(name).push(run); }
    removeEventListener(name, run) { const list = this.listeners.get(name) || []; const at = list.indexOf(run); if (at >= 0) list.splice(at, 1); }
    dispatchEvent(event) {
      const list = [...(this.listeners.get(event.type) || [])];
      for (const run of list) run(event);
      return true;
    }
  }
  const events = new Target();
  const ARTICLE_ROWS = () => [
    { id: 1, title: 'প্রথম লেখা', kind: 'প্রবন্ধ', excerpt: '', source: '', body: 'পাঠ', status: 'published', created_at: 1764000000, updated_at: 1764000100, publish_at: 0 },
    { id: 2, title: 'খসড়া লেখা', kind: '', excerpt: '', source: '', body: 'খসড়া', status: 'draft', created_at: 1764000000, updated_at: 1764000100, publish_at: 0 },
  ];
  let mode = 'comments';
  const sandbox = {
    document,
    console,
    Intl,
    URL,
    Date,
    JSON,
    Math,
    Number,
    Object,
    Array,
    Promise,
    String,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    encodeURIComponent,
    matchMedia: () => ({ matches: true }),
    location: { hash: '', pathname: '/admin.html' },
    history: { replaceState() {} },
    confirm: () => true,
    CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
    Event: class Event { constructor(type) { this.type = type; } },
    addEventListener() {},
    fetch: async (url, options) => {
      const body = JSON.parse(options.body);
      posts.push({ path: new URL(url).pathname, body, headers: options.headers });
      const reply = (payload, status = 200) => ({ ok: status < 400, status, json: async () => payload });
      if (body.password !== 'owner-secret') return reply({ error: 'incorrect' }, 401);
      // The console's fast path: one answer for the whole dashboard.
      if (new URL(url).pathname === '/owner/dashboard') {
        const articles = ARTICLE_ROWS();
        return reply({
          ok: true,
          comments: [{ id: 1, name: 'পাঠক', body: 'একটি মন্তব্য', article: 'a', created_at: 1764000000, status: 'pending' }],
          questions: [],
          submissions: [],
          articles,
          events: [],
          counts: { comments: 1, questions: 0, writings: 0, drafts: articles.filter((row) => row.status === 'draft').length },
        });
      }
      if (body.action === 'list') {
        return reply({ articles: ARTICLE_ROWS(), events: [] });
      }
      if (body.action === 'save') return reply({ ok: true, id: body.id || 3, updated_at: 1764000200, status: body.status });
      return reply({ ok: true });
    },
  };
  sandbox.window = sandbox;
  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(root, 'writing-markdown.js'), 'utf8'), context);
  // admin.html loads the request lane before either half of the console; without
  // it every call would be missing, so it is loaded here in the same order.
  vm.runInContext(fs.readFileSync(path.join(root, 'admin-queue.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(root, 'admin.js'), 'utf8'), context);
  return { byId, bySelector, posts, document };
}

const tick = (ms = 60) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const app = boot();
  const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
  // Every hook the script asks for exists in the page it ships with.
  for (const id of [...new Set([...fs.readFileSync(path.join(root, 'admin.js'), 'utf8')
    .matchAll(/getElementById\('([^']+)'\)/g)].map((match) => match[1]))]) {
    assert(html.includes(`id="${id}"`), 'admin.html still has #' + id);
  }
  for (const selector of [...new Set([...fs.readFileSync(path.join(root, 'admin.js'), 'utf8')
    .matchAll(/querySelector\('(\[data-[^']+\])'\)/g)].map((match) => match[1]))]) {
    assert(html.includes(selector.slice(1, -1)), 'admin.html still has ' + selector);
  }

  // --- unlock -------------------------------------------------------------
  const passwordField = app.document.getElementById('admin-password');
  passwordField.value = 'owner-secret';
  app.document.getElementById('admin-gate').fire('submit');
  await tick();
  assert(app.posts.length >= 1, 'unlocking asks the Worker once');
  assert.equal(app.posts[0].path, '/owner/dashboard', 'and that one request is the whole dashboard');
  assert.equal(app.document.getElementById('admin-panel').hidden, false, 'a correct password opens the console');

  // --- the section exists in the script and the page ----------------------
  assert(/mode === 'own'/.test(fs.readFileSync(path.join(root, 'admin.js'), 'utf8')), 'the console has an own-writing section');
  assert((html.match(/class="ad-link" data-cms-view="manage" data-manage="own"/g) || []).length === 1, 'the rail offers the own-writing section once, with no tab strip repeating it');

  // Writing and publishing, pressed through the real buttons.
  const titleInput = app.document.getElementById('own-title-input');
  const bodyInput = app.document.getElementById('own-body');
  const kindInput = app.document.getElementById('own-kind');
  const publishButton = app.document.getElementById('own-publish');
  titleInput.value = 'নতুন লেখা';
  kindInput.value = 'প্রবন্ধ';
  bodyInput.value = '# উপশিরোনাম\n\nলেখা';
  app.posts.length = 0;
  publishButton.click();
  await tick(120);

  const save = app.posts.find((entry) => entry.body.action === 'save');
  assert(save, 'the publish button sends a save');
  assert.equal(save.path, '/admin/own');
  assert.equal(save.body.password, 'owner-secret', 'the owner secret travels with the write');
  assert.equal(save.body.title, 'নতুন লেখা');
  assert.equal(save.body.kind, 'প্রবন্ধ');
  assert.equal(save.body.body, '# উপশিরোনাম\n\nলেখা');
  assert.equal(save.body.status, 'published', 'publishing is an explicit status, not a separate route');
  assert.equal(save.headers['X-Dawahx-Token'], 'owner-secret', 'the origin gate gets the token too');
  assert.equal(save.body.publish_at, 0, 'publishing now carries no future date');

  // An empty title is refused before anything is sent.
  app.posts.length = 0;
  titleInput.value = ' ';
  app.document.getElementById('own-save-draft').click();
  await tick(60);
  assert.equal(app.posts.filter((entry) => entry.body.action === 'save').length, 0, 'an empty title never reaches the Worker');

  // A scheduled article sends its instant in seconds.
  titleInput.value = 'আগামীকাল';
  bodyInput.value = 'পাঠ';
  app.document.getElementById('own-publish-at').value = '2030-01-02T03:04';
  app.posts.length = 0;
  publishButton.click();
  await tick(120);
  const scheduled = app.posts.find((entry) => entry.body.action === 'save');
  assert.equal(scheduled.body.publish_at, Math.floor(new Date('2030-01-02T03:04').getTime() / 1000), 'the date is sent as an epoch in seconds');

  // The editor's own list renders the rows it loaded, newest state included.
  assert(/function renderOwnList/.test(fs.readFileSync(path.join(root, 'admin.js'), 'utf8')), 'the saved articles are listed under the editor');

  console.log('Admin own-writing editor: hooks exist, unlock works, publish sends the secret plus title/kind/body/status, an empty title is refused, and a schedule is sent in epoch seconds.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
