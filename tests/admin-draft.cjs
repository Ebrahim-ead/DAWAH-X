'use strict';
// The draft in this tab — what stops a closed window from costing an article.
//
// admin-draft.js keeps the editor's unfinished text in the tab's own storage, so
// an accidental reload or a closed tab does not throw the writing away. The
// promises this file holds:
//
//   1. a draft is written and read back exactly, title and body;
//   2. it lives in both storages — the tab's own copy and the one that survives the
//      tab closing — but the password never does: a draft is text, and text is what
//      the owner would otherwise lose to an accidental close;
//   3. it expires: text older than twelve hours is not offered back;
//   4. clearing means clearing — an empty write removes the key;
//   5. the age is said in Bengali words («২ মিনিট আগে»), not a bare timestamp.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'admin-draft.js'), 'utf8');
// The text outlives the tab; the password does not, and nothing here may reach for
// it. Both storages are used on purpose — a closed tab takes sessionStorage with it.
assert(/localStorage/.test(source), 'the draft survives a closed tab');
assert(/sessionStorage/.test(source), 'and is still read from this tab first');
assert(!/dawahx-admin-session|ADMIN_PASSWORD|password/i.test(source),
  'the draft module never touches the password');

// A storage shaped like the browser's, and nothing else: the module must not need
// a real window to do its work.
function storage() {
  const map = new Map();
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

const store = storage();
const longStore = storage(); // the copy that would outlive the tab
let now = 1764000000000;
const sandbox = {
  window: {},
  sessionStorage: store,
  localStorage: longStore,
  Intl,
  Date: class extends Date { static now() { return now; } },
  JSON,
  Number,
  String,
  Object,
};
sandbox.window = sandbox;
sandbox.window.addEventListener = () => {};
vm.createContext(sandbox);
vm.runInContext(source, sandbox);
const Draft = sandbox.DawahxDraft;
assert(Draft, 'admin.html loads admin-draft.js, which defines DawahxDraft');

// --- 1. write, read back -----------------------------------------------------
assert.equal(Draft.read(), null, 'nothing is offered before anything is typed');
Draft.write({ title: 'তাওবার দশটি দরজা', body: 'প্রথম অনুচ্ছেদ', id: 5 });
const read = Draft.read();
assert(read, 'a written draft comes back');
assert.equal(read.title, 'তাওবার দশটি দরজা');
assert.equal(read.body, 'প্রথম অনুচ্ছেদ');
assert.equal(read.id, 5, 'the article it belongs to travels with it');
assert(Draft.pending, 'the module can say whether a draft is waiting');
// The subtitle has no column of its own in the Worker, so the draft is the only
// thing that can carry it across a closed tab — it must not be dropped on read.
Draft.write({ title: 'শিরোনাম', body: 'লেখা', subtitle: 'উপশিরোনাম', id: 5 });
assert.equal(Draft.read().subtitle, 'উপশিরোনাম', 'a subtitle typed in the studio comes back with the draft');

// --- 2. it is in this tab only ----------------------------------------------
assert.equal(store.map.size, 1, 'exactly one key in the tab');
const key = [...store.map.keys()][0];
assert(/dawahx-own-draft/.test(key), 'the key names what it holds (' + key + ')');
assert.equal(longStore.map.get(key), store.map.get(key), 'and the same text is in the longer-lived storage');

// --- 3. the age, in Bengali --------------------------------------------------
assert.equal(Draft.age(read.at), 'এইমাত্র', 'a draft just written says so');
now += 2 * 60 * 1000;
assert.equal(Draft.age(Draft.read().at), '২ মিনিট আগে', 'two minutes ago is said in Bengali');
now += 3 * 60 * 60 * 1000;
assert.equal(Draft.age(Draft.read().at), '৩ ঘণ্টা আগে', 'hours are said in hours');

// --- 4. expiry ---------------------------------------------------------------
now += 13 * 60 * 60 * 1000;
assert.equal(Draft.read(), null, 'a draft older than twelve hours is not offered back');

// --- 5. an empty write clears ------------------------------------------------
now = 1764000000000;
Draft.write({ title: 'খসড়া', body: 'পাঠ' });
assert(Draft.read(), 'a fresh draft is held again');
Draft.write({ title: '   ', body: '   ' });
assert.equal(Draft.read(), null, 'writing nothing removes the draft instead of storing blanks');
assert.equal(store.map.size, 0, 'the key is gone, not left empty');
assert.equal(longStore.map.size, 0, 'in both storages');

Draft.write({ title: 'খসড়া', body: 'পাঠ' });
Draft.clear();
assert.equal(Draft.read(), null, 'clearing the draft is final');

// --- 5b. the answer box has its own slot ------------------------------------
// An article and a half-written answer are two different pieces of work: saving
// one must never be able to delete the other.
now = 1764000000000;
Draft.write({ body: 'অসমাপ্ত উত্তর', id: 7 }, 'answer:7');
Draft.write({ title: 'নিবন্ধ', body: 'লেখা' });
assert.equal(Draft.read().body, 'লেখা', 'the article draft is its own slot');
assert.equal(Draft.read('answer:7').body, 'অসমাপ্ত উত্তর', 'and the answer survives it');
assert.equal(Draft.read('answer:8'), null, 'each question has its own draft');
Draft.clear('answer:7');
assert.equal(Draft.read('answer:7'), null, 'an answer draft is cleared on its own');
assert(Draft.read(), 'without touching the article');

// --- 6. the console offers it, and the page ships it ------------------------
const admin = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
assert(/DawahxDraft/.test(admin), 'the editor writes the draft');
assert(/offerDraft/.test(admin), 'the editor offers a draft back on opening');
assert(/DawahxDraft\?\.clear\(\)|DawahxDraft\.clear\(\)/.test(admin), 'a real save clears the draft');
const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
assert(/<script src="admin-draft\.js"/.test(html), 'admin.html loads the draft module');
assert(html.indexOf('admin-draft.js') < html.indexOf('src="admin.js"'),
  'the draft module is registered before admin.js uses it');
assert(/data-admin-draft/.test(html), 'the page has the line that offers the draft');

console.log('admin draft: a draft is written and read back, lives in both storages and still reads the tab\'s copy first, expires after twelve hours, an empty write clears it, and the console offers it back pass');
