/* Submit an article: validate locally, send once, tell the reader what happens
 * next. The Worker re-validates everything; this file only spares the reader a
 * round trip for an empty or too-short text.
 */
(() => {
  'use strict';
  const form = document.getElementById('submit-form');
  if (!form) return;
  const endpoint = 'https://dawahx-assistant.www-mdrazu55555.workers.dev/submit-writing';
  const nameEl = form.querySelector('#sw-name');
  const emailEl = form.querySelector('#sw-email');
  const titleEl = form.querySelector('#sw-title');
  const sectionEl = form.querySelector('#sw-section');
  const bodyEl = form.querySelector('#sw-body');
  const ownEl = form.querySelector('#sw-own');
  const honeyEl = form.querySelector('#sw-website');
  const submitBtn = document.getElementById('sw-submit');
  const statusEl = form.querySelector('[data-submit-status]');
  const countEl = form.querySelector('[data-submit-count]');
  const progressEl = form.querySelector('[data-submit-progress]');
  const MIN = 500, MAX = 20000;

  const TEXTS = {
    name: 'আপনার নাম লিখুন।',
    title: 'লেখার একটি শিরোনাম দিন।',
    short: `লেখাটি কমপক্ষে ${MIN} অক্ষরের হতে হবে।`,
    long: `লেখাটি সর্বোচ্চ ${MAX} অক্ষরের হতে পারে।`,
    consent: 'লেখাটি নিজের—এই নিশ্চয়নটি টিক দিন।',
    email: 'ইমেইলের ঠিকানাটি ঠিক আছে কিনা দেখুন।',
    sending: 'পাঠানো হচ্ছে…',
    saved: 'ধন্যবাদ! আপনার লেখাটি জমা হয়েছে। পর্যালোচনার পর ভালো মনে হলে ওয়েবসাইটে যুক্ত করা হবে।',
    limited: 'একটু পরেই আবার চেষ্টা করুন—এই মিনিটে ইতিমধ্যে একটি লেখা জমা পড়েছে।',
    offline: 'ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। লেখাটি কপি করে রাখুন, তারপর আবার চেষ্টা করুন।',
    failed: 'লেখাটি জমা নেওয়া যায়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।',
  };

  function say(text, tone) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.dataset.tone = tone || '';
    // Re-trigger the small entrance so a repeated message still feels new.
    if (text && !reduceMotion) {
      statusEl.classList.remove('is-fresh');
      void statusEl.offsetWidth;
      statusEl.classList.add('is-fresh');
    }
    if (tone === 'error' && !reduceMotion) {
      form.classList.remove('is-error');
      void form.offsetWidth;
      form.classList.add('is-error');
      window.setTimeout(() => form.classList.remove('is-error'), 700);
    }
  }

  // The counter and the little progress bar both glide to their new value
  // instead of jumping, so the reader sees how close the text is to the
  // minimum length. Numbers are still plain text (toLocaleString only).
  const bn = new Intl.NumberFormat('bn-BD');
  let shownChars = 0;
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  const easeOut = t => 1 - Math.pow(1 - t, 3);

  function updateCount() {
    if (!countEl || !bodyEl) return;
    const used = bodyEl.value.length;
    countEl.dataset.tone = used > 0 && used < MIN ? 'low' : used >= MIN ? 'ok' : '';
    const paint = value => {
      countEl.textContent = `${bn.format(Math.round(value))} / ${bn.format(MAX)} অক্ষর`;
    };
    const from = shownChars;
    shownChars = used;
    if (!progressEl) progressEl.style.setProperty('--read-progress', Math.min(1, used / MIN).toFixed(3));
    countEl.setAttribute('aria-label', `${bn.format(used)} অক্ষর লেখা হয়েছে, সর্বনিম্ন ${bn.format(MIN)}, সর্বোচ্চ ${bn.format(MAX)}`);
    if (reduceMotion || from === used) return paint(used);
    const started = performance.now();
    const run = now => {
      const t = Math.min(1, (now - started) / 260);
      paint(from + (used - from) * easeOut(t));
      if (t < 1 && shownChars === used) requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
  }
  bodyEl?.addEventListener('input', updateCount);
  updateCount();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const name = nameEl?.value.trim() || '';
    const email = emailEl?.value.trim() || '';
    const title = titleEl?.value.trim() || '';
    const body = bodyEl?.value.trim() || '';
    if (name.length < 2) return say(TEXTS.name, 'error');
    if (title.length < 4) return say(TEXTS.title, 'error');
    if (email && !/^[^\s@]{1,64}@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) return say(TEXTS.email, 'error');
    if (body.length < MIN) return say(TEXTS.short, 'error');
    if (body.length > MAX) return say(TEXTS.long, 'error');
    if (!ownEl?.checked) return say(TEXTS.consent, 'error');

    if (submitBtn) { submitBtn.disabled = true; submitBtn.dataset.busy = ''; }
    form.setAttribute('aria-busy', 'true');
    say(TEXTS.sending, 'info');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, email, title, body, own: true,
          section: sectionEl?.value || 'ইসলামিক',
          website: honeyEl?.value || '',
        }),
      });
      if (res.status === 429) return say(TEXTS.limited, 'error');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.error === 'body_too_short') return say(TEXTS.short, 'error');
        if (data.error === 'invalid_email') return say(TEXTS.email, 'error');
        if (data.error === 'consent_required') return say(TEXTS.consent, 'error');
        return say(TEXTS.failed, 'error');
      }
      form.reset();
      updateCount();
      say(TEXTS.saved, 'ok');
      statusEl?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (_) {
      say(navigator.onLine === false ? TEXTS.offline : TEXTS.failed, 'error');
    } finally {
      if (submitBtn) { submitBtn.disabled = false; delete submitBtn.dataset.busy; }
      form.removeAttribute('aria-busy');
    }
  });
})();
