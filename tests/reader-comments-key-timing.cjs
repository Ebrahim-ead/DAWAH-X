'use strict';
// Comments under the reader page (read.html) arrive before the article key.
// app.js fills data-article only after it has rendered the article, which can
// happen after comments.js has run. The script must therefore
//   * keep the form's submit from reloading the page even when no key is set,
//   * wait for the key and then load the thread, and
//   * post with the key read at submit time, never with a stale copy.
// The old version returned early when the key was missing, so the button fell
// through to a native page reload and the comment was silently lost.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'comments.js'), 'utf8');

// 1. The source must read the key lazily and must not bail out at load.
assert(/const articleKey = \(\) =>/.test(source), 'the article key is read through a function');
assert(!/const article = \(section\.getAttribute\('data-article'\)[\s\S]{0,80}if \(!\/\^\[a-f0-9\]\{14\}\$\/\.test\(article\)\) return;/.test(source),
  'a missing key may not end the script at load');
assert(/MutationObserver/.test(source) && /attributeFilter: \['data-article'\]/.test(source), 'the script waits for the key to appear');

// 2. Exercise the real file with the read.html ordering.
function el(tag, attrs = {}) {
  const node = {
    tagName: tag.toUpperCase(), children: [], dataset: {}, attrs: { ...attrs }, handlers: {}, style: {},
    textContent: '', className: '', offsetWidth: 1, classList: { add() {}, remove() {} },
    appendChild(child) { this.children.push(child); return child; },
    append(...kids) { kids.forEach(k => this.children.push(k)); },
    replaceChildren() { this.children = []; },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = v; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(type, fn) { this.handlers[type] = fn; },
    querySelector(sel) { return (this.q && this.q[sel]) || null; },
  };
  return node;
}

const section = el('section', {});
const listEl = el('div'), statusEl = el('p'), form = el('form');
const nameIn = el('input'), bodyIn = el('textarea'), honey = el('input'), button = el('button');
section.q = { '[data-comments-list]': listEl, '[data-comments-status]': statusEl, form };
form.q = { '[name="name"]': nameIn, '[name="body"]': bodyIn, '[name="website"]': honey, 'button[type="submit"]': button };
form.reset = () => { bodyIn.value = ''; nameIn.value = ''; };
bodyIn.value = 'এই লেখাটি খুব উপকারী হয়েছে।';

const posts = [];
global.document = { getElementById: id => (id === 'comments' ? section : null), createElement: tag => el(tag) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
global.window = { matchMedia: () => ({ matches: false }), setTimeout: fn => fn() };
global.IntersectionObserver = global.window.IntersectionObserver = class {
  constructor(cb) { this.cb = cb; }
  observe(target) { this.target = target; }
  disconnect() { this.done = true; }
};
global.MutationObserver = global.window.MutationObserver = class {
  constructor(cb) { this.cb = cb; global.__mutation = this; }
  observe(target, options) { this.target = target; this.options = options; }
  disconnect() { this.done = true; }
};
global.fetch = async function (url, init) {
  if (init && init.method === 'POST') {
    posts.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ saved: true, pending: true }) };
  }
  const parsed = new URL(String(url || ''), 'https://worker.test');
  assert.equal(parsed.searchParams.get('article'), '0000150b28862a', 'the list request carries the article key');
  return { ok: true, status: 200, json: async () => ({ article: 'x', comments: [{ id: 1, name: 'পাঠক', body: 'অনুমোদিত মন্তব্য', created_at: 1 }] }) };
};

new Function(source)();

// 2a. A submit before the key exists must be swallowed, not reloaded.
const early = { prevented: false, preventDefault() { this.prevented = true; } };
form.handlers.submit(early);
assert.equal(early.prevented, true, 'the submit is always intercepted');
assert.equal(posts.length, 0, 'nothing is posted without a key');
assert(/শনাক্ত করা যায়নি/.test(statusEl.textContent), 'the reader is told the article was not recognised');

// 2b. app.js now sets the key; the observer must load the thread.
section.setAttribute('data-article', '0000150b28862a');
global.__mutation.cb([]);
assert.equal(global.__mutation.options.attributeFilter[0], 'data-article');

setTimeout(() => {
  // 2c. A later submit posts the live key and thanks the reader.
  const later = { prevented: false, preventDefault() { this.prevented = true; } };
  form.handlers.submit(later);
  setTimeout(() => {
    assert.equal(later.prevented, true);
    assert.equal(posts.length, 1, 'exactly one comment is sent');
    assert.equal(posts[0].body.article, '0000150b28862a', 'the key is read at submit time');
    assert.equal(posts[0].body.body, 'এই লেখাটি খুব উপকারী হয়েছে।');
    assert(/পর্যালোচনার পর প্রকাশ/.test(statusEl.textContent), 'the reader is told about moderation');
    assert.equal(listEl.children.length, 1, 'the thread was loaded after the key appeared');
    // The approved row is rendered, not an "empty" placeholder: the old load()
    // referenced a variable that no longer existed and threw on every page.
    const card = listEl.children[0];
    const head = card.children[0];
    const bodyEl = card.children[1];
    assert.equal(head.children[0].textContent, 'পাঠক', 'the approved name is shown');
    assert.equal(bodyEl.textContent, 'অনুমোদিত মন্তব্য', 'the approved text is shown');
    assert(!listEl.children[0].dataset.empty, 'a real comment is not an empty placeholder');
    assert(!('busy' in button.dataset), 'the busy marker is cleared again');

    // 3. The page still only ever builds text, and the admin diagnostics exist.
    assert(!/innerHTML/.test(source), 'comments.js never builds markup');
    const admin = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
    assert(/admin-diagnostics\.js/.test(admin), 'the review page loads the diagnostics');
    assert(/id="admin-diagnostics"/.test(admin) && /data-admin-diag-body/.test(admin) && /id="admin-diagnose"/.test(admin));
    assert(admin.indexOf('admin-diagnostics.js') < admin.indexOf('admin.js'), 'diagnostics are registered before admin.js');
    const diag = fs.readFileSync(path.join(root, 'admin-diagnostics.js'), 'utf8');
    assert(!/innerHTML/.test(diag), 'the diagnostics never build markup');
    assert(/HTTP /.test(diag) && /ALLOWED_ORIGINS/.test(diag) && /ADMIN_PASSWORD/.test(diag), 'the report names the real causes');
    assert(!/localStorage|sessionStorage/.test(diag), 'the diagnostics never store the password');
    console.log('reader comments wiring: the key is read at submit time, a keyless submit no longer reloads the page, the thread loads once app.js sets the key, and the review page reports real Worker statuses pass');
  }, 20);
}, 10);
