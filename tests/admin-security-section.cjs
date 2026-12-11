'use strict';
// «নিরাপত্তা» in the console: the section exists, the router reaches it, and every
// admin route that checks the password records the attempt.
//
// The log itself has its own test (admin-security-log.cjs), which proves the
// password is never written. This one is about the wiring — the half a regression
// breaks silently: a section that is in the markup but not in `SECTIONS`, a route
// that is served but not advertised, an auth check that returns 401 without
// remembering anything.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const html = read('admin.html');
const admin = read('admin.js');
const cms = read('admin-cms.js');

// --- 1. the markup ---------------------------------------------------------------
for (const [name, re] of [
  ['the rail has a «নিরাপত্তা» entry', /data-cms-view="security"/],
  ['the view is on the page', /id="cms-view-security"/],
  ['it has a list', /data-admin-security-list/],
  ['it has a summary strip', /data-admin-security-summary/],
  ['it is called «লগইন লগ»', /<h2 id="ad-security-title">লগইন লগ<\/h2>/],
  ['the rail says «লগইন লগ» too', /লগইন লগ <span class="ad-badge" data-admin-security-badge/],
  ['it has an address table', /data-admin-security-worst/],
  ['and a filter for a chosen address', /data-admin-security-only-ip/],
  ['and a way to clear it', /data-admin-security-clear/],
  ['it has a refresh', /data-admin-security-refresh/],
  ['it states the retention window', /data-admin-security-retention/],
  ['it has its own row style', /\.ad-sec-row\{/],
  ['it has a badge slot on the rail', /data-admin-security-badge/],
]) {
  assert(re.test(html), name);
}

// --- 2. the router ---------------------------------------------------------------
assert(/'security'\]/.test(admin), 'SECTIONS names the section, so a shortcut can open it');
assert(/'security', 'manage'/.test(cms), 'VIEWS lets the router show the panel');
assert(/if \(kind === 'security'\) loadSecurity\(\)/.test(admin),
  'opening the section loads it — the panel is never shown with stale numbers');
assert(/async function loadSecurity\(\)/.test(admin), 'there is one reader');
assert(/function paintSecurity\(/.test(admin), 'and one painter');
assert(/call\('\/admin\/security'/.test(admin), 'the reader asks the route that exists');

// The probe: what the server cannot see. It must be sent with the sign-in, and it
// must never carry anything that identifies a person — no canvas, no fonts.
assert(/ask\.hit = securityProbe\(\)/.test(admin), 'the browser probe travels with the dashboard call');
// A correct password writes nothing, so the console has no sign-in flag to send.
assert(!/ask\.signin/.test(admin), 'no «this is a sign-in» flag is sent any more');
assert(!/passwordSeen/.test(admin), 'and no first-call bookkeeping is left behind');
// The route itself refuses a success, not only the callers.
const logModule = read('ai-worker/admin-log.mjs');
assert(/if \(outcome !== 'fail'\) return false;/.test(logModule),
  'recordAttempt refuses anything that is not a failure');
// Scoped to the probe itself. `getClientRects` appears elsewhere in this console
// for its own layout work, and a whole-file search would fail on that — a guard
// has to look at the thing it guards.
const probe = (admin.match(/const securityProbe = \(\(\) => \{[\s\S]*?\}\)\(\);/) || [''])[0];
assert(probe, 'the probe is a single, findable block');
assert(!/canvas|getImageData|AudioContext|getClientRects|fonts\.|WebGL/.test(probe),
  'the probe is not a fingerprint: it reads only what the browser volunteers');

// --- 3. every auth check records the attempt ------------------------------------
// The list is explicit: a route added later that checks the password without
// recording is exactly the regression this catches.
const ROUTES = ['comments', 'questions', 'submit-writing', 'suggestions', 'own-writing',
  'owner-dashboard', 'own-articles', 'owner-actions', 'videos', 'site-status'];
for (const name of ROUTES) {
  const src = read('ai-worker/' + name + '.mjs');
  assert(/recordAttempt\(/.test(src), `ai-worker/${name}.mjs records the attempt`);
  assert(/error: *'incorrect'/.test(src) || /error:'incorrect'/.test(src),
    `ai-worker/${name}.mjs still answers «incorrect» — the log must not change what a wrong password sees`);
}
// Own-writing has its own secret; it is still a door on the same log.
assert(/recordAttempt\(env,request,'fail'/.test(read('ai-worker/own-writing.mjs')),
  'the «নিজের লেখা» secret is logged too');

// --- 4. the route is served and advertised --------------------------------------
const worker = read('ai-worker/worker.mjs');
assert(/if\(path==='\/admin\/security'\)return adminSecurity\(/.test(worker), 'the route is served');
assert(/'admin\/security'\]/.test(worker), 'and advertised, so the health panel sees it');
assert(/import \{adminSecurity\} from '\.\/admin-security\.mjs'/.test(worker), 'from the reader module');

// --- 5. the table arrives with the deploy, like every other one ----------------
const ensure = read('ai-worker/ensure-tables.mjs');
assert(/CREATE TABLE IF NOT EXISTS admin_logins/.test(ensure), 'the table is created by the migration');
assert(/'admin_logins'/.test(ensure), 'and counted by TABLE_NAMES, so the health panel knows it');
assert(/CREATE TABLE IF NOT EXISTS admin_logins/.test(read('ai-worker/comments-schema.sql')),
  'the manual SQL file documents it too — the two paths must not drift');

console.log('✓ «নিরাপত্তা»: the section is wired, and every password check is remembered');
