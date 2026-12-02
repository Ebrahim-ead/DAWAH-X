'use strict';
// The article renderer is the only thing standing between a text written in the
// editor and a public page, so it is tested directly: with a tiny DOM shim we
// can see exactly which nodes it builds, and prove it can never build a script,
// an image, an iframe or a javascript: link from the text.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// --- a DOM shim that records the tree instead of drawing it ---------------
function shim() {
  const node = (type) => ({
    type,
    attrs: {},
    children: [],
    _text: '',
    set textContent(value) { this._text = String(value); this.children = []; },
    get textContent() { return this._text + this.children.map((child) => child.textContent).join(''); },
    // The renderer assigns link.href / .target / .rel as properties.
    set href(value) { this.attrs.href = String(value); },
    get href() { return this.attrs.href; },
    set target(value) { this.attrs.target = String(value); },
    set rel(value) { this.attrs.rel = String(value); },
    setAttribute(name, value) { this.attrs[name] = String(value); },
    removeAttribute(name) { delete this.attrs[name]; },
    appendChild(child) { this.children.push(child); return child; },
    append(...items) { for (const item of items) this.children.push(item); },
    replaceChildren(...items) { this.children = items; this._text = ''; },
  });
  const doc = {
    createElement: (type) => node(type),
    createTextNode: (text) => Object.assign(node('#text'), { _text: String(text) }),
    createDocumentFragment: () => node('#fragment'),
  };
  return doc;
}

// Depth-first walk of the built tree.
function walk(item, visit) {
  if (!item) return;
  visit(item);
  for (const child of item.children || []) walk(child, visit);
}

function treeText(item) {
  if (item.type === '#text') return item._text;
  return item.children.map(treeText).join('');
}

const elements = (root) => {
  const out = [];
  walk(root, (item) => { if (item.type !== '#text' && item.type !== '#fragment') out.push(item); });
  return out;
};

const doc = shim();
global.window = global;
global.document = doc;
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'writing-markdown.js'), 'utf8'));
const markdown = global.window.DawahxMarkdown;
assert(markdown && typeof markdown.renderBody === 'function', 'the renderer is exposed for both pages');

// --- structure ------------------------------------------------------------
const body = [
  '# উপশিরোনাম',
  '',
  'সাধারণ অনুচ্ছেদ, **গাঢ়** আর *হালকা* আর `কোড`।',
  '',
  '- এক',
  '- দুই',
  '',
  '1. প্রথম',
  '2. দ্বিতীয়',
  '',
  '> উদ্ধৃতি',
  '',
  '---',
  '',
  '[বাইরের](https://example.com/a) আর [ভেতরের](#local)',
].join('\n');
const tree = markdown.renderBody(body, { headingBase: 2 });
const kinds = elements(tree).map((item) => item.type);
assert(kinds.includes('h2'), '# becomes a heading below the page title');
assert.equal(elements(tree).find((item) => item.type === 'h2').textContent, 'উপশিরোনাম');
assert.equal(elements(tree).filter((item) => item.type === 'strong').length, 1);
assert.equal(elements(tree).filter((item) => item.type === 'em').length, 1);
assert.equal(elements(tree).filter((item) => item.type === 'code').length, 1);
assert.equal(elements(tree).filter((item) => item.type === 'ul').length, 1);
assert.equal(elements(tree).filter((item) => item.type === 'ol').length, 1);
assert.equal(elements(tree).filter((item) => item.type === 'blockquote').length, 1);
assert.equal(elements(tree).filter((item) => item.type === 'hr').length, 1);
assert.equal(elements(tree).filter((item) => item.type === 'li').length, 4);
// Only the https link becomes an anchor; a fragment link stays plain text.
const links = elements(tree).filter((item) => item.type === 'a');
assert.equal(links.length, 1);
assert.equal(links[0].attrs.href, 'https://example.com/a');
assert.equal(links[0].attrs.rel, 'noopener noreferrer');
assert.equal(links[0].attrs.target, '_blank');

// --- never markup ---------------------------------------------------------
const hostile = [
  '<script>window.evil = true</script>',
  '<img src=x onerror="window.evil2=true">',
  '<iframe src="https://example.test"></iframe>',
  '<a href="javascript:alert(1)">click</a>',
  '<svg onload="window.evil3=true"></svg>',
  '[খারাপ](javascript:alert(2))',
  '[খারাপ ২](data:text/html,<script>alert(3)</script>)',
  '<style>body{display:none}</style>',
].join('\n\n');
const hostileTree = markdown.renderBody(hostile, { headingBase: 2 });
const built = elements(hostileTree).map((item) => item.type);
for (const forbidden of ['script', 'img', 'iframe', 'svg', 'style', 'object', 'embed']) {
  assert(!built.includes(forbidden), `${forbidden} must never be created from article text`);
}
const anchors = elements(hostileTree).filter((item) => item.type === 'a');
assert.equal(anchors.length, 0, 'only an http(s) address becomes a link');
assert(anchors.every((item) => !/^(javascript|data|vbscript):/i.test(item.attrs.href || '')));
// The hostile tags survive as visible text, which is what the reader should see.
assert(treeText(hostileTree).includes('<script>'), 'the tag is shown literally');
assert(!treeText(hostileTree).includes('undefined'));

// --- the summary used on cards -------------------------------------------
assert.equal(markdown.summarise('# শিরোনাম\n\n**গাঢ়** লেখা [লিংক](https://x.test)'), 'শিরোনাম গাঢ় লেখা লিংক');
const short = markdown.summarise('ক '.repeat(200), 40);
assert(short.length <= 40 && short.endsWith('…'), 'a long body is cut with an ellipsis');
assert.equal(markdown.summarise(''), '');

// --- the pages share it ---------------------------------------------------
const reader = fs.readFileSync(path.join(__dirname, '..', 'own-writing.js'), 'utf8');
const admin = fs.readFileSync(path.join(__dirname, '..', 'admin.js'), 'utf8');
for (const [name, source] of [['reader', reader], ['admin', admin]]) {
  assert(/window\.DawahxMarkdown/.test(source), `${name} uses the shared renderer`);
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(code), `${name} never injects HTML`);
}

console.log('Writing markdown: headings, lists, quotes, inline styles, safe links, no markup from text and shared use by reader and editor pass.');
