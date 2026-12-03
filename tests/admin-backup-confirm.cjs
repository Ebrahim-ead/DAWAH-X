'use strict';
// Two promises about not losing, and one about not deleting by reflex:
//
//   1. «সব বিষয়ের ব্যাকআপ» exists in the review panel, asks the Worker for the
//      whole database (`backup: true`), and writes what came back to a file whose
//      name carries the day — a backup the owner can find later;
//   2. deleting a comment, a question or an article is two presses in the page,
//      not a browser dialog, and an armed button never survives a change of mind
//      (a tick, a click elsewhere, another action);
//   3. a bulk press asks with the number of rows in the sentence.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const admin = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');

assert(/data-admin-backup/.test(html), 'the review panel carries a backup button');
assert(/<button[^>]*data-admin-backup[^>]*>সব বিষয়ের ব্যাকআপ<\/button>/.test(html), 'and it says what it is in Bengali');
assert(/data-admin-backup/.test(admin) && /backup:\s*true/.test(admin), 'pressing it asks the Worker for the full copy');
assert(/JSON\.stringify\(backup/.test(admin), 'and the answer is written as JSON, not as a screenshot of a table');
assert(/dawahx-backup-/.test(admin) && /taken_at/.test(admin), 'the file is named for the day it was taken');

// The confirm helper, and the places that use it.
assert(/function confirmOnce/.test(admin) && /function disarmAll/.test(admin), 'one two-step helper, one place that disarms');
assert(/confirmOnce\(button, \(\) => bnDigits\(picked\(\)\.length\)/.test(admin),
  'a bulk action names how many rows will change');
assert(/confirmOnce\(button, \(\) => bnDigits\(pickedOwn\(\)\.length\)/.test(admin),
  'the same for the article list');
assert(/confirm: 'নিশ্চিত\? আবার চাপুন'/.test(admin), 'a comment and a question delete arm themselves');
assert(!/confirm\('এই মন্তব্যটি সম্পূর্ণ মুছে ফেলবেন\?'\)/.test(admin), 'the browser dialog for a comment is gone');
assert(!/confirm\('এই প্রশ্নটি সম্পূর্ণ মুছে ফেলবেন\?'\)/.test(admin), 'and for a question');
// Escape, a click elsewhere, and a tick all put an armed button back.
assert(/event\.key === 'Escape'/.test(admin) && /disarmAll\(\);/.test(admin), 'Escape disarms');
assert(/const here = event\.target && event\.target\.closest \? event\.target\.closest\('\[data-armed\]'\)/.test(admin),
  'a click that is not on the armed button disarms it');

console.log('backup and two-step confirm: the whole database can be saved, and nothing is deleted on one press');
