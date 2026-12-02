/* Owner diagnostics, loaded only by admin.html.
 *
 * The review page talks to the Worker with the browser's normal CORS rules, so
 * a failed request can mean several different things: the deployment is older
 * than the page, the D1 table is missing, a secret is not set, the database is
 * not bound, or the origin is not on the allowlist. A reader-facing form can
 * only say "something went wrong"; the owner needs to know which one.
 *
 * This file asks the Worker directly and reports the exact HTTP status and
 * error code. It never receives reader text and never guesses: every line it
 * prints comes from a real request or a real row count.
 */
(() => {
  'use strict';
  const gate = document.getElementById('admin-gate');
  const box = document.getElementById('admin-diagnostics');
  const detailsEl = document.getElementById('admin-diagnostics')
    ? (document.querySelector('[data-admin-diag-body]') || box)
    : null;
  if (!detailsEl) return;
  const runBtn = document.getElementById('admin-diagnose');
  if (!gate || !detailsEl) return;

  const BASE = 'https://dawahx-assistant.www-mdrazu55555.workers.dev';
  const PROBES = [
    { label: 'Worker সংযোগ (GET /)', path: '/', method: 'GET', keys: false },
    { label: 'মন্তব্য রুট (GET /comments)', path: '/comments?article=0000150b28862a', method: 'GET', keys: false },
    { label: 'পর্যালোচনা রুট (POST /admin/comments)', path: '/admin/comments', method: 'POST', keys: true },
  ];

  const TEXTS = {
    running: 'পরীক্ষা চলছে…',
    needPassword: 'আগে পাসওয়ার্ড দিয়ে ঢুকুন, তারপর আবার চাপুন।',
    connected: 'সংযোগ ঠিক আছে',
    notJson: 'Worker JSON ফেরত দিচ্ছে না — ঠিকানাটি হয়তো ভুল, বা সাইটের বাইরে থেকে ডাকা হয়েছে।',
    outdated: 'Worker-এ নতুন রুটটি নেই (404)। পুরোনো সংস্করণ চলছে — Cloudflare-এ নতুন ডিপ্লয় হওয়া দরকার।',
    unbound: 'ডাটাবেস যুক্ত নেই (503)। Workers → dawahx-assistant → Settings → Bindings-এ COMMENT এবং WRITINGS বাইন্ডিং আছে কিনা দেখুন।',
    blocked: 'এই ঠিকানা থেকে অনুমতি নেই (403)। Cloudflare-এ ALLOWED_ORIGINS-এ সাইটের ঠিকানা আছে কিনা দেখুন।',
    limited: 'অনেকবার চেষ্টা হয়েছে (429)। এক মিনিট পরে আবার চাপুন।',
    wrongPassword: 'পাসওয়ার্ড ঠিক নয় (401) — ADMIN_PASSWORD সঠিকভাবে সেট হয়েছে কিনা দেখুন।',
    unknown: 'অপ্রত্যাশিত উত্তর',
  };

  function line(label, value, tone) {
    const row = document.createElement('div');
    row.className = 'admin-diag-row';
    const name = document.createElement('span');
    name.className = 'admin-diag-label';
    name.textContent = label;
    const val = document.createElement('span');
    val.className = 'admin-diag-value';
    if (tone) val.dataset.tone = tone;
    val.textContent = value;
    row.append(name, val);
    return row;
  }

  function explain(probe, status, data) {
    const code = data && typeof data === 'object' ? data.error : undefined;
    if (status === 200) return { text: TEXTS.connected, tone: 'ok' };
    if (status === 401) return { text: TEXTS.wrongPassword, tone: 'bad' };
    if (status === 403) return { text: TEXTS.blocked, tone: 'bad' };
    if (status === 429) return { text: TEXTS.limited, tone: 'warn' };
    if (status === 404) return { text: TEXTS.outdated, tone: 'bad' };
    if (status === 503) return { text: TEXTS.unbound, tone: 'bad' };
    return { text: TEXTS.unknown + (code ? ' (' + code + ')' : ''), tone: 'bad' };
  }

  async function probe(entry, password) {
    try {
      const res = await fetch(BASE + entry.path, {
        method: entry.method,
        mode: 'cors',
        credentials: 'omit',
        ...(entry.method === 'POST'
          ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry.keys ? { action: 'list', status: 'pending', password } : { action: 'list', status: 'pending' }) }
          : {}),
      });
      let data = null;
      try { data = await res.json(); } catch (_) { data = null; }
      if (!data) return { status: res.status, text: TEXTS.notJson, tone: 'bad', data: null };
      const verdict = explain(entry, res.status, data);
      return { status: res.status, text: verdict.text, tone: verdict.tone, data };
    } catch (_) {
      return { status: 0, text: navigator.onLine === false ? 'ইন্টারনেট সংযোগ নেই।' : 'Worker-এ পৌঁছানো যায়নি (নেটওয়ার্ক/CORS)।', tone: 'bad', data: null };
    }
  }

  // Password reuse: admin.js and this file both live on the same page, so the
  // diagnostics read the same field, never a copy stored anywhere.
  const passwordField = () => (document.getElementById('admin-password') || {}).value || '';

  // The gate opens the panel on the first attempt; afterwards the probes run
  // again on every attempt, so a fixed deployment shows up on the next try.
  gate.addEventListener('submit', () => { window.setTimeout(() => run(), 0); });
  const details = box && box.tagName === 'DETAILS' ? box : box?.closest('details');
  details?.addEventListener('toggle', () => { if (details.open) run(); });

  async function run() {
    const password = passwordField();
    if (box) { box.hidden = false; box.open = true; }
    detailsEl.replaceChildren();
    detailsEl.appendChild(line('সার্ভিস', BASE.replace('https://', ''), ''));
    detailsEl.appendChild(line('পরীক্ষা', TEXTS.running, ''));

    const results = [];
    for (const entry of PROBES) {
      if (entry.keys && !password) {
        results.push({ entry, status: null, text: TEXTS.needPassword, tone: 'warn', data: null });
        continue;
      }
      results.push({ entry, ...(await probe(entry, password)) });
    }

    // Row counts, only when the review route answered 200 with a list.
    const review = results.find(r => r.entry.keys && r.status === 200);
    const pending = review && review.data && Array.isArray(review.data.comments) ? review.data.comments.length : null;

    detailsEl.replaceChildren();
    detailsEl.appendChild(line('সার্ভিস', BASE.replace('https://', ''), ''));
    for (const item of results) {
      detailsEl.appendChild(line(item.entry.label, `${item.status === null ? '' : 'HTTP ' + item.status + ' — '}${item.text}`, item.tone));
    }
    if (pending !== null) detailsEl.appendChild(line('অপেক্ষমাণ মন্তব্য', `${pending}টি পাওয়া গেছে`, pending > 0 ? 'ok' : 'warn'));
    if (results.some(r => r.entry.keys && r.status === 200 && r.data && Array.isArray(r.data.comments) && r.data.comments.length === 0)) {
      detailsEl.appendChild(line('মনে রাখুন', 'তালিকা খালি মানে ডাটাবেসে কোনো অপেক্ষমাণ সারি নেই — মন্তব্যটি জমাই হয়নি।', 'warn'));
    }
  }

  runBtn?.addEventListener('click', event => {
    event.preventDefault();
    run();
  });

  // A wrong password is the most common cause, so the gate's own submit runs
  // the probes as well and the panel under it always shows a real status.
})();
