// The assistant's newest evidence: the owner's own writing and the answers the
// owner has approved for readers. Both live in D1, not in the published corpus,
// so neither the static article index nor the Quran/hadith snapshots can see
// them. Until this module existed, a reader could ask a question the owner had
// already answered on questions.html and be told «তথ্য নেই».
//
// The rules are the ones the public routes already enforce, restated here
// because this path is a second entrance to the same tables:
//
//   · only `published` own-articles whose publication instant has passed;
//   · only `approved` reader questions with a non-empty answer;
//   · the reader's contact details are never selected, so they cannot leak
//     into a model prompt, a log line or a citation;
//   · nothing is ever invented: a row that is missing, archived, still pending
//     or unreadable is simply not evidence.
//
// Matching is deliberately conservative. A row becomes evidence only when the
// question's own rare words are present, because the assistant must not pad an
// answer with a vaguely related essay.
import {siteFold} from './site-search.mjs';

const LIMIT = 3;              // rows offered to the model, at most
const BODY_CHARS = 2400;      // per row, before the worker's own excerpt budget
const SCAN_ROWS = 300;        // newest rows scanned; the owner publishes far less
const MIN_COVERAGE = 0.5;     // share of the question's rare words a row must carry

// The same everyday words the site index drops. A match on one of these says
// nothing about whether the row is about the question.
const NOISE = new Set(('কি কী কেন কিভাবে কেমন কোন কত কয় কখন কোথায় কাকে কাদের কার করব করবো করবেন করবে করি করে করলে করা করতে হবে হয় হয়ে হলে আছে নেই থেকে মধ্যে সাথে তার এই এবং অথবা জন্য বিষয়ে সম্পর্কে ব্যাপারে জানতে চাই চাইলে বলুন বলেন বলে বলা একটা একটি এটা এটি সেটা সেটি তবে তাহলে আর আরও আরো এখন হ্যাঁ না দয়া করে অনুগ্রহ জানতে চাচ্ছি চাচ্ছি পারে পারেন যায় যাবে দিলে দেওয়া দেয় দান প্রশ্ন উত্তর islamic question answer please what how why when who').split(/\s+/));

function fold(value) {
  return siteFold(String(value ?? ''));
}

function words(text) {
  return (fold(text).match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter(w => [...w].length >= 3 && !NOISE.has(w));
}

// The row must carry the question's meaning, not merely its words: at least
// half of the question's distinct content words, and at least two of them.
function covers(query, text) {
  const asked = [...new Set(words(query))];
  if (asked.length < 2) return { ok: false, hit: 0 };
  const hay = fold(text);
  let hit = 0;
  for (const word of asked) if (hay.includes(word)) hit += 1;
  return { ok: hit >= 2 && hit / asked.length >= MIN_COVERAGE, hit, of: asked.length };
}

function store(env) {
  for (const name of ['OWN_WRITING', 'COMMENTS']) {
    const db = env?.[name];
    if (db && typeof db.prepare === 'function') return db;
  }
  return null;
}

function questionStore(env) {
  const db = env?.QUESTIONS;
  return db && typeof db.prepare === 'function' ? db : null;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

// Published own-writing essays. The owner's editor stores plain text, so the
// body arrives without markup and needs no sanitising here.
async function ownArticles(query, env) {
  const db = store(env);
  if (!db) return { items: [], failed: false, limited: false };
  try {
    const { results } = await db.prepare(
      'SELECT id, title, kind, excerpt, body, source_url, created_at, publish_at FROM own_articles WHERE status = ? ORDER BY id DESC LIMIT ?',
    ).bind('published', SCAN_ROWS).all();
    const rows = Array.isArray(results) ? results : [];
    const now = nowSeconds();
    const items = [];
    for (const row of rows) {
      const publishAt = Number(row.publish_at) || 0;
      if (publishAt && publishAt > now) continue;
      const title = String(row.title || '').slice(0, 200);
      const body = String(row.body || '');
      if (!title.trim() || !body.trim()) continue;
      const check = covers(query, `${title} ${row.kind || ''} ${row.excerpt || ''} ${body.slice(0, 4000)}`);
      if (!check.ok) continue;
      items.push({
        key: `own:${Number(row.id)}`,
        kind: 'own-writing',
        title,
        category: String(row.kind || 'নিজস্ব প্রবন্ধ').slice(0, 80),
        // own-writing.html opens one essay from #w/<id>; that is the same link
        // the page's own share control produces.
        url: '/own-writing.html#w/' + Number(row.id),
        source: String(row.source_url || '') || 'DAWAH X — নিজের লেখা',
        text: body.slice(0, BODY_CHARS),
        score: check.hit / check.of,
      });
      if (items.length >= LIMIT) break;
    }
    return { items, failed: false, limited: rows.length >= SCAN_ROWS };
  } catch (error) {
    console.warn('assistant-own-articles-failed', String(error && error.message || error).slice(0, 120));
    return { items: [], failed: true, limited: false };
  }
}

// Approved reader questions. The public route returns these newest-first; the
// same ordering is used here so a fresh answer is preferred over an old one.
async function readerAnswers(query, env) {
  const db = questionStore(env);
  if (!db) return { items: [], failed: false, limited: false };
  try {
    const { results } = await db.prepare(
      'SELECT id, name, topic, question, answer, answered_at FROM questions WHERE status = ? ORDER BY id DESC LIMIT ?',
    ).bind('approved', SCAN_ROWS).all();
    const rows = Array.isArray(results) ? results : [];
    const items = [];
    for (const row of rows) {
      const question = String(row.question || '');
      const answer = String(row.answer || '');
      if (question.trim().length < 2 || answer.trim().length < 2) continue;
      // The answer is the owner's ruling; the question says what it is about.
      // Both are read so a question that merely repeats a word cannot pass.
      const check = covers(query, `${row.topic || ''} ${question} ${answer.slice(0, 3000)}`);
      if (!check.ok) continue;
      items.push({
        key: `qa:${Number(row.id)}`,
        kind: 'reader-answer',
        title: String(row.topic || question).slice(0, 200),
        category: 'পাঠকের প্রশ্নের উত্তর',
        // answers.html lists approved answers newest-first; it has no per-row
        // anchor, so the citation links the list rather than invent one.
        url: '/answers.html',
        source: 'DAWAH X — পাঠকের প্রশ্নোত্তর',
        text: `প্রশ্ন: ${question}\n\nউত্তর: ${answer}`.slice(0, BODY_CHARS),
        score: check.hit / check.of,
      });
      if (items.length >= LIMIT) break;
    }
    return { items, failed: false, limited: rows.length >= SCAN_ROWS };
  } catch (error) {
    console.warn('assistant-reader-answers-failed', String(error && error.message || error).slice(0, 120));
    return { items: [], failed: true, limited: false };
  }
}

// Everything newer than the published corpus that bears on this question.
// Both stores are optional: a deployment without the D1 bindings simply has no
// newer evidence, which is not a failure of the search.
export async function ownSources(query, env) {
  if (!query || typeof query !== 'string') return { items: [], failed: false };
  const [own, answers] = await Promise.all([ownArticles(query, env), readerAnswers(query, env)]);
  const items = [...own.items, ...answers.items].sort((a, b) => b.score - a.score).slice(0, LIMIT);
  return {
    items,
    // A store that raised an error is reported, so the reply can say that part
    // of the site could not be checked instead of silently ignoring it.
    failed: own.failed || answers.failed,
    limited: own.limited || answers.limited,
  };
}
