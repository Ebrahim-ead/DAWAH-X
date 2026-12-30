# AGENTS.md — DAWAH X

## Architecture
Static site, no build step. Deployed on **GitHub Pages as a project site** (`https://ebrahim-ead.github.io/DAWAH-X/`, branch `main`, root folder); `netlify.toml` lets the same files run on Netlify.

Each page is its own `.html` file containing the shared chrome (head, SVG sprite, header, clock bar, footer, scripts) plus **only its own `<section id="…">`**. `<body data-page="…">` names that section (`home`, `about`, `services`, `qa`, `fatwa`, `videos`, `ask`, `contact`). A change to the shared chrome has to be applied to all eight page files.

## Hard rules (the site was once fully broken by violating these)
- **Flat layout:** every file lives in the repository root. No `assets/` or `img/` folders — the owner uploads files through the GitHub web UI, which loses folders.
- **Lowercase filenames only.** GitHub Pages is case-sensitive and the upload flow lowercases names. Local video thumbnails are `video-thumb-<youtube id lowercased>.jpg`; `youtube-gallery.js` lowercases the `thumbnail` value from `youtube-videos.json` before requesting it.
- **Relative URLs only** (`style.css`, never `/style.css`): the site is served from the `/DAWAH-X/` sub-path. The only absolute URLs are the canonical/Open Graph tags and `sitemap.xml`.
- No host-specific features in pages or CSS (e.g. Netlify Image CDN URLs).

## Key files
- `style.css` — the single stylesheet. The "Smoothness pass" block near the end holds performance overrides; keep heavy effects (full-page animated backgrounds, large blurs, mix-blend overlays, blanket `will-change`, backdrop-filter on mobile) out.
- `app.js` — one script for all pages; every block checks that its elements exist. Contains the owner-editable config (`LINKS`, `MESSENGER`, `ASK_ACTION`), the curated question/fatwa lists, `setupLibrary()` (search, category chips, paging, lazy catalogue loading) and the ask form.
- `effects.js` — menu state, the small top-bar date/time line, scroll progress, back-to-top, video lightbox, reveal/tilt effects.
- `youtube-gallery.js` — paginated video gallery fed by `youtube-videos.json`. It also builds the filter chips under the search box (`#video-filters`, created by the script; same `.chip` look as the fatwa page): a **topic** row and a **channel** row, combinable with each other and with the search. The catalogue has no category field, so topics come from title keywords — the `VIDEO_TOPICS` list at the top of the file (`word*` = prefix match, plain word = exact or with a common Bengali case ending; a video may fall under several topics, about a fifth match none and appear only under «সব»). Never add parts of speaker names as keywords (ইউসুফ, ইব্রাহীম, মুফতি, জাকির… tag every video of that speaker). `VIDEO_CHANNELS` maps `channelTitle` to the short chip label; a new channel shows up automatically under its own title. Topic or channel chips with no videos are dropped after the list loads. New uploads are added automatically: `.github/workflows/update-videos.yml` runs `tools/update-videos.cjs` **every 10 minutes** (six slots an hour, offset off the busy minute 0; GitHub may still delay a run, which is why the catch-up below exists), which reads each channel's public upload feed (latest 15) and commits new videos to `youtube-videos.json` (channels in `tools/video-channels.json`). Because the feed only shows 15 entries, a delayed run could let uploads fall out of the window for good; `tools/video-catchup.cjs` walks the channel's `/videos` list backwards with `youtubei/v1/browse` continuations (no API key) whenever a channel's stored newest video is more than 24 hours behind the feed, per-channel `lastLatest`/`lastCount` are tracked in `tools/video-channels.json`, and a channel that stays behind raises `::error::` instead of a silently green run. Feed-added rows have no `duration` and a remote `i.ytimg.com` thumbnail — the gallery needs neither.
- **Seven channels now (2026-12):** `As Salafi` (`UCd1RxRQKzgh4tEvZ8K7fnLQ`) was added on the owner's request — it appears in `tools/video-channels.json` (with `backfill:true` so its whole archive is pulled), `ai-worker/video-channels.mjs`, `tools/websub-worker.js`'s feed list, `videos.html`'s channel footnote and `youtube-gallery.js`'s `VIDEO_CHANNELS` chip label. Its channel id came from the channel URL the owner pasted, and the title «As Salafi» from its public feed — the handle is empty in the config, so `tools/update-videos.cjs` resolves the feed by `channelId` and nothing else. Adding a channel is now these five edits plus `node tools/backfill-videos.cjs --channel UC…`; `tests/live-uploads.cjs` fails if the cron list and the Worker list ever disagree. Uploads reach the site by three paths, in order of speed: the Worker's `/new-videos` (a reader's page-load asks YouTube directly, ~1 minute), the five-minute cron, and the optional WebSub push.
- `*-catalog-part-*.js` — catalogue chunks; each assigns `window.DAWAH_QUESTIONS_PARTS[category]` / `window.DAWAH_FATWAS_PARTS[category]`. The manifests (file, category, count) are `QUESTION_PARTS` / `FATWA_PARTS` in `app.js`; chunks load only on their own page, on demand.
- `__forms.html` — Netlify Forms registration for form `question` (fields: name, contact, topic, question, bot-field).

## Non-obvious behaviour
- Library rows are `[category, title, url]`. Rows are de-duplicated by decoded URL; when a catalogue chunk repeats a curated row, the curated row is kept and the chunk's category is stored as an extra category in `row[3]`.
- `escHTML` converts Bengali digits to Latin digits for *display* (site convention). Never use it on URLs — use `escAttr`.
- `ASK_ACTION` is the FormSubmit AJAX endpoint `https://formsubmit.co/ajax/www.mdrazu55555@gmail.com` (since 2026-11; the owner chose FormSubmit over Formspree and confirmed the address **with** the `www.` prefix). The «প্রশ্ন পাঠান» button posts JSON (`name`, `contact`, `topic`, `religion`, `question`, plus `_subject`, `_captcha:"false"` — the owner wants **no reCAPTCHA** — `_template:"table"`, and `email` + `_replyto` when the contact field holds an e-mail; empty fields are left out). It counts as delivered only when the response is 2xx **and** its JSON says `success: "true"` (FormSubmit reports “needs Activation” as `success: "false"`; a non-JSON reply also counts as not delivered). Any failure (network error, 20 s timeout, not activated) shows `chatOptions()`: a short message plus «WhatsApp-এ পাঠান ↗», «Messenger-এ পাঠান ↗» and a copy button, with the question copied. Mandatory fields, checked in form order by `compose()`: name (`#an`, ≥ 2 characters), contact (`#ac`: a valid e-mail **or** a phone number of 8–15 digits, Bengali digits accepted and sent as Latin — either one is enough, owner's decision), religious identity (`#ar`), question (`#aq`). The owner must click the “Activate Form” link FormSubmit e-mails on the first submission (again after a domain change). `activate.html` is the page for re-doing exactly that: a plain (non-AJAX) form posting `_subject`/`_captcha:false`/`_template:table` to `https://formsubmit.co/www.mdrazu55555@gmail.com` — no visitor question, only an activation request — so the owner can make FormSubmit send the activation e-mail again without touching app.js. `ask.html` links to it under the send button. The Worker database (`/questions`) is the independent copy: a question that is in the console but never reached the inbox means the e-mail bridge alone is broken. The sandbox cannot reach formsubmit.co, so delivery is tested with mocked responses only.
- Ask form delivery: `ASK_ACTION` (if set) → Netlify Forms (accepted only when the response carries a `Server: Netlify` header) → otherwise copy the question and open `m.me/<page>?text=…`. On `*.github.io` the Messenger path is used directly so the popup opens inside the user's tap.
- `[data-reveal]` elements start at `opacity:0` and are revealed by `effects.js`; a `<noscript>` style in each page keeps them visible without JavaScript.
- Headings: every page has exactly one `<h1>` (the page title); cards and footer column titles are `<h2>`, nested items `<h3>`. `youtube-gallery.js` creates video titles as `<h2>`. Keep levels sequential — CSS targets them by class + tag (e.g. `.title h1`, `.card h2`, `.fg h2`).
- UI copy is Bengali; keep it that way. Numbers in UI text use Latin digits.

## WhatsApp

`LINKS.whatsapp` in `app.js` (`https://wa.me/8801783543026`) feeds every `[data-link="whatsapp"]` element and the WhatsApp fallback link on `ask.html` (shown only after a failed direct submission; the question is prefilled, cut at 700 characters and also copied to the clipboard). The form itself has a single button, «প্রশ্ন পাঠান» (owner's decision, 2026-11) — do not bring back a permanent WhatsApp button. Sprite symbol: `#wa`.

## Ask form (`ask.html`)

- Fields: `#an` name, `#ac` contact, `#at` topic, `#ar` religious identity (**required**; `compose()` in `app.js` blocks sending and focuses the select while it is empty), `#aq` question. The identity goes into the chat text ("ধর্মীয় পরিচয়: …") and into the form data as `religion`; `__forms.html` must list the same field names for Netlify.
- Draft: the five fields are kept in `sessionStorage` (`dawahx-ask-draft`), because matching texts open in a new tab and the visitor comes back to the form.
- Matching content while typing: `showSuggestions()` (600 ms debounce, 6+ characters) calls `SUGGEST.find(q)` and fills `#asksug` with up to 3 Q&A/article cards, 3 fatwa cards (`a.qcard.qcard-own` → `read.html?k=…`, new tab) and up to 2 videos (`button.ask-vid[data-video-id]`, opened by the lightbox in `effects.js`). Nothing in the box may link to another site.
- `SUGGEST` reads `search/titles.json` + `search/tNN.json` (title-word index, 64 shards), the body shards `search/NNN.json` for word weights, `rel/*.json` for titles, and `youtube-videos.json` for videos. A text is shown only if most of the meaningful question words are in its title (at least two words, or one rare word). Greetings, question words and verb forms are listed in `ASK_SKIP` (folded spelling); add to it when a filler word causes wrong matches. Do not loosen the gate to single common words, and keep stems under 4 letters on exact match.
- `#asksug` cards are exempt from the scroll-reveal animation (`.ask-sug [data-reveal]` in `style.css`); without that they stay invisible until scrolled into view.

## Ask form (`ask.html`)

- Fields: `#an` name, `#ac` contact, `#at` topic, `#ar` religious identity (**required**; `compose()` in `app.js` blocks sending and focuses the select while it is empty), `#aq` question. The identity goes into the chat text ("ধর্মীয় পরিচয়: …") and into the form data as `religion`; `__forms.html` must list the same field names for Netlify.
- Draft: the five fields are kept in `sessionStorage` (`dawahx-ask-draft`), because matching texts open in a new tab and the visitor comes back to the form.
- Matching content while typing: `showSuggestions()` (600 ms debounce, 6+ characters) calls `SUGGEST.find(q)` and fills `#asksug` with up to 3 Q&A/article cards, 3 fatwa cards (`a.qcard.qcard-own` → `read.html?k=…`, new tab) and up to 2 videos (`button.ask-vid[data-video-id]`, opened by the lightbox in `effects.js`). Nothing in the box may link to another site.
- `SUGGEST` reads `search/titles.json` + `search/tNN.json` (title-word index, 64 shards), the body shards `search/NNN.json` for word weights, `rel/*.json` for titles, and `youtube-videos.json` for videos. A text is shown only if most of the meaningful question words are in its title (at least two words, or one rare word). Greetings, question words and verb forms are listed in `ASK_SKIP` (folded spelling); add to it when a filler word causes wrong matches. Do not loosen the gate to single common words, and keep stems under 4 letters on exact match.
- `#asksug` cards are exempt from the scroll-reveal animation (`.ask-sug [data-reveal]` in `style.css`); without that they stay invisible until scrolled into view.

## Ask form (`ask.html`)

- Fields: `#an` name, `#ac` contact, `#at` topic, `#ar` religious identity (**required**; `compose()` in `app.js` blocks sending and focuses the select while it is empty), `#aq` question. The identity goes into the chat text ("ধর্মীয় পরিচয়: …") and into the form data as `religion`; `__forms.html` must list the same field names for Netlify.
- Draft: the five fields are kept in `sessionStorage` (`dawahx-ask-draft`), because matching texts open in a new tab and the visitor comes back to the form.
- Matching content while typing: `showSuggestions()` (600 ms debounce, 6+ characters) calls `SUGGEST.find(q)` and fills `#asksug` with up to 3 Q&A/article cards, 3 fatwa cards (`a.qcard.qcard-own` → `read.html?k=…`, new tab) and up to 2 videos (`button.ask-vid[data-video-id]`, opened by the lightbox in `effects.js`). Nothing in the box may link to another site.
- `SUGGEST` reads `search/titles.json` + `search/tNN.json` (title-word index, 64 shards), the body shards `search/NNN.json` for word weights, `rel/*.json` for titles, and `youtube-videos.json` for videos. A text is shown only if most of the meaningful question words are in its title (at least two words, or one rare word). Greetings, question words and verb forms are listed in `ASK_SKIP` (folded spelling); add to it when a filler word causes wrong matches. Do not loosen the gate to single common words, and keep stems under 4 letters on exact match.
- `#asksug` cards are exempt from the scroll-reveal animation (`.ask-sug [data-reveal]` in `style.css`); without that they stay invisible until scrolled into view.

## On-site reader for library texts (`read.html`, `texts/`)

- `tools/import-texts.cjs` (run by `.github/workflows/import-texts.yml`; the sandbox cannot reach the source sites, GitHub runners can) fetches catalogue URLs, extracts the article with per-source selectors (`SOURCES`: `ai` al-itisam.com, `at` at-tahreek.com, `ra` response-to-anti-islam.com, `ia` islamicauthors.com), reduces it to an allow-list of tags and stores `{u,s,c,t,l,d,a,h}` in `texts/<last 3 hex of key>.json`. The workflow commits `texts/` back to the branch; pull before committing.
- Key = `textKey(url)` in `app.js` = `keyOfUrl(url)` in the importer (cyrb53 of `decodeURI(url)`, 14 hex). The two functions and the bucket rule must stay identical.
- `texts/index.json` = `{n, full:{source:host}, missing:[keys], keys:[keys]}`. A source is `full` when at most 5% of its catalogue is missing; other sources list their keys. `localKeyOf(url)` in `app.js` decides whether a card links to `read.html?k=<key>&from=q|f` or to the external URL.
- Listed YouTube videos play on the site: a card whose URL is a YouTube watch link with an id in `SITE_VIDEOS` (`app.js`, id → channel name) links to `read.html?v=<id>&from=q|f`, where the reader shows the YouTube embed (`youtube.com/embed/<id>`, same attributes as the gallery lightbox in `effects.js`), the channel credit and a "watch on YouTube" link. Ids outside `SITE_VIDEOS` are refused, so the page cannot be used to show arbitrary videos. Title and category come from the built-in `QS`/`FT` rows.
- Cards with nothing to import are removed from the catalogue rather than left pointing at another site (owner's rule: a question card must open on this site). Removed on 2026-11-16: 13 question rows (2 texts deleted at From Muslims, 4 questions with no answer at the source, 6 list/filter links) and 20 at-tahreek rows whose pages now redirect to the magazine home page. When removing rows, fix the `count` in `QUESTION_PARTS`/`FATWA_PARTS` and the totals written in `questions.html` / `fatwa.html`.
- Importer details: a failure `no content (redirected to …)` means the source page is gone; for magazine Q&A (title starts with "প্রশ্ন", body starts with "উত্তর") the minimum body length is 12 characters instead of 40, because one-sentence answers are complete texts; `cardTitle:true` on a source (`at`) uses the catalogue title when the page heading is empty (a few at-tahreek titles contain broken HTML).
- `read.html` is `noindex`; `app.js` re-sanitises the stored HTML (`safeArticle`) before inserting it and always shows the source credit with a link to the original.
- The texts are other publishers' work, republished on the site owner's statement that the publishers gave permission. Do not add sources without that. frommuslims.com and www.insightzonebd.com answer runners with a Cloudflare 403 on every public endpoint tried (pages, `/wp-json/wp/v2/*`, `/feed/`, sitemaps; checked 2026-11-15 with the `"ping":[urls]` request option, which records status and a short summary in `texts/_report.json`). Do not try to defeat the challenge. Both are read from Internet Archive copies instead (next point); whatever has no archived copy needs an export file from the publisher (e.g. a WordPress export) placed in the repo and converted locally.
- From Muslims (`fm`) is read from Internet Archive copies instead of the live site (`wayback:'frommuslims.com'` in the importer): one CDX query lists the latest 200 capture of every page (cached in `texts/_wayback-fm.json`; 486 of 593 catalogue pages were archived on 2026-11-15), then each page is fetched as `web.archive.org/web/<ts>id_/<url>`. The capture timestamp is stored as `w` on the text and shown in the reader credit. archive.org often answers runners with 429 or connect timeouts, so these sources run at a steady 13 s per page with one try each; busy pages are retried in later passes of the same run (`passes`, `busy`, `left` in the report), and a run is resumable. During a long run the importer itself commits and pushes `texts/` every 30 minutes (`"push":minutes`), so never push changes to `texts/` while a run is in progress: a conflicting bucket file makes the run's rebase fail and its later results are lost. `migrate()` at the start of every run corrects already stored `fm`/`iz` records when an extractor rule changes; to apply it without fetching, run `IMPORT_REQUEST='{"set":"none","hosts":[]}' NODE_PATH=<cheerio> node tools/import-texts.cjs` locally and restore `texts/_report.json` afterwards. The extractor handles Jannah-theme posts (`#the-post .entry-content`, footnotes plugin) and DW Question & Answer pages (`.dwqa-question-content` + every `.dwqa-answer-content`; question-only pages are skipped).
- Pages with no Internet Archive copy: request option `save` (`true` or a list of sources, e.g. `["fm"]`) makes the importer look up the latest copy (`web/20301231235959id_/<url>`), and when there is none (or the stored copy is a 404 page) call `https://web.archive.org/save/<url>` and read the new copy on a later pass (up to 3 save attempts per page; the save request itself often times out on the runner although the capture is made). The CDX index lags behind new captures by hours, so `texts/_wayback-*.json` is not updated by this; option `ts` (`{"<page url>":"<14-digit timestamp>"}`) pins a known capture and skips the title check of fuzzy sources. `fm` records carry `v:3` (featured-area video link kept as `a.yt-embed`); `migrate()` runs before the queue is built so records it deletes are fetched again in the same run.
- From Muslims articles can also come from archived WordPress REST pages: request option `api` (`{"fm":[1,2,[3,"<14-digit ts>"]]}`) reads `web/<ts>id_/https://www.frommuslims.com/wp-json/wp/v2/posts?per_page=50&page=N&_fields=link,date_gmt,title,content,coauthors` (create the copies first with Save Page Now; the Actions runner cannot reach the site itself). The JSON `content.rendered` goes through the normal `fm` extractor. Safety check: text length of API-built vs already stored texts must agree (median ratio 0.97–1.03, 70% within ±10%), otherwise nothing is taken (`apiForce` overrides). Author names: the API only gives co-author term ids, mapped to names learned from stored single-author texts; `apiNames` (`{"<id>":"<name>"}`) fills gaps; posts with an unknown id stay in the normal queue and are listed in `texts/_report.json` → `api.fm.unknown`. Rows whose URL changed are matched by exact title (not for `/qna/`). Q&A items are not exposed by the API.
- The workflow commits with `git pull --rebase -X theirs`, so a conflicting `texts/` file resolves to the run's own version; concurrency group is `import-texts-b`.
- Manual texts: `tools/manual/*.txt` (header lines `u:`, `a:`, `d:`, optional `t:`, `asker:`, `asked:`, `q:`; blank line; body in a small Markdown subset) are loaded with `node tools/add-texts.cjs`, which writes the same `texts/<bucket>.json` records and adds the keys to `texts/index.json`. The address must already be a card in `app.js`. Currently 7 insightzonebd.com Q&A texts were transcribed this way from the public pages (questions 147, 148, 156, 158, 169, 171, 173); questions 133, 142 and 154 had no published answer on 2026-11-15. The insightzonebd.com articles come from Internet Archive copies of the site's older WordPress version (`iz`: `wayback` + `fuzzy:true`, because old slugs differ slightly; a fuzzy match is kept only when the archived title agrees with the card title and the page is a real article). 4 of the 11 articles were archived under a matching title. The other 7 exist only on the site's 2026 non-WordPress version, which the same `iz` extractor also reads (`.post-main .post-body`, title `h1.post-content-title`, author/date from `.post-meta-left > span`): the body often has no `<p>` tags, so loose inline runs are split wpautop-style (blank line = paragraph, single newline = `<br>`), and inline `(( … ))` notes become `<sup>n</sup>` plus a final `<h2>তথ্যসূত্র</h2><ol>` (the site does the same in its own script). Those 7 were captured with Save Page Now on 2026-11-16 and imported through `ts` pins. `"probe":[urls]` in the request file writes a DOM outline of unknown pages to `texts/_report.json` for writing a new extractor (retries busy answers `probeTries` times; `probeDepth`, `probeKids`, `sel`; `probeHtml:true` adds a tag skeleton with truncated text, `probeRaw:["<selector>",start,length]` a verbatim HTML slice plus CSS rules mentioning `.post-body`).
- An author name that is an e-mail address is never stored (`noMail`), on Q&A pages, article pages and the `api` route alike.
- Controls: `tools/import-request.json` (`set`, `hosts`, `limits`, `minutes`, bump `run` to trigger). A push that changes that file on any `arena/**` branch starts the workflow; `workflow_dispatch` works once the workflow is on `main`.

## Search index, related lists, share pages (added 2026-11)
- `tools/build-site-data.cjs` regenerates `search/` (512 token shards + `meta.json` + `keys.txt`, plus the title index `titles.json` + `t00…t63.json`; `titles` as argument rebuilds only that), `rel/` (256 files) and `s/<key>.html` (one per text) from `texts/`. The import workflow runs it after every import and commits the three folders. Never edit them by hand; never `git add` half of them.
- `foldBn()`, `searchTokens()`, `searchShard()` exist twice — in `app.js` and in the builder — and must stay identical, otherwise the client looks in the wrong shard.
- Library search (`setupLibrary`, `cfg.deep`): title matches first, then rows whose text key is in `DEEP.find(query)`; cards from body-only matches carry class `qcard-deep`. The reader highlights `?q=` terms (`markHits`).
- Share links point to `s/<key>.html`. **দুই রকম পাতা** (`tools/build-site-data.cjs`, `share` ধাপ):
  - **ল্যান্ডিং পাতা** — নিজের `<title>`, description, লেখার প্রথম ~৯০০ অক্ষর, `rel="canonical"` নিজের দিকে,
    `index,follow`, `Article` JSON-LD (headline/inLanguage/datePublished/publisher/isBasedOn)। গুগল/বিং এগুলোই পড়ে।
    পুরো লেখা ও সুবিধা পাঠকের পাতায় (`read.html`, noindex — তাই নকল কনটেন্ট নেই)।
  - **শেয়ার-স্টাব** — বাকি লেখার জন্য আগের মতো: og ট্যাগ + সাথে সাথে `read.html`-এ JS রিডাইরেক্ট।
  - কতটি ল্যান্ডিং পাতা: `SHARE_MAX` (ডিফল্ট **৩০০০**, নবীনতম আগে; `0` = সব ২৪ হাজার), অংশের দৈর্ঘ্য `SHARE_EXCERPT` (ডিফল্ট ৯০০)।
    এগুলো `.github/workflows/build-data.yml`-এ env দিয়ে বদলানো যায়। বড় রিপো এড়াতে ডিফল্ট সীমিত।
  - লেখার HTML সার্ভারে বসানোর আগে `clean()`-এ পরিষ্কার হয় (allow-list ট্যাগ, বাইরের লিংকে `nofollow`), তারপর
    পাঠ্য হিসেবেই বসে — তাই লেখায় থাকা HTML কখনো স্ক্রিপ্ট হয়ে চলে না।
  - লেখা আগেরটার সাথে হুবহু মিললে ফাইল আর লেখা হয় না (incremental), তাই প্রতিদিন চালালেও কমিট ছোট থাকে।
  - সাইটম্যাপ: `sitemap-articles-1.xml`, `-2.xml`… (২০ হাজার ঠিকানা প্রতি ফাইলে, কেবল ল্যান্ডিং পাতা),
    `robots.txt`-এ প্রতিটির `Sitemap:` লাইন স্বয়ংক্রিয়ভাবে যোগ/বাদ হয়। `sitemap.xml` আগের মতোই ১০টি পাতার।
  - share পাতায় canonical/og:url **নিজের দিকেই** থাকবে, `read.html`-এর দিকে নয় (নইলে ক্রলার জেনেরিক প্রিভিউ নেবে)।
- The old `topics.html` / `topic-*.html` hub and the home «বিষয় ধরে পড়ুন» strip were removed at the owner's request: no `tools/build-topics.cjs`, no `tools/topics.json`, no topic quick link. Do not reintroduce them.
- Site URL lives in `tools/site.json`; `tools/set-domain.cjs` rewrites it everywhere (see `domain-setup.md`).
- `tools/subset-fonts.py` (needs `pip install fonttools brotli`; no build step, the site stays static) rewrites `fonts/*.woff2` down to the characters the site actually uses — 242 KB → 119 KB. Keep `--layout-features=*` (or Bengali conjuncts break) and leave the Arabic naskh file alone. Re-run it only when the *fonts* change; new copy is covered because the subset keeps the whole Bengali block. Details in the «Font glyph subsetting» section below.
- Importer option `imgCheck:true` reports the HTTP status of every image inside stored texts (`texts/_report.json` → `imgCheck`). Run 33: 1,790 unique images, 1,762 OK, 28 dead.
- TikTok was removed on the owner's instruction; do not add it back.
- Owner's personal site: `LINKS.personal` in `app.js` (`https://ebrahim-ead.github.io/ead/`) feeds every `[data-link="personal"]` element — the footer line `.copy-by` on every page («পরিচালনায়: Ebrahim Ead») and the `.about-owner` block on `about.html`. It is an external link by the owner's request (opens in a new tab); the rule that content cards stay on the site is unchanged. `.copy` is a flex row with two children, so keep the copyright text wrapped in its own `<span>`.
- Owner console on a phone (`admin.html`): the rail is an off-canvas drawer below 900px and `.ad-shell` is `position:relative;z-index:2`, so the rail's `z-index:30` is trapped inside that stacking context — put the scrim inside `.ad-shell` (not on `<body>`), or it covers the drawer and swallows every tap. The rail's entrance animation (`body.admin-unlocked .ad-rail`) sets `transform:none`, which beats the drawer's `translateX`, so it lives inside `@media(min-width:901px)`. The phone grid rule must repeat the signed-in selector (`html[data-admin-auth="in"] .ad-shell`) or the 264px desktop rule wins. `tools/check-console-browser.cjs` (CI: `responsive-browser`) drives all of this at 320–1440px.
- Main menu: 11 links, including `quran.html` and `hadith.html` immediately after home. Use the same header on all root pages, including both scripture readers. On desktop the full-width header uses compact spacing; through 1559px the Facebook label is icon-only, and the logo is smaller at 1100–1179px. Below 1100px the links use the existing mobile menu. After changes, run `tools/check-responsive-browser.cjs` to measure links at 1100–1920px with both Hind Siliguri and fallback fonts. `tools/page-template.cjs` takes its shared header from `questions.html`.
- Quran and Hadith readers: `quran.html` and `hadith.html` use the site's header and the same `#footer` as `index.html`, `style.css`, and a matching `scripture-style.css` palette. Keep the footer synchronized; backup/import and source credits remain available just above it. `scripture-shell.js` handles their mobile menu, footer year/logo and the shared `dawahx-theme` preference; do not revert to the separate reader theme key. Their reader app, data files and relative hash routes remain in `scripture-*`; `tools/check-scripture-reader.cjs` and `tools/check-scripture-responsive.cjs` exercise them.
- Quran English translation: Pickthall (1930), 114 lazy `scripture-en-N.js` shards and a `scripture-en-translation.js` full bundle, loaded only on an English-text search, from the pinned, credited quran-json snapshot. `tools/build-quran-english.py` validates its exact source checksum and verse alignment; `tests/scripture-data.cjs` verifies all 6,236 strings and the search bundle against the snapshot. Keep attribution and CC BY-SA collection license in `scripture-credits.md`. English display is independently toggled and saved; previously fetched surahs and the search bundle can be cached offline. Failed Quran search indexes must show a partial-search notice and offer retry rather than claim no results; asynchronous index loads redraw the latest query.
- Homepage Quran and Hadith cards (`.home-scripture`) must remain visible despite the old page-isolation CSS selector. The optional resume link uses only `dawahx-quran:last` from local browser storage and is hidden when no valid reference is available.
- Top clock bar is Bengali («বাংলাদেশ সময়», Bengali weekday/month, Latin digits like the rest of the site, day part রাত/ভোর/সকাল/দুপুর/বিকাল/সন্ধ্যা instead of AM/PM); the logic is in `effects.js`.
- Offline support: `sw.js` (registered at the end of `app.js`). Strategy, per file kind (2026-12): **pages are served from the cache at once and refreshed behind the reader** (stale-while-revalidate) — a page the reader has opened before, or that `app.js` prefetched while the pointer sat on its link, opens on the click without waiting for the network, and the fresh copy replaces it before the next visit. **Every other own-origin file (CSS, JS, pictures, JSON) is still revalidated on each load** — the browser asks `If-None-Match`/`If-Modified-Since`, GitHub Pages answers 304, and no file is downloaded twice — so a deploy is visible without cache-busting. A new `VERSION` re-downloads the whole shell at install, so a cached page is never older than the release it was installed with. It precaches the page shell, keeps read texts (`texts/`, `rel/`) in their own cache (300 entries) and other same-origin files in another (120), and caches Google Fonts. Do not switch it to cache-first for HTML/JS/CSS. Bump `VERSION` in `sw.js` when the precache list changes. A new top-level page should be added to `PRECACHE`.
- Library status line and pager total both come from the real row count (`rows.length`); the manifest `count` values in `app.js` are only used for the page estimate before a part is loaded and must equal the number of rows in each `*-catalog-part-NN.js`.
- The footer e-mail subscribe box was removed on the owner's instruction (2026-11); two follow buttons (`.follow`) replace it. `SUBSCRIBE_ACTION` no longer exists.

### Second pass (same request, 2026-12): staleness and the last repeated requests

- **A cached page now goes stale after an hour** (`PAGE_FRESH` in `sw.js`, matching
  the pages' `Cache-Control`). Before, a page held in `dawahx-pages` was served
  forever, so a phone could run yesterday's HTML against today's stylesheet — which
  looks like "slow" and "broken" in the same way. Inside the hour the cached copy is
  still instant; outside it the network answers first and the cache is the offline
  fallback. The timestamp rides on the **cached copy only** (`x-dawahx-cached`), so
  the response a reader gets is always the network's own; a copy with no readable
  timestamp counts as fresh, because a missing header must never mean "network" on
  a phone with no signal. `tests/smoothness-2026-12.cjs` runs the worker in a bare
  context and asserts all three cases; `tests/sw-instant-navigation.cjs` still holds
  the at-once answer.
- **`live.js` stopped fighting the cache**: it asked for `live.json?t=<now>` with
  `no-store`, so every visit re-downloaded a 277-byte file the browser could have
  kept for a minute. It now asks for `live.json` with `no-cache`, and the service
  worker still goes to the network for it (a cached "live" badge is worse than none).
- **Owner videos in bulk**: `place()` splices each owner-added video into the
  13,898-row list (~135 ms for 50). Above 24 rows the gallery sorts once instead;
  `tests/video-date-order.cjs` proves both paths give the same order for 60 rows.
- **Freshness of a service-worker page is not the same as freshness of a file.**
  When adding a rule here, check which cache it lives in: the shell (installed, a new
  `VERSION` replaces it), pages/assets (network-first, `stale-while-revalidate`), or
  texts (same, smaller limit).

### Third pass (same request, 2026-12): the owner's console itself

The complaint was «প্রশ্ন পাঠালে পরে ঠিক মতো আসছে না», «পরামর্শ পাঠালে পরে ঠিক মতো
আসছে না», «বহুত টাইম নিচ্ছে» and a literal «৩০ সেকেন্ড অপেক্ষা করতে বলছে». Four
independent faults, all inside `/owner/dashboard`:

- **The summary read every list from one database.** `questions` lives in
  `dawahx_questions` and `submissions` in `dawahx_writings`; the dashboard asked the
  comments database for both. D1 answers «no such table», `rows()` turns that into an
  empty list, and the owner was told «এখনো কিছু নেই» about a question that was stored
  and already public. Every list, count, week bar and backup table now names the
  binding that owns it (`questionsDb()` / `writingsDb()`), and a deployment missing one
  of them answers that section empty instead of failing the dashboard. **Never build a
  D1 test double that answers every table from one binding** — that fake is what let
  this live; `tests/owner-dashboard.cjs` now models the real three databases and
  throws «no such table» for the rest.
- **One dashboard load spent four limiter tokens.** The summary calls
  `reviewQuestions`, `reviewOwnArticles` and `reviewSuggestions` internally, and each of
  those checked `ADMIN_LIMITER` again — ten-a-minute shared by every owner route, so a
  sign-in plus a reload was already a 429. `ai-worker/internal-call.mjs` marks a
  Request the Worker built itself (a module-level `WeakSet`, so no header or body field
  can forge it) and `limitUnlessInternal()` skips that one check for it. A browser's
  request still pays its own token; the password is still checked by the inner route.
  `ADMIN_LIMITER` is 20/60 now (both `wrangler.toml` files, mirrored by `PER_MINUTE` in
  `admin-queue.js`), which is one ordinary evening of work with room to spare.
- **The console could not read `Retry-After`.** A cross-origin page sees only
  CORS-safelisted headers, so the real value was dropped and `admin-queue.js` guessed
  its own 30 seconds — the number the owner saw. `json()` and `preflight()` in
  `feedback-common.mjs` and `corsHeaders()` in `worker.mjs` now send
  `Access-Control-Expose-Headers: Retry-After`; the fallback guess is the whole window
  (60 s) so a wrong guess can never be too short.
- **A cold isolate replayed the whole schema.** `ensureTables` ran 33 DDL statements one
  D1 round trip at a time, and its only memory was a `WeakSet` that dies with the
  isolate. It now reads one row from `schema_migrations` first; a database that already
  carries the fingerprint (`STAMP_ID = 'ensure-tables-…'`) is ready after that single
  read, and an unmigrated or changed list still runs in full and writes the marker
  afterwards. Edit any statement in `STATEMENTS` and change `STAMP_ID` with it, or a
  deployed database is considered migrated when it is not.

Two smaller things went with it: the pending queues stay oldest-first but every other
filter now lists **newest first** (a question sent a minute ago used to sit at the
bottom of 200 rows with no «আরও দেখুন» to reach it), and clicking the filter tab that is
already on screen no longer spends a request. `tests/admin-panel-repair.cjs` holds all
of it.

## Smoothness: what was actually slow, and what each fix promises (2026-12)

The owner's report: «এটা অনেক ল্যাগ করছে। ওয়েবসাইট যেন স্মুথ ভাবে চলে।» Nothing here
changes how the site looks; every item removes work the browser was repeating.
`node tests/smoothness-2026-12.cjs` pins all of it (run it with `SMOOTH_BENCH=1` to
print the classifier's timing).

**The video page was frozen for about a second**

`youtube-gallery.js` classified all 13,898 titles by running **19 unicode regular
expressions** over each one — measured at ~800 ms of blocked main thread, on top of
parsing the 3.7 MB catalogue. A topic word can only match at a word boundary, so
the title is now split into words once and each topic is a `Set` lookup plus the
same Bengali endings (`ের, র, ে …`) stripped from the word, with prefix rules
(«নামাজ*») still matching by prefix. Same output, **1.7 ms**: the test proves it by
running the old regexes and the new code over every published title and diffing
the topics per video (`different rows: 0`). If you add a topic ending, add it to
`VT_SUFFIXES` — the regex version is gone, so there is nothing to keep in step.

**The first visit was a 5.5 MB download**

`sw.js` precached 110 files — including the 1.3 MB Quran text, the 440 KB hadith
index, 108 surah shards and the reader bundle — during the very first visit, while
the home page was still fetching its own picture. The list is now generated by
`tools/build-sw-precache.cjs` (2.4 MB → 3.0 MB with the console): the shared pages,
the shared CSS/JS, the small data the home page reads, and the owner console (which
is offline-first on purpose; a cached page costs a reader nothing until it is
opened). **`quran.html` and `hadith.html` are deliberately not precached** — each
pulls ~3 MB of scripture data, so it is cached at run time on its own first open and
works offline from the second visit. `tools/check-site.cjs` enforces both halves
(every other page must be in the shell; the readers must not be), and
`tools/build-sw-precache.cjs` bumps `VERSION` so a new list ships with a new cache.

**Scrolling did bookkeeping on every frame**

- `read.html` re-read the whole article's text and wrote `localStorage` on every
  scrolled frame; `features.js` did the same to compute reading progress. Both now
  run once the scroll settles (400/350 ms) and on `pagehide`, so nothing is lost.
- The «উপরে যান» ring rewrote a custom property that a masked conic gradient
  repaints — every scrolled pixel. It now moves in 1% steps, the button's
  visibility class is written only when it flips, and the header's `is-away` class
  the same — re-adding a class every frame restarts its transition.
- `.hero` no longer transitions `background-position` under the pointer, and the
  hidden `.cursor-light` layer has no pointer handler at all: a mouse move now
  writes nothing.
- Card tilt is written once per animation frame with real values only, instead of a
  forced `getBoundingClientRect` and up to four style writes per pointer event.
- `content-visibility:auto` now covers the long card rows and the footer with a
  **real** size hint (`auto 900px` for the footer, `auto 180px` per card) — the old
  `600px` placeholder made the page jump as each block was measured. Reduced motion
  turns the skipping off.
- Both clocks (`effects.js`, `scripture-app.js`) stop while the tab is hidden, and
  the reader builds one `Intl.DateTimeFormat` instead of one per second.

**First paint competes with nothing**

`assistant.js` (the floating AI button and its 61 KB logo) is attached after `load`
on `requestIdleCallback` instead of during the same window as the hero picture. The
`effects.js` `<link rel="preload">` was a second reference to an already-deferred
script and is gone from all 236 pages (`tests/menu-polish.cjs` explains why the
other two preloads stay).

## The owner's second bug list: floating buttons, forms, search and reveal (2026-12)

Eleven findings, all fixed, each pinned in `tests/reader-polish-2026-12.cjs`.

**Floating buttons never sit on a line of text**

- The bottom strip of every page now belongs to the three fixed controls: the AI
  button (left), the chat bubble and back-to-top (right). `footer#footer` ends above
  them — `padding-bottom:140px`, `136px` on phones — measured from the buttons' real
  geometry (back-to-top: `20+68` from the bottom, 48px tall). That clears «পরিচালনায়:»,
  «All rights reserved.», «পরামর্শ লিখুন» and the footer's own copy at 375, 742 and
  1280px; the rights line also keeps `padding-right:62px` at every width, not only
  on phones (a laptop footer used to put it under the widget).
- `assistant.css`: the chat panel is inset 8px from both edges below 700px and is
  capped at `min(70dvh, calc(100dvh - 118px))`, so it starts below the header instead
  of covering it. The textarea hands its focus ring to its frame
  (`.dxa-form:focus-within` draws it, `.dxa-form textarea:focus-visible` suppresses the
  second), so one ring, not two. `body.dxa-open` tucks the button under the open panel.
  **Rule:** a later block in this file wins — the phone trigger size rules live at the
  end, after the base `@media(max-width:480px)` block, so they always apply.

**The ask form is a form**

`ask.html`'s fields now live in `<form id="ask-form" novalidate>`, and the button is
`type="submit"`. `app.js` handles the form's **submit** event (one handler, always
`preventDefault`, then `send()`), with the old click handler kept only as the fallback
for a cached page without the form. Enter now submits; the send behaviour is unchanged.

**Search panel**

- The count is `stats.json`'s real number or nothing — the old `20005` guess showed
  «২০,০০৫» and then swapped to «২৪,২০৭» in front of the reader. If the panel is already
  open when the number arrives, only that line is repainted.
- Popular topics no longer repeat a recent search: chips are de-duplicated with the same
  `foldBn` fold the search itself uses.

**Quran surah list filters as you type**

`#surahFind` in `.surah-controls` filters the 114 cards on every keystroke
(Bengali/English/Arabic name or number, Bengali marks folded so «ফাতিহা» matches),
repaints only `#surahGrid` (focus is never lost), shows an explicit empty state, and
carries a clear button.

**No blank flash while a reveal settles**

`effects.js` gained `revealSoon()`: anything within one screen of the viewport is
shown before it scrolls in. It runs at DOM-ready, after `document.fonts.ready`, on
`load` and in idle time, and does nothing under «চলাচল কম». This is a safety net on top
of the IntersectionObserver, not a replacement — the transition itself is unchanged,
so no new motion.

**Small fixes**

- `search-all.html` selects: `-moz-appearance:none` joins `-webkit-appearance:none`, and a
  duplicate `value="all"` option («সব প্রশ্নোত্তর») is gone — one real choice per value.
  The «যে বিভাগে খুঁজবেন» legend is floated to its own line with margin, so on a phone it
  no longer touches the search field.
- Long channel names in `videos.html` chips are ellipsised with `title` + `aria-label`
  carrying the full name, instead of a hard clip.
- The books builder writes a static `<h1>` («বইয়ের সংগ্রহ», «বইয়ের পাঠক») instead of an
  empty/placeholder one, so the heading exists before the script runs.
- **Every external link opens a new tab.** The social/profile links were `target="_self"`
  while other external links were `_blank`; a reader who tapped Facebook lost the page.
  All 240 pages now use `target="_blank" rel="noopener noreferrer"` for external links
  (`tests/home-ai-link.cjs` was generalised to accept attributes in any order).

**Checked and deliberately left alone:** `admin.html` keeps its scripts without `defer`
(one self-contained screen, everything already precached). The `_self`/`_blank` change
touches generated pages too, so re-running the builders keeps the new attribute — they
only rewrite their own sections.

## Instant section clicks and the whole-site bug sweep (2026-12)

The owner: «ওয়েবসাইটের রেসপন্সগুলো একটু ফাস্ট করো। কোনো বাটনে ক্লিক করলে যেন সাথে সাথে ওই পেজে চলে যায়। আর সম্পূর্ণ ওয়েবসাইট চেক দাও, কোনো বাগ আছে কি না।»

**Speed (three levers, no motion added, no font changed)**

- **`sw.js` `VERSION` v157 — pages are stale-while-revalidate.** The fetch handler answered every page from the network first, so a click waited for a round trip. Now a navigation is answered from `PAGES`/`SHELL` at once and the network copy is fetched behind it (`event.waitUntil`), which is what a prefetched page needs to pay off. Assets stay network-first: they are small, must match the markup, and a 304 makes the check free. `tests/sw-instant-navigation.cjs` pins all four states: unseen page → network, seen page online → cache then refresh, refreshed copy → served next visit, offline unknown page → the offline screen. The refreshed copy must win over the install-time shell — `fromCache` reads `PAGES` before `SHELL` for exactly this reason.
- **`app.js` prefetches the page under the pointer (and keyboard focus).** `pointerover`/`pointerdown`/`focusin` on plain same-site `.html` links, after `load`, one fetch per page, `priority:'low'`. It refuses: another origin, the current page, in-page anchors, query strings, downloads, and `admin.html`/`cms.html`. It does nothing at all when `navigator.connection` reports `saveData` or `2g`/`3g`. `tests/nav-prefetch.cjs` drives every rule with jsdom.
- **No render-blocking script is left.** Seven pages loaded scripts without `defer` (books `islamic-books-catalog.js` 372 KB + `islamic-books.js` on three pages, `youtube-gallery.js` on videos, `quote-card.js` + `comments.js` on read, `scripture-fflate.js` + `unified-search.js` + the catalogue on search-all). Those scripts froze the first paint of every visit. The generators (`tools/build-islamic-books.cjs`, `tools/build-unified-page.cjs`) now emit `defer` — pages are generated, so fixing a page alone would be undone at the next build. `tests/page-scripts-deferred.cjs` walks all 240 pages plus both generators.

**Bugs found by the sweep and fixed**

- `assistant-share.html` drew its three footer social icons with `<use href="#fb|#yt|#wa">`, but the page carried no `<symbol>` sheet, so all three were blank. The icons are now defined on the page; `tests/footer-icons-present.cjs` checks every `<use>` on all 244 pages and 24 207 articles.
- `tools/build-islamic-books.cjs` rewrote `<a href="islamic-books.html">ইসলামিক বই</a>` to mark the current page. The bar entry is «বই» since the menu rework, so that replace landed on the **footer** link and dropped «ইসলামিক বই» from the footer of all three books pages on every rebuild. The builder no longer touches the header or footer — `tools/build-menu.cjs` owns the bar. `tests/books-builder-header.cjs` pins the three pages' bar and footer.
- `youtube-gallery.js` derived its data base from `document.currentScript?.src||location.href`. Deferring the file makes `currentScript` null, so `youtube-videos.json`/`cross-links.json` would have been resolved beside the page — correct only by luck on a root page, broken on any nested one. It now finds its own `<script>` tag first (the same guard `app.js`/`live.js` already had), and `tests/page-scripts-deferred.cjs` checks it.

**Checked and deliberately not changed:** `read.html` has no canonical because it is `noindex` (same as `saved.html`) and not in the sitemap; `admin.html` keeps its scripts without `defer` (one self-contained screen, all scripts already precached, no content to paint first); the remaining duplicate CSS declarations are later overrides in the cascade, read in order; `fonts-arabic.css` (loaded late by `effects.js`) and the Google-Fonts branch in `sw.js` are vestigial (the fonts are self-hosted) but harmless. Full sweep: 244 pages parsed in jsdom with no page errors, no local 404s, no broken links or dead fragments, no duplicate ids, no missing assets, no `#menu` out of sync.

## স্বয়ংক্রিয়তা, ফিড ও পরীক্ষা (২০২৬-১১)

- **`.github/workflows/build-data.yml`** — `texts/**` বা দুই টুল বদলালে (এবং প্রতিদিন একবার) চলে:
  `node tools/build-site-data.cjs share` → `s/` + `sitemap-articles-*.xml` + `robots.txt`, তারপর
  `node tools/build-feed.cjs` → `feed.xml`. কমিটে `[skip ci]` থাকে, তাই নিজের কমিট আবার রান শুরু করে না।
  হাতে চালাতে Actions → **Build site data** → Run workflow (`share_max` ইনপুট দিয়ে কতটি ল্যান্ডিং পাতা)।
- **`feed.xml`** — RSS 2.0: নতুন ৪০টি লেখা ও ভিডিও (`tools/build-feed.cjs`, `FEED_N` দিয়ে সংখ্যা)। তারিখ
  বাংলা লেখা থেকে ISO-তে ভাঙা হয়; ভাঙা না গেলে আইটেম থাকে, শুধু `pubDate` বাদ যায়। প্রতিটি পাতার `<head>`-এ
  `rel="alternate" type="application/rss+xml"` আছে — ফিড রিডার নিজেই খুঁজে পায়।
- **`tools/check-site.cjs` + `.github/workflows/check-site.yml`** — প্রতিটি push/PR-এ চলে, সমস্যা থাকলে
  রান ফেল করে: ভাঙা ভেতরের লিংক/ছবি, `<h1>` সংখ্যা, ডুপ্লিকেট `id`, একই `<title>`, `data-page` ↔ section,
  `sw.js`-এর PRECACHE-এ পাতা বাদ (নতুন পাতা যোগ করলে এখানেই ধরা পড়বে), প্রি-ক্যাশের মৃত ফাইল, সাইটম্যাপ/robots-এর
  মৃত ঠিকানা, JSON ভাঙা, ক্যাটালগের `count` ↔ সারির সংখ্যা, `feed.xml`-এর গঠন, `s/` নমুনা পাতা।
- **দিন/রাত মোড** নিজে থেকেই ফোন/কম্পিউটারের সেটিং মানে (`prefers-color-scheme`), যদি পাঠক নিজে বেছে না নেন।
  পছন্দ `localStorage['dawahx-theme']`-এ থাকে; সেটি থাকলে সিস্টেম সেটিং আর কিছু বদলায় না।
  প্রতিটি পাতার pre-paint স্ক্রিপ্ট (head-এ) একই নিয়ম মানে — বদলালে **সব ১৩টি পাতায়** বদলাতে হবে।
- **`manifest.webmanifest`** — `id`, `categories`, আর ৪টি `shortcuts` (প্রশ্নোত্তর · ফতোয়া · ভিডিও · প্রশ্ন করুন)।
- **পরিসংখ্যান (ঐচ্ছিক)** — `app.js`-এর `ANALYTICS={provider:"goatcounter",code:""}`; `code` খালি থাকলে
  **কোনো বাইরের স্ক্রিপ্টই লোড হয় না**। কোড বসালে GoatCounter (কুকি ছাড়া) চালু হয় এবং সাইট-সার্চে ফল না পেলে
  `search-none/<শব্দ>` ইভেন্ট জমা হয় — কোন বিষয়ে লেখা দরকার তা বোঝা যায়। `window.dawahxTrack(path)` দিয়ে অন্যত্রও পাঠানো যায়।
- **প্রশ্নফর্মের সুরক্ষা** — `ASK_ACTION` এখন টুকরো জোড়া করে তৈরি (স্ক্র্যাপার যেন ইমেইল সহজে না পায়), সাথে
  লুকানো `#ab` হানিপট ও **১.৫ সেকেন্ডের সময়-ফাঁদ**: বট ধরা পড়লে পাঠককে আগের মতোই «ধন্যবাদ» দেখানো হয়, কিছু পাঠানো হয় না।
  `netlify.toml`-এ নিরাপত্তা-হেডার (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`);
  GitHub Pages সেগুলো দেয় না বলে পাতায় `<meta name="referrer" content="strict-origin-when-cross-origin">` আছে।
- **পড়ার জায়গা** — `read.html` প্রতি ৯০০ms-এ `localStorage['dawahx-readpos']`-এ জায়গা লেখে (৩০ দিন); ফিরে এলে
  «যেখানে ছিলেন সেখানে যান ↓» বোতাম দেখায়। কোনো সার্ভারে যায় না।

## List paging (questions.html / fatwa.html)
- The lists are paged, 20 cards a page (`LIBRARY_PAGE_SIZE`). The bar `#qpager` / `#fpager` is filled by `setupLibrary` in `app.js`: previous, "page x / y", a number box, Go, next. The "আরও দেখুন" button left inside the bar in the HTML is only a fallback for a browser still holding the old cached `app.js`; the new script overwrites it.
- Category, search text and page live in the address (`?c=`, `?s=`, `?p=`) and in `sessionStorage` (`dawahx-list-q` / `dawahx-list-f`); the back link of the reader uses the stored value.
- Row order must stay fixed (curated rows first, then the parts in manifest order), otherwise a page number would show different cards from one visit to the next.
- Do not reset the number box on `blur`: pressing Go blurs the box before the click arrives.
- The large Dhaka clock card on the home page was removed on the owner's instruction (2026-11-16). The small date/time line at the top of every page stays.

## Smarter + professional pass (2026-11-17)

- **`robots.txt`** (root) allows everything and points at `sitemap.xml`. It is a plain static file; keep it next to `sitemap.xml`.
- **`sitemap.xml`**: 10 URLs (the 9 main pages plus `policy.html`), `<lastmod>` bumped when a page changes. `read.html`, `saved.html`, `404.html` and `s/*.html` are `noindex` and must stay out of it.
- **`stats.json`** = `{texts,fatwas,articles,questions,videos,updated}` — the single source for every count shown in the UI. Generate it with `node tools/build-stats.cjs` (reads `search/meta.json`, the `*-catalog-part-*.js` chunks, `youtube-videos.json`).
  - `tools/update-videos.cjs` rewrites only the `videos` field after it adds videos, so the workflow commits `stats.json` together with the list.
  - `.github/workflows/import-texts.yml` runs `build-stats` after `build-site-data` and commits `stats.json`.
  - The home page strip (`.home-stats` → `ul.stat-strip`) is filled by a block at the end of `app.js`: it fetches `stats.json` and replaces each `[data-stat]` number. The HTML numbers are only a fallback for no-JS/SEO — never hand-edit them into a new truth.
- **JSON-LD**: `index.html` carries the full `@graph` (WebSite + Organization). The other pages (about, services, questions, fatwa, videos, ask, contact, topics) carry a compact `WebSite` block inserted before `</head>`. Keep one `application/ld+json` block per page; `node -e` parse check is enough to validate.
- **Reader tools** (`read.html`, block in `app.js` guarded by `#read-tools`):
  - `A−` / `A+` set `--read-scale` on `<article id="read">` (0.85–1.4, stored in `localStorage` `dawahx-read-scale`); `.article-body` font-size is `calc(17px * var(--read-scale))` and `calc(16.5px * …)` under 560 px.
  - **সংরক্ষণ করুন** stores `{k,t,c,d,f}` in `localStorage` `dawahx-saved` (max 200). Only text pages (`k` = 14 hex) can be saved; the button is disabled on video pages.
  - `saved.html` lists them (its own inline script, same storage key), with remove / clear-all and an empty state. It is `noindex` and linked from the footer quick links of the 10 main pages and from the reader toolbar.
  - `প্রিন্ট / PDF` calls `window.print()`; `@media print` in `style.css` hides the chrome and turns the article to black-on-white (12 pt), hiding the video frame.
- **New video badge**: `youtube-gallery.js` adds `.video-new` («নতুন») when `publishedAt` is inside `NEW_DAYS` (**3** days; a timestamp up to 24 h in the future also counts, for premieres). Videos without `publishedAt` never get the badge.
- **Service worker**: `VERSION` is `v14`; `PRECACHE` holds every top-level page (including `policy.html`, `saved.html` and `404.html`) plus `stats.json`. Bump `VERSION` whenever that list changes. `netlify.toml` sends `Cache-Control: public, max-age=0, must-revalidate` for `/sw.js`.
- **Library summary list (historical — the panel is gone, see 2026-12 below)**: `.library-summary` sat under the heading of `#questions` / `#fatwa` as **one wrapping row of round pills** (`display:flex;flex-wrap:wrap;gap:8px`, `.library-stat{border-radius:999px}`). It was briefly turned into a vertical list on 2026-11-17 and the owner asked for the original layout back the same day — keep the pills, do not stack them.
- **Stale file removed**: `catalog-counts.json` was outdated (its `fatwas_unique` was 12,796 against 19,025 references) and nothing reads it; deleted. The page numbers on `fatwa.html` / `questions.html` are the “unique references” metric (12,780 + 5,853 = 18,633; 911 Q&A rows) and are kept as they were — do not “fix” them from a raw catalogue row count (18,631 / 911 rows), the two metrics differ.

## Full-site audit + live motion pass (2026-11-17)

Audited 12 pages × 9 viewports (320/360/390/412/768/1024/1280/1440/1920) plus interactions (menu, lightbox, library search/chips/pager, ask form, reveal, back-to-top) and 4× CPU-throttled performance. Result: no console errors, no horizontal overflow, CLS 0, DCL < 1 s. Two real defects were found and fixed, and a set of compositor-friendly animations was added.

**Fixed**
- Ask-form honeypot `#abot` sat at `left:-9999px`. It is now a clipped `span` (`clip-path:inset(50%)`) with a 1×1, `opacity:0`, `pointer-events:none` input — same anti-bot effect, no off-screen geometry.
- Inline links inside `.qnote`, `.saved-empty` and the breadcrumbs were 21–25 px tall on phones. Under 560 px they are now ≥ 32 px (WCAG 2.5.8 wants 24 px).

**New motion (all transform/opacity, all disabled under `prefers-reduced-motion: reduce`)**
- **Smart header** (`effects.js`): while scrolling down the header slides away (`header.top.is-away`), and any upward movement brings it back. It never hides when `body.menu-open`, when `scrollY < 140`, or when focus is inside the header (`focusin`). Deltas are accumulated, so slow trackpad scrolling works too.
- **Scroll ring** on `.back-to-top`: `--pct` (0–100) is written by the existing `updateProgress()`; CSS paints a masked `conic-gradient` ring.
- **Stat count-up** (`app.js`): home strip numbers animate from 0 to the `stats.json` value over ~1 s with an ease-out; values < 20 and reduced-motion users are set directly.
- **Thumbnail shimmer + fade** (`youtube-gallery.js`): `render()` sets `#video-grid[data-fade="1"]`; the CSS then shows a shimmer and fades each `<img>` in when it gains `.is-loaded`. Static (no-JS) cards in `videos.html` are unaffected because the attribute is only set by JS.
- **Live ring on the «নতুন» badge** (`.video-new::after`, `@keyframes newRing`).
- **Live sheen** on the hero primary button (`.hero .btn.fill::after`, `@keyframes liveSheen`, every 7.5 s).
- **Touch press feedback** under `@media (hover:none)`.
- **Scroll-driven card rise** using `animation-timeline: view()` behind `@supports`, for `.discover-card`, `.library-link`, `.saved-row`; range `entry 4% → entry 62%` so a card is fully opaque as soon as it is in view (and stays opaque while being read).

**Do not** re-add `left:-9999px` hiding, put the library summary back on one line, or animate `box-shadow`/`filter` for the badge ring — the ring is a scaled pseudo-element for exactly that reason.

- **No play-button overlay on video cards** (owner's instruction, 2026-11-17): the red circular `.play-button` was removed from `youtube-gallery.js`, from the 20 static cards in `videos.html`, and its CSS rules were deleted. The whole `.video-preview` thumbnail is the play target and its `aria-label` already says the video plays on the page; clicking still opens the lightbox. Do not re-add the circle.

## Site-wide search, listen button, Hijri date, 404 search (2026-11-17)

**Site-wide search palette** (`app.js`, `const DXP`)
- Two triggers, because the desktop header has no free width: `#dxp-open` sits in `header.top .acts` and is shown at ≤900 px (the desktop menu is hidden there, so there is room); `#dxp-open-bar` is absolutely positioned in `.site-clockbar` and shown at ≥901 px. Neither adds width to the header. Both open `dialog#dxp` with `showModal()`.
- Keyboard: `Ctrl/⌘+K` toggles, `/` opens when no field is focused, `Esc` closes, `↑`/`↓` move the active result, `Enter` opens it.
- Data: **title index only** — `search/titles.json` + `search/tNN.json` (`SUGGEST.tshard`), ids decoded with `DEEP.ids`, titles resolved through `rel/NN.json` (`SUGGEST.rel`). Ranking is the rarity-weighted share of matched terms over the matched/all-terms weights (`log(N/(1+set))`), terms built from `searchTokens` + `searchAlts` minus `DEEP.stop` / `ASK_SKIP`. No full-text scan happens here; that is the questions page's job.
- `DEEP.stop` is only filled by `DEEP.init()` (called from `SUGGEST.init()`), so **`await SUGGEST.init()` must come before `terms()`** — otherwise the palette shows “সার্চের তথ্য আনা যায়নি”.
- `#dxp-all` → `questions.html?s=<query>` (the library search restores `?s=`), shown only when there are title results. The “no result” state says there was no match *in the titles* and links to the full-text search — keep that wording honest.
- The empty state prints the text count from `stats.json` via `DXP.total()` (fallback 20,005).

**«পড়ে শুনুন»** (`read.html` + the block after the reader section in `app.js`)
- Uses the browser's own `speechSynthesis` with a `bn*` voice — no server, no audio files. The text is `#read-title` + `#read-body` innerText, split at sentence boundaries into ≤170-character chunks and spoken in order (`onend` → next, 70 ms gap).
- `#read-listen` (`aria-pressed`) toggles speak/stop, `#read-listen-label` flips between «পড়ে শুনুন» and «শোনা থামান». No speech synthesis at all → the button removes itself; speech synthesis but no Bengali voice → `#read-listen-note` explains how to add one.

**Hijri date** (`effects.js`, clock block)
- `.site-clock-hijri` (`#site-hijri`) is injected into `.site-clock-inner` on every page from `Intl.DateTimeFormat('bn-BD-u-nu-latn',{calendar:'islamic-umalqura',timeZone:'Asia/Dhaka'})`, era dropped, «… হিজরি». Its `title` says the date is calculated, because local moon sighting can differ by a day — never present it as an official announcement.
- The `•` in front is CSS (`::before`), so the JS never handles the separator.

**404 page** — still self-contained (own `<style>` + script, no site CSS/JS). It now has `form[data-search]` (`name="s"`) whose `action` the inline script points at `<root>questions.html`, so a visitor who mistyped a URL can search instead of leaving. Keep it dependency-free.

**Header width (measured)** — logo + `#menu` + `.acts` is wider than `.wrap` between about 1180 and 1560 px, which pushed the Facebook pill partly off-screen (83 px overflow at 1280). `.fbp span` is now hidden in that band (as it already was ≤1179) and 1180–1279 also gets `#menu a{padding:7px 4px}`. After that: 0 px horizontal overflow at 1180 / 1280 / 1366 / 1440 / 1600 / 1920. **Do not add anything else to the header without re-measuring those widths** — that is why the search trigger lives in the clock bar on desktop.

## Reading comfort, native share, tablet nav (2026-11-17, PR #22)

**«কাগজে পড়ুন» — paper reading mode (`read.html` only)**
- Toggle `#read-paper` sits in `.read-tools` (left of A−/A+ neighbours, after the size group). It sets `document.documentElement.dataset.paper="1"` and stores `dawahx-read-paper`; an inline script immediately after `<meta charset>` in `read.html` applies it **before first paint**, so the choice never flashes. The attribute name and the storage key must stay in sync.
- Every paper rule is scoped to `html[data-paper="1"] #read …`: the article band becomes `#f7f3ea`, `--text/--muted/--line/--gold2/--card` are re-declared on `#read`, and the hardcoded light colours (`#fff`, `#dfe6f0`, `rgba(255,255,255,.04)`) are overridden for headings, quotes, source boxes, share row, related cards and the tools bar.
- Header, clock bar and footer stay dark on purpose: the wordmark (`logo.webp`) is white on transparent, so a light chrome would erase the brand.
- Nothing outside `#read` may react to `data-paper`, and `@media print` still wins (it forces black-on-white).

**Reading time** — `#read-meta` gains a `.read-time` span («≈ N মিনিট») once `#read-body` holds ≥200 characters (one `MutationObserver` on the body plus two timers as a fallback). Rate: 140 words/minute (Bengali reads slower than English; ~6,100 words → «≈ 44 মিনিট»).

**Resume where you left off** — scroll fraction per text key is stored in `dawahx-pos` (`{key:{p,t}}`, max 60 entries, written at most once per animation frame and on `pagehide`). On returning to the same text, `.resume-bar` («আগেরবার যেখানে ছিলেন (N%) — সেখানে যান ↓») is inserted after `.crumbs`. It never scrolls on its own, has a dismiss `×`, and expires after 60 days.

**Native share** — when `navigator.share` exists, `shareLinks()` appends `#read-native` («শেয়ার…») to `.article-share`; it shares the title plus the same `s/<key>.html` URL the copy button uses. Browsers without it simply never get the button.

**Recent searches** — the palette keeps the last 5 successful queries in `dawahx-recent` and renders them as `.dxp-chip-recent` above the popular topics in the empty state (only when there are any).

**Tablet nav breakpoint is now 1099/1100 px** (it was 900/901).
- Reason: at 901–1024 the nine nav links need ~774 px while the header leaves them ~600 px, so the page scrolled sideways on tablets (28 px at 1024, 92 px at 960).
- ≤1099: burger menu (`.burger`, `#menu` dropdown, `matchMedia('(max-width:1099px)')` in `effects.js`), search trigger `#dxp-open` in `.acts`. (The `.fbp span` rule is gone — the Facebook chip itself was removed from the bar in 2026-12; see the menu notes below.)
- ≥1100: desktop nav; `@media(min-width:1100px) and (max-width:1179px){#menu a{font-size:14px;padding:7px 4px}}` and `@media(min-width:1180px) and (max-width:1279px){#menu a{padding:7px 4px}}`, `.fbp span` hidden ≤1279, search trigger `#dxp-open-bar` in the clock bar.
- Measured with the real webfont: **0 px horizontal overflow at 768 / 901 / 960 / 1000 / 1024 / 1099 / 1100 / 1179 / 1180 / 1280 / 1366 / 1440 / 1600 / 1920 and no clipped nav label**. If a nav item is ever added, re-run that sweep before merging.

## Speed (self-hosted fonts, WebP hero, lazy images) + «উৎস ও সংশোধন নীতি» page (2026-11-17, PR #23)

**Fonts are self-hosted — never re-add Google Fonts.**
- Files live in `fonts/` as six woff2 subsets: Hind Siliguri **bengali 400/600/700**, Hind Siliguri **latin 400/700**, Noto Naskh Arabic **arabic 400**. The `@font-face` blocks (with `unicode-range`, `font-display:swap`) are the **last block of `style.css`** — there is no `fonts.css` any more, and no `<link rel="preload" as="font">` in any page.
- Reason for inlining: a separate 4 KB `fonts.css` cost a full round trip (~400 ms on 3G) before a single glyph could start downloading; the earlier 69 KB `as="font"` preload of bengali-400 also delayed `style.css` and pushed FCP back ~0.4 s. Both were removed after measuring.
- **Weight policy:** only weights that are actually painted get a face. `font-weight:500` declarations still exist in `style.css` (menu, clock date, `.btn small`, label) — they intentionally resolve to 400. `750`/`800` intentionally resolve to 700. If you add an 800 heading, do **not** add a font file for it; measure first.
- Arabic (`Noto Naskh Arabic 400`) is used by the verse/`.aram` blocks; `600` was dropped (was 55 KB) and falls back to 400.

**Service worker is v4** (`dawahx-*-v4` caches). Shell list no longer contains `fonts.css`; it contains `hero.webp` **and** `hero.jpg`. Same-origin `/fonts/*.woff2` are cache-first with a background refresh (`FONTS` cache) — the legacy `FONT_HOSTS` branch stays only so old installs flush their Google-Fonts entries.

**Hero image** — `.hero` background is now `background-image:image-set(url(hero.webp) type("image/webp"),url(hero.jpg) type("image/jpeg"))` (webp 49.7 KB, jpg 75.9 KB fallback). `index.html` preloads `hero.webp` with `fetchpriority="high"`. Keep both files; drop the `url("hero.jpg")` shorthand only if you keep the `image-set` fallback layer.

**Images** — the first `<img>` on every page is the header wordmark and stays eager; every later `<img>` carries `loading="lazy" decoding="async"`. Do not lazy-load the header wordmark (it is above the fold and part of LCP).

**Measured on 3G (Chromium 131, 412×900 DPR2, 400 ms RTT, 400 kbps, cold cache, 5 pages; Google CDN mocked with the same woff2):**

| page | load before → after | FCP before → after | font bytes before → after | CLS before → after |
|---|---|---|---|---|
| index | 12.5 s → 9.8 s | 2.91 s → 2.73 s | 396 KB → 295 KB | 0.462 → 0.459 |
| fatwa | 9.9 s → 7.7 s | 2.37 s → 2.23 s | 344 KB → 243 KB | 0.452 → 0.481 |
| read | 9.9 s → 7.7 s | 2.39 s → 2.24 s | 344 KB → 243 KB | 0.614 → 0.544 |
| questions | 11.0 s → 8.9 s | 2.38 s → 2.26 s | 344 KB → 243 KB | 0.606 → 0.491 |
| videos | 13.1 s → 10.7 s | 2.60 s → 2.42 s | 344 KB → 243 KB | 0.843 → 0.606 |

**«উৎস ও সংশোধন নীতি» — `policy.html`**
- Seven `.pol` sections (উৎস · রেফারেন্স · সম্পাদকীয় নীতি · সংশোধন নীতি · স্বত্ব · দায়মুক্তি · যোগাযোগ) with a `.policy-jump` chip row of in-page anchors (`#sources … #contact`).
- Footer link `উৎস ও সংশোধন নীতি` is appended after `সংরক্ষিত লেখা` in the `দ্রুত লিংক` list of **all twelve pages**; `sitemap.xml` now has **10 URLs**. `body[data-page="policy"]` exists but there is no nav item, so no `.menu a.on` is set.
- **Do not put `data-reveal` on `.pol` or `.policy-jump`:** `effects.js`'s `revealSelector` does not include them, so they would never receive `.is-visible` and would stay at `opacity:0` (this actually happened during development).
- Source numbers on the page come from the corpus itself (`texts/*.json` `c`/`u` fields): আত-তাহরীক ≈11,600, আল-ইতিছাম ≈7,400, From Muslims ≈600, Response to Anti-Islam ≈370, plus ~30 from Islamic Authors/Insight Zone; the 12,780 fatwas come from the first two. Every entry keeps its original URL — the read page prints it in `#read-credit` + `#read-original`.
- The page deliberately publishes **no e-mail address**; contact is phone/WhatsApp `01783543026`, the ask form, and the Facebook page.

## Site-wide light theme with a day/night toggle (2026-11-17, PR #24)

**How it is wired**
- `html[data-theme="light"]` is the only switch. Dark stays the default: every light rule is scoped to that attribute, so a missing attribute, a broken script, or no JS leaves the site exactly as before.
- **Pre-paint:** an inline script sits directly before `<link rel="stylesheet" href="style.css"/>` on all **12** pages: `if(localStorage.getItem("dawahx-theme")==="light"){root.dataset.theme="light"; meta[theme-color].content="#f6f5ef"}`. It must stay before the stylesheet, otherwise the first frame flashes dark.
- **Toggle:** `#theme-toggle` (sun/moon inline SVGs, `.tt-sun`/`.tt-moon`) is the first child of `.acts` on every page. Logic is the last IIFE of `effects.js` (`dawahx-theme`, `aria-pressed`, `meta[theme-color]`, `<html>` attribute, `storage` event for other tabs). It never guesses from `prefers-color-scheme` — the user chose an explicit toggle.
- **Logo:** `logo.webp` is a white+gold wordmark on an opaque `#060C10` plate, so it disappears on light chrome. `logo-dark.webp` (10.7 KB, transparent, ink `#12232c`, gold `#a9700a`) is applied by `html[data-theme="light"] img.word{content:url("logo-dark.webp")}` **and** the JS `swapLogos()` (`img.dataset.themeSrc` keeps the original). Keep both paths: CSS covers first paint in Chromium/Safari, JS covers browsers where `content` on `<img>` is ignored. `logo.webp` itself must never be edited.
- **Tokens:** `html[data-theme="light"]` re-declares `--bg:#f6f5ef`, `--text:#17242c`, `--muted:#5b6b77`, `--line:#d6dad3`, `--card:#fffdf8`, `--gold:#a2700a`, `--gold2:#8a5a00` (a `#f5b81c` gold fails contrast on cream). Because `html[data-theme="light"]` has higher specificity than the two `:root` blocks, no `!important` is needed for tokens.
- **`header.top` needs `!important`:** `@media (max-width:900px),(hover:none)` sets `background:rgba(6,12,18,.96)!important`, which also matches headless/touch devices at desktop widths. The light override repeats `!important` with higher specificity.
- **Never style `dialog#dxp` itself:** the element is a full-viewport transparent box (1366×900); the visible panel is `.dxp-box`. Giving the dialog a background painted over the whole page (this happened during development). Light rules target `.dxp-box`, `.dxp-head`, `.dxp-chip`, `.dxp-close`, `.dxp-trigger`.
- The hero stays a dark photo panel in both themes (`.hero` keeps `background-color:#0a171f`, headings forced to `#fff`), because the banner image is a night scene and white-on-photo reads better than ink-on-photo.
- Print still wins: `@media print` forces white/black, and the light theme does not touch it (`emulateMediaType('print')` verifies header `display:none`, body white).
- Small-screen header: the extra 32–34 px toggle made the bar overflow at 360 px (47 px), so `@media(max-width:430px)` shrinks `.bar .word` to 38 px, `.acts` gap to 8 px and the toggle to 32 px. Do not re-add width there without re-running the 360 px check.

**Tests** — `theme.js` (local harness): 12 pages × 5 widths (360/412/768/1100/1366) × 2 themes = **789 checks, all pass** (correct attribute, background `rgb(246,245,239)` in light, logo `logo-dark.webp` in light / `logo.webp` in dark, `aria-pressed`, zero horizontal overflow, zero console errors) plus toggle → localStorage → reload (pre-paint survives) → other page keeps the theme, plus the print check. `verify.js` (dark, 12 pages × 2 widths) still **127/127**. Service worker is now **v5** and its shell includes `logo-dark.webp`.

## Lighthouse round: mobile LCP / Speed Index (2026-11-17, PR #25)

**What Lighthouse said (owner's screenshots, mobile Slow-4G):** Performance 90, FCP 1.3 s, **LCP 3.2 s**, TBT 60 ms, CLS 0, **Speed Index 4.8 s**; desktop 100 (a11y 96).

**What the local harness measured (Chromium 131, 412×823 DPR2, 150 ms RTT / 1.6 Mbps, 4× CPU, cold cache):** LCP element is the **`.hero` section**; on first load Chrome requested **six** font files (293 KB) and `style.css` alone takes ~640 ms to arrive+parse under that CPU throttle. Per-resource isolation runs showed the hero image ≈ +600 ms, fonts ≈ +440 ms, `app.js` ≈ +600 ms of LCP.

**Changes shipped in this round**
- `hero-sm.webp` (620 px wide, 31.6 KB) is served on `@media(max-width:700px)` through `image-set()`; `hero.webp` (49.7 KB) still covers larger screens. `index.html` now has **two media-scoped preloads** (`max-width:700px` → `hero-sm.webp`, `min-width:701px` → `hero.webp`). Keep the CSS breakpoint and the two `media` attributes in sync.
- **Arabic font is no longer on the critical path:** the `Noto Naskh Arabic` `@font-face` moved out of `style.css` into `fonts-arabic.css`, which `effects.js` injects **after `load`** (idle callback, 120 ms later). It is only used by `.guidance-arabic`; pages without that block download just the 866-byte CSS.
- **Hero entrance no longer hides LCP:** `fadeRise` is now `.40–.44 s` with `.02–.14 s` delays, starts at `opacity:.62` (was `0`) and no longer animates `filter:blur()`. Content is painted from the first frame, the rise is still there. Do not put `filter` or `opacity:0` on above-the-fold entrance animations.
- `app.js` gets `fetchpriority="low"` so the stylesheet, fonts and hero image win the first bandwidth slots; the script still runs before any user interaction.
- `sw.js` **v6** shell adds `hero-sm.webp` and `fonts-arabic.css`.

**Measured before → after** (median of 3 cold-cache runs, same throttling): index LCP 1613 → 1585 ms, load 2566 → 2370 ms, hero bytes 50 → 32 KB, first-load font bytes 293 → 242 KB, total 442 → 424 KB; `read` unchanged (no hero), `questions` unchanged. The sandbox is noisy (±40–200 ms between identical runs) — treat the live Lighthouse run as the authority.

**Not done yet (next candidates):** splitting `style.css` (128 KB raw / 27 KB gz) into critical + deferred, splitting `app.js` (51 KB gz), and a glyph subset of the three Bengali weights based on the corpus.

## Font glyph subsetting: 242 KB → 119 KB (2026-11-17, PR #26)

**Why:** first load pulled five `fonts/*.woff2` (242 KB) although the whole site only uses **80 distinct Bengali characters**. The shipped Hind Siliguri files carry the full Devanagari/Bengali glyph inventory plus every conjunct form, most of which no page ever asks for.

**What changed** — the five Hind Siliguri files were rewritten by `tools/subset-fonts.py` (fonttools):

| file | before | after |
|---|---|---|
| `hind-siliguri-bengali-400-normal.woff2` | 69.4 KB | **37.1 KB** |
| `hind-siliguri-bengali-600-normal.woff2` | 73.0 KB | **36.7 KB** |
| `hind-siliguri-bengali-700-normal.woff2` | 71.2 KB | **32.8 KB** |
| `hind-siliguri-latin-400-normal.woff2` | 14.1 KB | **6.1 KB** |
| `hind-siliguri-latin-700-normal.woff2` | 14.1 KB | **6.0 KB** |
| total | 242.0 KB | **118.8 KB (−51 %)** |

Filenames are unchanged, so no CSS/markup had to move. `noto-naskh-arabic-arabic-400-normal.woff2` is **deliberately not subsetted** (`EXCLUDE` in the script): it is lazily injected by `effects.js`, so it is not on the LCP path, and dropping rare Quranic harakat/ligatures is a visible risk for no first-load gain.

**How to re-run it** (`fonttools` is not a build dependency — the site stays build-free):
```
python3 -m pip install fonttools brotli
python3 tools/subset-fonts.py          # rewrites fonts/*.woff2
python3 tools/subset-fonts.py --dry    # report only
```
The script builds the character set from the served text (`*.html`, root `*.js`/`*.json`, `texts/*.json`, `*.xml`) **plus the entire Bengali block U+0980–09FF**. Including the whole block was measured to cost 0 extra bytes, and it means new Bengali copy renders in Hind Siliguri instead of falling back — so **new content does not require re-subsetting** (only a new script does).

**Rules that must not be broken**
- `--layout-features=*` is mandatory. Without the Indic features (`akhn`, `half`, `blwf`, `pstf`, `pref`, `abvs`, …) conjuncts like ক্ষ / ন্ত / ঞ্জ render with visible dotted circles.
- `@font-face unicode-range` is untouched: anything outside the subset (Devanagari, Greek, Hebrew, Syriac — present in `texts/` source material) falls back to the system font exactly as it did before, never tofu.
- **Re-run and re-verify after changing fonts**, not after changing copy.

**Verification** — the subset was compared glyph-by-glyph against the originals: 1,600 Bengali tokens taken from the corpus (1,200 of them contain a virama, i.e. conjuncts) × 3 weights were rendered in Chrome on a canvas with the old and the new font; all **4,800** renders are pixel-identical (ink pixel count + alpha sum). The Latin subset's cmap covers all 95 printable ASCII characters. `node --check sw.js` passes.

**Bumped `sw.js` to v7** — the font bytes changed, so the old service-worker cache must be dropped.

**Local Lighthouse 12.8, `index.html`, cold cache** (sandbox is noisy; ±1 point between identical runs):

| | FCP | LCP | SI | TBT | CLS | perf |
|---|---|---|---|---|---|---|
| mobile before | 2.6 s | 3.5 s | 2.6 s | 0 ms | 0.075 | 86 |
| mobile after | **2.0 s** | **2.8 s** | **2.0 s** | 50 ms | 0.082 | **93** |
| desktop before | 0.5 s | 0.7 s | 0.6 s | 0 ms | 0.062 | 99 |
| desktop after | 0.4 s | 0.5 s | 0.5 s | 0 ms | 0.024 | **100** |

Accessibility/Best-Practices/SEO stay 100/100/100. First-load font bytes are now 119 KB instead of 242 KB; the biggest remaining item is render-blocking `style.css` (27 KB gz, 21 KB unused on `index.html`).

**Tried and rejected:** splitting `style.css` into per-page files with a selector-list splitter. It works (verified: 1,411/1,411 selector→declaration pairs preserved), but it only moves 5.6 KB raw / 1.4 KB gz out of `index`, which does not pay for a second request on the four affected pages. A worthwhile CSS split has to be component/page-set based, not per-file.

## Image re-encode + CSS split investigated (2026-11-17, PR #27)

**Images (the only bytes worth cutting under the mobile budget)**

| file | before | after | how |
|---|---|---|---|
| `hero-sm.webp` (620×381, ≤700 px) | 32.3 KB | **25.0 KB** | re-encoded from the 891 px master, WebP `method=6` `-quality 74` |
| `hero.webp` (891×547, ≥701 px) | 50.9 KB | **42.2 KB** | same master, `method=6` `-quality 76` |
| `logo.webp` (was 700×179) | 16.2 KB | **11.0 KB** | 520×133 — the logo is never shown wider than 300 CSS px |

- **`hero-sm.webp` must always be re-encoded from `hero.webp` (or a bigger master), never from the previous `hero-sm.webp`** — re-compressing a compressed file stacks artefacts. The PSNR of the new hero-sm against the old file is 34.6 dB, but it is *sharper* than the old one because it comes straight from the master.
- **`logo-dark.webp` is deliberately untouched**: every re-encode at 480–620 px came out **larger** (15.8–20.4 KB) than the existing 10.7 KB file. It is flat art with an alpha mask — the original encoder already won. Same for `logo-icon.webp`.
- `<img>` `width`/`height` attributes were **not** changed (they carry the 700×179 ratio, which is what prevents layout shift); only the files shrank. Aspect ratios are identical, so nothing re-flows.
- `sw.js` → **v8** (the shell cache holds these images).

**Investigated and rejected — do not redo these**

- **Per-page `style.css` split.** Built a correct splitter (selector lists split per bucket, `@media print`/`@keyframes`/`@font-face` pinned to core) and verified 1,411/1,411 selector→declaration pairs survive. It only moves **5.6 KB raw / 1.4 KB gz** out of `index.html`, for an extra request on four pages. Dropped. Any profitable CSS split has to be page-set/component based, and the structural ceiling is low: `index.html`'s own markup still needs **97.3 KB of the 116.8 KB** of rules (83 %), because the home page carries the search overlay, the dialogs and the card/stat components.
- **Dead CSS.** Only **3.2 KB** of rules cannot match any page's markup *and* are absent from the JS — and most of those (`.saved-link`, `.saved-del`, `.qmore-count`, …) are built at runtime by `app.js` string templates, so deleting them would break the saved/read UIs. Nothing to prune.
- **`defer` on `app.js` + `effects.js`.** Tested on `index.html`: mobile stayed at 93 (LCP 2.7 s, TBT 50 → 20 ms, inside noise). Reverted — the scripts already sit at the end of `<body>`, so there is no parser blocking to remove, and deferring changes the execution order relative to any future inline script.
- Lighthouse's "render-blocking `style.css`" (≈307 ms) and "unused CSS 21 KB" are real but not addressable by splitting: the rules that never match at snapshot time are hover/focus/dialog/print/other-page states, all of which must be present when they are needed.

**Local Lighthouse 12.8, `index.html`, cold cache**

| | FCP | LCP | SI | TBT | CLS | perf |
|---|---|---|---|---|---|---|
| mobile (start of this round) | 2.0 s | 2.8 s | 2.0 s | 50 ms | 0.082 | 93 |
| mobile (now) | 2.0 s | **2.7 s** | 2.0 s | 30 ms | 0.082 | **93** |
| desktop | 0.5 s | 0.5 s | 0.5 s | 0 ms | 0.024 | 100 |

First-load bytes on `index.html` are now ≈ **237 KB** (was 258 KB after the font round, 410 KB before any perf work).

**The remaining lever is fonts** (119 KB of the 237 KB): three Bengali weights. Dropping the 600 weight (37 KB) and letting headings use 700 would buy ~0.2 s of LCP under Slow-4G, at the cost of visibly heavier headings — an owner decision, not a technical one.

## Footer quick links: two columns on phones (2026-11-17, PR #28)

**Why:** the footer's «দ্রুত লিংক» block is eleven links. On phones the `.fg` grid collapses to one column (`@media(max-width:560px)`), so the block ran taller than the rest of the footer put together.

**What changed**
- Markup: the list is now `<h2>দ্রুত লিংক</h2><ul class="qlinks">` on all **12** pages (`404.html` and `__forms.html` have no footer grid). The class is what keeps the rule off the other footer lists.
- `style.css` (right after the `.fg li a` tap-target rules):
  ```css
  @media(max-width:560px){.fg ul.qlinks{display:grid;grid-template-columns:1fr 1fr;column-gap:14px;row-gap:0}
   .fg ul.qlinks li{min-width:0}
   .fg ul.qlinks li a{font-size:15px}}
  @media(max-width:360px){.fg ul.qlinks li a{font-size:14px}}
  ```
- The grid is **row-major**, so short and long labels pair up (হোম | আমাদের সম্পর্কে …) instead of one column of long names and one of short ones.
- `sw.js` → **v9**.

**The trap: do not give `.fg li a` `display:block` here.** `li::before` renders the `›` bullet as *inline* content; a block-level child forces the bullet into its own line box, so every item became **56 px** tall and the two-column block only saved 30 px overall. With the existing `inline-block` a row is **33 px** and the block is 209 px at 412 px wide (was 364 px). Same reason not to reach for `columns:2` — multi-column keeps whole items but reorders them into a magazine-style column flow that reads worse for a nav list.

**Verification** — Chromium 131, all 12 pages at 412 px: two columns, 11 items (9 on `saved.html`, which has a shorter footer list), **no horizontal overflow, no console errors**. Footer screenshots at 320/360/412/560/561/700/900/1366: two columns at ≤560, single column from 561 up (desktop layout unchanged — the list still lives in its own `1.1fr` cell). No label wraps at any width ≥320 px.

**Pre-existing, not fixed here:** at **320 px** the *page* scrolls horizontally by 36 px (`documentElement.scrollWidth` 356). The culprit is the header's `.acts`/`.burger` row, not the footer. Next candidate if 320 px matters.

### 320 px header overflow (same PR)

`documentElement.scrollWidth` was **356 px on a 320 px screen**: the header row (logo 149 px + `.acts` 177 px + `10px` gap) needs ~336 px inside a 280 px content box, so the whole page could be dragged sideways.

Fix — a new `@media(max-width:360px)` block right after the ≤430 px one:
```css
@media(max-width:360px){
 .bar{gap:8px;padding-left:16px;padding-right:16px}
 .bar .word{height:34px}
 .fbp{display:none}
}
```
- Shrinking every control until it fits was measured to leave ~5 px of slack and would have pushed the theme toggle and the search button below their current 32/38 px; the **Facebook pill is the one item with a duplicate** (footer «সামাজিক যোগাযোগ» and the menu), so it is the one that goes at ≤360 px. Everything else keeps its size and its tap target.
- After the fix: `scrollWidth == innerWidth` on **all 13 pages** at 320 px, and the header height stays 64 px. Checked at 280/300/320/340/360/361/412 — no overflow, and ≥361 px is unchanged.
- If the Facebook pill must stay on tiny phones too, the alternative is `.theme-toggle`/`.dxp-trigger` down to 30/34 px **and** a 32 px logo — tighter and worse for tapping.

## Founder portrait (2026-11-17, PR #29)

**Files** (made from the owner's 565×565 upload, WebP `method=6`):
| file | size | used for |
|---|---|---|
| `founder.webp` | 480×480, 15.1 KB | `about.html`, desktop column (166 px @2x) |
| `founder-sm.webp` | 160×160, 3.4 KB | `about.html` on phones + the contact card |

Regenerate with `convert <source.png> -resize 480x480 -define webp:method=6 -quality 82 founder.webp` (and 160x160 / q84 for the small one).

**Where it shows**
1. **`about.html`** — the `.about-brand` box (which used to hold the wordmark logo, already repeated in the header and footer) is now the portrait: a circular crop with a gold 2 px ring. `srcset="founder-sm.webp 160w, founder.webp 480w"` with `sizes="(max-width:560px) 72px,(max-width:760px) 120px,166px"`, so a phone downloads the 3.4 KB file, not the 15 KB one. `fetchpriority="high"`, `alt="ইব্রাহিম বিন কমরুজ্জামান — DAWAH X"`, and explicit `width`/`height` — the column width is fixed (190/135/82/72 px at the existing breakpoints), so there is no layout shift.
2. **`contact.html`** — the «Facebook ID» card shows his face (`img.face`, 46 px circle) in place of the generic `#fb` icon. `alt=""` on purpose: the name is already the card's `<b>`, a second announcement would be noise.

`object-fit:cover` + `object-position:50% 28%` keeps the head centred in the circle at every size; if the photo is ever replaced, re-check that crop.

**Bonus fix:** `.ccard b` used `word-break:break-all`, so «Ebrahim Bin Kamruzzaman» broke mid-word («Kamruzzam / an»). It is now `overflow-wrap:anywhere`: it still breaks when it must, but at spaces first.

Light theme gets a softer shadow for both (`html[data-theme="light"] …{box-shadow:0 10px 24px rgba(23,36,44,.18)}`). `sw.js` → **v10**, with both images added to the precache shell.

**Verification** — 13 pages at 412 px: no horizontal overflow, no 4xx, no console errors, no broken images; the portrait is only fetched on `about`/`contact`. Element screenshots at 412/1366 in light + dark. CLS measured 0.073 (about) / 0.090 (contact) — in line with the font-swap shift the other pages already had, not the portrait.

### Name caption under the portrait (same PR)

`about.html` wraps the image in `<figure class="about-portrait"><img …><figcaption>ইব্রাহিম বিন কমরুজ্জামান</figcaption></figure>`.

- The **name lives in the caption, not in `alt`** — so the image is `alt=""` (decorative) and the caption carries the meaning. On ≤560 px the caption is moved to a visually-hidden box (`clip-path:inset(50%)`, 1×1 px) instead of `display:none`, so screen readers still announce it on phones where the 72 px circle has no room for text. Do not switch that to `display:none`.
- Desktop: 12.5 px, muted, centred under the circle; the `.about-brand` box grows from 166 px to ~192 px tall, `about-brand` 216 px — the grid row is auto, so nothing else moves.
- `sw.js` → **v11**.

### Caption text (2026-11-18, PR #30)

The caption reads **«Ebrahim Ead»**, which is what the rest of the site already calls him — `about.html` already had «DAWAH X পরিচালনা করেন **Ebrahim Ead**» and the footer credit links to `/ead/`. Keep the caption in Latin script to match those, and keep the `alt=""` + `figcaption` split described above (the caption, not the alt, carries the name).

`sw.js` → **v12**.

## Importing a channel's whole back catalogue (2026-11-20, PR #31)

`tools/update-videos.cjs` reads only the public RSS feed, which carries the **latest 15** uploads, so adding a channel never brought its history. `tools/backfill-videos.cjs` + `.github/workflows/backfill-videos.yml` do that, with no API key:

1. **Enumerate.** `yt-dlp --flat-playlist --print "%(id)s\t%(title)s" <channel>/<tab>` lists every upload. (The innertube walk over `richGridRenderer` continuations is kept as a fallback; it stalled at 120 ids because each response carries ~6 tokens for other shelves.)
2. **Date.** `https://returnyoutubedislikeapi.com/votes?videoId=…` returns `dateCreated`, the publish date, for videos the service already knows. Four requests at a time.
3. Insert in date order, update `stats.json`, write the resolved `channelId`/`title` back into `tools/video-channels.json`.

**What a GitHub runner cannot do.** `youtubei/v1/player` and the watch page both answer `LOGIN_REQUIRED — Sign in to confirm you're not a bot`, and yt-dlp's own per-video extraction fails the same way. Only the *flat listing* and the RSS feed are open. Invidious and Piped instances all answered 403, and `yt.lemnoslife.com` (a key-less copy of `videos.list`) returns an empty body.

**RYD caveat — read before trusting a date.** For a video it has never seen, RYD creates the record on the spot and `dateCreated` is *that moment*, not the publish date. The first fill wrote 238 such rows dated to the minute it ran. A date inside the last 15 minutes of a run is therefore rejected, the id is stored in `tools/video-dates-unknown.json`, and it is never dated from that source again (`--fill-dates` skips those). **238 videos therefore show no date at all** — deliberately, rather than a wrong one.

**Numbers.** Attahreek TV `UCc6cxJCSSaLxd4JE_GHxsEA`: 2,063 videos (721 shorts, 219 streams). Al-Itisam TV `UCtip528n2pKDumGCvftZPIg`: 1,818 videos (417 shorts, 142 streams). Both added with `backfill: true`, so `update-videos.cjs` picks up new uploads on its 5-minute schedule afterwards. `update-videos.cjs` also fills an empty `publishedAt` from RSS when the id is already listed.

**Catalogue weight.** `youtube-videos.json` no longer stores `thumbnail` (every row was the same derived `i.ytimg.com/vi/<id>/hqdefault.jpg` that `thumbUrl` already builds). Both writers delete it, so the file compacts itself. Measured at 8,941 rows: **2.54 MB raw / 408 KB gzipped**, first 20 cards 2.1 s at 4× CPU throttling, 447 pages, channel chips and the last page all render, no console errors. `drawFilters()` now collects the present topics in one pass into a `Set` instead of running `videos.some(...)` per topic (22 full scans of every title).

**Pushing from a session, not from CI.** A bot commit and a local commit touching `youtube-videos.json` conflict on the whole (single-line) file, and `git pull --rebase -X theirs` during a local rebase keeps the *local* copy — which silently dropped two bot data commits. Keep no local edits to that file, or sync it from origin before pushing.

## «লাইভ দেখুন» button — live streams of the six channels (2026-11-20)

`tools/live-status.cjs` + `.github/workflows/live-status.yml` (cron `*/10 * * * *`) ask each id in `tools/video-channels.json` for `https://www.youtube.com/channel/<id>/live`. A channel that is live answers `302` with `Location: …/watch?v=<videoId>`; a channel that is not answers `200` with the channel page, so no API key and no quota are involved. The workflow writes `live.json` **on every run** (the `updated` field is the heartbeat the page trusts), rebases over any bot commit and pushes, then triggers a Pages rebuild through `gh api -X POST repos/$REPO/pages/builds`.

`live.json` = `{v:1, updated, checked:[channel titles], live:[{channelId, channel, id, title, since}]}`. `since` is the first time *this agent* saw the stream, not the true start time — YouTube does not expose that keylessly, so the card never claims "started at".

`live.js` fetches `live.json` and renders a **single-purpose button**, not a card: `<div class="live-slot" id="live-slot" hidden>` sits **inside `#videos`, right after the `.title` block of `videos.html`** (the home page has no live section at all and does not even load `live.js`). When at least one channel is live and the data is younger than **45 minutes** the slot fills with `.live-bar > button.live-watch[data-video-id][data-video-title]` — red pill, pulsing dot, «লাইভ দেখুন» + the channel name (one pill per live channel). Clicking it is handled by the **lightbox in `effects.js`** (its click selector now includes `.live-watch[data-video-id]`), so the stream plays in the site's own dialog with `autoplay=1&rel=0`; nothing is loaded from YouTube until the button is pressed.

Freshness: `adopt()` keeps only 11-character ids, `apply()` renders nothing when `updated` is missing or older than `MAX_AGE_MS` (45 min), the slot is re-checked every 60 s while the page is open, `live.json` is re-fetched every 2 min (and on `visibilitychange`), and the button is never removed while `body.video-modal-open` (someone is watching). Empty list, stale data, bad ids, missing file → slot stays `hidden`, height 0, zero layout change. `sw.js` **v14** treats `/live.json` as network-only, so a cached copy can never show a stale button.

`sw.js` **v14** treats `/live.json` as network-only (`fetch(request,{cache:'no-store'})`, JSON `{"v":1,"live":[]}` on failure) so a cached copy can never show a stale live card; the button also disappears silently when the fetch fails offline.

### `/live-now`: the button no longer waits for the cron (2026-12-13)

GitHub's scheduler is not a clock — on a bad day `live.json` is half an hour old, so a
stream that started four minutes ago has no button and one that ended twenty minutes ago
still does. `ai-worker/live-now.mjs` fixes that by doing the same three checks in the
Worker, the moment the page is opened.

- **Route.** `if(path==='/live-now')return liveNow(request,env,origin,ctx);` sits beside
  `/new-videos` (both are public, both are above the assistant's configuration checks and
  below the origin gate). `'live-now'` is in `ROUTES`; `BUILD` is `2026-12-13-live`.
- **Detection, no API key.** `/channel/<id>/live` with `redirect:'manual'` — `302` whose
  `Location` carries `watch?v=<11-char id>` is live; a `200` whose body says `"isLive":true`
  (or `"isLiveBroadcast"`) plus a canonical `watch?v=` is live too; a redirect to
  `/channel/<id>` or a bare `/watch` is **not**. Title from oEmbed, cleaned, ≤200 chars.
  `CONSENT=YES+cb; SOCS=CAI` keeps the EU consent wall from reading as «nothing live».
- **Answer shape is `live.json`'s** — `{v:1, updated, checked:<count>, live:[{id, channelId,
  channel, title, live}]}` plus `from:'worker'|'cache'`. Every branch returns the whole
  payload (memory hit included), so the client never has to ask which one replied.
- **Cache.** 90 s, in-isolate `memory` first, then `caches.default`
  (`https://dawahx.internal/live-now:v1`), `ctx.waitUntil` on the write. Twelve channels in
  parallel, 5 s per fetch, every failure a quiet «not live» — never a 5xx.
- **Client.** `live.js` asks `live.json` *and* `/live-now` on every load (same
  `window.DAWAHX_API` the gallery uses), and `settle(id, source, data)` decides: an answer
  is old only relative to **its own source's** last answer; a strictly newer answer always
  wins (that is how a stream ending clears the bar); an equal-age **empty** list never takes
  away a stream the other source just found (both stamp «now» seconds apart). A timestamp
  more than `MAX_FUTURE_SKEW_MS` ahead is adopted so `isFresh()` hides the bar, but is not
  recorded against the source — recording it would block that source for good.
  `window.DawahxLive.load()` is the debug handle the test uses.
- **The cron stays.** Worker cold, down, or not yet deployed → `live.json` answers, and
  neither answering means no button (never a guess).
- **Tests.** `tests/live-now.cjs` (redirect vs channel redirect vs `isLive` body vs
  canonical-without-id, cold-isolate cache, all-fail → `[]`, CORS preflight, shape);
  `tests/live-button.cjs` (both sources asked, newer wins, equal-age empty loses, stale and
  malformed ids show nothing; source-only half runs without jsdom). `tests/live-status-client.cjs`
  was rewritten against the two-source `load()` — same assertions (ordering, skew, expiry,
  escaped text), each request labelled by source. `tests/admin-security-section.cjs` no
  longer requires `'admin/security'` to be the *last* entry in `ROUTES`.

### «এখন উত্তর পাওয়া যাচ্ছে না» — what that sentence actually meant (2026-12-11)

A reader asked «সালাতের শুরু কী?» twice and got the same line, twice:
*«এখন উত্তর পাওয়া যাচ্ছে না। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন…»*. Two separate
faults were producing it, and the sentence blamed the reader's network for both.

**The quota, not the connection.** The free Workers AI allowance is **10,000
Neurons a day**, and `@cf/meta/llama-3.3-70b-instruct-fp8-fast` costs **204,805
Neurons per 1M output tokens** — one long answer can spend the whole day's
allowance. The fallback `@cf/openai/gpt-oss-120b` is cheaper (68,182) but shares
the same daily pool. Nothing in the Worker could report this, so the page said
«check your connection». `/version` now returns an `engines` object
(`workers_ai`, `gemini`, `openrouter`, `any`), the model names, `gemini_keys` (which
secret names hold a usable Gemini key; `gemini_keys_invalid` for a name that is set but
malformed) and `build`/`build_commit` — configuration and identity, never credentials.
**When «nothing answers», fetch `/version` first**, but read it for what it is: it proves
the bindings exist, not that a provider was reached or answered. On 2026-12-30
`engines` reported `gemini:true, openrouter:true` while a freshly created Google key sat
unread under the name `APIKey` (the code read only `env.gem`) and the provider path failed
on every substantive question — so «`engines.any` is true, therefore the provider is spent»
was exactly the wrong conclusion, and it cost a week of guessing. Per-answer truth is
`answered_by` and `provider_attempts` (`gemini:quota`, `openrouter:unavailable`,
`gemini:declined`) on the `/answer` reply, which is why those fields exist; and whether the
deployed code is the code you merged is now provable from `build`, which
`tests/worker-build-version.cjs` forces every `ai-worker/` change to raise.

**The 502 lost its own explanation.** `assistant.js` believed
`error_code: 'model_unavailable'` only when the 502 also carried a `candidates`
array. A 502 without candidates therefore fell through to the generic line. The
code alone is the Worker's verdict; `candidates` is now optional.

**The excerpts were thrown away.** When the source search was partial but had still
found articles, the Worker answered 502 anyway — discarding the only honest thing
it had. It now answers **200** with those excerpts, `answer_unverified: true`, and a
sentence saying the written explanation is missing. A 502 is reserved for the case
where there is nothing at all to show.

Note on the Gemini chain: `gemini-2.5-flash-lite` is restricted to projects with
prior 2.5 usage since 2026-12-01, and the chain is capped at four models — so 2.5
is deliberately last and normally never reached. `gemini-3.5-flash-lite` and
`gemini-3.1-flash-lite` are the safe names; check
`ai.google.dev/gemini-api/docs/deprecations` before editing that list.

### Why the fix reached `main` and not the reader (2026-12-11)

After #239 and #240 were merged, the deployed site still served the *pre-#239*
`live.js` — a script that never asks `/live-now` at all. Three separate reasons
stacked up, and only the last one was ours to fix in code:

1. **Pages deployments were cancelling each other.** `pages build and deployment`
   is a GitHub-managed workflow; several `main` builds queued and each replaced
   the last (`Canceling since a higher priority waiting request … exists`), with
   60–65 runs sitting `in_progress`. Nothing in this repository controls it — the
   levers are how often `main` changes and how big the deploy is.
2. **`sw.js`'s `VERSION` never moved.** `live.js` is in `PRECACHE`, fetched once
   per `VERSION` at install. `VERSION` had been `v194` across both PRs, so a
   reader with the app installed kept the old shell copy indefinitely. The rule was
   written in the file's own header («প্রতিটি নতুন সংস্করণে VERSION বাড়ে») and
   nobody followed it. Now `v195`, and `tests/sw-precache-version.cjs` fails when a
   PRECACHEd file changes without a bump, printing the exact next number.
3. **Runtime JS trusted the browser's HTTP cache.** The catch-all handler did
   `fetch(request)`, so GitHub Pages' `max-age=600` could answer for ten minutes
   after every deploy. It is now `fetch(request,{cache:'no-cache'})` — still a
   304 when nothing changed, a real body when something did.

Note for diagnosis: a *reader's* stale copy and a *server's* stale copy look
identical from a screenshot. Fetch `https://ebrahim-ead.github.io/DAWAH-X/<file>`
first — if the file there is current, the browser is the suspect (`sw.js`
`VERSION`, HTTP cache, or an old tab), not the deployment.

### The mangled `git add` in build-data.yml (2026-12-11)

`youtube-videos.min.json` was typed into the middle of `content-history.json`, so
the Commit step ran `git add … content-his youtube-videos.min.jsontory.json …` and
failed at the end of a job that had already spent up to forty-five minutes
building pages. The log is too large to read from the UI, so the failure looked
like nothing at all.

`tests/build-data-commit.cjs` now parses that one command: every argument must be
a file (or a glob that matches one), no name may look like two names spliced
together, and `index.html` + `youtube-videos.min.json` must both be in the list
because that step is their only writer. `youtube-videos.min.json` is deliberately
*not* a push trigger — this job commits it, so watching it would loop.

### The day the live button proved nothing (2026-12-11)

The owner asked why a channel that was streaming had no button. Both halves of the
answer were remote, and neither was a code bug in the usual sense:

- **The cron had stopped.** The last `Live status` run was 09:12; the clock read 15:55.
  `live.json` was 6 h 41 m old, and GitHub Actions had 61–65 runs sitting in
  `in_progress`. The cron is `*/10`, and every skipped slot was simply gone.
- **The Pages deploy was not stuck — it was cancelling itself.** The run's annotation
  said `Canceling since a higher priority waiting request for pages build and
  deployment @ main exists`: several `main` deploys queued, each replacing the last,
  none finishing. So the site kept serving the pre-#239 `live.js` that does not know
  `/live-now` exists. The Worker side had deployed cleanly (`Deploy Worker` #42,
  `success`), which made the failure look like a code problem when it was not.

What changed because of it:

- **`live-status.yml`** now also triggers on `push: branches: [main]` (without
  `live.json` in `paths` — the job commits that file, so watching it would loop),
  `concurrency.group` is one queue for every branch, and `cancel-in-progress: true`:
  a newer answer replaces an older one instead of standing behind it. A single slow
  run used to hold the queue and every ten-minute slot after it was skipped.
- **`live.js`** holds a file-only answer to **20 minutes**, not 45. The Worker asked
  YouTube seconds ago; the file was written by a cron that is not a clock. `state.source`
  records which one is on screen, and only `worker` gets the long window. A stuck
  deployment therefore hides the bar instead of showing a stream that ended an hour ago.
- **Tests.** `tests/live-button.cjs` gained the exact case: a 40-minute-old file answer
  with the Worker silent must not paint a bar. It was verified by breaking `isFresh()`
  and watching it fail — the first version passed by accident, because state from an
  earlier step leaked into it, which is why the step now asserts `state.source`.
- **`window.DawahxLive.reset()`** exists for that test only; the page never calls it.

Diagnosis notes worth keeping: `gh` is blocked on a merged branch, but the public REST
API is readable through `fetch_page` — `/actions/workflows/<file>/runs`,
`/actions/runs?status=in_progress`, `/deployments`, `/deployments/<id>/statuses`, and
the job page's **Annotations** block, which is where the cancel message was found.
`curl` and direct `fetch_page` to `*.workers.dev` are blocked from the sandbox, so the
Worker is verified through `miniflare` (`NODE_PATH=/tmp/wr/node_modules`) and the
deployed site through `https://ebrahim-ead.github.io/DAWAH-X/<file>`.

## Reader dates normalised to Bengali (2026-11-20)

`texts/*.json` keeps whatever the source printed in `d` — Bengali strings (`জানুয়ারী ২০২৫`), ISO (`2026-04-29`, all 85 frommuslims rows), or English (`Feb 26, 2018`, ~100 response-to-anti-islam rows). The reader used to print `d` verbatim, so a Bengali page showed three shapes. `bnDate()` in `app.js` now maps ISO and both English orders to `29 এপ্রিল 2026` (Bengali month names; digits stay Latin like the rest of the site, since `escHTML` runs `toLatinDigits`) at render time; the stored data is untouched and anything unmatched passes through unchanged.

## Importing মাসিক আল-ইখলাছ (ikhlasbd.com) — 4,040 texts (2026-11-20)

`tools/import-ikhlasbd.cjs` + `.github/workflows/import-ikhlasbd.yml`. Modes: `--discover` (walk `category_archive/<id>` for ids 1–48 → `tools/ik-ids.json`, 44 live categories, 4,040 ids; `?page=N` returns the same page, so a category is one page only), `--probe N` (log date/author/body for the oldest and newest N/2), `--limit N --minutes M` (the import). Already-imported ids are skipped, so runs resume; `tools/ik-request` (`{"mode":"import","limit":4200}`) selects mode and batch for **push**-triggered runs, because a `workflow_dispatch` needs a token the runner does not have.

**Extraction.** Body = `div.article-details`. The leading `h1–h4` that repeats the title is dropped (the page title may carry "(৪র্থ কিস্তি)" that the heading lacks). The byline comes from `মূল : …` when the piece is a translation, otherwise from the last starred dash line (`-ড. অসমুক*`). The issue month comes from the page `<title>` (`…,নভেম্বর ২০২৬ - মাসিক আল-ইখলাছ`) and is stored the way the at-tahreek texts store it (`জানুয়ারী ২০২১`); `isoDate()` is only a fallback and now refuses to build a date from an unknown month. 44 texts carry no date at all and one was ambiguous — all stay empty rather than guessed. Chrome-less fetch, 320 ms between pages, buckets flushed every 100 records.

**Browsing.** The catalogue chunks, not `texts/`, are what `questions.html`/`fatwa.html` list, so `tools/build-ik-catalog.js` writes `fatwa-catalog-part-05.js` (৩,০০৯ rows, "মাসিক আল-ইখলাছ · প্রশ্নোত্তর") and `fatwa-catalog-part-06.js` (১,০৩১ rows, "… · প্রবন্ধ"), and patches the two `FATWA_PARTS` entries in `app.js`. They sit on the fatwa page on purpose: the questions page's chunks are 83–151 KB and a 1.3 MB chunk there would be ten times the largest one. `tools/build-stats.cjs` derives the counts from the catalogue rows (`r[0]` containing "প্রবন্ধ" → article), which is why `stats.json` moved to texts 24,045 / fatwas 15,789 / articles 6,882 without any hand-written number.

## Site audit round (2026-11-20)

13 pages × 4 viewports (320/412/768/1280) = 52 loads: no horizontal overflow, no page errors, no broken internal links, no duplicate ids; images all have `alt`, buttons all have a name, every input has a label or placeholder. PWA checked with the server killed: shell and visited articles open offline, an unseen URL renders the offline page (503 body). Saved list and share links checked in-browser.

**Bugs found and fixed.** (1) The live card was **invisible**: `style.css` has `body[data-page="home"] section:not(#home){display:none!important}` and the card was a `<section>`; it is `<div role="region" aria-labelledby=…>` now. (2) The reader printed `d` verbatim, so one page showed `2026-04-29`, another `Feb 26, 2018`, another `জানুয়ারী ২০২৫`; `bnDate()` maps ISO and both English orders to `29 এপ্রিল 2026` (Latin digits, like `escHTML` does everywhere). (3) `videos.html` said «৫,০০০টি ইসলামিক ভিডিও» with 8,941 rows and «চারটি চ্যানেল» with six channels; the wording no longer carries a count and the channel line reads `names.length`. (4) `fatwa.html`'s totals and `library-link` cards now include the ikhlasbd parts. (5) The duplicated back-catalogue section in `site-notes.md` and `agents.md` was removed.

### Streams pass (2026-11-20, same PR #31 follow-up)

Past live streams sit in a separate `/streams` tab (Attahreek TV 219, Al-Itisam TV 142), so `--tab streams` was run once: **9,302 rows** now (8,941 + 361), 4,044 with a date. RYD had no record for about 60 of the new stream ids, so those joined the blacklist and show no date. The workflow input `tab` selects `videos | shorts | streams` for such one-off passes; the default stays `videos`.

One gotcha seen here: the `BACKFILL_TAB` env var did not take effect for the pass while `--tab streams` on the command line did, so a one-off pass should pass the flag explicitly. The commit step also lost a run's data once when the branch head moved between checkout and push — it now fetches, rebases and pushes up to four times.

## The live slot is on only when a channel is really live (2026-11-20)

`live.js` renders nothing unless three conditions hold: `live.json` parses, `updated` is younger than `MAX_AGE_MS` (**45 min**, i.e. four missed 10-minute checks), and at least one entry carries an 11-character video id. A 60-second timer re-evaluates the age while the page is open, so a card whose data goes stale disappears without a reload — and a page torn down that way returns to the exact baseline layout (slot height 0). A playing iframe is left alone (`[data-playing]` guard) so a hiccup never stops a stream someone is watching. With no live entry the slot keeps its `hidden` attribute and never takes space.

`tools/live-status.cjs` now writes `live.json` **on every run**, not only when the live set changed: `updated` is the heartbeat the age guard reads, so a continuing stream stays visible while a checker that stopped shows nothing. `.github/workflows/live-status.yml` keeps the `*/10` cron and adds `workflow_run` on *Update video list* and *Backfill channel videos*, because GitHub's scheduler can lag by a long way; it still ignores a run whose list is unchanged.

## Fresh video pipeline (2026-11-20)

- **Schedule:** `update-videos.yml` cron is every 10 minutes (`5,15,…,55` — off minute 0, where GitHub is busiest). A run is checkout + setup-node + `node tools/update-videos.cjs`: **no browser, no `npm ci`, no Chromium download**, ~20–40 s, six RSS fetches. `run-name: নতুন ভিডিও আনা`. *(It was every 5 minutes until 2026-12-02; GitHub silently collapsed that to one run per 6–18 hours — see «Feed window» below.)*
- **Feed window — why videos went missing (fixed 2026-12-02):** each channel's `videos.xml` only carries the newest 15 entries and has no pagination. `update-videos.cjs` used to read that window and nothing else, so whenever the scheduler slipped (or a channel posted >15 videos in the gap — Professor Zakaria posts ~5–7/day) the videos in between aged out unseen and were lost for good; every failure was a `::warning::`, so the run stayed green and the site just looked stale. `tools/video-catchup.cjs` now fills that hole: when the newest *feed* entry is more than `STALE_HOURS` (**24 h**) newer than the newest entry **stored for that channel**, the updater walks the channel's `/videos` list through `youtubei/v1/browse` continuation tokens (no API key, no dependency) until it reaches an already-known video id, and appends what it found (`CATCHUP_PER_CHANNEL`, default 60, `CATCHUP_MAX_PAGES` 8). Titles come from the list, dates from the channel's own RSS inside the window, and from the keyless `yt.lemnoslife.com` replica outside it — **a date is never invented**; when neither source answers the row keeps an empty `publishedAt` and sorts last. `addSince`, the blocklist and `MAX_NEW=80` still apply. Each channel also records `lastLatest`/`lastCount` in `tools/video-channels.json`, and if a channel's feed has something newer than its stored newest while the store is more than 24 h behind, the run prints `::error::` — a stalled pipeline can no longer look green. Tests: `node tests/video-catchup.cjs`-style fixtures live in `tests/video-catchup-integration.cjs` (lost ids return, no duplicates on a second run, `::error::` only while truly behind), `tests/video-catchup-writing-limits.cjs` and the pre-existing `tests/video-blocklist-integration.cjs` (which now copies the new module into its temp tree).
- **Publish:** when videos were added, the workflow commits `youtube-videos.json` + `stats.json` and then calls `POST /repos/{repo}/pages/builds` (`continue-on-error`) so the deploy does not wait for the default Pages trigger. `live-status.yml` does the same after it commits `live.json`.
- **One-click refresh:** `workflow_dispatch` is enabled — Actions → «Update video list» → Run workflow. Documented in `site-notes.md`.
- **Home page:** the former latest-video strip and the separate four-card guidance section were removed by the owner. The video gallery remains at `videos.html`; the independent daily reading still rotates through its inert `#daily-reading-templates` template in `index.html` using `features.js`.
- **Badge window is single-source:** `window.DAWAHX_NEW_DAYS = 3` in `app.js` (top, after `ASK_ACTION`); `youtube-gallery.js` reads `window.DAWAHX_NEW_DAYS || 3` and the home strip uses the same value. Change the number there only.
- **WebSub (optional, instant):** `tools/websub-worker.js` is a dependency-free Cloudflare Worker (not loaded by any page). `GET /websub` answers the hub's `hub.challenge`, `POST /websub` verifies `X-Hub-Signature` (HMAC-SHA1 with `HUB_SECRET`, skipped when unset), extracts `<yt:videoId>` entries and calls `POST /repos/{REPO}/dispatches` with `event_type: youtube-upload`; `/subscribe` and the daily `scheduled()` handler renew the channel-feed leases (5 days, one per channel). `update-videos.yml` listens to `repository_dispatch: types: [youtube-upload]`. Env: `VERIFY_TOKEN`, `HUB_SECRET`, `GITHUB_TOKEN`, `REPO`, `URL` (the Worker's own address, used for `hub.callback`). Reviewed with a mocked `fetch` (15 checks: challenge, bad token/signature, dispatch payload, XML entities, no-entry push, GitHub failure → 500 so the hub retries, lease renewal for every channel). Bengali step-by-step in `site-notes.md`.

## Series, discovery and reader features
- `node tools/build-site-data.cjs share` produces `series.json` and series links in article landing pages. `node tools/build-series.cjs` builds `series.html` and the flat-root `series-<id>.html` indexes. Titles are matched conservatively; groups with duplicate part numbers are excluded as ambiguous, so this is not a complete catalog of every series. Never delete the ambiguous source records.
- `node tools/build-faq.cjs` builds `faq.html` with 30 full visible Q&A pairs and matching FAQPage structured data; it does not claim to mark up the entire library. `node tools/build-topics.cjs` builds the eight `topic-*.html` hubs from `tools/topics.json`. `node tools/build-discovery.cjs` creates the source and recent-publication data/pages. Publication dates are not import dates; do not label them as such. `cross-links.json` is manually curated and must reference actual local text keys and video IDs; do not present unreliable automated title matches as verified related content.
- `node tools/build-sitemaps.cjs` builds `sitemap.xml` as an index, `sitemap-static.xml` and the article chunks, and `robots.txt`. A `lastmod` is emitted only for unchanged tracked HTML with a Git modification date; do not use publication dates as modification dates. Run this after generating pages.
- `features.js` provides the daily sourced reading, reader series links, correction link and browser-local progress (`dawahx-progress`); `quote-card.js` creates shareable PNGs locally without uploads; `discovery.js` renders publication/source lists. Saved progress is local to the browser. The source and recent pages load local JSON only; no YouTube metadata is fetched by the browser.
- `tools/build-feed.cjs` links video entries to `videos.html?v=<id>`, not `read.html?v=<id>` (the latter is restricted to the `SITE_VIDEOS` allowlist). The gallery verifies the id against its local video catalog before displaying it.

## Video availability maintenance
- `tools/audit-videos.cjs` runs in the existing video-update workflow every six hours. The RSS feed only contains recent uploads and cannot establish that an older video was deleted. The audit checks up to 250 catalog IDs per run plus up to 80 pending confirmations, via YouTube's server-side oEmbed endpoint. Up to 50 recent uploads are prioritized; the rest rotate through older IDs. It classifies a 404 as unavailable, not proof of deletion; 401/403/429, timeouts, malformed responses and other failures are unknown. Three 404 observations at least 20 hours apart spanning at least 48 hours are needed before removal. Systemic failures and a widespread 404 spike fail closed. A full 9,000+ video scan takes days, not minutes, and GitHub scheduling may be delayed.
- `tools/video-blocklist.json` holds manually confirmed removals; the updater never re-adds these IDs even if an old RSS feed still contains them. Restoring one requires a deliberate edit of this file. `tools/video-audit-state.json` tracks a rotating cursor, pending observations and automatically blocked IDs. `tools/update-videos.cjs` honors blocked IDs so the feed cannot resurrect removed entries. Restoring a video that has become public again requires a maintainer to remove its ID from `blocked` and let the feed/import add it again. The audit updates `youtube-videos.json`, `stats.json`, curated cross-links and legacy catalog video rows; the workflow rebuilds the feed and recent data. Tests: `node tests/video-audit.cjs`. No browser-side YouTube metadata requests are introduced.
- **The console is rail-only and phone-first (2026-12).** The owner asked for the header strip to go, for the phone to work, and for a premium entrance: `admin.html` keeps one navigation — the left rail — and the horizontal tab strip (`.cm-bar`) is gone; the sign-in card's motion (2026-12) now includes a real depth scene: three rings on three Z planes, a glowing core, three travelling sparks and a lattice of six-faced boxes, all turning with the pointer at different amounts, plus a shockwave ring in the unlock burst and a ring recoil on a wrong password — every layer halts (and no layer disappears) under `prefers-reduced-motion`, the outermost ring and two boxes are dropped below 520px, and `node tests/admin-gate-3d.cjs` pins layers, keyframes, the reduced-motion and phone rules and the rule that the decoration never reads, stores or sends the password; the top bar survives only as the sub-900px bar that carries the drawer button, the bell and the theme switch. The signed-in owner, the theme switch and «বেরিয়ে যান» live in the rail; the old four-line rail note is a `<details>` disclosure. The gate is centred by a flex column (a stretched grid let its horizon canvas show above the card) with a one-shot `adGateIn`/`adGlowIn`/`adSheen` entrance, all switched off under reduced motion. Bugs fixed in the same pass: `admin.js` set `panel.hidden` before `panel` was initialised (every 401 path crashed), the burger/bell/sign-out/diagnostics had a listener in each script (two actions per press; the drawer is now `window.DawahxRail` in `admin-cms.js`), the review half's 401 never closed the page, the owner's video list was wiped on a failed fetch, and `loadCounts()` asked `/admin/own` for `status:pending` (no such state) so that badge read zero. `tests/one-console.cjs` now drives the drawer and pins the one-handler rule. `sw.js` v109.
- **Videos added from the console carry no channel name (2026-12).** «আমি নিজে যে কয়টা ভিডিও এড করবো, এই সকল ভিডিওর চ্যানেলের নাম ওয়েবসাইটে যুক্ত করার দরকার নেই শুধু ভিডিওটাকে যুক্ত করলেই হবে» — the owner adds a video, not a channel. `ai-worker/videos.mjs` never writes the `channel` column (it stays for old rows), `lookUp()` returns `{title}` only and drops the oEmbed `author_name`, and `GET /videos` returns `{id,title,published_at,added_at}`. `youtube-gallery.js` gives panel videos `channelTitle:''`, so their card has no channel badge at all (the catalogue's own cards keep theirs) and they are left out of the channel chips; `admin-cms.js` shows the video's own date first and then the added-at date. The back-catalogue's own channel names are unchanged. `node tests/owner-videos.cjs` pins the whole path.

- **A video added from the console carries its own date (2026-12).** «আমি যখন ওয়েবসাইটে কোনো ভিডিও যুক্ত করব তখন ভিডিও যুক্ত হওয়ার তারিখটা দিয়ে রাখবে… সবকিছু তারিখ অনুযায়ী সাজানো» — the site is sorted by date, so a hand-added video is not pasted on top; it takes the place of its own published instant. Three sources, in this order: the date the owner types in the panel's `<input type="date">` (`#cms-video-date`, with «আজ» and «খালি করুন»), else YouTube's own published date read once at add time from the watch page's microformat (`cleanInstant`/`instantFrom` in `ai-worker/videos.mjs`), else nothing — an empty column, never a guess. A day-only value (YouTube often gives no time) becomes **noon in Dhaka**, so the calendar day can never shift; a date that does not exist, an impossible one, or one more than 36 hours in the future is refused. The gallery merges the panel list into the catalogue **by instant** (`instantOf`: published date, else the add time) instead of putting it first, and a card with no published date says «… যোগ হয়েছে» rather than inventing one. `node tests/video-date-order.cjs` pins the order and the no-fake-date rule; `tests/owner-videos.cjs` pins the Worker side.
- Article landing generation preserves validated original URL, date and author from `texts/`. All 24,045 landing pages were regenerated by the automated import workflow; later updates are rebuilt by Build site data on main.

- The owner confirmed permission to republish the six named publishers’ current and future texts. At the owner’s revised request, the recent-text import was a **one-time** snapshot, not a scheduled auto-import. See `tools/new-text-import-report.json`; the Insight Zone featured article retry returned HTTP 403 and was not imported. Source access can vary.

## Source-browser and video performance
- `tools/build-discovery.cjs` keeps `source-data.json` as the authoritative complete index and emits `source-index.json` plus `source-<code>-NNN.json` chunks (250 titles per file). `discovery.js` fetches only the selected source's first chunk initially; search scans remaining chunks in small batches and offers retry on failure. Workflows that run the builder must stage the index and chunks, including deletions. `node tests/source-shards.cjs` verifies exact parity and order.
- Video topic classification in `youtube-gallery.js` runs in short deferred batches after the first cards render. A topic selected before classification finishes waits without blocking; channel and search state remain available. Do not replace this with a synchronous full-catalogue regex pass.
- The service worker keeps its offline precache but fetches at most three files at once on install. `node tests/sw-precache.cjs` checks the limit and optional-fetch failures.

## Assistant Worker previews
- `ai-worker/wrangler.toml` configures production and Cloudflare Worker Previews separately: preview `AI`, `RATE_LIMITER`, and `ALLOWED_ORIGINS` must be explicitly configured because previews do not inherit production bindings. Preview rate-limit namespace 1002 is separate from production namespace 1001; Workers AI inference may still use the account's quota. CORS remains limited to the existing site origin. The website's assistant URL still points to production; a preview deployment does not automatically redirect website traffic to the preview Worker.
- The root `wrangler.toml` mirrors `ai-worker/wrangler.toml` with a root-relative entrypoint so `npx wrangler preview` can discover the same Worker config from either the repository root or `ai-worker`. Keep the two configs in sync (the preview configuration test enforces exact parity except for the entrypoint). This root config is also discovered by other Wrangler commands run from the repository root; it targets the same production Worker and bindings. An explicit preview command can also use `--config ai-worker/wrangler.toml` when rooted at the repository root. Keep the existing Cloudflare production build command unchanged.
- `node tests/assistant-preview-config.cjs` checks required binding names, limits and origin isolation. `npx wrangler@4.166.0 deploy --dry-run` in `ai-worker/` checks bundling and production bindings; it does not validate a live Preview deployment or real AI inference. The opt-in `worker-preview-smoke.yml` runs on `[preview-live-check]` pushes to arena branches and checks preview CORS, required bindings and a fixed direct Quran lookup without model inference. It uses the existing branch preview URL, which must already be deployed; this is not an AI answer quality test.

## Assistant retrieval limits
- The assistant searches the article index, Quran translation index, and hadith index before generating grounded answers. Results are lexical, bounded candidates, not proof of relevance or an exhaustive search; only excerpts reach the model. Video titles may be suggested but their audio/transcripts are not searched. Exact numbered scripture lookup intentionally returns the direct text without a whole-site search and is marked limited. Source failures, partial searches, and model outages must remain visible.
- Bengali spelling is not standardised in the sources, so `fold()` in `ai-worker/topic-search.mjs` maps each accepted pair to one searched spelling: ওমরাহ/উমরাহ, তেলাওয়াত/তিলাওয়াত, জুমআ/জুম্মা/জুমা, রাক‘আত/রাকআত, ফযীলত/ফজিলত, সাহারী/সেহরি, হজ্জ/হজ, আক্বীক্বা/আকিকা, বন্টন/বণ্টন, and the transliteration য for জ (ফরয, ওযু, রোযা). Ayn/hamza marks are dropped and doubled letters collapse. The ্য conjunct (অবাধ্য) is a different sound and must stay unfolded. This is candidate discovery only: it never asserts that two words mean the same thing, and the cited source text is still what reaches the model. `tests/assistant-spelling-variants.cjs` pins these pairs and the real-article retrieval that depends on them.
- `topics()` keeps the written form as a topic and adds only the case-ending stem (দিনের/দিন, জুমার/জুম, গর্ভবতীর/গর্ভবতী, locative মিনায়/মিন) as an extra searched spelling inside the same topic; it must never become a second required topic. Table matches (INFLECTIONS/CONCEPTS) keep exactly their listed forms. বাবা and মা share one closed topic because a parent-rights question is about the same pair; the general concept entry for মুসলিম is still skipped for generic asks. `score()` folds each searched form as well, so a source that writes তাহাজ্জুদ as তাহাজুদ is still matched.
- Article excerpts follow the same rule as the rest of the retrieval: prefer Bengali prose, keep the chosen window readable, and rank a passage by how many query topics it (or the next two pieces) covers, so a numbered answer list is not replaced by the one sentence that repeats the most words. The candidate filter still requires every topic, so a longer excerpt cannot make an unrelated article count as evidence.
- Single-topic article discovery and up to 48 body-only candidates in six-wide batches improve recall. Six evidence slots are balanced across categories when available and filled from one category otherwise. Relevant candidate evidence is considered before routing to general chat; the model must still abstain when it does not support the question. Long article excerpts prefer a nearby match over equally scored distant terms. Never call this exhaustive or treat lexical proximity/citation syntax as semantic verification. `node tests/assistant-broader-retrieval.cjs` covers these behaviors along with real indexes and adversarial negatives.

## Dhaka prayer times
- Homepage prayer cards use the AlAdhan monthly calendar API for Dhaka coordinates 23.7104, 90.40744 with explicitly selected Karachi method 1 and standard Asr (school 0); the linked calendar's selected default settings have not been established. The city endpoint returned unexpected metadata coordinates in November 2026, so the coordinate endpoint is used and validated instead. The browser requests the third-party API directly. Times are estimates and must be checked against a reliable local schedule; Hanafi Asr differs.
- `prayer-times.js` validates complete months, date, timezone, method and school, updates on Dhaka midnight and resume, and caches valid monthly data for six hours in memory. It shows no stale times when data cannot be fetched or validated. After Isha it uses the next day's Fajr, including the next month at month end.
- `node tests/prayer-times.cjs` checks API response validation, known calendar samples, Dhaka midnight, next-day Fajr, errors, races and retry behavior. Also run with `TZ=Pacific/Honolulu` and `TZ=Pacific/Kiritimati`. The opt-in `prayer-live-smoke.yml` checks the public API, site CORS and a fixed calendar sample; it does not guarantee future availability or local schedule agreement.

### Reader assistant and section names
- Quran and Hadith readers load `reader-assistant-search.js` followed by `assistant.js`, not `app.js` (their independent shell already owns menu, theme and service-worker handlers). The reader search file is generated from `app.js` by `node tools/build-reader-assistant-search.cjs`; after any change to its search implementation regenerate it, and check with `node tools/build-reader-assistant-search.cjs --check`.
- The assistant can clear its in-memory conversation and history with “নতুন কথোপকথন”; this control is disabled while a request is in flight. It does not change the server model or turn bounded lexical retrieval into exhaustive search. The existing source limitations, exact-number lookup and partial-failure disclosures remain important.
- Section labels in the shared navigation, footer, homepage, manifest and generators are “নাস্তিকতা বিষয়ক প্রশ্নোত্তর” and “ইসলামিক প্রশ্নোত্তর”; preserve actual content-type labels and source publication names. Existing standalone `s/` article breadcrumbs remain the old labels until their next full share rebuild; do not rewrite 24,000+ generated pages just for labels without considering the patch-size limit. `tools/build-site-data.cjs share` emits the new labels on regeneration.
- Longer section names wrap within compact desktop menu items; the mobile menu remains below 1100px. Keep `style.css`, `effects.js` and `scripture-shell.js` breakpoints synchronized. `node tests/reader-assistant-section-names.cjs` checks labels and generated search synchronization; `tools/check-reader-assistant-browser.cjs` checks both reader shells with real local search and a mocked Worker, including reset and partial outage (not live inference).

### Services link placement
- The shared header menu has ten links and intentionally excludes `services.html`. The services page remains available from the footer quick links on every shared-shell page, including the Quran and Hadith readers. Generated topic and series pages inherit the shell from `questions.html`; keep this placement when regenerating them. `node tests/menu-order.cjs` checks both the menu order and the footer link.

### Desktop navigation spacing
- The desktop header spaces its ten links evenly with a minimum 6–7px gap and a bounded menu width, so labels do not crowd together. Text is 14px at 1100–1199px, 15px at 1200–1559px and 17px above that; the two longer section labels may wrap inside their own links. Keep the mobile menu unchanged and verify both the shared header and scripture readers at the 1100px, 1199/1200px and 1559/1560px boundaries, including fallback fonts. `tools/check-responsive-browser.cjs` asserts size, minimum spacing and no overlap.

### Assistant source coverage (2026-11)
- The assistant finds relevant site pages as well as article/scripture candidates, with bounded search; a candidate or citation alone is not proof that a generated answer is correct. Site pages are evidence for site features, not religious proof. The UI makes one Worker request per question and retains no-claim/no-source and partial-outage disclosures.
- Direct numbered hadith lookups additionally support the DAWAH X reader's Nawawi and Muwatta Malik books. `tools/build-assistant-local-hadith.cjs --check` verifies the generated position-only locator against actual reader shards; the Worker validates the exact row before quoting. 109 Malik entries have no Bengali text, including the two numbers outside section metadata ranges, and must fail closed. Reader credits and edition/numbering cautions must remain. Topic search does not cover these two additional books; do not claim complete nine-book topic coverage.
- Live smoke uses fixed public questions, stores responses for manual citation review, and retries an HTTP 429 once after the rate window; it consumes inference and does not guarantee semantic correctness. Everyday chat is intended for social interaction, not unsourced factual answers, but model instructions are not a hard factuality guarantee.
- Real preview review 2026-11: passing citation/count smoke is **not** semantic validation. In run 45578745460, the model contradicted its own camel-urine safety warning, attributed a companion's statement directly to the Prophet, quoted a Quran verse without an independently cited Quran source, and listed fasting invalidators not supported by the cited Q&A. Outputs from this run were reviewed against `texts/008.json`, `texts/2a2.json` and relevant cited texts. Do not represent generated answers as reliably correct or release the new Worker solely because the smoke passes. The camel-urine query now returns an exact labelled source quotation with safety warning and no generated medical interpretation; direct scripture-attribution guards also fail closed in common cases. These checks do not solve general unsupported claims; further mitigation and live source-by-source review are required before production release.

## Quran English and audio / hadith browsing
- The English translation is Saheeh International, published by Noor International Center, QuranEnc `english_saheeh` v1.1.2; `tools/build-quran-english.py` pins and validates the exact source snapshot and writes both unmodified verse text and unmodified English footnotes. Credit, version, source terms and freshness duty are in `scripture-credits.md`. Search and every per-surah file must contain exactly the same text.
- Verse and full-surah audio share one on-demand player. Individual verses stream `Yasser_Ad-Dussary_128kbps/SSSAAA.mp3` from EveryAyah; full-surah playback streams the same reciter's whole-surah `SSS.mp3` from QuranicAudio (listed as EveryAyah's original source) without file-switch delays. No audio is stored here. Show full-surah play/pause status, not an invented current ayah number: no verified verse timings are provided. Playback persists while navigating within the same surah; switching to single-ayah playback cancels full-surah mode, and navigating to a different surah or page stops it. Show a useful error and allow retry on network/media failures; streaming may still buffer. Preserve both credits; QuranicAudio describes personal use and does not establish blanket republication rights. The optional `quran-audio-live.yml` checks source catalogues and representative HTTP responses, not complete religious performance or future availability.
- Hadith section, weak/fabricated filters and search auto-load more as the reader scrolls; do not reintroduce the removed «আরও দেখুন» buttons. The user now requests iHadis explanations for weak/fabricated hadith, reversing the earlier removal. `scripture-hadith-reasons.js` currently has 22 individually matched entries across three books, not exhaustive coverage. Show source-attributed notes only when book, internal ID, exact Arabic and the recorded weak/fabricated grade agree; never invent missing reasons or infer that similar narrations share a chain. Preserve the existing source texts, grade labels and attribution. The user confirmed permission to republish iHadis explanations; its terms also reserve third-party rights, and the precise scope was not independently verified.

- iHadis comparison: Ibn Majah internal 21 has one Bengali phrase corrected at display/search/copy time, guarded by exact original Arabic, Bengali and grade; original gzip stays intact. Keep visible correction attribution and distinct iHadis grade discussion; do not silently overwrite or claim exhaustive review. Muslim local ID 93 is iHadis number 1, so never assume numbers align.

### Current hadith edition (supersedes the earlier 9-book and 22-note sections)
The reader now uses the seven-book Ebrahim Ead dataset, pinned to `c2ade0610877453c854e10db8e80a9c6864bf0f3`. Generate via `node tools/build-ead-hadith.cjs <ead/assets/hadith/data> <commit>` and rebuild the assistant candidate index with `tools/build-hadith-search.cjs`. 40,349 source records in 361 shards preserve source numbers, narrator, grade, notes/tahqiq and subsection; 255 lack Arabic, and Mishkat 4457 is absent in the source. Some source numbers occur more than once: don't treat them as unique IDs. Reader route `#/hadith2/<book>/<internal-position>` and versioned bookmarks deliberately isolate the earlier edition; `#/hadith/...` must not silently resolve to a new narration. Old bookmark IDs remain accessible on the saved page and in backups. The assistant no longer uses the removed Malik/Nawawi reader editions. See the current section at the top of `scripture-credits.md` for attribution and limits.

### Darimi older mirror (2026-11)
- The reader additionally contains 3,542 records from an older Tauhiderdak mirror labelled as HadithBD, not the current HadithBD collection of 3,546 records. Its headings 113, 914 and 3312 each occur twice, while 114, 915 and 3313 are absent as headings; never silently renumber or claim current-source completeness. `darimimirror` has separate internal position IDs; source links lead to the mirror article, not an assumed modern HadithBD number.
- Rebuild in order: EAD importer, iHadis importer, then `node tools/build-tauhiderdak-darimi.cjs`. The pinned WordPress snapshot is `tools/tauhiderdak-darimi-posts.json.gz`; `tools/extract-tauhiderdak-darimi.py` checks its SHA and structure. Original paragraphs are preserved in each record's full-text notes; selected Bengali and Arabic display can repeat source passages. See `scripture-credits.md` for attribution, confirmed-user permission claim and limits. AI assistant's separate hadith search does not index the mirror.
- Do not imply that Ibn Khuzaymah, Ibn Hibban or the remaining HadithBD Hadith Sombhar records have been collected. The 2013-entry iHadis Sombhar book remains unchanged.

### DBHT 7 alternative source investigation (2026-11)
- DBHT's 2017 software announcement at `https://www.waytojannah.com/blog/2017/12/25/dbht-hadith-software-version-7/` advertises 3,902 Hadith Sombhar and 2,000 Silsilah Da'ifah records. Its linked Google Drive zip (`1pc5bcP4ADxkYcWU2McPuSY5yU-tLUcpR`) contains an old offline WordPress installation; this is a potential alternative source, not yet integrated or a verified match to the present HadithBD editions. Free sharing of the software does not establish third-party translation republication rights; the user confirmed permission for HadithBD, not independently verified for DBHT's distinct compilation.
- On an isolated GitHub Actions runner, `remotezip` selectively read the zip directory and the three `iwpserver/dbdir/wordpress/wp_posts.{frm,MYD,MYI}` files without running bundled executables. A separately installed MariaDB with `--skip-networking` read the MyISAM table; only published post titles and samples were inspected. Never publish the entire database: it contains unrelated content and personal contact information in the problem/contact tabs. The bundled `_database.sql` snapshot was older and omitted the Sombhar posts; do not mistake it for the current table.
- A **preliminary title-based** inventory identified 3,899 Sombhar candidates and 1,998 weak/fabricated candidates, not validated hadith counts. Sombhar titles lack apparent numbers 119, 168, 380, 552, 891, 1116, 1657, 1836, 2751, 3550 and 3551, with repeated title numbers 169, 275, 553, 1115, 1837 and 2503, plus an outlier 35451. Weak/fabricated titles lack apparent numbers 90, 204, 363, 691, 732, 759, 799, 1226, 1285, 1319, 1391–1399 and 1991 and contain repeated numbers. These are title anomalies, not proof of missing content: reconcile each against the body before assigning numbers. No dataset was imported.
- Each candidate has Bengali and Arabic tabs, but content presence/completeness has not been validated globally. Some notes include Arabic mixed with Bengali; e.g. Sombhar 3902's Bengali tab includes biographies appended after the narration, and weak/fabricated 1 includes a long discussion. Preserve full relevant source text and attribution, but exclude unrelated contact/feedback tabs. Sombhar 2597 and weak/fabricated 1 correspond broadly to the current HadithBD entries with wording or formatting differences; two samples do not prove full alignment. Do not silently replace iHadis Sombhar or assert identical numbering, completeness, source grades, or independent authenticity review.
- Next work, if rights are established: selectively extract and pin only the relevant data tabs on the runner, validate all row text and title/body numbers, distinguish anomalies and duplicates with internal IDs, compare representative entries against HadithBD, create a separate reader collection with clear provenance and warnings, test generation/search/notes/responsiveness and maintain the existing editions. Ibn Khuzaymah and Ibn Hibban were not found in the title inventory and remain uncollected.
- Follow-up DBHT structural inspection: `tools/inspect-dbht-hadith.py` and `tests/dbht-inspection.py` compare title and Bengali-tab heading numbers and report language/tab anomalies without exposing contents or contact tabs; `tools/dbht-coverage-report.json` is a preliminary aggregate report generated from the live archive, not a pinned snapshot or evidence of completeness. The report selects 3,900 Sombhar candidates, including one unnumbered index, and 1,998 weak/fabricated candidates. It detects 12 and 36 title/body-number disagreements respectively; numbers 119, 380 and 1657 (Sombhar) and 1226 and 1396 (weak/fabricated) appear in neither detected title nor body headings. It flags 63 and 3 Arabic-tab texts without Arabic respectively, but malformed markup, parser limitations or different content layouts require manual review. Do not blindly merge title/body numbering or infer a corrected complete edition.
- The requested Tauhiderdak Islamic-books page lists many Bengali tafsir editions by different publishers. Its metadata can disagree with available volumes: `tafsir-usmani` describes seven volumes but links only 1, 2 and 7. The Quran reader already has QuranEnc's Zakaria translation and 3,608 short notes (see credits); this is not all the requested books. QuranEnc and individual PDF publishers have distinct terms; a freely viewable PDF is not in itself permission to redistribute each Bengali translation. No Islamic-books section or newly hosted PDFs have been added yet.

- DBHT 7 selected Bengali/Arabic tab snapshot `tools/dbht-hadith-posts.json.gz` yields separate `dbhtsombhar` (3,898) and `dbhtdaif` (1,998) reader editions via `tools/build-dbht-hadith.cjs`, not verified as complete or identical to HadithBD. Batch sections are not chapters. Keep title/body number anomalies, duplicates and missing text visible; grade filters use only isolated explicit labels, not guesses. Source rights for DBHT publisher/translation and public republication remain unverified; see `scripture-credits.md`. These editions are not indexed in the AI search worker.

### Reader comments and submitted articles (2026-12)
- Two reader-written sections store text in two D1 databases: `/comments` → `dawahx_comments` (table `comments`) and `/submit-writing` → `dawahx_writings` (table `submissions`). Bindings are `COMMENTS` and `WRITINGS` in `wrangler.toml`; previews deliberately have no D1 binding, so a preview can never write into the production tables. Schema and setup: `ai-worker/comments-schema.sql`, `ai-worker/submissions-schema.sql`, `ai-worker/d1-setup.md`.
- Comments are moderated by design: a new row is inserted with `status = 'pending'` and only appears in the public `GET /comments?article=<14-hex>` list after the owner approves it in `admin.html`. Rejecting a comment hides it again. Never add an auto-approve path or a public endpoint that returns pending rows; the owner's approval is the only publication step.
- **Text limits are counted in characters, so the byte caps must allow for Bengali (fixed 2026-12-02).** A Bengali character is three bytes in UTF-8, so 20,000 characters is ~60,000 bytes. `submit-writing.mjs` used to read its JSON body with `readJson(request, 40000)`; every article longer than **13,266 characters** was killed with `413 too_large` before it reached the 20,000-character check, and the page showed the generic «লেখাটি জমা নেওয়া যায়নি» because the client had no mapping for either code. The cap is now `BODY_MAX * 3 + 4096`, an over-long body answers `{error:'body_too_long', max, length}` instead of being silently truncated, and the form shows the real count («আপনার লেখায় ৬৭,৭৭২ অক্ষর আছে, ৪৭,৭৭২ বেশি»). The counter now has `data-tone="over"` (red, no tick) past the max and `"near"` from 90 %, both themed and switched off under reduced motion. `questions.mjs` and `own-articles.mjs` got the same 3-bytes-per-character caps. `tests/writing-form-limits.cjs` drives the real `submit-writing.js` in a `vm` DOM and pins every message; `tests/video-catchup-writing-limits.cjs` pins the byte/character maths.
- Submitted articles are never published by the API. `POST /submit-writing` only stores a row; there is no route that makes a submission public. Publishing stays the reviewed import: `tools/manual/` + `node tools/add-texts.cjs` + `site-data`/sitemap rebuild. Do not add an "approve = publish" shortcut.
- Reader text is always plain text: the browser inserts names, bodies and notes with `textContent` (never `innerHTML`), and `comments.js`/`admin.js` must stay that way. The server also refuses link-heavy, repeated-character or blank text.
- Privacy: no raw IP is stored, only an hourly-rotating salted hash used for duplicate and rate checks. `COMMENT_LIMITER`, `SUBMIT_WRITING_LIMITER` and `ADMIN_LIMITER` are per-location limits, not global caps. The writer's email is stored only to reply and is returned only to the password-protected review page; never render it on a public page.
- `ADMIN_PASSWORD` is a separate Worker secret from `OWN_WRITING_PASSWORD`; without it the review routes fail closed with `503`. The password is compared through fixed-length digests, is kept in memory only by `admin.js` (no localStorage), and `admin.html` is `noindex` with no menu link.
- The comment block is generated into every `s/<key>.html` and into `read.html` by `tools/build-site-data.cjs share`; `app.js` sets `data-article` per article and hides the section when an article fails to load, so a page can never show another article's thread. `comments.js` loads the list only when the section scrolls near the viewport. `tests/reader-comments-and-submissions.cjs` pins moderation, plain-text storage, owner-only review, and the footer/article wiring with an in-memory D1 double.

- Deployment visibility, added after a reader comment vanished without a trace: `GET /version` answers **without** an `Origin` header (a plain browser tab sends none), returns `{ok, build, routes}` and exposes no configuration. Use it to prove which Worker build is live: a `404` or an HTML page means the deployed build predates the reader routes and no comment can be stored. Do not add data or secrets to this route.
- `moderateComments`/`reviewWritings` also accept the admin secret as an `X-Dawahx-Token` header, percent-encoded because HTTP headers are byte strings and the secret may be Bengali. This keeps the owner's own review page reachable if `ALLOWED_ORIGINS` no longer names the site origin; it grants nothing to a caller who does not know the secret, and the routes still compare the password in the body. Never widen the gate to a header that any caller possesses.
- `admin-diagnostics.js` (loaded only by `admin.html`) probes `/version`, `/comments` and `/admin/comments` and maps each real HTTP status to one sentence: `404`/HTML → stale deployment, `403` → allow-list, `503` → missing D1 binding, `401` → wrong `ADMIN_PASSWORD`, `429` → rate limit, `200 + 0 rows` → the list is genuinely empty. It reads the password from the gate field, stores nothing and prints no guess; keep it that way, and never report a `200` that is not JSON as healthy.
- **The owner console is one page (2026-12).** `admin.html` is the single console: dashboard, content, YouTube/videos, and the four review sections (comments, questions, submitted writings, own articles). `cms.html` was deleted; nothing links to it and `sw.js` no longer precaches it. `admin-cms.js` is the page router (`.cm-view` panels, top-bar pill, videos, pending counts) and dispatches `dawahx:section` so `admin.js` opens the matching review section; `admin.js` owns the review lists, the filters, the own-writing editor and the one sign-in (`window.DawahxConsole.signIn`), and dispatches `dawahx:unlocked` / `dawahx:locked` so both halves open and close together. Keep it that way: one gate (`#admin-gate`), one session, one request per unlock (the first list is reused, not re-fetched). One `<h1>` in the dashboard header — a view header is `<h2>`. The inline `#ad-merge` style block holds the layout fixes (grid children `min-width:0`, no horizontal strip, wrapping long text, sticky bar under the top bar); `tests/one-console.cjs` drives the real page in jsdom and is run by the `scripture-reader` CI job with `NODE_PATH`, and skips with an honest line when jsdom is absent.
- `comments.js` must read `data-article` **at submit time**, never once at load: on `read.html` `app.js` fills it only after rendering, so an early read left the submit handler unbound and the browser reloaded the page, silently discarding the comment. The submit is always intercepted and a `MutationObserver` waits for the attribute. `tests/reader-comments-key-timing.cjs` fails on the old behaviour; `tests/comments-deployment-visibility.cjs` pins `/version`, the owner token and the diagnostics map.
- `islamic-books.html` is the Islamic books catalogue with **two sources**: 10 Tauhid Library flipbook categories (102 PDFs, read in the vendored PDF.js reader) and 14 islamicboisomahar.in category pages (752 Google Drive files, shown in Drive's own `/preview` iframe) — 24 collections, 854 books/volumes, 742 Drive files, 10 blog-page links, in `islamic-books-catalog.js`. Build with `node tools/build-islamic-books.cjs` from `tools/islamic-books-source.json` (Tauhid) plus `books-source/islamicboisomahar/*.tsv` (4 tab columns: group ⇥ title ⇥ author ⇥ Drive id **or** the source's own blog URL; pinned row counts per file, 752 rows). Regenerate a TSV from saved `fetch_page` chunks with `node tools/parse-islamicboisomahar.cjs <slug> chunk0.txt …`; it keeps only Drive ids and islamicboisomahar links, refuses duplicate rows from a re-fed chunk and never drops intentional duplicate Drive ids. The catalogue, `islamic-book-collection.html?collection=…`, and `islamic-book-read.html?book=…&page=…` are separate shareable pages; legacy catalogue hash links redirect to the reader. Reading progress stays in local storage and only for PDF items (Drive preview has no page memory). It is a file index with an embedded reader, not an ayah-indexed tafsir and not AI-indexed. PDF.js 4.2.67 is vendored in `books-pdf*.mjs` with its license; PDFs stay at book.tauhiderdak.com and Drive files stay in Google Drive, nothing is copied into this repository. Data availability and individual editions are not independently verified; the user says republication permission covers the selected editions. Exact caveats in `islamic-books-credits.md`. Keep source spellings, category gaps and edition distinctions; never claim complete sets. `tools/check-islamic-books-reader.cjs` exercises both readers with mocked loads; `tests/islamic-books.cjs` verifies source mapping; `tests/islamicboisomahar-parser.cjs` pins the parser.
- Main navigation now includes `islamic-books.html` after Hadith on all shared pages. Update `tests/menu-order.cjs` and responsive layout checks if it changes. New root pages require sitemap and service-worker updates.

- Shared footer quick links include Islamic books immediately after Hadith on every shared-shell page, including generated pages and both scripture readers. Keep `questions.html` as the generated-shell source, update `tests/footer-quick-links.cjs`, and bump the service-worker version when the shared footer changes.

### Assistant book-catalogue evidence and limitations
- The Worker can fetch and validate the published `islamic-books-catalog.js` as JSON for questions about site book inventory; it passes the listed collection names and volume names as catalogue metadata, not PDF text. `islamic-books.html` is the clickable citation and fallback provenance links to the pinned JS snapshot. Source outages or malformed data are disclosed as `site_pages` failures. Catalogue metadata does not establish PDF contents, full editions or religious rulings; PDF contents and videos are not indexed for AI. The assistant topic-search index still covers only seven EAD hadith collections, not all 28 reader collections. Direct lookup is similarly limited. Do not claim that all books were searched or all answers verified. `tests/assistant-books-catalog.cjs` checks actual inventory, gaps, follow-ups, source failures and fallback with a mocked model; semantic quality requires separate real-model source review.
- Home scripture card displays 28 reader collections, while the former 9-book label and assistant welcome claim about direct Nawawi/Malik lookups were stale. Keep the display consistent with `scripture-manifest.json` without claiming completeness of any edition. Three exact, simple inventory questions have deterministic, cited responses derived from the validated catalogue without model inference; broader or mixed questions still use the grounded model or abstain. The opt-in live smoke uses only public fixed questions and does not train or guarantee the model.
- Preview review: GitHub Actions run `45737341507` attempted direct Quran/Bukhari and 16 public sample prompts. Direct Quran/Bukhari and the safety/source-quote cases returned, but most open-ended generated answers failed with Workers AI daily quota (`model_unavailable`, HTTP 502); semantic quality is therefore not verified. Follow-up run `45738172824` verified the two direct lookups and three exact deterministic catalogue questions against the actual preview; it does not validate open-ended model inference. Re-run broad live review after quota resets and check each generated claim against its cited original source before deployment.
- A further broad preview review in run `45738692020` confirmed the account's Workers AI quota was still exhausted: open-ended inference questions returned `model_unavailable` / HTTP 502. Direct Quran and Bukhari lookup and the three fixed catalogue responses still worked without model inference. General response correctness and quota restoration remain unverified; never count a source link alone as semantic validation.

### Unified reader search and book controls (unreleased branch)
- `search-all.html` is a separate, bounded browser search across the Bengali Zakaria translation / Arabic Quran, all 28 local hadith-reader editions, site article candidates, and the **854** book/volume titles of both book sources (title, writer and imprint; PDF contents are **not** searched, Drive files are not opened). Results are candidates, not answers; source text and edition must be checked. Search has limited matching and result limits; common hadith terms check at most 24 original shards and disclose the limit or failed fetch. This is separate from, and does not increase, the AI Worker's seven-book topic search. Writer matches are real matches: `উসমানী` returns the 3 তাফসীরে উসমানী volumes plus 4 books written by Shafi Usmani, and `tools/check-unified-search.cjs` pins 7.
- `node tools/build-unified-search.cjs` deterministically builds the 32 prefix/posting files, record locator and Quran data in `unified-search/` from existing reader snapshots. Hadith postings are candidate-only; `unified-search.js` fetches each original gzip shard, validates shape and matches the source text before showing a result, and links to the reader internal position rather than assuming source numbering equals record IDs. Keep partial editions and their source labels distinct. `tools/check-unified-search.cjs` uses jsdom and exercises source validation, routing, bounded requests and outages. Site check regenerates and compares the index. Generated index weighs about 15 MB; Quran data is fetched only on search.
- The book reader's explicit per-page bookmarks and PDF zoom preference are stored in this browser only; reading progress remains independent and uses the existing key. There is no account sync, and clearing storage removes them. Bookmarks link to an exact PDF page; source PDFs remain remote and can disappear or change.
- `books-source-health.yml` is a scheduled read-only check of one rotating eighth of both book sources weekly (an eight-week cycle, 844 entries: 102 Tauhid PDFs and 742 Drive files). PDFs are checked for signature, byte range and CORS with at least 11 seconds between requests; Drive files only get their public `/view` page status (200/302 ok, 404/5xx fails), so a Drive file silently replaced by another one cannot be detected. It cannot prove all pages render or texts are correct; GitHub schedule/outages can be missed and failures require review. Site check is also scheduled weekly once merged. Form submissions stay mocked; no real question is sent by tests. No live AI quota recovery or source-by-source model semantic review has been demonstrated by these changes.
- Branch validation: Site check run `45741198401` passed all five jobs, including 320/390/768/1280px Chromium layouts and mocked question submission. Live rotating PDF source check `45741198421` passed one batch (range signature/CORS only, not rendering or all 102). Broad actual Worker preview run `45741198285` again returned `model_unavailable, quota` on open-ended inference questions; direct Quran/Bukhari and deterministic catalogue responses returned. No account billing usage or quota adjustment was available to this check, and it does not establish semantic correctness of general answers.

### Search, PDF and backups (active work)
- Unified search allows selecting categories so unselected Quran and hadith datasets are not downloaded. A small explicit set of Bengali and Roman spelling alternatives is candidate search, not a claim of semantic equivalence; it remains bounded and source results must be checked. Hints for too-short hadith queries avoid claiming there were no matches. `tools/check-unified-search.cjs` tests selection, aliases, failures and source links.
- Scripture backup adds PDF reader's per-page bookmarks, progress and display scale. Imports merge existing bookmarks and preserve existing progress/settings; old backup files without books still work. Books remain local to the browser unless explicitly exported, and the import validates bounded IDs and page numbers. `tests/books-backup.cjs` covers round-trip and invalid input.
- Weekly PDF source health workflow additionally renders two pages of one live book in Chromium; signature/CORS checking continues as an eight-week rotating cycle. The opt-in `[books-source-check] [books-text-probe]` push probes three pages from each of three PDFs without publishing text. Counts alone do not establish extraction accuracy or indexing permission. Question-form browser tests use mock responses; no unsolicited messages are sent to the team.
- Production fixed-question live test `45917940592`: Quran/Bukhari direct lookup and several open-ended inference answers were returned, so an earlier quota outage was not universal at that moment; later samples returned HTTP 503 (cause not established), and one source-attribution guard rejected an answer. No account billing or quota configuration was accessible. Source review of generated answers found material problems: the tawhid answer repeats the internally contradictory claim in `texts/f6e.json` (which separately defines three different categories); the fasting answer lists illness, travel, pregnancy and combat under automatic invalidators although `texts/5f0.json` discusses situations in which breaking a fast is permitted; wudu and hand-placement answers omit that `texts/2a2.json` and `texts/a64.json` state particular views. Citation presence did not prevent these issues. Narrow answer checks reject two observed patterns and retry/abstain, but cannot prove general factual accuracy or scholarly consensus; do not deploy AI changes solely on mock/structural tests.
- Live PDF text feasibility `45917940581`: PDF.js `getTextContent()` on pages 1/10/60 of Al Bidaya volume 1 (740 pages), Ibn Kathir Islamic Foundation volume 1 (762), and Musnad Ahmad volume 1 (570) returned zero Bengali characters in all nine sampled pages; samples are not evidence about every page or all volumes. OCR with page-image comparison and careful human review is needed before claiming searchable text; no PDF contents have been indexed. The first source PDF's first and second pages rendered successfully in the reader, and one rotating PDF health batch passed.

### AI continuity, voice, share and offline (branch work; deployment not implied)
- The assistant sends up to four prior exchanges, constrained by the 15 KB client/16 KB Worker body limits. Grounded follow-ups use only earlier user questions as context, not previous assistant text as evidence; explicit topic changes stop inheritance. The personal-context matcher recognizes a few follow-ups, including travel; an unspecified “আমার ক্ষেত্রে যদি এমন হয়” asks for details. This is bounded heuristic context, not perfect memory or semantic verification.
- Browser SpeechRecognition is available only where supported, starts on an explicit microphone click, submits the recognized final text, and may use the browser vendor's service. Only voice-submitted questions attempt automatic browser Bengali TTS; stop, close and reset cancel it. Browser/device permissions, availability of a Bengali voice, and autoplay policies may prevent speech; no server-generated audio is implied.
- Assistant source selection restricts both Worker fetches and evidence to direct Quran text or hadith text. It does not search tafsir or certify hadith grades: seven EAD collections remain the AI topic corpus and source grades need checking. A mismatched explicit numbered source is rejected. Full-corpus coverage is not claimed.
- AI share links encode a truncated question, answer excerpt and up to three source links in a URL fragment. They are explicitly user-editable, unauthenticated snapshots, not trustworthy stored answers; the UI warns against sharing personal details. WhatsApp uses a direct share link and the native share sheet may offer Messenger, depending on device. Original site-article shares include a labelled introductory excerpt and direct article link.
- Service worker v84 precaches Bengali translations for surahs 108–114 in addition to existing Al-Fatiha. Newly saved article records are pinned separately from runtime cache, with a storage-failure message, and removed on unsave. Existing bookmarks are not automatically downloaded and browsers may deny/evict any cache. Offline prayer times require a previously fetched, validated Dhaka AlAdhan month; a cached calendar is revalidated, limited to 35 days, and visibly labelled when used. This is not a universal local timetable and depends on device time and stored data. There is no dedicated verified offline masnun-dua collection yet, nor any measured guarantee that every first visit loads in under one second.
- Three representative PDF text-layer probes found no Bengali Unicode on sampled pages; no OCR or verified page index exists for the 102 Tauhid volumes, and Drive files were never text-probed. Do not imply the model has consulted the books: the worker only sees titles/writers/imprints and says so in `bookCatalog()`'s header. A background unanswered-question tracker was added on request with a visible notice and per-browser opt-out; questions can contain sensitive personal data and are not anonymous. It does not run without a separately provisioned KV binding and isolated rate limiter. See `ai-worker/unanswered-setup.md` for retention, access controls, deletion, quota limits and deployment requirements; no match is not proof of a corpus gap.

- The tracker logs only standalone all-source completed searches with no candidates or explicit model abstention, never partial outages, verification/model failures, exact lookups, normal chat, source filters or follow-ups. Request logs contain no prior conversation/IP; best-effort masking is not anonymization. Records expire after 30 days. Local tests use in-memory KV only. Cloudflare credentials and a real KV namespace were not available in this environment; do not claim production collection is active.

### Header, sign-in card and the console sweep (2026-12-01, PR #154)
- **Main menu.** The shared header has ten links on every page that has `#menu` (237 pages): হোম · কুরআন · হাদিস · ইসলামিক বই · নাস্তিকতা বিষয়ক প্রশ্নোত্তর · ইসলামিক প্রশ্নোত্তর · ভিডিও · **প্রশ্ন করুন** · **প্রশ্নোত্তর** · **যোগাযোগ**. The «উত্তর» dropdown was removed on the owner's request (2026-12-02) — প্রশ্ন করুন and প্রশ্নোত্তর are ordinary links beside the rest, so `app.js` has no menu-group handler at all and the phone drawer shows all ten flat. Do not reintroduce a `div.menu-group` or a second nav script. Ten Bengali labels only fit on one line because `app.js` (and `scripture-shell.js`, for the Quran/Hadith readers, which do not load app.js) measures the last link against `.acts` and writes `--menu-fit` (never below 12.5px; re-run on resize, on `load`, after `document.fonts.ready` and from a `ResizeObserver` on `.bar`); do not compare `#menu.scrollWidth` with its own box — while the row overflows it still reports an equal pair; with the bundled font the row keeps `clamp(15px,1.02vw,18px)`, with the fallback font it steps down instead of sliding under the buttons. `tools/check-responsive-browser.cjs` asserts the 12.5px absolute floor and the 15px/17px floors when the web font is present.
- **No more two-line Bengali labels.** The old `#menu a[href="questions.html"]{white-space:normal;max-width:110px}` / `islamic-books` wrap exceptions and the shrink-to-14px rules are gone. The desktop row is one line from 1100px up at `clamp(15px,1.02vw,18px)`, and **1100–1279px** has its own rule (`header.top .bar{gap:8px;padding-inline:14px}`, `#menu{gap:6px}`, zero inline padding, `.fbp` hidden, wordmark `clamp(46px,3.5vw,52px)`) because the fallback font in that band is ~7% wider — without the web font the row used to slide under the buttons. `tools/check-responsive-browser.cjs` now measures the top-level row (links + `.menu-group-btn`), so it must stay at `expectedMenu.length-1` = 9 items, never 10. The desktop measurement block prints its own closing line — keep it; without it a broken run reached the end of the script and still exited 0; `.bar` is 68px tall (64px at ≤360px) and the wordmark is `clamp(46px,3.6vw,56px)` on desktop, 46px at 768–1099px, 40px ≤430px, 36px ≤360px. Measured 1920/1600/1440/1280/1100/1024/900/768/430/390/320: no sideways scroll, no clipped wordmark.
- **Sign-in card.** `admin-gate-3d.js` and its canvas are deleted (`sw.js` precache updated, `VERSION` bumped). The gate is now CSS-only markup: `.ad-gate-fx` (grid + orbit rings + one scan line), `.ad-gate-crest`, `.ad-gate-badge` «SECURE», `.ad-gate-kicker`, `.ad-gate-field` (the focus frame *is* the field: `#admin-password` gets `outline:0!important` inside `.admin-gate` because `style.css` sets a site-wide `input:focus-visible` ring with `!important`), `.ad-gate-meta` status line. Every loop stops under `prefers-reduced-motion`. `.admin-gate>*:not(.ad-gate-badge)` matters: a bare `>*` stretched the badge into a grid row. Light theme is a warm paper card with dark ink.
- **Error state.** `admin.js` `markGateError()` adds `.is-error` **and** `aria-invalid="true"` for 1.4s; typing clears both. `.admin-gate.is-error .ad-gate-field:focus-within` must repeat `outline-color:#ff8a78`, or the gold focus ring outranks the red frame.
- **Tab strip removed at the owner's request.** The four `data-mode` chips above the review list are gone; the rail is the only navigation. `admin-cms.js` `show()` now iterates `.ad-link[data-manage]` only. Tests updated: `owner-console-redesign`, `one-console`, `cms-console`, `admin-own-editor`, `reader-questions-ui`, `menu-order`.
- **Bug sweep fixes.** (1) `#admin-filters` (`.admin-tabs`) was a 2-column grid on phones, so «অনুমোদনের অপেক্ষায়» was cut to an ellipsis — it is now `display:flex;flex-wrap:wrap;flex-basis:100%` with `white-space:nowrap` chips. (2) Comment rows showed `undefined · … · pending` — they read `item.article || item.page || 'সাইটের পাতা'` and a new `statusLabel()` maps Worker statuses to Bengali. (3) Day mode rubbed out `.admin-shortcut[data-tone]` gradients (the light panel wash won on source order) and left `.admin-actions .ok/.no` pale-on-pale; both now have explicit light-theme rules.
- **`tools/check-console-panels.cjs` (new, CI-wired in `responsive-browser`).** Walks every console panel at 390 and 1440 px in dark **and** light with stubbed Worker answers and fails on: sideways scroll, any element past the edge, more than one open panel, more than one lit rail entry, a cut-off status chip, a quick action that lost its gradient, or a script error. Uses `emulateMedia({colorScheme})` — `addInitScript(localStorage)` does not move `prefers-color-scheme` and will silently screenshot the wrong theme. Its router stubs every `*/admin/*` URL **whatever the host** (the Worker is on another origin), continues local files, and aborts the rest; aborting non-local `/admin/*` too made sign-in fail and was the first CI red. It writes `console-panels-report.txt` into `TEST_ARTIFACT_DIR` so a failure explains itself; breaking a chip back to `white-space:normal` was verified to fail it.

### Every layer of the reference screen restored (2026-12-02)
- The owner said the gate had lost most of the reference animations and asked for them back. Added on top of PR #155, all in DAWAH X gold/teal and all still decoration: the **page-wide scene** (`.ad-gate-floor` perspective grid that scrolls, `.ad-gate-fog` banks, `.ad-gate-globe` dotted sphere turning on a canvas, `.ad-gate-shield` breathing SVG, `.ad-gate-dust` 24 rising grains with a random `--dx`), the **brand line** `.ad-gate-brand` riding on the card's top edge, the lock lifted in depth (`translateZ(40px)`), and a **150-piece 3-D burst** (sphere velocities, `600/(600-z)` scale, shadowBlur) at the grant.
- The scene is `position:fixed` from the base rule (never a grid item of `.ad-shell`), `pointer-events:none`, `z-index:0`, hidden once `body.admin-unlocked`, dropped under 1100px (a phone keeps only a low fog bank), and stopped under reduced motion. The card column is `position:relative;z-index:2`.
- **The brand line lives on `.admin-gate-wrap`, not inside the card**: the card has `overflow:hidden`, so anything above its edge is clipped. `.admin-gate-wrap` must therefore never get `overflow:hidden` again — the card's own border-radius does the clipping.
- **The curtain trap, again.** `body.admin-unlocked[data-ad-gate-closing] .admin-desk{position:fixed;top:0;left:0;right:0;height:100dvh}` — `inset:0` resolves against the transformed `.ad-shell` and stretched to 2200px on a phone, pushing the card below the fold. Keep `top/left/right` + `height`, plus `overflow:hidden` on `body` while it plays.
- `tests/owner-console-redesign.cjs` now also asserts the six scene hooks, `@keyframes adFloor/adFloat/adRise`, and that the scene is named in a reduced-motion block.
- Known and accepted: on a 320px card the brand line is tight against the edge but stays inside it.

### The sign-in card's motion, from the owner's reference file (2026-12-02, PR #155)
- The owner asked for the animations of `dawah-x-login.html` **exactly**. `admin-gate-fx.js` (new, precached in `sw.js`, `VERSION` bumped) reproduces that scene in the console's gold/teal: drifting digits on a canvas inside the card, two light beams, two tumbling glass cubes (CSS 3-D), a pedestal of rings on the floor, a Z-stacked SVG lock turning on two orbit rings, a registered-angle conic edge (`@property --ad-gate-a`), a scanning line, a shimmering rule either side of the subtitle, a corner tag, a show/hide button in the field, a card that leans with the pointer, and a particle burst at the moment the password is accepted.
- **The script is decoration only.** It never reads `password.value`, stores nothing, sends nothing, and only reacts to the console's own `dawahx:unlocked` / `dawahx:locked` events. It runs *after* `admin.js` in `admin.html`. Every loop stops under `prefers-reduced-motion` and on a hidden tab; canvases are sized up front so the still frame exists too.
- **Measure layout, not boxes.** A transformed card reports a 0×0 bounding box at the edge of an animation; `getBoundingClientRect()` made both canvases 1×1. `gate.clientWidth/clientHeight` is used instead.
- **No 360° flip.** The reference flips a demo card; here a flip turned the real door edge-on and hid its own text (and the burst canvas inside it measured 0 wide). The grant is a glow, a one-off sheen and a scale pulse instead, and `.admin-gate.is-granted` is re-added on every grant so the pulse repeats.
- **The granted moment needs the card to still exist.** `body.admin-unlocked .admin-desk{display:none}` hid it the instant the panel opened, so `admin-gate-fx.js` sets `data-ad-gate-closing` on `<body>` for 1.5 s (0 s under reduced motion) and a stylesheet rule keeps the desk as a fixed curtain that fades out. `.admin-brief` is hidden during it, or the two-column desk would show the brief beside the card.
- Layers inside the form must not become grid items: `.admin-gate>*` once stretched the burst canvas and the pedestal into 185–983 px rows. The rule now excludes `.ad-gate-fx`, `.ad-gate-tag`, `.ad-gate-burst` and `.ad-gate-pedestal`.
- `tests/owner-console-redesign.cjs` now asserts the hooks, the keyframes, the absence of a flip, the reduced-motion coverage, and that the motion script is storage-free, network-free and never touches the password. The sheet has **several** `@media(prefers-reduced-motion:reduce)` blocks — `lastIndexOf` picks the wrong one; use `indexOf`.

## The performance, reading and honesty pass (2026-12-03/04)

Thirty small improvements, landed in one branch. The rules that shaped them:

- **Numbers come from the repo, never from imagination.** Every count on a page is read
  from a file that ships with the site: `stats.json`, `content-index.json`,
  `content-history.json`, `live.json`, `youtube-videos.json`, `series.json`. When a file is
  missing the page says «পাওয়া যায়নি» instead of drawing a zero.
- **Weight is budgeted.** `tools/size-budget.cjs` measures the checkout (646.6 MB / 1 GB,
  60 %) and fails the build at 75 %. `s/` alone was 244.5 MB of the 646.6; the workflow now
  regenerates it with `SHARE_MAX=2500`, `SHARE_EXCERPT=420`.
- **Heavy things load on demand.** `quran.html` no longer ships the 451 KB
  `scripture-hadith-index.js`: `ensureHadithIndex()` fetches it the first time a hadith page
  needs it and `paintHadithTotal()` fills the hero sentence when it arrives.
- **Public indexes are sharded.** `unified-search/quran.json` (3.5 MB) became
  `quran-meta.json` (8 KB) plus `unified-search/quran/<surah>.json`; a search reads 12
  surahs at a time and stops at eight matches. A missing shard is shown as «অনুসন্ধান
  অসম্পূর্ণ», never as «কোনো মিল নেই».
- **`youtube-videos.json` is one shape.** The long-unused `duration` field is gone
  (4.2 MB → 2.69 MB); `tools/update-videos.cjs` writes that shape back, and the gallery keeps
  only seven fields per record in memory.
- **`tools/check-a11y.cjs`** (new, runs in `check-site.yml`) asserts the things markup
  decides: one `<h1>`, no skipped heading levels, no duplicate ids, `alt` on every image, a
  name on every link/button, a label on every input, a skip link, `:focus-visible` somewhere,
  and exactly one global reduced-motion switch. It caught real defects while being written.
- **New scripts are precached.** `series.js`, `read-outline.js` and `admin-health.js` are in
  `sw.js`'s PRECACHE; `VERSION` is `v127`.
- **Console health panel** (`admin-health.js`) reads only public files — it never touches the
  Worker API and cannot see a token. `tests/admin-health-panel.cjs` guards that.
- **Thumbnails.** `tools/fetch-video-thumbs.cjs` saves first-page images into the repo
  (`--dry` first, ≤25 KB each, lowercase names, `continue-on-error` in the workflow). The
  sandbox has no outbound network, so no image was actually downloaded here; the workflow
  will do it.

- **Fake publish dates from the backfill (fixed 2026-12-04).** Pulling As Salafi's whole archive exposed a long-standing trap: the lookup service used for dates sometimes returns the moment it created *its own* record (millisecond precision, dozens of videos in the same minute) instead of the upload time — 84 new rows and 43 already-dated rows got such a stamp, and older runs had done the same to Attahreek/Al-Itisam rows. `tools/backfill-videos.cjs` now has `clusteredDates()`: three or more millisecond-precision dates for one channel inside one minute are treated as artifacts, the date is emptied (honest «তারিখ অজানা», never an invented one), and the id goes into `tools/video-dates-unknown.json` so it is never re-stamped. The same guard also cleans existing rows, and `tests/audit-fixes.cjs` fails if the catalogue ever holds such a clump or a future date — it caught 284 such rows (90 As Salafi, 100 Attahreek, 94 Al-Itisam) when it was first written.
## Footer «পরামর্শ» (2026-12-06)

- **Where.** One full-width row, `<div class="fg-suggest" id="suggestion">`, inside the shared
  footer of every page — after the four `.fg` columns and before `.copy` (so the columns keep
  their grid and the box never squeezes them). Styles are section 8 at the end of `style.css`;
  the form is a real `<form novalidate>` so Enter works with no script.
- **What it takes.** Two things the owner asked for: an idea that would improve the site, and a
  report of something broken on it. `kind` is one of three fixed Bengali choices
  (`সাইট সুন্দর করার পরামর্শ` · `সাইটে সমস্যা` · `অন্য কিছু`); a name is optional, and an unnamed
  suggestion is shown as «অতিথি». Anonymous by design: no account, no password, no permission.
- **Worker.** `POST /suggestions` (`ai-worker/suggestions.mjs` `submitSuggestion`) — honeypot
  `website`, `looksLikeSpam`, 5–1200 characters, a 10-minute duplicate check on the salted IP
  hash, and `SUGGESTION_LIMITER` (5/min/location, namespace 1015 production / 1016 preview —
  both `wrangler.toml` files must keep it). There is deliberately **no GET**: a reader can never
  read another reader's words.
- **Owner side.** `POST /admin/suggestions` `list` (one status, newest first, plus a per-status
  tally) and `set` (`seen` | `rejected` | `pending`) / `delete`. «বাতিল» is `status = 'rejected'`,
  a real D1 write, and «সংগ্রহ» lists the rejected ones so it can be undone. The console reaches
  it three ways: the rail entry (`data-manage="suggestions"`), the `dawahx:section` event, and
  `/owner/actions` `single`/`batch` with `kind: 'suggestions'` (routed to `reviewSuggestions`).
- **One request.** `/owner/dashboard` carries `suggestions` + `suggestion_counts` by asking
  `reviewSuggestions` with the same password, so the rail badge is true at sign-in and a section
  visit is still one call. The table joins `BACKUP_TABLES`.
- **Table.** `suggestions` is created on first use by `ai-worker/ensure-tables.mjs` (and
  documented in `ai-worker/comments-schema.sql`), so a deploy is the only step: no terminal.
  Never add a column to it that way — the statements are `IF NOT EXISTS` only.
- **Console copy.** `LOG_WORDS` gains `suggestions: 'পরামর্শ'` and `failed: 'ব্যর্থ প্রশ্ন'`;
  `LOG_ACTIONS` gains `set:seen`, `seen`, `seen-all`, `live`, `say`, so no raw English token
  reaches the change log any more.
- **Tests.** `tests/footer-suggestions.cjs` (open route, honeypot, duplicate, limit, no public
  GET, owner list/dismiss/restore/delete, dashboard + backup, the box on every page, no web
  storage in `admin.js`); `tests/worker-self-migration.cjs`, `tests/owner-dashboard.cjs`,
  `tests/admin-followups.cjs`, `tests/owner-console-redesign.cjs` and
  `tests/admin-daily-console-2.cjs` (BUILD pin) were updated with it.

### «পরামর্শ» is a page, not a footer form (2026-12-07)

The owner asked for the suggestion box to open as a page of its own. Since PR #198 the
footer carries only a heading (`<h2><a href="suggest.html">পরামর্শ</a></h2>`), one line of
explanation and a `data-suggest-open` button to **`suggest.html`**; the fields, the
character counter, the honeypot and `suggestions.js` live on that page alone — do not paste
the form back into the shared footer. `suggest.html` is built from `contact.html`'s shell
(header, sprite, clock bar, footer) with `data-page="suggest"` and `<section id="suggest">`,
so a change to the shared chrome has to reach it like every other page. It is precached by
`sw.js` (`VERSION` v142) and listed in `sitemap-static.xml` by hand — `tools/build-sitemaps.cjs`
rewrites `lastmod` and would restyle unrelated rows if it were run for this. The Worker table,
routes and console section are unchanged.

### The console shows one panel and a dashboard of rows (2026-12-08)

Two things the owner saw, and the rules that keep them fixed.

- **«নিজের লেখা» no longer shows up under «পরামর্শ».** The article editor is one of four
  panels of the «manage» view — review list, «ব্যর্থ প্রশ্ন», «পরামর্শ», editor. They are
  named once in `MANAGE_PANELS` (admin.js) and only `showPanels()` touches `hidden`; opening
  a section hides every panel that is not its own. The bug was that the queue sections hid
  the review list and their own panel but nothing hid the editor, which stayed open from an
  earlier visit. Any new panel of this view must be added to `MANAGE_PANELS`, not toggled
  ad hoc in `openSection()`.
- **The dashboard is rows, in five steps.** `#cms-view-overview` reads ① «আজকের কাজ» →
  ② `.ad-stats` → ③ «কনটেন্ট লাইব্রেরি» beside «দ্রুত কাজ» → ④ «সাইট ও সংযোগ» band, then the
  health and chart panels beside «সার্ভার ও সংযোগ» + «সাইট হালনাগাদ» → ⑤ «সাম্প্রতিক
  কার্যক্রম» full width. Each two-column step is `.ad-grid` with a `.ad-grid-main` (stacks
  its panels) and an `.ad-grid-rail`; never nest one `.ad-grid` inside another — that is how
  the sync panel ended up stacked under the library the first time. Below 1080px `.ad-grid`
  is one column, in the same order. The long record is full width with
  `.ad-record .ad-panel-body{max-width:760px}`, not squeezed into a 318px rail.
- **Tests.** `tests/console-overview-layout.cjs` (panel switching driven in jsdom in the
  order that produced the bug, the five steps and their bands, three hooks the dashboard
  reads) and the `responsive-browser` CI job (`tools/check-console-panels.cjs`), which
  walks every panel at phone and laptop widths.

### `data-reveal` only on a class effects.js reveals (2026-12-08)

`style.css` holds `[data-reveal]{opacity:0}` until `is-visible` arrives, and only
`effects.js` adds that class — and only to the classes in its `revealSelector`. So a hand-written
`data-reveal` on anything else is a permanently invisible element with no console error.
That is exactly how `suggest.html` shipped: `.title` was revealed, `.sug-card` (the whole form)
was not, and the page showed a heading, a blank gap and the footer. Never add `data-reveal` to a
new component without also adding its class to `revealSelector`, or leave the attribute off.
`tests/reveal-orphans.cjs` scans all 240 pages for the mismatch and drives `suggest.html` in
jsdom to prove the form card and its four fields are live.

### Seven things the owner found, and the rules they leave behind (2026-12-08)

- **Light mode hero.** The hero stays a dark photo in light mode, so its two outline buttons
  must stay light on it. `html[data-theme="light"] .hero .btn.ghost:is(.youtube-hero,.ask-hero)`
  is the rule that wins; the general `html[data-theme="light"] .btn.ghost` (ordinary pages)
  painted them ink-on-glass before. Never add a light-mode rule that can reach hero buttons
  without checking it.
- **Floating corners.** Bottom-right belongs to tawk.to's bubble (its own `z-index`), so
  `.back-to-top` sits at `z-index:90` and `bottom: calc(safe-area + 68px)`, above it. On
  phones `footer#footer` keeps `padding-bottom:96px`, and `.dxa-trigger` shrinks to 46/42px
  (that rule lives in `assistant.css`, because it loads after `style.css`).
- **Credits are pages.** `tools/build-credits-pages.cjs` renders `scripture-credits.md` →
  `credits-scripture.html` and `islamic-books-credits.md` → `credits-books.html` inside
  `policy.html`'s shell. The `.md` files stay the source; re-run the tool after editing them.
  Links point at the pages (quran/hadith/books/collection/reader + `scripture-app.js`), both
  pages are in `sw.js` PRECACHE (`VERSION` v148) and `sitemap-static.xml` by hand.
- **Book counts.** `tools/build-stats.cjs` counts `islamic-books-catalog.js` into
  `stats.json` (`books`, `bookCollections`); the home card carries `[data-books-line]` and
  `app.js` fills it. There is no hand-typed book number anywhere.
- **The menu is generated, not hand-copied (2026-12).** Every page carries its own
  copy of the header, so a menu change used to be a 240-file search-and-replace
  with a different variant on each page that marks itself current — and that is
  how the bar drifted to ten links whose last four read almost the same («প্রশ্ন
  করুন / প্রশ্নোত্তর / ইসলামিক প্রশ্নোত্তর»), fitted only by shrinking the type to
  12.5px. Now `tools/build-menu.cjs` owns the menu and writes it into every page
  (idempotent; `tests/menu-order.cjs` checks all 240 headers agree). The bar is
  eight plain links: হোম · কুরআন · হাদিস · **বই** · **ইসলামিক প্রশ্নোত্তর** ·
  **প্রশ্নোত্তর** · ভিডিও · যোগাযোগ, and «প্রশ্ন করুন» is the gold `.ask-cta` in the
  actions. Never hand-edit a header: change `tools/build-menu.cjs` and re-run it.
  - **The dropdown is gone (2026-12, at the owner's request).** «প্রশ্নোত্তর» used
    to be a `<details>` disclosure holding ফতোয়া / প্রশ্ন করুন / সব উত্তর. The
    owner does not want a dropdown in the header: it cost a click and hid pages.
    No `.menu-group`, `.menu-panel` or `.menu-caret` markup, CSS or JS remains — a
    test fails on each of the three.
  - **Two questions sections, not one (2026-12).** They answer two different
    things, so each has its own bar and footer entry: **«ইসলামিক প্রশ্নোত্তর»** is
    `fatwa.html`, the library of every published piece (23,744 rows from the
    printed sources), and **«প্রশ্নোত্তর»** is `answers.html`, what readers asked
    on this site and the owner answered (published only from `admin.html`, via
    the Worker's `/questions` route). The footer carries both, in the same words.
    Two long labels make the row tight, so `app.js`'s measurement is now a real
    duty: it steps `--menu-fit` down to the 13.5px floor and
    `responsive-browser` checks no entry is clipped at 1100–1920px.
  - `data-read-nav` rides the «ইসলামিক প্রশ্নোত্তর» link, so `read.html`/`saved.html`
    can re-point it; a reader page lights nothing (a saved article is not a section).
  - **«প্রশ্ন করুন» is in the phone drawer (2026-12, owner's request).** It is a
    ninth anchor in the nav with `class="menu-drawer-only"`; `style.css` hides it
    ≥1100px, where the gold `.ask-cta` in the actions is one click from every page.
    Below 1100px the same anchor is a normal drawer line, next to the (now smaller)
    gold pill — the drawer's button is only ~32px and no longer nameless, but the
    line is what a reader scanning the list actually reads.
  - **The gold ask button keeps its label on a phone (2026-12).** It used to
    collapse to an icon-only 40px circle ≤1100px; it is now a 32px-high pill with
    «প্রশ্ন করুন» + arrow (12px type), which is what the owner wanted where the
    arrow alone used to sit. `.ask-cta span{display:none}` must not come back.
  - **The desktop links stand further apart (2026-12).** `#menu{gap:12px}` in the
    track (it was 6px and the labels read as one run); 1100–1299px keeps 8px with a
    slightly smaller wordmark, and `responsive-browser` still measures every link.
  - **The bar's look (2026-12, at the owner's request).** The eight links sit in
    one rounded track (`#menu{padding:3px;border-radius:var(--r-pill)}` on
    ≥1100px) instead of floating loose, so the row reads as one object. The
    current page is a gold label plus a 20px gold rule under it — deliberately
    **not** the old lift-and-glow with a full-width 2px underline, because at this
    size an underline looked like a rendering accident (the owner's screenshot).
    On a phone the drawer keeps its own mark (a dot + a trailing rule).
  - **The Facebook chip is gone from the bar** (2026-12, owner's request) on every
    page; `.fbp` markup and its CSS are deleted. The footer's «সামাজিক যোগাযোগ»
    row still carries the real Facebook link, which is where a follow link belongs.
    `tests/header-bar.cjs` pins both: no `.fbp` in any `.acts`, no `.fbp` rules in
    `style.css`, and the footer link still there.
  - `tools/page-template.cjs` strips any `aria-current="page"` from generated
    `s/*.html` section pages — they are sections, not `questions.html`.
- **Two numbers on the home strip (2026-12, at the owner's request).** The
  «১৫,৮৭৮ — ফতোয়া ও মাসআলা» tile is gone from `.stat-strip`, because the page should
  not report how many pieces exist; what is left is «সূচিকৃত লেখা» and «ভিডিও».
  The `.stats-explanation` line was rewritten for two tiles, `design-system.cjs`
  now expects two, and `stats.json` still carries `fatwas` for anything else that
  asks — nothing in the copy quotes it. Note `.stat-strip` renders
  `repeat(auto-fit,…)` further down the sheet, so two tiles fill the row.
- **No summary panel on fatwa.html (2026-12, at the owner's request).** The page
  opens with its title and the search box, nothing else. The `library-panel` it
  used to open with — a kicker, a headline, the 23,744 badge, four publication
  cards with their own counts, and a note about where each piece came from — is
  **gone, with all of its CSS** (`tests/fatwa-panel.cjs` now fails on any
  `.library-*` markup or rule). The owner's reason: how many pieces exist and which
  publication each came from is not something a reader needs before reading.
  - Consequence worth knowing: the counts only ever lived in that panel, so the
    page no longer states a total anywhere. `fatwa-catalog-part-*.js` and
    `FATWA_PARTS` still carry the numbers; nothing in the copy quotes them.
  - The credit under the list stays one short line («উৎস: … চারটি সাইট · লেখার স্বত্ব
    মূল লেখক ও ওয়েবসাইটের»). The publication names remain on each card in the list
    and in the chip row, because that is where a reader filters and reads.
- **Eight chips, not thirty-four (2026-12).** `#fchips` used to render one chip per
  source name in the data — 15 topics plus 17 publication names, with two of them
  repeating the same publication. `CAT_GROUPS` in `app.js` folds them into eight:
  আকীদা ও বিশ্বাস · ইবাদত · পরিবার ও সমাজ · লেনদেন ও বিবিধ · আত-তাহরীক · আল-ইতিছাম ·
  মাসিক আল-ইখলাছ · From Muslims ও অন্যান্য (+ «সব»). Only the chips changed: a row
  keeps its own source category in `DAWAH_FATWAS_PARTS`, the status line still
  prints it, and a search still matches it. The one-row-per-link merge no longer
  needs the extra-category list a row used to carry, so rows stay three-field.
- **One questions list (2026-12).** There used to be two: `questions.html`
  («নাস্তিকতা বিষয়ক প্রশ্নোত্তর», 929 rows in `questions-catalog-part-*.js`) and
  `fatwa.html` («ইসলামিক প্রশ্নোত্তর», 22,815 rows). Their entries overlapped by
  zero rows, but the split made the menu carry four question links and made the
  site describe itself by the questions it answers. The 929 rows are now the last
  six sources of `FATWA_PARTS` — the chunk files write to `DAWAH_FATWAS_PARTS` and
  are referenced from the one manifest — so the list is 23,744 rows and there is
  one `setupLibrary()` call. `questions.html` survives only as a forwarder — not
  linked from the menu, still in `sw.js`'s precache and the sitemap so old links
  and bookmarks never 404. `QS` stays in `app.js`: it is the
  quick-search sample the prayer/assistant surfaces read without loading chunks.
  - The «নাস্তিকতা» wording is gone from every page that described the site, not
    from the article titles: hero, about, services, the home cards and stat tiles,
    the search filter, the ask form (`আকীদা ও বিশ্বাস`), the reader's own-submission
    categories and the assistant's section map. Titles are the authors' words.
  - A new questions entry means: a `fatwa-catalog-part-*.js` chunk + a row in
    `FATWA_PARTS` + a matching `count` (checked by `tools/check-site.cjs`).
- **One design scale (2026-12).** Radii are `--r-xs/-md/-lg` (+ the 18px cards
  already used), depth is `--e-1/2/3` plus `--ink-hair` (the 1px inner light that
  makes a dark card read as a surface), type is `--t-h2/-h3/-lead`, body line
  height is `--lh-body:1.75` (1.65 is a Latin measure; Bengali needs the extra
  leading), and focus is one ring from `--focus` on every focusable element —
  `outline:none` plus that shadow, never `outline:none` alone. `section` padding is
  one `clamp(44px,6vw,76px)` instead of a flat 56px.
- **What every page loads, and what waits (2026-12).** `style.css` (~53 KB gzipped)
  and `app.js` (~75 KB gzipped) stay eager because they draw the first screen and
  the closure notice. `effects.js`, `prayer-times.js` and `features.js` are only
  preloaded (`rel=preload as=script`, `fetchpriority=low`) — they still run on
  `defer`, in the same order, but no longer hold the page's load event. The 400
  Bengali face is preloaded with `crossorigin` because it is the face every word is
  painted in and it sits at the end of `style.css`'s `@font-face` list.
- **The switch and the change log agree (2026-12).** A press on «সাইট বন্ধকরণ» also
  writes one `owner_log` row (`kind='site_status'`, bounded to the same 500 rows),
  so «কে কী করল» no longer says nothing happened while «বন্ধ-খোলার রেকর্ড» shows the
  click. `owner-dashboard.mjs` sends `at` in seconds — the console's `whenShort()`
  reads seconds; a millisecond value there made a fresh change read «৫১ বছর আগে».
- **A deploy records its own migration (2026-12).** `STATEMENTS` ends with
  `INSERT OR IGNORE INTO schema_migrations ... '2026-12-11-audit'`; without it the
  table existed and stayed empty, so "did the migration run here?" had no answer.
- **`saved.html` lights no menu entry** — saved articles are not a section. `read.html` keeps
  its `data-read-nav` hook, which `app.js` moves to «ইসলামিক প্রশ্নোত্তর» when `from=f`.
- **Search selects** draw their own arrow (`appearance:none` + gradient) pinned right and
  mid-line, with ellipsis, so a long Bengali option never pushes it down a line.
- **tawk.to is lazy and must not rename the tab.** `tawk-chat.js` loads the embed on
  `requestIdleCallback` after `load` (or immediately on a `[data-tawk-open]` click), and a
  MutationObserver puts the page's own `<title>` back if tawk writes «1 নতুন মেসেজ».
- **Tests.** `tests/site-polish.cjs` pins all seven; `tests/tawk-chat.cjs` pins the lazy load
  and the title guard; `tests/reveal-orphans.cjs` also checks that the generated credit pages
  carry no `data-reveal`. Video thumbnails created in JS (`app.js`, `youtube-gallery.js`,
  `admin-cms.js`) carry explicit width/height so cards do not jump.
- **The site can be closed from the console, and only the console.** `admin.html` →
  its own section «সাইট বন্ধকরণ» (rail entry, `cms-view-closure`, routed by
  `admin-cms.js` `VIEWS`) writes one row of D1 (`site_status`, created by
  `ensure-tables.mjs`): `{closed, until, reason}`. `GET /site-status` in
  `ai-worker/site-status.mjs` is routed **above** the origin gate, because a reader
  on a preview host or a copied domain must still be told; `POST /owner/site-status`
  sits below it and needs the password. `app.js` reads that route on every page it
  loads and paints `#site-closed` over the content (the rest of `<body>` goes
  `inert`), with «খুলবে: … (বাকি …)» in Bengali. Non-negotiables:
  - **Fail open.** No answer, a 403, a dead Worker → the site stays up. Never the
    other way: a Worker outage must not hide the site from readers.
  - **Time decides.** `closed` alone never blocks; `until` must also be in the
    future, and the browser lifts the notice by itself when it passes. Forgetting
    «সাইট চালু করুন» cannot shut the site for good.
  - **The console is never covered** — only because `admin.html` does not load
    `app.js`. If a future console page loads `app.js`, the switch will lock the
    owner out; exempt such a page with `data-no-site-closed` first.
  - **The console has its own day/night switch on the sign-in card**
    (`[data-admin-theme].ad-gate-theme`), beside the two inside the panel; all
    three are wired by `console-theme.js` and share the reader's `dawahx-theme`
    key. Without it, a light-mode visitor could not make the gate dark before
    typing the password.
  - Lengths are 5 minutes … **one year**, checked in the Worker, and the console
    turns each refusal code (`too_short` / `too_long` / `too_far` /
    `invalid_window` / `invalid_time`) into Bengali. There was a seven-day ceiling
    until 2026-12 and the console said so under the buttons; the owner's answer was
    «শুধুমাত্র ৭ দিন না, যতদিন ইচ্ছা ততদিন বন্ধ করা যাবে», so the panel now offers
    ৭ দিন / ৩০ দিন / ১ বছর beside the short lengths (and ৭/৩০ দিন in the «কখন
    খুলবে» quick picks) and the only remaining cap is a year per press — a mistyped
    number guard, not a policy. A longer pause is booked by pressing again.
  - **A closure can be booked:** `starts_at` (the column is `starts_at`, never a
    name containing the word `from`) is when the notice begins, `until` when it
    lifts. Nothing runs at the start moment — the browser compares the clock, so
    the Worker needs no cron. `datetime-local` fields are read as **Dhaka** wall
    clock (UTC+6, no DST) and converted to an absolute moment before sending.
  - **The notice is fast and self-healing:** `GET /site-status` is cached for five
    seconds; a page that is covered re-asks every 20 seconds and clears itself, a
    page that is open re-asks when the tab returns or when it comes back online.
    No standing `setInterval` runs on an open page (it kept the jsdom tests alive
    forever, and cost a request nobody needed).
  - **Bengali dates are formatted by hand** in `app.js`/`admin.js` (`BN_DAYS`,
    `BN_MONTHS`, `partOfDay`): `Intl` with `bn-BD` prints `5:13 PM` where the
    browser lacks full Bengali data.
  - This is a notice, not a teardown: GitHub Pages cannot be switched off from a
    panel, so the pages still exist and search engines still reach them (which is
    what the owner wants — no SEO damage from a short pause).
  - **Everything that happened is written down, by the database itself.** The owner
    asked for a permanent record of when the site was closed, when it reopened or
    will reopen, and what changed. `site_status_events` (append-only) is filled by
    two SQLite triggers, `site_status_events_ins` and `site_status_events_upd`, so
    the row exists even if the Worker forgets to write it: a press, a booking, a
    cancellation, an expiry and a plain `UPDATE` all land there. Each row keeps the
    **previous and the new** `closed`/`starts_at`/`until`/`reason`, plus who
    (`by_ip_hash`, a salted hash — never an address) and `source`
    (`trigger`/`console`/`api`). The action is classified in the trigger, in this
    order: `cancelled` → `opened_early` → `opened` → `scheduled`/`rescheduled` →
    `extended` → `reason` → `restored`. Cancelling a booking folds `cancelled_at`
    into the same UPSERT as the state change, because a second `UPDATE` fired the
    trigger first and wrote a phantom `rescheduled` line.
  - Three views save the console from doing the thinking: `site_status_timeline`
    (`at`, `at_dhaka`, `at_utc`, `action`, the Bengali `what_happened`, the booked
    `start_dhaka`/`open_dhaka`/`prev_open_dhaka`, `source`), `site_status_now`
    (`state` = নির্ধারিত / এখন বন্ধ / খোলা, `minutes_left`, `version`) and
    `site_status_daily` (per-day counts). Dhaka time is `+6 hours` in SQL — the same
    hand-formatting rule as `BN_MONTHS`/`partOfDay` on the page, because `Intl` is
    not dependable for Bengali.
  - **The views are created last in `ensure-tables.mjs`.** SQLite validates a view
    at creation, so a view reading `updated_at` fails if the `ALTER TABLE` that adds
    that column has not run yet; `tests/site-status.cjs` asserts the last `ALTER`
    comes before the first `CREATE VIEW`. A view also needs every column it sorts by
    in its select list (`e.at`), or D1 answers `no such column: at`.
  - «বন্ধ-খোলার রেকর্ড» is the second half of the closure section: 30 rows, dot
    colour per action (red closed/extended, green opened/opened_early/expired, gold
    scheduled/rescheduled/cancelled), `১ ডিসেম্বর, দুপুর ৩:৫৯ · কারণ: …`. One
    `action: 'history'` request returns both the events and the current state, so
    the record and the switch can never disagree on screen; a failed read leaves the
    previous list alone, because an old record beats an empty one. The re-read
    happens after every press and whenever the closure section is entered.
  - **A grid row with a `::before` marker holds ONE cell.** `.ad-closed-history li`
    is `10px minmax(0,1fr)` (dot, then text). Grid auto-placement fills cells in
    order, so appending `time`, `b`, `small` as three children put `time` in the
    wide column and `b` in the dot's 10px column — «সাইট চালু করা হলো» rendered one
    letter per line while every word was present, which is why jsdom and a text
    assertion both passed. `paintClosedHistory` now appends one
    `.ad-closed-history-row` wrapper, and the CSS pins the dot to `grid-column:1`
    and the wrapper to `grid-column:2`. The rule for any list like this: **one
    wrapper child, explicit columns — never rely on auto-placement beside a
    marker.** `tools/check-console-panels.cjs` measures the real browser render
    (the change text must fill its row, and no node may be a short box holding long
    text), which is the only place this class of bug is visible.
  - **Two triggers mean some presses write two rows** (the state change and
    `stamp()`'s bookkeeping update). Accepted: every row is truthful, and hiding one
    would need `WHEN` clauses that also swallow real changes. The one exception is
    the clock's own opening: the trigger labels an UPDATE whose `last_action` is
    `expired` as `expired`, so «সময় ফুরিয়ে সাইট নিজেই খুলে গেল» is one line and not
    a second «চালু করা হলো» beside it. It used to be a separate INSERT after the
    UPDATE — two lines for one moment, from two writers.
  - `ai-worker/comments-schema.sql` carries the same tables, indexes, triggers and
    views, so an owner who would rather paste SQL into the D1 console gets exactly
    what a deploy would have built — safe to re-run (`IF NOT EXISTS`, duplicate
    column tolerated). `schema_migrations` records `2026-12-11-audit` (the
    `INSERT OR IGNORE` is `'2026-12-11-audit'`).
  - **A migration that stops at the first error is a migration that broke production.**
    `ensureTables()` used to `await` each statement in one `try`, so the first
    `duplicate column name` ended it. On a live database the previous deploy had
    already added `starts_at`, so the next deploy's `ALTER ... starts_at` threw, the
    columns *after* it (`note`, `cancelled_at`, `updated_at`, `version`, `by_ip_hash`)
    and all three views were never created, and every press then answered 500 —
    which the console showed as «কাজটি হলো না — একবার আবার চেষ্টা করুন।». The rule now:
    **each statement is its own step**, `duplicate column name` / `already exists`
    are skipped as "already applied", a real failure is counted but does not stop
    the statements behind it, and the binding is only remembered as migrated when
    nothing real failed (so a read-only database is retried). `ownerSiteStatus`
    answers `schema_outdated` (503) rather than 500, and the console turns that into
    «ডাটাবেজের কাঠামো পুরোনো — একবার D1 কনসোলে মাইগ্রেশনটি চালাতে হবে». Never introduce a
    non-idempotent statement into `STATEMENTS` — every deploy runs all of them.
  - **Still missing on purpose:** nothing writes `site_status.note` from the UI yet;
    `readHistory` falls back to the base table when a database predates the
    timeline view, and says so on the console's own log rather than pretending the
    record is empty.
