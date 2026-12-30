// Answering engines, in one place: Gemini first, OpenRouter only when Gemini's
// quota is spent, Workers AI last. Every engine receives the same messages and
// must return final text only; a citation check still runs afterwards.
//
// Privacy: this module never logs. It does not print a key, a request body, a
// response body or provider error text. Callers get a fixed reason code
// ('quota', 'unavailable') and nothing more.
import {answerAI, geminiModels, geminiKeys} from './gemini.mjs';

export const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
// A neighbouring Cloudflare model with a separate quota, kept as the last line.
export const FALLBACK_MODEL = '@cf/openai/gpt-oss-120b';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
// Only free model ids. A paid id in this list would spend the owner's money on
// every fallback, so a name without ':free' — or the 'openrouter/free' router,
// which itself falls back only to free models — is refused.
const FREE_MODEL = /^(?:openrouter\/free|[\w.-]+\/[\w.:-]+:free)$/;
const ONLY_FREE = 'openrouter/free';
// How many names may be configured, and how many may be tried for one answer.
// Every attempt costs a request against the free daily cap, so one answer never
// walks a long list: two preferred models and the free router are enough, and a
// spent key is left after its first refusal instead of being retried.
const MAX_MODELS = 6;
const MAX_TRIES = 3;
/* One answer never walks the whole grid of keys × names. Each attempt can wait the
   full timeout, so an OpenRouter outage with several keys configured would keep the
   reader waiting for minutes before Workers AI was asked at all: the walk stops at
   four requests. Free daily caps are shared anyway, so a fifth name buys nothing. */
const MAX_ATTEMPTS = 4;
// Spare free engines, tried in this order when a key still has room. Every id
// was free on 2026-12-01; the list is a preference, not a promise: ids come and
// go, a 400/404 moves on, and the variable can replace the whole list without a
// deploy. Gemma 4 is here for multilingual (140+ languages) answers, Qwen for a
// different reasoning family, Nemotron and Ling for very long context, and the
// free router last because it picks a model at random.
export const SPARE_FREE = [
  'google/gemma-4-31b-it:free',
  'qwen/qwen3.8-27b:free',
  // Other free text models seen on the same day, kept here for the variable:
  // nvidia/nemotron-3-super-120b-a12b:free, inclusionai/ling-3.1-flash:free
  ONLY_FREE,
];
const MAX_BYTES = 262144;

export function openRouterModels(env) {
  const raw = typeof env?.OPENROUTER_MODELS === 'string' ? env.OPENROUTER_MODELS.split(',') : [...SPARE_FREE, ONLY_FREE];
  const names = raw.map(x => String(x).trim().toLowerCase()).filter(x => FREE_MODEL.test(x) && x.length <= 120);
  /* A configured list adds to the built-in free models, it never replaces them.
     `openrouter/free` is a router that picks a model at random: useful as the last
     resort, poor as the only choice for a Bengali answer that has to cite numbered
     excerpts. Naming free models used to drop the built-in ones (and naming only the
     router dropped every named model), so one variable decided that fallback answers
     came from a model nobody chose — the same shape of bug the Gemini chain had with
     its spare. Even a misconfigured list of paid names can only reach free models. */
  const named = [...new Set(names)].filter(x => x !== ONLY_FREE);
  const built = SPARE_FREE.filter(x => x !== ONLY_FREE && !named.includes(x));
  const list = [...named, ...built].slice(0, Math.max(1, MAX_MODELS - 1));
  // The free router keeps the last place: model ids come and go, the router does not.
  return [...new Set([...list, ONLY_FREE])].slice(0, MAX_MODELS);
}

// A key is a credential, not a name: refuse anything that does not look like
// one and never echo it. Several keys are supported because a free day can run
// out on one while another still has room; the names are aliases of each other
// so the owner does not have to rename a secret later ('ai' cannot be used: it
// is Cloudflare's own Workers AI binding).
const KEY_NAMES = ['key', 'key2', 'key3', 'or1', 'or2', 'or3'];
export function openRouterKeys(env) {
  const keys = [];
  for (const name of KEY_NAMES) {
    const value = typeof env?.[name] === 'string' ? env[name].trim() : '';
    if (value.length >= 20 && value.length <= 300 && !/\s/.test(value) && /^[\x21-\x7e]+$/.test(value) && !keys.includes(value)) keys.push(value);
  }
  return keys;
}

const plain = value => typeof value === 'string' ? value : '';
const unavailable = (reason, code) => Object.assign(new Error('Provider unavailable'), { unavailable: true, ...(reason ? { reason } : {}), ...(code ? { code: String(code).slice(0, 12) } : {}) });

// Only a used-up quota moves the chain on to the *next provider*; an outage also
// moves on, but the difference is reported honestly to the user.
const QUOTA_STATUS = new Set([401, 402, 403, 429]);

// One engine in the same shape env.AI.run uses, so generateAnswer needs no
// branch of its own.
function openRouterAI(env, models) {
  const keys = openRouterKeys(env);
  return {
    async run(model, args) {
      const failures = [];
      let lastCode = '';
      // A spent key does not end the chain: the next key may still have room.
      // The free router picks a model at random, so it is asked only after the
      // named spare models the owner chose in OPENROUTER_MODELS.
      const ordered = [...models.filter(x => x !== ONLY_FREE), ...(models.includes(ONLY_FREE) ? [ONLY_FREE] : [])];
      let attempts = 0;
      for (const apiKey of keys) {
        if (attempts >= MAX_ATTEMPTS) break;
        let spent = false;
        for (const name of ordered.slice(0, MAX_TRIES)) {
          if (attempts >= MAX_ATTEMPTS) break;
          attempts++;
          let data;
          try {
            const response = await fetch(OPENROUTER_URL, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: 'Bearer ' + apiKey,
                // Identifies the site to OpenRouter; not a secret, never user data.
                'HTTP-Referer': 'https://ebrahim-ead.github.io/DAWAH-X/',
                'X-Title': 'DAWAH X Assistant',
              },
              body: JSON.stringify({
                model: name,
                messages: args.messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : m.role === 'system' ? 'system' : 'user', content: String(m.content) })),
                max_tokens: args.max_tokens,
                temperature: 0,
              }),
              signal: AbortSignal.timeout(20000),
            });
            if (!response.ok) {
              // 401/402/403/429: this key has no room left. Leave the key at once
              // rather than asking it again for the next model. Anything else
              // (a model this key cannot use, a provider outage) is a reason to
              // try the next model with the same key.
              spent = QUOTA_STATUS.has(response.status);
              failures.push(spent ? 'quota' : 'http' + response.status);
              lastCode = spent ? 'quota' : 'http' + response.status;
              try { await response.body?.cancel() } catch (_) {}
              if (spent) break;
              continue;
            }
            const reader = response.body?.getReader();
            if (!reader) { failures.push('no-body'); lastCode = 'no-body'; continue; }
            const chunks = []; let size = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              size += value.byteLength;
              if (size > MAX_BYTES) { await reader.cancel(); break; }
              chunks.push(value);
            }
            if (size > MAX_BYTES) { failures.push('too-large'); lastCode = 'too-large'; continue; }
            const bytes = new Uint8Array(size); let offset = 0;
            for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
            data = JSON.parse(new TextDecoder().decode(bytes));
          } catch (error) { const code = /timeout|abort/i.test(String(error?.name || '') + String(error?.message || '')) ? 'timeout' : 'network'; failures.push(code); lastCode = code; continue; }
          const choice = data?.choices?.[0];
          const reason = plain(choice?.finish_reason);
          if (reason === 'content_filter' || data?.error) { failures.push('unavailable'); continue; }
          const text = plain(choice?.message?.content);
          // A reasoning-only or empty reply is not an answer.
          if (!text.trim()) { failures.push('unavailable'); continue; }
          return { response: text, ...(reason === 'length' ? { finish_reason: 'length' } : {}), usage: { completion_tokens: Number(data?.usage?.completion_tokens) || undefined }, model: name };
        }
        if (!spent) break;
      }
      throw unavailable(failures.length && failures.every(x => x === 'quota') ? 'quota' : 'unavailable', lastCode);
    },
  };
}

// The answering engine for this request. Order matters: Gemini is primary and is
// only left when its own quota is spent (or it is unreachable); OpenRouter is
// the next supply; Workers AI is the last line and always present.
export function answerModelFor(env, privacyNoticeVersion) {
  // any alias the owner may have used, see gemini.mjs (a key under a sensible name
  // must not be silently unused)
  const geminiOn = env?.GEMINI_ENABLED === 'true' && geminiKeys(env).length > 0;
  const openRouterOn = env?.OPENROUTER_ENABLED === 'true' && openRouterKeys(env).length > 0;
  // Older cached clients never agreed to an outside provider, so they stay on
  // Workers AI alone until the site itself is reloaded.
  const multi = privacyNoticeVersion === 'multi-v1';
  const gemini = geminiOn && (privacyNoticeVersion === 'gemini-v1' || multi);
  const openRouter = openRouterOn && multi;
  if (!gemini && !openRouter) return env.AI;
  return chainAI(env, { gemini, openRouter, primary: MODEL }, multi && openRouter ? openRouterModels(env) : []);
}

/* Cloudflare's own AI errors carry a numeric code or an `AI_*` name. Reduced to a
   fixed short token so «nothing answered» can be told apart from «the prompt was
   refused» without ever copying provider message text into a response. */
function aiCode(error) {
  const numeric = Number(error?.code ?? error?.error?.code);
  if (Number.isFinite(numeric) && numeric > 0) return ('ai' + numeric).slice(0, 14);
  const name = typeof error?.name === 'string' ? error.name : '';
  if (/^AI_[A-Za-z_]{2,12}$/.test(name)) return name.slice(0, 14);
  return 'error';
}
const attemptLabel = (engine, error, reason) => engine + ':' + String(error?.code || reason || 'unavailable').slice(0, 14);

function chainAI(env, engines, models) {
  /* Which engine actually answered, and what each of the others said. A chain that
     quietly walks past a spent provider leaves the site answering from its weakest
     engine for a whole day with nothing on screen to explain it — the owner's only
     clue was that answers got worse. `answered_by` and `attempts` are read back off
     this object after the call, so no signature anywhere else has to change, and
     neither field carries a key, a response body or a user's question. */
  const chain = {
    answered_by: '', attempts: [],
    async run(model, args) {
      if (model !== engines.primary) return env.AI.run(model, args);
      const failures = [];
      const tried = chain.attempts;
      if (engines.gemini) {
        try {
          const result = await answerAI({ ...env, GEMINI_ENABLED: 'true' }, engines.primary).run(model, args);
          chain.answered_by = 'gemini';
          return result;
        }
        catch (error) {
          // A provider safety decision is the caller's to handle, not a reason
          // to shop for a different answer elsewhere.
          if (error?.safetyBlocked) { tried.push('gemini:declined'); throw error; }
          const reason = error?.reason === 'quota' ? 'quota' : 'unavailable';
          failures.push(reason); tried.push(attemptLabel('gemini', error, reason));
        }
      }
      if (engines.openRouter && models.length) {
        try {
          const result = await openRouterAI(env, models).run(model, args);
          chain.answered_by = 'openrouter';
          return result;
        }
        catch (error) {
          const reason = error?.reason === 'quota' ? 'quota' : 'unavailable';
          failures.push(reason); tried.push(attemptLabel('openrouter', error, reason));
        }
      }
      // Workers AI keeps this request answerable even when every outside engine
      // is spent. Its own failure is reported as a quota only if every outside
      // engine said quota — never on a single ambiguous failure.
      try { const result = await env.AI.run(engines.primary, args); chain.answered_by = 'workers_ai'; return result; }
      catch (error) {
        tried.push(attemptLabel('workers_ai', { code: aiCode(error) }, 'unavailable'));
        const outsideQuota = failures.length > 0 && failures.every(x => x === 'quota');
        throw unavailable(outsideQuota ? 'quota' : 'unavailable');
      }
    },
  };
  return chain;
}

// Kept for callers that want the Gemini chain without the rest.
export { geminiModels };
