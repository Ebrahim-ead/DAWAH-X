'use strict';
/* `BUILD` in ai-worker/worker.mjs is what `/version` reports, and `/version` is the
   only way to ask a deployed Worker «which code are you running». The stamp was
   edited by hand, so it kept saying the same thing long after the code moved — on
   2026-12-30 the site answered «build: 2026-12-11-engines» while the merged provider
   and search fixes were days newer, and there was no way to tell from the outside
   whether a fix had reached production or was only sitting in the repository.
   The rule now holds itself, the same way sw.js's VERSION does: change any file the
   Worker ships and this test asks for a new stamp. */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'ai-worker');
const record = path.join(root, 'tests', 'worker-build-fingerprint.json');

const worker = fs.readFileSync(path.join(dir, 'worker.mjs'), 'utf8');
const found = /const BUILD = '([^']+)'/.exec(worker);
assert(found, 'worker.mjs declares a BUILD stamp for /version');
const build = found[1];

/* everything the deploy sends: the module graph and the config that binds it */
const files = fs.readdirSync(dir).filter((f) => /\.(mjs|sql|toml)$/.test(f)).sort();
assert(files.includes('worker.mjs'), 'the Worker source is part of the fingerprint');
const digest = crypto.createHash('sha256');
for (const file of files) digest.update(file).update('\0').update(fs.readFileSync(path.join(dir, file))).update('\0');
const hash = digest.digest('hex');

const write = () => fs.writeFileSync(record, JSON.stringify({ build, files, hash }, null, 1) + '\n');

if (!fs.existsSync(record)) { write(); console.log(`worker build: recorded '${build}' — commit tests/worker-build-fingerprint.json with this change`); process.exit(0); }
const saved = JSON.parse(fs.readFileSync(record, 'utf8'));

if (saved.build !== build) {
  write();
  console.log(`worker build: ${saved.build} → ${build} — fingerprints recorded; commit tests/worker-build-fingerprint.json with this change`);
  process.exit(0);
}

assert.equal(hash, saved.hash,
  `ai-worker/ changed but worker.mjs still says BUILD '${build}'.\n` +
  '  A deployed Worker then cannot be told apart from an old one, and "is my fix live?"\n' +
  '  has no answer. Fix: raise `const BUILD =` in ai-worker/worker.mjs (date + a word,\n' +
  '  e.g. 2026-12-30-providers), then re-run this test to record the new fingerprints.');

console.log(`worker build: ${build} matches every file the Worker ships (${files.length} files)`);
