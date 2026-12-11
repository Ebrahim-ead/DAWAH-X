// One call for the whole dashboard.
//
// The console asks four questions the moment the owner signs in — pending
// comments, pending questions, pending writings, the owner's articles — and one
// more for the health probe. With a per-address limit of ten requests a minute on
// the admin routes, that burst (plus a video added, a comment approved, a tab
// reloaded) was enough to leave the page answering 429: the owner saw «আবার
// চেষ্টা হয়েছে; একটু পরে আবার করুন» on screens where nothing was wrong.
//
// This module answers all four in a single request. It is the same password
// check, the same tables and the same shapes as the individual routes; it only
// stops paying for four round trips and four hits of the limiter.
//
// Deliberately not here: no writes. Reading the console is one request; every
// change still goes to the route that owns it, so a bug in this file cannot edit
// a comment, an answer or an article.
import { json, preflight, readJson } from './feedback-common.mjs';
import { recordAttempt } from './admin-log.mjs';
import { ensureTables } from './ensure-tables.mjs';
import { reviewOwnArticles } from './own-articles.mjs';
import { reviewSuggestions } from './suggestions.mjs';
import { readFailed } from './unanswered.mjs';
import { signOwner } from './owner-actions.mjs';
import { markInternal } from './internal-call.mjs';

const LIST_MAX = 100;

function db(env) {
  for (const name of ['COMMENTS', 'OWN_WRITING']) {
    const store = env?.[name];
    if (store && typeof store.prepare === 'function') return store;
  }
  return null;
}

// The questions and the submitted writings live in their **own** databases, not in
// the one the comments share. This route used to read all three lists from the
// comments database, so `questions` and `submissions` answered «no such table»
// there — and `rows()` turns that into an empty list. The result was the panel
// the owner described: a reader's question is sent, it is stored (the public
// `/questions` route reads it from the right place), and the console says «এখনো
// কিছু নেই». Each list is now read from the binding that actually owns its table,
// and a deployment missing that binding still answers with an empty list rather
// than failing the whole dashboard.
function questionsDb(env) {
  const store = env?.QUESTIONS;
  return store && typeof store.prepare === 'function' ? store : null;
}

function writingsDb(env) {
  const store = env?.WRITINGS;
  return store && typeof store.prepare === 'function' ? store : null;
}

async function samePassword(env, supplied) {
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return false;
  if (typeof supplied !== 'string' || !supplied || supplied.length > 200) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(supplied)),
    crypto.subtle.digest('SHA-256', encoder.encode(env.ADMIN_PASSWORD)),
  ]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// A table that has never been created is an empty list, not an error: the console
// then shows its honest «এখনও কিছু নেই» instead of a failure row.
async function rows(store, sql, ...bind) {
  try {
    const { results } = await store.prepare(sql).bind(...bind).all();
    return Array.isArray(results) ? results : [];
  } catch (_) {
    return [];
  }
}

const shapeComment = (row) => ({
  id: Number(row.id),
  name: String(row.name || ''),
  body: String(row.body || ''),
  article: String(row.article || ''),
  created_at: Number(row.created_at) || 0,
  status: String(row.status || 'pending'),
});

// `contact` is the reader's reply address; it is returned to this
// password-protected route only, exactly as /admin/questions does. Leaving it out
// here made the panel say «যোগাযোগ দেওয়া হয়নি» about a question that had one, and
// dropped the published date of an answered question.
const shapeQuestion = (row) => ({
  id: Number(row.id),
  name: String(row.name || ''),
  contact: String(row.contact || ''),
  topic: String(row.topic || ''),
  religion: String(row.religion || ''),
  question: String(row.question || ''),
  answer: String(row.answer || ''),
  created_at: Number(row.created_at) || 0,
  answered_at: Number(row.answered_at) || 0,
  status: String(row.status || 'pending'),
});

const shapeWriting = (row) => ({
  id: Number(row.id),
  name: String(row.name || ''),
  title: String(row.title || ''),
  body: String(row.body || ''),
  created_at: Number(row.created_at) || 0,
  status: String(row.status || 'pending'),
});

// «পরামর্শ» — one row of the footer's suggestion box, as the console shows it.
// `name` is optional (a reader may stay anonymous) and `note` is the owner's own.
const shapeSuggestion = (row) => ({
  id: Number(row.id),
  name: String(row.name || ''),
  kind: String(row.kind || ''),
  body: String(row.body || ''),
  created_at: Number(row.created_at) || 0,
  status: String(row.status || 'pending'),
  note: String(row.note || ''),
});

export async function ownerDashboard(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const store = db(env);
  if (!store) return json({ error: 'unavailable' }, 503, origin);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (!(await withinOwnerLimit(env, ip))) return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);

  // The body is a password and nothing else; reading it is cheap and bounded.
  const parsed = await readJson(request, 2048);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;
  if (!(await samePassword(env, input.password))) {
    // «নিরাপত্তা»: a wrong password here is a knock on the owner's door, and the
    // log is the only place it is remembered. Recording never throws and never
    // delays the 401 the caller has always received.
    await recordAttempt(env, request, 'fail', { hit: input.hit });
    return json({ error: 'incorrect' }, 401, origin);
  }

  // «নিরাপত্তা»: a successful sign-in is worth remembering too — «এই লগইনটা তো
  // আমি করিনি» is the sentence the log exists to make checkable. Only when the
  // client says this is a fresh sign-in (`signin: true`), not every refresh of a
  // dashboard the owner is already working in, which would bury the list.
  if (input.signin === true) await recordAttempt(env, request, 'ok', { hit: input.hit });

  await ensureTables(store);

  // Which status each section is showing. The console's filters ask for one, and
  // the answer carries both that list and the pending counts the «today» strip
  // needs — so a filter click is still one request, and the strip stays true.
  const wanted = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  // Two of the console's views are saved queries, not statuses: «সব» is every row
  // whatever its state, and «সংগ্রহ» is the rejected ones the owner may still want
  // back. They are spelled out as SQL here, from a fixed list — the value is never
  // interpolated into the query, so a filter can never carry an expression.
  const VIEWS = {
    pending: { where: 'status = ?', bind: null },
    approved: { where: 'status = ?', bind: null },
    // `questions` calls the published state `approved` in the database and
    // «প্রকাশিত» on the page; the API name stays the one the route already uses.
    rejected: { where: 'status = ?', bind: null },
    accepted: { where: 'status = ?', bind: null },
    all: { where: '1 = 1', bind: null },
    archive: { where: 'status = ?', bind: 'rejected' },
  };
  const view = (value, allowed, fallback) => {
    const picked = allowed.includes(value) ? value : fallback;
    const entry = VIEWS[picked] || VIEWS[fallback];
    return { name: picked, where: entry.where, bind: entry.bind || picked };
  };
  const commentView = view(input.comments, ['pending', 'approved', 'rejected', 'archive', 'all'], 'pending');
  const questionView = view(input.questions, ['pending', 'approved', 'rejected', 'archive', 'all'], 'pending');
  const writingView = view(input.writings, ['pending', 'accepted', 'rejected', 'archive', 'all'], 'pending');
  const commentStatus = commentView.name;
  const questionStatus = questionView.name;
  const writingStatus = writingView.name;

  // The console used to show the newest hundred rows and nothing else, so a
  // three-hundred-question queue hid its own oldest work «pending» below the fold.
  // Each list is paged now: `before` is the `created_at` of the last row on screen
  // and one row is fetched beyond the page so «আরও আছে» is a fact.
  const PAGE = 100;
  const cursor = (value) => {
    const at = Number(value);
    return Number.isFinite(at) && at > 0 ? Math.floor(at) : 0;
  };
  const before = {
    comments: cursor(input.before_comments || input.before),
    questions: cursor(input.before_questions || input.before),
    writings: cursor(input.before_writings || input.before),
  };
  const page = async (source, sql, view, at) => {
    // `bind` is the status to match, or nothing at all for «সব» — the where clause
    // already says `1 = 1`, so no placeholder is left unbound.
    const args = VIEWS[view.name]?.where === '1 = 1' ? [] : [view.bind];
    if (at) args.push(at);
    args.push(PAGE + 1);
    // `source` is the database that owns the table: comments share the comments
    // database, questions and submitted writings have one each. Reading all three
    // from one binding was the reason two of the three lists were always empty.
    const list = await rows(source, sql, ...args);
    const more = list.length > PAGE;
    return { list: more ? list.slice(0, PAGE) : list, more };
  };
  // A missing binding is only ever «this deployment has no questions database»:
  // the list is empty, the rest of the dashboard still answers.
  const questionStore = questionsDb(env);
  const writingStore = writingsDb(env);
  const [commentPage, questionPage, writingPage] = await Promise.all([
    page(store, `SELECT id, name, body, article, created_at, status FROM comments
            WHERE ${commentView.where}${before.comments ? ' AND created_at < ?' : ''}
            ORDER BY created_at DESC LIMIT ?`, commentView, before.comments),
    questionStore ? page(questionStore, `SELECT id, name, contact, topic, religion, question, answer, created_at, answered_at, status FROM questions
            WHERE ${questionView.where}${before.questions ? ' AND created_at < ?' : ''}
            ORDER BY created_at DESC LIMIT ?`, questionView, before.questions) : { list: [], more: false },
    writingStore ? page(writingStore, `SELECT id, name, title, body, created_at, status FROM submissions
            WHERE ${writingView.where}${before.writings ? ' AND created_at < ?' : ''}
            ORDER BY created_at DESC LIMIT ?`, writingView, before.writings) : { list: [], more: false },
  ]);
  const comments = commentPage.list;
  const questions = questionPage.list;
  const writings = writingPage.list;

  // The owner's private note on each listed question. One extra read on an
  // indexed table; it belongs to the same request so a card never paints with a
  // note missing and then fills itself in a second later.
  // `rows` already treats a missing table as an empty list, so a database created
  // before this one simply has no notes yet.
  const notes = questionStore
    ? await rows(questionStore, 'SELECT question_id, note, updated_at FROM owner_notes')
    : [];
  const noteById = new Map(notes.map((row) => [Number(row.question_id), row]));

  // The «asked before» hint, borrowed from the questions route rather than copied:
  // the same comparison, the same two-row limit. It cannot fail this request —
  // with no hint the cards simply have no extra line.
  const twinsById = new Map();
  if (questionStatus === 'pending') {
    try {
      const answers = await reviewQuestions(markInternal(new Request(request.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
        body: JSON.stringify({ password: input.password, action: 'similar-batch', ids: questions.map((row) => Number(row.id)) }),
      })), env, origin);
      if (answers.status === 200) {
        const body = await answers.json().catch(() => null);
        for (const [id, list] of Object.entries((body && body.map) || {})) twinsById.set(Number(id), list);
      }
    } catch (_) {}
  }

  // The «today» strip needs the pending numbers whatever filters are on screen:
  // counts are cheap (`COUNT(*)` on an indexed status) and the alternatives are a
  // second request or a stale badge.
  const count = async (source, table, status) => {
    if (!source) return 0;
    const found = await rows(source, 'SELECT COUNT(*) AS n FROM ' + table + ' WHERE status = ?', status);
    return Number(found[0] && found[0].n) || 0;
  };
  const [pendingComments, pendingQuestions, pendingWritings] = await Promise.all([
    count(store, 'comments', 'pending'),
    count(questionStore, 'questions', 'pending'),
    count(writingStore, 'submissions', 'pending'),
  ]);

  // «নিজের লেখা» lives in its own module with its own shape and its own history
  // rows; it is asked in the same breath instead of copied here.
  let articles = [];
  let events = [];
  try {
    const own = await reviewOwnArticles(markInternal(new Request(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ password: input.password, action: 'list' }),
    })), env, origin);
    if (own.status === 200) {
      const body = await own.json().catch(() => null);
      if (body && Array.isArray(body.articles)) articles = body.articles;
      if (body && Array.isArray(body.events)) events = body.events;
    }
  } catch (_) {
    // An older deployment without the editor route simply has no articles.
  }

  // «পরামর্শ»: the footer's suggestion box, read through the route that owns it so
  // the password check, the limiter and the shapes are not written twice. A
  // Worker deployed before this section simply sends an empty list and the panel
  // says «এখনও কোনো পরামর্শ আসেনি» rather than failing the whole dashboard.
  let suggestions = [];
  let suggestionCounts = { pending: 0, seen: 0, rejected: 0 };
  let suggestionStatus = 'pending';
  try {
    const answer = await reviewSuggestions(markInternal(new Request(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({
        password: input.password,
        action: 'list',
        status: ['pending', 'seen', 'rejected'].includes(input.suggestions) ? input.suggestions : 'pending',
      }),
    })), env, origin);
    if (answer.status === 200) {
      const body = await answer.json().catch(() => null);
      if (body && Array.isArray(body.suggestions)) suggestions = body.suggestions;
      if (body && body.counts && typeof body.counts === 'object') suggestionCounts = body.counts;
      if (body && typeof body.status === 'string') suggestionStatus = body.status;
    }
  } catch (_) {}

  // «একটি প্রশ্ন ৯ দিন অপেক্ষায়» needs the age of the oldest pending one, and that
  // is a different question from the page of rows on screen (which a filter may
  // have narrowed to approved). One indexed read answers it.
  const oldestPending = questionStore
    ? await rows(questionStore, 'SELECT MIN(created_at) AS at FROM questions WHERE status = ?', 'pending')
    : [];

  // «কে কী করল» — the console's own change log, newest first. One indexed read;
  // the table is bounded at five hundred rows, so this is never a large answer.
  const changeLog = (await rows(store, 'SELECT id, kind, row_id, action, title, created_at FROM owner_log ORDER BY id DESC LIMIT 60'))
    .map((row) => ({
      id: Number(row.id) || 0,
      kind: String(row.kind || ''),
      row_id: Number(row.row_id) || 0,
      action: String(row.action || ''),
      title: String(row.title || ''),
      // Seconds since the epoch, exactly as owner_log stores it. `whenShort()` in
      // the console reads the same unit; a millisecond value here made the panel
      // say «৫১ বছর আগে» for a change made a minute earlier.
      at: Number(row.created_at) || 0,
    }));

  // The addresses that asked for no more mail, and a signed link for each so the
  // panel can put an unsubscribe link in the mail it sends. A link is built from
  // the secret here, server-side: it never travels to a page without one.
  const unsubscribed = [];
  try {
    const found = await rows(store, 'SELECT email, created_at FROM owner_unsubscribed ORDER BY created_at DESC LIMIT 200');
    // One digest per address, all at once. Awaited one by one inside a loop this
    // was up to two hundred round trips through the crypto queue for a list that
    // is only ever read on a dashboard load — a measurable part of «কিছু আসতে
    // অনেক সময় লাগছে» on a site with a long unsubscribe list.
    const signed = await Promise.all(found.map((row) => signOwner(env, String(row.email || ''))));
    found.forEach((row, index) => {
      const email = String(row.email || '');
      unsubscribed.push({
        email,
        at: Number(row.created_at) || 0,
        unsub_link: 'owner/unsubscribe?email=' + encodeURIComponent(email) + '&sig=' + signed[index],
      });
    });
  } catch (_) {}

  // «ব্যর্থ প্রশ্ন»: what the assistant could not answer, with the officer's own mark.
  // The panel is a section of its own, so this rides in the one dashboard request —
  // reading it every thirty seconds must not cost a second token from the limiter.
  // `failed` is absent from the answer when the panel did not ask, so an older console
  // neither sees it nor pays for it.
  let failed = null;
  if (input.failed === true) failed = await readFailed(env);

  // The last seven days, counted from stored timestamps only: questions that
  // arrived, comments that arrived, writings that were submitted, articles that
  // were published. A day with nothing is a zero, not a missing day — the strip
  // draws seven bars and says which day is which.
  const daySpan = 7;
  const today = new Date();
  const days = [];
  for (let i = daySpan - 1; i >= 0; i -= 1) {
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const from = Math.floor(start.getTime() / 1000);
    days.push({ start: from, end: from + 86400, day: start.toISOString().slice(0, 10) });
  }
  const since = days[0].start;
  const inDay = (list, field, from, to) => list.filter((row) => {
    const at = Number(row[field]) || 0;
    return at >= from && at < to;
  });
  // Each count comes from the database that holds that table — the same rule the
  // three lists above follow. A missing binding is a zero for that bar, never a
  // failed strip.
  const [weekQuestions, weekComments, weekWritings, weekEvents] = await Promise.all([
    questionStore ? rows(questionStore, 'SELECT created_at FROM questions WHERE created_at >= ?', since) : [],
    rows(store, 'SELECT created_at FROM comments WHERE created_at >= ?', since),
    writingStore ? rows(writingStore, 'SELECT created_at FROM submissions WHERE created_at >= ?', since) : [],
    rows(store, 'SELECT created_at FROM own_events WHERE action = ? AND created_at >= ?', 'publish', since),
  ]);
  const week = days.map((day) => ({
    day: day.day,
    questions: inDay(weekQuestions, 'created_at', day.start, day.end).length,
    comments: inDay(weekComments, 'created_at', day.start, day.end).length,
    writings: inDay(weekWritings, 'created_at', day.start, day.end).length,
    published: inDay(weekEvents, 'created_at', day.start, day.end).length,
  }));

  // A full copy of everything stored, on request (`backup: true`).
  //
  // The console can already download the hundred rows on screen as CSV; that is a
  // working file, not a backup, and the databases here have no other copy the owner
  // can reach. This asks the same route for every row of every table — no status
  // filter, no limit — so one press leaves the owner holding a file that could
  // rebuild the site's written content. It is still a read: nothing is written,
  // nothing is deleted, and the same password and limiter guard it as the rest.
  const backup = input.backup === true
    ? await fullBackup({ shared: store, questions: questionStore, writings: writingStore })
    : null;

  return json({
    ok: true,
    comments: comments.map(shapeComment),
    questions: questions.map((row) => {
      const note = noteById.get(Number(row.id)) || {};
      // «আগেও এসেছে» is worked out by the questions route — one implementation, so
      // the sign-in answer and a section refresh can never disagree about it.
      const twins = twinsById.get(Number(row.id)) || [];
      return Object.assign(shapeQuestion(row), {
        note: String(note.note || ''),
        note_at: Number(note.updated_at) || 0,
        similar: twins,
      });
    }),
    submissions: writings.map(shapeWriting),
    // What a reader thinks of the site, and what broke on it. Owner-only: there is
    // no public route for this table at all.
    suggestions: suggestions.map(shapeSuggestion),
    articles,
    events,
    // `shown` is the list on screen (it depends on the filter), `pending` is the
    // truth about the queue — the two are different questions and both are asked.
    counts: {
      comments: comments.length,
      questions: questions.length,
      writings: writings.length,
      drafts: articles.filter((row) => row && row.status === 'draft').length,
      published: articles.filter((row) => row && row.status === 'published').length,
      pending: {
        comments: pendingComments,
        questions: pendingQuestions,
        writings: pendingWritings,
        drafts: articles.filter((row) => row && row.status === 'draft').length,
        // 0 means «কিছু অপেক্ষায় নেই»; a real instant means «the oldest one has
        // waited since then», which the strip turns into whole days.
        oldestQuestion: Number(oldestPending[0] && oldestPending[0].at) || 0,
      },
    },
    shown: { comments: commentStatus, questions: questionStatus, writings: writingStatus, suggestions: suggestionStatus },
    suggestion_counts: suggestionCounts,
    // What a «আরও দেখুন» press sends back, per section. `more: false` means this
    // list really ends here — the console must not offer a button that cannot work.
    ...(backup ? { backup } : {}),
    log: changeLog,
    unsubscribed,
    // `null` means «not asked for», which is different from an empty list: the
    // console only carries «ব্যর্থ প্রশ্ন» when it has asked for it.
    ...(failed ? { failed } : {}),
    week,
    paging: {
      comments: { more: commentPage.more, before: comments.length ? Number(comments[comments.length - 1].created_at) || 0 : 0 },
      questions: { more: questionPage.more, before: questions.length ? Number(questions[questions.length - 1].created_at) || 0 : 0 },
      writings: { more: writingPage.more, before: writings.length ? Number(writings[writings.length - 1].created_at) || 0 : 0 },
    },
  }, 200, origin);
}

// Every row of every table the panel writes to, with its real column names.
// `SELECT *` would have been shorter, but a column added later would then appear
// with no promise about its name or type; naming them keeps the file readable and
// the restore honest. A table that does not exist yet is simply absent.
const BACKUP_TABLES = {
  comments: 'SELECT id, name, body, article, created_at, status FROM comments ORDER BY id',
  questions: 'SELECT id, name, contact, topic, religion, question, answer, created_at, answered_at, status FROM questions ORDER BY id',
  submissions: 'SELECT id, name, title, body, created_at, status FROM submissions ORDER BY id',
  own_articles: 'SELECT id, title, kind, excerpt, body, source_url, created_at, updated_at, publish_at, status FROM own_articles ORDER BY id',
  own_events: 'SELECT id, article_id, action, created_at FROM own_events ORDER BY id',
  // The kept versions of each article are part of what the site's writing is: a
  // backup that lost them would lose the text a wrong edit replaced.
  own_article_versions: 'SELECT id, article_id, title, body, status, created_at FROM own_article_versions ORDER BY id',
  owner_notes: 'SELECT question_id, note, updated_at FROM owner_notes ORDER BY question_id',
  owner_log: 'SELECT id, kind, row_id, action, title, created_at FROM owner_log ORDER BY id',
  owner_unsubscribed: 'SELECT email, created_at FROM owner_unsubscribed ORDER BY created_at',
  videos: 'SELECT id, title, channel, published_at, added_at FROM videos ORDER BY added_at',
  // A copy of the suggestion box belongs in a backup for the same reason the
  // questions do: what readers asked for is not recoverable from anywhere else.
  suggestions: 'SELECT id, name, kind, body, created_at, status, note FROM suggestions ORDER BY id',
};

async function fullBackup(stores) {
  const tables = {};
  const counts = {};
  for (const [name, sql] of Object.entries(BACKUP_TABLES)) {
    // `questions` and `submissions` are in their own databases; everything else is
    // in the comments database. A backup that read them all from one binding
    // produced two empty tables and called it a copy of everything.
    const source = name === 'questions' ? stores.questions
      : name === 'submissions' ? stores.writings
      : stores.shared;
    if (!source) {
      tables[name] = [];
      counts[name] = 0;
      continue;
    }
    const list = await rows(source, sql);
    tables[name] = list;
    counts[name] = list.length;
  }
  return {
    // The file says what it is and when it was taken, so a copy found on a phone
    // months later is still identifiable without opening it.
    format: 'dawahx-backup',
    version: 1,
    taken_at: new Date().toISOString(),
    counts,
    tables,
  };
}

// The same limiter as the other owner routes. A missing binding is a refusal, as
// everywhere else: an unbound limiter must not open the door.
async function withinOwnerLimit(env, key) {
  const limiter = env?.ADMIN_LIMITER;
  if (typeof limiter?.limit !== 'function') return false;
  try {
    return (await limiter.limit({ key })).success === true;
  } catch (_) {
    return false;
  }
}
