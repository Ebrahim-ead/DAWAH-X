'use strict';
// The owner's writing place is now the content studio: four numbered steps —
// 01 kind, 02 identity, 03 the text (introduction, chapters, conclusion),
// 04 sources — with a live summary in the margin. These tests pin the two
// halves of the promise:
//
//   · the conversion is lossless: what is written in the steps becomes ordinary
//     markdown (the only thing the Worker has ever stored), and an existing
//     article opens back into the same steps;
//   · the page really has the four steps, the add buttons, and the hidden
//     textarea that is still the single value that is saved.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const S = require('../admin-studio.js');

// --- the conversion ---------------------------------------------------------
const written = {
  intro: 'ভূমিকা: এই লেখার উদ্দেশ্য।',
  chapters: [
    { title: 'প্রথম অধ্যায়', body: 'প্রথম অধ্যায়ের লেখা।\n\nদ্বিতীয় অনুচ্ছেদ।' },
    { title: 'দ্বিতীয় অধ্যায়', body: 'দ্বিতীয় অধ্যায়ের লেখা।' },
  ],
  outro: 'সারসংক্ষেপ ও উপসংহার।',
  refs: [{ name: 'সহীহ বুখারী', url: 'https://example.org/bukhari' }],
};
const body = S.serialize(written);
assert(body.startsWith('ভূমিকা: এই লেখার উদ্দেশ্য।'), 'the introduction comes first, with no heading invented');
assert(body.includes('\n## প্রথম অধ্যায়\n'), 'a chapter title is written as a heading');
assert(body.includes('\n## দ্বিতীয় অধ্যায়\n'), 'every chapter keeps its own heading');
assert(body.includes('https://example.org/bukhari'), 'a source keeps its address');
assert(body.split('\n\n').length >= 6, 'blocks are separated by exactly one blank line');

// What is stored opens back into the same steps.
const reopened = S.parse(body);
assert.deepEqual(reopened.chapters.map((c) => c.title), ['প্রথম অধ্যায়', 'দ্বিতীয় অধ্যায়'], 'chapters survive a save and a reload');
assert.equal(reopened.chapters[0].body, 'প্রথম অধ্যায়ের লেখা।\n\nদ্বিতীয় অনুচ্ছেদ।', 'and each keeps its own paragraphs');
assert.equal(reopened.refs.length, 1, 'sources come back as sources, not as body text');
assert.equal(reopened.refs[0].url, 'https://example.org/bukhari');
assert.equal(S.serialize(reopened), body, 'serialising what was parsed is stable');

// An article written the old way — before the studio existed — still opens.
const legacy = '# পুরোনো শিরোনাম\n\nএকটানা লেখা\nদ্বিতীয় লাইনে।\n\n## দ্বিতীয় শিরোনাম\n\nদ্বিতীয় অংশের লেখা।';
const old = S.parse(legacy);
assert.equal(old.intro, '# পুরোনো শিরোনাম\n\nএকটানা লেখা\nদ্বিতীয় লাইনে।',
  'a one-hash title at the very top is kept as the writer wrote it');
assert.equal(old.chapters.length, 1, 'a two-hash heading becomes a chapter');
assert.equal(old.chapters[0].title, 'দ্বিতীয় শিরোনাম');
assert.equal(old.chapters[0].body, 'দ্বিতীয় অংশের লেখা।');

// Headings the writer chose are not rewritten. A `###` written years ago must not
// come back as `##` after one save, or the article silently changes under the owner.
const deep = '# নাম\n\nভূমিকা।\n\n### ছোট শিরোনাম\n\nতার নিচের কথা।\n\n## বড় শিরোনাম\n\nশেষ কথা।';
assert.equal(S.serialize(S.parse(deep)), deep, 'an old article keeps the heading levels its writer chose');

// A piece with no headings at all is all introduction — never lost, never invented.
const plain = S.parse('শুধু লেখা, কোনো শিরোনাম নেই।\n\nদ্বিতীয় অনুচ্ছেদ।');
assert.equal(plain.intro, 'শুধু লেখা, কোনো শিরোনাম নেই।\n\nদ্বিতীয় অনুচ্ছেদ।', 'plain prose is the introduction');
assert.equal(plain.chapters.length, 0, 'and no chapter is invented');
assert.equal(S.serialize(plain), 'শুধু লেখা, কোনো শিরোনাম নেই।\n\nদ্বিতীয় অনুচ্ছেদ।', 'and it saves back unchanged');

// Empty stays empty, and gives the writer a place to start.
const fresh = S.blank();
assert.equal(S.serialize(fresh), '', 'a new piece has nothing in it yet');
assert.equal(S.wordCount(''), 0);
assert.equal(S.parse('').chapters.length, 0);

// A conclusion is only split off when the last chapter is long enough to have
// one; otherwise it stays inside the chapter, so nothing is ever mislaid.
const withOutro = S.parse('## অধ্যায়\n\nএক।\n\nদুই।\n\nতিন।');
assert.equal(withOutro.outro, 'তিন।', 'a distinct closing paragraph becomes the conclusion');
const shortChapter = S.parse('## অধ্যায়\n\nএক।\n\nদুই।');
assert.equal(shortChapter.outro, '', 'a short chapter keeps everything inside it');
assert.equal(shortChapter.chapters[0].body, 'এক।\n\nদুই।');

// Word count is counted in words, not characters.
assert.equal(S.wordCount('এক দুই তিন'), 3);
assert.equal(S.wordCount('## শিরোনাম\n\nএক দুই'), 3, 'the heading marks do not count as a word');

// --- the page and the script ------------------------------------------------
const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
for (const [step, label] of [['1', 'কনটেন্টের ধরন'], ['2', 'পরিচিতি ও সার্চ'], ['3', 'মূল লেখা'], ['4', 'তথ্যসূত্র']]) {
  assert(html.includes(`data-step="${step}"`), 'the page has step ' + step);
  assert(html.includes(label), 'and it is named «' + label + '»');
}
assert((html.match(/class="ad-step-no"/g) || []).length === 4, 'all four steps are numbered');
assert(html.includes('data-add-chapter'), 'the page offers «＋ অধ্যায় যোগ»');
assert(html.includes('data-add-ref'), 'and «＋ তথ্যসূত্র যোগ»');
assert(html.includes('data-own-chapters'), 'the page has the chapter row');
assert(html.includes('data-own-refs'), 'and the sources row');
assert(html.includes('data-own-intro'), 'the introduction has its own box');
assert(html.includes('data-own-outro'), 'and so does the conclusion');
assert(html.includes('data-own-summary-title'), 'the margin carries a live summary');
assert(html.includes('data-own-checklist'), 'and the pre-publish checklist');
assert(/id="own-excerpt"[^>]*maxlength="280"/.test(html), 'the short description is capped at 280, as the counter says');
assert(/id="own-body"[^>]*class="ad-body-source"|class="ad-body-source"[^>]*id="own-body"/.test(html),
  'the saved textarea is still the one #own-body the Worker path reads');
assert(html.includes('admin-studio.js'), 'the page loads the studio converter');
// The kind control is a choice, with a free box for anything not listed.
assert(/<select[^>]*id="own-kind"/.test(html), 'the division is a list to pick from');
assert(html.includes('id="own-kind-custom"'), 'and a free box for a division of the owner’s own');

// Only one copy of each action button: two sets would be two ids, and the
// second press would do nothing.
for (const id of ['own-publish', 'own-save-draft', 'own-new']) {
  assert.equal((html.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, 'exactly one #' + id);
}

// --- the console on a phone -------------------------------------------------
// The owner writes from a phone, and the browser sweep fails any control under
// 40px tall there. The new controls must be thumb-sized, and the rule that says
// so has to come after the desktop sizes or it is silently undone.
const phoneBlock = html.indexOf('/* Every control the owner presses');
assert(phoneBlock > 0, 'the console has its phone rules');
const phoneRules = html.slice(phoneBlock, phoneBlock + 2000);
const thumbRule = phoneRules.split('\n').find((line) => line.includes('.ad-chapter-del'));
assert(thumbRule && /min-height:42px/.test(thumbRule), 'the chapter and source buttons are thumb-sized on a phone');

// --- nothing that already worked was taken away ------------------------------
assert(script.includes("ownSaveBtn?.addEventListener('click', () => saveOwn('draft'))"), 'saving a draft is untouched');
assert(script.includes("ownPublishBtn?.addEventListener('click', () => saveOwn('published'))"), 'publishing is untouched');
assert(html.includes('data-own-linkcheck'), 'the link check is still there');
assert(html.includes('data-own-preview'), 'the full preview is still there');
assert(html.includes('data-own-publish-at') || html.includes('id="own-publish-at"'), 'scheduled publishing is still there');

console.log('Content studio: four steps convert losslessly to the text the Worker stores, old articles reopen as chapters, the conclusion and sources are handled safely, and the page carries every hook.');
