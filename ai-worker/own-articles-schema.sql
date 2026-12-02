-- Owner-written articles for «নিজের লেখা», in the comments database
-- (dawahx_comments, binding OWN_WRITING) — the same database the comments and the
-- owner-added videos use, so one schema file and one command set up everything.
-- Apply with:
--   npx wrangler d1 execute dawahx_comments --remote --file=ai-worker/own-articles-schema.sql
--
-- Until now the section was a fixed snapshot of the public EAD site plus a
-- shared password. This table replaces that: the owner writes an article in
-- admin.html and the Worker stores it here, so new texts no longer need a code
-- change or a re-import.
--
-- Nothing is public by accident: a row is only ever returned by the public
-- route when status = 'published' AND the publication instant has passed. Drafts
-- never leave the owner's review page.
--
-- `body` is plain text with the small, safe markdown subset the reader renders
-- (headings, paragraphs, lists, quotes, links). It is never inserted as HTML.

CREATE TABLE IF NOT EXISTS own_articles (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT    NOT NULL,
  kind        TEXT    NOT NULL DEFAULT 'নিজস্ব প্রবন্ধ',
  excerpt     TEXT    NOT NULL DEFAULT '',
  body        TEXT    NOT NULL,
  source_url  TEXT    NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL,          -- epoch seconds, server clock only
  updated_at  INTEGER NOT NULL,
  publish_at  INTEGER NOT NULL DEFAULT 0, -- 0 = publish as soon as status is published
  status      TEXT    NOT NULL DEFAULT 'draft', -- draft | published | archived
  CHECK (status IN ('draft','published','archived')),
  CHECK (length(title) BETWEEN 3 AND 200),
  CHECK (length(kind) BETWEEN 1 AND 80),
  CHECK (length(excerpt) <= 400),
  CHECK (length(body) BETWEEN 1 AND 60000),
  CHECK (length(source_url) <= 400)
);

CREATE INDEX IF NOT EXISTS own_articles_public
  ON own_articles (status, publish_at DESC, created_at DESC);

-- The Worker also keeps a tiny ordered log so the review page can show what the
-- owner did last without guessing from timestamps.
CREATE TABLE IF NOT EXISTS own_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  article_id  INTEGER NOT NULL DEFAULT 0,
  action      TEXT    NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS own_events_recent ON own_events (created_at DESC);
