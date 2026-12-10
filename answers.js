/* Public answer list: the questions the owner has actually answered and
 * approved. It reads the Worker's /questions route, which never returns the
 * asker's e-mail or phone number.
 *
 * Two places use this file:
 *   - ask.html   -> shows the few newest answers only (data-limit="5")
 *   - answers.html -> the full list with a filter box (data-limit="60" per page)
 *
 * The list is paged: the Worker answers `more` and `next_before`, and «আরও দেখুন»
 * asks for the next page. Before this, the 61st approved answer pushed the oldest
 * one off the site for good — the row stayed in the database and no reader could
 * reach it. The filter box searches everything that has been loaded so far, and
 * says so.
 *
 * Everything is inserted with textContent, so a question can never become
 * markup. If the Worker is unreachable the section hides itself instead of
 * showing a broken box; it caches the last good list in localStorage so a
 * returning reader still sees answers while offline.
 */
(() => {
  'use strict';
  const BASE = 'https://dawahx-assistant.www-mdrazu55555.workers.dev';
  const CACHE = 'dawahx-answers-v2';
  const CACHE_MS = 6 * 60 * 60 * 1000;

  const root = document.querySelector('[data-answers]');
  if (!root) return;
  const limit = Math.max(1, Math.min(60, Number(root.dataset.limit) || 20));
  // ask.html keeps the section hidden until there is at least one published
  // answer, so a reader never meets an empty box above the footer.
  const hideEmpty = 'hideEmpty' in root.dataset;
  const listEl = root.querySelector('[data-answers-list]');
  const statusEl = root.querySelector('[data-answers-status]');
  const filterEl = root.querySelector('[data-answers-filter]');
  const countEl = root.querySelector('[data-answers-count]');
  if (!listEl) return;

  // «আরও দেখুন» lives after the list, in the section; it is created here so the
  // markup of every page that hosts this file stays as it is.
  let moreBtn = root.querySelector('[data-answers-more]');
  if (!moreBtn) {
    moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'answers-more';
    moreBtn.dataset.answersMore = '';
    moreBtn.textContent = 'আরও প্রশ্নোত্তর দেখুন';
    moreBtn.hidden = true;
    moreBtn.addEventListener('click', loadMore);
    listEl.parentNode.insertBefore(moreBtn, listEl.nextSibling);
  }

  const timeFormat = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' });
  const when = seconds => {
    const at = Number(seconds) * 1000;
    return Number.isFinite(at) && at > 0 ? timeFormat.format(new Date(at)) : '';
  };

  const say = text => {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.hidden = !text;
  };

  function readCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE) || 'null');
      if (!raw || !Array.isArray(raw.questions) || !Number.isFinite(raw.saved)) return null;
      if (Date.now() - raw.saved > CACHE_MS) return null;
      return raw.questions;
    } catch (_) {
      return null;
    }
  }

  function writeCache(questions) {
    try {
      localStorage.setItem(CACHE, JSON.stringify({ saved: Date.now(), questions }));
    } catch (_) { /* storage blocked: the live fetch is enough */ }
  }

  // Bengali text is compared after folding the variation selectors and the two
  // codepoints that are commonly written both ways (য়/য়, ড়/ড়), so a search for
  // «নামাজ» still finds «নামায»-style spellings of the same word.
  const fold = value => String(value || '')
    .normalize('NFC')
    .replace(/[\u09bc\u09c7\u09be\u200c\u200d]/g, '')
    .toLowerCase();

  let answers = [];
  // Everything loaded so far, so a filter can search across pages, and the cursor
  // for the next page. `loading` keeps a double press from asking twice.
  const paging = { more: false, before: 0, loading: false };

  function render() {
    const query = fold(filterEl ? filterEl.value.trim() : '');
    const shown = answers.filter(item => !query
      || fold(item.question).includes(query)
      || fold(item.answer).includes(query)
      || fold(item.topic).includes(query)
      || fold(item.name).includes(query));

    listEl.replaceChildren();
    if (hideEmpty) root.hidden = answers.length === 0;
    if (!shown.length) {
      const empty = document.createElement('p');
      empty.className = 'answers-empty';
      empty.textContent = answers.length
        ? 'এই শব্দে কোনো প্রশ্নোত্তর পাওয়া যায়নি। অন্য শব্দ দিয়ে খুঁজুন।'
        : 'এখনো কোনো অনুমোদিত প্রশ্নোত্তর প্রকাশিত হয়নি।';
      listEl.appendChild(empty);
    }

    for (const item of shown) {
      const card = document.createElement('article');
      card.className = 'answer-card';

      const head = document.createElement('div');
      head.className = 'answer-head';
      const q = document.createElement('h2');
      q.className = 'answer-q';
      q.textContent = item.question;
      head.appendChild(q);

      const meta = document.createElement('p');
      meta.className = 'answer-meta';
      // The asker's name is shown because they agreed to it by asking in public;
      // the e-mail or phone they gave is never rendered here.
      meta.textContent = [item.name ? 'প্রশ্নকারী: ' + item.name : '', item.topic, when(item.answered_at)]
        .filter(Boolean).join(' · ');

      const a = document.createElement('div');
      a.className = 'answer-a';
      // Plain text with real paragraph breaks; each answered line is a node,
      // so a question can never become markup.
      for (const para of String(item.answer || '').split(/\n{2,}/)) {
        if (!para.trim()) continue;
        const p = document.createElement('p');
        p.textContent = para.trim();
        a.appendChild(p);
      }

      card.append(head, meta, a);
      listEl.appendChild(card);
    }

    if (countEl) {
      // «লোড করা ৬০টি» is honest: the filter can only search what has arrived, and
      // the button under the list brings the rest.
      countEl.textContent = answers.length
        ? (query
          ? `${shown.length} / ${answers.length}টি প্রশ্নোত্তর`
          : `${answers.length}টি প্রশ্নোত্তর` + (paging.more ? ' (আরও আছে)' : ''))
        : '';
    }
  }

  const shape = item => ({
    id: Number(item.id) || 0,
    name: String(item.name || ''),
    topic: String(item.topic || ''),
    question: String(item.question || ''),
    answer: String(item.answer || ''),
    answered_at: Number(item.answered_at) || 0,
  });

  function adopt(questions, source, append) {
    const rows = (Array.isArray(questions) ? questions : [])
      .map(shape)
      .filter(item => item.question && item.answer);
    if (append) {
      // A page after the first: never a duplicate, even if a row was published
      // between the two requests.
      const seen = new Set(answers.map(item => item.id));
      answers = answers.concat(rows.filter(item => !seen.has(item.id)));
    } else {
      answers = rows.slice(0, limit);
    }
    render();
    if (source === 'cache') say('সংরক্ষিত তালিকা দেখানো হচ্ছে; নতুন প্রশ্নোত্তর যোগ হলে আবার চেষ্টা করুন।');
    else say('');
  }

  // «আরও দেখুন» — one more page, asked with the cursor the Worker returned.
  async function loadMore() {
    if (paging.loading || !paging.more) return;
    paging.loading = true;
    if (moreBtn) { moreBtn.disabled = true; moreBtn.textContent = 'আনা হচ্ছে…'; }
    try {
      const res = await fetch(BASE + '/questions?limit=' + limit + '&before=' + encodeURIComponent(paging.before), {
        method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
      });
      if (!res.ok) throw Error('unavailable');
      const data = await res.json();
      paging.more = data.more === true;
      paging.before = Number(data.next_before) || 0;
      adopt(data.questions, 'live', true);
      writeCache(answers);
    } catch (_) {
      say('আরও প্রশ্নোত্তর আনা যায়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন।');
    } finally {
      paging.loading = false;
      if (moreBtn) { moreBtn.disabled = false; moreBtn.textContent = 'আরও প্রশ্নোত্তর দেখুন'; }
      paintMore();
    }
  }

  // The button only exists when the Worker said there is more; a reader never
  // presses a button that cannot do anything.
  function paintMore() {
    if (!moreBtn) return;
    moreBtn.hidden = !paging.more;
  }

  async function load() {
    const cached = readCache();
    if (cached) adopt(cached, 'cache');
    // A cached page has no cursor of its own: the button waits for the live answer.
    try {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 15000) : 0;
      let res;
      try {
        res = await fetch(BASE + '/questions', {
          method: 'GET',
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          signal: controller ? controller.signal : undefined,
        });
      } finally {
        if (timer) clearTimeout(timer);
      }
      if (!res.ok) throw Error('unavailable');
      const data = await res.json();
      const questions = Array.isArray(data.questions) ? data.questions : [];
      // An older Worker answered a bare array with no paging fields: then there is
      // one page and no button, exactly as before.
      paging.more = data.more === true;
      paging.before = Number(data.next_before) || 0;
      writeCache(questions);
      adopt(questions, 'live');
      paintMore();
    } catch (_) {
      if (cached) return;   /* the cached answers are already on screen */
      /* Two different surfaces share this script. On the home page a widget
         that cannot load stays silent — the page around it is still whole.
         On answers.html the list *is* the page, so hiding it left a heading
         over nothing and no way to tell "still loading" from "broken". There
         the outage names itself and offers a retry. */
      if (hideEmpty) { root.hidden = true; say(''); return; }
      say('এখন প্রশ্নোত্তর লোড করা যাচ্ছে না — ইন্টারনেট দেখে আবার চেষ্টা করুন।');
      if (statusEl && !statusEl.querySelector('[data-answers-retry]')) {
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'answers-more';
        retry.dataset.answersRetry = '';
        retry.textContent = 'আবার চেষ্টা করুন';
        retry.addEventListener('click', () => {
          say('আনা হচ্ছে…');
          load();
        });
        statusEl.append(' ', retry);
      }
    }
  }

  if (filterEl) filterEl.addEventListener('input', render);
  load();
})();
