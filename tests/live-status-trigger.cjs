'use strict';
// «Who is live now» must never be answered by a file that nobody is refreshing.
//
// `live-status.yml` writes `live.json`, and the video page shows the live button
// from it. On 2026-12-11 that file sat at 09:12 for the rest of the day: the cron
// was skipped, and a merge to `main` did not start the job because `push.paths`
// listed only four files and the merge touched none of them. The day's later fix
// added `main` to `branches` and left `paths` in place, so four more merges —
// `sw.js`, `app.js`, a test, documentation — still did not run it, and the file
// stayed at 16:41:59 while the clock said 17:56.
//
// Two things hold this together and both are checked here:
//   1. every push to main runs the job (so the file is refreshed by the merge
//      itself), and
//   2. the job's own commit cannot start it again — otherwise it would loop for
//      ever, which is the reason the `paths` list existed in the first place.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'live-status.yml'), 'utf8');

// --- the trigger ------------------------------------------------------------
const pushBlock = (() => {
  const start = workflow.indexOf('\n  push:');
  assert(start > 0, 'live-status.yml still reacts to a push');
  const rest = workflow.slice(start + 1);
  const end = rest.search(/\n  [a-z_]+:/); // the next top-level event
  return end > 0 ? rest.slice(0, end) : rest;
})();

assert(/branches:\s*\[[^\]]*'main'/.test(pushBlock) || /- main/.test(pushBlock),
  'live-status.yml runs on a push to main');

assert(!/^\s+paths:/m.test(pushBlock),
  'live-status.yml must not filter pushes by `paths`: a merge that changes anything ' +
  'else (sw.js, live.js, an article) left live.json with nobody refreshing it — ' +
  'that is what happened on 2026-12-11, twice in one day');

assert(/paths-ignore:[\s\S]*?live\.json/.test(pushBlock),
  'live-status.yml ignores a push that touches only live.json — this job writes that ' +
  'file, and watching it would make the job trigger itself for ever');

// --- the writer is still the one that feeds the button ----------------------
assert(/^name:\s*Live status\s*$/m.test(workflow), 'the workflow is still called Live status');

const writer = fs.readFileSync(path.join(root, 'tools', 'live-status.cjs'), 'utf8');
assert(/live\.json/.test(writer), 'tools/live-status.cjs still writes live.json');

const reader = fs.readFileSync(path.join(root, 'live.js'), 'utf8');
assert(/live\.json/.test(reader), 'live.js reads the file this workflow writes');

// The page must not believe a stale file for ever. 20 minutes is four cron slots;
// the number lives in live.js and this test only records that such a limit exists.
assert(/FILE_ONLY_MAX_AGE_MS\s*=\s*\d+\s*\*\s*60\s*\*\s*1000/.test(reader),
  'live.js gives a file-only answer a short life (FILE_ONLY_MAX_AGE_MS in minutes)');

// --- the cron is a backstop, not the only writer ----------------------------
assert(/cron:\s*'\*\/10 \* \* \* \*'/.test(workflow), 'the ten-minute cron is still declared');

console.log('live status: every main push refreshes live.json, and its own commit does not re-trigger it');
