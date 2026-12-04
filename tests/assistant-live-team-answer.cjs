'use strict';
// «টিমকে সরাসরি জিজ্ঞাসা» — a person answers the question the assistant could not.
//
// What this test pins down, in the order a visitor meets it:
//   1. Offline: the abstention reply keeps today's exact shape (no `live` key) and
//      the live route refuses to open a question nobody is watching.
//   2. Online: the refusal carries the offer, the visitor opens a question, and the
//      owner answers it through the console's own door.
//   3. The answer is readable only with the token — another visitor cannot name it.
//   4. Nothing is stored without the visitor pressing the button; the question is
//      redacted with the same rules the thirty-day queue uses.
//   5. The owner's words are never presented as a verified AI answer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const origin = 'https://ebrahim-ead.github.io';

// A minimal KV: put/get/delete/list with expiry ignored (the TTL is asserted
// separately by reading the option the module passes).
function memoryStore() {
  const map = new Map();
  const ttl = new Map();
  return {
    map,
    ttl,
    async put(key, value, options) {
      map.set(key, String(value));
      ttl.set(key, Number(options && options.expirationTtl) || 0);
    },
    async get(key, type) {
      if (!map.has(key)) return null;
      const raw = map.get(key);
      return type === 'json' ? JSON.parse(raw) : raw;
    },
    async delete(key) { map.delete(key); ttl.delete(key); },
    async list({ prefix, limit } = {}) {
      const keys = [...map.keys()]
        .filter((key) => !prefix || key.startsWith(prefix))
        .slice(0, limit || 1000)
        .map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
}

const allow = { limit: async () => ({ success: true }) };

(async () => {
  const { default: worker } = await import('../ai-worker/worker.mjs');
  const live = await import('../ai-worker/live-ask.mjs');
  const oldFetch = global.fetch;

  // The console's write door needs the D1 store it has always needed; the live
  // actions ride inside it. A stub that accepts every statement is enough: what
  // this test is about is the KV record, not the change log.
  const d1 = () => ({
    prepare: () => ({
      bind() { return this; },
      async run() { return { success: true }; },
      async all() { return { results: [] }; },
      async first() { return null; },
    }),
  });

  const env = (extra = {}) => ({
    COMMENTS: d1(),
    ALLOWED_ORIGINS: origin,
    RATE_LIMITER: allow,
    QUESTION_LIMITER: allow,
    LIVE_LIMITER: allow,
    ADMIN_LIMITER: allow,
    ADMIN_PASSWORD: 'সঠিক-গোপন-শব্দ',
    UNANSWERED_QUESTIONS: memoryStore(),
    // The abstention path, not an outage: the model finishes and says it does not
    // know, which is exactly the reply that may offer the team.
    AI: { run: async () => ({ response: 'NOT_ENOUGH_INFORMATION' }) },
    ...extra,
  });

  const post = (pathname, body, extraHeaders = {}) => new Request('https://worker.test' + pathname, {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.7', 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
  });

  try {
    // A complete search that finds nothing: the honest abstention this offer hangs
    // on. The worker still asks the site for its own indexes, so those are answered
    // empty rather than failing — a partial search is not what offers the button.
    const emptySources = async (input) => {
      const url = String(input);
      if (url.endsWith('/assets/search-ayahs.js')) return new Response('window.SITE_AYAHS=[[2,3,"সালাতের প্রাসঙ্গিক পাঠ"]];');
      if (url.endsWith('/assets/quran/data/suras/2.json')) return Response.json({ n: 2, bnName: 'বাকারা', verses: [{ a: 3, bn: 'সালাতের প্রাসঙ্গিক পাঠ' }] });
      if (url.endsWith('/assets/hadith/data/index.json')) return Response.json({ books: [] });
      if (url.endsWith('/hadith-search/meta.json')) return Response.json({ version: 1, shards: 32, books: ['bukhari', 'muslim', 'abu-dawud', 'tirmidhi', 'nasai', 'ibn-majah', 'mishkat'], docs: [[0, 1, 1]] });
      if (/\/hadith-search\/\d\d\.json$/.test(url)) return Response.json({});
      if (url.endsWith('/youtube-videos.json')) return Response.json([]);
      if (url.endsWith('/islamic-books-catalog.js')) return new Response('window.ISLAMIC_BOOKS=[];');
      throw Error('unexpected source');
    };
    global.fetch = emptySources;

    // --- 1. offline: today's shape, and no question can be opened ---------------
    {
      const store = memoryStore();
      const offline = env({ UNANSWERED_QUESTIONS: store });
      const reply = await (await worker.fetch(post('/', {
        message: 'কোয়ান্টামফটোনিক্স কী?', ids: [], history: [], lookupComplete: true, allSources: true,
      }), offline)).json();
      assert.equal(reply.grounded, false, 'an unanswered question stays unanswered');
      assert.equal(reply.live, undefined, 'offline adds no offer to the reply');
      assert.equal(store.map.size, 0, 'nothing at all is written while the owner is offline');

      const opened = await (await worker.fetch(post('/questions/live', {
        action: 'ask', question: 'কোয়ান্টামফটোনিক্স কী?',
      }), offline)).json();
      assert.equal(opened.online, false, 'a stale page cannot open a question nobody watches');
      assert.equal(opened.token, undefined, 'and receives no token');
      assert.equal(store.map.size, 0, 'still nothing stored');
    }

    // --- 2. online: the offer, the question, the answer -------------------------
    {
      const store = memoryStore();
      const online = env({ UNANSWERED_QUESTIONS: store });

      // The console's switch. Nothing about it is stored anywhere in the browser.
      const on = await (await worker.fetch(post('/owner/actions', {
        action: 'live-presence', on: true, password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(on.online, true);
      assert.equal(store.map.has('presence/owner'), true, 'the heartbeat is the only presence record');
      assert(store.ttl.get('presence/owner') > 0, 'and it expires by itself');

      const reply = await (await worker.fetch(post('/', {
        message: 'কোয়ান্টামফটোনিক্স কী?', ids: [], history: [], lookupComplete: true, allSources: true,
      }), online)).json();
      assert.equal(reply.grounded, false);
      assert(reply.live && reply.live.wait_ms === 120000, 'the offer carries the two-minute window');
      assert(reply.live.poll_ms >= 4000, 'and the gap between polls');

      // The visitor presses the button. The question is redacted on the way in.
      const asked = await (await worker.fetch(post('/questions/live', {
        action: 'ask', question: 'কোয়ান্টামফটোনিক্স কী? আমার ইমেইল test@example.com',
      }), online)).json();
      assert.equal(asked.ok, true);
      assert.match(asked.token, /^\d{4}-\d{2}-\d{2}\.[a-f0-9]{8}-/i, 'the token is the day plus 122 random bits');
      assert(store.ttl.get('live/' + asked.token) > 0, 'the question expires by itself');

      const stored = JSON.parse(store.map.get('live/' + asked.token));
      assert.equal(stored.state, 'waiting');
      assert(!stored.question.includes('test@example.com'), 'an address is not part of the question');
      assert(/ইমেইল সরানো/.test(stored.question), 'and the removal is visible, not silent');
      assert.equal(stored.ip, undefined, 'no address is stored');

      // Twelve polls, as the chat would send them.
      for (let i = 0; i < 12; i++) {
        const status = await (await worker.fetch(post('/questions/live', {
          action: 'status', token: asked.token,
        }), online)).json();
        assert.equal(status.state, 'waiting');
        assert.equal(status.answer, undefined, 'a waiting question has no answer to leak');
      }

      // The console: online, with this question in the list.
      const dashboard = await (await worker.fetch(post('/owner/dashboard', {
        live: true, password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(dashboard.live.online, true);
      assert.equal(dashboard.live.waiting.length, 1, 'the waiting question is in the console list');
      assert.equal(dashboard.live.waiting[0].token, asked.token);

      // The owner types the answer through the same door as every other write.
      const answered = await (await worker.fetch(post('/owner/actions', {
        action: 'live-answer', token: asked.token, answer: 'এই বিষয়ে সাইটে নির্ভরযোগ্য দলিল নেই; যোগ্য আলেমের পরামর্শ নিন।',
        password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(answered.ok, true);

      const landed = await (await worker.fetch(post('/questions/live', {
        action: 'status', token: asked.token,
      }), online)).json();
      assert.equal(landed.state, 'answered');
      assert.match(landed.answer, /যোগ্য আলেমের পরামর্শ/, 'the owner words reach that visitor');
      assert(landed.answered_at > 0, 'with the instant they were written');

      // The queue is empty now: one question, one answer.
      const after = await (await worker.fetch(post('/owner/dashboard', {
        live: true, password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(after.live.waiting.length, 0, 'an answered question leaves the queue');
    }

    // --- 3. the token is the only way in ---------------------------------------
    {
      const store = memoryStore();
      const online = env({ UNANSWERED_QUESTIONS: store });
      await worker.fetch(post('/owner/actions', { action: 'live-presence', on: true, password: 'সঠিক-গোপন-শব্দ' }), online);
      const asked = await (await worker.fetch(post('/questions/live', {
        action: 'ask', question: 'নামাজের ওয়াক্ত কয়টি?',
      }), online)).json();

      for (const bad of ['', 'live/' + asked.token, '2026-12-01.not-a-token', 'x'.repeat(80)]) {
        const status = await (await worker.fetch(post('/questions/live', { action: 'status', token: bad }), online)).json();
        assert.equal(status.answer, undefined, 'no token, no answer — ' + JSON.stringify(bad).slice(0, 20));
      }
      // A well-formed but unknown token is «expired», not a leak.
      const other = '2026-12-01.00000000-0000-4000-8000-000000000000';
      const stranger = await (await worker.fetch(post('/questions/live', { action: 'status', token: other }), online)).json();
      assert.equal(stranger.state, 'expired');
      assert.equal(stranger.answer, undefined);
    }

    // --- 4. a failing courtesy binding is not a refusal ------------------------
    {
      const store = memoryStore();
      const flaky = env({ UNANSWERED_QUESTIONS: store, LIVE_LIMITER: { limit: async () => { throw new Error('binding down'); } } });
      await worker.fetch(post('/owner/actions', { action: 'live-presence', on: true, password: 'সঠিক-গোপন-শব্দ' }), flaky);
      const asked = await (await worker.fetch(post('/questions/live', { action: 'ask', question: 'রোজার নিয়ম কী?' }), flaky)).json();
      const status = await worker.fetch(post('/questions/live', { action: 'status', token: asked.token }), flaky);
      assert.equal(status.status, 200, 'a poll limiter outage must not look like a broken offer');
    }

    // --- 5. expiry, honesty, and where the words are labelled ------------------
    {
      const store = memoryStore();
      const online = env({ UNANSWERED_QUESTIONS: store });
      await worker.fetch(post('/owner/actions', { action: 'live-presence', on: true, password: 'সঠিক-গোপন-শব্দ' }), online);
      const asked = await (await worker.fetch(post('/questions/live', { action: 'ask', question: 'যাকাত কাদের দিতে হয়?' }), online)).json();
      // The visitor closed the tab; the record is gone.
      store.map.delete('live/' + asked.token);
      const gone = await (await worker.fetch(post('/questions/live', { action: 'status', token: asked.token }), online)).json();
      assert.equal(gone.state, 'expired', 'a question whose time passed is not «waiting» for ever');
      const late = await worker.fetch(post('/owner/actions', {
        action: 'live-answer', token: asked.token, answer: 'উত্তর', password: 'সঠিক-গোপন-শব্দ',
      }), online);
      assert.equal(late.status, 410, 'an answer nobody can read is not silently written');

      // The switch off deletes the presence: the offer stops at once.
      await worker.fetch(post('/owner/actions', { action: 'live-presence', on: false, password: 'সঠিক-গোপন-শব্দ' }), online);
      assert.equal(store.map.has('presence/owner'), false, 'offline is the absence of the heartbeat');
      const refused = await (await worker.fetch(post('/questions/live', { action: 'ask', question: 'যাকাত কাদের দিতে হয়?' }), online)).json();
      assert.equal(refused.online, false);
    }

    // --- 6. the sources a reviewer will read ----------------------------------
    {
      const module = read('ai-worker/live-ask.mjs');
      assert(/state: 'answered'/.test(module), 'the answered state is the only one that carries words');
      assert(/LIVE_TTL = 15 \* 60/.test(module), 'the live record lives fifteen minutes');
      assert(/PRESENCE_TTL = 90/.test(module), 'presence expires ninety seconds after the last heartbeat');

      const workerText = read('ai-worker/worker.mjs');
      assert(/if\(path==='\/questions\/live'\)return liveAsk\(request,env,origin\);/.test(workerText),
        'the live route is served before the AI configuration checks');
      assert(/'questions\/live'\]/.test(workerText), 'and the route list names it');
      // The offer rides on the two honest refusals only.
      assert.equal((workerText.match(/\.\.\.\(live\?\{live\}:\{\}\)/g) || []).length, 2,
        'the offer is attached to the two abstention replies, not to an answer');

      const admin = read('admin.js');
      assert(/data-admin-live-toggle/.test(admin), 'the console has the manual switch');
      assert(/LIVE_BEAT_MS = 30000/.test(admin), 'and beats every thirty seconds while it is on');
      assert(/live-answer/.test(admin), 'the console writes the answer through /owner/actions');
      assert(/পাঠকের চ্যাটে «টিমের লেখা উত্তর»/.test(admin),
        'the console tells the owner exactly where the words will appear');
      assert(!/grounded/.test(admin), 'the console never marks a typed answer as a grounded AI answer');
      assert(!/localStorage|sessionStorage/.test(admin), 'switching the offer on stores nothing in the browser');
      assert(/আপনি অফলাইন/.test(admin), 'and the panel says plainly when the offer is off');

      const assistant = read('assistant.js');
      assert(/টিমের লেখা উত্তর · যাচাইকৃত উৎস নয়/.test(assistant), 'the visitor is told whose words these are');
      assert(/api\b|\/questions\/live/.test(assistant), 'the chat talks to the live route');
      assert(/data\.live\)offerLive\(/.test(assistant), 'only a reply that carries the offer shows the button');
      assert(/কেউ উত্তর দিতে পারেননি/.test(assistant), 'a two-minute wait ends honestly, not with silence');

      const policy = read('policy.html');
      assert(/টিমের সরাসরি উত্তর/.test(policy), 'the privacy page explains the choice before the button');
      assert(/১৫ মিনিট/.test(policy) && /২ মিনিট/.test(policy), 'with the two time limits a reader should know');

      const toml = read('ai-worker/wrangler.toml');
      assert(/name = "LIVE_LIMITER"/.test(toml), 'polling has its own allowance, separately from questions');
      assert(/namespace_id = "1016"/.test(toml), 'previews get an isolated live counter');
    }

    // --- 7. the module's own contract, without the Worker ---------------------
    {
      const store = memoryStore();
      const only = { UNANSWERED_QUESTIONS: store };
      assert.equal((await live.presenceState(only)).online, false, 'no heartbeat is offline');
      await live.setPresence(only, true);
      assert.equal((await live.presenceState(only)).online, true);
      await live.removeLivePresence(only);
      assert.equal((await live.presenceState(only)).online, false);
      assert.equal((await live.openLiveAsk({}, 'প্রশ্ন')).error, 'unavailable', 'no store is a refusal, not a crash');
      const opened = await live.openLiveAsk(only, 'প্রশ্ন এক');
      assert.equal(opened.state, 'waiting');
      assert.equal((await live.readLiveAsk(only, opened.token)).state, 'waiting');
      assert.equal((await live.answerLive(only, opened.token, '  ')).error, 'invalid', 'an empty answer is refused');
      assert.equal((await live.answerLive(only, opened.token, 'সংক্ষিপ্ত উত্তর')).ok, true);
      const readBack = await live.readLiveAsk(only, opened.token);
      assert.equal(readBack.state, 'answered');
      assert.equal(readBack.answer, 'সংক্ষিপ্ত উত্তর');
      assert.equal((await live.waitingList(only)).length, 0, 'answered questions are not offered twice');
    }

    console.log('live team answer: offline keeps the honest refusal, online offers a two-minute question, the token is the only way back, and the answer is always labelled as the team\'s pass');
  } finally {
    global.fetch = oldFetch;
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
