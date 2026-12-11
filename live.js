/* DAWAH X — «লাইভ দেখুন» বোতাম (live.json দেখে নিজে থেকে চালু হয়)
   live.json তৈরি হয় GitHub Actions-এ (.github/workflows/live-status.yml); এখানে শুধু বোতাম দেখানো হয়।
   - কোনো চ্যানেল লাইভ না থাকলে, তথ্য পুরোনো হলে বা ফাইল না পেলে বোতামটি একেবারেই থাকে না (জায়গাও নেয় না)।
   - বোতামে চাপ দিলে ভিডিওটি সাইটের লাইটবক্সে (effects.js) চলে — ইউটিউবে যেতে হয় না।
   - বোতামটি কেবল ভিডিও পাতায় (videos.html) আছে; হোমপেজে লাইভ অংশ নেই। */
'use strict';
(function () {
  var slot = document.getElementById('live-slot');
  if (!slot) return;
  var script = document.currentScript;
  var base = new URL('.', script ? script.src : location.href);
  var ENDPOINT = new URL('live.json', base).href;
  /* The Worker answers the same question without waiting for GitHub's cron. It is
     asked alongside the file, not instead of it: the file is what a reader sees
     when the Worker is cold, down, or not deployed yet. */
  var API = (typeof window !== 'undefined' && window.DAWAHX_API
    || 'https://dawahx-assistant.www-mdrazu55555.workers.dev') + '/live-now';
  /* কতক্ষণ পুরোনো তথ্য বিশ্বাস করা হবে: চেক প্রতি ১০ মিনিটে চলে, তাই ৪৫ মিনিট =
     কয়েকটি রান মিস হলেই বোতাম সরে যায় — অনুমানে «লাইভ» দেখানো হয় না */
  var MAX_AGE_MS = 45 * 60 * 1000;
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  function render(list) {
    if (!list || !list.length) {
      if (!slot.hidden) { slot.hidden = true; slot.replaceChildren(); }
      return;
    }
    slot.innerHTML = '<div class="live-bar" role="region" aria-label="লাইভ সম্প্রচার">'
      + list.map(function (v) {
        return '<button class="live-watch" type="button"'
          + ' data-video-id="' + esc(v.id) + '"'
          + ' data-video-title="' + esc(v.title || 'লাইভ সম্প্রচার') + '"'
          + ' aria-label="' + esc(v.title || 'লাইভ সম্প্রচার') + ' — লাইভ দেখুন">'
          + '<span class="live-dot" aria-hidden="true"></span>'
          + '<span class="live-watch-text">লাইভ দেখুন</span>'
          + (v.channel ? '<small class="live-channel">' + esc(v.channel) + '</small>' : '')
          + '</button>';
      }).join('')
      + '</div>';
    slot.hidden = false;
  }

  /* live.json-এ কেবল বৈধ ভিডিও-আইডি রাখা হয়; updated পুরোনো হলে কিছুই দেখানো হয় না */
  var state = { list: [], updated: 0 };
  var last = null, requestId = 0;
  var MAX_FUTURE_SKEW_MS = 2 * 60 * 1000;

  function adopt(data) {
    var when = Date.parse((data && data.updated) || '');
    state.updated = isFinite(when) ? when : 0;
    state.list = (data && Array.isArray(data.live) ? data.live : []).filter(function (v) {
      return v && /^[A-Za-z0-9_-]{11}$/.test(String(v.id || ''));
    });
  }
  function isFresh() { var age = Date.now() - state.updated; return state.updated > 0 && age >= -MAX_FUTURE_SKEW_MS && age < MAX_AGE_MS; }
  /* কেউ লাইভ দেখছে (লাইটবক্স খোলা) — তখন বোতামটি সরানো হয় না */
  function watching() { return document.body.classList.contains('video-modal-open'); }
  function apply() {
    if (watching()) return;
    var list = isFresh() ? state.list : [];
    var sig = JSON.stringify(list);
    if (sig === last) return;
    last = sig;
    render(list);
  }

  /* This file is replaced by the workflow that writes it, so a plain request is
     enough: the answer would be a few hundred bytes, and `no-store` only made
     the browser throw away the copy it could have kept for a minute. */
  /* Each source remembers the newest answer it has given, so "newer" is judged
     against that source — not against whichever answer happened to arrive last.
     A single equal-age rule is not enough either, in both directions:
       · an empty list of equal age must not take away a stream the other source
         just found (both stamp «now» seconds apart), and
       · a *newer* empty list is exactly how a stream ending is reported, so it
         must clear the bar.
     Hence: strictly newer clears anything; equal age only clears when it brings a
     stream, never when it takes one away. */
  var freshest = { file: 0, worker: 0 };

  function settle(id, source, data) {
    if (id !== requestId || !data) return;
    var when = Date.parse(data.updated || '');
    if (!isFinite(when)) return;
    var ahead = when - Date.now() > MAX_FUTURE_SKEW_MS;
    if (ahead) {
      /* A timestamp far in the future is a broken clock, not news. It is adopted
         so that isFresh() refuses to paint it (the bar hides, which is the safe
         answer) — but it is not recorded against the source: doing that would
         make every honest answer afterwards look old and the source would never
         recover. */
      adopt(data);
      apply();
      return;
    }
    if (when < freshest[source]) return;                 // an old answer from this source
    var brings = Array.isArray(data.live) && data.live.length > 0;
    if (!brings && when <= state.updated) return;        // equal age, nothing new: keep the bar
    freshest[source] = when;
    adopt(data);
    apply();
  }

  function load() {
    var id = ++requestId;
    /* The static file first: same origin, usually a few minutes old, and it is
       what a reader sees when the Worker is unreachable. */
    fetch(ENDPOINT, { cache: 'no-cache', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { settle(id, 'file', data); })
      .catch(function () { if (id === requestId) apply(); });
    /* Then the Worker, which asked YouTube just now. A failure here is silent:
       the file above already answered, and the cron still keeps that file fresh. */
    fetch(API, { mode: 'cors', credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { settle(id, 'worker', data); })
      .catch(function () {});
  }

  load();
  /* পাতা খোলা থাকলে দুই মিনিটে একবার নতুন তথ্য, আর প্রতি মিনিটে বয়স যাচাই */
  setInterval(function () { if (!document.hidden && !watching()) load(); }, 120000);
  setInterval(function () { if (!document.hidden) apply(); }, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
  /* A tiny handle: the page never needs it, but a test does, and so does anyone
     debugging a stream that should have shown a button. */
  try { window.DawahxLive = { load: load, get: function () { return { updated: state.updated, list: state.list.slice() }; } }; } catch (_) {}
})();
