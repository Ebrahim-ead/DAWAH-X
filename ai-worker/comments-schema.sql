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
