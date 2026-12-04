# Unanswered question tracker: deployment and administration

The production Wrangler configuration specifies a dedicated Cloudflare KV namespace bound as `UNANSWERED_QUESTIONS`. Collection also requires `UNANSWERED_LIMITER`; if either binding is missing, writes fail closed and assistant replies still work. A configured ID does not prove the namespace exists in the correct account or that the binding is deployed. Never share credentials or question records in chats or public logs.

## Privacy and behavior

- The assistant displays a concise notice before submission. Collection defaults off and requires the visitor to enable the visible checkbox; previous browser opt-outs are honored and storage access failure defaults collection off. Existing records are not retroactively deleted.
- Records can contain sensitive information and **are not anonymous**. Only the current question, a UTC day, an outcome code and a bounded-search marker are saved. Best-effort removal of email addresses, phone-like numbers and links does not remove names or reliably identify all personal data. Do not put sensitive details in the question.
- Only standalone all-source questions whose bounded search produced no candidates, or where the model explicitly abstained after a completed search, are recorded. A search with partial failure, normal chat, filtered search, follow-up, exact-number lookup, invalid answer, incomplete inference, rate limit, quota or network error does not produce a record. This is not proof a source or answer does not exist.
- KV records expire after 30 days. Key names contain the UTC day and a random UUID, not IP or user identifiers. The record has no IP, prior conversation, generated answer or source snippets. Cloudflare may independently process service/network information.
- KV storage and read access must be limited to authorized reviewers. To respond to a deletion request, an authorized operator must inspect and delete the matching record; the tracker intentionally has no user identifier for automatic lookup. Stop collection by removing the binding and deploying, and delete already stored keys if immediate removal is required; removing a binding alone does not delete data.
- The existing request limiter and a separate one-per-minute per-IP, per-location write limiter reduce abuse; they are **not a global daily quota**. KV quotas, costs and distributed abuse still need monitoring. Storage errors never block the assistant's answer and are reported only as a fixed generic operational warning, never the question.

## Provisioning

1. An authorized Cloudflare account administrator creates a dedicated KV namespace and restricts who may inspect its contents. Do not reuse a production namespace for preview testing.
2. The namespace ID supplied by the owner is configured as `UNANSWERED_QUESTIONS` in **both** repository-root `wrangler.toml` and `ai-worker/wrangler.toml`; keep all other settings identical except `main`. The repository root config is used by the existing Cloudflare build. The account administrator must verify that the ID identifies the intended dedicated namespace in the Worker account. Keep previews unbound, or configure a separate isolated preview namespace under `[previews]`.
3. Build and deploy the Worker and site together after reviewing the branch and privacy notice. Verify the correct Worker is bound in the Cloudflare dashboard. A successful code build alone does not establish that KV is configured or that records are being stored.
4. Review records in the Cloudflare KV dashboard, or with an already-authorized Wrangler session: `npx wrangler kv key list --binding UNANSWERED_QUESTIONS --remote --prefix unanswered/`, then `npx wrangler kv key get --binding UNANSWERED_QUESTIONS --remote --text '<key from the list>'`. Run from the directory containing the appropriate configured `wrangler.toml`. Treat output as sensitive: don't paste it into public issues, CI logs or chats. Delete a selected key with Wrangler's `kv key delete` or the dashboard.
5. Test with a deliberately public synthetic question only after the owner authorizes a production check. Confirm a successful qualifying answer does not create a record, a previously saved opt-out prevents a write, a qualifying no-answer creates one with a 30-day expiry, and source/model outages do not create one. Clean up that synthetic record afterwards.

## «টিমকে সরাসরি জিজ্ঞাসা» — the live path

The KV namespace above also carries the live path (`ai-worker/live-ask.mjs`). Two
kinds of key live beside the thirty-day `unanswered/` records:

| key | what it holds | lifetime |
|---|---|---|
| `presence/owner` | one instant: when the console's switch stops counting as online | 90 s after the last heartbeat |
| `live/<day>.<uuid>` | one visitor's question, then that question and the team's answer | 15 minutes |

What it costs and what it needs:

* No new binding and no new database. It reuses `UNANSWERED_QUESTIONS` and the
  existing `ADMIN_PASSWORD`.
* One new rate-limit binding, `LIVE_LIMITER` (twenty a minute per location): a
  visitor's chat asks every ten seconds for two minutes, which is twelve reads —
  a poll must not be charged as twelve questions.
* The owner's console writes nothing to browser storage; the switch is on only for
  as long as the tab is open and the toggle is on.

What it deliberately does not do:

* It never presents the owner's words as an AI answer. The chat labels them
  «টিমের লেখা উত্তর · যাচাইকৃত উৎস নয়», and no route can change that label.
* It never opens a question while the switch is off: the Worker checks presence
  again on `ask`, so a page left open overnight cannot leave a question in a queue
  nobody is watching.
* It stores no IP, no history and no page address; the question is masked with the
  same rules as the thirty-day queue (address, link, phone number).
* Nothing is written unless the visitor presses the button, and the record is gone
  after fifteen minutes whether or not it was answered.

Deploying: the route list now names `questions/live`, and the console's health
panel treats it as the newest route — a deploy that predates it says so instead of
showing an empty queue.

