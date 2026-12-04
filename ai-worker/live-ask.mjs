// «টিমকে সরাসরি জিজ্ঞাসা» — the one path where a person answers instead of the model.
//
// When the assistant finishes a complete search and still cannot answer, it says so
// honestly. Until now that was the end of the conversation: `unanswered.mjs` wrote
// the question down for the owner to read later, and the visitor waited for an
// article that might never be written.
//
// This module adds the live path. A question that the assistant could not answer can
// be handed to the owner, who is sitting in admin.html. The owner types an answer and
// it lands in that visitor's chat, in the turn they are already in.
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
//   · It stores no IP, no history and no page address. The question text is redacted
//     with the same rules `unanswered.mjs` uses, and the record lives fifteen minutes.
//   · It never claims the owner is online. Presence expires by itself ninety seconds
//     after the last heartbeat, so a closed laptop cannot leave a visitor waiting.

// Long enough for the owner to read the question and type an answer; short enough
// that a forgotten record does not sit in the store.
const LIVE_TTL = 15 * 60;
// A heartbeat older than this is not «online». Two missed beats at thirty seconds.
const PRESENCE_TTL = 90;
// The visitor waits two minutes at most, so the chat asks twelve times. The binding
// allows twenty a minute per address, which leaves room for the question itself.
export const POLL_MS = 10000;
export const WAIT_MS = 120000;
const PRESENCE_KEY = 'presence/owner';
const ANSWER_MAX = 2000;
const QUESTION_MAX = 600;

// Same masking as `unanswered.mjs`: an address, a link or a phone number is not the
// question, and a person can be recognised by one. Masking is best effort, not
// anonymisation — the panel says so too.
function redact(text) {
  return String(text)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[ইমেইল সরানো হয়েছে]')
    .replace(/(?:https?:\/\/|www\.)[^\s]+/gi, '[লিংক সরানো হয়েছে]')
    .replace(/\+?[0-9০-৯][0-9০-৯\s().-]{7,}[0-9০-৯]/g, (m) => ((m.match(/[0-9০-৯]/g) || []).length >= 9 ? '[নম্বর সরানো হয়েছে]' : m))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, QUESTION_MAX);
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

// Open a live question. Only called when the visitor pressed «টিমকে জিজ্ঞাসা করুন»,
// which the chat only offers while the owner is online.
export async function openLiveAsk(env, question) {
  const store = bucket(env);
  if (!store) return { error: 'unavailable' };
  const text = redact(question);
  if (!text || text.length < 2) return { error: 'invalid' };
  const token = new Date().toISOString().slice(0, 10) + '.' + crypto.randomUUID();
  const record = { version: 1, state: 'waiting', question: text, at: Date.now() };
  try {
    await store.put(keyFor(token), JSON.stringify(record), { expirationTtl: LIVE_TTL });
  } catch (_) {
    return { error: 'unavailable' };
  }
  return { token, state: 'waiting' };
}

// Read one live question back. Without the token there is no way to name a record,
// so no visitor can read another visitor's answer.
export async function readLiveAsk(env, token) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return { state: 'gone' };
  const store = bucket(env);
  if (!store) return { state: 'unavailable' };
  let record = null;
  try { record = await store.get(keyFor(token), 'json'); } catch (_) { return { state: 'unavailable' }; }
  if (!record || typeof record !== 'object') return { state: 'expired' };
  if (record.state === 'answered' && typeof record.answer === 'string' && record.answer.trim()) {
    return {
      state: 'answered',
      answer: String(record.answer).slice(0, ANSWER_MAX),
      // The visitor is told when it arrived, so a cached tab cannot present an old
      // answer as a fresh one.
      answered_at: Number(record.answered_at) || 0,
    };
  }
  return { state: 'waiting', question: String(record.question || '') };
}

// The owner's answer. The record keeps its question — the console still shows what was
// asked — and the state is what makes the answer readable.
export async function answerLive(env, token, answer) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return { error: 'invalid' };
  const text = String(answer == null ? '' : answer).trim();
  if (text.length < 2) return { error: 'invalid' };
  if (text.length > ANSWER_MAX) return { error: 'too_large' };
  const store = bucket(env);
  if (!store) return { error: 'unavailable' };
  let record = null;
  try { record = await store.get(keyFor(token), 'json'); } catch (_) { return { error: 'unavailable' }; }
  // A visitor who gave up and closed the tab: say so instead of writing an answer
  // nobody will ever read.
  if (!record || typeof record !== 'object') return { error: 'expired' };
  const next = {
    version: 1,
    state: 'answered',
    question: String(record.question || ''),
    answer: text,
    at: Number(record.at) || Date.now(),
    answered_at: Date.now(),
  };
  try {
    await store.put(keyFor(token), JSON.stringify(next), { expirationTtl: LIVE_TTL });
  } catch (_) {
    return { error: 'unavailable' };
  }
  return { ok: true, question: next.question };
}

// The questions the owner can still answer, newest first. KV lists keys in name
// order — the token starts with the day, not the second — so the order that
// matters is the stored `at`, and it is sorted here rather than assumed.
export async function waitingList(env, limit = 20) {
  const store = bucket(env);
  if (!store) return [];
  let listed = null;
  // Bounded: a hundred keys is a whole evening of unanswered questions, and
  // reading more would turn one console refresh into a hundred KV reads.
  try { listed = await store.list({ prefix: 'live/', limit: 100 }); } catch (_) { return []; }
  const keys = Array.isArray(listed?.keys) ? listed.keys : [];
  const rows = [];
  for (const entry of keys) {
    let record = null;
    try { record = await store.get(entry.name, 'json'); } catch (_) {}
    if (!record || typeof record !== 'object' || record.state !== 'waiting') continue;
    rows.push({
      token: String(entry.name).replace(/^live\//, ''),
      question: String(record.question || ''),
      at: Number(record.at) || 0,
    });
  }
  return rows.sort((a, b) => b.at - a.at).slice(0, limit);
}

// POST /questions/live — the visitor's side of the conversation.
//   { action:'ask', question }     → open a live question, returns the token
//   { action:'status', token }     → still waiting, answered, expired
//
// Every action is rate limited by its own binding. The poll allowance is the reason
// `LIVE_LIMITER` exists: a visitor asking every ten seconds must not be throttled as
// if they were asking twelve questions.
export async function liveAsk(request, env, origin) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin, 'POST, OPTIONS') });
  }
  if (request.method !== 'POST') return jsonOut({ error: 'method' }, 405, origin);
  const parsed = await readBody(request, 4096);
  if (parsed.error) return jsonOut({ error: parsed.error }, parsed.status, origin);
  const input = parsed.value || {};
  const action = String(input.action || '');

  if (action === 'ask') {
    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip) return jsonOut({ error: 'unavailable' }, 403, origin);
    if (!(await within(env, 'QUESTION_LIMITER', ip))) return jsonOut({ error: 'rate_limit', retry_after: 60 }, 429, origin);
    // The button only exists while the owner is online; the server checks again so a
    // stale page cannot leave a question in a store nobody is watching.
    const presence = await presenceState(env);
    if (!presence.online) return jsonOut({ ok: false, online: false, error: 'offline' }, 200, origin);
    const opened = await openLiveAsk(env, input.question);
    if (opened.error) return jsonOut({ error: opened.error }, opened.error === 'invalid' ? 400 : 503, origin);
    return jsonOut({ ok: true, online: true, token: opened.token, state: opened.state, poll_ms: POLL_MS, wait_ms: WAIT_MS }, 200, origin);
  }

  if (action === 'status') {
    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip) return jsonOut({ error: 'unavailable' }, 403, origin);
    const decision = await within(env, 'LIVE_LIMITER', ip);
    if (!decision) return jsonOut({ error: 'rate_limit', retry_after: 30 }, 429, origin);
    const found = await readLiveAsk(env, input.token);
    if (found.state === 'unavailable') return jsonOut({ error: 'unavailable' }, 503, origin);
    return jsonOut({ ok: true, ...found }, 200, origin);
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
