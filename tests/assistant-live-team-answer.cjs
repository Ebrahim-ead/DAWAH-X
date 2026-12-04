'use strict';
// «টিমকে সরাসরি জিজ্ঞাসা» — a person answers the question the assistant could not.
//
// What this test pins down, in the order a visitor meets it:
//   1. Offline: the abstention reply keeps today's exact shape (no `live` key) and
//      the live route refuses to open a conversation nobody is watching.
//   2. Online: the refusal carries the offer, the visitor consents, and the
//      conversation begins with what was already said (question + AI's refusal).
//   3. It is a conversation, not one answer: the visitor speaks, the team reads the
//      whole transcript in the console, and the team answers more than once.
//   4. Only the team's turns come back to the visitor, and only with the token.
//   5. Nothing is stored before consent; turns are redacted like the thirty-day
//      queue; fifteen quiet minutes and the visitor's «শেষ করুন» both end it.
//   6. The owner's words are never presented as a verified AI answer.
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

    // --- 2. online: consent, then the conversation begins ----------------------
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
      assert(reply.live && reply.live.poll_ms >= 6000, 'the offer carries the polling gap');
      const aiWords = String(reply.answer || '');
      assert(aiWords.length > 10, 'the offer is made after a real, honest refusal');

      // The visitor presses the button and consents. Nothing existed before this.
      assert.equal(store.map.size, 1, 'only the presence record existed before the press');
      const asked = await (await worker.fetch(post('/questions/live', {
        action: 'ask', question: 'কোয়ান্টামফটোনিক্স কী? আমার ইমেইল test@example.com', aiNote: aiWords,
      }), online)).json();
      assert.equal(asked.ok, true);
      assert.match(asked.token, /^\d{4}-\d{2}-\d{2}\.[a-f0-9]{8}-/i, 'the token is the day plus 122 random bits');
      assert(store.ttl.get('live/' + asked.token) > 0, 'the conversation expires by itself');

      const opened = JSON.parse(store.map.get('live/' + asked.token));
      assert.equal(opened.state, 'open');
      assert.deepEqual(opened.turns.map((t) => t.role), ['visitor', 'ai'],
        'the transcript starts with what was already said: the question and the refusal');
      assert(!opened.turns[0].text.includes('test@example.com'), 'an address is not part of the question');
      assert(/ইমেইল সরানো/.test(opened.turns[0].text), 'and the removal is visible, not silent');
      assert.equal(opened.ip, undefined, 'no address is stored');

      // Twelve polls of an untouched conversation: the visitor learns nothing new.
      for (let i = 0; i < 12; i++) {
        const status = await (await worker.fetch(post('/questions/live', {
          action: 'status', token: asked.token,
        }), online)).json();
        assert.equal(status.state, 'open');
        assert.deepEqual(status.turns, [], 'no team turn, nothing to show');
      }

      // The console reads the WHOLE conversation, not a question with an answer.
      const dashboard = await (await worker.fetch(post('/owner/dashboard', {
        live: true, password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(dashboard.live.online, true);
      assert.equal(dashboard.live.sessions.length, 1, 'the conversation is in the console list');
      const session = dashboard.live.sessions[0];
      assert.equal(session.token, asked.token);
      assert.deepEqual(session.turns.map((t) => t.role), ['visitor', 'ai'],
        'the owner reads what the visitor asked AND what the assistant answered');

      // The visitor speaks again — a conversation, not one answer.
      const said = await (await worker.fetch(post('/questions/live', {
        action: 'say', token: asked.token, text: 'আরও সহজ করে বলুন',
      }), online)).json();
      assert.equal(said.ok, true, 'the visitor can take another turn');
      // The assistant's next answer is copied in for the team to read.
      await worker.fetch(post('/questions/live', {
        action: 'note', token: asked.token, text: 'সংক্ষেপে: এটি একটি তত্ত্বের নাম।',
      }), online);

      // The owner answers — twice. Both turns must reach the visitor.
      const first = await (await worker.fetch(post('/owner/actions', {
        action: 'live-say', token: asked.token, answer: 'এই বিষয়ে সাইটে নির্ভরযোগ্য দলিল নেই; যোগ্য আলেমের পরামর্শ নিন।',
        password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(first.ok, true);
      const landed = await (await worker.fetch(post('/questions/live', {
        action: 'status', token: asked.token, since: 0,
      }), online)).json();
      assert.equal(landed.turns.length, 1, 'one team turn, and only the team turn');
      assert.match(landed.turns[0].text, /যোগ্য আলেমের পরামর্শ/, 'the owner words reach that visitor');
      assert(landed.since > 0, 'and the chat is told where to resume from');

      const second = await (await worker.fetch(post('/owner/actions', {
        action: 'live-say', token: asked.token, answer: 'চাইলে আপনার পরিস্থিতি লিখে পাঠাতে পারেন।',
        password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(second.ok, true, 'the team can answer more than once');
      const next = await (await worker.fetch(post('/questions/live', {
        action: 'status', token: asked.token, since: landed.since,
      }), online)).json();
      assert.equal(next.turns.length, 1, 'the second answer is new since the first read');
      assert.match(next.turns[0].text, /পরিস্থিতি/, 'and it is the second answer');
      assert(next.since >= landed.since, 'the resume point only moves forward');

      // The console now holds the whole exchange, in order.
      const later = await (await worker.fetch(post('/owner/dashboard', {
        live: true, password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.deepEqual(later.live.sessions[0].turns.map((t) => t.role),
        ['visitor', 'ai', 'visitor', 'ai', 'team', 'team'],
        'the transcript is the conversation, both sides, in order');

      // The visitor ends it; the console stops seeing it.
      const closed = await (await worker.fetch(post('/questions/live', {
        action: 'close', token: asked.token,
      }), online)).json();
      assert.equal(closed.ok, true);
      const afterClose = await (await worker.fetch(post('/owner/dashboard', {
        live: true, password: 'সঠিক-গোপন-শব্দ',
      }), online)).json();
      assert.equal(afterClose.live.sessions.length, 0, 'a conversation the visitor ended leaves the console');
      const lateSay = await worker.fetch(post('/owner/actions', {
        action: 'live-say', token: asked.token, answer: 'দেরিতে পাঠানো উত্তর', password: 'সঠিক-গোপন-শব্দ',
      }), online);
      assert.equal(lateSay.status, 410, 'an answer into an ended conversation is refused, not written');
    }

    // --- 3. the token is the only way in ---------------------------------------
    {
      const store = memoryStore();
      const online = env({ UNANSWERED_QUESTIONS: store });
      await worker.fetch(post('/owner/actions', { action: 'live-presence', on: true, password: 'সঠিক-গোপন-শব্দ' }), online);
      const asked = await (await worker.fetch(post('/questions/live', {
        action: 'ask', question: 'নামাজের ওয়াক্ত কয়টি?',
      }), online)).json();
      await worker.fetch(post('/owner/actions', {
        action: 'live-say', token: asked.token, answer: 'পাঁচ ওয়াক্ত।', password: 'সঠিক-গোপন-শব্দ',
      }), online);

      for (const bad of ['', 'live/' + asked.token, '2026-12-01.not-a-token', 'x'.repeat(80)]) {
        const status = await (await worker.fetch(post('/questions/live', { action: 'status', token: bad }), online)).json();
        assert.deepEqual(status.turns || [], [], 'no token, no transcript — ' + JSON.stringify(bad).slice(0, 20));
      }
      // A well-formed but unknown token is «expired», not a leak.
      const other = '2026-12-01.00000000-0000-4000-8000-000000000000';
      const stranger = await (await worker.fetch(post('/questions/live', { action: 'status', token: other }), online)).json();
      assert.equal(stranger.state, 'expired');
      assert.deepEqual(stranger.turns, []);
      // Nor can a stranger write into someone else's conversation.
      const intruder = await worker.fetch(post('/questions/live', {
        action: 'say', token: other, text: 'আমি অন্যের কথোপকথনে লিখছি',
      }), online);
      assert.equal(intruder.status, 410);
    }

    // --- 4. a failing courtesy binding is not a refusal ------------------------
    {
      const store = memoryStore();
      const flaky = env({ UNANSWERED_QUESTIONS: store, LIVE_LIMITER: { limit: async () => { throw new Error('binding down'); } } });
      await worker.fetch(post('/owner/actions', { action: 'live-presence', on: true, password: 'সঠিক-গোপন-শব্দ' }), flaky);
      const asked = await (await worker.fetch(post('/questions/live', { action: 'ask', question: 'রোজার নিয়ম কী?' }), flaky)).json();
      const status = await worker.fetch(post('/questions/live', { action: 'status', token: asked.token }), flaky);
      assert.equal(status.status, 200, 'a poll limiter outage must not look like a broken conversation');
    }

    // --- 5. expiry, honesty, and where the words are labelled ------------------
    {
      const store = memoryStore();
      const online = env({ UNANSWERED_QUESTIONS: store });
      await worker.fetch(post('/owner/actions', { action: 'live-presence', on: true, password: 'সঠিক-গোপন-শব্দ' }), online);
      const asked = await (await worker.fetch(post('/questions/live', { action: 'ask', question: 'যাকাত কাদের দিতে হয়?' }), online)).json();
      // The visitor closed the tab; the record is gone.
      store.map.delete('live/' + asked.token);
      const gone = await (await worker.fetch(post('/questions/live', { action: 'status', token: asked.token }), online)).json();
      assert.equal(gone.state, 'expired', 'a conversation whose time passed is not «open» for ever');
      const late = await worker.fetch(post('/owner/actions', {
        action: 'live-say', token: asked.token, answer: 'উত্তর', password: 'সঠিক-গোপন-শব্দ',
      }), online);
      assert.equal(late.status, 410, 'an answer nobody can read is not silently written');

      // The switch off deletes the presence: the offer stops at once.
      await worker.fetch(post('/owner/actions', { action: 'live-presence', on: false, password: 'সঠিক-গোপন-শব্দ' }), online);
      assert.equal(store.map.has('presence/owner'), false, 'offline is the absence of the heartbeat');
      const refused = await (await worker.fetch(post('/questions/live', { action: 'ask', question: 'যাকাত কাদের দিতে হয়?' }), online)).json();
      assert.equal(refused.online, false);
    }

    // --- 6. the sources a reviewer will read ----------------------------------
    {
      const module = read('ai-worker/live-ask.mjs');
      assert(/role === 'team'/.test(module) && /appendTurn/.test(module),
        'one list of turns carries both sides, and the role decides the label');
      assert(/LIVE_TTL = 15 \* 60/.test(module), 'the conversation lives fifteen minutes past its last turn');
      assert(/PRESENCE_TTL = 90/.test(module), 'presence expires ninety seconds after the last heartbeat');
      assert(/TURNS_MAX = 40/.test(module), 'a conversation is bounded, and a long one is refused in plain words');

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
      assert(/live-say/.test(admin), 'the console writes each team turn through /owner/actions');
      assert(/live-close/.test(admin), 'and can end a conversation');
      assert(/ad-live-thread/.test(admin), 'the console draws the whole transcript, turn by turn');
      assert(/ROLE_LABEL = \{ visitor: 'পাঠক', ai: 'এআই সহকারী', team: 'টিম' \}/.test(admin),
        'the owner sees who said what, and the assistant\'s own words too');
      assert(/text\.textContent = String\(turn\.text \|\| ''\)/.test(admin),
        'a reader\'s words are drawn as text, never as markup');
      assert(!/localStorage|sessionStorage/.test(admin), 'switching the offer on stores nothing in the browser');
      assert(/আপনি অফলাইন/.test(admin), 'and the panel says plainly when the offer is off');

      const assistant = read('assistant.js');
      assert(/টিমের লেখা উত্তর · যাচাইকৃত উৎস নয়/.test(assistant), 'the visitor is told whose words these are');
      assert(/\/questions\/live/.test(assistant), 'the chat talks to the live route');
      assert(/data\.live\)offerLive\(/.test(assistant), 'only a reply that carries the offer shows the button');
      assert(/askLive\('say',\{token:liveToken,text\}\)/.test(assistant), 'the visitor takes further turns');
      assert(/askLive\('note',\{token:liveToken/.test(assistant), 'and every assistant answer is copied in for the team');
      assert(/কথোপকথন শেষ করুন/.test(assistant), 'the visitor can end it whenever they want');
      assert(/সম্মতি/.test(assistant), 'the chat asks for consent before anything is stored');

      const policy = read('policy.html');
      assert(/টিমের সাথে সরাসরি কথোপকথন/.test(policy), 'the privacy page explains the conversation');
      assert(/পুরো কথোপকথন/.test(policy), 'and says the whole conversation is what the team can read');
      assert(/১৫ মিনিট/.test(policy), 'with the time limit a reader should know');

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
      const opened = await live.openLiveAsk(only, { question: 'প্রশ্ন এক', aiNote: 'এআই বলেছিল: জানি না।' });
      assert.equal(opened.state, 'open');
      const first = await live.readLiveAsk(only, opened.token, { full: true });
      assert.deepEqual(first.turns.map((t) => t.role), ['visitor', 'ai'], 'the seed is part of the transcript');
      assert.equal((await live.sayLive(only, opened.token, '  ')).error, 'invalid', 'an empty turn is refused');
      assert.equal((await live.sayLive(only, opened.token, 'আরেকটি প্রশ্ন')).ok, true);
      assert.equal((await live.answerLive(only, opened.token, 'টিমের উত্তর')).ok, true);
      const full = await live.readLiveAsk(only, opened.token, { full: true });
      assert.deepEqual(full.turns.map((t) => t.role), ['visitor', 'ai', 'visitor', 'team']);
      // A visitor's read only ever carries the team's turns.
      const visitorView = await live.readLiveAsk(only, opened.token, { since: 0 });
      assert.equal(visitorView.turns.length, 1);
      assert.equal(visitorView.turns[0].text, 'টিমের উত্তর');
      // The TTL is renewed by every turn, so silence is the end.
      assert.equal(store.ttl.get('live/' + opened.token), 15 * 60);
      assert.equal((await live.answerLive(only, opened.token, 'x'.repeat(2001))).error, 'too_large');
      assert.equal((await live.openSessions(only)).length, 1, 'the open conversation is in the console list');
      assert.equal((await live.closeLiveAsk(only, opened.token)).ok, true);
      assert.equal((await live.openSessions(only)).length, 0, 'a closed conversation is not');
      assert.equal((await live.answerLive(only, opened.token, 'দেরিতে')).error, 'closed',
        'and nothing can be written into it afterwards');
    }

    console.log('live team answer: consent before anything is stored, the whole conversation in one transcript, the team answers as often as it needs, and every word the team writes is labelled as theirs pass');
  } finally {
    global.fetch = oldFetch;
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
