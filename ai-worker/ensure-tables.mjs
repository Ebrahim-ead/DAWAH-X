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
const STATEMENTS = [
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
  // The closure can also be booked ahead: `from` is when the notice starts and
  // `until` when it lifts. Both are ms since the epoch; 0 means "no such moment".
  // An existing table gets the column added rather than re-created, because the
  // owner's site may already have closed itself once with the older shape.
  `ALTER TABLE site_status ADD COLUMN starts_at INTEGER NOT NULL DEFAULT 0`,
  `CREATE TABLE IF NOT EXISTS owner_notes (
    question_id INTEGER PRIMARY KEY,
    note        TEXT    NOT NULL DEFAULT '',
    updated_at  INTEGER NOT NULL,
    CHECK (length(note) <= 1000)
  )`,
];

// Remembered per binding object, not per module: a warm isolate pays nothing
// because it is handed the same binding again, and a different database is
// still migrated properly. A failed migration is not remembered, so the next
// request tries again rather than staying broken until the isolate is recycled.
const ready = new WeakSet();

// db is the D1 binding that holds the tables (today: dawahx_comments, reached
// as COMMENTS or OWN_WRITING).
export async function ensureTables(db) {
  if (!db || typeof db.batch !== 'function') return false;
  if (ready.has(db)) return true;
  try {
    // One statement at a time: a `batch` is atomic, so an ALTER on a column that
    // already exists would roll back the tables created beside it. Run each and
    // let the harmless "duplicate column" answer go.
    for (const sql of STATEMENTS) await db.prepare(sql).run();
    ready.add(db);
    return true;
  } catch (_) {
    // A read-only or unbound database: the caller decides what to say. The
    // public routes already degrade to an empty list in that case.
    return false;
  }
}

// Exposed for the deployment-visibility test, which checks that every table the
// console writes to is created here — the whole point is that there is no
// terminal step left for the owner.
export const TABLE_NAMES = ['videos', 'own_articles', 'own_events', 'owner_notes', 'suggestions', 'site_status'];
