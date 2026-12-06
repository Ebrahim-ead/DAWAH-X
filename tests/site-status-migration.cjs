'use strict';
// The closure switch broke in production after the audit-trail deploy, and the
// owner saw the one message that says nothing: «কাজটি হলো না».
//
// The cause was a migration that stopped at the first error. Every deploy before
// it added `starts_at` with its own `ALTER`, so the next deploy's `ALTER ... starts_at`
// threw `duplicate column name`, and the statements *after* it — the new columns
// (`note`, `cancelled_at`, `updated_at`, `version`, `by_ip_hash`) and all three
// views — never ran. Every press then answered 500 with
// `table site_status has no column named cancelled_at`.
//
// This test builds exactly that database with real SQLite (node:sqlite, no
// dependencies), runs the shipped migration over it, and insists that:
//   1. a duplicate column does not stop the statements behind it;
//   2. the old database ends up with every new column and every view;
//   3. the two presses the owner makes then write rows, and the record says what
//      happened — including «সময় ফুরিয়ে সাইট নিজেই খুলে গেল» when the clock is the
//      one that opened it, and never a second line for that same moment.
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const workerDir = path.join(root, 'ai-worker');

let DatabaseSync = null;
try { ({ DatabaseSync } = require('node:sqlite')); } catch (_) { /* older Node */ }
if (!DatabaseSync) {
  console.log('✓ site status migration: skipped (node:sqlite is not available in this Node build)');
  process.exit(0);
}

const ensure = () => import(pathToFileURL(path.join(workerDir, 'ensure-tables.mjs')).href);

// The database as the deploy *before* the audit trail left it: the original
// `site_status`, plus the `starts_at` that build added by hand.
function oldDatabase() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE site_status (
    id INTEGER PRIMARY KEY, closed INTEGER NOT NULL DEFAULT 0,
    until INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT '', since INTEGER NOT NULL DEFAULT 0,
    opened_at INTEGER NOT NULL DEFAULT 0)`);
  db.exec(`ALTER TABLE site_status ADD COLUMN starts_at INTEGER NOT NULL DEFAULT 0`);
  db.exec(`CREATE TABLE owner_notes (question_id INTEGER PRIMARY KEY, note TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)`);
  return db;
}

// A D1-shaped wrapper over node:sqlite, so the Worker's own ensureTables() is what
// runs the statements — not a copy of them.
function d1(sqlite) {
  const statement = (sql) => {
    let args = [];
    const api = {
      bind: (...next) => { args = next; return api; },
      run: async () => {
        const prepared = sqlite.prepare(sql);
        const result = prepared.run(...args.map((v) => (v === undefined ? null : v)));
        return { success: true, meta: { changes: Number(result.changes || 0) } };
      },
      all: async () => ({ results: sqlite.prepare(sql).all(...args) }),
      first: async () => sqlite.prepare(sql).get(...args) || null,
    };
    return api;
  };
  return { prepare: statement, batch: async (list) => Promise.all(list.map((s) => s.run())) };
}

(async () => {
  const mod = await ensure();
  const sqlite = oldDatabase();
  const db = d1(sqlite);

  // 1. The migration survives the column that is already there, and still finishes.
  const ok = await mod.ensureTables(db);
  assert.equal(ok, true, 'a database from the previous deploy must migrate cleanly');
  const columns = sqlite.prepare('PRAGMA table_info(site_status)').all().map((c) => c.name);
  for (const name of ['note', 'cancelled_at', 'updated_at', 'version', 'by_ip_hash', 'last_action', 'created_at']) {
    assert.ok(columns.includes(name), `the migration must add ${name} even though an earlier ALTER threw`);
  }
  const views = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='view'").all().map((v) => v.name).sort();
  assert.deepEqual(views, ['site_status_daily', 'site_status_now', 'site_status_timeline'],
    'all three views are created, even after the duplicate column');
  const triggers = sqlite.prepare("SELECT name FROM sqlite_master WHERE type='trigger'").all().map((t) => t.name).sort();
  assert.deepEqual(triggers, ['site_status_events_ins', 'site_status_events_upd'],
    'both triggers are created');
  // And running it again is a no-op, not a failure.
  assert.equal(await mod.ensureTables(d1(sqlite)), true, 'a second run is harmless');

  // 2. The two presses the owner actually makes now write rows.
  const press = (closed, until, start) => sqlite.prepare(
    `INSERT INTO site_status (id, closed, until, reason, since, opened_at, starts_at, cancelled_at)
     VALUES (1, ?1, ?2, 'রক্ষণাবেক্ষণ', 0, ?3, ?4, 0)
     ON CONFLICT(id) DO UPDATE SET closed = ?1, until = ?2, reason = 'রক্ষণাবেক্ষণ', since = 0,
       starts_at = ?4, opened_at = ?3, cancelled_at = 0`,
  ).run(closed, until, closed ? 0 : Date.now(), start);
  const stamp = (action) => sqlite.prepare(
    `UPDATE site_status SET updated_at = ?1, version = version + 1, last_action = ?2,
       created_at = CASE WHEN created_at = 0 THEN ?1 ELSE created_at END WHERE id = 1`,
  ).run(Date.now(), action);

  const endsAt = Date.now() + 3 * 60 * 60 * 1000;
  press(1, endsAt, 0);
  stamp('closed');
  press(0, 0, 0);
  stamp('open');
  let record = sqlite.prepare('SELECT action, at_dhaka, what_happened FROM site_status_timeline ORDER BY at DESC').all();
  assert.ok(record.length >= 2, 'both presses are in the record: ' + JSON.stringify(record));
  assert.ok(record.some((row) => row.action === 'closed'), 'the close is written by the trigger');
  assert.ok(record.some((row) => /opened/.test(row.action)), 'and so is the opening');
  for (const row of record) {
    assert.ok(row.at_dhaka, 'every line carries Dhaka time');
    assert.ok(row.what_happened && !/[A-Za-z]/.test(row.what_happened), 'in Bengali words');
  }

  // 3. The clock opening the site is one line, labelled «expired» — not a second
  //    line for the same moment beside a «চালু করা হলো».
  const before = record.length;
  sqlite.prepare(`UPDATE site_status SET until = ?1, closed = 1, starts_at = 0 WHERE id = 1`).run(Date.now() - 1000);
  // The setup itself is a change, so the count starts here: one expiry, one line.
  const lastId = sqlite.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM site_status_events').get().id;
  sqlite.prepare(
    `UPDATE site_status SET closed = 0, until = 0, reason = '', since = 0, starts_at = 0,
       updated_at = ?1, version = version + 1, last_action = 'expired' WHERE id = 1`,
  ).run(Date.now());
  const after = sqlite.prepare('SELECT action, what_happened FROM site_status_timeline ORDER BY at DESC').all();
  assert.ok(after.length > before, 'the expiry is recorded');
  const expiredLines = after.filter((row) => row.action === 'expired');
  assert.equal(expiredLines.length, 1, 'the trigger labels the clock\'s own opening as «expired», exactly once');
  assert.equal(expiredLines[0].what_happened, 'সময় ফুরিয়ে সাইট নিজেই খুলে গেল', 'and the record says so in Bengali');
  // One UPDATE, one line: the expiry must not also appear as a second «চালু করা হলো»
  // for the same moment, which is what a separate INSERT after the update produced.
  const sameMoment = sqlite.prepare(
    `SELECT COUNT(*) AS n FROM site_status_events WHERE id > ?1`,
  ).get(lastId).n;
  assert.equal(sameMoment, 1, 'the clock opening the site is one line, not two');

  console.log('✓ site status migration: an old database migrates, both presses write, and the clock\'s own opening is labelled');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
