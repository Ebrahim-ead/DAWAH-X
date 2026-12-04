#!/usr/bin/env node
/* DAWAH X — সাইটের ওজনের হিসাব ও বাজেট (কোনো ফাইল বদলায় না)
 *
 * কেন: GitHub Pages-এ প্রকাশিত সাইট ১ GB (uncompressed) পর্যন্ত; তার বেশি হলে
 * ডিপ্লয় ব্যর্থ হয় — সেটি জানা যায় সীমা ছোঁয়ার পরে, যখন ইতিমধ্যে কিছু ভাঙা।
 * এই টুল নিজের ফাইল গুনে আগেই বলে দেয় কতটা পথ বাকি, আর কোন অংশ সবচেয়ে ভারী।
 *
 *   node tools/size-budget.cjs            → হিসাব + বাজেট যাচাই (সীমার ৭৫% ছাড়ালে ব্যর্থ)
 *   node tools/size-budget.cjs --json     → একই হিসাব, 기계가 পড়ার মতো JSON
 *   node tools/size-budget.cjs --free     → বাজেট যাচাই ছাড়া কেবল হিসাব
 *
 * সংখ্যাগুলো সবই এই রিপোর নিজের ফাইল থেকে গোনা — কোনো অনুমান বা বাইরের তথ্য নয়।
 * সীমাটি GitHub-এর ডকুমেন্টে লেখা (1 GB); সেটি বদলালে এখানেও বদলাতে হবে।
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// published limit (GitHub Pages) and the share above which this build warns
const LIMITS = { pages_bytes: 1024 ** 3, soft_ratio: 0.75 };

// what is not published: the repo's own machinery and working files
const SKIP = new Set(['.git', 'node_modules', '.github', 'tools', 'tests', '.arena', 'dist', 'build']);

function walk(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) {
      const st = fs.statSync(full);
      out.push({ rel: path.relative(ROOT, full).split(path.sep).join('/'), size: st.size });
    }
  }
}

const files = [];
walk(ROOT, files);
const byArea = new Map();
for (const f of files) {
  // one level of grouping: a folder name, or the extension at the root
  const top = f.rel.includes('/') ? f.rel.split('/')[0] + '/' : f.rel.replace(/^.*\./, '*.');
  const area = byArea.get(top) || { files: 0, bytes: 0 };
  area.files += 1;
  area.bytes += f.size;
  byArea.set(top, area);
}
const areas = [...byArea.entries()]
  .map(([name, v]) => ({ name, files: v.files, bytes: v.bytes }))
  .sort((a, b) => b.bytes - a.bytes);
const total = files.reduce((sum, f) => sum + f.size, 0);
const biggest = files.slice().sort((a, b) => b.size - a.size).slice(0, 10)
  .map((f) => ({ name: f.rel, bytes: f.size }));

const report = {
  files: files.length,
  bytes: total,
  mb: Math.round(total / 1e5) / 10,
  limit_mb: Math.round(LIMITS.pages_bytes / 1e5) / 10,
  used_ratio: total / LIMITS.pages_bytes,
  soft_bytes: Math.round(LIMITS.pages_bytes * LIMITS.soft_ratio),
  areas: areas.slice(0, 12).map((a) => ({ ...a, mb: Math.round(a.bytes / 1e5) / 10 })),
  biggest: biggest.map((f) => ({ ...f, kb: Math.round(f.bytes / 1024) })),
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 1));
} else {
  console.log('সাইটের ওজন: ' + report.mb + ' MB / ' + report.limit_mb + ' MB ('
    + Math.round(report.used_ratio * 100) + '%), ' + report.files.toLocaleString('en-US') + ' ফাইল');
  console.log('\nকোন অংশ কতটা:');
  for (const a of report.areas) console.log('  ' + a.name.padEnd(18) + String(a.mb).padStart(8) + ' MB  '
    + a.files.toLocaleString('en-US').padStart(7) + ' ফাইল');
  console.log('\nসবচেয়ে বড় ১০ ফাইল:');
  for (const f of report.biggest) console.log('  ' + String(f.kb).padStart(8) + ' KB  ' + f.name);
}

const free = process.argv.includes('--free');
if (!free && total > report.soft_bytes) {
  console.error('\n✗ সাইট ' + report.mb + ' MB — বাজেটের ' + Math.round(LIMITS.soft_ratio * 100)
    + '% (' + Math.round(report.soft_bytes / 1e6) + ' MB) ছাড়িয়ে গেছে। '
    + 'নতুন বড় ফাইল যোগ করার আগে পুরোনো কিছু ছোট করুন (SHARE_MAX দেখুন)।');
  process.exit(1);
}
if (!free) console.log('\n✓ ওজন বাজেটের ভিতরে।');
module.exports = { LIMITS };
