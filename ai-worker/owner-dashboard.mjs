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
import { ensureTables } from './ensure-tables.mjs';
import { reviewOwnArticles } from './own-articles.mjs';

const LIST_MAX = 100;

function db(env) {
  for (const name of ['COMMENTS', 'OWN_WRITING']) {
    const store = env?.[name];
    if (store && typeof store.prepare === 'function') return store;
  }
  return null;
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

const shapeQuestion = (row) => ({
  id: Number(row.id),
  name: String(row.name || ''),
  question: String(row.question || ''),
  answer: String(row.answer || ''),
  created_at: Number(row.created_at) || 0,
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
  if (!(await samePassword(env, input.password))) return json({ error: 'incorrect' }, 401, origin);

  await ensureTables(store);

  const [comments, questions, writings] = await Promise.all([
    rows(store,
      'SELECT id, name, body, article, created_at, status FROM comments WHERE status = ? ORDER BY created_at DESC LIMIT ?',
      'pending', LIST_MAX),
    rows(store,
      'SELECT id, name, question, answer, created_at, status FROM questions WHERE status = ? ORDER BY created_at DESC LIMIT ?',
      'pending', LIST_MAX),
    rows(store,
      "SELECT id, name, title, body, created_at, status FROM submissions WHERE status = 'pending' ORDER BY created_at DESC LIMIT ?",
      LIST_MAX),
  ]);

  // «নিজের লেখা» lives in its own module with its own shape and its own history
  // rows; it is asked in the same breath instead of copied here.
  let articles = [];
  let events = [];
  try {
    const own = await reviewOwnArticles(new Request(request.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ password: input.password, action: 'list' }),
    }), env, origin);
    if (own.status === 200) {
      const body = await own.json().catch(() => null);
      if (body && Array.isArray(body.articles)) articles = body.articles;
      if (body && Array.isArray(body.events)) events = body.events;
    }
  } catch (_) {
    // An older deployment without the editor route simply has no articles.
  }

  return json({
    ok: true,
    comments: comments.map(shapeComment),
    questions: questions.map(shapeQuestion),
    submissions: writings.map(shapeWriting),
    articles,
    events,
    counts: {
      comments: comments.length,
      questions: questions.length,
      writings: writings.length,
      drafts: articles.filter((row) => row && row.status === 'draft').length,
    },
  }, 200, origin);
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
