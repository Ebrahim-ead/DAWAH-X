-- DAWAH X comment and submission storage (Cloudflare D1).
-- Two databases are used, one table each:
--
--   dawahx_comments  -> comments      (one row per reader comment)
--   dawahx_writings  -> submissions   (one row per reader-submitted article)
--
-- Apply with:
--   npx wrangler d1 execute dawahx_comments --remote --file=ai-worker/comments-schema.sql
--   npx wrangler d1 execute dawahx_writings --remote --file=ai-worker/submissions-schema.sql
--
-- Nothing here stores an IP address. Only a salted hash is kept, so one reader
-- cannot flood under many names; the hash is rotated by `salt` and expires.

CREATE TABLE IF NOT EXISTS comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  article     TEXT    NOT NULL,          -- article key, e.g. 0000150b28862a
  name        TEXT    NOT NULL DEFAULT '',
  body        TEXT    NOT NULL,
  created_at  INTEGER NOT NULL,          -- epoch seconds, server clock only
  status      TEXT    NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  ip_hash     TEXT    NOT NULL DEFAULT '',
  salt        TEXT    NOT NULL DEFAULT '',
  reply_to    INTEGER,                   -- reserved; no nesting is used today
  CHECK (status IN ('pending','approved','rejected')),
  CHECK (length(article) = 14),
  CHECK (length(body) BETWEEN 1 AND 1200),
  CHECK (length(name) <= 60)
);

-- A reader's own comments are listed by hash; public reads go by article.
CREATE INDEX IF NOT EXISTS comments_article_status
  ON comments (article, status, created_at DESC);
CREATE INDEX IF NOT EXISTS comments_status_created
  ON comments (status, created_at DESC);
CREATE INDEX IF NOT EXISTS comments_ip
  ON comments (ip_hash, created_at DESC);

-- Owner-added YouTube videos, stored in the same database so the owner never has
-- to bind a fifth one. A row is written from the admin panel by pasting a link;
-- the public route (/videos) serves them to videos.html, so a new video appears
-- on the site without a deploy. Nothing here accepts HTML: the id is the only
-- thing that reaches a page, and it must be a real 11-character YouTube id.
CREATE TABLE IF NOT EXISTS videos (
  id          TEXT    PRIMARY KEY,         -- the 11-character YouTube id
  title       TEXT    NOT NULL DEFAULT '',
  channel     TEXT    NOT NULL DEFAULT '',
  published_at TEXT   NOT NULL DEFAULT '', -- ISO instant as typed by YouTube, '' if unknown
  added_at    INTEGER NOT NULL,            -- epoch seconds, server clock only
  CHECK (length(id) = 11),
  CHECK (length(title) <= 300),
  CHECK (length(channel) <= 120)
);

CREATE INDEX IF NOT EXISTS videos_added
  ON videos (added_at DESC);

-- The owner's «নিজের লেখা» articles and their small event log live in this same
-- database (binding OWN_WRITING). They used to point at a database that had to be
-- created by hand; while its id was still a placeholder, the Workers Build
-- refused to deploy at all. Keeping them here means one schema run sets
-- everything up and no deploy is ever blocked by a missing database.
CREATE TABLE IF NOT EXISTS own_articles (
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
);

CREATE INDEX IF NOT EXISTS own_articles_public
  ON own_articles (status, publish_at DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS own_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id  INTEGER NOT NULL DEFAULT 0,
  action      TEXT    NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS own_events_recent ON own_events (created_at DESC);

-- পরিচালকের নিজের নোট: প্রতি প্রশ্নে একটিই, আর তা কেবল পরিচালকের।
-- আলাদা টেবিল কেন: সব মাইগ্রেশন IF NOT EXISTS, তাই `questions`-এ নতুন কলাম যোগ
-- করা যেত না; আর নোট কখনো পাঠকের পথে (replyQuestions) যায় না।
CREATE TABLE IF NOT EXISTS owner_notes (
  question_id INTEGER PRIMARY KEY,          -- questions.id, এক প্রশ্নে এক নোট
  note        TEXT    NOT NULL DEFAULT '',  -- খালি মানে নোট মুছে ফেলা হয়েছে
  updated_at  INTEGER NOT NULL,             -- epoch seconds, server clock only
  CHECK (length(note) <= 1000)
);

-- কী কী করা হলো: every approval, rejection, answer or backup the console made,
-- with the instant it happened. Bounded — the Worker trims it to the newest 500
-- rows on every write, so it is the console's memory, not an archive.
CREATE TABLE IF NOT EXISTS owner_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT    NOT NULL DEFAULT '',  -- comments | questions | writings | own
  row_id     INTEGER NOT NULL DEFAULT 0,   -- the row that changed
  action     TEXT    NOT NULL DEFAULT '',  -- set:approved, answer:approved, delete, …
  title      TEXT    NOT NULL DEFAULT '',  -- what it was about, cut to 120 characters
  created_at INTEGER NOT NULL              -- epoch seconds, server clock only
);
CREATE INDEX IF NOT EXISTS owner_log_recent ON owner_log (id DESC);

-- এক ইমেইল, এক লাইন: the reader pressed the unsubscribe link in an email. The
-- link carries a signature made from ADMIN_PASSWORD, so it works without the
-- password but cannot be guessed, and it only ever names one address.
CREATE TABLE IF NOT EXISTS owner_unsubscribed (
  email      TEXT    PRIMARY KEY,
  created_at INTEGER NOT NULL
);

-- «পরামর্শ» — a suggestion from any reader, or a report of something broken on
-- the site. The footer form writes here; there is no public list, so a row is
-- only ever read by the owner in admin.html. «বাতিল» is a real write: the row
-- moves to status 'rejected' and leaves the queue.
CREATE TABLE IF NOT EXISTS suggestions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL DEFAULT '',      -- ইচ্ছিক; না দিলে «অতিথি»
  kind       TEXT    NOT NULL DEFAULT 'পরামর্শ',
  body       TEXT    NOT NULL,                 -- পাঠকের লেখা, যেমন লেখা হয়েছে
  created_at INTEGER NOT NULL,                 -- epoch seconds, server clock only
  status     TEXT    NOT NULL DEFAULT 'pending', -- pending | seen | rejected
  note       TEXT    NOT NULL DEFAULT '',      -- মালিকের নোট; কখনো সাইটে যায় না
  ip_hash    TEXT    NOT NULL DEFAULT '',
  salt       TEXT    NOT NULL DEFAULT '',
  CHECK (status IN ('pending','seen','rejected')),
  CHECK (length(body) BETWEEN 1 AND 1200),
  CHECK (length(name) <= 80),
  CHECK (length(kind) <= 60),
  CHECK (length(note) <= 1000)
);
CREATE INDEX IF NOT EXISTS suggestions_status
  ON suggestions (status, created_at DESC);

-- «সাইট সাময়িক বন্ধ»: one row for the one site.
-- The columns the console stamps on it (created_at, updated_at, version,
-- last_action, note, by_ip_hash, cancelled_at) and `starts_at` for a booked window
-- are added by ALTERs in `ensure-tables.mjs`, because a database that already had
-- this table needed them added, not re-created. The same is true on a fresh one. `closed` is what the owner
-- pressed, `until` is when the notice lifts by itself (ms since the epoch),
-- `since` is when this pause began and `opened_at` remembers an early «চালু করুন».
CREATE TABLE IF NOT EXISTS site_status (
  id        INTEGER PRIMARY KEY,
  closed    INTEGER NOT NULL DEFAULT 0,
  until     INTEGER NOT NULL DEFAULT 0,
  reason    TEXT    NOT NULL DEFAULT '',
  since     INTEGER NOT NULL DEFAULT 0,
  opened_at INTEGER NOT NULL DEFAULT 0,
  CHECK (id = 1),
  CHECK (length(reason) <= 140)
);

-- «বন্ধ-খোলার রেকর্ড» — every change to the switch, append-only. The Worker writes
-- the state row; these two triggers write the history, so the record exists even if
-- the Worker ever forgot. `prev_*` keeps what a change replaced, so «বন্ধের সময়
-- বাড়ানো হলো» still shows the old end time.
CREATE TABLE IF NOT EXISTS site_status_events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  at             INTEGER NOT NULL,               -- ms epoch, server clock
  action         TEXT    NOT NULL,               -- closed | opened | opened_early | scheduled | …
  closed         INTEGER NOT NULL DEFAULT 0,
  starts_at      INTEGER NOT NULL DEFAULT 0,     -- when the notice begins (0 = now)
  until          INTEGER NOT NULL DEFAULT 0,     -- when it lifts
  reason         TEXT    NOT NULL DEFAULT '',
  note           TEXT    NOT NULL DEFAULT '',    -- the owner's, never on the site
  prev_closed    INTEGER NOT NULL DEFAULT 0,
  prev_starts_at INTEGER NOT NULL DEFAULT 0,
  prev_until     INTEGER NOT NULL DEFAULT 0,
  prev_reason    TEXT    NOT NULL DEFAULT '',
  by_ip_hash     TEXT    NOT NULL DEFAULT '',    -- a salted hash, never an address
  source         TEXT    NOT NULL DEFAULT 'trigger',
  CHECK (action IN ('closed','opened','opened_early','scheduled','rescheduled',
                    'extended','reason','cancelled','restored','expired')),
  CHECK (source IN ('trigger','console','api')),
  CHECK (length(reason) <= 140),
  CHECK (length(note)   <= 500)
);
CREATE INDEX IF NOT EXISTS site_status_events_at     ON site_status_events (at DESC);
CREATE INDEX IF NOT EXISTS site_status_events_action ON site_status_events (action, at DESC);

-- Which migration ran, and when. The owner applies these by hand as well as
-- through a deploy; this is the only proof of which one landed.
CREATE TABLE IF NOT EXISTS schema_migrations (
  id         TEXT    PRIMARY KEY,
  applied_at INTEGER NOT NULL DEFAULT 0,
  note       TEXT    NOT NULL DEFAULT ''
);
INSERT OR IGNORE INTO schema_migrations (id, applied_at, note)
VALUES ('2026-12-11-audit', CAST(strftime('%s','now') AS INTEGER),
        'site_status history (triggers + views), richer columns on every table');

-- The two triggers and the three views, identical to the ones `ensure-tables.mjs`
-- creates. Kept in both places for the same reason the tables are: a deploy must
-- need no terminal, and a terminal must not need a deploy.
CREATE TRIGGER IF NOT EXISTS site_status_events_ins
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
END;

CREATE TRIGGER IF NOT EXISTS site_status_events_upd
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
END;

-- A booked window that was cancelled: `cancelled_at` is the marker, written in the
-- same statement as the state change so the trigger fires once.
CREATE VIEW IF NOT EXISTS site_status_now AS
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
FROM site_status s WHERE s.id = 1;

CREATE VIEW IF NOT EXISTS site_status_timeline AS
SELECT e.id, e.at,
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
ORDER BY e.at DESC;

CREATE VIEW IF NOT EXISTS site_status_daily AS
SELECT date(at/1000 + 21600, 'unixepoch') AS dhaka_day,
       SUM(action = 'closed') AS closed_times,
       SUM(action IN ('opened','opened_early','cancelled','expired')) AS opened_times,
       SUM(action IN ('scheduled','rescheduled')) AS scheduled_times,
       COUNT(*) AS events
FROM site_status_events
GROUP BY dhaka_day ORDER BY dhaka_day DESC;

-- «নিরাপত্তা»: one row per knock on the owner's door — a wrong password, or a
-- real sign-in. Every column is optional except the time and the outcome, because
-- Cloudflare tells us as much or as little as the plan carries and the browser
-- probe may not have run. There is deliberately no column that could hold a
-- password or a digest of one: a wrong guess is still a password.
CREATE TABLE IF NOT EXISTS admin_logins (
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
);
CREATE INDEX IF NOT EXISTS admin_logins_at ON admin_logins (at DESC);
CREATE INDEX IF NOT EXISTS admin_logins_ip ON admin_logins (ip, at DESC);
CREATE INDEX IF NOT EXISTS admin_logins_outcome ON admin_logins (outcome, at DESC);
