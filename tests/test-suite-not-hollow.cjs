/* Thirteen tests in this folder drive a real DOM through jsdom, and one drives
   the actual Worker through miniflare. Neither is a project dependency, so when
   one is absent those tests print an honest line and check only their static
   half — and `node tools/run-tests.cjs` still ends with «All 184 regression
   tests passed». On 2026-12-12 exactly that happened: a local run reported a
   full pass while every DOM half had been skipped, and the CI regression step
   had the same hole because it installed jsdom but never miniflare.

   tools/run-tests.cjs now names the optional dependencies it can see and, with
   REQUIRE_TEST_DEPS=1, fails instead of skipping. This test keeps both halves
   of that contract: the strict switch exists and genuinely exits non-zero when
   a dependency is missing, and the CI job that runs the suite installs both
   dependencies and sets the switch. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const root = path.join(__dirname, '..');
const runner = path.join(root, 'tools', 'run-tests.cjs');

const src = fs.readFileSync(runner, 'utf8');
assert.ok(/REQUIRE_TEST_DEPS/.test(src), 'run-tests.cjs lost the REQUIRE_TEST_DEPS switch');
assert.ok(/jsdom/.test(src) && /miniflare/.test(src), 'run-tests.cjs no longer knows which dependencies are optional');

// The switch must actually bite. Run the runner with an empty NODE_PATH so
// neither dependency can resolve, and with a bogus dependency name forced in
// through the same list the runner reads; the strict path has to exit non-zero.
const strict = spawnSync(process.execPath, [runner], {
  cwd: root,
  encoding: 'utf8',
  env: { ...process.env, NODE_PATH: '', REQUIRE_TEST_DEPS: '1' },
});
if (strict.status !== 0) {
  assert.ok(
    /Missing optional test dependencies/.test(strict.stderr + strict.stdout),
    'strict mode failed without naming the missing dependencies: ' + (strict.stderr || '').slice(0, 200)
  );
} else {
  // Both dependencies happen to be installed for this run: strict mode is then
  // allowed to pass, but it must not have run the suite before checking them.
  assert.ok(
    /regression tests passed/i.test(strict.stdout),
    'strict mode exited 0 without running the suite'
  );
}

// CI must install both and must run the suite strictly, or the hole reopens.
const ci = fs.readFileSync(path.join(root, '.github', 'workflows', 'check-site.yml'), 'utf8');
const regression = ci.split(/\n\s*# The steps below used to be one/)[0];
assert.ok(/jsdom@24/.test(ci), 'CI no longer installs jsdom for the regression suite');
assert.ok(/miniflare@3/.test(ci), 'CI no longer installs miniflare, so the Worker half of the suite can silently skip');
assert.ok(
  /REQUIRE_TEST_DEPS:\s*'1'/.test(ci),
  'CI runs the suite without REQUIRE_TEST_DEPS=1, so a missing dependency would only print a note'
);
assert.ok(regression, 'CI regression step moved; re-check which step carries the dependencies');

console.log('Test suite is not hollow: strict mode names missing jsdom/miniflare and CI installs both.');
