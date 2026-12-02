/* Reader comments under an article.
 *
 * The comment list and the form are drawn only after the section scrolls into
 * view, so an article page pays nothing until a reader actually reaches it.
 * Everything a reader writes is inserted with textContent: a comment can never
 * become markup. Approved comments only; moderation happens in admin.html.
 */
(() => {
  'use strict';
  const KEY = /^[a-f0-9]{14}$/;
  const section = document.getElementById('comments');
  if (!section) return;
  // The key is read every time it is needed, never once at load: on the reader
  // page app.js fills data-article only after the article has been rendered,
  // and a section without a key must still swallow the form submit instead of
  // letting the browser reload the page and throw the reader's text away.
  const articleKey = () => (section.getAttribute('data-article') || '').trim().toLowerCase();
  const article = articleKey();

  const endpoint = 'https://dawahx-assistant.www-mdrazu55555.workers.dev/comments';
  const listEl = section.querySelector('[data-comments-list]');
  const statusEl = section.querySelector('[data-comments-status]');
  const form = section.querySelector('form');
  const nameEl = form?.querySelector('[name="name"]');
  const bodyEl = form?.querySelector('[name="body"]');
  const honeyEl = form?.querySelector('[name="website"]');
  const counterEl = section.querySelector('[data-comments-count]');
  const submitBtn = form?.querySelector('button[type="submit"]');

  const TEXTS = {
    loading: 'মন্তব্য লোড হচ্ছে…',
    none: 'এখনো কোনো অনুমোদিত মন্তব্য নেই। আপনার মতামত প্রথম হতে পারে।',
    failed: 'মন্তব্য লোড করা যায়নি। পরে আবার চেষ্টা করুন।',
    offline: 'ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না।',
    sent: 'ধন্যবাদ। আপনার মন্তব্য পর্যালোচনার পর প্রকাশ করা হবে।',
    empty: 'মন্তব্যটি লিখুন।',
    short: 'কমপক্ষে ২ অক্ষর লিখুন।',
    tooLong: 'মন্তব্যটি খুব বড় হয়ে গেছে (সর্বোচ্চ ১২০০ অক্ষর)।',
    limited: 'একটু পরেই আবার চেষ্টা করুন।',
    unavailable: 'মন্তব্য জমা নেওয়া যাচ্ছে না। পরে আবার চেষ্টা করুন।',
    notDeployed: 'সার্ভার এখনো নতুন সংস্করণে আপডেট হয়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।',
    noArticle: 'লেখাটি শনাক্ত করা যায়নি। পাতা রিফ্রেশ করে আবার চেষ্টা করুন।',
    guest: 'অতিথি',
  };

  const timeFormat = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
  function when(seconds) {
    const at = Number(seconds) * 1000;
    return Number.isFinite(at) && at > 0 ? timeFormat.format(new Date(at)) : '';
  }

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  function say(text, tone) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.dataset.tone = tone || '';
    // Re-run the entrance so a repeated message still reads as new.
    if (text && !reduceMotion) {
      statusEl.classList.remove('is-fresh');
      void statusEl.offsetWidth;
      statusEl.classList.add('is-fresh');
    }
  }

  function render(comments) {
    if (!listEl) return;
    listEl.replaceChildren();
    if (counterEl) counterEl.textContent = comments.length ? `(${comments.length})` : '';
    if (!comments.length) {
      const empty = document.createElement('p');
      empty.className = 'comment-empty';
      empty.textContent = TEXTS.none;
      empty.dataset.empty = '1';
      listEl.appendChild(empty);
      return;
    }
    for (const item of comments) {
      const wrap = document.createElement('article');
      wrap.className = 'comment';
      const head = document.createElement('p');
      head.className = 'comment-head';
      const who = document.createElement('b');
      who.textContent = item.name || TEXTS.guest;
      head.appendChild(who);
      const stamp = when(item.created_at);
      if (stamp) {
        const time = document.createElement('time');
        time.dateTime = new Date(Number(item.created_at) * 1000).toISOString();
        time.textContent = ' · ' + stamp;
        head.appendChild(time);
      }
      const text = document.createElement('p');
      text.className = 'comment-body';
      // Plain text only, with the line breaks the reader typed.
      text.style.whiteSpace = 'pre-wrap';
      text.textContent = item.body;
      wrap.append(head, text);
      listEl.appendChild(wrap);
    }
  }

  // `quiet` refreshes the list without touching the status line, so a refresh
  // after sending a comment cannot wipe out the thank-you message.
  async function load({ quiet = false } = {}) {
    // The key must be read here, not captured at load time: on the reader page
    // it is filled in after this file runs. The old line used a variable that no
    // longer existed, so every page threw a ReferenceError and the existing
    // approved comments never appeared.
    const key = articleKey();
    if (!KEY.test(key)) return null;
    if (!quiet) say(TEXTS.loading, 'info');
    try {
      const res = await fetch(`${endpoint}?article=${encodeURIComponent(key)}`, { method: 'GET', mode: 'cors', credentials: 'omit' });
      if (!res.ok) throw Error('http');
      const data = await res.json();
      const comments = Array.isArray(data.comments) ? data.comments.slice(0, 100) : [];
      render(comments);
      if (!quiet) say('', '');
      return comments;
    } catch (_) {
      if (!quiet) say(navigator.onLine === false ? TEXTS.offline : TEXTS.failed, 'error');
      if (listEl) listEl.replaceChildren();
      return null;
    }
  }

  if (bodyEl) {
    const max = Number(bodyEl.getAttribute('maxlength')) || 1200;
    bodyEl.addEventListener('input', () => {
      if (counterEl) return; // the count shows approved comments, not characters
      const left = max - bodyEl.value.length;
      bodyEl.setAttribute('aria-invalid', left < 0 ? 'true' : 'false');
    });
  }

  form?.addEventListener('submit', async event => {
    // Always stop the native submit: without this a page with no key yet would
    // reload and silently drop the comment, which looks like "nothing sent".
    event.preventDefault();
    if (!bodyEl) return;
    const key = articleKey();
    if (!KEY.test(key)) return say(TEXTS.noArticle, 'error');
    const text = bodyEl.value.trim();
    if (!text) return say(TEXTS.empty, 'error');
    if (text.length < 2) return say(TEXTS.short, 'error');
    if (text.length > 1200) return say(TEXTS.tooLong, 'error');
    if (submitBtn) { submitBtn.disabled = true; submitBtn.dataset.busy = ''; }
    say('পাঠানো হচ্ছে…', 'info');
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ article: key, name: nameEl?.value || '', body: text, website: honeyEl?.value || '' }),
      });
      if (res.status === 429) return say(TEXTS.limited, 'error');
      if (res.status === 404) return say(TEXTS.notDeployed, 'error');
      if (!res.ok) return say(TEXTS.unavailable, 'error');
      form.reset();
      say(TEXTS.sent, 'ok');
      // Refresh the thread quietly: an approved comment appears as soon as the
      // owner approves it, and the thank-you message stays on screen.
      load({ quiet: true });
    } catch (_) {
      say(navigator.onLine === false ? TEXTS.offline : TEXTS.unavailable, 'error');
    } finally {
      if (submitBtn) { submitBtn.disabled = false; delete submitBtn.dataset.busy; }
    }
  });

  // Only load when the reader gets near the section and the article is known.
  // The reader page sets data-article after its own render, which can happen
  // after this script runs, so wait for the attribute instead of giving up.
  let started = false;
  const start = () => {
    if (started) return;
    const key = articleKey();
    if (!KEY.test(key)) return false;
    started = true;
    load();
    return true;
  };
  const observe = () => {
    if (start()) return;
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting) && start()) observer.disconnect();
      }, { rootMargin: '600px 0px' });
      observer.observe(section);
    }
    // Waiting for the key: app.js sets it on the same section once the article
    // is drawn. A MutationObserver is the only way to see that reliably.
    if (!started && 'MutationObserver' in window) {
      const watcher = new MutationObserver(() => { if (start()) watcher.disconnect(); });
      watcher.observe(section, { attributes: true, attributeFilter: ['data-article'] });
    }
  };
  observe();
})();
