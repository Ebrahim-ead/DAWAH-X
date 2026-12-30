// Gemini is the default answering engine; Workers AI is the fallback. One
// server-side secret only. Never log requests, responses, provider error
// bodies, or credentials.
export const GEMINI_MODEL = 'gemini-2.5-flash-lite';
// Quotas are per model and per day. A long day can exhaust one model while a
// neighbouring one still answers, so the chain walks new to old before the
// worker hands the question to OpenRouter and finally Workers AI.
//
// Only free-tier text models are named here. Google shut down gemini-2.5-flash
// and gemini-2.5-pro on 2026-12-01, and 3.x-only projects cannot use 2.5, so the
// newest path is tried first and the older, still-served models stay behind it
// as spares (a 400/404 for a model this key cannot use simply moves on).
const DEFAULT_CHAIN = [
  'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.0-flash-lite',
];
// A fast, small model answers the chat-versus-sources classifier. Keeping this
// on Gemini would make an outage there turn a factual question into small talk,
// so it stays on Workers AI; this list is only a reminder of what is cheap.
export const GEMINI_CHAIN_LIMIT = 5;
// Only these model names may ever be requested; a variable cannot point the
// secret at an arbitrary URL path.
const ALLOWED = /^gemini-[a-z0-9.-]{3,60}$/;
export function geminiModels(env) {
  const listed = typeof env?.GEMINI_MODEL === 'string' ? env.GEMINI_MODEL.split(',') : [GEMINI_MODEL];
  const clean = x => String(x).trim().toLowerCase();
  const named = listed.map(clean).filter(x => ALLOWED.test(x));
  const chain = [...new Set([...named, ...DEFAULT_CHAIN.map(clean)].filter(x => ALLOWED.test(x)))];
  /* A spare the owner did not name always keeps the last place in the chain.
     Before this, `GEMINI_MODEL` holding exactly the limit many names cut the
     built-in older models off the end: when the newest models were all busy or
     out of daily quota, Gemini had nothing left to try, so the question dropped
     to the next provider without Gemini ever being properly exhausted — and the
     reader only saw a weaker answer, never an error. */
  const spare = DEFAULT_CHAIN.map(clean).find(x => named.length >= GEMINI_CHAIN_LIMIT && !named.includes(x));
  if (spare) return named.slice(0, GEMINI_CHAIN_LIMIT - 1).concat(spare);
  return chain.slice(0, GEMINI_CHAIN_LIMIT);
}
const endpoint = model => 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
const unavailable = reason => Object.assign(new Error('Gemini unavailable'), { geminiUnavailable: true, ...(reason ? { reason } : {}) });
const blocked = () => Object.assign(new Error('Gemini declined request'), { safetyBlocked: true });

// Distinguish a used-up quota from a transient outage so the next engine is
// chosen for the right reason. The provider's body is never read or logged.
const QUOTA_STATUS = new Set([403, 429]);
export function answerAI(env, primary) {
  if (env.GEMINI_ENABLED !== 'true' || typeof env.gem !== 'string' || !env.gem.trim()) return env.AI;
  return {
    async run(model, args) {
      if (model !== primary) return env.AI.run(model, args);
      const system = [], contents = [];
      for (const message of args.messages) {
        if (message.role === 'system') { system.push(message.content); continue; }
        const role = message.role === 'assistant' ? 'model' : 'user', last = contents.at(-1);
        // Gemini expects consecutive turns with different roles.
        if (last?.role === role) last.parts[0].text += '\n\n' + message.content;
        else contents.push({ role, parts: [{ text: message.content }] });
      }
      const body = { systemInstruction: { parts: [{ text: system.join('\n\n') }] }, contents, generationConfig: { maxOutputTokens: args.max_tokens } };
      const payload = JSON.stringify(body);
      const failures = [];
      for (const candidateModel of geminiModels(env)) {
        const url = endpoint(candidateModel);
        let data;
        try {
          const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.gem }, body: payload, signal: AbortSignal.timeout(25000) });
          if (!response.ok) {
            // 403/429 mean this model's quota or project limit is used up; the
            // next model in the chain may still have room. 400/404 mean this
            // model name is not available to the key. Anything else is an
            // outage, which also moves on but is not reported as a quota.
            failures.push(QUOTA_STATUS.has(response.status) ? 'quota' : 'unavailable');
            continue;
          }
          // Bound the JSON response before parsing. Do not print provider content.
          const reader = response.body?.getReader();
          if (!reader) { failures.push('unavailable'); continue; }
          const chunks = []; let size = 0;
          while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 262144) { await reader.cancel(); break; } chunks.push(value); }
          if (size > 262144) { failures.push('unavailable'); continue; }
          const bytes = new Uint8Array(size); let offset = 0;
          for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
          data = JSON.parse(new TextDecoder().decode(bytes));
        } catch (_) { failures.push('unavailable'); continue; }
        if (data?.promptFeedback?.blockReason) throw blocked();
        const candidate = data?.candidates?.[0], reason = candidate?.finishReason;
        if (reason && !['STOP', 'MAX_TOKENS'].includes(reason)) throw blocked();
        const parts = candidate?.content?.parts;
        if (!Array.isArray(parts)) { failures.push('unavailable'); continue; }
        const text = parts.filter(p => p && p.thought !== true && typeof p.text === 'string').map(p => p.text).join('');
        if (!text.trim()) { failures.push('unavailable'); continue; }
        return { response: text, ...(reason === 'MAX_TOKENS' ? { finish_reason: 'length' } : {}), usage: { completion_tokens: data?.usageMetadata?.candidatesTokenCount } };
      }
      // Every Gemini model failed: report it so the worker shifts to Workers AI
      // and can still say honestly that a quota, not the question, ran out.
      throw unavailable(failures.length && failures.every(x => x === 'quota') ? 'quota' : 'unavailable');
    },
  };
}
