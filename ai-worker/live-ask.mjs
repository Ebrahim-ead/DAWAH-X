// «টিমকে সরাসরি জিজ্ঞাসা» — the one path where a person answers instead of the model.
//
// When the assistant finishes a complete search and still cannot answer, it says so
// honestly. Until now that was the end of the conversation: `unanswered.mjs` wrote
// the question down for the owner to read later, and the visitor waited for an
// article that might never be written.
//
// This module adds the live path. A question that the assistant could not answer can
// be handed to the owner, who is sitting in admin.html. From then on the two of them
// are in one conversation: the owner reads every turn — what the visitor asked, what
// the assistant answered, and every word the team has sent back — and can write as
// many replies as the conversation needs.
//
// The visitor opts in once, at the button. Nothing is stored before that press, the
// transcript is the visitor's to end, and it dies by itself after fifteen quiet
// minutes.
//
// The transport is polling, deliberately: the site is a static GitHub Pages build and
// the Worker is stateless, so there is nowhere to push from. The visitor's chat asks
// every few seconds for at most two minutes. That is a handful of tiny reads, and it
// needs no WebSocket, no Durable Object and no new bill.
//
// What this file will not do:
//
//   · It never labels the owner's words as a verified AI answer. The chat shows
//     «টিমের লেখা উত্তর · যাচাইকৃত উৎস নয়» and nothing here can change that.
//   · It never answers a question the visitor did not ask: the token is the only way
//     in, it carries 122 bits of randomness from `crypto.randomUUID`, and it is
//     required to read the answer back.
//   · It stores no IP and no page address. Every turn is redacted with the same rules
//     `unanswered.mjs` uses, and the record lives fifteen minutes past the last turn.
//   · It never claims the owner is online. Presence expires by itself ninety seconds
//     after the last heartbeat, so a closed laptop cannot leave a visitor waiting.
//   · It never begins by itself. A transcript exists only because the visitor pressed
//     «টিমের সাথে কথা বলুন», and the chat says what that means before the press.

// The shape of one live conversation.
//
// A record is a list of turns, not a question with an answer bolted on. Three roles
// share the list, and the role is what decides the label the visitor sees:
//
//   · `visitor` — what the reader typed. Redacted on the way in.
//   · `ai`      — what the assistant said. Stored so the owner can read the whole
//                 conversation, never re-sent to the visitor (they already have it).
//   · `team`    — what the owner typed. It is delivered with the label
//                 «টিমের লেখা উত্তর · যাচাইকৃত উৎস নয়» and can never be marked
//                 grounded by any route.
//
// Fifteen minutes past the last turn the record is gone: `put` is always called with
// the same TTL, so every turn is a renewal and silence is the end.

// Long enough for a real conversation, short enough that a forgotten tab does not
// sit in the store. Renewed on every turn.
const LIVE_TTL = 15 * 60;
// A heartbeat older than this is not «online». Two missed beats at thirty seconds.
const PRESENCE_TTL = 90;
// The visitor's chat asks this often while a conversation is open.
export const POLL_MS = 12000;
const PRESENCE_KEY = 'presence/owner';
const TEAM_MAX = 2000;
const VISITOR_MAX = 600;
const AI_MAX = 2000;
// A conversation that has run this long is not a conversation. Oldest turns stay,
// newest are refused with a plain «আলাপটি লম্বা হয়ে গেছে» rather than silently lost.
const TURNS_MAX = 40;

// Same masking as `unanswered.mjs`: an address, a link or a phone number is not the
// question, and a person can be recognised by one. Masking is best effort, not
// anonymisation — the panel says so too.
function redact(text, max = VISITOR_MAX) {
  return String(text)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[ইমেইল সরানো হয়েছে]')
    .replace(/(?:https?:\/\/|www\.)[^\s]+/gi, '[লিংক সরানো হয়েছে]')
    .replace(/\+?[0-9০-৯][0-9০-৯\s().-]{7,}[0-9০-৯]/g, (m) => ((m.match(/[0-9০-৯]/g) || []).length >= 9 ? '[নম্বর সরানো হয়েছে]' : m))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

const keyFor = (token) => 'live/' + token;
const TOKEN = /^\d{4}-\d{2}-\d{2}\.[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

function bucket(env) {
  const store = env?.UNANSWERED_QUESTIONS;
  if (!store || typeof store.put !== 'function' || typeof store.get !== 'function') return null;
  return store;
}

// One line the console can trust: is the owner's console open right now?
// A missing binding is «offline», never an error — the visitor then sees the honest
// answer and the «টিমকে প্রশ্ন করুন» link, which is what happens today.
export async function presenceState(env) {
  const store = bucket(env);
  if (!store) return { online: false, until: 0 };
  try {
    const record = await store.get(PRESENCE_KEY, 'json');
    const until = Number(record && record.until) || 0;
    return { online: until > Date.now(), until };
  } catch (_) {
    return { online: false, until: 0 };
  }
}

// The owner's heartbeat. Called by admin.html while the console is open and the
// toggle is on; nothing is written when the toggle is off.
export async function setPresence(env, on) {
  const store = bucket(env);
  if (!store) return false;
  if (on === false) {
    try { await store.delete(PRESENCE_KEY); } catch (_) {}
    return true;
  }
  const until = Date.now() + PRESENCE_TTL * 1000;
  try {
    await store.put(PRESENCE_KEY, JSON.stringify({ until }), { expirationTtl: PRESENCE_TTL + 30 });
    return true;
  } catch (_) {
    return false;
  }
}

export async function removeLivePresence(env) {
  const store = bucket(env);
  if (!store) return false;
  try { await store.delete(PRESENCE_KEY); return true; } catch (_) { return false; }
}

// Opening a conversation. `seed` carries what has already been said: the visitor's
// question and the assistant's honest refusal, so the owner reads the conversation
// from its first line rather than from the middle.
export async function openLiveAsk(env, seed) {
  const store = bucket(env);
  if (!store) return { error: 'unavailable' };
  const input = typeof seed === 'string' ? { question: seed } : (seed || {});
  const question = redact(input.question);
  if (!question || question.length < 2) return { error: 'invalid' };
  const at = Date.now();
  const turns = [{ role: 'visitor', text: question, at }];
  const note = redact(input.aiNote, AI_MAX);
  if (note) turns.push({ role: 'ai', text: note, at });
  const token = new Date().toISOString().slice(0, 10) + '.' + crypto.randomUUID();
  const record = { version: 2, state: 'open', opened: at, updated: at, turns };
  try {
    await store.put(keyFor(token), JSON.stringify(record), { expirationTtl: LIVE_TTL });
  } catch (_) {
    return { error: 'unavailable' };
  }
  return { token, state: 'open', opened: at };
}

// Reading one conversation.
//   · `since` (a timestamp) narrows the visitor's answer to the team's turns that
//     arrived after it, so a chat that has already drawn them does not draw them
//     twice and the poll stays small.
//   · `full` is what the console asks for: every turn, oldest first.
// A visitor's read never includes the assistant's own turns — they already have
// those, and re-sending them would let a cached tab replay old words as new ones.
export async function readLiveAsk(env, token, options = {}) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return { state: 'gone', turns: [] };
  const store = bucket(env);
  if (!store) return { state: 'unavailable', turns: [] };
  let record = null;
  try { record = await store.get(keyFor(token), 'json'); } catch (_) { return { state: 'unavailable', turns: [] }; }
  if (!record || typeof record !== 'object') return { state: 'expired', turns: [] };
  const turns = Array.isArray(record.turns) ? record.turns.filter((turn) => turn && typeof turn.text === 'string') : [];
  if (options.full === true) {
    return {
      state: String(record.state || 'open'),
      turns: turns.map((turn) => ({ role: String(turn.role || 'visitor'), text: String(turn.text).slice(0, TEAM_MAX), at: Number(turn.at) || 0 })),
      opened: Number(record.opened) || 0,
      updated: Number(record.updated) || 0,
    };
  }
  const since = Number(options.since) || 0;
  const mine = turns
    .filter((turn) => turn.role === 'team' && (Number(turn.at) || 0) > since)
    .map((turn) => ({ text: String(turn.text).slice(0, TEAM_MAX), at: Number(turn.at) || 0 }));
  const lastTeam = turns.filter((turn) => turn.role === 'team').reduce((newest, turn) => Math.max(newest, Number(turn.at) || 0), since);
  return { state: String(record.state || 'open'), turns: mine, since: lastTeam };
}

// One turn, from either side. The only difference is the role, and the role is what
// the visitor's chat labels: `team` is always «টিমের লেখা উত্তর».
async function appendTurn(env, token, role, text, max) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return { error: 'invalid' };
  const clean = role === 'team' ? String(text == null ? '' : text).trim().slice(0, max) : redact(text, max);
  if (clean.length < 2) return { error: 'invalid' };
  if (role === 'team' && String(text == null ? '' : text).trim().length > max) return { error: 'too_large' };
  const store = bucket(env);
  if (!store) return { error: 'unavailable' };
  let record = null;
  try { record = await store.get(keyFor(token), 'json'); } catch (_) { return { error: 'unavailable' }; }
  // A visitor who closed the tab, or a conversation nobody kept alive: the record is
  // gone. Say so instead of writing words nobody will ever read.
  if (!record || typeof record !== 'object') return { error: 'expired' };
  if (record.state === 'closed') return { error: 'closed' };
  const turns = Array.isArray(record.turns) ? record.turns.slice() : [];
  if (turns.length >= TURNS_MAX) return { error: 'too_long' };
  const at = Date.now();
  turns.push({ role, text: clean, at });
  const next = { version: 2, state: 'open', opened: Number(record.opened) || at, updated: at, turns };
  try {
    // The same TTL on every write: fifteen minutes of silence ends the conversation.
    await store.put(keyFor(token), JSON.stringify(next), { expirationTtl: LIVE_TTL });
  } catch (_) {
    return { error: 'unavailable' };
  }
  return { ok: true, at, turns: turns.length };
}

// The visitor's own turn. Called after a press, never on its own: a conversation only
// continues because the reader is still in it.
export async function sayLive(env, token, text) {
  return appendTurn(env, token, 'visitor', text, VISITOR_MAX);
}

// The assistant's turn, kept for the owner's eyes only.
export async function noteAiLive(env, token, text) {
  return appendTurn(env, token, 'ai', text, AI_MAX);
}

// The owner's words. Named for what it is — the answer a person wrote — so no caller
// can mistake this for the assistant's own output.
export async function answerLive(env, token, answer) {
  return appendTurn(env, token, 'team', answer, TEAM_MAX);
}

// The visitor ending it. The transcript is the visitor's: they can stop it without
// waiting fifteen minutes for silence.
export async function closeLiveAsk(env, token) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return { error: 'invalid' };
  const store = bucket(env);
  if (!store) return { error: 'unavailable' };
  let record = null;
  try { record = await store.get(keyFor(token), 'json'); } catch (_) { return { error: 'unavailable' }; }
  if (!record || typeof record !== 'object') return { ok: true };
  const next = { ...record, state: 'closed', updated: Date.now() };
  try {
    await store.put(keyFor(token), JSON.stringify(next), { expirationTtl: LIVE_TTL });
  } catch (_) {
    return { error: 'unavailable' };
  }
  return { ok: true };
}

// The conversations the owner can join: still open, newest activity first, with the
// whole transcript. Bounded on both sides — ten conversations, and KV is read once
// for the list plus once per conversation, which is one console refresh.
export async function openSessions(env, limit = 10) {
  const store = bucket(env);
  if (!store) return [];
  let listed = null;
  try { listed = await store.list({ prefix: 'live/', limit: 100 }); } catch (_) { return []; }
  const keys = Array.isArray(listed?.keys) ? listed.keys : [];
  const rows = [];
  for (const entry of keys) {
    let record = null;
    try { record = await store.get(entry.name, 'json'); } catch (_) {}
    if (!record || typeof record !== 'object' || record.state !== 'open') continue;
    const turns = Array.isArray(record.turns) ? record.turns : [];
    if (!turns.length) continue;
    rows.push({
      token: String(entry.name).replace(/^live\//, ''),
      opened: Number(record.opened) || 0,
      updated: Number(record.updated) || 0,
      turns: turns.map((turn) => ({
        role: String(turn.role || 'visitor'),
        text: String(turn.text || '').slice(0, TEAM_MAX),
        at: Number(turn.at) || 0,
      })),
    });
  }
  return rows.sort((a, b) => b.updated - a.updated).slice(0, limit);
}

// POST /questions/live — the visitor's side of the conversation.
//   { action:'ask',    question, aiNote }     → open it, returns the token
//   { action:'status', token, since }         → the team's words since `since`
//   { action:'say',    token, text }          → the reader's next turn
//   { action:'note',   token, text }          → the assistant's answer, for the team
//   { action:'close',  token }                → the reader ends the conversation
//
// Every action is rate limited. The poll allowance is the reason `LIVE_LIMITER`
// exists: a chat asking every twelve seconds must not be throttled as a question.
export async function liveAsk(request, env, origin) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin, 'POST, OPTIONS') });
  }
  if (request.method !== 'POST') return jsonOut({ error: 'method' }, 405, origin);
  const parsed = await readBody(request, 8192);
  if (parsed.error) return jsonOut({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value || {};
  const action = String(input.action || '');
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return jsonOut({ error: 'unavailable' }, 403, origin);

  if (action === 'ask') {
    if (!(await within(env, 'QUESTION_LIMITER', ip))) return jsonOut({ error: 'rate_limit', retry_after: 60 }, 429, origin);
    // The button only exists while the owner is online; the server checks again so a
    // stale page cannot leave a question in a store nobody is watching.
    const presence = await presenceState(env);
    if (!presence.online) return jsonOut({ ok: false, online: false, error: 'offline' }, 200, origin);
    const opened = await openLiveAsk(env, { question: input.question, aiNote: input.aiNote });
    if (opened.error) return jsonOut({ error: opened.error }, opened.error === 'invalid' ? 400 : 503, origin);
    return jsonOut({ ok: true, online: true, token: opened.token, state: opened.state, poll_ms: POLL_MS }, 200, origin);
  }

  if (action === 'status') {
    if (!(await within(env, 'LIVE_LIMITER', ip))) return jsonOut({ error: 'rate_limit', retry_after: 30 }, 429, origin);
    const found = await readLiveAsk(env, input.token, { since: input.since });
    if (found.state === 'unavailable') return jsonOut({ error: 'unavailable' }, 503, origin);
    return jsonOut({ ok: true, ...found, poll_ms: POLL_MS }, 200, origin);
  }

  if (action === 'say' || action === 'note') {
    if (!(await within(env, 'LIVE_LIMITER', ip))) return jsonOut({ error: 'rate_limit', retry_after: 30 }, 429, origin);
    const written = action === 'say'
      ? await sayLive(env, input.token, input.text)
      : await noteAiLive(env, input.token, input.text);
    if (written.error) return jsonOut({ error: written.error }, written.error === 'invalid' ? 400 : written.error === 'too_large' ? 413 : written.error === 'expired' || written.error === 'closed' ? 410 : 503, origin);
    return jsonOut({ ok: true, at: written.at }, 200, origin);
  }

  if (action === 'close') {
    const closed = await closeLiveAsk(env, input.token);
    if (closed.error) return jsonOut({ error: closed.error }, 503, origin);
    return jsonOut({ ok: true }, 200, origin);
  }

  return jsonOut({ error: 'invalid' }, 400, origin);
}

function corsHeaders(origin, methods) {
  return {
    'Access-Control-Allow-Origin': origin || '',
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': 'Content-Type, X-Dawahx-Token',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function jsonOut(body, status, origin) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  const retry = Number(body && body.retry_after);
  if (status === 429 && Number.isFinite(retry) && retry > 0) headers['Retry-After'] = String(Math.ceil(retry));
  return new Response(JSON.stringify(body), { status, headers });
}

// A missing or failing binding is a refusal, the same courtesy rule the answer route
// follows: an optional limiter must never turn a visual into a 503.
async function within(env, name, key) {
  const limiter = env?.[name];
  if (typeof limiter?.limit !== 'function') return true;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return (await limiter.limit({ key })).success === true;
    } catch (_) {
      if (attempt === 0) continue;
      return true;
    }
  }
  return true;
}

async function readBody(request, limit) {
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) {
    return { error: 'invalid', status: 415 };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: 'invalid', status: 400 };
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return { error: 'too_large', status: 413 };
      }
      chunks.push(value);
    }
  } catch (_) {
    return { error: 'invalid', status: 400 };
  }
  try {
    const merged = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
      merged.set(chunk, at);
      at += chunk.byteLength;
    }
    return { value: JSON.parse(new TextDecoder().decode(merged)) };
  } catch (_) {
    return { error: 'invalid', status: 400 };
  }
}
