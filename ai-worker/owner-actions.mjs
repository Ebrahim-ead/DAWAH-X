// Everything the console writes through one door.
//
// The dashboard reads a whole evening's work in one request; the writing side was
// still one request per click, and each of those clicks paid a token from the
// owner's ten-a-minute limiter. Twenty comments approved by hand was twenty
// requests and a 429 in the middle of the queue. This module is the mirror of
// `owner-dashboard.mjs` for writes: one password check, one limiter token, and
// every change inside it goes through the route that already owns it — the same
// validation, the same tables, the same sentences when a write is refused.
//
// There is no new permission here. `apply` is a switch over the routes that
// already exist (`/admin/comments` `set`, `/admin/questions` `set`, …); a bug in
// this file can do exactly what the owner could do by pressing the button, and
// nothing more. What is new is only:
//
//   · `batch` — many of those presses inside one request (`actions`), each
//     answered separately, so one refused row does not hide the other nineteen;
//   · `owner_log` — a small, bounded record of what was done, when, to what, and
//     with what title. It is what «কে কী করল» needs and what a backup would miss;
//   · `unsubscribe` — the one link in an email that must work without a password,
//     signed with a secret so it cannot be guessed and cannot be forged.
import { json, preflight, readJson } from './feedback-common.mjs';
import { ensureTables } from './ensure-tables.mjs';
import { moderateComments } from './comments.mjs';
import { reviewQuestions } from './questions.mjs';
import { reviewWritings } from './submit-writing.mjs';
import { reviewOwnArticles } from './own-articles.mjs';
import { setPresence, removeLivePresence, answerLive, openSessions, presenceState, closeLiveAsk as closeSession } from './live-ask.mjs';

// The kinds the console can name in one batch and the route each one belongs to.
const KINDS = {
  comments: '/admin/comments',
  questions: '/admin/questions',
  writings: '/admin/writings',
  own: '/admin/own',
};

// A batch is bounded on both sides: twenty changes is a whole loop of the queue,
// and a hundred is a script. The console asks for the same number, so a press
// that would exceed it is refused before any of it is written.
const BATCH_MAX = 20;

export async function samePassword(env, supplied) {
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

export async function withinOwnerLimit(env, key) {
  const limiter = env?.ADMIN_LIMITER;
  if (typeof limiter?.limit !== 'function') return false;
  try {
    return (await limiter.limit({ key })).success === true;
  } catch (_) {
    return false;
  }
}

/** One signed link, without a library: a very small hash of the secret. */
export async function signOwner(env, value) {
  if (!env.ADMIN_PASSWORD) return '';
  const data = new TextEncoder().encode('dawahx-unsubscribe|' + String(value) + '|' + env.ADMIN_PASSWORD);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// Two parts, compared in constant time: a link is authentic or it is not.
async function signatureOk(env, value, supplied) {
  const want = await signOwner(env, value);
  if (!want || typeof supplied !== 'string' || supplied.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ supplied.charCodeAt(i);
  return diff === 0;
}

/**
 * The link in an email that says «আরও মেইল চাই না».
 *
 * It has to work in a mail client, where there is no password and no page loaded,
 * so it is a GET with the address and the signature. It writes nothing about the
 * reader except the one thing they asked for: this address gets no more mail from
 * the panel. Unsubscribing twice is not an error; a forged signature is.
 */
export async function ownerUnsubscribe(request, env, origin) {
  if (request.method === 'OPTIONS') return unsubscribePage('', origin);
  if (request.method !== 'GET') return unsubscribePage('', origin);
  const url = new URL(request.url);
  const email = String(url.searchParams.get('email') || '').trim().toLowerCase().slice(0, 254);
  const sig = String(url.searchParams.get('sig') || '');
  const store = env?.COMMENTS || env?.OWN_WRITING;
  if (!email || !email.includes('@')) return unsubscribePage('', origin);
  if (!store || typeof store.prepare !== 'function') return unsubscribePage('', origin);
  if (!(await signatureOk(env, email, sig))) return unsubscribePage('', origin);
  await ensureTables(store).catch(() => {});
  let ok = true;
  try {
    await store.prepare('INSERT OR IGNORE INTO owner_unsubscribed (email, created_at) VALUES (?, ?)')
      .bind(email, Math.floor(Date.now() / 1000)).run();
  } catch (_) {
    ok = false;
  }
  return unsubscribePage(ok ? email : '', origin);
}

// A page a reader lands on, in the site's own words. Nothing about the request is
// printed except that it was done; a forged link says the same thing, so the page
// cannot be used to test guesses.
function unsubscribePage(email, origin) {
  const done = Boolean(email);
  const title = done ? 'আরও মেইল পাঠানো হবে না' : 'লিংকটি ব্যবহার করা যায়নি';
  const body = done
    ? 'এই ঠিকানায় আর কোনো মেইল পাঠানো হবে না। ভুলে চাপা পড়লে আবার সাইট থেকে যোগাযোগ করতে পারেন।'
    : 'লিংকটি পুরোনো বা অসম্পূর্ণ। মেইলের বোতামটি আবার চাপুন, অথবা সরাসরি সাইটের যোগাযোগের পাতায় লিখুন।';
  const html = '<!doctype html><html lang="bn"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<meta name="robots" content="noindex">'
    + '<title>' + title + ' — DAWAH X</title>'
    + '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#08151a;color:#e8f1f5;'
    + 'font-family:system-ui,"Segoe UI",Tahoma,sans-serif;padding:24px}main{max-width:32rem;text-align:center}'
    + 'h1{font-size:1.35rem;line-height:1.6;margin:0 0 12px}p{color:#93a4b8;line-height:1.9;margin:0 0 18px}'
    + 'a{display:inline-flex;align-items:center;min-height:44px;padding:10px 18px;border-radius:11px;'
    + 'border:1px solid rgba(246,196,83,.45);color:#ffe6ad;text-decoration:none;font-weight:700}'
    + '</style></head><body><main><h1>' + title + '</h1><p>' + body + '</p>'
    + '<a href="index.html">সাইটে ফিরে যান</a></main></body></html>';
  return new Response(html, {
    status: done ? 200 : 400,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // A link in an email is opened once; nothing about the reader is cached.
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex',
      ...(origin ? { 'Access-Control-Allow-Origin': origin } : {}),
    },
  });
}

/**
 * One press, many changes.
 *
 * Each item names a section, a row and the status the owner chose — exactly the
 * payload the single-row button sends. The item is handed to the route that owns
 * it as a real sub-request with the same password, so no rule is re-implemented
 * and no rule is skipped; what comes back is that route's own answer, per row.
 */
// What the change log calls a press: the verb and the state it produced, so a
// line reads out of the same list of words the cards use.
function logAction(item) {
  const action = String((item && item.action) || 'set');
  if (action === 'delete') return 'delete';
  if (action === 'answer') return 'answer:' + String((item && item.status) || 'pending');
  return 'set:' + String((item && item.status) || '');
}

async function applyOne(item, env, origin, password) {
  const kind = KINDS[String(item && item.kind)];
  if (!kind) return { ok: false, error: 'invalid' };
  const id = Number(item && item.id);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'invalid' };
  const action = String((item && item.action) || 'set');
  if (!['set', 'answer', 'delete'].includes(action)) return { ok: false, error: 'invalid' };
  // Only a question has an answer to write.
  if (action === 'answer' && kind !== '/admin/questions') return { ok: false, error: 'invalid' };
  // Deleting a comment, a question or an article is a route each of them already
  // has; a writing has no delete at all, so the batch refuses it here rather than
  // inventing one.
  if (action === 'delete' && !['comments', 'questions', 'own'].includes(String(item.kind))) {
    return { ok: false, error: 'invalid' };
  }

  const ip = item.__ip;
  const body = { password, action, id };
  if (action === 'set') body.status = String((item && item.status) || '');
  // The answer text is passed through untouched: the questions route is what
  // trims and caps it, and this file must not become a second opinion on that.
  if (action === 'answer') {
    body.answer = String((item && item.answer) || '');
    body.status = String((item && item.status) || 'pending');
  }
  if (kind === '/admin/own' && action === 'set' && item.clear_publish_at === true) body.clear_publish_at = true;
  if (kind === '/admin/writings') body.note = String((item && item.note) || '');

  const request = new Request('https://worker.test' + kind, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: JSON.stringify(body),
  });
  const route = kind === '/admin/comments' ? moderateComments
    : kind === '/admin/questions' ? reviewQuestions
    : kind === '/admin/writings' ? reviewWritings : reviewOwnArticles;
  const response = await route(request, env, origin);
  const answer = await response.json().catch(() => ({}));
  if (response.status === 200) return { ok: true, status: answer.status || body.status || '', id };
  return { ok: false, error: String(answer.error || 'failed'), id };
}

export async function ownerActions(request, env, origin) {
  if (request.method === 'OPTIONS') return preflight(origin, 'POST, OPTIONS');
  if (request.method !== 'POST') return json({ error: 'method' }, 405, origin);

  const store = env?.COMMENTS || env?.OWN_WRITING;
  if (!store || typeof store.prepare !== 'function') return json({ error: 'unavailable' }, 503, origin);
  if (typeof env.ADMIN_PASSWORD !== 'string' || !env.ADMIN_PASSWORD) return json({ error: 'unavailable' }, 503, origin);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ error: 'unavailable' }, 403, origin);
  if (!(await withinOwnerLimit(env, ip))) return json({ error: 'rate_limit', retry_after: 60 }, 429, origin);

  const parsed = await readJson(request, 8192);
  if (parsed.error) return json({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value;
  if (!(await samePassword(env, input.password))) return json({ error: 'incorrect' }, 401, origin);
  await ensureTables(store);

  // The log is written here and read by the dashboard; a table that cannot be
  // created yet is a missing line, never a failed batch.
  const log = async (kind, id, action, title) => {
    try {
      await store.prepare('INSERT INTO owner_log (kind, row_id, action, title, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(String(kind || ''), Number(id) || 0, String(action || ''), String(title || '').slice(0, 120), Math.floor(Date.now() / 1000)).run();
      // Bounded: the last five hundred changes, and nothing older. This is the
      // console's memory, not an archive.
      await store.prepare('DELETE FROM owner_log WHERE id NOT IN (SELECT id FROM owner_log ORDER BY id DESC LIMIT 500)').run();
    } catch (_) {}
  };

  if (input.action === 'log-list') {
    let rows = [];
    try {
      const found = await store.prepare('SELECT id, kind, row_id, action, title, created_at FROM owner_log ORDER BY id DESC LIMIT 60').all();
      rows = Array.isArray(found.results) ? found.results : [];
    } catch (_) {}
    return json({ ok: true, log: rows.map((row) => ({
      id: Number(row.id) || 0,
      kind: String(row.kind || ''),
      row_id: Number(row.row_id) || 0,
      action: String(row.action || ''),
      title: String(row.title || ''),
      at: Number(row.created_at) || 0,
    })) }, 200, origin);
  }

  if (input.action === 'unsub-list') {
    let rows = [];
    try {
      const found = await store.prepare('SELECT email, created_at FROM owner_unsubscribed ORDER BY created_at DESC LIMIT 200').all();
      rows = Array.isArray(found.results) ? found.results : [];
    } catch (_) {}
    return json({ entries: rows.map((row) => ({ email: String(row.email || ''), at: Number(row.created_at) || 0 })) }, 200, origin);
  }

  if (input.action === 'batch') {
    const list = Array.isArray(input.actions) ? input.actions : [];
    if (!list.length) return json({ error: 'invalid' }, 400, origin);
    if (list.length > BATCH_MAX) return json({ error: 'too_many', limit: BATCH_MAX }, 400, origin);
    const results = [];
    for (const item of list) {
      const one = await applyOne(Object.assign({}, item, { __ip: ip }), env, origin, input.password);
      // A wrong password inside the loop ends it: every remaining row would fail
      // the same way, and the console should stop, not report twenty failures.
      if (!one.ok && one.error === 'incorrect') return json({ error: 'incorrect' }, 401, origin);
      if (one.ok) await log(item.kind, item.id, logAction(item), item.title);
      results.push(one);
    }
    const done = results.filter((one) => one.ok).length;
    return json({ ok: done > 0, results, done, failed: results.length - done }, 200, origin);
  }

  // A single change: the same shape as one item of a batch, so a console that
  // needs one press sends one and a console that needs twenty sends twenty.
  if (input.action === 'single') {
    const one = await applyOne(Object.assign({}, input.item || input, { __ip: ip }), env, origin, input.password);
    if (one.ok) await log((input.item || input).kind, (input.item || input).id, logAction(input.item || input), (input.item || input).title);
    return json(one, one.ok ? 200 : 400, origin);
  }

  // --- «টিমের সাথে কথা বলুন» -------------------------------------------------
  // The owner's console is the other half of `live-ask.mjs`. A conversation is a list
  // of turns, so the console needs to read the whole of one, write into it, and end it:
  //
  //   · `live-presence` — the toggle. Only «on» writes a heartbeat; «off» deletes the
  //     key, so a visitor never sees the offer while nobody is watching.
  //   · `live-list`     — open conversations with their transcripts, newest first.
  //   · `live-say`      — one team turn. It lands in that visitor's chat labelled
  //     «টিমের লেখা উত্তর»; this route cannot make it look like an AI answer.
  //   · `live-close`    — the owner ends a conversation (the visitor can too, and
  //     fifteen minutes of silence ends it by itself).
  if (input.action === 'live-presence') {
    const on = input.on !== false;
    const ok = on ? await setPresence(env, true) : await removeLivePresence(env);
    // «on» cannot be honoured without the store; say so instead of pretending.
    if (!ok) return json({ error: 'unavailable' }, 503, origin);
    return json({ ok: true, online: on }, 200, origin);
  }

  if (input.action === 'live-list') {
    const presence = await presenceState(env);
    const sessions = presence.online || input.anyway === true ? await openSessions(env, 10) : [];
    // A missing binding is an empty list with `online:false`, never a 503: the
    // console then says «এখন কেউ কথা বলছে না», which is true.
    return json({ ok: true, online: presence.online, sessions }, 200, origin);
  }

  if (input.action === 'live-say') {
    const written = await answerLive(env, input.token, input.answer);
    if (written.error) return json({ error: written.error }, written.error === 'expired' || written.error === 'closed' ? 410 : written.error === 'invalid' ? 400 : written.error === 'too_large' ? 413 : 503, origin);
    await log('live', 0, 'say', String(input.answer || '').slice(0, 90));
    return json({ ok: true, at: written.at }, 200, origin);
  }

  if (input.action === 'live-close') {
    const closed = await closeSession(env, input.token);
    if (closed.error) return json(closed, 400, origin);
    await log('live', 0, 'close', '');
    return json({ ok: true }, 200, origin);
  }

  return json({ error: 'invalid_action' }, 400, origin);
}
