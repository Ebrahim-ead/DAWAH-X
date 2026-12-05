/* «পরামর্শ» — the page a footer button opens (`suggest.html`).
 *
 * Any reader may use it: no account, no password, no permission. Two things it
 * accepts, in the reader's own words — an idea that would make the site better,
 * and a problem found on it (a link that goes nowhere, a page that will not open,
 * a wrong number). Nothing typed here is ever shown back on the site: the Worker
 * stores the row for the owner's console only, and this file never draws a list.
 *
 * Everything the reader writes leaves as `textContent`/JSON and is never parsed
 * as markup, and every answer from the Worker is turned into one plain sentence
 * through TEXTS — no server string is printed as-is.
 */
(() => {
  'use strict';
  // The markup carries the hook on the <form> itself; a page that ever wraps it
  // in a div keeps working, because the form is found either way.
  const found = document.querySelector('[data-suggest]');
  if (!found) return;
  const form = found.tagName === 'FORM' ? found : (found.querySelector('form') || found);
  const section = found;

  const nameEl = form.querySelector('[name="name"]');
  const kindEl = form.querySelector('[name="kind"]');
  const bodyEl = form.querySelector('[name="body"]');
  const honeyEl = form.querySelector('[name="website"]');
  const statusEl = form.querySelector('[data-suggest-status]') || section.querySelector('[data-suggest-status]');
  const countEl = form.querySelector('[data-suggest-count]') || section.querySelector('[data-suggest-count]');
  const sendBtn = form.querySelector('[data-suggest-send]') || form.querySelector('button[type="submit"]');

  // Same origin the reader pages already talk to (comments.js, app.js).
  const ENDPOINT = 'https://dawahx-assistant.www-mdrazu55555.workers.dev/suggestions';

  const TEXTS = {
    empty: 'পরামর্শটি লিখুন।',
    short: 'কমপক্ষে ৫ অক্ষর লিখুন, যাতে বোঝা যায় কী পরিবর্তন দরকার।',
    tooLong: 'লেখাটি খুব বড় হয়ে গেছে (সর্বোচ্চ ১২০০ অক্ষর)।',
    sending: 'পাঠানো হচ্ছে…',
    sent: 'ধন্যবাদ — আপনার পরামর্শ পৌঁছেছে। পরিচালক নিজে সবগুলো পড়েন।',
    duplicate: 'এটি আগেই পাঠানো হয়েছে — আবার পাঠানোর দরকার নেই।',
    limited: 'এক মিনিটে অনেকবার পাঠানো হয়েছে। একটু পরে আবার চেষ্টা করুন।',
    spam: 'লেখাটি পাঠানো যায়নি — অনুগ্রহ করে সাধারণ ভাষায় লিখুন, লিংক কম দিন।',
    offline: 'ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না। সংযোগ ফিরলে আবার পাঠান।',
    failed: 'পরামর্শ পাঠানো যায়নি। একবার আবার চেষ্টা করুন।',
    notReady: 'সার্ভার এখনো নতুন সংস্করণে আপডেট হয়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।',
    again: 'আরেকটি পরামর্শ লিখুন',
  };

  function say(text, tone) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.dataset.tone = tone || '';
    // Re-run the entrance so a repeated message still reads as new; a browser
    // without the animation simply shows the text.
    if (text) {
      statusEl.classList.remove('is-fresh');
      void statusEl.offsetWidth;
      statusEl.classList.add('is-fresh');
    }
  }

  // The browser's own length rule and the Worker's are the same number; this only
  // catches the obvious cases early so the reader is not left waiting for a reply.
  const MIN = 5;
  const MAX = 1200;
  const bn = (n) => new Intl.NumberFormat('bn-BD').format(n);

  function paintCount() {
    if (!countEl || !bodyEl) return;
    const used = [...bodyEl.value].length;
    countEl.textContent = bn(used) + ' / ' + bn(MAX);
    // The same sentence the counter would say if it were a warning, so a full
    // box is visible before the press, not after it.
    countEl.dataset.state = used > MAX ? 'over' : used > MAX - 60 ? 'near' : '';
  }
  if (bodyEl) {
    bodyEl.addEventListener('input', paintCount);
    paintCount();
  }

  // After a successful send the form steps aside and says so, with one button back
  // to it. A second suggestion from the same reader is fine — but the box they
  // just emptied should not look like it silently swallowed their words.
  function afterSend(message, tone) {
    say(message, tone);
    if (!sendBtn) return;
    sendBtn.textContent = TEXTS.again;
    sendBtn.dataset.again = 'yes';
  }

  sendBtn?.addEventListener('click', () => {
    if (sendBtn.dataset.again !== 'yes') return;
    delete sendBtn.dataset.again;
    sendBtn.textContent = 'পরামর্শ পাঠান';
    say('', '');
    bodyEl?.focus();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    // A bot filling the hidden field gets the success line and nothing is sent —
    // the same pretence the comment route uses, so it learns nothing.
    if (honeyEl && honeyEl.value.trim()) {
      afterSend(TEXTS.sent, 'ok');
      return;
    }
    const body = (bodyEl?.value || '').trim();
    if (!body) return say(TEXTS.empty, 'error');
    if ([...body].length < MIN) return say(TEXTS.short, 'error');
    if ([...body].length > MAX) return say(TEXTS.tooLong, 'error');

    if (sendBtn) sendBtn.disabled = true;
    say(TEXTS.sending, 'info');
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: (nameEl?.value || '').trim(),
          kind: (kindEl?.value || ''),
          body,
          // Always empty from a person; the field is hidden above.
          website: '',
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 200 && payload && payload.saved === true) {
        afterSend(payload.duplicate ? TEXTS.duplicate : TEXTS.sent, 'ok');
        if (bodyEl) bodyEl.value = '';
        if (nameEl) nameEl.value = '';
        paintCount();
        return;
      }
      if (response.status === 429) return say(TEXTS.limited, 'error');
      if (response.status === 400 && payload && payload.error === 'too_short') return say(TEXTS.short, 'error');
      if (response.status === 400 && payload && payload.error === 'rejected_text') return say(TEXTS.spam, 'error');
      if (response.status === 404) return say(TEXTS.notReady, 'error');
      return say(TEXTS.failed, 'error');
    } catch (_) {
      return say(navigator.onLine === false ? TEXTS.offline : TEXTS.failed, 'error');
    } finally {
      // The button comes back either way: a refusal must leave it pressable, and
      // the «আরেকটি পরামর্শ লিখুন» state is a label, not a disabled control.
      if (sendBtn) sendBtn.disabled = false;
    }
  });
})();
