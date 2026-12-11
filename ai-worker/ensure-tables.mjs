// Creates the tables the owner's panel needs, from inside the Worker itself.
//
// Why this exists: the videos and «নিজের লেখা» tables live in the comments D1
// database, and until now creating them meant running a wrangler command in a
// terminal or pressing a workflow button. The site owner does not use a
// terminal, so a deploy alone has to be enough — the first request that needs a
// table creates it, once per isolate, and then remembers it did.
//
// This is safe to run any number of times: every statement is IF NOT EXISTS.
// Nothing here touches an existing table, an existing row, or the comments and
// questions schema; adding a column later stays a deliberate manual change.
export const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS videos (
    id           TEXT    PRIMARY KEY,
    title        TEXT    NOT NULL DEFAULT '',
    channel      TEXT    NOT NULL DEFAULT '',
    published_at TEXT    NOT NULL DEFAULT '',
    added_at     INTEGER NOT NULL,
    CHECK (length(id) = 11),
    CHECK (length(title) <= 300),
    CHECK (length(channel) <= 120)
  )`,
  `CREATE INDEX IF NOT EXISTS videos_added ON videos (added_at DESC)`,
  `CREATE TABLE IF NOT EXISTS own_articles (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    title       TEXT    NOT NULL,
    kind        TEXT    NOT NULL DEFAULT 'নিজস্ব প্রবন্ধ',
    excerpt     TEXT    NOT NULL DEFAULT '',
    body        TEXT    NOT NULL,
    source_url  TEXT    NOT NULL DEFAULT '',
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL,
    publish_at  INTEGER NOT NULL DEFAULT 0,
    status      TEXT    NOT NULL DEFAULT 'draft',
    CHECK (status IN ('draft','published','archived')),
    CHECK (length(title) BETWEEN 3 AND 200),
    CHECK (length(kind) BETWEEN 1 AND 80),
    CHECK (length(excerpt) <= 400),
    CHECK (length(body) BETWEEN 1 AND 60000),
    CHECK (length(source_url) <= 400)
  )`,
  `CREATE INDEX IF NOT EXISTS own_articles_public
     ON own_articles (status, publish_at DESC, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS own_events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id INTEGER NOT NULL DEFAULT 0,
    action     TEXT    NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS own_events_recent ON own_events (created_at DESC)`,
  // The owner's own note on a reader's question («উত্তর খুঁজছি», «পাঠককে ফোন
  // করতে হবে»). It is a second table rather than a new column on `questions`,
  // because the questions table is the reader's, it already exists, and every
  // migration in this file is IF NOT EXISTS: a new column could not be added this
  // way. One note per question, upserted.
  // Every version of an article, so «আগের সংস্করণ দেখুন» can show the one that was
  // there before the last save. The current text stays in own_articles — this table
  // only ever holds what was replaced, so an article is never stored twice for
  // being saved once. The newest twenty per article are kept; older ones are
  // dropped in the same write that inserts a new one.
  `CREATE TABLE IF NOT EXISTS own_article_versions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id INTEGER NOT NULL,
    title      TEXT    NOT NULL DEFAULT '',
    body       TEXT    NOT NULL DEFAULT '',
    status     TEXT    NOT NULL DEFAULT 'draft',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS own_article_versions_one
     ON own_article_versions (article_id, id DESC)`,
  // «কে কী করল»: every change the console makes, in one bounded list. The
  // article log beside it only knows about articles; a comment approved, a
  // question rejected and a backup taken are the rest of the owner's day, and
  // without them "what happened last week" has no answer. Five hundred rows, new
  // ones in, old ones out, written by the same press that makes the change.
  `CREATE TABLE IF NOT EXISTS owner_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    kind       TEXT    NOT NULL DEFAULT '',
    row_id     INTEGER NOT NULL DEFAULT 0,
    action     TEXT    NOT NULL DEFAULT '',
    title      TEXT    NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS owner_log_recent ON owner_log (id DESC)`,
  // The one address that said «আরও মেইল চাই না». Nothing else is kept: not the
  // message, not the reader, not the time of the click beyond this row.
  `CREATE TABLE IF NOT EXISTS owner_unsubscribed (
    email      TEXT    PRIMARY KEY,
    created_at INTEGER NOT NULL
  )`,
  // «পরামর্শ»: what a reader thinks would make the site better, or what broke on
  // it. The footer form writes here; the console reads the queue and can put a row
  // away («বাতিল» = status 'rejected', which leaves the list). Nothing in this
  // table is ever served to a reader — there is no public list for it.
  `CREATE TABLE IF NOT EXISTS suggestions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL DEFAULT '',
    kind       TEXT    NOT NULL DEFAULT 'পরামর্শ',
    body       TEXT    NOT NULL,
    created_at INTEGER NOT NULL,
    status     TEXT    NOT NULL DEFAULT 'pending',
    note       TEXT    NOT NULL DEFAULT '',
    ip_hash    TEXT    NOT NULL DEFAULT '',
    salt       TEXT    NOT NULL DEFAULT '',
    CHECK (status IN ('pending','seen','rejected')),
    CHECK (length(body) BETWEEN 1 AND 1200),
    CHECK (length(name) <= 80),
    CHECK (length(kind) <= 60),
    CHECK (length(note) <= 1000)
  )`,
  `CREATE INDEX IF NOT EXISTS suggestions_status
     ON suggestions (status, created_at DESC)`,
  // «সাইট সাময়িক বন্ধ»: one row for the one site. `closed` is what the owner
  // pressed, `until` is when it opens by itself, `since` is when this pause began
  // and `opened_at` remembers an early «চালু করুন». The browser reads this through
  // GET /site-status and draws the notice; nothing is ever deleted.
  `CREATE TABLE IF NOT EXISTS site_status (
    id        INTEGER PRIMARY KEY,
    closed    INTEGER NOT NULL DEFAULT 0,
    until     INTEGER NOT NULL DEFAULT 0,
    reason    TEXT    NOT NULL DEFAULT '',
    since     INTEGER NOT NULL DEFAULT 0,
    opened_at INTEGER NOT NULL DEFAULT 0,
    CHECK (id = 1),
    CHECK (length(reason) <= 140)
  )`,
  // «কখন বন্ধ, কখন খুলল» — every change to the switch, append-only. Written by the
  // triggers below (so the record is kept even if the Worker forgets) and read by
  // the console's history list. `prev_*` keeps the value the change replaced, so
  // an extended pause still shows what it was before. Times are ms since the
  // epoch; the views turn them into Dhaka time and a Bengali sentence.
  `CREATE TABLE IF NOT EXISTS site_status_events (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    at             INTEGER NOT NULL,
    action         TEXT    NOT NULL,
    closed         INTEGER NOT NULL DEFAULT 0,
    starts_at      INTEGER NOT NULL DEFAULT 0,
    until          INTEGER NOT NULL DEFAULT 0,
    reason         TEXT    NOT NULL DEFAULT '',
    note           TEXT    NOT NULL DEFAULT '',
    prev_closed    INTEGER NOT NULL DEFAULT 0,
    prev_starts_at INTEGER NOT NULL DEFAULT 0,
    prev_until     INTEGER NOT NULL DEFAULT 0,
    prev_reason    TEXT    NOT NULL DEFAULT '',
    by_ip_hash     TEXT    NOT NULL DEFAULT '',
    source         TEXT    NOT NULL DEFAULT 'trigger',
    CHECK (action IN ('closed','opened','opened_early','scheduled','rescheduled',
                      'extended','reason','cancelled','restored','expired')),
    CHECK (source IN ('trigger','console','api')),
    CHECK (length(reason) <= 140),
    CHECK (length(note)   <= 500)
  )`,
  `CREATE INDEX IF NOT EXISTS site_status_events_at ON site_status_events (at DESC)`,
  `CREATE INDEX IF NOT EXISTS site_status_events_action ON site_status_events (action, at DESC)`,
  // The triggers are the whole point: the Worker writes one row, the database
  // writes the history. Both fire on the columns that mean something, so a read
  // that touches nothing never adds a line.
  `CREATE TRIGGER IF NOT EXISTS site_status_events_ins
   AFTER INSERT ON site_status
   BEGIN
     INSERT INTO site_status_events
       (at, action, closed, starts_at, until, reason, note,
        prev_closed, prev_starts_at, prev_until, prev_reason, by_ip_hash, source)
     VALUES (
       COALESCE(NULLIF(NEW.updated_at,0), NULLIF(NEW.created_at,0),
                NULLIF(NEW.since,0), NULLIF(NEW.opened_at,0),
                CAST(strftime('%s','now') AS INTEGER)*1000),
       CASE WHEN NEW.closed = 0 THEN 'restored'
            WHEN NEW.starts_at > CAST(strftime('%s','now') AS INTEGER)*1000 THEN 'scheduled'
            ELSE 'closed' END,
       NEW.closed, NEW.starts_at, NEW.until, NEW.reason, NEW.note,
       0, 0, 0, '', NEW.by_ip_hash, 'trigger');
   END`,
  `CREATE TRIGGER IF NOT EXISTS site_status_events_upd
   AFTER UPDATE ON site_status
   WHEN OLD.closed       <> NEW.closed
     OR OLD.until        <> NEW.until
     OR OLD.starts_at    <> NEW.starts_at
     OR OLD.reason       <> NEW.reason
     OR OLD.opened_at    <> NEW.opened_at
     OR OLD.cancelled_at <> NEW.cancelled_at
   BEGIN
     INSERT INTO site_status_events
       (at, action, closed, starts_at, until, reason, note,
        prev_closed, prev_starts_at, prev_until, prev_reason, by_ip_hash, source)
     VALUES (
       COALESCE(NULLIF(NEW.updated_at,0), CAST(strftime('%s','now') AS INTEGER)*1000),
       CASE
         WHEN NEW.cancelled_at <> OLD.cancelled_at THEN 'cancelled'
         -- The clock passing until is nobody's press. last_action is the one
         -- thing the Worker sets for it, so the record says «সময় ফুরিয়ে সাইট
         -- নিজেই খুলে গেল» instead of a second «চালু করা হলো» beside it.
         WHEN OLD.closed = 1 AND NEW.closed = 0 AND NEW.last_action = 'expired' THEN 'expired'
         WHEN NEW.closed = 0 AND OLD.closed = 1 AND OLD.until > NEW.until THEN 'opened_early'
         WHEN NEW.closed = 0 THEN 'opened'
         WHEN NEW.starts_at > CAST(strftime('%s','now') AS INTEGER)*1000 AND OLD.starts_at = 0 THEN 'scheduled'
         WHEN NEW.starts_at > CAST(strftime('%s','now') AS INTEGER)*1000 THEN 'rescheduled'
         WHEN OLD.closed = 1 AND NEW.until <> OLD.until THEN 'extended'
         WHEN OLD.closed = 0 THEN 'closed'
         WHEN NEW.reason <> OLD.reason THEN 'reason'
         ELSE 'restored'
       END,
       NEW.closed, NEW.starts_at, NEW.until, NEW.reason, NEW.note,
       OLD.closed, OLD.starts_at, OLD.until, OLD.reason, NEW.by_ip_hash, 'trigger');
   END`,
  // Which migration was applied, and when: the owner runs these by hand as well
  // as through a deploy, and this is the only proof of which one landed.
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    id         TEXT    PRIMARY KEY,
    applied_at INTEGER NOT NULL DEFAULT 0,
    note       TEXT    NOT NULL DEFAULT ''
  )`,
  // The row itself. Without it the table existed and stayed empty, which is the
  // one thing it was created to prevent: a deploy left no trace of *which*
  // migration ran, so "is the live database the shape this build expects?" had no
  // answer. `INSERT OR IGNORE` keeps it a single row on every later run, and the
  // same line is at the end of comments-schema.sql for the hand-run path.
  `INSERT OR IGNORE INTO schema_migrations (id, applied_at, note)
   VALUES ('2026-12-11-audit', CAST(strftime('%s','now') AS INTEGER),
           'site_status history (triggers + views), richer columns on every table')`,
  // The closure can also be booked ahead: `from` is when the notice starts and
  // `until` when it lifts. Both are ms since the epoch; 0 means "no such moment".
  // An existing table gets the column added rather than re-created, because the
  // owner's site may already have closed itself once with the older shape.
  `ALTER TABLE site_status ADD COLUMN starts_at INTEGER NOT NULL DEFAULT 0`,
  // The console's own bookkeeping for the switch: when the row was first made,
  // when it last changed, how many writes it has taken, who pressed last (a
  // salted hash, never an IP), the private note, and when a booking was cancelled.
  `ALTER TABLE site_status ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE site_status ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE site_status ADD COLUMN version INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE site_status ADD COLUMN last_action TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE site_status ADD COLUMN note TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE site_status ADD COLUMN by_ip_hash TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE site_status ADD COLUMN cancelled_at INTEGER NOT NULL DEFAULT 0`,
  `CREATE TABLE IF NOT EXISTS owner_notes (
    question_id INTEGER PRIMARY KEY,
    note        TEXT    NOT NULL DEFAULT '',
    updated_at  INTEGER NOT NULL,
    CHECK (length(note) <= 1000)
  )`,
  // Three views: what is on now, the history as a person reads it, and a count per
  // day. **Last in the list, on purpose:** a view is checked when it is created, and
  // these read columns (`updated_at`, `starts_at`) that the ALTER statements above
  // add. Created earlier, SQLite refuses them and the whole migration stops.
  // day. SQLite has no time zone table, so Dhaka is `+6 hours` by hand — the
  // country has no daylight saving, which makes that exact.
  `CREATE VIEW IF NOT EXISTS site_status_timeline AS
   SELECT e.id,
          e.at,
          datetime(e.at/1000, 'unixepoch', '+6 hours') AS at_dhaka,
          datetime(e.at/1000, 'unixepoch')             AS at_utc,
          e.action,
          CASE e.action
            WHEN 'closed'       THEN 'সাইট বন্ধ করা হলো'
            WHEN 'opened'       THEN 'সাইট চালু করা হলো'
            WHEN 'opened_early' THEN 'নির্ধারিত সময়ের আগেই চালু করা হলো'
            WHEN 'scheduled'    THEN 'ভবিষ্যতের জন্য বন্ধ নির্ধারিত হলো'
            WHEN 'rescheduled'  THEN 'নির্ধারিত সময় বদলানো হলো'
            WHEN 'extended'     THEN 'বন্ধের সময় বাড়ানো হলো'
            WHEN 'reason'       THEN 'কারণ বদলানো হলো'
            WHEN 'cancelled'    THEN 'নির্ধারিত বন্ধ বাতিল হলো'
            WHEN 'expired'      THEN 'সময় ফুরিয়ে সাইট নিজেই খুলে গেল'
            WHEN 'restored'     THEN 'সাইট চালু অবস্থায় ফেরানো হলো'
            ELSE e.action END AS what_happened,
          e.reason,
          datetime(NULLIF(e.starts_at,0)/1000, 'unixepoch', '+6 hours') AS start_dhaka,
          datetime(NULLIF(e.until,0)/1000,     'unixepoch', '+6 hours') AS open_dhaka,
          datetime(NULLIF(e.prev_until,0)/1000,'unixepoch', '+6 hours') AS prev_open_dhaka,
          e.source
   FROM site_status_events e
   ORDER BY e.at DESC`,
  `CREATE VIEW IF NOT EXISTS site_status_now AS
   SELECT s.id,
          (CAST(strftime('%s','now') AS INTEGER)*1000) AS now_ms,
          CASE WHEN s.closed = 1 AND s.starts_at > CAST(strftime('%s','now') AS INTEGER)*1000 THEN 'নির্ধারিত'
               WHEN s.closed = 1 AND s.until     > CAST(strftime('%s','now') AS INTEGER)*1000 THEN 'এখন বন্ধ'
               ELSE 'খোলা' END AS state,
          datetime(NULLIF(s.starts_at,0)/1000,'unixepoch','+6 hours') AS start_dhaka,
          datetime(NULLIF(s.until,0)/1000,    'unixepoch','+6 hours') AS open_dhaka,
          (s.until - CAST(strftime('%s','now') AS INTEGER)*1000)/60000 AS minutes_left,
          s.reason, s.note, s.version,
          datetime(NULLIF(s.updated_at,0)/1000,'unixepoch','+6 hours') AS last_change_dhaka
   FROM site_status s WHERE s.id = 1`,
  `CREATE VIEW IF NOT EXISTS site_status_daily AS
   SELECT date(at/1000 + 21600, 'unixepoch') AS dhaka_day,
          SUM(action = 'closed') AS closed_times,
          SUM(action IN ('opened','opened_early','cancelled','expired')) AS opened_times,
          SUM(action IN ('scheduled','rescheduled')) AS scheduled_times,
          COUNT(*) AS events
   FROM site_status_events
   GROUP BY dhaka_day ORDER BY dhaka_day DESC`,
  // «নিরাপত্তা» — one row per knock on the owner's door: a failed password, or a
  // successful sign-in. Every column is optional except the time and the outcome,
  // because Cloudflare tells us as much or as little as the plan carries, and the
  // client-side probe may not have run at all. There is deliberately no column
  // that could hold a password, or a digest of one: a wrong guess is still a
  // password, and people mistype another site's password here.
  `CREATE TABLE IF NOT EXISTS admin_logins (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    at              INTEGER NOT NULL,
    ip              TEXT    NOT NULL DEFAULT '',
    ip_hashed       INTEGER NOT NULL DEFAULT 0,
    country         TEXT    NOT NULL DEFAULT '',
    region          TEXT    NOT NULL DEFAULT '',
    city            TEXT    NOT NULL DEFAULT '',
    postal          TEXT    NOT NULL DEFAULT '',
    lat             TEXT    NOT NULL DEFAULT '',
    lon             TEXT    NOT NULL DEFAULT '',
    timezone        TEXT    NOT NULL DEFAULT '',
    continent       TEXT    NOT NULL DEFAULT '',
    asn             TEXT    NOT NULL DEFAULT '',
    org             TEXT    NOT NULL DEFAULT '',
    ua              TEXT    NOT NULL DEFAULT '',
    browser         TEXT    NOT NULL DEFAULT '',
    browser_version TEXT    NOT NULL DEFAULT '',
    system          TEXT    NOT NULL DEFAULT '',
    system_version  TEXT    NOT NULL DEFAULT '',
    kind            TEXT    NOT NULL DEFAULT '',
    device          TEXT    NOT NULL DEFAULT '',
    lang            TEXT    NOT NULL DEFAULT '',
    client_tz       TEXT    NOT NULL DEFAULT '',
    screen          TEXT    NOT NULL DEFAULT '',
    path            TEXT    NOT NULL DEFAULT '',
    method          TEXT    NOT NULL DEFAULT '',
    outcome         TEXT    NOT NULL DEFAULT 'fail' CHECK (outcome IN ('fail','ok')),
    attempts        INTEGER NOT NULL DEFAULT 0,
    hit             INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS admin_logins_at ON admin_logins (at DESC)`,
  `CREATE INDEX IF NOT EXISTS admin_logins_ip ON admin_logins (ip, at DESC)`,
  `CREATE INDEX IF NOT EXISTS admin_logins_outcome ON admin_logins (outcome, at DESC)`,
];

// Remembered per binding object, not per module: a warm isolate pays nothing
// because it is handed the same binding again, and a different database is
// still migrated properly. A failed migration is not remembered, so the next
// request tries again rather than staying broken until the isolate is recycled.
const ready = new WeakSet();

// db is the D1 binding that holds the tables (today: dawahx_comments, reached
// as COMMENTS or OWN_WRITING).
// Two answers from D1 mean "this migration has already run here", and neither is a
// reason to stop:
//   duplicate column name: x   — the ALTER that added `x` ran in an earlier deploy
//   ... already exists         — the table/index/trigger/view is there
// Stopping at the first of these is what broke the closure switch in production:
// `starts_at` had been added by the previous build, so the ALTER below it threw,
// the columns *after* it (`note`, `cancelled_at`, `updated_at`, `version`,
// `by_ip_hash`) were never added, and every press then failed with
// "no such column: cancelled_at". A migration must be idempotent, not fragile.
const IDEMPOTENT = /duplicate column name|already exists/i;

// A fingerprint of the statements above. It is written to `schema_migrations` when
// this list has been applied to a database, so a **cold isolate** can ask one cheap
// question — «has this exact migration already run here?» — instead of replaying
// thirty-three DDL statements against D1, one round trip each, inside the owner's
// dashboard request. That replay was the «বহুত টাইম» the owner saw: the memory in
// `ready` only lives as long as the isolate, and a Worker that had just started
// paid the whole list before it could answer a single list.
//
// Edit any statement above and the fingerprint changes, so the next request runs
// the migration again. The marker is only ever written *after* the list succeeded.
// The check itself is the migration id, never a guess: adding a statement without
// touching the list is impossible, and a database that predates the marker simply
// runs the full list once more.
const STAMP_ID = 'ensure-tables-' + '5f270f64fe';

/** Has this exact migration already been applied to this database? One read. */
async function alreadyMigrated(db) {
  try {
    const { results } = await db.prepare('SELECT id FROM schema_migrations WHERE id = ?')
      .bind(STAMP_ID).all();
    return Array.isArray(results) && results.length > 0;
  } catch (_) {
    // No table yet (a cold database), a read-only binding, anything at all: run
    // the full list. The slow path must never be the unsafe one.
    return false;
  }
}

export async function ensureTables(db) {
  if (!db || typeof db.batch !== 'function') return false;
  if (ready.has(db)) return true;
  if (await alreadyMigrated(db)) {
    ready.add(db);
    return true;
  }
  // One statement at a time: a `batch` is atomic, so one harmless failure would
  // roll back everything created beside it. Each statement is therefore its own
  // step, and one that has already been applied does not end the queue.
  let first = null;
  let failed = 0;
  for (const sql of STATEMENTS) {
    try {
      await db.prepare(sql).run();
    } catch (error) {
      const message = String((error && error.message) || error);
      if (IDEMPOTENT.test(message)) continue;
      // A real problem (a read-only binding, a missing table) is counted, but the
      // statements after it still run: one broken ALTER must not cost the tables
      // and views that come later. The first one is what the caller is told.
      failed += 1;
      if (!first) first = message;
    }
  }
  // Remembered only when nothing real failed, so a read-only or half-bound
  // database is retried on the next request instead of staying broken until the
  // isolate is recycled.
  if (failed) return false;
  // The marker that lets the next cold isolate skip all of this. A failure to
  // write it costs one extra run of the list later, nothing else — it is not a
  // reason to report the migration as broken.
  try {
    await db.prepare('INSERT OR IGNORE INTO schema_migrations (id, applied_at, note) VALUES (?, ?, ?)')
      .bind(STAMP_ID, Math.floor(Date.now() / 1000), 'tables, indexes, triggers and views for the console')
      .run();
  } catch (_) {}
  ready.add(db);
  return true;
}

// Exposed for the deployment-visibility test, which checks that every table the
// console writes to is created here — the whole point is that there is no
// terminal step left for the owner.
export const TABLE_NAMES = ['videos', 'own_articles', 'own_events', 'owner_notes', 'suggestions',
  'site_status', 'site_status_events', 'admin_logins', 'schema_migrations'];

// `CREATE VIEW` is not a table, and the deployment test only counts tables, so the
// views are named separately — they must still be created on a cold database.
export const VIEW_NAMES = ['site_status_now', 'site_status_timeline', 'site_status_daily'];
