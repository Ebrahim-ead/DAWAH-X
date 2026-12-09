'use strict';
// The writing place in the owner's panel is now a row of small boxes — a
// paragraph, a heading, a list, a quote — instead of one large textarea. These
// tests pin the two halves of that promise:
//
//   · the conversion is lossless: what is written in the boxes becomes ordinary
//     text (the only thing the Worker has ever stored), and an existing article
//     opens back into the same boxes;
//   · the page really has the boxes, the four buttons, and the hidden textarea
//     that is still the single value that is saved.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const S = require('../admin-sections.js');

// --- the conversion ---------------------------------------------------------
const written = [
  { type: 'heading', text: 'প্রথম অধ্যায়' },
  { type: 'para', text: 'প্রথম অনুচ্ছেদের লেখা।' },
  { type: 'list', ordered: false, items: ['প্রথম পয়েন্ট', 'দ্বিতীয় পয়েন্ট'] },
  { type: 'quote', text: 'যে বাক্যটি উদ্ধৃত' },
  { type: 'para', text: 'শেষ অনুচ্ছেদ।' },
];
const body = S.serialize(written);
assert.equal(body.split('\n\n').length, 5, 'every section is its own block, with exactly one blank line between');
assert(body.startsWith('## প্রথম অধ্যায়\n\n'), 'a heading is written as a heading, not as bold text');
assert(body.includes('\n- প্রথম পয়েন্ট\n- দ্বিতীয় পয়েন্ট\n'), 'a list is one line per point');
assert(body.includes('\n> যে বাক্যটি উদ্ধৃত\n'), 'a quote keeps its marker');

// What is stored opens back into the same boxes.
const reopened = S.parse(body);
assert.deepEqual(reopened.map((s) => s.type), ['heading', 'para', 'list', 'quote', 'para'], 'each kind survives a save and a reload');
assert.deepEqual(reopened[2].items, ['প্রথম পয়েন্ট', 'দ্বিতীয় পয়েন্ট'], 'list points survive');
assert.equal(reopened[0].text, 'প্রথম অধ্যায়', 'the heading text survives');

// Part of the promise: writing the same thing twice does not drift.
assert.equal(S.serialize(S.parse(body)), body, 'serialising what was parsed is stable');

// An article written the old way still opens neatly.
const legacy = '# পুরোনো শিরোনাম\n\nএকটানা লেখা\nদ্বিতীয় লাইনে।\n\n1. প্রথম\n2. দ্বিতীয়\n\n> উদ্ধৃতি\nসেই উদ্ধৃতির পরের লাইন';
const old = S.parse(legacy);
assert.deepEqual(old.map((s) => s.type), ['heading', 'para', 'list', 'quote'], 'legacy articles split into readable sections');
assert.equal(old[2].ordered, true, 'a numbered list stays numbered');
assert.equal(old[3].text, 'উদ্ধৃতি\nসেই উদ্ধৃতির পরের লাইন', 'consecutive quote lines stay one quote');

// An article with no markup at all is one paragraph — never lost, never invented.
const plain = S.parse('শুধু লেখা, কোনো চিহ্ন নেই।');
assert.deepEqual(plain, [{ type: 'para', text: 'শুধু লেখা, কোনো চিহ্ন নেই।' }], 'plain text is one paragraph');

// Empty articles still give the owner somewhere to type.
assert.equal(S.fromText('').length, 1, 'an empty article has one empty box to start in');
assert.equal(S.count(S.fromText('')), 0, 'and it counts as zero characters');

// --- moving, removing -------------------------------------------------------
const order = [{ type: 'para', text: 'এক' }, { type: 'para', text: 'দুই' }, { type: 'para', text: 'তিন' }];
const copy = order.map((s) => Object.assign({}, s));
assert.equal(S.move(copy, 2, -1), true, 'a section can move up');
assert.deepEqual(copy.map((s) => s.text), ['এক', 'তিন', 'দুই'], 'and the order is what changed');
assert.equal(S.move(copy, 0, -1), false, 'the first section cannot move above the first');
assert.equal(S.move(copy, 2, 1), false, 'the last cannot move below the last');
S.remove(copy, 1);
assert.deepEqual(copy.map((s) => s.text), ['এক', 'দুই'], 'removing a section keeps the rest in order');
copy.length = 0;
S.remove(S.fromText(''), 0);
const only = S.fromText('');
S.remove(only, 0);
assert.equal(only.length, 1, 'removing the last box leaves one empty box, never a blank page');

// --- the page and the script ------------------------------------------------
const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
for (const type of ['para', 'heading', 'list', 'quote']) {
  assert(html.includes(`data-add-section="${type}"`), 'the page offers the ' + type + ' button');
  assert(script.includes(`data-add-section`), 'the script wires the section buttons');
}
assert(html.includes('data-own-sections'), 'the page has the section row');
assert(html.includes('data-own-sections-empty'), 'and a friendly note for when it is empty');
assert(/id="own-body"[^>]*class="ad-body-source"|class="ad-body-source"[^>]*id="own-body"/.test(html),
  'the saved textarea is still the one #own-body the Worker path reads');
assert(html.includes('admin-sections.js'), 'the page loads the section converter');
// The kind control is a choice, with a free box for anything not listed.
assert(/<select[^>]*id="own-kind"/.test(html), 'the division is a list to pick from');
assert(html.includes('id="own-kind-custom"'), 'and a free box for a division of the owner’s own');
assert(/select[^>]*id="own-kind"/.test(script.replace(/getElementById\('own-kind'\)/, 'id="own-kind"')),
  'the script reads the chosen division');

// Bold and italic act on the box being typed in. The function is lifted out of
// admin.js and run against a stand-in box, so the real code is what is tested.
const wrapStart = script.indexOf('function wrapSelection(marker)');
assert(wrapStart > 0, 'the writing tools exist');
let depth = 0, wrapEnd = -1;
for (let i = script.indexOf('{', wrapStart); i < script.length; i += 1) {
  if (script[i] === '{') depth += 1;
  else if (script[i] === '}') { depth -= 1; if (depth === 0) { wrapEnd = i + 1; break; } }
}
const wrapSrc = script.slice(wrapStart, wrapEnd);
// Load the real function once, against whichever box is handed to it.
function makeDocument(box) { return { activeElement: box }; }
function loadWrap(doc) {
  return new Function('document', 'Event', wrapSrc + '; return wrapSelection;')(
    doc, function Event(type) { this.type = type; }
  );
}
function box(value, start, end) {
  return {
    tagName: 'TEXTAREA', className: 'ad-section', value,
    selectionStart: start, selectionEnd: end, caret: null, fired: false,
    closest: () => null,
    focus() {}, setSelectionRange(at) { this.caret = at; },
    dispatchEvent() { this.fired = true; },
  };
}

const middle = box('এবং লেখা', 4, 8);
loadWrap(makeDocument(middle))('**');
assert.equal(middle.value, 'এবং **লেখা**', 'bold wraps the selection where it sits');
assert.equal(middle.caret, 10, 'the caret sits after the wrapped words');
assert.equal(middle.fired, true, 'the change reaches the preview and the tab draft');

const empty = box('শব্দ', 4, 4);
loadWrap(makeDocument(empty))('*');
assert.equal(empty.value, 'শব্দ**', 'with nothing selected the pair is inserted ready to type inside');

// A heading box is not wrapped in markers: asterisks in a title would show.
const heading = box('শিরোনাম', 0, 0);
heading.tagName = 'INPUT';
loadWrap(makeDocument(heading))('**');
assert.equal(heading.value, 'শিরোনাম', 'a heading box is left alone');

// A list point is an input, but it is prose: bold there is useful and allowed.
const point = box('একটি পয়েন্ট', 0, 4);
point.tagName = 'INPUT';
point.closest = (sel) => (sel === '.ad-section-row' ? {} : null);
loadWrap(makeDocument(point))('**');
assert.equal(point.value, '**একটি** পয়েন্ট', 'a list point can still hold bold words');

// --- the console on a phone -------------------------------------------------
// The owner writes from a phone, and the browser sweep fails any control under
// 40px tall there. The new boxes must be thumb-sized, and the rule that says so
// has to come after the desktop sizes or it is silently undone.
const phoneBlock = html.indexOf('/* Every control the owner presses');
assert(phoneBlock > 0, 'the console has its phone rules');
const phoneRules = html.slice(phoneBlock, phoneBlock + 2000);
// The ▲▼✕ buttons and «＋ পয়েন্ট» are named in the phone block's shared
// thumb-size rule; the check that this rule actually wins is the ordering
// test below — the failure the browser sweep caught on the first push.
const sharedPhoneRule = phoneRules.split('\n').find(
  (line) => line.includes('.ad-section-move button') && line.includes('.ad-section-add-item'));
assert(sharedPhoneRule && /min-height:42px/.test(sharedPhoneRule),
  'the section controls are thumb-sized on a phone');
assert(phoneRules.includes('.ad-section-move button{width:42px;height:42px}'),
  'and the ▲▼✕ buttons get a square thumb target, wide as well as tall');
for (const desktop of ['.ad-section-move button{width:28px', '.ad-section-add-item{justify-self:start;min-height:30px']) {
  const at = html.indexOf(desktop);
  assert(at > 0, 'the desktop size exists: ' + desktop.slice(0, 24));
  assert(at < phoneBlock, 'the phone rules come after the desktop sizes it has to win over');
}
// A division chosen from a list must look like the inputs beside it.
assert(/\.ad-editor input,\.ad-editor textarea,\.ad-editor select\{/.test(html),
  'the division list is skinned with the rest of the editor');

// Nothing that already worked was taken away.
assert(script.includes("ownSaveBtn?.addEventListener('click', () => saveOwn('draft'))"), 'saving a draft is untouched');
assert(script.includes("ownPublishBtn?.addEventListener('click', () => saveOwn('published'))"), 'publishing is untouched');
assert(html.includes('data-own-linkcheck'), 'the link check is still there');
assert(html.includes('data-own-preview'), 'the preview is still there');

console.log('Section editor: boxes convert losslessly to the text the Worker stores, old articles reopen whole, movement and removal are safe, and the page carries every hook.');
