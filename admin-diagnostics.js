/* Owner diagnostics, loaded only by admin.html.
 *
 * The review page talks to the Worker with the browser's normal CORS rules, so
 * a failed request can mean several different things. Without a way to ask the
 * Worker what it actually is, every one of them looks the same. This file asks
 * directly and reports the real HTTP status, so the owner never has to guess:
 *
 *   /version     does this deployment even serve the new routes?
 *   /comments    is the database bound and the origin allowed?
 *   /admin/...   is the password right, and how many rows are waiting?
 *
 * It never receives reader text, never stores the password and never prints a
 * guess: every line comes from a real request or a real row count.
 */
(() => {
  'use strict';
  // admin.html's gate is #admin-gate; cms.html's is #cms-gate. Either page can
  // load this file, so both are accepted and the password is read from whichever
  // field that page has.
  const gate = document.getElementById('admin-gate') || document.getElementById('cms-gate');
  const box = document.getElementById('admin-diagnostics');
  const bodyEl = document.querySelector('[data-admin-diag-body]');
  const runBtn = document.getElementById('admin-diagnose');
  if (!gate || !box || !bodyEl) return;

  const BASE = 'https://dawahx-assistant.www-mdrazu55555.workers.dev';
  const SAMPLE_ARTICLE = '0000150b28862a';

  const TEXTS = {
    running: 'পরীক্ষা চলছে…',
    needPassword: 'কোনো পাসওয়ার্ড দেওয়া হয়নি',
    noToken: 'সেট করুন',
    healthy: 'ঠিক আছে',
    oldDeployment: 'এই Worker-এ নতুন রুট নেই — পুরোনো সংস্করণ চলছে',
    notJson: 'Worker JSON ফেরত দিচ্ছে না — ঠিকানাটি ভুল, অথবা এটি অন্য কিছু',
    unbound: 'ডাটাবেস যুক্ত নেই (D1 binding)',
    blocked: 'এই ঠিকানা থেকে অনুমতি নেই (Origin)',
    limited: 'অনেকবার চেষ্টা — এক মিনিট পরে',
    wrongPassword: 'পাসওয়ার্ড মিলছে না (ADMIN_PASSWORD)',
    emptyTable: 'তালিকা খালি — ডাটাবেসে কোনো সারি নেই',
    rows: n => (n === null ? '' : `${n}টি সারি পাওয়া গেছে`),
    unreachable: 'Worker-এ পৌঁছানো গেল না (নেটওয়ার্ক/CORS)',
    offline: 'ইন্টারনেট সংযোগ নেই',
  };

  const line = (label, value, tone) => {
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
  };

  const password = () => {
    const field = document.getElementById('admin-password') || document.getElementById('cms-password');
    // An empty field still means "the session may know it": the shared session
    // hands over a secret this tab already proved to the Worker.
    return (field && field.value) || window.DawahxAdminSession?.password || '';
  };

  async function call(path, init) {
    try {
      const res = await fetch(BASE + path, { mode: 'cors', credentials: 'omit', ...init });
      // A status alone cannot be trusted for a GET: some proxies answer 200 with
      // an HTML error page. Only a parsed JSON object counts as an answer.
      let data = null;
      try { data = await res.json(); } catch (_) { data = null; }
      const json = !!data && typeof data === 'object';
      return { status: res.status, data, json, failed: false };
    } catch (_) {
      return { status: 0, data: null, json: false, failed: true };
    }
  }

  // A single place that turns a status into the one sentence that matters.
  function verdict(result, kind) {
    const { status, data } = result;
    if (result.failed) return { text: navigator.onLine === false ? TEXTS.offline : TEXTS.unreachable, tone: 'bad' };
    if (status === 200 && !result.json) return { text: TEXTS.notJson, tone: 'bad' };
    if (status === 200) {
      if (kind === 'service') {
        const routes = data && Array.isArray(data.routes) ? data.routes.length : 0;
        return { text: `${TEXTS.healthy} · build ${data && data.build ? data.build : '?'} · ${routes}টি রুট`, tone: routes ? 'ok' : 'warn' };
      }
      if (kind === 'comments') {
        const n = data && Array.isArray(data.comments) ? data.comments.length : 0;
        return { text: `${TEXTS.healthy} · এই লেখায় ${n}টি অনুমোদিত মন্তব্য`, tone: 'ok' };
      }
      const rows = data && (Array.isArray(data.comments) ? data.comments
        : Array.isArray(data.questions) ? data.questions
        : Array.isArray(data.submissions) ? data.submissions : null);
      const n = rows ? rows.length : null;
      return { text: n === 0 ? TEXTS.emptyTable : TEXTS.rows(n), tone: n ? 'ok' : 'warn' };
    }
    if (status === 401) return { text: TEXTS.wrongPassword, tone: 'bad' };
    if (status === 403) return { text: TEXTS.blocked, tone: 'bad' };
    if (status === 404) return { text: TEXTS.oldDeployment, tone: 'bad' };
    if (status === 429) return { text: TEXTS.limited, tone: 'warn' };
    if (status === 503) return { text: TEXTS.unbound, tone: 'bad' };
    const code = data && data.error ? ` (${data.error})` : '';
    return { text: `HTTP ${status}${code}`, tone: 'bad' };
  }

  async function run() {
    const pw = password();
    // The panel appears as a summary the owner can open; it stays closed so a
    // healthy sign-in shows the review list first, not a wall of probe rows.
    box.hidden = false;
    bodyEl.replaceChildren();
    bodyEl.appendChild(line('সার্ভিস', BASE.replace('https://', ''), ''));
    bodyEl.appendChild(line('পরীক্ষা', TEXTS.running, ''));

    const service = await call('/version', { method: 'GET' });
    const comments = await call(`/comments?article=${SAMPLE_ARTICLE}`, { method: 'GET' });
    const review = pw
      ? await call('/admin/comments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Dawahx-Token': encodeURIComponent(pw) },
          body: JSON.stringify({ password: pw, action: 'list', status: 'pending' }),
        })
      : null;
    // Reader questions live in their own database; a missing binding here is
    // invisible from the comments route, so it gets its own probe.
    const questionsReview = pw
      ? await call('/admin/questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Dawahx-Token': encodeURIComponent(pw) },
          body: JSON.stringify({ password: pw, action: 'list', status: 'pending' }),
        })
      : null;

    bodyEl.replaceChildren();
    bodyEl.appendChild(line('Cloudflare Worker', verdict(service, 'service').text, verdict(service, 'service').tone));
    bodyEl.appendChild(line('মন্তব্য রুট (/comments)', verdict(comments, 'comments').text, verdict(comments, 'comments').tone));
    if (review) {
      const v = verdict(review, 'review');
      bodyEl.appendChild(line('পর্যালোচনা রুট (admin)', v.text, v.tone));
    } else {
      bodyEl.appendChild(line('পর্যালোচনা রুট (admin)', TEXTS.needPassword + ' — ' + TEXTS.noToken, 'warn'));
    }
    if (questionsReview) {
      const v = verdict(questionsReview, 'review');
      bodyEl.appendChild(line('প্রশ্ন রুট (questions)', v.text, v.tone));
    } else {
      bodyEl.appendChild(line('প্রশ্ন রুট (questions)', TEXTS.needPassword + ' — ' + TEXTS.noToken, 'warn'));
    }

    // The one conclusion that saves the most time. Order matters: an HTML
    // answer means the request never reached this Worker, so it must be
    // reported before any allow-list theory.
    const stale = service.status === 404 || (service.status === 200 && !service.json);
    if (stale) {
      bodyEl.appendChild(line('মূল সমস্যা', 'এই ঠিকানায় নতুন Worker চলছে না — হয় পুরোনো সংস্করণ ডিপ্লয় হয়ে আছে, নয় ঠিকানাটি ভুল। নতুন ডিপ্লয় না হওয়া পর্যন্ত মন্তব্য জমা হবে না।', 'bad'));
    } else if (service.status === 403 || comments.status === 403) {
      bodyEl.appendChild(line('মূল সমস্যা', 'Worker এই পাতার ঠিকানাকে অনুমোদন করছে না। Cloudflare-এ ALLOWED_ORIGINS-এ সাইটের ঠিকানা যোগ করুন; এটিই মন্তব্য জমা না হওয়ার কারণ।', 'bad'));
    } else if (comments.status === 503 || (questionsReview && questionsReview.status === 503)) {
      bodyEl.appendChild(line('মূল সমস্যা', 'D1 ডাটাবেস যুক্ত নেই, তাই লেখা সংরক্ষণ করা যাচ্ছে না। Settings → Bindings-এ COMMENTS, WRITINGS ও QUESTIONS যোগ করুন।', 'bad'));
    } else if (review && review.status === 401) {
      bodyEl.appendChild(line('মূল সমস্যা', 'সংযোগ ঠিক, কিন্তু পাসওয়ার্ড মিলছে না। ADMIN_PASSWORD সঠিকভাবে সেট হয়েছে কিনা দেখুন।', 'bad'));
    } else if (review && review.status === 200 && review.data && Array.isArray(review.data.comments) && review.data.comments.length === 0) {
      bodyEl.appendChild(line('অবস্থা', 'সংযোগ ও ডাটাবেস ঠিক, কিন্তু কোনো অপেক্ষমাণ মন্তব্য নেই। মন্তব্যটি এই ঠিকানা থেকে জমা পড়েনি — আবার পাঠিয়ে দেখুন।', 'warn'));
    } else if (review && review.status === 200) {
      bodyEl.appendChild(line('অবস্থা', 'সব ঠিক আছে। অপেক্ষমাণ মন্তব্য উপরে দেখানো হয়েছে।', 'ok'));
    }
  }

  // Opening the panel runs the probes; the gate runs them on every attempt so a
  // repaired deployment shows up on the next try without a reload.
  box.addEventListener('toggle', () => { if (box.open && !box.dataset.ran) { box.dataset.ran = '1'; run(); } });
  runBtn?.addEventListener('click', event => { event.preventDefault(); run(); });
  gate.addEventListener('submit', () => { window.setTimeout(run, 400); });
})();
