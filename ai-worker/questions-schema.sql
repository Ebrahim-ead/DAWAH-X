-- Reader questions and the owner's answers (Cloudflare D1, database dawahx_questions).
--
-- Flow: a reader sends the question form on ask.html. The Worker stores one row
-- here with status 'pending' AND the page still tries the e-mail delivery, so a
-- question is not lost if either path fails. Nothing is public yet. The owner
-- opens admin.html, writes the answer and presses «উত্তর দিয়ে অনুমোদন করুন»;
-- only then does the row become status 'approved' and appear on the site.
--
-- `contact` (the reader's e-mail or phone) is stored only so the owner can
-- reply. It is returned to the password-protected review page and is never
-- returned by the public route.
--
-- Apply with:
--   npx wrangler d1 execute dawahx_questions --remote --file=ai-worker/questions-schema.sql
--
-- Nothing here stores an IP address, only a salted hash that rotates hourly.

CREATE TABLE IF NOT EXISTS questions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL DEFAULT '',   -- shown with the answer once approved
  contact     TEXT    NOT NULL DEFAULT '',   -- private: e-mail or phone, reply only
  topic       TEXT    NOT NULL DEFAULT '',
  religion    TEXT    NOT NULL DEFAULT '',
  question    TEXT    NOT NULL,
  answer      TEXT    NOT NULL DEFAULT '',   -- empty until the owner writes it
  created_at  INTEGER NOT NULL,              -- epoch seconds, server clock only
  answered_at INTEGER NOT NULL DEFAULT 0,    -- when the answer was written
  status      TEXT    NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  ip_hash     TEXT    NOT NULL DEFAULT '',
  salt        TEXT    NOT NULL DEFAULT '',
  CHECK (status IN ('pending','approved','rejected')),
  CHECK (length(name) <= 80),
  CHECK (length(contact) <= 160),
  CHECK (length(topic) <= 60),
  CHECK (length(religion) <= 40),
  CHECK (length(question) BETWEEN 2 AND 4000),
  CHECK (length(answer) <= 8000)
);

-- Public reads are always "approved questions that actually have an answer".
CREATE INDEX IF NOT EXISTS questions_status_answered
  ON questions (status, answered_at DESC);
CREATE INDEX IF NOT EXISTS questions_ip
  ON questions (ip_hash, created_at DESC);
