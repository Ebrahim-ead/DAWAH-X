'use strict';
/* এক নজরে সাইটের স্বাস্থ্য: প্রতিটি সংখ্যা সাইটের নিজের ফাইল থেকে, অনুমান নয়। */
const assert = require('assert'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'admin-health.js'), 'utf8');
const index = JSON.parse(fs.readFileSync(path.join(root, 'content-index.json'), 'utf8'));
const history = JSON.parse(fs.readFileSync(path.join(root, 'content-history.json'), 'utf8'));

assert(/data-admin-health/.test(html), 'the panel has a mount point');
assert(/admin-health\.js/.test(html), 'the panel loads its own script');
assert(/aria-labelledby="ad-health-title"/.test(html), 'the panel is a labelled section');
assert(/এক নজরে সাইটের স্বাস্থ্য/.test(html), 'the panel speaks Bengali');
assert(!/fetch\([^)]*(admin|token|password)/i.test(js), 'it only reads public files, never the console API');
assert(!/innerHTML/.test(js), 'every number is written as text, never as markup');
assert(/content-index\.json/.test(js) && /content-history\.json/.test(js), 'it reads the real indexes');
assert(/পাওয়া যায়নি/.test(js), 'a missing file is admitted instead of drawn as zero');
/* the numbers it shows must exist in the files it reads */
for (const key of ['texts', 'hadith', 'videos', 'books']) assert(typeof index.sources[key] === 'number', 'content-index has ' + key);
assert(index.videos.withDate + index.videos.datesUnknown <= index.videos.total, 'dated + undocumented never exceeds the total');
assert(Object.keys(history.days).length > 0, 'content-history has days');
console.log('admin health panel: one screen of real file counts, honest freshness, nothing invented passes');
