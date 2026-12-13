'use strict';
/* A new upload has to reach the page that lists it.

   The gallery (videos.html) reads youtube-videos.min.json, not the plain
   catalogue: youtube-videos.json. update-videos.cjs only ever wrote the plain
   one. The workflows that run it push with `GITHUB_TOKEN`, and a push made that
   way does NOT start another workflow — so build-data.yml (which does rebuild
   the min file) never woke up for a video commit. On 2026-12-12 the plain
   catalogue held 32,187 videos and the packed one 32,178: nine uploads were on
   the site and impossible to see, and three regression tests failed in CI while
   passing on any checkout where somebody had rebuilt the file by hand.

   The fix is that every job which commits youtube-videos.json also rebuilds the
   min file (and the home fallback counts) in the same run. This test reads the
   workflow files and insists the steps are there; tests/videos-catalogue.cjs
   already proves the two files agree today. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const wf = (name) => fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8');

/* Anything that can add a video. A new one has to be added here as well, which
   is the point: the assertion is "every video writer rebuilds what the site
   reads". */
const writers = ['update-videos.yml', 'backfill-videos.yml'];

for (const name of writers) {
  const body = wf(name);
  assert(/youtube-videos\.json/.test(body), name + ' still writes the catalogue');

  const builds = body.indexOf('tools/build-videos-min.cjs');
  const commits = body.indexOf('git add');
  assert(builds >= 0,
    name + ' must run `node tools/build-videos-min.cjs` — a push made with GITHUB_TOKEN ' +
    'does not start build-data.yml, so nothing else will rebuild the file videos.html reads');
  assert(builds < commits,
    name + ': build-videos-min.cjs must run BEFORE `git add`, or the rebuilt file is not committed');
  assert(/youtube-videos\.min\.json/.test(body.slice(commits)),
    name + ': youtube-videos.min.json must be in the `git add` list, not left in the worktree');

  /* The home page shows the video count as a no-JS fallback; it comes from
     stats.json and was left stale by the same oversight. */
  assert(/tools\/build-stats\.cjs/.test(body),
    name + ': also run `node tools/build-stats.cjs` so index.html\'s fallback count is right');
  /* recent-data.json is the newest-uploads list recent.html renders. It is built
     from youtube-videos.json, so a workflow that changes the catalogue without
     rebuilding it leaves the page naming retired videos. */
  assert(/tools\/build-discovery\.cjs/.test(body),
    name + ': also run `node tools/build-discovery.cjs` so recent-data.json matches the catalogue');
  assert(name !== 'backfill-videos.yml' || /recent-data\.json/.test(body),
    name + ': commit recent-data.json — it is regenerated above, so it must be staged too');
  /* The owner console reads its counters from content-index.json; a video-only
     commit left it saying 32,178 while the catalogue held 32,187. */
  assert(/tools\/build-content-index\.cjs/.test(body),
    name + ': also run `node tools/build-content-index.cjs` so the console counters are not stale');
}

/* build-data.yml keeps its own rebuild — it fires for a repo-wide build and for
   a hand-run workflow_dispatch, and is the safety net for anything that commits
   the catalogue a different way. */
const buildData = wf('build-data.yml');
assert(/tools\/build-videos-min\.cjs/.test(buildData), 'build-data.yml still rebuilds the packed catalogue');
assert(/tools\/build-stats\.cjs/.test(buildData), 'build-data.yml still rebuilds stats.json');

/* The file itself: the packed catalogue must carry every valid record. */
const full = JSON.parse(fs.readFileSync(path.join(root, 'youtube-videos.json'), 'utf8'));
const min = JSON.parse(fs.readFileSync(path.join(root, 'youtube-videos.min.json'), 'utf8'));
const valid = full.filter((v) => /^[\w-]{11}$/.test(String(v && v.id || ''))).map((v) => v.id);
assert.equal(min.id.length, valid.length,
  'youtube-videos.min.json has ' + min.id.length + ' rows but the catalogue has ' + valid.length +
  ' valid ids — run `node tools/build-videos-min.cjs`');
const inMin = new Set(min.id);
const missing = valid.filter((id) => !inMin.has(id));
assert.deepEqual(missing.slice(0, 10), [],
  'these catalogue videos are missing from the packed file the gallery reads: ' + missing.join(', '));

const contentIndex = JSON.parse(fs.readFileSync(path.join(root, 'content-index.json'), 'utf8'));
assert.equal(contentIndex.sources.videos, valid.length,
  'content-index.json says ' + contentIndex.sources.videos + ' videos, the catalogue holds ' +
  valid.length + ' — run `node tools/build-content-index.cjs`');

console.log('Video sync: ' + valid.length + ' videos in both files; every writer rebuilds the packed file first.');
