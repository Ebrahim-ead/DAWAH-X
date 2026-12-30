# Gemini Flash-Lite integration

Production Wrangler config enables the adapter with `GEMINI_ENABLED = "true"`; it also requires a nonempty server-side secret — accepted under any of the names `gem`, `gem2`, `gem3`, `APIKey`, `GEMINI_API_KEY` or `GOOGLE_API_KEY` (aliases of one credential, because Cloudflare's template suggests `APIKey` and a key stored under a sensible name must not be silently unused) — and a request from a client displaying the Gemini privacy notice. `/version` reports which of those names it read as `gemini_keys`, and any name that is set but malformed as `gemini_keys_invalid`; names only, never values. Several names may hold different keys: the free quota is per key and per model, so the next key walks the model chain when one key refuses. The code defaults to `gemini-2.5-flash-lite`. With the flag absent, disabled, or the secret missing, existing Workers AI behavior is unchanged. Preview has no Gemini flag or secret and must remain isolated. Never put API keys in the repository, browser code, chat, CI output or public logs.

## Before activation

1. An authorized owner must review Google's current Gemini API Additional Terms, including the restriction on an API client directed toward or likely to be accessed by people under 18: https://ai.google.dev/gemini-api/terms . Do not enable Gemini until the owner confirms eligibility; a public site may be accessible to minors. Do not imply a simple disclaimer alone establishes compliance.
2. Review the free tier's data-use terms. Google may use input and output for product improvement and human reviewers may process it. Questions, conversation context, and retrieved excerpts can be sent to Google. The chat notice and policy must be deployed *before or together with* enabling the integration. Review whether the source content may be shared with this third party.
3. Verify in Cloudflare that the key is a **Secret** (not a plaintext variable) on the production Worker and will be available to the deployed version, then confirm the Worker sees it: `GET /version` must list that name under `gemini_keys`. If it appears under `gemini_keys_invalid` the stored value is malformed — usually a truncated paste, a leading/trailing space, or quotes left around it. Never reveal its value. Check the chosen model and free-tier quota in Google AI Studio. Do not rely on the site's per-IP, per-location rate limiter as a global quota, a spending cap, or abuse prevention; do not enable billing without the owner's explicit decision.
4. Review and deploy the code and disclosure together. The production flag is present in both Wrangler configs, but older cached clients do not send the new disclosure version and therefore keep using Cloudflare AI during rollout. Verify that the secret remains bound to the deployed version. Never add a preview flag or a production secret to CI.
5. With explicit owner authorization, test with a public synthetic question, check the answer/citations, and verify Gemini request counts in Google AI Studio plus Cloudflare fallback when appropriate. Do not log or publish real questions. A successful build, or an answer alone, does not prove Gemini handled it (fallback can answer). Don't call a test live without authorization. Remove any synthetic KV question record if one was created.

## Runtime behavior

- The production configuration is not live until merged and deployed. The existing Cloudflare Workers AI classifier stays active. Answer generation uses Gemini first when enabled; API/network/empty-output failures fall back to Workers AI. Gemini safety-blocked responses fail closed rather than using another model to bypass the block. Existing exact-source lookup, bounded context, citation checks, continuation limits, and KV privacy handling remain in place.
- Google requests have a bounded timeout and response size. Errors are generic and neither secret nor response body is logged. A successful citation check does not prove semantic or religious correctness.
- If Gemini returns an abstention, the system does not shop for another answer. If a completed answer fails citation checks, a single retry stays with the same model and is checked again. A length-limited answer is continued once on the same model.

## Model chain and quota exhaustion

Gemini is the default answering engine. Because free-tier quota is counted per model per day, a long day can exhaust the newest model while a neighbouring one still answers, so one request walks a short chain instead of failing:

1. `GEMINI_MODEL` if set (a comma-separated list is allowed). Only `gemini-*` names are accepted, at most four models in total; a variable can never point the secret at another host.
2. The built-in free chain, newest first, because quota is counted per model per day: `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-2.5-flash-lite`, `gemini-2.0-flash-lite`.

Only free-tier text models are named. Two rules learned the hard way: a model the key cannot use answers 400/404 and the chain simply moves on, and a model Google has retired answers 404 (or, worse, is silently re-routed) — so the list is ordered newest to oldest rather than relying on one name.

A 403/429 from a model is treated as that model's quota and moves to the next one. Any other failure (network, 5xx, oversized or empty body) also moves on but is not reported as a quota. A safety block never moves on: it fails closed. When every Gemini model fails, the request moves to OpenRouter (see below) and finally to Workers AI (`@cf/openai/gpt-oss-120b`) instead of showing an outage, and only reports `model_reason: "quota"` when every attempt really was a quota response. Nothing about the provider response body is logged.

The classifier that decides chat-versus-sources stays on Workers AI (`@cf/openai/gpt-oss-20b`) so a Gemini outage cannot make the assistant treat a factual question as small talk.

## OpenRouter after Gemini (free models only)

`ai-worker/providers.mjs` owns the whole answering order: Gemini models first,
OpenRouter next, Workers AI last. OpenRouter is contacted **only** when every
Gemini attempt failed (spent quota or unreachable) or Gemini is not configured.

- Secrets: `key`, `key2`, `key3` (aliases `or1`, `or2`, `or3` are read too).
  Never a variable. `ai` cannot be used — that is Cloudflare's own Workers AI
  binding. A key that answers 401/402/403/429 is treated as spent and the next
  key is tried; a non-quota failure (network, 5xx) does not burn the other keys.
- `OPENROUTER_ENABLED = "true"` turns it on; without it, or without any valid
  key, nothing leaves Cloudflare. Previews never set it.
- `OPENROUTER_MODELS` lists model names, comma separated (at most six). Only
  free ids are accepted: `openrouter/free` (its own router, which falls back
  only to free models) or names ending in `:free`. A paid id is refused and an
  all-paid list falls back to `openrouter/free`, so a typo can never spend money.
  When unset, the built-in spare list is used: `google/gemma-4-31b-it:free`
  (multilingual, 140+ languages), `qwen/qwen3.8-27b:free`, then the free router
  last. At most three names are tried per answer, because every attempt spends
  one request of the shared free daily cap; the router goes last because it
  picks a model at random. A model the key cannot use answers 400 and the chain
  moves on with the same key; a 401/402/403/429 marks that key spent and the
  next secret is tried. Free ids change without notice, which is why the list is
  a variable: replace it without a deploy when one disappears.
- Free usage is capped by OpenRouter globally (20/min, 50/day before $10 of
  credits, and failed attempts count), so this is a spare engine, not capacity.
  Several keys do not raise that cap; they only spread which key is used.
- Clients send `privacyNoticeVersion: 'multi-v1'` after the policy paragraph
  naming Cloudflare, Google and OpenRouter. Older cached clients
  (`gemini-v1` or none) are never sent to OpenRouter.
- Disclosures are honest: `model_reason: "quota"` only when every attempt was a
  quota response; a transient outage is not shown as an exhausted quota.
