# Comments and reader submissions (D1)

Two reader-written sections now write into two D1 databases you created:

| Section | Page | Worker route | Database | Table |
| --- | --- | --- | --- | --- |
| Reader comments under every article | `read.html`, every `s/<key>.html` | `GET/POST /comments` | `dawahx_comments` | `comments` |
| «নিজের লেখা যুক্তকরণ» submission form | `submit-writing.html` (footer link) | `POST /submit-writing` | `dawahx_writings` | `submissions` |
| প্রশ্ন করুন + published answers | `ask.html`, `answers.html` | `GET/POST /questions` | `dawahx_questions` | `questions` |
| Owner's own articles | `own-writing.html` | `GET /own-articles` | `dawahx_comments` | `own_articles` |
| Owner review | `admin.html` (noindex, no menu link) | `POST /admin/comments`, `POST /admin/questions`, `POST /admin/writings`, `POST /admin/own` | all four | — |

Nothing a reader writes is published automatically. A comment is inserted with
`status = 'pending'` and is returned by the public list only after you approve
it. A question is stored `pending` too, and it only becomes public when you
write the answer and approve it **in the same step** — an approved question with
an empty answer can never reach the site, because the Worker refuses it. A submitted article never leaves the database through a public route; when
you accept one you copy it into `tools/manual/` and run the normal reviewed
import, so publishing always stays a human decision.

## 1. Fill in the database IDs

`wrangler.toml` (and its copy `ai-worker/wrangler.toml`, which must stay
byte-identical apart from `main`) already declares both bindings:

```toml
[[d1_databases]]
binding = "COMMENTS"
database_name = "dawahx_comments"
database_id = "170adf69-aa21-4af6-96b6-73864a4fa15a"

[[d1_databases]]
binding = "WRITINGS"
database_name = "dawahx_writings"
database_id = "7a7fc8c9-4f84-40ec-b93c-155fd9e7ec93"

[[d1_databases]]
binding = "QUESTIONS"
database_name = "dawahx_questions"
database_id = "01c0ff92-271c-4252-9f7c-d77624e2e116"

[[d1_databases]]
binding = "OWN_WRITING"
database_name = "dawahx_comments"
database_id = "170adf69-aa21-4af6-96b6-73864a4fa15a"
```

There are **three** databases, not four: the owner's own articles and the
videos added from the panel keep their tables inside `dawahx_comments`, under
their own bindings. That is deliberate. A fifth database has to be created by
hand and its id pasted in, and while that id is still a placeholder the Workers
Build refuses the deploy — which is exactly how the panel's new routes stayed
dark for a while. Sharing the database removes the manual step entirely.

All the IDs are already filled in, in **both** files. If a database is ever
recreated, get the new ID and change it in both places:

```bash
npx wrangler d1 list
```

## 2. Create the tables

```bash
npx wrangler d1 execute dawahx_comments --remote --file=ai-worker/comments-schema.sql
npx wrangler d1 execute dawahx_writings --remote --file=ai-worker/submissions-schema.sql
npx wrangler d1 execute dawahx_questions --remote --file=ai-worker/questions-schema.sql
```

Run them once. The scripts are idempotent (`CREATE TABLE IF NOT EXISTS`), so
re-running after a failed first attempt is safe.

**None of this is required for the panel to work.** The Worker creates the
`videos`, `own_articles` and `own_events` tables itself on the first request
that needs them (`ai-worker/ensure-tables.mjs`), so a deploy alone is enough
and the site owner never has to run a command. The SQL below is for a fresh
database or for reading exactly what will be created.

### Videos added from the panel (one extra table)

`admin.html` (ইউটিউব → ভিডিও যোগ করুন) can turn a pasted YouTube link into a video on `videos.html` with no
redeploy. Those rows live in the **comments** database, in a `videos` table that
the same schema file now creates, so there is no fifth database to bind. If your
database was created before this change, run the comments schema once more — it
is idempotent:

```bash
npx wrangler d1 execute dawahx_comments --remote --file=ai-worker/comments-schema.sql
```

Then deploy the Worker, because the two routes are new. On a Workers Builds
project a merge to `main` deploys by itself; otherwise run **Actions → Deploy
Worker → Run workflow**, or `npx wrangler deploy` from a terminal:

```bash
curl -s https://dawahx-assistant.www-mdrazu55555.workers.dev/version
```

`/version` must list `videos`, `admin/videos` and `own-articles`. The tables are
created automatically on the first request; if the panel ever says the storage
is not attached, the build simply has not gone out yet, and `videos.html` shows
its own catalogue as before — nothing breaks.

## 3. Add the secrets

The review page needs one secret, set once in the Worker dashboard
(Settings → Variables and Secrets → `dawahx-assistant`), never in the repository:

| Secret | Used by |
| --- | --- |
| `ADMIN_PASSWORD` | `/admin/comments`, `/admin/questions`, `/admin/writings`, `/admin/own` |

With no `ADMIN_PASSWORD` the review routes answer `503` and nobody can list,
approve, delete or publish anything. `OWN_WRITING_PASSWORD` is no longer needed:
the «নিজের লেখা» section is open, and the owner writes into it from the admin
panel with this same secret. See `ai-worker/own-writing-setup.md`.

## 4. Deploy and bind

```bash
npx wrangler deploy
```

If the dashboard does not pick the D1 bindings up from `wrangler.toml`, add them
by hand: Worker → Settings → Bindings → D1 database, variable names
`COMMENTS`, `WRITINGS`, `QUESTIONS` and `OWN_WRITING`. A preview deployment has **no** D1 binding on purpose: the
preview limiter namespaces are separate, and a preview must never be able to
write into the production comment or submission tables.

## 5. Check that the deployment really is live

A Worker that never deployed keeps answering with the old build, and every
comment silently fails. Two checks settle it in seconds:

```bash
curl -s https://dawahx-assistant.www-mdrazu55555.workers.dev/version
```

A current deployment answers JSON with `routes` listing `comments`,
`submit-writing`, `questions`, `admin/comments`, `admin/questions` and
`admin/writings`. A `404`, or an HTML
page, means the deployed build predates these routes: run `npx wrangler deploy`
again and watch for an error (an invalid `wrangler.toml` fails the deploy while
the previous version keeps serving).

A plain browser tab can open the same URL: no `Origin` header is sent there, so
the allow-list cannot interfere. `admin.html` also runs these checks itself, in
its «সংযোগ পরীক্ষা» panel, and prints the exact status of every route.

To test the write path by hand from the site's own origin, run this in the
browser console on `ebrahim-ead.github.io/DAWAH-X/`:

```js
fetch('https://dawahx-assistant.www-mdrazu55555.workers.dev/comments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({article:'0000150b28862a',name:'পরীক্ষা',body:'পরীক্ষামূলক মন্তব্য'})}).then(async r=>console.log(r.status,await r.json()))
```

- `{saved:true,pending:true}` — stored; check it in the D1 console.
- `{"error":"unavailable"}` with `503` — the D1 binding is missing.
- `{"error":"Origin not allowed"}` with `403` — `ALLOWED_ORIGINS` does not
  contain the page's origin; add it and deploy.
- `{"error":"rate_limit"}` with `429` — the minutely limit was already used.

Confirm the row directly in D1 → `comment` → Console:

```sql
SELECT id, article, substr(body,1,40) AS body, status, datetime(created_at,'unixepoch') AS at
FROM comments ORDER BY id DESC LIMIT 10;
```

## What is stored, and what is not

- Comment: article key, optional display name, the text, the server time, the
  review status, and a **salted hash** of the caller's IP. No raw IP address.
- Submission: name, optional email, title, section, the text, the server time,
  status, your private note, and the same salted hash. The email is used only to
  reply and is returned **only** to the password-protected review page.
- Question: the asker's name, the e-mail or phone they gave, the topic and
  religion they picked, the question, your answer, the server times, the review
  status, and the same salted hash. Name, topic, question, answer and the
  publication time are public **after approval**; the contact address is
  returned only to the review page, so a published question can never leak it.
- The hash salt rotates every hour, so it cannot be used to follow a reader over
  time; it exists to stop one reader from posting the same text repeatedly.

## Limits and moderation

- `COMMENT_LIMITER`: 3 comments a minute per location; the same text from the
  same reader within ten minutes is silently ignored (`duplicate: true`).
- `SUBMIT_WRITING_LIMITER`: 2 attempts a minute, and one stored submission per
  reader per ten minutes.
- `QUESTION_LIMITER`: 3 questions a minute per location; the same text from the
  same reader within thirty minutes is silently ignored (`duplicate: true`), so
  a double press never creates two rows.
- `ADMIN_LIMITER`: 20 owner requests a minute, which also slows password
  guessing. Cloudflare limits are per location, not global. One console press is
  one token: the dashboard's own internal reads (similar questions, the article
  list, the suggestion queue) are marked as internal in `internal-call.mjs` and do
  not spend a second one.
- A hidden `website` field (honeypot) gets a success answer but stores nothing.
  Text with more than two links, one character repeated more than twelve times,
  or almost no spaces in a long body is refused as spam.
- Comments are max 1200 characters, submissions 500–20 000 characters. Both are
  stored as **plain text**: the browser inserts them with `textContent`, so a
  comment or name can never become markup or run script.

## The console's own routes

Three owner routes are thin doors over what is described above; none of them
grants a permission the owner did not already have.

- `POST /owner/dashboard` — the read side: the three review lists, the pending
  counts, the owner's articles, the notices, and (only when asked) the questions
  the instant answer could not handle. One password check, one limiter token. Each
  list is read from the database that owns its table: comments and the owner's
  articles from `dawahx_comments` (`COMMENTS`/`OWN_WRITING`), questions from
  `dawahx_questions` (`QUESTIONS`), submitted writings from `dawahx_writings`
  (`WRITINGS`). A deployment missing one of those bindings answers that section
  empty — it never fails the whole dashboard.
- `POST /owner/actions` — the write side. `action: 'batch'` carries up to twenty
  changes in one request, and each item is handed to the route that owns it
  (`/admin/comments`, `/admin/questions`, `/admin/writings`, `/admin/own`) as a
  real sub-request, so validation and messages are unchanged. Every successful
  change is written to `owner_log` (500 rows, trimmed). `action: 'log-list'` and
  `action: 'unsub-list'` read that log and the unsubscribe list back.
- `GET /owner/unsubscribe?email=&sig=` — the one route that works without the
  password, because it is a link in an email. `sig` is the first 32 hex
  characters of `SHA-256('dawahx-unsubscribe|' + email + '|' + ADMIN_PASSWORD)`,
  so it cannot be guessed and is good for exactly that one address.
- `POST /owner/sync` — starts the `Build site data` workflow once. It needs the
  Worker secret `GITHUB_SYNC_TOKEN` (a fine-grained token with **Actions: write**
  on this repository); with no secret the route answers `sync_not_configured`
  and the panel says so. The token is never sent to the browser, and the page
  cannot name a workflow or a branch — both are fixed in `owner-sync.mjs`.

`owner_log` and `owner_unsubscribed` are created by the Worker on first use
(`ensure-tables.mjs`) and are included in the dashboard's backup.

## Using the review page

Open `/admin.html` on the site (not linked in the menu), enter the password and:

- **মন্তব্য** tab: filter by pending / approved / rejected, approve, reject
  (rejecting hides an already published comment again) or delete.
- **জমা পড়া লেখা** tab: read each submission with the writer's name and email,
  mark accepted or rejected, and keep a private note.

Publishing an accepted submission:

1. Save the text as `tools/manual/<slug>.txt` in the format used by the other
   manual texts (title line, source line, then the body).
2. `node tools/add-texts.cjs` to import it.
3. `node tools/build-site-data.cjs` and `node tools/build-sitemaps.cjs`, then
   review the diff before committing.

Crediting the writer is your decision; if you publish under the site's name,
tell the writer when you reply.

## Cautions

- This is moderation-assisted publishing, not automated publication. Two
  submissions from a stranger can still be wrong, copied, or sectarian; read the
  whole text before accepting it.
- Do not describe the review page as confidential storage: the Worker logs, D1
  dashboard, and your own machine all see the text. Delete submissions you will
  not use, and do not keep emails longer than you need them.
- A public form will receive spam. If it becomes a problem, raise the limits in
  `wrangler.toml` rather than adding a CAPTCHA, which would exclude some readers.
- `tests/reader-comments-and-submissions.cjs` checks the contract above with an
  in-memory database double. It does not prove the real D1 tables exist or that
  the bindings resolve; verify both by posting one comment and checking the
  dashboard after deployment.
