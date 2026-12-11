'use strict';
// `build-data.yml`'s Commit step, checked for the failure it actually had.
//
// On 2026-12-11 the step failed on main with no useful log: `git add` was given
// `youtube-videos.min.jsontory.json`, because a new filename had been typed into
// the middle of an existing one. Every path in that list is a filename that must
// exist in the checkout, so a mangled entry fails at `git add` — but only after
// the job has already spent up to forty-five minutes building pages, and the log
// is too large to read without downloading it.
//
// Two rules, both found by that one bug:
//   1. every argument of `git add` must be a real file (or a real glob), and
//   2. the generated files this repository depends on must be in the list — the
//      step is the only thing that commits them, so forgetting one means the
//      file silently stops being published.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'build-data.yml'), 'utf8');

// --- the git add line -------------------------------------------------------
const line = workflow.split('\n').find((text) => /git add -A --/.test(text));
assert(line, 'build-data.yml still commits its output with one `git add -A --`');

const args = line
  .slice(line.indexOf('git add -A --') + 'git add -A --'.length)
  .trim()
  .split(/\s+/)
  .map((word) => word.replace(/^['"]|['"]$/g, ''));

assert(args.length > 10, 'the list is long enough to be the real one, not a stub');

// Every entry is either a literal file that exists, or a glob with a `*`.
const globExists = (pattern) => {
  // 'source-??-*.json' and 'sitemap-*.xml' style: turn the glob into a regex and
  // look for any file in the root that matches it.
  const rx = new RegExp('^' + pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.') + '$');
  return fs.readdirSync(root).some((name) => rx.test(name));
};

for (const arg of args) {
  if (arg.includes('*') || arg.includes('?')) {
    assert(globExists(arg), 'build-data.yml: the glob «' + arg + '» matches no file');
  } else {
    assert(fs.existsSync(path.join(root, arg)),
      'build-data.yml: «' + arg + '» is in the commit list but is not a file in the repository');
  }
}

// The exact shape of the bug: one filename with another typed into its middle.
// A real name never contains a second known name.
const suspicious = args.filter((arg) =>
  !arg.includes('*') && /\.(json|html|xml|txt)\.(json|html|xml|txt)/.test(arg));
assert.deepEqual(suspicious, [],
  'build-data.yml: a filename looks like two names spliced together — ' + suspicious.join(', '));

// --- the files this step is the only writer of ------------------------------
// If one of these is generated but never committed, it quietly stops being
// published: index.html's no-JS counts fell behind stats.json exactly this way.
for (const required of ['index.html', 'youtube-videos.min.json']) {
  assert(args.includes(required),
    'build-data.yml commits «' + required + '» — nothing else regenerates it on a video-only push');
}

// The two generators must run, or the committed files are the stale ones.
assert(/node tools\/build-stats\.cjs/.test(workflow),
  'build-data.yml rebuilds index.html\'s fallback counts');
assert(/node tools\/build-videos-min\.cjs/.test(workflow),
  'build-data.yml rebuilds the packed video catalogue');

// A generated file this job commits must not also be a push trigger, or the job
// would start itself again every time it commits.
const onBlock = workflow.slice(workflow.indexOf('on:'), workflow.indexOf('permissions:'));
assert(!onBlock.includes('youtube-videos.min.json'),
  'the packed catalogue is not a push trigger — this job writes it');

console.log('build-data: the commit list is real files, and the generated ones that matter are in it');
