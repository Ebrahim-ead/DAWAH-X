'use strict';
// The rule `sw.js` states about itself, enforced: a PRECACHEd file that changes
// needs a new VERSION.
//
// `live.js` is in `PRECACHE`, which the service worker fetches once per VERSION at
// install time and then serves from the shell cache. Two PRs changed `live.js`
// (#239 added the Worker request, #240 the 20-minute window) and neither touched
// `VERSION`, so a reader whose browser had the app already installed went on
// using the older script — the page never asked `/live-now` at all. From the
// outside that looked like «a channel is live and no button appears».
//
// The check cannot see git history from inside a test, so it compares what the
// shell would hold against a manifest kept beside this test: the fingerprint of
// every PRECACHEd file at the time VERSION was last bumped. Change a PRECACHEd
// file without bumping VERSION and this fails, with the exact lines to run.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

// --- read the service worker's own declarations -----------------------------
const versionMatch = sw.match(/const VERSION='(v\d+)'/);
assert(versionMatch, 'sw.js declares a VERSION');
const version = versionMatch[1];

const precacheMatch = sw.match(/const PRECACHE=\[([\s\S]*?)\];/);
assert(precacheMatch, 'sw.js declares PRECACHE');
const precached = [...precacheMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

assert(precached.includes('live.js'),
  'live.js is in PRECACHE — that is why its changes need a VERSION bump');
assert(precached.length > 20, 'PRECACHE is the real list, not a stub');

// --- the fingerprint this test keeps ----------------------------------------
const manifestPath = path.join(__dirname, 'sw-precache-fingerprint.json');
const fingerprint = () => {
  const out = {};
  for (const file of precached) {
    const target = path.join(root, file);
    if (!fs.existsSync(target)) continue; // an optional asset; the install tolerates those
    const body = fs.readFileSync(target);
    out[file] = crypto.createHash('sha256').update(body).digest('hex').slice(0, 16);
  }
  return out;
};

const current = fingerprint();
const seen = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  : null;

if (!seen || seen.version !== version) {
  // A new VERSION is exactly the moment the record is allowed to change: the
  // worker refetches every PRECACHEd file at install, so nothing can be stale.
  // Rewriting it here keeps the check honest — otherwise every run after the
  // first would compare against a snapshot that silently followed whatever the
  // files said, and the rule would never fail again.
  fs.writeFileSync(manifestPath, JSON.stringify({ version, files: current }, null, 2) + '\n');
  console.log('sw precache: ' + (seen ? seen.version + ' → ' : '') + version +
    ' — fingerprints recorded; commit tests/sw-precache-fingerprint.json with this change');
} else {
  const changed = Object.keys(current).filter((file) => seen.files[file] !== current[file]);
  const added = Object.keys(current).filter((file) => !(file in seen.files));
  const drifted = changed.concat(added);
  assert.deepEqual(drifted, [],
    'these PRECACHEd files changed but sw.js still says ' + version + ': ' + drifted.join(', ') +
    '\n  A reader with the app installed keeps the old copy until VERSION moves.' +
    '\n  Fix: raise `const VERSION=` in sw.js (v' + (Number(version.slice(1)) + 1) + '), then re-run this test.');
  console.log('sw precache: ' + version + ' still matches every PRECACHEd file');
}
