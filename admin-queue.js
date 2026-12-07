/* admin-queue.js — one lane to the Worker for the owner's console.
 *
 * The complaints this file exists for, in the owner's own words:
 *
 *   «আবার চেষ্টা হয়েছে; একটু পরে আবার করুন»
 *   «যোগ করা যায়নি।»  «সরানো যায়নি।»
 *   «সার্ভার একটু অপেক্ষা করতে বলেছে — ৩০ সেকেন্ড পরে আবার চেষ্টা হচ্ছে…»
 *
 * All three were the console, not the Worker. Every sign-in spends requests in a
 * burst: the review list, three pending counts, the owner's videos and the
 * health probe. With the Worker's per-address limit at ten a minute, the fourth
 * click of an evening left the page answering 429 — and the words above were
 * shown for what was really "you have been busy in the last sixty seconds".
 *
 * The number that was never the Worker's was the thirty: a cross-origin page
 * cannot read `Retry-After` unless the Worker exposes it, so this file guessed
 * whenever the real answer was a minute. The Worker now sends
 * `Access-Control-Expose-Headers: Retry-After` (see feedback-common.mjs and
 * `corsHeaders()` in worker.mjs), and the guess is only a last resort.
 *
 * Two fixes live here, and they are the only two this page needs:
 *
 *   1. A shorter path after sign-in. The console asks for one summary first
 *      (`/owner/dashboard`) and only falls back to the individual lists when a
 *      Worker is too old to know that route. Five requests become one.
 *
 *   2. A single lane. Every request the console makes goes through `send`, which
 *      runs at most four at a time; a 429 waits out the limit window and tries
 *      again instead of becoming an error message. Waiting is honest: the
 *      message says what is happening and counts the seconds.
 *
 * Nothing here decides access. The password still travels on every request and
 * the Worker still compares it; a queue in a browser can grant nothing.
 *
 * `fetch` is read from the global at call time on purpose: a test can replace it
 * between requests, and the lane is a thin wrapper rather than a copy of it.
 */
(() => {
  'use strict';
  if (window.DawahxQueue) return;

  const LANE = 4;              // four in flight, no more
  // Only used when the Worker really sent no `Retry-After` — an old deployment, or
  // a proxy that dropped the header. It is deliberately the length of the limiter's
  // window, because a wrong short guess would only spend another refusal.
  const RETRY_AFTER = 60000;
  // How long one press may sit waiting in total. One full window, so a real limit
  // gets exactly one honest retry and a stubborn one stops instead of spinning.
  const WAIT_BUDGET = 65000;
  const ATTEMPTS = 3;          // a 429 is retried twice, then reported honestly

  let running = 0;
  const waiting = [];          // { run, resolve, reject }

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

  function pump() {
    while (running < LANE && waiting.length) {
      const job = waiting.shift();
      running += 1;
      Promise.resolve()
        .then(job.run)
        .then(job.resolve, job.reject)
        .finally(() => { running -= 1; pump(); });
    }
  }

  /** Put one job in the lane. Resolves with whatever `run` returns. */
  function queue(run) {
    return new Promise((resolve, reject) => {
      waiting.push({ run, resolve, reject });
      pump();
    });
  }

  // How long the Worker asked us to wait, in milliseconds.
  function waitFor(response) {
    const header = response && response.headers && typeof response.headers.get === 'function'
      ? response.headers.get('Retry-After')
      : '';
    const seconds = Number(header);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 60000);
    return RETRY_AFTER;
  }

  /**
   * POST JSON to the Worker through the lane.
   *
   * `onWait(seconds)` is called before a retry so the page can say «worker একটু
   * অপেক্ষা করতে বলেছে — n সেকেন্ড পরে আবার চেষ্টা হচ্ছে» instead of «চেষ্টা
   * হয়েছে». A 429 that survives every attempt is returned, not thrown, so the
   * caller can still say something true about it.
   */
  async function send(url, init, options) {
    const settings = options || {};
    const onWait = typeof settings.onWait === 'function' ? settings.onWait : null;
    let attempt = 0;
    let waited = 0;
    for (;;) {
      attempt += 1;
      noteSent();
      const response = await queue(() => (window.fetch || fetch)(url, init));
      if (response.status !== 429 || attempt >= ATTEMPTS) return response;
      const ms = waitFor(response);
      // One window's wait is worth it; two is the owner sitting in front of a
      // spinner for two minutes. Past the cap the answer is returned and the page
      // says how long a limit lasts, which is a sentence a person can act on.
      if (waited + ms > WAIT_BUDGET) return response;
      waited += ms;
      if (onWait) onWait(Math.ceil(ms / 1000));
      await sleep(ms);
    }
  }

  // --- how much of this minute is spent -------------------------------------
  // The Worker allows twenty requests a minute from one address, and a limiter
  // does not say how many are left. So this lane counts its own: every request that
  // leaves here is stamped, and the health panel reads the number back. It is a
  // count of what this tab sent — not an estimate of the Worker's, and never a
  // reader figure.
  const WINDOW_MS = 60000;
  const PER_MINUTE = 20;         // mirrors ADMIN_LIMITER in ai-worker/wrangler.toml
  const sent = [];

  function noteSent() {
    const now = Date.now();
    sent.push(now);
    while (sent.length && now - sent[0] > WINDOW_MS) sent.shift();
  }

  window.DawahxQueue = {
    send,
    queue,
    get busy() { return running; },
    get pending() { return waiting.length; },
    // Requests this tab sent in the last sixty seconds, and the ceiling they are
    // counted against.
    get lastMinute() {
      const now = Date.now();
      while (sent.length && now - sent[0] > WINDOW_MS) sent.shift();
      return sent.length;
    },
    get perMinute() { return PER_MINUTE; },
  };
})();
