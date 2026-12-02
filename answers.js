/* Public answer list: the questions the owner has actually answered and
 * approved. It reads the Worker's /questions route, which never returns the
 * asker's e-mail or phone number.
 *
 * Two places use this file:
 *   - ask.html   -> shows the few newest answers only (data-limit="5")
 *   - answers.html -> the full list with a filter box (data-limit="60")
 *
 * Everything is inserted with textContent, so a question can never become
 * markup. If the Worker is unreachable the section hides itself instead of
 * showing a broken box; it caches the last good list in localStorage so a
 * returning reader still sees answers while offline.
 */
(() => {
  'use strict';
  const BASE = 'https://dawahx-assistant.www-mdrazu55555.workers.dev';
  const CACHE = 'dawahx-answers-v1';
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
      countEl.textContent = answers.length
        ? (query ? `${shown.length} / ${answers.length}টি প্রশ্নোত্তর` : `${answers.length}টি প্রশ্নোত্তর`)
        : '';
    }
  }

  function adopt(questions, source) {
    answers = questions.slice(0, limit).map(item => ({
      id: Number(item.id) || 0,
      name: String(item.name || ''),
      topic: String(item.topic || ''),
      question: String(item.question || ''),
      answer: String(item.answer || ''),
      answered_at: Number(item.answered_at) || 0,
    })).filter(item => item.question && item.answer);
    render();
    if (source === 'cache') say('সংরক্ষিত তালিকা দেখানো হচ্ছে; নতুন প্রশ্নোত্তর যোগ হলে আবার চেষ্টা করুন।');
    else say('');
  }

  async function load() {
    const cached = readCache();
    if (cached) adopt(cached, 'cache');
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
      writeCache(questions);
      adopt(questions, 'live');
    } catch (_) {
      if (!cached) {
        // Fail quiet: an outage must not leave an empty grey box on the page.
        root.hidden = true;
        say('');
      }
    }
  }

  if (filterEl) filterEl.addEventListener('input', render);
  load();
})();
