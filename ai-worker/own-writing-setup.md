# «নিজের লেখা» — how the section works now

The section is **open**. There is no password, no gate and no unlock step: every
reader loads `own-writing.html` and sees the collection. The owner writes new
articles from the admin panel, and a new article appears on the public page the
moment it is published — no code change, no deploy.

## Two sources, one list

The page asks the Worker for two things and shows whichever is available:

| Route | What it returns | Where it is written |
| --- | --- | --- |
| `GET /own-articles` | Articles the owner wrote in `admin.html`. Only rows that are `published` **and** whose publication instant has passed. | D1 database `dawahx_own_writing` (binding `OWN_WRITING`) |
| `GET /own-articles/archive` | The older EAD collection — sixteen long pieces, thirteen bundled as snapshots and three fetched from their fixed source page once their date has passed. | `ai-worker/own-writing-data.mjs` |

If one route fails the other still renders; if both fail the page says so in one
plain sentence. Nothing on this page needs a credential.

## Writing an article (owner)

1. Open `admin.html`, sign in with the admin password, then choose **নিজের লেখা**
   in the sidebar (or the tab of the same name).
2. Fill in the title, an optional section name, an optional excerpt, an optional
   original source link, and the text.
3. **খসড়া সংরক্ষণ** keeps it private. **প্রকাশ করুন** puts it on the site at once.
   Filling *প্রকাশের সময়* publishes it automatically at that time instead.

The list under the editor shows every article with its state, and each row can be
edited, published, withdrawn, archived or deleted. Editing a published article
changes the public page immediately.

The text uses a deliberately small set of formatting marks:

```
# উপশিরোনাম
## ছোট উপশিরোনাম
**গাঢ়**   *হালকা*   `কোড`
- তালিকা
1. সংখ্যাযুক্ত তালিকা
> উদ্ধৃতি
---
[লেখা](https://example.com)
```

Anything else — including raw HTML — is shown as plain text. The renderer
(`writing-markdown.js`) builds DOM nodes with `textContent` and never assigns
`innerHTML`, so a text written in the editor cannot become a script, an image or
an iframe on a public page. The older archive's stored HTML is filtered through
an allow-list in `own-writing.js` before display.

## What the Worker checks

`POST /admin/own` (`ai-worker/own-articles.mjs`) accepts actions
`list | save | set | delete`, and:

- requires the `ADMIN_PASSWORD` secret — no secret, no editor (503);
- requires the `ADMIN_LIMITER` binding and the `CF-Connecting-IP` header;
- compares SHA-256 digests without an early exit, so a wrong password is a 401;
- refuses a save when the revision the editor loaded is stale (409), so two open
  tabs cannot silently overwrite each other;
- caps the body at 60 000 characters and drops any source link that is not
  `http(s)://`.

The public routes never receive a password and never see a draft: the `WHERE`
clause is `status = 'published' AND (publish_at = 0 OR publish_at <= now)`.

## One-time setup

```bash
# 1. Create the database and paste its id into wrangler.toml (OWN_WRITING).
wrangler d1 create dawahx_own_writing
wrangler d1 execute dawahx_own_writing --remote --file ai-worker/own-articles-schema.sql

# 2. Deploy the Worker.
wrangler deploy

# 3. Open admin.html and write the first article.
```

Previews stay D1-free: without the binding the public route answers 503 and the
editor stays shut. That is intended — a preview must never be able to publish.

## What this is not

The section holds the owner's own writing, visible to everyone. It is not a
private vault, and nothing here should be treated as confidential: a published
article is a public document that any reader can copy or share.

The three late-dated cards of the older collection are still not offline
snapshots; their bodies are fetched from the fixed source page after their date.
If that page is unavailable, the card reports itself as unavailable rather than
unlocking early. To turn them into snapshots, rerun `tools/import-own-writing.py`
with a reviewed EAD commit and a cutoff no later than the actual current time.

## After a deploy

Check, in this order: the admin password opens the editor; a draft stays off the
public page; publishing makes it appear; an edit shows up; withdrawing hides it;
deleting removes it; a scheduled article waits for its time; and the reader page
still shows the older archive. The regression tests cover the same ground
(`tests/own-writing.cjs`, `tests/writing-markdown.cjs`) and
`tools/check-own-writing-browser.cjs` checks the rendering in Chromium.
