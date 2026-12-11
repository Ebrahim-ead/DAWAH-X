// Owner-written articles for «নিজের লেখা», stored in the dawahx_comments
// database (binding OWN_WRITING), beside the comments and the owner's videos.
//
// Two audiences share this module:
//
//   GET  /own-articles        the public reader (own-writing.html). The section
//                             is no longer password-locked, so this route needs
//                             no secret. It returns only rows that are
//                             'published' and whose publication instant has
//                             passed — never drafts.
//   GET  /own-articles/{id}   one published article, for a permalink.
//   POST /admin/own           the owner's editor (admin.html). Same
//                             ADMIN_PASSWORD secret and the same fixed-length
//                             digest comparison as the other review routes, so
//                             a reader cannot write here.
//
// The body is stored as plain text. The browser renders a deliberately small
// markdown subset and never inserts HTML, so a text written in the editor can
// never become a script on a public page.
import { json, preflight, readJson, withinLimit, cleanText } from './feedback-common.mjs';
import { recordAttempt } from './admin-log.mjs';
import { limitUnlessInternal } from './internal-call.mjs';
import { ensureTables } from './ensure-tables.mjs';

const TITLE_MAX = 200;
const KIND_MAX = 80;
const EXCERPT_MAX = 400;
const BODY_MAX = 60000;
const SOURCE_MAX = 400;
const LIST_MAX = 200;
const EVENT_MAX = 12;
const STATUSES = new Set(['draft', 'published', 'archived']);

function store(env) {
  // OWN_WRITING is the comments database under its own binding; if only
  // COMMENTS was configured, the same tables are still reachable through it.
  for (const name of ['OWN_WRITING', 'COMMENTS']) {
    const db = env?.[name];
    if (db && typeof db.prepare === 'function') return db;
  }
  return null;
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

// Only an https/http address is kept as the "original source" link; anything
// else (javascript:, data:) is dropped rather than stored and rendered later.
function cleanSource(value) {
  const raw = cleanText(value, SOURCE_MAX);
  if (!raw) return '';
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href.slice(0, SOURCE_MAX) : '';
  } catch (_) {
    return '';
  }
}

// What a public page may see: the text of a published article and nothing about
// the owner's work in progress.
function publicShape(row) {
  return {
    id: Number(row.id),
    title: String(row.title || ''),
    kind: String(row.kind || ''),
    excerpt: String(row.excerpt || ''),
    body: String(row.body || ''),
    source: String(row.source_url || ''),
    created_at: Number(row.created_at) || 0,
    publish_at: Number(row.publish_at) || 0,
  };
}

function ownerShape(row) {
  return {
    ...publicShape(row),
    status: String(row.status || 'draft'),
    updated_at: Number(row.updated_at) || 0,
  };
}

const PUBLIC_WHERE = "status = 'published' AND (publish_at = 0 OR publish_at <= ?)";
const PUBLIC_COLUMNS = 'id, title, kind, excerpt, body, source_url, created_at, publish_at';

export async function publicOwnArticles(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'GET, OPTIONS');
  if (request.method !== 'GET') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  // Fail closed but quietly: an unbound preview deployment simply has no
  // articles yet, and the reader page says so in its own words.
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  await ensureTables(db);
  try {
    const { results } = await db.prepare(
      `SELECT ${PUBLIC_COLUMNS} FROM own_articles
        WHERE ${PUBLIC_WHERE}
        ORDER BY (CASE WHEN publish_at = 0 THEN created_at ELSE publish_at END) DESC, id DESC
        LIMIT ?`,
    ).bind(nowSeconds(), LIST_MAX).all();
    return json({ articles: (results || []).map(publicShape) }, 200, origin);
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
}

// One article for a permalink. A draft or a future-dated text is reported as
// missing, never as "not yet": the answer must not leak unpublished titles.
export async function publicOwnArticle(request, env, origin, id) {
  if (request.method === 'OPTIONS') return preflight(origin, 'GET, OPTIONS');
  if (request.method !== 'GET') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  const key = Number(id);
  if (!Number.isInteger(key) || key <= 0) return json({ error: 'not_found' }, 404, origin);
  await ensureTables(db);
  try {
    // Bind in the order the placeholders appear: the id first, then the clock.
    const { results } = await db.prepare(
      `SELECT ${PUBLIC_COLUMNS} FROM own_articles WHERE id = ? AND status = 'published' AND (publish_at = 0 OR publish_at <= ?)`,
    ).bind(key, nowSeconds()).all();
    if (!results?.length) return json({ error: 'not_found' }, 404, origin);
    return json({ article: publicShape(results[0]) }, 200, origin);
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
}

async function samePassword(env, supplied) {
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return false;
  if (typeof supplied !== 'string' || !supplied || supplied.length > 200) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(supplied)),
    crypto.subtle.digest('SHA-256', encoder.encode(env.ADMIN_PASSWORD)),
  ]);
  let diff = 0;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// The editor sends the revision it loaded. If the stored row moved on in the
// meantime the write is refused instead of silently overwriting a newer text.
function revision(row) {
  return Number(row.updated_at) || 0;
}

async function note(db, articleId, action) {
  try {
    await db.prepare('INSERT INTO own_events (article_id, action, created_at) VALUES (?, ?, ?)')
      .bind(articleId, action, nowSeconds()).run();
    // Keep the log short: it is a convenience for the owner, not an archive.
    await db.prepare('DELETE FROM own_events WHERE id NOT IN (SELECT id FROM own_events ORDER BY id DESC LIMIT 200)').run();
  } catch (_) {
    // A fault in the log must never fail the real write.
  }
}

// The text that was there before a save, kept so it can be read again.
//
// It is written only when the text actually changed: saving the same body fifty
// times (a publish, a withdraw, a publish) must not bury the version that was
// really different under fifty copies of it. The newest twenty per article are
// kept; the rest go in the same breath, so the table cannot grow without a bound
// in a database that has no other copy.
const VERSION_KEEP = 20;

async function rememberVersion(db, articleId, row) {
  try {
    const title = String(row.title || '');
    const body = String(row.body || '');
    if (!title.trim() && !body.trim()) return; // nothing worth keeping
    const { results } = await db.prepare(
      'SELECT title, body FROM own_article_versions WHERE article_id = ? ORDER BY id DESC LIMIT 1',
    ).bind(articleId).all();
    const last = results?.[0];
    if (last && String(last.title || '') === title && String(last.body || '') === body) return;
    await db.prepare(
      'INSERT INTO own_article_versions (article_id, title, body, status, created_at) VALUES (?, ?, ?, ?, ?)',
    ).bind(articleId, title.slice(0, TITLE_MAX), body.slice(0, BODY_MAX), String(row.status || 'draft'), nowSeconds()).run();
    await db.prepare(
      `DELETE FROM own_article_versions WHERE article_id = ? AND id NOT IN
         (SELECT id FROM own_article_versions WHERE article_id = ? ORDER BY id DESC LIMIT ?)`,
    ).bind(articleId, articleId, VERSION_KEEP).run();
  } catch (_) {
    // A fault in the history must never fail the real save.
  }
}

async function versionList(db, articleId) {
  try {
    const { results } = await db.prepare(
      `SELECT id, title, body, status, created_at FROM own_article_versions
         WHERE article_id = ? ORDER BY id DESC LIMIT ?`,
    ).bind(articleId, VERSION_KEEP).all();
    return (results || []).map((row) => ({
      id: Number(row.id) || 0,
      title: String(row.title || ''),
      body: String(row.body || ''),
      status: String(row.status || 'draft'),
      at: Number(row.created_at) || 0,
    }));
  } catch (_) {
    return [];
  }
}

function fields(input) {
  const title = cleanText(input.title, TITLE_MAX);
  const kind = cleanText(input.kind, KIND_MAX) || 'নিজস্ব প্রবন্ধ';
  const body = String(input.body ?? '').replace(/\r\n?/g, '\n').slice(0, BODY_MAX).trim();
  const excerpt = cleanText(input.excerpt, EXCERPT_MAX) || body.replace(/[#>*_`[\]-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
  const source = cleanSource(input.source);
  return { title, kind, body, excerpt, source };
}

export async function reviewOwnArticles(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);
  const db = store(env);
  if (!db) return json({ error: 'unavailable' }, 503, origin);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  // Internal reads ride on the token the dashboard already spent; a browser's
  // call pays its own, exactly as before.
  if (!(await limitUnlessInternal(request, () => withinLimit(env, 'ADMIN_LIMITER', ip)))) {
    return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);
  }

  // A long article plus its metadata; the body itself is capped at 60k.
  const parsed = await readJson(request, BODY_MAX * 3 + 4096); // বাংলা ৩ বাইট/অক্ষর
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;
  if (!(await samePassword(env, input.password))) {
    // «নিরাপত্তা»: a wrong password here is a knock on the owner's door, and the
    // log is the only place it is remembered. Recording never throws and never
    // delays the 401 the caller has always received.
    await recordAttempt(env, request, 'fail', { hit: input.hit });
    return json({ error: 'incorrect' }, 401, origin);
  }
  // Only after the password: an anonymous request must not be able to trigger
  // schema work, however harmless it is.
  await ensureTables(db);

  try {
    if (input.action === 'list') {
      const { results } = await db.prepare(
        `SELECT id, title, kind, excerpt, body, source_url, created_at, updated_at, publish_at, status
           FROM own_articles ORDER BY updated_at DESC, id DESC LIMIT ?`,
      ).bind(LIST_MAX).all();
      const { results: events } = await db.prepare(
        'SELECT article_id, action, created_at FROM own_events ORDER BY id DESC LIMIT ?',
      ).bind(EVENT_MAX).all();
      return json({
        articles: (results || []).map(ownerShape),
        events: (events || []).map((e) => ({
          id: Number(e.article_id) || 0,
          action: String(e.action || ''),
          at: Number(e.created_at) || 0,
        })),
        now: nowSeconds(),
      }, 200, origin);
    }

    if (input.action === 'save') {
      const { title, kind, body, excerpt, source } = fields(input);
      if (title.length < 3) return json({ error: 'title_required' }, 400, origin);
      if (body.length < 1) return json({ error: 'body_required' }, 400, origin);
      const status = STATUSES.has(input.status) ? input.status : 'draft';
      const publishAtRaw = Number(input.publish_at);
      const publishAt = Number.isFinite(publishAtRaw) && publishAtRaw > 0 ? Math.floor(publishAtRaw) : 0;
      const stamp = nowSeconds();
      const id = Number(input.id);

      if (Number.isInteger(id) && id > 0) {
        const { results } = await db.prepare(
          'SELECT id, updated_at FROM own_articles WHERE id = ?',
        ).bind(id).all();
        if (!results?.length) return json({ error: 'not_found' }, 404, origin);
        if (input.rev !== undefined && Number(input.rev) !== revision(results[0])) {
          return json({ error: 'conflict' }, 409, origin);
        }
        // The text as it stands is copied aside before the overwrite — the only
        // moment it is still there. Nothing changes, nothing is copied: pressing
        // «প্রকাশ করুন» twice is one version, not two.
        const { results: previous } = await db.prepare(
          'SELECT title, body, status FROM own_articles WHERE id = ?',
        ).bind(id).all();
        const was = previous?.[0];
        if (was && (String(was.title || '') !== title || String(was.body || '') !== body)) {
          await rememberVersion(db, id, was);
        }
        await db.prepare(
          `UPDATE own_articles
              SET title = ?, kind = ?, excerpt = ?, body = ?, source_url = ?,
                  updated_at = ?, publish_at = ?, status = ?
            WHERE id = ?`,
        ).bind(title, kind, excerpt, body, source, stamp, publishAt, status, id).run();
        await note(db, id, status === 'published' ? 'publish' : 'update');
        return json({ ok: true, id, updated_at: stamp, status }, 200, origin);
      }

      const { meta } = await db.prepare(
        `INSERT INTO own_articles (title, kind, excerpt, body, source_url, created_at, updated_at, publish_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(title, kind, excerpt, body, source, stamp, stamp, publishAt, status).run();
      const newId = Number(meta?.last_row_id) || 0;
      await note(db, newId, status === 'published' ? 'publish' : 'create');
      return json({ ok: true, id: newId, updated_at: stamp, status }, 200, origin);
    }

    // What this article used to say. Read on demand — the editor list has no room
    // for the bodies of twenty old versions of every article.
    if (input.action === 'versions') {
      const id = Number(input.id);
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'invalid' }, 400, origin);
      return json({ ok: true, versions: await versionList(db, id) }, 200, origin);
    }

    if (input.action === 'set') {
      const id = Number(input.id);
      const status = input.status;
      if (!Number.isInteger(id) || id <= 0 || !STATUSES.has(status)) return json({ error: 'invalid' }, 400, origin);
      const { results } = await db.prepare('SELECT id, body FROM own_articles WHERE id = ?').bind(id).all();
      if (!results?.length) return json({ error: 'not_found' }, 404, origin);
      // Publishing an empty article is refused even if the row was edited
      // outside this page.
      if (status === 'published' && String(results[0].body || '').trim().length < 1) {
        return json({ error: 'body_required' }, 400, origin);
      }
      const stamp = nowSeconds();
      // "Publish now" clears any future date the owner had set earlier.
      await db.prepare('UPDATE own_articles SET status = ?, updated_at = ?, publish_at = CASE WHEN ? = \'published\' AND publish_at > ? AND ? = 1 THEN 0 ELSE publish_at END WHERE id = ?')
        .bind(status, stamp, status, stamp, input.clear_publish_at === true ? 1 : 0, id).run();
      await note(db, id, status);
      return json({ ok: true, updated_at: stamp, status }, 200, origin);
    }

    if (input.action === 'delete') {
      const id = Number(input.id);
      if (!Number.isInteger(id) || id <= 0) return json({ error: 'invalid' }, 400, origin);
      await db.prepare('DELETE FROM own_articles WHERE id = ?').bind(id).run();
      await note(db, 0, 'delete');
      return json({ ok: true }, 200, origin);
    }

    return json({ error: 'invalid_action' }, 400, origin);
  } catch (_) {
    return json({ error: 'unavailable' }, 503, origin);
  }
}
