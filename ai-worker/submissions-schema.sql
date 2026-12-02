-- Reader-submitted articles (Cloudflare D1, database dawahx_writings).
--
-- Every row is private until the owner reviews it: nothing here is ever
-- published automatically. Publishing means copying an accepted text into
-- `tools/manual/` through the normal reviewed import, so a submission can
-- never appear on the site without a human decision.
--
-- The reader's email is stored only so the owner can reply. It is never
-- returned by the public API and never rendered on a public page.

CREATE TABLE IF NOT EXISTS submissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  email       TEXT    NOT NULL DEFAULT '',
  title       TEXT    NOT NULL,
  section     TEXT    NOT NULL DEFAULT 'ইসলামিক',
  body        TEXT    NOT NULL,
  created_at  INTEGER NOT NULL,          -- epoch seconds, server clock only
  status      TEXT    NOT NULL DEFAULT 'pending', -- pending | accepted | rejected
  note        TEXT    NOT NULL DEFAULT '',        -- owner's private note
  ip_hash     TEXT    NOT NULL DEFAULT '',
  salt        TEXT    NOT NULL DEFAULT '',
  CHECK (status IN ('pending','accepted','rejected')),
  CHECK (length(name) BETWEEN 1 AND 80),
  CHECK (length(email) <= 160),
  CHECK (length(title) BETWEEN 4 AND 200),
  CHECK (length(section) BETWEEN 1 AND 40),
  CHECK (length(body) BETWEEN 500 AND 20000),
  CHECK (length(note) <= 1000)
);

CREATE INDEX IF NOT EXISTS submissions_status_created
  ON submissions (status, created_at DESC);
CREATE INDEX IF NOT EXISTS submissions_ip
  ON submissions (ip_hash, created_at DESC);
