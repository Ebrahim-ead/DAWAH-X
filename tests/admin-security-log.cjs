'use strict';
// «নিরাপত্তা» — the log of everyone who tries the owner's door.
//
// Two things are being proved here, and the second matters more than the first:
//
//   1. A wrong password is remembered with every detail the request carries — the
//      address, the country, the network, the browser, the device.
//   2. The password itself is never written down, in any form. Not the text, not
//      a digest of it, not a prefix of either. A log that stores wrong passwords
//      is a log that stores other people's passwords: autofill, a mistyped
//      address, a shared family device. The comparison stays two digests thrown
//      away; only the circumstances are kept.
//
// The real Worker modules run against a small D1 stand-in that records every
// bound value, so "was the password written?" is answered by looking at what was
// actually handed to the database, not by trusting a comment.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const workerDir = path.join(root, 'ai-worker');

// --- a D1 stand-in that remembers every bound argument ---------------------------

function makeDb() {
  const tables = new Set();
  const rows = [];
  const bound = [];
  const statements = [];
  // `pending` holds the arguments of the most recent bind(), so run() knows what
  // this statement was given. `bound` keeps them all, for the "was the password
  // ever written?" check at the end.
  let pending = [];
  const statement = (sql) => ({
    bind: (...args) => {
      pending = args;
      bound.push(...args);
      return statement(sql);
    },
    all: async () => run(sql),
    run: async () => run(sql),
    first: async () => (await run(sql)).results[0] || null,
  });
  const run = async (sql) => {
    statements.push(sql);
    const created = /CREATE\s+(?:TABLE|INDEX|VIEW|TRIGGER)\s+IF\s+NOT\s+EXISTS\s+([a-z_]+)/i.exec(sql);
    if (created) { tables.add(created[1]); return { results: [], success: true }; }
    const used = /(?:FROM|INTO|UPDATE)\s+([a-z_]+)/i.exec(sql);
    if (used && !tables.has(used[1]) && used[1] !== 'schema_migrations') {
      throw new Error('no such table: ' + used[1]);
    }
    if (/^\s*INSERT\s+INTO\s+admin_logins/i.test(sql)) {
      // The column order in the INSERT is the one the module writes; the values
      // were captured by bind() above, so the row is rebuilt from the last set.
      const at = sql.match(/INSERT\s+INTO\s+admin_logins\s*\(([^)]+)\)/i);
      const names = at ? at[1].split(',').map((s) => s.trim()) : [];
      const values = pending.slice(0, names.length);
      const row = {};
      names.forEach((name, i) => { row[name] = values[i]; });
      rows.push(row);
      return { results: [], success: true };
    }
    if (/SELECT\s+COUNT\(\*\)/i.test(sql)) return { results: [{ n: 0 }], success: true };
    if (/SELECT.*FROM\s+admin_logins/i.test(sql)) return { results: rows.slice().reverse(), success: true };
    return { results: [], success: true };
  };
  // `ensureTables` refuses to run unless the binding looks like D1: it checks for
  // `batch` before it will migrate. A stand-in without it silently skipped every
  // CREATE, which is how a missing table looks in production too — so the stub
  // provides one rather than letting the test pass by accident.
  const batch = async (list) => Promise.all((list || []).map((s) => s.run()));
  return { tables, rows, bound, statements, prepare: statement, batch };
}

function request(overrides = {}) {
  const headers = {
    'CF-Connecting-IP': '203.0.113.77',
    'CF-IPCountry': 'BD',
    'CF-IPCity': 'Dhaka',
    'CF-Region': 'Dhaka Division',
    'CF-ASN': '24389',
    'CF-ASNOrg': 'BTCL',
    'CF-Timezone': 'Asia/Dhaka',
    'User-Agent': 'Mozilla/5.0 (Linux; Android 13; SM-A525F) AppleWebKit/537.36 '
      + '(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    'Accept-Language': 'bn-BD,bn;q=0.9,en;q=0.8',
    'Content-Type': 'application/json',
    ...(overrides.headers || {}),
  };
  return new Request('https://dawahx.example/admin/security', {
    method: 'POST',
    headers,
    body: JSON.stringify(overrides.body || {}),
  });
}

(async () => {
  const { recordAttempt } = await import(pathToFileURL(path.join(workerDir, 'admin-log.mjs')).href);
  const { adminSecurity } = await import(pathToFileURL(path.join(workerDir, 'admin-security.mjs')).href);

  // --- 1. a wrong attempt keeps everything the request carried ------------------
  const db = makeDb();
  const env = { COMMENTS: db, ADMIN_PASSWORD: 'সঠিক-পাসওয়ার্ড' };
  const ok = await recordAttempt(env, request(), 'fail', {
    hit: { ok: 1, screen: '412×915@2.6x', tz: 'Asia/Dhaka', device: 'mobile · Android · 8core · 4GB' },
    password: 'ভুল-পাসওয়ার্ড-যা-কখনো-সংরক্ষণ-হবে-না',
  });
  assert.equal(ok, true, 'a failed attempt must be written');
  assert.equal(db.rows.length, 1, 'exactly one row');
  const row = db.rows[0];
  assert.equal(row.ip, '203.0.113.77', 'the address Cloudflare saw is stored');
  assert.equal(row.country, 'BD', 'the country code is stored');
  assert.equal(row.city, 'Dhaka', 'the city is stored');
  assert.equal(row.region, 'Dhaka Division', 'the region is stored');
  assert.equal(row.asn, '24389', 'the network number is stored');
  assert.equal(row.org, 'BTCL', 'the network name is stored');
  assert.equal(row.timezone, 'Asia/Dhaka', 'the Cloudflare timezone is stored');
  assert.equal(row.outcome, 'fail', 'a wrong password is a failure');
  assert.equal(row.path, '/admin/security', 'the route that was tried is stored');
  assert.equal(row.method, 'POST', 'the method is stored');
  assert.equal(row.lang, 'bn-BD,bn;q=0.9,en;q=0.8', 'Accept-Language is stored');
  assert.equal(row.screen, '412×915@2.6x', 'the screen from the browser probe is stored');
  assert.equal(row.client_tz, 'Asia/Dhaka', 'and the browser timezone');
  assert.equal(row.device, 'mobile · Android · 8core · 4GB', 'and the device string');
  assert.equal(row.hit, 1, 'the probe ran');

  // --- 2. the User-Agent is parsed, not just stored ------------------------------
  assert.equal(row.browser, 'Chrome', 'the browser is named');
  assert.equal(row.browser_version, '120.0.0.0', 'with its version');
  assert.equal(row.system, 'Android', 'the system is named');
  assert.equal(row.system_version, '13', 'with its version');
  assert.equal(row.kind, 'মোবাইল', 'a phone is recognised as one');

  // --- 3. the password is never handed to the database ---------------------------
  // Every value bound to any statement, as text.
  const written = db.bound.map((v) => String(v)).join('\u0000');
  for (const secret of ['সঠিক-পাসওয়ার্ড', 'ভুল-পাসওয়ার্ড', 'wrong-password-123']) {
    assert.ok(!written.includes(secret), 'the password must never be a bound value');
  }
  // Nor a digest of it: the log module has no hashing of the supplied text at all.
  const { createHash } = require('node:crypto');
  for (const secret of ['সঠিক-পাসওয়ার্ড', 'ভুল-পাসওয়ার্ড']) {
    const sha = createHash('sha256').update(secret).digest('hex');
    assert.ok(!written.includes(sha), 'no digest of the password either');
    assert.ok(!written.includes(sha.slice(0, 16)), 'and no prefix of one');
  }
  // And no column exists that could hold it.
  const schema = db.statements.filter((s) => /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+admin_logins/i.test(s)).join('\n');
  assert.ok(schema, 'the table was created');
  assert.ok(!/password|passwd|secret|digest|hash(?!ed)/i.test(schema.replace(/ip_hashed/g, '')),
    'the table has no column for a password or a digest of one');

  // --- 4. the source itself never reads the password field ----------------------
  const fs = require('node:fs');
  const logSource = fs.readFileSync(path.join(workerDir, 'admin-log.mjs'), 'utf8');
  assert.ok(!/password/i.test(logSource.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')),
    'the logging module mentions no password field at all');

  // --- 5. the owner can read it back, and only with the password ----------------
  const asked = request({ body: { password: 'ভুল-পাসওয়ার্ড', hit: { ok: 1 } } });
  const refused = await adminSecurity(asked, env, 'https://dawahx.example');
  assert.equal(refused.status, 401, 'a wrong password cannot read the log');
  const refusedBody = await refused.json();
  assert.equal(refusedBody.error, 'incorrect', 'and is told the same «incorrect» as everywhere');

  const good = await adminSecurity(request({ body: { password: 'সঠিক-পাসওয়ার্ড', limit: 50 } }), env, 'https://dawahx.example');
  assert.equal(good.status, 200, 'the right password reads it');
  const answer = await good.json();
  assert.ok(Array.isArray(answer.log), 'the answer has a list');
  assert.ok(answer.summary && typeof answer.summary.fails === 'number', 'and a summary');
  assert.equal(answer.summary.retention_days, 30, 'the retention window is stated, not implied');

  // --- 6. a rate-limited or unconfigured Worker answers honestly ----------------
  const noDb = await adminSecurity(request({ body: { password: 'x' } }), {}, 'https://dawahx.example');
  assert.equal(noDb.status, 503, 'no database means unavailable, not a crash');
  const noSecret = await adminSecurity(request({ body: { password: 'x' } }), { COMMENTS: makeDb() }, 'https://dawahx.example');
  assert.equal(noSecret.status, 503, 'no configured password means unavailable');

  // --- 7. recording is safe when there is nothing to write to -------------------
  assert.equal(await recordAttempt({}, request(), 'fail', {}), false, 'no database is a quiet no');
  assert.equal(await recordAttempt(null, request(), 'fail', {}), false, 'no env at all is a quiet no too');

  // --- 8. a correct password writes NOTHING -----------------------------------
  // The log is the list of people who got it wrong. The owner asked for that
  // explicitly, so the refusal is tested here and lives in the module rather than
  // only in the callers: a future caller cannot put successes back by accident.
  const okDb = makeDb();
  assert.equal(await recordAttempt({ COMMENTS: okDb }, request(), 'ok', { hit: { ok: 1 } }), false,
    'a successful sign-in is refused, not written');
  assert.equal(okDb.rows.length, 0, 'and nothing reaches the database');

  // --- 9. the summary counts failures only, and ranks the addresses -----------
  const sumDb = makeDb();
  const sumEnv = { COMMENTS: sumDb, ADMIN_PASSWORD: 'সঠিক-পাসওয়ার্ড' };
  for (const ip of ['203.0.113.77', '203.0.113.77', '198.51.100.9']) {
    await recordAttempt(sumEnv, request({ headers: { 'CF-Connecting-IP': ip } }), 'fail', {});
  }
  const sumAnswer = await (await adminSecurity(
    request({ body: { password: 'সঠিক-পাসওয়ার্ড', limit: 50 } }), sumEnv, 'https://dawahx.example',
  )).json();
  assert.equal(sumAnswer.summary.total, 3, 'three failures, counted');
  assert.ok(!('oks' in sumAnswer.summary), 'there is no success count to be wrong about');
  assert.ok(!('last_ok' in sumAnswer.summary), 'and no «last sign-in» either');
  assert.equal(sumAnswer.summary.worst[0].ip, '203.0.113.77', 'the busiest address comes first');
  assert.equal(sumAnswer.summary.worst[0].fails, 2, 'with its count');
  assert.equal(sumAnswer.summary.worst.length, 2, 'one row per address, not per attempt');

  console.log('✓ «লগইন লগ»: every wrong password is remembered with its details — and nothing else is');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
