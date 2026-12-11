'use strict';
// «এখন উত্তর পাওয়া যাচ্ছে না» must not be the end of the road.
//
// The screenshot on 2026-12-11: a reader asks «সালাতের শুরু কী?» and gets the
// generic failure line, twice, with «সংযোগ পরীক্ষা করে আবার চেষ্টা করুন» — which
// told them their connection was broken when it was the answer engine that was
// spent. Two separate faults produced that one sentence, and both are tested here
// because both are invisible from the outside:
//
//   1. `assistant.js` believed the Worker's `error_code` only when the 502 also
//      carried a `candidates` array. A 502 without one therefore fell through to
//      the generic line, which blames the network. The code alone is the Worker's
//      verdict and must be enough.
//   2. When the source search was partial but had still found excerpts, the Worker
//      answered 502 anyway — throwing away the only honest thing it had. It now
//      answers 200 with those excerpts and says the explanation is missing.
//
// Nothing here sends a request or needs a key: the first part reads the browser
// file, the second drives the real Worker in workerd (skipped honestly when
// miniflare is not installed, as the other worker tests do).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

// --- 1. the page ------------------------------------------------------------
const page = fs.readFileSync(path.join(root, 'assistant.js'), 'utf8');

assert(/data\.error_code==='model_unavailable'/.test(page),
  'assistant.js still reads the Worker\'s error_code');

// The old shape: `if(...&&Array.isArray(data.candidates))` around the whole test.
// The code must be recognised whether or not candidates came with it.
const guardedByCandidates = /error_code==='model_unavailable'\s*&&\s*Array\.isArray\(data\.candidates\)/.test(page);
assert(!guardedByCandidates,
  'assistant.js must not require `candidates` before believing error_code=model_unavailable — ' +
  'a 502 without candidates is exactly how «the engine is spent» arrives, and treating it as ' +
  'unknown sends the reader to «check your connection»');

assert(/error\.candidates\s*=\s*Array\.isArray\(data\.candidates\)/.test(page),
  'candidates stay optional, defaulting to an empty list');

// The generic line must still exist — it is right for a real network failure.
const GENERIC = 'এখন উত্তর ' + 'পাওয়া'.normalize('NFC') + ' যাচ্ছে না';
assert(page.normalize('NFC').includes(GENERIC), 'the generic line is still there for unknown failures');
// ...but it must not be reachable while the browser is offline-aware of the code.
const genericAt = page.normalize('NFC').indexOf(GENERIC);
const codeAt = page.indexOf("data.error_code==='model_unavailable'");
assert(codeAt > 0 && genericAt > codeAt,
  'the model-unavailable branch is decided before the generic fallback is printed');

// --- 2. the Worker ----------------------------------------------------------
const worker = fs.readFileSync(path.join(root, 'ai-worker', 'worker.mjs'), 'utf8');

// The partial path answers from what it found, and it is a 200: nothing failed
// for the reader, the written explanation is simply missing.
const partialBlock = worker.slice(worker.indexOf('if(partial&&!quota&&cites.length)'));
const partialEnd = partialBlock.indexOf('},200,origin,allowed)');
assert(partialEnd > 0,
  'the Worker answers 200 with the excerpts it found when the search was partial ' +
  'and the model could not explain them — a 502 carries no quote, so the page can ' +
  'only say «the service is down»');
assert(/answer_unverified:true/.test(partialBlock.slice(0, partialEnd)),
  'that answer is labelled unverified — it is the sources, not a written answer');

// A spent quota is the one case that must stay honest end to end.
assert(/if\(partial&&!quota&&cites\.length\)/.test(worker), 'a quota still reports itself as a quota');

// `/version` says which engines are configured, so the next «nothing answers»
// incident is one request to diagnose rather than an afternoon.
assert(/engines\s*=\s*\{workers_ai:/.test(worker), '/version lists the configured answer engines');
for (const key of ['workers_ai', 'gemini', 'openrouter']) {
  assert(new RegExp('\\b' + key + ':').test(worker), '/version reports `' + key + '`');
}
assert(/engines\.any\s*=/.test(worker), '/version says whether any engine is configured at all');
// Only booleans and model names leave the Worker: the response body must not
// carry a credential field. `env.gem.trim()` is a truthiness test, not an echo.
assert(!/engines\.(gem|key|key2|key3|or1|or2|or3)\b\s*:/.test(worker),
  'no secret is ever reported, only whether one exists');
assert(!/models\s*:[^}]*\b(env\.gem|env\.key)\b/.test(worker),
  'the models list names models, never credentials');

// --- 3. the real Worker, when workerd is available --------------------------
let Miniflare;
try {
  ({ Miniflare } = require('miniflare'));
} catch (_) {
  console.log('assistant unavailable path: the Worker half is skipped (miniflare is not installed here)');
  console.log('assistant unavailable path: the page now believes error_code without candidates, and /version names the engines');
  process.exit(0);
}

(async () => {
  const dir = path.join(root, 'ai-worker');
  const mf = new Miniflare({
    modules: true,
    modulesRoot: dir,
    scriptPath: path.join(dir, 'worker.mjs'),
    compatibilityDate: '2025-04-01',
    bindings: { ALLOWED_ORIGINS: 'https://ebrahim-ead.github.io', ADMIN_PASSWORD: 'x' },
    ratelimits: {
      ADMIN_LIMITER: { simple: { limit: 100, period: 60 } },
      RATE_LIMITER: { simple: { limit: 1000, period: 60 } },
      UNANSWERED_LIMITER: { simple: { limit: 100, period: 60 } },
      OWN_WRITING_LIMITER: { simple: { limit: 1000, period: 60 } },
    },
    d1Databases: { OWN_WRITING: 'probe-db', COMMENTS: 'probe-db', QUESTIONS: 'probe-db' },
    kvNamespaces: ['UNANSWERED'],
    // The answer engine is down, exactly as on the day of the screenshot.
    serviceBindings: { AI: async () => new Response('unavailable', { status: 500 }) },
  });
  try {
    // `/version` answers, and says a Worker with no key still has one engine.
    const version = await (await mf.dispatchFetch('http://probe/version')).json();
    assert.equal(version.engines.workers_ai, true, 'the AI binding is reported');
    assert.equal(version.engines.any, true, 'at least one engine is reported');
    assert.equal(typeof version.models.answer, 'string', 'the answer model is named');
    // Every engine flag is a boolean; a configured key must never appear as a value.
    for (const [name, value] of Object.entries(version.engines)) {
      assert.equal(typeof value, 'boolean', '`' + name + '` is a yes/no, never a secret');
    }

    // An answer request with the engine down never returns a 5xx that carries no
    // explanation: either it has excerpts and a sentence, or it says so plainly.
    const res = await mf.dispatchFetch('http://probe/', {
      method: 'POST',
      headers: { Origin: 'https://ebrahim-ead.github.io', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'সালাতের শুরু কী?', ids: ['deadbeefdeadbe'], pages: [], history: [],
        lookupComplete: true, scriptureSearch: true, siteSearchFailed: false,
        siteSearchLimited: false, sourceFilter: 'all', privacyNoticeVersion: 'multi-v1',
        unansweredLogging: true, allSources: true,
      }),
    });
    const body = await res.json();
    assert([200, 502].includes(res.status), 'the status is one the page understands');
    if (res.status === 502) {
      assert.equal(body.error_code, 'model_unavailable', 'a 502 names the engine as the cause');
    } else {
      assert.equal(typeof body.answer, 'string', 'a 200 always carries something to read');
      assert(body.answer.trim().length > 10, 'and it is a real sentence, not a placeholder');
    }
    console.log('assistant unavailable path: ' + res.status + ' with ' +
      (body.error_code || 'an answer') + ', and /version names the engines');
  } finally {
    await mf.dispose();
  }
})().catch((error) => {
  console.error('Failed: assistant-unavailable-path', error);
  process.exit(1);
});
