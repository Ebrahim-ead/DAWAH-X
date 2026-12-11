/* Owner review page: approve or reject reader comments, read submitted
 * articles. The password is kept in memory only and is sent to the Worker,
 * which compares it against a secret; nothing here can publish an article on
 * its own. Every user-written string is rendered with textContent.
 */
(() => {
  'use strict';
  const BASE = 'https://dawahx-assistant.www-mdrazu55555.workers.dev';
  const gate = document.getElementById('admin-gate');
  const passwordEl = document.getElementById('admin-password');
  const enterBtn = document.getElementById('admin-enter');
  const panel = document.getElementById('admin-panel');
  const listEl = document.getElementById('admin-list');
  const filtersEl = document.getElementById('admin-filters');
  // The console is one page now: the rail and the tab strip switch both the
  // review section (data-mode) and the whole panel view (data-manage).
  const tabs = [...document.querySelectorAll('[data-mode]')];
  const viewButtons = [...document.querySelectorAll('[data-manage]')];
  const gateStatus = gate?.querySelector('[data-admin-status]');
  const messageEl = document.querySelector('[data-admin-message]');
  const modeButtons = [...document.querySelectorAll('.ad-link[data-mode], .ad-link[data-manage]')];
  const signOut = document.getElementById('admin-signout');

  let password = '';
  // The header bell adds these three numbers up; keeping them here means the
  // total never has to be read back out of Bengali-digit text.
  // «own» counts drafts even though it has no review list of its own, because the
  // bell and the daily strip count the same four things.
  const pendingTotals = { comments: NaN, questions: NaN, writings: NaN, own: NaN };
  let mode = 'comments';
  let status = 'pending';

  // `all` and `archive` are not stored statuses: they are saved queries over the
  // same rows, for the two questions the owner actually asks — «what is in here at
  // all» and «what did I turn away». The Worker maps them; nothing is written.
  const FILTERS = {
    comments: [['pending', 'অনুমোদনের অপেক্ষায়'], ['approved', 'অনুমোদিত'], ['rejected', 'বাতিল'],
      ['archive', 'সংগ্রহ'], ['all', 'সব']],
    questions: [['pending', 'উত্তরের অপেক্ষায়'], ['approved', 'প্রকাশিত'], ['rejected', 'বাতিল'],
      ['archive', 'সংগ্রহ'], ['all', 'সব']],
    writings: [['pending', 'নতুন জমা'], ['accepted', 'গৃহীত'], ['rejected', 'বাতিল'],
      ['archive', 'সংগ্রহ'], ['all', 'সব']],
    own: [['published', 'প্রকাশিত'], ['draft', 'খসড়া'], ['archived', 'সংরক্ষিত']],
    // «ব্যর্থ প্রশ্ন» and «পরামর্শ» are queues with their own controls, not
    // filters of the review list; the empty row says so and keeps renderFilters
    // honest.
    failed: [],
    suggestions: [],
  };

  const timeFormat = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
  const when = seconds => {
    const at = Number(seconds) * 1000;
    return Number.isFinite(at) && at > 0 ? timeFormat.format(new Date(at)) : '';
  };

  // Every status line in the console goes through here, so this is the one place
  // that can add the truth the browser already knows: with no connection, «আবার
  // চেষ্টা করুন» is advice that cannot work, and the owner would press it five
  // times before guessing why. `navigator.onLine` is a hint, not a promise (a
  // connected machine can still be offline), so it only ever adds a sentence and
  // never replaces the one the failing request wrote.
  const OFFLINE = 'ইন্টারনেট সংযোগ নেই বলে মনে হচ্ছে — সংযোগ ফিরলে আবার চেষ্টা করুন।';

  function say(target, text, tone) {
    if (!target) return;
    // `typeof` because the page is not always a browser (a test, an old webview),
    // and a missing `navigator` must cost the sentence, not the message.
    if (text && tone === 'error' && typeof navigator !== 'undefined' && navigator.onLine === false) {
      // `includes` keeps a sentence that already says so from being said twice.
      if (!text.includes('ইন্টারনেট সংযোগ নেই')) text = text + ' ' + OFFLINE;
    }
    target.textContent = text || '';
    target.dataset.tone = tone || '';
    // Re-run the entrance animation so a repeated message still reads as new.
    if (text) {
      target.classList.remove('is-fresh');
      void target.offsetWidth;
      target.classList.add('is-fresh');
    }
  }

  // The secret the Worker refused is worthless from here on: drop it, close the
  // page and say so. Every failing request ends here, in one place, so no path
  // can leave the console half-open.
  function closeOn401() {
    password = '';
    window.DawahxAdminSession?.clear();
    document.documentElement?.setAttribute('data-admin-auth', 'out');
    document.body.classList.remove('admin-unlocked');
    announce('dawahx:locked');
    shakeGate();
    say(gateStatus, 'পাসওয়ার্ড ঠিক নয়। আবার দিন।', 'error');
    if (ownEditor) ownEditor.hidden = true;
    setOwnButtons(true);
  }

  // A wrong password shakes the gate once; the motion is purely decorative.
  // The field also gets a visible red edge and aria-invalid, so the message is
  // not the only thing that says "wrong" — and typing clears both again.
  function markGateError() {
    if (!gate) return;
    gate.classList.add('is-error');
    passwordEl?.setAttribute('aria-invalid', 'true');
    window.setTimeout(() => {
      gate.classList.remove('is-error');
      passwordEl?.removeAttribute('aria-invalid');
    }, 1400);
  }
  function shakeGate() {
    if (!gate) return;
    markGateError();
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  }
  passwordEl?.addEventListener('input', () => {
    gate?.classList.remove('is-error');
    passwordEl.removeAttribute('aria-invalid');
  });

  // One lane for the whole console (admin-queue.js): at most four requests in
  // flight, and a 429 waits out the Worker's window instead of becoming «অনেকবার
  // চেষ্টা হয়েছে». The message under the list says what is happening meanwhile.
  const bnDigits = (n) => new Intl.NumberFormat('bn-BD').format(Number(n) || 0);
  async function call(path, payload) {
    const res = await window.DawahxQueue.send(BASE + path, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      // The same secret travels twice: once as the body field the route checks,
      // and once as the token that lets the request past the Origin gate. That
      // way an allow-list problem cannot lock the owner out of their own review
      // page, while a reader still cannot reach it.
      // A header is a byte string, so a Bengali password must be encoded; the
      // Worker decodes it before comparing digests.
      headers: { 'Content-Type': 'application/json', ...(password ? { 'X-Dawahx-Token': encodeURIComponent(password) } : {}) },
      body: JSON.stringify({ password, ...payload }),
    }, {
      onWait: (seconds) => say(messageEl, 'সার্ভার একটু অপেক্ষা করতে বলেছে — ' + bnDigits(seconds) + ' সেকেন্ড পরে আবার চেষ্টা হচ্ছে…', 'info'),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw Object.assign(Error('incorrect'), { code: 'incorrect' });
    if (res.status === 429) throw Object.assign(Error('rate_limit'), { code: 'rate_limit' });
    if (!res.ok) throw Object.assign(Error('failed'), { code: data.error || 'failed' });
    window.DawahxAdminSession?.touch();
    return data;
  }

  // --- one press, many changes ----------------------------------------------
  // Twenty comments approved one by one used to be twenty requests against a ten
  // a minute limiter, which is a 429 halfway through a queue. The Worker now takes
  // the whole list in one request (`/owner/actions` `batch`) and runs each item
  // through the route that owns it, so the rules are the same and the limiter is
  // paid once. This is the only place the console writes in bulk.
  const BATCH_MAX = 20;

  async function runBatch(items, options) {
    const list = Array.isArray(items) ? items : [];
    if (!list.length) return { done: 0, failed: 0, results: [] };
    const onProgress = options && options.onProgress;
    const chunks = [];
    for (let i = 0; i < list.length; i += BATCH_MAX) chunks.push(list.slice(i, i + BATCH_MAX));
    let done = 0;
    const results = [];
    for (const chunk of chunks) {
      let answer;
      try {
        answer = await call('/owner/actions', { action: 'batch', actions: chunk });
      } catch (error) {
        // An older Worker has no such route; the caller falls back to one press at
        // a time rather than pretending the batch happened.
        if (error && (error.code === 'failed' || error.code === 'invalid_action' || error.code === 'unavailable')) {
          throw Object.assign(error, { batchUnsupported: true });
        }
        throw error;
      }
      const got = Array.isArray(answer && answer.results) ? answer.results : [];
      results.push(...got);
      done += got.filter((one) => one && one.ok).length;
      if (typeof onProgress === 'function') onProgress(done, list.length);
    }
    return { done, failed: list.length - done, results };
  }

  // One change through the same door as a batch: it is the press the owner just
  // made, on the route that owns it, and it is written to the change log on the
  // way. Anything the batch route does not know falls back to the route itself.
  async function writeOne(kind, payload) {
    const item = Object.assign({ kind }, payload);
    try {
      const answer = await call('/owner/actions', { action: 'single', item });
      if (answer && answer.ok) return answer;
      throw Object.assign(Error('refused'), { code: (answer && answer.error) || 'failed' });
    } catch (error) {
      if (error.code === 'incorrect') throw error;
      // No `/owner/actions` on this Worker: the old way still works.
      const path = kind === 'comments' ? '/admin/comments'
        : kind === 'questions' ? '/admin/questions'
        : kind === 'writings' ? '/admin/writings' : '/admin/own';
      return call(path, payload);
    }
  }

  // The whole dashboard from one request, with an honest fallback.
  //
  // `/owner/dashboard` is the fast path: one password check and one answer for
  // comments, questions, writings and the owner's articles. A Worker deployed
  // before that route answers 404 (the origin gate lets it through because the
  // token header is valid), and then the four older lists are asked instead —
  // slowly, but never wrong. `single` tells the caller which happened so the
  // counts are not asked for a second time.
  async function openDashboard(filters) {
    // `filters` names the status each section should show. The route answers all
    // three lists plus the pending counts, so a filter click is still one request
    // and the daily strip stays true while the owner works through the queue.
    const ask = {};
    if (filters) {
      for (const key of ['comments', 'questions', 'writings']) {
        if (typeof filters[key] === 'string' && filters[key]) ask[key] = filters[key];
      }
      // The footer's «পরামর্শ» section asks for one status of its own queue.
      if (typeof filters.suggestions === 'string' && filters.suggestions) ask.suggestions = filters.suggestions;
      // `before_<section>` is the cursor of the last row on screen, for the
      // «আরও দেখুন» page. Only a real timestamp is passed on; zero means the
      // first page, which is what the route shows when the key is absent.
      for (const key of ['comments', 'questions', 'writings']) {
        const cursor = Number(filters['before_' + key]);
        if (Number.isFinite(cursor) && cursor > 0) ask['before_' + key] = cursor;
      }
    }
    // «লগইন লগ»: the browser-side probe travels with every dashboard call. A
    // success writes nothing to the log — only a wrong password does — but the
    // probe has to be here for the wrong-password request that goes through this
    // same door.
    ask.hit = securityProbe();
    try {
      const data = await call('/owner/dashboard', ask);
      return {
        single: true,
        comments: Array.isArray(data.comments) ? data.comments : [],
        questions: Array.isArray(data.questions) ? data.questions : [],
        writings: Array.isArray(data.submissions) ? data.submissions : [],
        counts: {
          // The answer's own `counts` object is passed through whole: the strip
          // needs `pending` (and the age of the oldest question) which live inside
          // it, and rebuilding the object here dropped them.
          comments: Array.isArray(data.comments) ? data.comments.length : 0,
          questions: Number(data.counts && data.counts.questions) || 0,
          writings: Number(data.counts && data.counts.writings) || 0,
          drafts: Number(data.counts && data.counts.drafts) || 0,
          ...(data.counts && typeof data.counts === 'object' ? { pending: data.counts.pending, published: data.counts.published } : {}),
        },
        own: Array.isArray(data.articles)
          ? { articles: data.articles, events: Array.isArray(data.events) ? data.events : [] }
          : null,
        // The cursors the «আরও দেখুন» button needs. Passed through untouched:
        // which lists have another page is the Worker's fact, not a guess here.
        paging: data.paging && typeof data.paging === 'object' ? data.paging : null,
        // The change log, the week's counts and the unsubscribe list ride on the
        // same answer; an older Worker sends none of them and the panels stay
        // empty rather than wrong.
        log: Array.isArray(data.log) ? data.log : [],
        week: Array.isArray(data.week) ? data.week : [],
        unsubscribed: Array.isArray(data.unsubscribed) ? data.unsubscribed : [],
        // The footer's suggestion queue rides the same answer, so the rail badge can
        // be true the moment the console opens. An older Worker sends nothing and
        // the badge stays empty rather than showing a zero it cannot prove.
        suggestions: Array.isArray(data.suggestions) ? data.suggestions : null,
        suggestion_counts: data.suggestion_counts && typeof data.suggestion_counts === 'object' ? data.suggestion_counts : null,
      };
    } catch (error) {
      // A refused password is the owner's business; everything else (an old
      // Worker, a route that has not been deployed) falls back to the lists.
      if (error.code === 'incorrect') throw error;
      // The fallback asks each section for the status the caller wanted, not
      // always `pending`, or a filter click on an old Worker would look broken.
      const want = (key) => (filters && filters[key]) || 'pending';
      const [comments, questions, writings] = await Promise.all([
        call('/admin/comments', { action: 'list', status: want('comments') }),
        call('/admin/questions', { action: 'list', status: want('questions') }),
        call('/admin/writings', { action: 'list', status: want('writings') }),
      ]);
      return {
        single: false,
        comments: Array.isArray(comments.comments) ? comments.comments : [],
        questions: Array.isArray(questions.questions) ? questions.questions : [],
        writings: Array.isArray(writings.submissions) ? writings.submissions : [],
        counts: {
          comments: Array.isArray(comments.comments) ? comments.comments.length : 0,
          questions: Array.isArray(questions.questions) ? questions.questions.length : 0,
          writings: Array.isArray(writings.submissions) ? writings.submissions.length : 0,
          drafts: NaN,
        },
        own: null,
        // An old Worker has no cursor; the button stays hidden.
        paging: null,
        suggestions: null,
        suggestion_counts: null,
      };
    }
  }

  // Recent activity is the newest rows of whichever lists have been loaded —
  // real submissions, never a made-up feed. Labels are fixed strings, so the
  // only reader-written text is plain textContent.
  const TONE = { comments: 'green', questions: 'blue', writings: 'purple' };
  const recent = [];

  function noteRecent(mode, items) {
    for (const item of items.slice(0, 4)) {
      recent.push({
        mode,
        key: mode + ':' + item.id,
        at: Number(item.created_at) || 0,
        title: String(item.name || item.title || item.question || '').slice(0, 90) || 'নতুন জমা',
      });
    }
    const seen = new Set();
    const newest = recent
      .sort((a, b) => b.at - a.at)
      .filter(entry => (seen.has(entry.key) ? false : seen.add(entry.key)))
      .slice(0, 6);
    const list = document.querySelector('[data-admin-activity]');
    const empty = document.querySelector('[data-admin-activity-empty]');
    if (!list) return;
    list.replaceChildren();
    for (const entry of newest) {
      const row = document.createElement('li');
      if (TONE[entry.mode]) row.dataset.tone = TONE[entry.mode];
      const body = document.createElement('span');
      body.textContent = entry.title;
      const whenText = document.createElement('small');
      whenText.textContent = (entry.mode === 'comments' ? 'মন্তব্য' : entry.mode === 'questions' ? 'প্রশ্ন' : 'লেখা') + (entry.at ? ' · ' + when(entry.at) : '');
      body.appendChild(whenText);
      row.appendChild(body);
      list.appendChild(row);
    }
    if (empty) empty.hidden = newest.length > 0;
  }

  // The two halves of this one page tell each other what happened with a small
  // custom event. A browser (or a test harness) without CustomEvent simply
  // skips the notification; nothing breaks.
  function announce(name, detail) {
    try {
      if (typeof CustomEvent !== 'function' || typeof document.dispatchEvent !== 'function') return;
      document.dispatchEvent(new CustomEvent(name, detail ? { detail } : undefined));
    } catch (_) {}
  }

  // The Worker stores statuses in English; every row shows them in Bengali.
  const STATUS_LABEL = {
    pending: 'অপেক্ষমাণ', approved: 'অনুমোদিত', rejected: 'বাতিল',
    accepted: 'গৃহীত', draft: 'খসড়া', published: 'প্রকাশিত', archived: 'সংরক্ষিত',
  };
  const statusLabel = (value) => STATUS_LABEL[value] || 'অপেক্ষমাণ';

  // The rail and the count cards both mirror state that only this script knows:
  // which section is open, and how many rows each pending list returned. They
  // hold the same data-* hooks, so one write updates every copy.
  function setCount(name, value) {
    // A shortcut row shows the same number twice: a big count and a small badge.
    for (const el of document.querySelectorAll('[data-count-slot="' + name + '"]')) {
      el.textContent = Number.isFinite(value) ? new Intl.NumberFormat('bn-BD').format(value) : '—';
    }
    for (const el of document.querySelectorAll('[data-admin-count="' + name + '"]')) {
      el.textContent = Number.isFinite(value) ? new Intl.NumberFormat('bn-BD').format(value) : '—';
      // The rail badge stays empty until a real number arrives, so it never
      // reads as a lone minus sign.
      if (el.classList.contains('ad-badge') && !Number.isFinite(value)) el.textContent = '';
    }
    if (name in pendingTotals) pendingTotals[name] = Number.isFinite(value) ? value : NaN;
    syncPending();
  }

  // The bell in the top bar answers "is anything waiting for me?" from the same
  // three numbers the rail badges show — no extra request.
  function syncPending() {
    const bell = document.getElementById('admin-bell');
    if (!bell) return;
    const badge = bell.querySelector('[data-admin-count="pending"]');
    const total = Object.values(pendingTotals).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
    if (badge) {
      badge.textContent = total ? new Intl.NumberFormat('bn-BD').format(total) : '';
      badge.hidden = !total;
    }
    bell.setAttribute('aria-label', total ? total + 'টি কাজ অপেক্ষমাণ' : 'অপেক্ষমাণ কাজ নেই');
  }

  function syncSections() {
    // One section at a time. A rail entry and a tab both name it with data-mode
    // or data-manage, and both are pressed only while that section is open.
    for (const button of [...modeButtons, ...tabs, ...viewButtons]) {
      const name = button.dataset.mode || button.dataset.manage;
      button.setAttribute('aria-pressed', name === mode ? 'true' : 'false');
    }
    // With one page there is one rail, so a section that is open must leave
    // exactly one entry lit: clear the rail links that only point at the site.
    for (const link of document.querySelectorAll('.ad-link[aria-current="page"]')) {
      link.removeAttribute('aria-current');
    }
    // The shortcut rows borrow the rail's indicator, so they get the same state.
    for (const button of document.querySelectorAll('.ad-shortcut[data-manage]')) {
      button.setAttribute('aria-pressed', button.dataset.manage === mode ? 'true' : 'false');
    }
  }

  // The drawer is admin-cms.js's (it also closes it whenever a section opens).
  const setRail = (open) => window.DawahxRail?.setRail(open);

  function renderFilters() {
    if (!filtersEl) return;
    filtersEl.replaceChildren();
    for (const [value, label] of FILTERS[mode]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.dataset.status = value;
      button.setAttribute('aria-pressed', value === status ? 'true' : 'false');
      button.addEventListener('click', () => {
        // Pressing the tab that is already on screen asks for nothing: the rows
        // under it are already that list, and a needless request is a needless
        // token from a limiter the owner shares with everything else he does.
        const same = value === status;
        status = value;
        renderFilters();
        // The owner's own articles are already in memory; filtering them must
        // not spend an admin request or a rate-limit token.
        if (mode === 'own') renderOwnList();
        else if (!same) load();
      });
      filtersEl.appendChild(button);
    }
  }

  function card(title, meta, text, actions, options) {
    const wrap = document.createElement('article');
    wrap.className = 'admin-card';
    wrap.classList.add('is-fresh');
    const opts = options || {};
    if (opts.id) wrap.dataset.reviewId = String(opts.id);
    // Focusable by script only (-1), never a tab stop of its own: j/k move the
    // focus here, and a real browser cannot focus an <article> without this.
    wrap.tabIndex = -1;
    const head = document.createElement('h3');
    head.textContent = title;
    if (opts.pick) {
      // A checkbox, not a click target: the card holds buttons of its own and a
      // second meaning for a click would fight them.
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'admin-pick';
      box.dataset.pickId = String(opts.id);
      box.setAttribute('aria-label', '«' + title + '» বেছে নিন');
      // prepend() is newer than the double in tests; insertBefore is the same act
      // with an older name, and the card is built either way.
      if (typeof head.prepend === 'function') head.prepend(box);
      else if (typeof head.insertBefore === 'function') head.insertBefore(box, head.firstChild || null);
      else if (typeof head.append === 'function') head.append(box);
      else head.appendChild(box);
    }
    const info = document.createElement('p');
    info.className = 'admin-meta';
    info.textContent = meta;
    // A comment belongs to an article, and the article is a public page with its
    // own address. Handing that address to the card keeps the row's text honest
    // (still one text node) and opens the page in a new tab, so the review list is
    // not lost.
    if (opts.link && opts.link.href) {
      const open = document.createElement('a');
      open.className = 'admin-meta-link';
      open.href = opts.link.href;
      open.target = '_blank';
      open.rel = 'noopener';
      open.textContent = opts.link.label;
      info.appendChild(document.createTextNode(' · '));
      info.appendChild(open);
    }
    const body = document.createElement('p');
    body.className = 'admin-text';
    body.textContent = text;
    const row = document.createElement('div');
    row.className = 'admin-actions';
    for (const action of actions) {
      if (!action) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = action.label;
      if (action.className) button.className = action.className;
      // `warn` is the second half of a two-step press: the button arms itself
      // instead of a browser dialog asking the same question every time.
      if (action.warn) button.dataset.warn = action.warn;
      button.addEventListener('click', () => {
        if (action.confirm) confirmOnce(button, action.confirm, action.run);
        else action.run();
      });
      row.appendChild(button);
    }
    wrap.append(head, info, body, row);
    return wrap;
  }

  // --- copy -----------------------------------------------------------------
  // «কপি করুন» appears where the owner needs the text somewhere else: a reader's
  // reply address, or an accepted article on its way to tools/manual/. The
  // clipboard API needs a secure page and a live user gesture; when it is missing
  // the text is still selected and the line says what to press, instead of
  // pretending the copy happened.
  async function copyText(text, target) {
    const value = String(text || '');
    if (!value.trim()) return false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
        say(target, 'কপি হয়েছে।', 'ok');
        return true;
      }
    } catch (_) {}
    try {
      const area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand && document.execCommand('copy');
      area.remove();
      say(target, ok ? 'কপি হয়েছে।' : 'কপি করা যায়নি — লেখাটি নিজে বেছে নিন।', ok ? 'ok' : 'error');
      return !!ok;
    } catch (_) {
      say(target, 'কপি করা যায়নি — লেখাটি নিজে বেছে নিন।', 'error');
      return false;
    }
  }

  // --- «আরও ১০০» -------------------------------------------------------------
  // One hundred rows used to be the whole console: a three-hundred-question queue
  // kept its oldest «pending» work out of reach. Each section now remembers the
  // cursor of the last row on screen and asks for the next page with it. The pages
  // are appended — a filter, a search and the checkboxes all keep working — and the
  // button only exists while the Worker says there is more.
  const pages = {
    comments: { more: false, before: 0, loading: false },
    questions: { more: false, before: 0, loading: false },
    writings: { more: false, before: 0, loading: false },
  };

  // One button for the list on screen; it names what it will bring from which
  // section, so a «আরও দেখুন» under the questions is about the questions.
  const SECTION_WORDS = { comments: 'মন্তব্য', questions: 'প্রশ্ন', writings: 'জমা লেখা' };

  function paintMore(section) {
    const button = document.querySelector('[data-admin-more]');
    if (!button) return;
    const state = pages[section] || {};
    // The own-article list is not paged (the editor keeps every article in one
    // answer), so its button never appears.
    button.hidden = !state.more;
    button.dataset.adminMore = section || '';
    button.textContent = state.loading
      ? 'আনা হচ্ছে…'
      : 'আরও ' + (SECTION_WORDS[section] || 'লাইন') + ' দেখুন';
    button.disabled = Boolean(state.loading);
  }

  function rememberPaging(dashboard) {
    const paging = dashboard && dashboard.paging;
    if (!paging) return;
    for (const key of ['comments', 'questions', 'writings']) {
      if (!paging[key]) continue;
      pages[key].more = paging[key].more === true;
      pages[key].before = Number(paging[key].before) || 0;
    }
  }

  async function loadMore(section) {
    const state = pages[section];
    if (!state || state.loading || !state.more) return;
    state.loading = true;
    paintMore(section);
    try {
      const ask = {};
      ask[section] = status;         // the filter on screen, not «pending»
      ask['before_' + section] = state.before;
      const dashboard = await openDashboard(ask);
      const rows = section === 'comments' ? dashboard.comments
        : section === 'questions' ? dashboard.questions : dashboard.writings;
      // Appended, never re-rendered: what is on screen (a ticked checkbox, a
      // half-typed answer) must survive the press.
      const list = section === 'comments' ? latest.comments
        : section === 'questions' ? latest.questions : latest.writings;
      const seen = new Set(list.map((row) => row.id));
      for (const row of rows || []) if (!seen.has(row.id)) list.push(row);
      if (section === 'comments') renderComments(latest.comments);
      else if (section === 'questions') renderQuestions(latest.questions);
      else renderWritings(latest.writings);
      remember('own', latest.own);
      // Only this section's cursor moves; the others were not asked for.
      const paging = dashboard.paging && dashboard.paging[section];
      if (paging) {
        state.more = paging.more === true;
        state.before = Number(paging.before) || 0;
      } else {
        state.more = false;
      }
      if (dashboard.counts) {
        lastCounts = dashboard.counts;
        paintToday(lastCounts);
      }
      say(messageEl, state.more ? 'আরও ' + bnDigits(rows.length) + 'টি এসেছে।' : 'সব দেখানো হয়েছে।', 'ok');
    } catch (error) {
      if (error.code === 'incorrect') { closeOn401(); return; }
      say(messageEl, error.code === 'rate_limit'
        ? 'সার্ভার এক মিনিটে অনেক অনুরোধ পেয়েছে — এক মিনিটের মতো অপেক্ষা করে আবার চাপুন।'
        : 'আরও আনা যায়নি — আবার চেষ্টা করুন।', 'error');
    } finally {
      state.loading = false;
      paintMore(section);
    }
  }

  document.querySelector('[data-admin-more]')?.addEventListener('click', (event) => {
    loadMore(event.currentTarget.dataset.adminMore);
  });

  // --- the site's own rows, for the search box -------------------------------
  // A text or a video is something the owner cites in an answer, so the search box
  // should find it. Both lists are already published files; they are read once, on
  // the first search, and only their newest hundred rows are kept — an answer is
  // almost always about something recent, and holding 24,207 rows to find one would
  // cost more memory than it saves clicks.
  const siteRows = { texts: [], videos: [], loaded: false, busy: false };
  const SITE_ROW_MAX = 100;

  async function loadSiteRows() {
    if (siteRows.loaded || siteRows.busy) return;
    siteRows.busy = true;
    try {
      const res = await fetch('recent-data.json', { cache: 'no-cache' });
      const data = res.ok ? await res.json().catch(() => null) : null;
      const texts = Array.isArray(data && data.texts) ? data.texts : [];
      const videos = Array.isArray(data && data.videos) ? data.videos : [];
      siteRows.texts = texts.slice(0, SITE_ROW_MAX).map((row) => ({
        href: 'read.html?k=' + encodeURIComponent(row.k) + '&from=' + encodeURIComponent(row.s || ''),
        title: String(row.t || ''),
        kind: row.s === 'fm' ? 'ফতোয়া' : row.s === 'iz' ? 'প্রশ্নোত্তর' : '',
      }));
      siteRows.videos = videos.slice(0, SITE_ROW_MAX).map((row) => ({
        href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(row.id),
        title: String(row.t || ''),
        channel: String(row.c || ''),
      }));
    } catch (_) {
      // No file, no site rows: the search still covers everything the Worker sent.
    } finally {
      siteRows.loaded = true;
      siteRows.busy = false;
      reindex();
    }
  }

  // --- is the site up to date ------------------------------------------------
  // Publishing an article from this panel is instant; the *index* files
  // (content-index.json, the sitemaps, the feed) are built by a script that runs
  // after a push. So the panel can honestly compare two instants it already has —
  // when the index was built, and when anything in the console was last changed —
  // and say which is newer. It never guesses a build time.
  const built = { at: 0, loaded: false };

  async function loadBuiltStamp() {
    if (built.loaded) return built.at;
    built.loaded = true;
    try {
      const res = await fetch('content-index.json', { cache: 'no-cache' });
      if (!res.ok) return 0;
      const data = await res.json().catch(() => null);
      const at = data && data.generated ? Date.parse(data.generated) : 0;
      built.at = Number.isFinite(at) ? at : 0;
      // The same instant fills the «সূচি হালনাগাদ» line under the day panel —
      // one file read, so the two can never disagree.
      const stamp = document.querySelector('[data-cms-stamp]');
      if (stamp) stamp.textContent = built.at ? when(built.at / 1000) : '—';
    } catch (_) {
      built.at = 0;
    }
    paintBuildState();
    return built.at;
  }

  // The newest instant the console itself knows about: a question answered, a
  // comment decided, an article saved. Each is a real timestamp from the Worker.
  function lastChangeAt() {
    // Safe on an empty or missing list: a section that has never been opened is
    // simply not part of «when did anything change».
    const from = (rows) => (Array.isArray(rows) ? rows : [])
      .reduce((max, row) => Math.max(max, Number(row.answered_at || row.updated_at || row.created_at) || 0), 0);
    const newest = Math.max(from(latest.questions), from(latest.comments), from(latest.writings), from(latest.own));
    const events = Array.isArray(own.events) ? own.events.reduce((max, event) => Math.max(max, Number(event.at) || 0), 0) : 0;
    return Math.max(newest, events) * 1000;
  }

  function paintBuildState() {
    const box = document.querySelector('[data-admin-build]');
    if (!box) return;
    const changed = lastChangeAt();
    box.replaceChildren();
    const line = document.createElement('span');
    line.className = 'ad-build-state';
    if (!built.at) {
      line.dataset.tone = 'warn';
      line.textContent = 'সাইটের সূচি কখন বানানো হয়েছে জানা যায়নি (content-index.json আসেনি)।';
      box.appendChild(line);
      return;
    }
    if (!changed) {
      line.dataset.tone = 'ok';
      line.textContent = 'সাইটের সূচি বানানো হয়েছে ' + when(built.at / 1000) + ' — এর পরে কিছু বদলায়নি।';
      box.appendChild(line);
      return;
    }
    // A minute of slack: the index and a change can land inside the same minute.
    const stale = changed > built.at + 60000;
    line.dataset.tone = stale ? 'warn' : 'ok';
    line.textContent = stale
      ? 'এর পরে কিছু বদলেছে — সাইট বানাতে হবে (শেষ সূচি ' + when(built.at / 1000) + ')'
      : 'সাইটের সূচি বানানো হয়েছে ' + when(built.at / 1000) + ' — এখন পর্যন্ত হালনাগাদ।';
    box.appendChild(line);
  }

  // «৩ দিন অপেক্ষমাণ» — whole days since a question arrived, counted in Bengali.
  // Nothing is shown under a day: an hour old is not «পুরোনো».
  function waitedDays(at) {
    const seconds = Number(at) || 0;
    if (!seconds) return 0;
    return Math.floor((Date.now() / 1000 - seconds) / 86400);
  }

  // --- undo -----------------------------------------------------------------
  // A decision on a reader's message is one click, and one wrong click used to be
  // final. The last change is remembered for a few seconds with the status it had
  // before, and a «ফিরিয়ে আনুন» button puts it back. Only the newest change is
  // held: a queue of undos is a queue of confusion.
  const undo = { at: 0, run: null, label: '' };
  // Five seconds, as promised: long enough to notice a wrong click, short enough
  // that the line is gone before it becomes furniture.
  const UNDO_MS = 5000;

  function offerUndo(label, run) {
    undo.at = Date.now();
    undo.run = run;
    undo.label = label;
    renderUndo();
    window.setTimeout(() => {
      if (Date.now() - undo.at >= UNDO_MS) { undo.run = null; renderUndo(); }
    }, UNDO_MS + 200);
  }

  function renderUndo() {
    const box = document.querySelector('[data-admin-undo]');
    if (!box) return;
    const live = typeof undo.run === 'function' && Date.now() - undo.at < UNDO_MS;
    box.hidden = !live;
    if (!live) { box.replaceChildren(); return; }
    box.replaceChildren();
    const text = document.createElement('span');
    text.textContent = undo.label;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'admin-undo-btn';
    button.textContent = 'ফিরিয়ে আনুন';
    button.addEventListener('click', async () => {
      const run = undo.run;
      undo.run = null;
      renderUndo();
      if (typeof run === 'function') await run();
    });
    box.append(text, button);
  }

  // The daily strip is only useful if it follows the work. Each decision already
  // re-lists its section; the counts are refreshed by the same one-call route when
  // the tab becomes visible again, which costs nothing while the owner is working.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && password && lastCounts) refreshToday();
  });

  // `closeOn401()` drops the secret; the strip must not keep showing yesterday's
  // numbers under a locked page.
  document.addEventListener('dawahx:locked', () => { lastCounts = null; });

  // The connection coming back is the moment «আবার চেষ্টা করুন» becomes true, so
  // the console says so itself and re-reads the list that failed, once.
  window.addEventListener('online', async () => {
    if (!password) return;
    say(messageEl, 'সংযোগ ফিরেছে — তালিকা আবার পড়া হচ্ছে…', 'info');
    // Said after the reload, because load() clears the line when it succeeds and a
    // «সংযোগ ফিরেছে» that vanished in the same second reads as if nothing happened.
    try { await load(); } finally {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) say(messageEl, 'সংযোগ ফিরেছে — তালিকা আবার পড়া হয়েছে।', 'ok');
    }
  });
  window.addEventListener('offline', () => {
    if (!password) return;
    say(messageEl, 'ইন্টারনেট সংযোগ বিচ্ছিন্ন হয়েছে — যা লেখা হয়েছে তা এই ট্যাবে রক্ষিত আছে।', 'info');
  });

  async function refreshToday() {
    try {
      const dashboard = await openDashboard();
      if (!dashboard || dashboard.single === undefined) return;
      lastCounts = dashboard.counts;
      paintDayHead();
      paintToday(lastCounts);
      paintProgress();
      paintWeek();
    } catch (_) {}
  }

  async function setComment(id, next, before) {
    say(messageEl, 'সংরক্ষণ হচ্ছে…', 'info');
    try {
      await writeOne('comments', { action: 'set', id, status: next });
      say(messageEl, 'সংরক্ষণ হয়েছে।', 'ok');
      if (before && before !== next) {
        offerUndo(next === 'approved' ? 'মন্তব্যটি অনুমোদিত হলো' : 'মন্তব্যটি বাতিল হলো',
          () => setComment(id, before));
      }
      load();
    } catch (error) {
      say(messageEl, consoleErrorText(error.code), 'error');
    }
  }

  // The card's own button asked first (two presses), so this runs straight away.
  async function deleteComment(id) {
    say(messageEl, 'মুছে ফেলা হচ্ছে…', 'info');
    try {
      await writeOne('comments', { action: 'delete', id });
      say(messageEl, 'মুছে ফেলা হয়েছে।', 'ok');
      load();
    } catch (_) {
      say(messageEl, 'মুছে ফেলা যায়নি।', 'error');
    }
  }

  async function setWriting(id, next, note, before) {
    say(messageEl, 'সংরক্ষণ হচ্ছে…', 'info');
    try {
      await writeOne('writings', { action: 'set', id, status: next, note: note || '' });
      say(messageEl, next === 'accepted' ? 'গৃহীত হিসেবে চিহ্নিত। প্রকাশ করতে tools/manual/ দিয়ে আমদানি করুন।' : 'সংরক্ষণ হয়েছে।', 'ok');
      if (before && before !== next) offerUndo('লেখাটির সিদ্ধান্ত বদলেছে', () => setWriting(id, before, '', next));
      load();
    } catch (_) {
      say(messageEl, 'সংরক্ষণ করা যায়নি।', 'error');
    }
  }

  // The archive's empty state is its own sentence: «কিছু নেই» in a list of
  // refusals reads like an error, so it says what it is.
  function archiveNote(what) {
    return 'সংগ্রহে কিছু নেই — ' + what + ' বাতিল করা হলে সেগুলো এখানে জমা থাকবে, এবং এক চাপে ফিরিয়ে আনা যাবে।';
  }

  function renderComments(comments) {
    listEl.replaceChildren();
    setCount('visible', comments.length);
    setCount('comments', comments.length);
    noteRecent('comments', comments);
    if (!comments.length) {
      const empty = document.createElement('p');
      empty.className = 'admin-empty';
      empty.textContent = status === 'archive'
        ? archiveNote('মন্তব্য')
        : 'এই অবস্থায় কোনো মন্তব্য নেই।';
      listEl.appendChild(empty);
      return;
    }
    for (const item of comments) {
      // Which page the comment sits on. A reader's key is a text key or a page
      // name; only the two public shapes are turned into a link, so a stored value
      // can never become an arbitrary address.
      const key = String(item.article || item.page || '');
      const where = /^[0-9a-f]{10,16}$/.test(key) ? { href: 'read.html?k=' + encodeURIComponent(key), label: 'যে লেখায় — খুলুন' }
        : /^[a-z0-9-]{2,40}$/i.test(key) ? { href: encodeURIComponent(key) + '.html', label: 'যে পাতায় — খুলুন' } : null;
      const meta = `${where ? key : (key || 'সাইটের পাতা')} · ${item.name || 'অতিথি'} · ${when(item.created_at)} · ${statusLabel(item.status)}`;
      listEl.appendChild(card(item.name || 'অতিথি', meta, item.body, [
        item.status !== 'approved' ? { label: 'অনুমোদন করুন', className: 'ok', run: () => setComment(item.id, 'approved', item.status) } : null,
        // «সংগ্রহ» holds what was turned away. It is one press to bring it back —
        // the row was never deleted, only decided, so this is a status change.
        item.status === 'rejected' ? { label: 'ফিরিয়ে আনুন', className: 'ok', run: () => setComment(item.id, 'approved', 'rejected') } : null,
        item.status !== 'rejected' ? { label: 'বাতিল করুন', className: 'no', run: () => setComment(item.id, 'rejected', item.status) } : null,
        { label: 'মুছুন', run: () => deleteComment(item.id), confirm: 'নিশ্চিত? আবার চাপুন' },
      ], { id: item.id, pick: true, link: where }));
    }
  }

  // An accepted writing has to become a page, and the old way was: copy the text
  // out, open tools/manual/, write a header by hand, run a script. That header is
  // strict (it needs a source address that is already a card on the site), so a
  // reader's own words usually could not go through it at all.
  //
  // The editor can publish a piece directly, so the button hands the writing to it
  // instead: title, a first sentence as the introduction, the body, and the reader's
  // own address in the source field if they gave one. Nothing is published by this
  // press — it lands in the editor as an unsaved draft, and «প্রকাশ করুন» is still
  // the owner's decision.
  function writingToEditor(item) {
    if (!ownEditor) return;
    const body = String(item.body || '').replace(/\r/g, '').trim();
    // A fresh article, so an unrelated one is not overwritten by accident.
    if (ownDirty() && !window.confirm('এডিটরে যে লেখাটি এখন আছে তা মুছে যাবে। জমা লেখাটি সেখানে নিয়ে যাবেন?')) return;
    loadOwnIntoEditor(null);
    if (ownTitleInput) ownTitleInput.value = String(item.title || '').trim() || 'জমা পড়া লেখা';
    if (ownKindInput) ownKindInput.value = String(item.section || '').trim() || 'পাঠকের লেখা';
    // The introduction is the first sentence, trimmed — a real sentence from the
    // writing, never a sentence written by this file.
    const firstLine = body.split(/\n/).map((line) => line.trim()).find(Boolean) || '';
    const sentence = (firstLine.match(/^[^।.!?]{20,140}[।.!?]/) || [firstLine.slice(0, 140)])[0];
    if (ownExcerptInput) ownExcerptInput.value = sentence;
    if (ownSourceInput) ownSourceInput.value = /^https?:\/\//i.test(String(item.source || '')) ? String(item.source).trim() : '';
    if (ownBody) ownBody.value = body;
    refreshOwnPreview();
    // The tab's draft keeps it even if the page is closed before publishing.
    window.DawahxDraft?.write({ title: ownTitleInput ? ownTitleInput.value : '', body, id: 0 });
    // The editor lives in the «own» section; showing the panel is not enough, the
    // section has to load too (goToSection does both).
    goToSection('own');
    ownTitleInput?.focus();
    say(messageEl, 'জমা লেখাটি এডিটরে আছে — পড়ে ঠিক করে «প্রকাশ করুন» চাপুন।', 'ok');
  }

  function renderWritings(items) {
    listEl.replaceChildren();
    setCount('visible', items.length);
    setCount('writings', items.length);
    noteRecent('writings', items);
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'admin-empty';
      empty.textContent = 'এই অবস্থায় কোনো জমা পড়া লেখা নেই।';
      listEl.appendChild(empty);
      return;
    }
    for (const item of items) {
      const meta = [item.name || 'অতিথি', item.email ? '(' + item.email + ')' : '', item.section, when(item.created_at), statusLabel(item.status), item.note ? 'নোট: ' + item.note : '']
        .filter(Boolean).join(' · ');
      const actions = [
        item.status !== 'accepted' ? { label: 'গৃহীত', className: 'ok', run: () => setWriting(item.id, 'accepted', '', item.status) } : null,
        item.status !== 'rejected' ? { label: 'বাতিল', className: 'no', run: () => setWriting(item.id, 'rejected') } : null,
        { label: 'নোট লিখুন', run: () => { const note = prompt('এই জমার জন্য নিজের নোট (শুধু আপনি দেখবেন):', item.note || ''); if (note !== null) setWriting(item.id, item.status, note); } },
        // Only a writing that has been accepted is waiting to become a file.
        item.status === 'accepted' ? { label: 'এডিটরে নিয়ে যান', className: 'ok', run: () => writingToEditor(item) } : null,
      ];
      listEl.appendChild(card(item.title, meta, item.body, actions, { id: item.id, pick: true }));
    }
  }

  /* প্রশ্নের উত্তর লিখে এক চাপে প্রকাশ: উত্তর ও অনুমোদন একসাথে যায়, তাই
     «অনুমোদিত কিন্তু উত্তরের ঘর ফাঁকা» অবস্থা তৈরি হতে পারে না। */
  // The hint that saves the most writing: this question has been asked before.
  // The row opens the old answer in place (never in the answer box by itself) and
  // one press copies it in, so the owner still reads it before reusing it.
  function questionTwins(item) {
    const twins = Array.isArray(item.similar) ? item.similar.filter((twin) => twin && twin.answer) : [];
    if (!twins.length) return document.createComment('no similar questions');
    const wrap = document.createElement('div');
    wrap.className = 'ad-twins';
    const head = document.createElement('p');
    head.className = 'ad-twins-head';
    head.textContent = 'আগেও এসেছে — ' + bnDigits(twins.length) + 'টি কাছাকাছি প্রশ্নের উত্তর আছে';
    wrap.appendChild(head);
    for (const twin of twins) {
      const row = document.createElement('div');
      row.className = 'ad-twin';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'ad-twin-open';
      open.setAttribute('aria-expanded', 'false');
      const q = document.createElement('span');
      q.className = 'ad-twin-q';
      q.textContent = twin.question;
      const pct = document.createElement('span');
      pct.className = 'ad-twin-pct';
      pct.textContent = Math.round((Number(twin.score) || 0) * 100) + '% মিল';
      open.append(q, pct);
      const answer = document.createElement('p');
      answer.className = 'ad-twin-a';
      answer.hidden = true;
      answer.textContent = twin.answer;
      const use = document.createElement('button');
      use.type = 'button';
      use.className = 'ad-twin-use';
      use.textContent = 'এই উত্তরটি এখানে বসান';
      use.hidden = true;
      open.addEventListener('click', () => {
        const showing = answer.hidden;
        answer.hidden = !showing;
        use.hidden = !showing;
        open.setAttribute('aria-expanded', showing ? 'true' : 'false');
      });
      use.addEventListener('click', () => {
        // Typed words are never overwritten without a word about it.
        const field = entryAnswerField(item.id);
        if (field && field.value.trim() && !window.confirm('এই ঘরে লেখা উত্তরটি বদলে দেওয়া হবে — ঠিক আছে?')) return;
        if (!field) return;
        field.value = twin.answer;
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
        field.focus();
        say(messageEl, 'পুরোনো উত্তরটি ঘরে বসানো হয়েছে — দেখে নিয়ে প্রকাশ করুন।', 'ok');
      });
      row.append(open, answer, use);
      wrap.appendChild(row);
    }
    return wrap;
  }

  // The live answer box for one question card, if it is on screen.
  function entryAnswerField(id) {
    return document.querySelector('.admin-answer[data-for="' + id + '"] textarea')
      || document.querySelector('[data-review-id="' + id + '"] textarea');
  }

  // A note is the owner's working memory about a question, so it is deliberately
  // quiet: one line, opened on press, saved with its own small request.
  function questionNote(item) {
    const wrap = document.createElement('div');
    wrap.className = 'ad-note';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'ad-note-toggle';
    const has = String(item.note || '').trim().length > 0;
    open.textContent = has ? 'নিজের নোট — ' + String(item.note).slice(0, 40) : 'নিজের নোট লিখুন';
    if (has) open.dataset.has = 'yes';
    const field = document.createElement('textarea');
    field.className = 'ad-note-field';
    field.rows = 2;
    field.maxLength = 1000;
    field.value = String(item.note || '');
    field.placeholder = 'শুধু আপনি দেখবেন — যেমন: উত্তর খুঁজছি, সূত্র লাগবে';
    const box = document.createElement('div');
    box.className = 'ad-note-box';
    box.hidden = true;
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'ad-note-save';
    save.textContent = 'নোট সংরক্ষণ';
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'ad-note-clear';
    clear.textContent = 'নোট মুছুন';
    const row = document.createElement('div');
    row.className = 'ad-note-row';
    row.append(save, clear);
    box.append(field, row);
    open.setAttribute('aria-expanded', 'false');
    open.addEventListener('click', () => {
      box.hidden = !box.hidden;
      open.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
      if (!box.hidden) field.focus();
    });
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        await call('/admin/questions', { action: 'note', id: item.id, note: field.value.trim() });
        item.note = field.value.trim();
        open.textContent = item.note ? 'নিজের নোট — ' + item.note.slice(0, 40) : 'নিজের নোট লিখুন';
        if (item.note) open.dataset.has = 'yes'; else delete open.dataset.has;
        box.hidden = true;
        open.setAttribute('aria-expanded', 'false');
        say(messageEl, item.note ? 'নোট সংরক্ষিত।' : 'নোট মুছে ফেলা হয়েছে।', 'ok');
      } catch (error) {
        say(messageEl, consoleErrorText(error.code), 'error');
      } finally {
        save.disabled = false;
      }
    });
    clear.addEventListener('click', () => {
      field.value = '';
      save.click();
    });
    wrap.append(open, box);
    return wrap;
  }

  // The lines the owner writes over and over. Each one is inserted at the cursor,
  // never in place of anything, so it works whether the answer is empty or half
  // written. Nothing here is a claim about religion — these are only the polite
  // openings and closings the owner already uses.
  const ANSWER_PHRASES = [
    'জাযাকাল্লাহু খাইরান।',
    'আলহামদুলিল্লাহ।',
    'প্রশ্নটির জন্য ধন্যবাদ।',
    'দলিল: ',
    'আরও জানতে: ',
    'আল্লাহই সর্বজ্ঞ।',
  ];

  function insertAtCursor(field, text) {
    const start = typeof field.selectionStart === 'number' ? field.selectionStart : field.value.length;
    const end = typeof field.selectionEnd === 'number' ? field.selectionEnd : start;
    const before = field.value.slice(0, start);
    const after = field.value.slice(end);
    // A space before a new phrase, and never a doubled one.
    const glue = before && !/\s$/.test(before) ? ' ' : '';
    field.value = before + glue + text + after;
    const caret = (before + glue + text).length;
    try { field.setSelectionRange(caret, caret); } catch (_) {}
    field.focus();
    field.dispatchEvent(new window.Event('input', { bubbles: true }));
  }

  function answerEditor(item) {
    const box = document.createElement('div');
    box.className = 'admin-answer';
    // Named by the question, so «এই উত্তরটি বসান» can find the right box without
    // guessing from the DOM's order.
    box.dataset.for = String(item.id);

    const label = document.createElement('label');
    label.className = 'admin-answer-label';
    label.textContent = 'উত্তর (ওয়েবসাইটে প্রকাশিত হবে)';
    const field = document.createElement('textarea');
    const fieldId = 'admin-answer-' + item.id;
    label.setAttribute('for', fieldId);
    field.id = fieldId;
    field.className = 'admin-answer-field';
    field.rows = 3;
    field.maxLength = 8000;
    field.placeholder = 'সংক্ষিপ্ত, নির্ভুল উত্তর লিখুন। দুটি ফাঁকা লাইন দিলে নতুন অনুচ্ছেদ হবে।';
    field.value = item.answer || '';

    // A half-written answer used to die with a closed tab. The draft lives in this
    // tab (admin-draft.js), keyed by the question, and is offered under the box
    // without ever replacing what is already typed there.
    const draftKey = 'answer:' + item.id;
    let draftTimer = 0;
    let draftNote = null;
    if (window.DawahxDraft) {
      const saved = window.DawahxDraft.read(draftKey);
      if (saved && saved.body.trim() && saved.body.trim() !== field.value.trim()) {
        draftNote = document.createElement('div');
        draftNote.className = 'ad-draft';
        const text = document.createElement('span');
        text.textContent = 'এই উত্তরটির অসমাপ্ত খসড়া আছে (' + window.DawahxDraft.age(saved.at) + ')';
        const take = document.createElement('button');
        take.type = 'button';
        take.className = 'ad-draft-take';
        take.textContent = 'ফিরিয়ে আনুন';
        take.addEventListener('click', () => {
          field.value = saved.body;
          field.focus();
          draftNote.remove();
          draftNote = null;
        });
        const drop = document.createElement('button');
        drop.type = 'button';
        drop.className = 'ad-draft-drop';
        drop.textContent = 'বাদ দিন';
        drop.addEventListener('click', () => {
          window.DawahxDraft?.clear(draftKey);
          draftNote.remove();
          draftNote = null;
        });
        draftNote.append(text, take, drop);
      }
    }
    field.addEventListener('input', () => {
      window.clearTimeout(draftTimer);
      draftTimer = window.setTimeout(() => {
        window.DawahxDraft?.write({ body: field.value, id: item.id }, draftKey);
      }, 1000);
    });

    // A small search beside the box: the owner's own language, drawn from the
    // article and question titles already on this page. It answers nothing by
    // itself — pressing a row pastes the title into the answer, which is often
    // the citation that was going to be typed by hand.
    const help = document.createElement('div');
    help.className = 'admin-answer-help';
    const helpLabel = document.createElement('label');
    helpLabel.className = 'admin-answer-help-label';
    const helpId = 'admin-answer-find-' + item.id;
    helpLabel.setAttribute('for', helpId);
    helpLabel.textContent = 'নিজের সাইটে খুঁজুন (উত্তরে যোগ করতে একটি শিরোনামে চাপ দিন)';
    const helpField = document.createElement('input');
    helpField.type = 'search';
    helpField.id = helpId;
    helpField.className = 'admin-answer-help-field';
    helpField.autocomplete = 'off';
    helpField.placeholder = 'যেমন: ওযু, তাওবা, ধৈর্য';
    const helpList = document.createElement('div');
    helpList.className = 'admin-answer-help-list';
    helpList.hidden = true;
    let helpTimer = 0;
    helpField.addEventListener('input', () => {
      window.clearTimeout(helpTimer);
      helpTimer = window.setTimeout(() => {
        if (!window.DawahxFind) return;
        const found = window.DawahxFind.search(helpField.value, 6);
        helpList.replaceChildren();
        if (!helpField.value.trim() || !found.length) { helpList.hidden = true; return; }
        helpList.hidden = false;
        for (const hit of found) {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = 'admin-answer-help-row';
          const tag = document.createElement('span');
          tag.className = 'ad-find-tag';
          tag.textContent = window.DawahxFind.label(hit.section);
          const text = document.createElement('span');
          text.className = 'ad-find-text';
          text.textContent = hit.title;
          row.append(tag, text);
          row.addEventListener('click', () => {
            // Appended, never substituted: an answer already half written stays.
            const line = '«' + hit.title + '»';
            field.value = field.value.trim() ? field.value.trim() + '\n\n' + line : line;
            field.focus();
            helpList.hidden = true;
            helpField.value = '';
          });
          helpList.appendChild(row);
        }
      }, 140);
    });
    help.append(helpLabel, helpField, helpList);

    const bar = document.createElement('div');
    bar.className = 'admin-answer-bar';
    // «উত্তর কপি» — the same words the reader will see, ready to paste into a
    // reply or a message. It copies the box's text as written: nothing is
    // reformatted, and nothing leaves the page.
    const copyAnswer = document.createElement('button');
    copyAnswer.type = 'button';
    copyAnswer.className = 'ad-copy';
    copyAnswer.textContent = 'উত্তর কপি করুন';
    copyAnswer.addEventListener('click', () => {
      const text = field.value.trim();
      if (!text) {
        say(messageEl, 'কপি করার আগে উত্তর লিখুন।', 'error');
        field.focus();
        return;
      }
      copyText(text, messageEl);
    });
    const publish = document.createElement('button');
    publish.type = 'button';
    publish.className = 'ok';
    publish.textContent = item.status === 'approved' ? 'উত্তর সংরক্ষণ করুন' : 'উত্তর দিয়ে অনুমোদন করুন';
    publish.addEventListener('click', () => {
      const text = field.value.trim();
      if (text.length < 2) {
        say(messageEl, 'প্রকাশের আগে উত্তর লিখুন।', 'error');
        field.focus();
        return;
      }
      saveAnswer(item.id, text, 'approved', publish);
    });

    const unpublish = item.status === 'approved'
      ? Object.assign(document.createElement('button'), { type: 'button', textContent: 'প্রকাশ বন্ধ করুন' })
      : null;
    if (unpublish) unpublish.addEventListener('click', () => saveAnswer(item.id, field.value.trim(), 'pending'));

    // «ঘন ঘন লেখা লাইন» — a row of one-press phrases above the actions.
    const phrases = document.createElement('div');
    phrases.className = 'ad-phrases';
    const phrasesLabel = document.createElement('span');
    phrasesLabel.className = 'ad-phrases-label';
    phrasesLabel.textContent = 'এক চাপে বসান:';
    phrases.appendChild(phrasesLabel);
    for (const phrase of ANSWER_PHRASES) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ad-phrase';
      chip.textContent = phrase.trim();
      chip.addEventListener('click', () => insertAtCursor(field, phrase));
      phrases.appendChild(chip);
    }

    // «প্রকাশের আগে» — three quiet checks against what is already in the box. They
    // are advice, not a gate: a short, well-sourced answer passes everything, and a
    // long answer with no source gets only a word about it.
    const checks = document.createElement('p');
    checks.className = 'ad-checks';
    checks.hidden = true;
    const runChecks = () => {
      const text = field.value.trim();
      // An empty box says nothing: the publish button already answers «উত্তর লিখুন»,
      // and a warning before the owner has typed a word is only noise.
      if (text.length < 2) {
        checks.hidden = true;
        checks.replaceChildren();
        return;
      }
      const lines = [];
      if (text.length < 40) lines.push({ ok: false, text: 'উত্তরটি খুব ছোট — এক লাইনে থামিয়ে না রেখে কারণটুকু লিখুন' });
      if (/https?:\/\/|সূরা|আয়াত|হাদিস|বুখারি|মুসলিম|তিরমিজি|নাসাঈ|আবু দাউদ|ইবনে মাজাহ|রাদিয়াল্লাহু|রহিমাহুল্লাহ/i.test(text)) {
        lines.push({ ok: true, text: 'সূত্রের উল্লেখ আছে' });
      } else if (text.length >= 40) {
        lines.push({ ok: false, text: 'সূত্র নেই — সূরা/হাদিসের নাম বা লিংক যোগ করলে পাঠক যাচাই করতে পারবে' });
      }
      if (text.length > 1200) lines.push({ ok: false, text: 'উত্তরটি বড় — মোবাইলে পড়তে কষ্ট হবে' });
      checks.replaceChildren();
      checks.hidden = lines.length === 0;
      if (!lines.length) return;
      const label = document.createElement('span');
      label.className = 'ad-checks-label';
      label.textContent = 'প্রকাশের আগে:';
      checks.appendChild(label);
      for (const line of lines) {
        const item = document.createElement('span');
        item.className = 'ad-check';
        item.dataset.ok = line.ok ? 'yes' : 'no';
        item.textContent = (line.ok ? '✓ ' : '• ') + line.text;
        checks.appendChild(item);
      }
    };
    field.addEventListener('input', runChecks);
    runChecks();

    bar.appendChild(publish);
    bar.appendChild(copyAnswer);
    if (unpublish) bar.appendChild(unpublish);
    box.append(label, field);
    if (draftNote) box.appendChild(draftNote);
    box.append(help, phrases, checks, bar);
    return box;
  }

  async function saveAnswer(id, answer, next, button) {
    if (button) {
      button.disabled = true;
      button.dataset.busy = '';
    }
    say(messageEl, 'সংরক্ষণ হচ্ছে…', 'info');
    try {
      // An answer is content, not a status: it goes to the route that validates
      // and stores it, and the press is written to the change log on the way.
      await writeOne('questions', { action: 'answer', id, answer, status: next });
      // The answer is in the Worker now: the tab's copy of it is only a safety net
      // for an unsaved one, so it goes.
      window.DawahxDraft?.clear('answer:' + id);
      say(messageEl, next === 'approved'
        ? 'উত্তর প্রকাশিত হয়েছে — এখনই ওয়েবসাইটে দেখা যাবে।'
        : 'প্রকাশ বন্ধ হয়েছে; ওয়েবসাইট থেকে প্রশ্নটি সরে গেছে।', 'ok');
      load();
    } catch (error) {
      say(messageEl, error.code === 'answer_required'
        ? 'প্রকাশের আগে উত্তর লিখুন।'
        : error.code === 'rate_limit' ? 'একটু পরে আবার চেষ্টা করুন।' : 'সংরক্ষণ করা যায়নি।', 'error');
    } finally {
      if (button) {
        button.disabled = false;
        delete button.dataset.busy;
      }
    }
  }

  async function deleteQuestion(id) {
    say(messageEl, 'মুছে ফেলা হচ্ছে…', 'info');
    try {
      await writeOne('questions', { action: 'delete', id });
      say(messageEl, 'মুছে ফেলা হয়েছে।', 'ok');
      load();
    } catch (_) {
      say(messageEl, 'মুছে ফেলা যায়নি।', 'error');
    }
  }

  function renderQuestions(items) {
    listEl.replaceChildren();
    setCount('visible', items.length);
    setCount('questions', items.length);
    noteRecent('questions', items);
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'admin-empty';
      empty.textContent = 'এই অবস্থায় কোনো প্রশ্ন নেই। পাঠক ask.html থেকে প্রশ্ন পাঠালে সেটি এখানে আসবে।';
      listEl.appendChild(empty);
      return;
    }
    for (const item of items) {
      // The contact address is shown here and nowhere else: it exists only so
      // the owner can reply, and the public route never returns it.
      const meta = [item.name || 'নামহীন', item.contact || 'যোগাযোগ দেওয়া হয়নি', item.topic, item.religion,
        'জমা: ' + when(item.created_at), statusLabel(item.status),
        item.status === 'approved' && item.answered_at ? 'প্রকাশিত: ' + when(item.answered_at) : '']
        .filter(Boolean).join(' · ');
      // Named `entry`: `const card = card(...)` would reference the binding
      // before it is initialised and throw at runtime.
      const entry = card(item.question, meta, item.answer || 'উত্তর এখনো লেখা হয়নি।', [
        item.status !== 'rejected' ? { label: 'বাতিল', className: 'no', run: () => setQuestionStatus(item.id, 'rejected', item.status) } : null,
        { label: 'প্রশ্নটি মুছুন', run: () => deleteQuestion(item.id), confirm: 'নিশ্চিত? আবার চাপুন' },
      ], { id: item.id, pick: true });
      // «৩ দিন অপেক্ষমাণ»: a question nobody has answered for a week should look
      // different from one that arrived this morning, without opening it.
      const waiting = item.status === 'pending' ? waitedDays(item.created_at) : 0;
      if (waiting >= 1) {
        const chip = document.createElement('p');
        chip.className = 'ad-wait';
        chip.dataset.days = waiting >= 3 ? 'late' : 'soon';
        chip.textContent = bnDigits(waiting) + ' দিন ধরে উত্তরহীন';
        entry.appendChild(chip);
      }
      // The reply address is only useful if it can be used: one press puts it on
      // the clipboard (nothing is written to the site).
      // «আগেও এসেছে» — the Worker sends up to two earlier questions whose words
      // agree with this one, with the answer it was given. The owner can lift that
      // answer into this card instead of writing the same reply again; nothing is
      // filled in silently.
      entry.appendChild(questionTwins(item));
      // The owner's own note: «উত্তর খুঁজছি», «পাঠককে ফোন করতে হবে». It is private
      // and separate from the answer, and it is saved on its own so a half-written
      // reply stays untouched.
      entry.appendChild(questionNote(item));
      if (item.contact) {
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.className = 'ad-copy';
        copy.textContent = 'যোগাযোগ কপি করুন';
        copy.addEventListener('click', () => copyText(item.contact, messageEl));
        const row = document.createElement('div');
        row.className = 'ad-copy-row';
        row.appendChild(copy);
        entry.appendChild(row);
      }
      entry.appendChild(answerEditor(item));
      listEl.appendChild(entry);
    }
  }

  async function setQuestionStatus(id, next, before) {
    say(messageEl, 'সংরক্ষণ হচ্ছে…', 'info');
    try {
      await writeOne('questions', { action: 'set', id, status: next });
      say(messageEl, next === 'approved' ? 'প্রকাশিত হয়েছে।' : 'সংরক্ষণ হয়েছে।', 'ok');
      if (before && before !== next) offerUndo('প্রশ্নটির অবস্থা বদলেছে', () => setQuestionStatus(id, before, next));
      load();
    } catch (error) {
      say(messageEl, error.code === 'answer_required'
        ? 'প্রকাশের আগে উত্তর লিখুন।'
        : 'সংরক্ষণ করা যায়নি।', 'error');
    }
  }

  // ---------------------------------------------------------------------
  // «নিজের লেখা» — the owner writes their own articles here. They are stored
  // by the Worker and appear on own-writing.html the moment they are
  // published; nothing needs a redeploy. Drafts stay private.
  // ---------------------------------------------------------------------
  const own = {
    articles: [],
    events: [],
    selected: 0,
    rev: 0,
    snapshot: { title: '', kind: '', excerpt: '', body: '', source: '', publishAt: '', status: 'draft' },
    loaded: false,
  };
  const ownEditor = document.getElementById('admin-own-editor');
  const ownForm = document.getElementById('own-form');
  const ownListEl = document.querySelector('[data-own-list]');
  const ownPreviewEl = document.querySelector('[data-own-preview]');
  const ownStateEl = document.querySelector('[data-own-state]');
  const ownTitleInput = document.getElementById('own-title-input');
  const ownKindInput = document.getElementById('own-kind');
  const ownExcerptInput = document.getElementById('own-excerpt');
  const ownSourceInput = document.getElementById('own-source');
  const ownPublishInput = document.getElementById('own-publish-at');
  const ownBody = document.getElementById('own-body');
  const ownKindCustom = document.getElementById('own-kind-custom');
  // অংশ-সম্পাদক: লেখার জায়গাটি বড় টেক্সটএরিয়া নয়, ছোট ছোট অংশের সারি।
  // কনটেন্ট স্টুডিও: চারটি ধাপের বাক্স (ভূমিকা, অধ্যায়, উপসংহার, তথ্যসূত্র)
  const ownIntro = document.getElementById('own-intro');
  const ownOutro = document.getElementById('own-outro');
  const ownSubtitleInput = document.getElementById('own-subtitle');
  const ownChaptersEl = document.querySelector('[data-own-chapters]');
  const ownRefsEl = document.querySelector('[data-own-refs]');
  const ownExcerptCount = document.querySelector('[data-own-excerpt-count]');
  const ownSummaryKicker = document.querySelector('[data-own-summary-kicker]');
  const ownSummaryTitle = document.querySelector('[data-own-summary-title]');
  const ownSummarySub = document.querySelector('[data-own-summary-sub]');
  const ownSummaryExcerpt = document.querySelector('[data-own-summary-excerpt]');
  const ownSummaryCount = document.querySelector('[data-own-summary-count]');
  const ownChecklist = document.querySelector('[data-own-checklist]');
  const ownPreviewOpen = document.querySelector('[data-own-preview-open]');
  const ownPreviewBox = document.querySelector('[data-own-preview-box]');
  const ownCountEl = document.querySelector('[data-own-count]');
  const ownTotalEl = document.querySelector('[data-own-total]');
  const ownSaveBtn = document.getElementById('own-save-draft');
  const ownPublishBtn = document.getElementById('own-publish');
  const ownNewBtn = document.getElementById('own-new');
  const markdown = window.DawahxMarkdown;

  // --- «লিংক যাচাই করুন» --------------------------------------------------------
  // Every `https://…` address in the editor, asked once. A HEAD request is what a
  // browser can do without a library, and a status is all it proves: «উত্তর দিয়েছে»
  // is the claim, never «পাতাটি ঠিক আছে». A host that blocks HEAD, or a page that
  // redirects, answers something — and the count says which kind it was.
  const LINK_MAX = 12;
  const linkState = document.querySelector('[data-own-linkcheck-state]');

  function editorLinks(text) {
    const found = String(text || '').match(/https?:\/\/[^\s<>()"\]\[]+/g) || [];
    const unique = [];
    for (const raw of found) {
      const url = raw.replace(/[.,;:!?)'"]+$/, '');
      if (!unique.includes(url)) unique.push(url);
    }
    return unique.slice(0, LINK_MAX);
  }

  async function checkLinks(button) {
    if (!ownBody) return;
    const urls = editorLinks(ownBody.value + ' ' + (ownSourceInput ? ownSourceInput.value : ''));
    if (!urls.length) {
      if (linkState) linkState.textContent = 'লেখায় কোনো লিংক নেই।';
      return;
    }
    button.disabled = true;
    const real = button.textContent;
    button.textContent = 'যাচাই হচ্ছে…';
    if (linkState) linkState.textContent = bnDigits(urls.length) + 'টি লিংক দেখা হচ্ছে…';
    const list = document.createElement('ul');
    list.className = 'ad-linkcheck-list';
    let ok = 0;
    let bad = 0;
    for (const url of urls) {
      let status = 0;
      let why = '';
      try {
        // `no-cors` would hide the status, so the request is plain and a refused
        // CORS read is reported as «উত্তর মেলেনি», which is what it is.
        const res = await fetch(url, { method: 'HEAD', mode: 'cors', cache: 'no-store', redirect: 'follow' });
        status = res.status;
      } catch (_) {
        why = 'পৌঁছানো যায়নি';
      }
      const good = status >= 200 && status < 400;
      if (good) ok += 1; else bad += 1;
      const item = document.createElement('li');
      const mark = document.createElement('b');
      mark.dataset.ok = good ? 'yes' : 'no';
      mark.textContent = good ? '✓ ' + bnDigits(status) : (status ? '✕ ' + bnDigits(status) : '✕');
      const link = document.createElement('span');
      link.textContent = url.length > 72 ? url.slice(0, 69) + '…' : url;
      item.append(mark, link);
      if (why) {
        const note = document.createElement('span');
        note.textContent = ' — ' + why;
        item.append(note);
      }
      list.appendChild(item);
    }
    button.disabled = false;
    button.textContent = real;
    if (linkState) {
      linkState.textContent = bad
        ? bnDigits(ok) + 'টি লিংক উত্তর দিয়েছে, ' + bnDigits(bad) + 'টি দেয়নি — প্রকাশের আগে দেখে নিন।'
        : 'সব ' + bnDigits(ok) + 'টি লিংক উত্তর দিয়েছে।';
      linkState.appendChild(list);
    }
  }

  document.querySelector('[data-own-linkcheck]')?.addEventListener('click', (event) => checkLinks(event.currentTarget));

  const ownDigits = (n) => new Intl.NumberFormat('bn-BD').format(n);

  function sayOwn(text, tone) {
    say(ownStateEl, text, tone);
  }

  function ownFields() {
    return {
      title: ownTitleInput ? ownTitleInput.value.trim() : '',
      kind: ownKindInput
        ? (ownKindInput.value === 'অন্যান্য'
          ? (ownKindCustom ? ownKindCustom.value.trim() : '') || 'অন্যান্য'
          : ownKindInput.value.trim())
        : '',
      excerpt: ownExcerptInput ? ownExcerptInput.value.trim() : '',
      source: ownSourceInput ? ownSourceInput.value.trim() : '',
      publishAt: ownPublishInput ? ownPublishInput.value : '',
      body: ownBody ? ownBody.value : '',
      // কনটেন্ট স্টুডিওর অতিরিক্ত ঘর — Worker-এ আলাদা কলাম নেই, তাই এগুলো
      // লেখার ভেতরেই যায় (উপশিরোনাম লেখার প্রথম শিরোনাম হিসেবে), আর ঠিকানা
      // শুধু এই ট্যাবের খসড়ায় থাকে।
      subtitle: ownSubtitleInput ? ownSubtitleInput.value.trim() : '',
      contentType: (document.querySelector('input[name="own-content-type"]:checked') || {}).value || 'প্রবন্ধ',
    };
  }

  function ownDirty() {
    const fields = ownFields();
    const saved = own.snapshot;
    return fields.title !== saved.title || fields.kind !== saved.kind || fields.excerpt !== saved.excerpt
      || fields.source !== saved.source || fields.publishAt !== saved.publishAt || fields.body !== saved.body;
  }

  // A datetime-local value is wall-clock time in the owner's timezone; the
  // Worker stores an instant, so convert once here.
  function publishAtSeconds(value) {
    if (!value) return 0;
    const at = new Date(value);
    return Number.isFinite(at.getTime()) ? Math.floor(at.getTime() / 1000) : 0;
  }

  function publishAtValue(seconds) {
    if (!Number(seconds)) return '';
    const at = new Date(Number(seconds) * 1000);
    if (!Number.isFinite(at.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return at.getFullYear() + '-' + pad(at.getMonth() + 1) + '-' + pad(at.getDate())
      + 'T' + pad(at.getHours()) + ':' + pad(at.getMinutes());
  }

  function setSnapshot(article) {
    own.snapshot = {
      title: String(article?.title || ''),
      kind: String(article?.kind || ''),
      excerpt: String(article?.excerpt || ''),
      source: String(article?.source || ''),
      publishAt: publishAtValue(article?.publish_at),
      body: String(article?.body || ''),
    };
    if (ownTitleInput) ownTitleInput.value = own.snapshot.title;
    if (ownKindInput) {
      // A saved division that is in the list is selected; anything else is kept
      // verbatim in the free box, so nothing the owner wrote is ever lost.
      const saved = String(own.snapshot.kind || '').trim();
      const known = [...ownKindInput.options].some((option) => option.value === saved);
      ownKindInput.value = known ? saved : 'অন্যান্য';
      if (ownKindCustom) {
        ownKindCustom.value = known ? '' : saved;
        ownKindCustom.hidden = known;
      }
    }
    if (ownExcerptInput) ownExcerptInput.value = own.snapshot.excerpt;
    if (ownSourceInput) ownSourceInput.value = own.snapshot.source;
    if (ownPublishInput) ownPublishInput.value = own.snapshot.publishAt;
    if (ownBody) ownBody.value = own.snapshot.body;
    // পুরোনো লেখা খোলার সময়ও লেখাটি আবার অংশে ভাগ হয়, যাতে সম্পাদনাও একই
    // রকম সহজ থাকে। খালি লেখা হলে একটি খালি অনুচ্ছেদ দিয়েই শুরু।
    bodyToStudio();
    paintStudio();
  }

  // --- the content studio ----------------------------------------------------
  // Four numbered steps, the way the owner's reference editor works: what kind
  // of piece it is, its identity, its text as an introduction + chapters +
  // conclusion, and its sources. The boxes write ordinary markdown into the one
  // #own-body field, so the Worker, the tab's draft, the preview and every
  // published article stay exactly what they were.
  const STUDIO = window.DawahxStudio || null;
  let studio = STUDIO ? STUDIO.blank() : { intro: '', chapters: [], outro: '', refs: [] };

  // লেখা জমা হয় একই জায়গায়: ধাপগুলো → markdown → #own-body
  function studioToBody() {
    if (!STUDIO || !ownBody) return;
    const text = STUDIO.serialize(studio);
    if (ownBody.value === text) return;
    ownBody.value = text;
    ownBody.dispatchEvent(new Event('input', { bubbles: false }));
  }

  function bodyToStudio() {
    if (!STUDIO || !ownBody) return;
    studio = STUDIO.parse(ownBody.value);
  }

  const chapterBox = (chapter, at) => {
    const box = document.createElement('div');
    box.className = 'ad-chapter';
    box.dataset.chapter = String(at);
    const head = document.createElement('div');
    head.className = 'ad-chapter-head';
    const label = document.createElement('span');
    label.className = 'ad-chapter-label';
    label.textContent = 'অধ্যায় ' + ownDigits(at + 1);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'ad-chapter-del';
    del.textContent = '✕';
    del.setAttribute('aria-label', 'অধ্যায় ' + ownDigits(at + 1) + ' মুছুন');
    del.addEventListener('click', () => {
      studio.chapters.splice(at, 1);
      studioToBody(); paintStudio(); refreshOwnPreview();
    });
    head.append(label, del);

    const title = document.createElement('input');
    title.type = 'text';
    title.className = 'ad-chapter-title';
    title.value = chapter.title || '';
    title.placeholder = 'যেমন: বিষয়টির ঐতিহাসিক প্রেক্ষাপট';
    title.setAttribute('aria-label', 'অধ্যায় ' + ownDigits(at + 1) + '-এর শিরোনাম');
    title.addEventListener('input', () => { chapter.title = title.value; studioToBody(); });

    const body = document.createElement('textarea');
    body.rows = 6;
    body.className = 'ad-chapter-body';
    body.value = chapter.body || '';
    body.placeholder = 'অনুচ্ছেদ লিখুন। নতুন অনুচ্ছেদের মাঝে একটি খালি লাইন দিন।';
    body.setAttribute('aria-label', 'অধ্যায় ' + ownDigits(at + 1) + '-এর লেখা');
    body.addEventListener('input', () => { chapter.body = body.value; studioToBody(); });

    const tlabel = document.createElement('label');
    tlabel.className = 'ad-field';
    const tspan = document.createElement('span');
    tspan.textContent = 'অধ্যায়ের শিরোনাম';
    const req = document.createElement('b');
    req.className = 'ad-req'; req.setAttribute('aria-hidden', 'true'); req.textContent = '*';
    tspan.appendChild(req);
    tlabel.append(tspan, title);

    const blabel = document.createElement('label');
    blabel.className = 'ad-field';
    const bspan = document.createElement('span');
    bspan.textContent = 'অধ্যায়ের লেখা';
    const breq = document.createElement('b');
    breq.className = 'ad-req'; breq.setAttribute('aria-hidden', 'true'); breq.textContent = '*';
    bspan.appendChild(breq);
    blabel.append(bspan, body);

    box.append(head, tlabel, blabel);
    return box;
  };

  const refRow = (ref, at) => {
    const box = document.createElement('div');
    box.className = 'ad-ref';
    box.dataset.ref = String(at);
    const head = document.createElement('div');
    head.className = 'ad-ref-head';
    const label = document.createElement('span');
    label.className = 'ad-ref-label';
    label.textContent = 'তথ্যসূত্র ' + ownDigits(at + 1);
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'ad-ref-del';
    del.textContent = '✕';
    del.setAttribute('aria-label', 'তথ্যসূত্র ' + ownDigits(at + 1) + ' মুছুন');
    del.addEventListener('click', () => {
      studio.refs.splice(at, 1);
      studioToBody(); paintStudio(); refreshOwnPreview();
    });
    head.append(label, del);

    const name = document.createElement('input');
    name.type = 'text';
    name.value = ref.name || '';
    name.maxLength = 160;
    name.placeholder = 'উৎসের নাম — যেমন: সহীহ বুখারী, ১ম খণ্ড';
    name.setAttribute('aria-label', 'উৎসের নাম');
    name.addEventListener('input', () => { ref.name = name.value; studioToBody(); });

    const url = document.createElement('input');
    url.type = 'url';
    url.value = ref.url || '';
    url.maxLength = 400;
    url.placeholder = 'https://…';
    url.setAttribute('aria-label', 'উৎসের ঠিকানা');
    url.addEventListener('input', () => { ref.url = url.value; studioToBody(); });

    const nl = document.createElement('label');
    nl.className = 'ad-field';
    const ns = document.createElement('span');
    ns.textContent = 'উৎসের নাম';
    const nreq = document.createElement('b');
    nreq.className = 'ad-req'; nreq.setAttribute('aria-hidden', 'true'); nreq.textContent = '*';
    ns.appendChild(nreq);
    nl.append(ns, name);

    const ul = document.createElement('label');
    ul.className = 'ad-field';
    const us = document.createElement('span');
    us.textContent = 'নির্ভরযোগ্য HTTPS URL';
    const ureq = document.createElement('b');
    ureq.className = 'ad-req'; ureq.setAttribute('aria-hidden', 'true'); ureq.textContent = '*';
    us.appendChild(ureq);
    ul.append(us, url);

    box.append(head, nl, ul);
    return box;
  };

  function paintStudio() {
    if (!STUDIO) return;
    if (ownChaptersEl) ownChaptersEl.replaceChildren(...studio.chapters.map(chapterBox));
    if (ownRefsEl) ownRefsEl.replaceChildren(...studio.refs.map(refRow));
    if (ownIntro && ownIntro.value !== studio.intro) ownIntro.value = studio.intro;
    if (ownOutro && ownOutro.value !== studio.outro) ownOutro.value = studio.outro;
    paintOwnSummary();
  }

  function addChapter(focus) {
    studio.chapters.push({ title: '', body: '' });
    studioToBody(); paintStudio(); refreshOwnPreview();
    if (focus) {
      const inputs = ownChaptersEl?.querySelectorAll('.ad-chapter-title');
      inputs?.[inputs.length - 1]?.focus();
    }
  }

  function addRef(focus) {
    studio.refs.push({ name: '', url: '' });
    studioToBody(); paintStudio(); refreshOwnPreview();
    if (focus) {
      const inputs = ownRefsEl?.querySelectorAll('input');
      inputs?.[inputs.length - 2]?.focus();
    }
  }

  // ডান পাশের live summary — শিরোনাম, উপশিরোনাম, পরিচিতি, লেখক ও শব্দসংখ্যা
  function paintOwnSummary() {
    const fields = ownFields();
    const type = document.querySelector('input[name="own-content-type"]:checked');
    if (ownSummaryKicker) ownSummaryKicker.textContent = (type && type.value) || 'প্রবন্ধ';
    if (ownSummaryTitle) ownSummaryTitle.textContent = fields.title || 'আপনার শিরোনাম এখানে';
    if (ownSummarySub) ownSummarySub.textContent = ownSubtitleInput?.value.trim() || 'উপশিরোনাম যোগ করলে এখানে দেখা যাবে।';
    if (ownSummaryExcerpt) ownSummaryExcerpt.textContent = fields.excerpt || 'সংক্ষিপ্ত পরিচিতি যোগ করলে এখানে দেখা যাবে।';
    if (ownSummaryCount) ownSummaryCount.textContent = ownDigits(STUDIO ? STUDIO.wordCount(fields.body) : 0) + ' শব্দ';
    if (ownExcerptCount) ownExcerptCount.textContent = ownDigits(fields.excerpt.length) + '/২৮০';
    // প্রকাশের আগে — which of the four things still want attention
    if (ownChecklist) {
      const items = [
        ['শিরোনাম দেওয়া হয়েছে', fields.title.trim().length >= 3],
        ['বিভাগ বাছাই করা হয়েছে', Boolean(fields.kind)],
        ['সংক্ষিপ্ত পরিচিতি লেখা হয়েছে', fields.excerpt.trim().length > 0],
        ['লেখার ভূমিকা আছে', studio.intro.trim().length > 0],
        ['অন্তত একটি অধ্যায় আছে', studio.chapters.length > 0],
        ['উৎস যাচাই করা হয়েছে', studio.refs.length > 0],
      ];
      ownChecklist.replaceChildren(...items.map(([text, done]) => {
        const li = document.createElement('li');
        li.textContent = (done ? '✓ ' : '· ') + text;
        if (done) li.className = 'ad-check-done';
        return li;
      }));
    }
  }

  function refreshOwnPreview() {
    const fields = ownFields();
    // «লেখা» row of the summary: how long the piece is, and how it is divided.
    // It used to read «০ অক্ষর · ১৪ শিরোনামে» — the title's length labelled as
    // "headings", which told the writer nothing.
    if (ownCountEl) {
      const chars = ownDigits(fields.body.trim().length) + ' অক্ষর';
      const chaps = studio.chapters.length;
      ownCountEl.textContent = chaps ? chars + ' · ' + ownDigits(chaps) + ' অধ্যায়' : chars;
    }
    if (!ownPreviewEl || !markdown) return;
    ownPreviewEl.replaceChildren(markdown.renderBody(fields.body, { headingBase: 2 }));
  }

  function setOwnButtons(busy) {
    for (const button of [ownSaveBtn, ownPublishBtn, ownNewBtn]) {
      if (button) button.disabled = Boolean(busy) || !own.loaded;
    }
  }

  function loadOwnIntoEditor(article) {
    own.selected = article ? article.id : 0;
    own.rev = article ? Number(article.updated_at) || 0 : 0;
    setSnapshot(article || {});
    if (ownEditor && article) ownEditor.dataset.status = article.status || 'draft';
    sayOwn(
      !article ? 'নতুন লেখা — সংরক্ষণ করলে খসড়া হিসেবে থাকবে'
        : article.status === 'published' ? 'প্রকাশিত — সম্পাদনা করলে সাথে সাথে সাইটেও বদলাবে'
          : article.status === 'archived' ? 'সংরক্ষিত — সাইটে দেখা যাচ্ছে না'
            : 'খসড়া — এখনও সাইটে যায়নি',
      !article ? 'info' : article.status === 'published' ? 'ok' : 'info',
    );
    renderOwnList();
  }

  // The Worker records every save, publish and withdrawal in `own_events` and has
  // been sending them with the article list all along — and the console stored the
  // array and never showed it. This paints the last few, newest first, with the
  // article's own title read from the list already in memory (no second request).
  const EVENT_WORDS = {
    save: 'সংরক্ষিত', create: 'তৈরি হয়েছে', update: 'সম্পাদিত', publish: 'প্রকাশিত',
    published: 'প্রকাশিত', unpublish: 'প্রত্যাহার', draft: 'খসড়ায় রাখা',
    archive: 'সংরক্ষণাগারে', archived: 'সংরক্ষণাগারে', delete: 'মুছে ফেলা',
  };

  // Closed by default: the editor's job is writing, and a list of the last eight
  // changes pushed the article list further down the page.
  const historyToggle = document.querySelector('[data-own-history-toggle]');
  historyToggle?.addEventListener('click', () => {
    const box = document.querySelector('[data-own-history]');
    if (!box) return;
    const open = box.hidden;
    box.hidden = !open;
    historyToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) renderOwnHistory();
  });

  function renderOwnHistory() {
    const box = document.querySelector('[data-own-history]');
    if (!box || box.hidden) return;
    box.replaceChildren();
    const events = Array.isArray(own.events) ? own.events.slice(0, 8) : [];
    if (!events.length) {
      const empty = document.createElement('p');
      empty.className = 'ad-history-empty';
      empty.textContent = 'এই ট্যাবে কিছু করার পর এখানে দেখা যাবে।';
      box.appendChild(empty);
      return;
    }
    const byId = new Map(own.articles.map((article) => [Number(article.id), article]));
    for (const event of events) {
      const row = document.createElement('li');
      row.className = 'ad-history-row';
      const article = byId.get(Number(event.id));
      const what = document.createElement('span');
      what.className = 'ad-history-what';
      // The action word comes from a small, closed list: an unknown action is shown
      // as-is rather than guessed at.
      const verb = EVENT_WORDS[String(event.action || '')] || String(event.action || 'পরিবর্তন');
      what.textContent = verb + (article && article.title ? ' — ' + article.title : '');
      const when0 = document.createElement('time');
      when0.className = 'ad-history-when';
      when0.dateTime = event.at ? new Date(event.at * 1000).toISOString() : '';
      when0.textContent = event.at ? when(event.at) : '';
      row.append(what, when0);
      box.appendChild(row);
    }
  }

  // The versions of one article, opened under its row. Each entry is read-only:
  // this is a thing to look at and copy from, not a second editor — restoring an
  // old body is done by taking the text into the editor, which is a save like any
  // other and so keeps the version it replaces.
  async function showOwnVersions(article, button, row) {
    const existing = row.querySelector('.ad-own-versions-panel');
    if (existing) {
      existing.remove();
      button.setAttribute('aria-expanded', 'false');
      return;
    }
    button.setAttribute('aria-expanded', 'true');
    const panel = document.createElement('div');
    panel.className = 'ad-own-versions-panel';
    panel.setAttribute('role', 'status');
    panel.setAttribute('aria-live', 'polite');
    panel.textContent = 'পুরোনো সংস্করণ আনা হচ্ছে…';
    row.appendChild(panel);
    try {
      const data = await call('/admin/own', { action: 'versions', id: article.id });
      const list = Array.isArray(data.versions) ? data.versions : [];
      panel.replaceChildren();
      if (!list.length) {
        panel.textContent = 'এখনও আগের কোনো সংস্করণ নেই — পরের বার সম্পাদনা করলেই আগের লেখাটি এখানে থাকবে।';
        return;
      }
      const head = document.createElement('p');
      head.className = 'ad-versions-head';
      head.textContent = 'আগের ' + ownDigits(list.length) + 'টি সংস্করণ (নতুন আগে)';
      panel.appendChild(head);
      for (const version of list) {
        const item = document.createElement('details');
        item.className = 'ad-version';
        const summary = document.createElement('summary');
        const when0 = document.createElement('time');
        when0.dateTime = version.at ? new Date(version.at * 1000).toISOString() : '';
        when0.textContent = version.at ? when(version.at) : 'সময় অজানা';
        summary.append(version.title || '(শিরোনামহীন)', document.createTextNode(' — '), when0);
        const body = document.createElement('p');
        body.className = 'ad-version-body';
        body.textContent = version.body || '(খালি)';
        const take = document.createElement('button');
        take.type = 'button';
        take.textContent = 'এই সংস্করণটি এডিটরে নিন';
        take.addEventListener('click', () => {
          const fields = ownFields();
          const dirty = fields.title.trim() || fields.body.trim();
          if (dirty && own.selected !== Number(article.id) && !window.confirm('এডিটরে এখন অন্য লেখা আছে — এই সংস্করণটি তার জায়গা নেবে। চালিয়ে যাবেন?')) return;
          loadOwnIntoEditor(article);
          if (ownTitleInput) ownTitleInput.value = version.title || '';
          if (ownBody) ownBody.value = version.body || '';
          bodyToStudio(); paintStudio();
          refreshOwnPreview();
          ownTitleInput?.focus();
          sayOwn('আগের সংস্করণটি এডিটরে আছে — «প্রকাশ করুন» বা «খসড়া সংরক্ষণ» চাপলে তবেই কিছু বদলাবে।', 'ok');
        });
        item.append(summary, body, take);
        panel.appendChild(item);
      }
    } catch (error) {
      panel.textContent = ownErrorText(error.code);
    }
  }

  function renderOwnList() {
    if (!ownListEl) return;
    ownListEl.replaceChildren();
    const items = own.articles.filter((item) => !status || item.status === status);
    if (ownTotalEl) {
      ownTotalEl.textContent = items.length === own.articles.length
        ? '(' + ownDigits(own.articles.length) + ')'
        : '(' + ownDigits(items.length) + ' / ' + ownDigits(own.articles.length) + ')';
    }
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'ad-own-empty';
      empty.textContent = own.articles.length
        ? 'এই অবস্থায় কোনো লেখা নেই।'
        : 'এখনও কোনো লেখা লেখা হয়নি। উপরের ঘরে লিখে «প্রকাশ করুন» চাপুন — তখনই সাইটে যুক্ত হবে।';
      ownListEl.appendChild(empty);
      renderOwnHistory();
      setCount('own', own.articles.filter((item) => item.status === 'draft').length);
      renderOwnBulk();
      return;
    }
    for (const item of items) {
      const row = document.createElement('article');
      row.className = 'ad-own-item';
      if (item.id === own.selected) row.classList.add('is-current');

      const main = document.createElement('div');
      main.className = 'ad-own-main';
      const name = document.createElement('p');
      name.className = 'ad-own-name';
      name.textContent = item.title;
      const pill = document.createElement('span');
      pill.className = 'ad-own-pill';
      pill.dataset.status = item.status;
      pill.textContent = item.status === 'published' ? 'প্রকাশিত' : item.status === 'archived' ? 'সংরক্ষিত' : 'খসড়া';
      name.appendChild(pill);
      const meta = document.createElement('p');
      meta.className = 'ad-own-meta';
      const bits = [item.kind || 'নিজস্ব প্রবন্ধ', ownDigits(String(item.body || '').length) + ' অক্ষর'];
      if (item.updated_at) bits.push('শেষ সম্পাদনা ' + when(item.updated_at));
      if (item.status === 'published' && item.publish_at && item.publish_at * 1000 > Date.now()) {
        bits.push('প্রকাশ হবে ' + when(item.publish_at));
      }
      meta.textContent = bits.join(' · ');
      main.append(name, meta);

      const actions = document.createElement('div');
      actions.className = 'ad-own-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'সম্পাদনা';
      edit.addEventListener('click', () => {
        loadOwnIntoEditor(item);
        ownTitleInput?.focus();
      });
      actions.appendChild(edit);

      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.textContent = item.status === 'published' ? 'প্রত্যাহার' : 'প্রকাশ';
      toggle.addEventListener('click', () => setOwnStatus(item, item.status === 'published' ? 'draft' : 'published'));
      actions.appendChild(toggle);

      if (item.status !== 'archived') {
        const archive = document.createElement('button');
        archive.type = 'button';
        archive.textContent = 'সংরক্ষণ';
        archive.addEventListener('click', () => setOwnStatus(item, 'archived'));
        actions.appendChild(archive);
      }

      // «আগের সংস্করণ দেখুন» — what this article said before the last save. The
      // versions are only fetched when the button is pressed: twenty old bodies
      // per article would otherwise ride along with every dashboard load.
      const versions = document.createElement('button');
      versions.type = 'button';
      versions.className = 'ad-own-versions';
      versions.textContent = 'আগের সংস্করণ';
      versions.addEventListener('click', () => showOwnVersions(item, versions, row));
      actions.appendChild(versions);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger';
      remove.textContent = 'মুছুন';
      remove.addEventListener('click', () => confirmOnce(remove, 'নিশ্চিত? আবার চাপুন', () => deleteOwn(item)));
      actions.appendChild(remove);

      // The same checkbox the review cards carry: ten drafts published one by one
      // used to be ten clicks.
      const pick = document.createElement('input');
      pick.type = 'checkbox';
      pick.className = 'admin-pick ad-own-pick';
      pick.dataset.pickId = String(item.id);
      pick.setAttribute('aria-label', '«' + item.title + '» বেছে নিন');
      row.append(pick, main, actions);
      ownListEl.appendChild(row);
    }
    renderOwnHistory();
    setCount('own', own.articles.filter((item) => item.status === 'draft').length);
  }

  function ownErrorText(code) {
    if (code === 'title_required') return 'শিরোনাম অন্তত তিন অক্ষরের দিন।';
    if (code === 'body_required') return 'লেখার ঘরটি খালি রাখা যাবে না।';
    if (code === 'conflict') return 'অন্য কোথাও থেকে লেখাটি বদলেছে — «সম্পাদনা» চেপে নতুন অবস্থাটি নিন।';
    if (code === 'rate_limit') return 'সার্ভার এক মিনিটে অনেক অনুরোধ পেয়েছে — এক মিনিটের মতো অপেক্ষা করে আবার সংরক্ষণ করুন। লেখাটি এই ট্যাবে রক্ষিত আছে।';
    if (code === 'unavailable') return 'সংরক্ষণাগার এখন পাওয়া যাচ্ছে না — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
    return 'সংরক্ষণ করা যায়নি — একবার আবার চেষ্টা করুন।';
  }

  async function loadOwn() {
    if (!ownEditor) return;
    ownEditor.hidden = false;
    setOwnButtons(true);
    sayOwn('লেখাগুলো আনা হচ্ছে…', 'info');
    try {
      const data = await call('/admin/own', { action: 'list' });
      own.articles = Array.isArray(data.articles) ? data.articles : [];
      own.events = Array.isArray(data.events) ? data.events : [];
      own.loaded = true;
      // The editor keeps its own article list; the search box searches it too.
      remember('own', own.articles);
      setOwnButtons(false);
      const keep = own.articles.find((item) => item.id === own.selected);
      if (keep) {
        own.rev = Number(keep.updated_at) || 0;
        setSnapshot(keep);
        renderOwnList();
        sayOwn('প্রকাশিত — সম্পাদনা করলে সাথে সাথে সাইটেও বদলাবে', keep.status === 'published' ? 'ok' : 'info');
      } else {
        loadOwnIntoEditor(null);
      }
      renderOwnHistory();
      setCount('own', own.articles.filter((item) => item.status === 'draft').length);
      renderOwnBulk();
      paintProgress();
      paintWeek();
      if (own.articles.length && mode === 'own') say(messageEl, '', '');
    } catch (error) {
      setOwnButtons(true);
      if (error.code === 'incorrect') {
        closeOn401();
        return;
      }
      sayOwn(ownErrorText(error.code), 'error');
    }
  }

  // Put one saved article into the editor's own list without a second request.
  function mergeOwnRow(row) {
    const id = Number(row && row.id);
    if (!id) return;
    const next = Object.assign({}, row, { id });
    const at = own.articles.findIndex((item) => Number(item.id) === id);
    if (at >= 0) own.articles[at] = Object.assign({}, own.articles[at], next);
    else own.articles.unshift(next);
    own.articles.sort((a, b) => (Number(b.updated_at) || 0) - (Number(a.updated_at) || 0));
    renderOwnList();
  }

  async function saveOwn(status, options) {
    const fields = ownFields();
    if (fields.title.trim().length < 3) {
      sayOwn(ownErrorText('title_required'), 'error');
      ownTitleInput?.focus();
      return null;
    }
    if (!fields.body.trim()) {
      sayOwn(ownErrorText('body_required'), 'error');
      ownBody?.focus();
      return null;
    }
    setOwnButtons(true);
    sayOwn('সংরক্ষণ করা হচ্ছে…', 'info');
    try {
      const payload = {
        action: 'save',
        id: own.selected || undefined,
        rev: own.selected ? own.rev : undefined,
        title: fields.title,
        kind: fields.kind,
        excerpt: fields.excerpt,
        source: fields.source,
        publish_at: publishAtSeconds(fields.publishAt),
        body: fields.body,
        status,
      };
      const data = await call('/admin/own', payload);
      own.selected = Number(data.id) || own.selected;
      own.rev = Number(data.updated_at) || own.rev;
      // A save that publishes is the only save that changes what the site shows,
      // so the confirmation can be exact about it.
      const published = data.status === 'published';
      // The save's own answer is the saved row; the list is patched from it instead
      // of asking the Worker for the whole collection a second time.
      mergeOwnRow(data);
      const saved = own.articles.find((item) => item.id === own.selected);
      if (saved) {
        own.selected = saved.id;
        own.rev = Number(saved.updated_at) || own.rev;
        setSnapshot(saved);
      }
      renderOwnList();
      noteRecent('own', [{ id: own.selected, title: fields.title, created_at: Math.floor(Date.now() / 1000) }]);
      sayOwn(published
        ? 'প্রকাশিত হয়েছে — «নিজের লেখা» বিভাগে এখনই দেখা যাবে'
        : status === 'archived' ? 'সংরক্ষণাগারে রাখা হয়েছে' : 'খসড়া সংরক্ষিত হয়েছে', 'ok');
      if (!options || !options.quiet) say(messageEl, '', '');
      // The tab's draft is redundant once the Worker holds the text.
      paintBuildState();
      announce('dawahx:saved');
      return data;
    } catch (error) {
      if (error.code === 'incorrect') {
        closeOn401();
        return null;
      }
      sayOwn(ownErrorText(error.code), 'error');
      return null;
    } finally {
      setOwnButtons(false);
    }
  }

  async function setOwnStatus(article, next) {
    if (next === 'archived' && !window.confirm('«' + article.title + '» সংরক্ষণাগারে সরাবেন? সাইট থেকে সরে যাবে।')) return;
    setOwnButtons(true);
    sayOwn('পরিবর্তন করা হচ্ছে…', 'info');
    try {
      // The set route answers with the changed row, so the list is patched from it
      // rather than fetched again — the same reason the save path does.
      await writeOne('own', { action: 'set', id: article.id, status: next, clear_publish_at: next === 'published', title: article.title });
      mergeOwnRow(Object.assign({}, article, { status: next }));
      const updated = own.articles.find((item) => item.id === article.id);
      if (updated && own.selected === article.id) {
        own.rev = Number(updated.updated_at) || own.rev;
        setSnapshot(updated);
      }
      renderOwnList();
      sayOwn(next === 'published' ? 'প্রকাশিত হয়েছে' : next === 'archived' ? 'সংরক্ষণাগারে সরানো হয়েছে' : 'প্রত্যাহার করা হয়েছে', 'ok');
    } catch (error) {
      sayOwn(ownErrorText(error.code), 'error');
    } finally {
      setOwnButtons(false);
    }
  }

  async function deleteOwn(article) {
    // The button armed itself already; the article's title went by before the
    // press, so nothing here re-asks in a dialog nobody reads.
    setOwnButtons(true);
    sayOwn('মোছা হচ্ছে…', 'info');
    try {
      await call('/admin/own', { action: 'delete', id: article.id });
      own.articles = own.articles.filter((item) => item.id !== article.id);
      if (own.selected === article.id) loadOwnIntoEditor(null);
      else renderOwnList();
      renderOwnHistory();
    setCount('own', own.articles.filter((item) => item.status === 'draft').length);
      sayOwn('লেখাটি মুছে ফেলা হয়েছে', 'ok');
    } catch (error) {
      sayOwn(ownErrorText(error.code), 'error');
    } finally {
      setOwnButtons(false);
    }
  }

  // Writing tools: bold and italic act on the selection inside whichever box the
  // owner is typing in, and leave the caret where it was. Markers are a nicety,
  // never required — the boxes themselves are what make a heading or a list.
  function wrapSelection(marker) {
    const area = document.activeElement;
    if (!area) return;
    const isArea = area.tagName === 'TEXTAREA';
    // A list point is an input that can hold a wrapped phrase; a heading box is
    // an input that cannot — bolding it would only put asterisks in a title.
    const isListPoint = area.tagName === 'INPUT' && area.closest && area.closest('.ad-section-row');
    if (!isArea && !isListPoint) return;
    const start = area.selectionStart ?? area.value.length;
    const end = area.selectionEnd ?? start;
    const chosen = area.value.slice(start, end);
    area.value = area.value.slice(0, start) + marker + chosen + marker + area.value.slice(end);
    const caret = start + marker.length + chosen.length;
    area.focus();
    area.setSelectionRange(caret, caret);
    area.dispatchEvent(new Event('input', { bubbles: false }));
  }

  // --- the draft in this tab -------------------------------------------------
  // A browser closed by accident used to lose the text. Every keystroke now
  // schedules one write into this tab's own storage, a second after typing stops;
  // opening the editor offers the draft back instead of replacing what is there.
  // Nothing here talks to the Worker: saving is still the button.
  let draftTimer = 0;
  let draftOffered = false;

  function keepDraft() {
    if (!window.DawahxDraft || !ownEditor || ownEditor.hidden) return;
    window.clearTimeout(draftTimer);
    draftTimer = window.setTimeout(() => {
      const fields = ownFields();
      // After a save the editor's own text is the saved text: no draft is needed.
      window.DawahxDraft.write({
        title: fields.title, body: fields.body, subtitle: fields.subtitle, id: own.selected,
      });
    }, 1000);
  }

  function offerDraft() {
    if (!window.DawahxDraft || draftOffered || !ownEditor || ownEditor.hidden) return;
    draftOffered = true;
    const draft = window.DawahxDraft.read();
    if (!draft) return;
    const fields = ownFields();
    // Only when the editor is empty, or when the draft is about the same article
    // and differs from it. Never over text the owner is already typing.
    const same = draft.id && draft.id === own.selected;
    const empty = !fields.title.trim() && !fields.body.trim();
    if (!same && !empty) return;
    if (same && draft.title === fields.title && draft.body === fields.body) return;
    const box = document.querySelector('[data-admin-draft]');
    if (!box) return;
    box.hidden = false;
    box.replaceChildren();
    const text = document.createElement('span');
    text.textContent = 'এই ট্যাবে সংরক্ষিত খসড়া আছে (' + window.DawahxDraft.age(draft.at) + ')';
    const take = document.createElement('button');
    take.type = 'button';
    take.className = 'ad-draft-take';
    take.textContent = 'ফিরিয়ে আনুন';
    take.addEventListener('click', () => {
      if (ownTitleInput) ownTitleInput.value = draft.title;
      if (ownSubtitleInput && draft.subtitle) ownSubtitleInput.value = draft.subtitle;
      if (ownBody) ownBody.value = draft.body;
      bodyToStudio(); paintStudio();
      refreshOwnPreview();
      box.hidden = true;
      sayOwn('খসড়াটি ফিরিয়ে আনা হয়েছে — «প্রকাশ করুন» চাপলে সাইটে যাবে।', 'info');
    });
    const drop = document.createElement('button');
    drop.type = 'button';
    drop.className = 'ad-draft-drop';
    drop.textContent = 'বাদ দিন';
    drop.addEventListener('click', () => {
      box.hidden = true;
      window.DawahxDraft?.clear();
    });
    box.append(text, take, drop);
  }

  // --- the studio's own controls ---------------------------------------------
  // «＋ অধ্যায় যোগ» / «＋ তথ্যসূত্র যোগ» — each press adds one block at the end,
  // and the box that appears is where the cursor goes.
  for (const button of document.querySelectorAll('[data-add-chapter]')) {
    button.addEventListener('click', (event) => { event.preventDefault(); addChapter(true); });
  }
  for (const button of document.querySelectorAll('[data-add-ref]')) {
    button.addEventListener('click', (event) => { event.preventDefault(); addRef(true); });
  }
  ownIntro?.addEventListener('input', () => {
    studio.intro = ownIntro.value;
    studioToBody(); paintOwnSummary(); refreshOwnPreview();
  });
  ownOutro?.addEventListener('input', () => {
    studio.outro = ownOutro.value;
    studioToBody(); paintOwnSummary(); refreshOwnPreview();
  });
  ownSubtitleInput?.addEventListener('input', () => { paintOwnSummary(); keepDraft(); });
  ownExcerptInput?.addEventListener('input', () => { paintOwnSummary(); });
  // «কনটেন্টের ধরন» — a প্রবন্ধ is filed as an essay and a সাধারণ পৃষ্ঠা as a
  // reference page, so the card is not decoration: it seeds the division the
  // article is saved under. The owner can still change the division afterwards;
  // the card never overwrites that once the owner has touched it.
  let kindTouched = false;
  ownKindInput?.addEventListener('change', () => { kindTouched = true; });
  for (const radio of document.querySelectorAll('input[name="own-content-type"]')) {
    radio.addEventListener('change', () => {
      if (!kindTouched && ownKindInput) {
        const wanted = radio.value === 'সাধারণ পৃষ্ঠা' ? 'অন্যান্য' : 'নিজস্ব প্রবন্ধ';
        if ([...ownKindInput.options].some((option) => option.value === wanted)) ownKindInput.value = wanted;
      }
      paintOwnSummary(); keepDraft();
    });
  }
  // «পূর্ণ preview» — the small summary card opens the real reader view below.
  ownPreviewOpen?.addEventListener('click', () => {
    if (!ownPreviewBox) return;
    ownPreviewBox.open = true;
    ownPreviewBox.scrollIntoView({ block: 'start', behavior: 'smooth' });
    refreshOwnPreview();
  });
  // পুরো লেখা একসাথে পেস্ট করলে সেটি ভূমিকা/অধ্যায়ে ভাগ হয়ে যায়।
  ownIntro?.addEventListener('paste', (event) => {
    const text = String((event.clipboardData || {}).getData ? event.clipboardData.getData('text/plain') : '');
    if (!text || !/^#{1,6}[ \t]+/m.test(text)) return; // plain prose is just prose
    event.preventDefault();
    const parsed = STUDIO.parse(text);
    studio = parsed;
    studioToBody();
    paintStudio();
    refreshOwnPreview();
    sayOwn('লেখাটি ' + ownDigits(parsed.chapters.length) + ' টি অধ্যায়ে ভাগ করা হয়েছে।', 'info');
  });

  // The division list shows the free box only when «অন্যান্য» is chosen.
  function syncKindCustom(focus) {
    if (!ownKindInput || !ownKindCustom) return;
    const other = ownKindInput.value === 'অন্যান্য';
    ownKindCustom.hidden = !other;
    if (other && focus) ownKindCustom.focus();
  }
  ownKindInput?.addEventListener('change', () => syncKindCustom(true));
  syncKindCustom(false);

  ownBody?.addEventListener('input', keepDraft);
  ownTitleInput?.addEventListener('input', keepDraft);
  // A real save makes the tab's draft redundant: the text is in the Worker now.
  document.addEventListener('dawahx:saved', () => { window.DawahxDraft?.clear(); });

  ownBody?.addEventListener('input', refreshOwnPreview);
  for (const input of [ownTitleInput, ownKindInput, ownExcerptInput, ownSourceInput, ownPublishInput]) {
    input?.addEventListener('input', refreshOwnPreview);
  }
  for (const button of document.querySelectorAll('[data-insert]')) {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      wrapSelection(button.getAttribute('data-insert'));
    });
  }
  ownNewBtn?.addEventListener('click', () => {
    if (ownDirty() && !window.confirm('সংরক্ষণ না করা পরিবর্তন মুছে যাবে। নতুন লেখা শুরু করবেন?')) return;
    loadOwnIntoEditor(null);
    ownTitleInput?.focus();
  });
  ownSaveBtn?.addEventListener('click', () => saveOwn('draft'));
  ownPublishBtn?.addEventListener('click', () => saveOwn('published'));
  ownForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    saveOwn('published');
  });
  // Nothing is lost by an accidental reload once something has been written.
  window.addEventListener('beforeunload', (event) => {
    if (own.loaded && !ownEditor?.hidden && ownDirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  async function load() {
    say(messageEl, 'লোড হচ্ছে…', 'info');
    try {
      if (mode === 'own') {
        showPanels('own');
        offerDraft();
        // The editor keeps its own list and filters; the review list below the
        // tabs would otherwise sit there empty.
        if (filtersEl) filtersEl.hidden = false;
        if (listEl) listEl.hidden = true;
        if (!own.loaded) await loadOwn();
        else renderOwnList();
        say(messageEl, '', '');
        return;
      }
      // Coming back to a review section closes the editor, or a half-written
      // article would be left sitting above the list.
      showPanels(mode);
      if (listEl) listEl.hidden = false;
      // A queue section hid the filter row; coming back to a review section puts it
      // back, so the tabs are never missing on «মন্তব্য».
      if (filtersEl) filtersEl.hidden = false;
      // One request for the section on screen: the summary route takes the status
      // the tab asked for and answers the three lists and the counts together. The
      // old per-section routes remain the fallback inside openDashboard().
      const filters = {};
      filters[mode] = status;
      const dashboard = await openDashboard(filters);
      if (!dashboard) throw Object.assign(Error('failed'), { code: 'failed' });
      rememberPaging(dashboard);
      paintMore(mode);
      loadBuiltStamp();
      remember('comments', dashboard.comments);
      remember('questions', dashboard.questions);
      remember('writings', dashboard.writings);
      if (mode === 'comments') renderComments(dashboard.comments);
      else if (mode === 'questions') renderQuestions(dashboard.questions);
      else renderWritings(dashboard.writings);
      if (dashboard.counts) {
        lastCounts = dashboard.counts;
        rememberPaging(dashboard);
        paintMore(mode);
        paintDayHead();
        paintToday(lastCounts);
        paintProgress();
        if (Array.isArray(dashboard.week) && dashboard.week.length) weekRows = dashboard.week;
        paintWeek();
        paintLog(dashboard.log);
        paintUnsub(dashboard.unsubscribed);
        setCount('questions', dashboard.counts.questions);
        setCount('writings', dashboard.counts.writings);
        setCount('own', dashboard.counts.drafts);
        setCount('comments', dashboard.comments.length);
        syncPending();
      }
      say(messageEl, '', '');
    } catch (error) {
      if (error.code === 'incorrect') {
        closeOn401();
        return;
      }
      say(messageEl, consoleErrorText(error.code), 'error');
    }
  }

  // One place that turns a refused request into one true sentence. A limit is not
  // a fault, and a deployment missing a route is not the owner's mistake either —
  // both say so, and both say what to do next. This is the honest replacement for
  // the three different «লোড করা যায়নি / চেষ্টা হয়েছে» lines that used to be shown
  // for the same cause.
  function consoleErrorText(code) {
    // A limit that survived every retry is not «একবার আবার চেষ্টা করুন»: waiting is
    // the only thing that helps, so the sentence says so and says it is not a bug.
    if (code === 'rate_limit') return 'সার্ভার এক মিনিটে অনেক অনুরোধ পেয়েছে — কিছুক্ষণ (এক মিনিটের মতো) অপেক্ষা করে আবার চেষ্টা করুন। এটি কোনো ত্রুটি নয়, এবং লেখা কিছুই হারায়নি।';
    if (code === 'unavailable') return 'সার্ভারের ডাটাবেস এখন পাওয়া যাচ্ছে না — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
    if (code === 'failed') return 'এই অংশটি লোড করা যায়নি — একবার আবার চেষ্টা করুন।';
    if (code === 'invalid_link') return 'লিংকটি ইউটিউব ভিডিওর নয় — ভিডিও পাতার ঠিকানা দিন।';
    if (code === 'title_required') return 'শিরোনাম লিখুন।';
    if (code === 'body_required') return 'লেখার মূল অংশ খালি রাখা যাবে না।';
    return 'কাজটি সম্পন্ন হয়নি — একবার আবার চেষ্টা করুন।';
  }

  // --- find -----------------------------------------------------------------
  // The box in the panel head searches every list the dashboard has loaded. A
  // result is a row with the section it came from; pressing it opens that section
  // with that row scrolled into view. No request: the rows are already here.
  let lastDash = null;
  let lastCounts = null; // the numbers the strip and the badges were last painted from
  // The newest rows of each list the console has shown. The search box searches
  // these, so after a filter click it still finds what the dashboard brought.
  const latest = { comments: [], questions: [], writings: [], own: [] };

  function reindex() {
    if (!window.DawahxFind) return;
    window.DawahxFind.load({
      comments: latest.comments,
      questions: latest.questions,
      writings: latest.writings,
      own: latest.own,
      texts: siteRows.texts,
      videos: siteRows.videos,
    });
  }

  function remember(section, rows) {
    if (rows) latest[section] = rows;
    reindex();
  }

  // Keyboard: ⌘K / Ctrl+K jumps to the search box from anywhere on the page. The
  // console has one search field, so this is a shortcut to the field the owner
  // already has — not a second, hidden palette.
  document.addEventListener('keydown', (event) => {
    const key = String(event.key || '').toLowerCase();
    if (!(key === 'k') || !(event.metaKey || event.ctrlKey)) return;
    const field = document.querySelector('[data-admin-find]');
    if (!field || !document.documentElement.matches('[data-admin-auth="in"]')) return;
    event.preventDefault();
    // Opening the section reveals the view; the review list inside it is the
    // console's own, not the router's. Both are done here so ⌘K works from the
    // overview as well as from a list, and Escape leaves it.
    if (!password) return;
    goToSection('comments');
    if (listEl) listEl.hidden = false;
    field.closest('.cm-view').hidden = false;
    window.setTimeout(() => { field.focus(); field.select?.(); }, 120);
  });

  // The four sections, by the words the owner would type for them. Bengali is
  // matched folded and by prefix, so «মন্ত» and «মন্তব্য» both reach comments.
  const SECTION_NAMES = [
    { key: 'comments', label: 'মন্তব্য', words: ['মন্তব্য', 'মন্ত', 'কমেন্ট'] },
    { key: 'questions', label: 'প্রশ্ন', words: ['প্রশ্ন', 'সওয়াল', 'প্রশ'] },
    { key: 'writings', label: 'জমা লেখা', words: ['জমা লেখা', 'জমা', 'লেখা জমা'] },
    { key: 'own', label: 'নিজের লেখা', words: ['নিজের লেখা', 'নিজের', 'এডিটর', 'editor'] },
  ];

  function sectionFor(query) {
    const fold = window.DawahxFind ? window.DawahxFind.fold : (value) => String(value || '').trim().toLowerCase();
    const typed = fold(query);
    if (!typed) return null;
    for (const section of SECTION_NAMES) {
      if (section.words.some((word) => fold(word) === typed)) return section;
    }
    // A prefix of one section only («নিজে») is a jump too; a prefix of two is not.
    for (const section of SECTION_NAMES) {
      if (section.words.some((word) => fold(word).startsWith(typed))) return section;
    }
    return null;
  }

  function renderFind(query) {
    const box = document.querySelector('[data-admin-find-results]');
    if (!box) return;
    const text = String(query || '').trim();
    if (!text) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    const found = window.DawahxFind ? window.DawahxFind.search(text, 12) : [];
    box.replaceChildren();
    box.hidden = false;
    // ⌘K should be able to *go* somewhere, not only find a message: a query that
    // is the name of a section («প্রশ্ন», «মন্তব্য», «নিজের লেখা») offers that
    // section first, so «প্রশ্ন» + Enter is one press to the queue. It never
    // replaces the results — the same word can be a reader's name as well.
    const section = sectionFor(text);
    if (section) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'ad-find-row ad-find-go';
      const tag = document.createElement('span');
      tag.className = 'ad-find-tag';
      tag.textContent = 'অংশ';
      const label = document.createElement('span');
      label.className = 'ad-find-text';
      label.textContent = section.label + ' বিভাগে যান';
      go.append(tag, label);
      go.addEventListener('click', () => {
        box.hidden = true;
        if (findInput) findInput.value = '';
        goToSection(section.key);
        // goToSection asks the router (admin-cms.js) to show the view; if that file
        // is an older copy on the device, the press would otherwise seem to do
        // nothing. Revealing the view here costs one line and cannot hide anything.
        const view = document.getElementById('cms-view-manage');
        if (view) view.hidden = false;
        if (section.key === 'own' && listEl) listEl.hidden = true;
      });
      box.appendChild(go);
    }
    // The section row is a way to go, so «some নেই» is only said about the rows:
    // typing «প্রশ্ন» with no such question still leaves the jump on screen.
    if (!found.length) {
      if (!section) {
        const empty = document.createElement('p');
        empty.className = 'ad-find-empty';
        empty.textContent = 'এই অক্ষরগুলোতে কিছু পাওয়া যায়নি।';
        box.appendChild(empty);
        return;
      }
    }
    for (const hit of found) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'ad-find-row';
      const tag = document.createElement('span');
      tag.className = 'ad-find-tag';
      tag.textContent = window.DawahxFind.label(hit.section);
      const text = document.createElement('span');
      text.className = 'ad-find-text';
      text.textContent = hit.title || hit.body;
      row.append(tag, text);
      row.addEventListener('click', () => {
        box.hidden = true;
        // A site row has its own address (a text, a video): open it. A console row
        // opens its section — not whatever list happened to be on screen.
        if (hit.href) {
          window.open(hit.href, '_blank', 'noopener');
          return;
        }
        goToSection(hit.section);
      });
      box.appendChild(row);
    }
  }

  const findInput = document.querySelector('[data-admin-find]');
  if (findInput) {
    let findTimer;
    findInput.addEventListener('input', () => {
      // One small file, read on the first search and never again.
      loadSiteRows();
      window.clearTimeout(findTimer);
      findTimer = window.setTimeout(() => renderFind(findInput.value), 120);
    });
    findInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        findInput.value = '';
        renderFind('');
        findInput.blur();
        return;
      }
      // Enter takes the first row — which is the section jump when the words are a
      // section's name, and the newest match otherwise. One press, no mouse.
      if (event.key === 'Enter') {
        const first = document.querySelector('[data-admin-find-results] .ad-find-row');
        if (!first) return;
        event.preventDefault();
        first.click();
      }
    });
  }

  // --- CSV ------------------------------------------------------------------
  // A screen is a bad place to decide twenty messages. «CSV নামান» writes the list
  // on screen to a file — the rows already in memory, no request — so the owner can
  // read it offline, or hand it to someone. It is a plain file with a BOM so Excel
  // and Google Sheets read the Bengali correctly, and every cell is quoted.
  function csvCell(value) {
    return '"' + String(value == null ? '' : value).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
  }

  function csvFor(section) {
    if (section === 'comments') {
      const head = ['id', 'নাম', 'মন্তব্য', 'লেখা', 'অবস্থা', 'সময়'];
      const rows = latest.comments.map((row) => [row.id, row.name, row.body, row.article, row.status,
        row.created_at ? new Date(row.created_at * 1000).toISOString() : '']);
      return [head, ...rows];
    }
    if (section === 'questions') {
      const head = ['id', 'নাম', 'যোগাযোগ', 'বিষয়', 'প্রশ্ন', 'উত্তর', 'অবস্থা', 'জমা', 'উত্তর দেওয়া'];
      const rows = latest.questions.map((row) => [row.id, row.name, row.contact, row.topic, row.question, row.answer,
        row.status, row.created_at ? new Date(row.created_at * 1000).toISOString() : '',
        row.answered_at ? new Date(row.answered_at * 1000).toISOString() : '']);
      return [head, ...rows];
    }
    // নিজের লেখা: এখানে «নাম» নেই, লেখক সব সময় আপনি। শরীরের পুরো লেখাও যায়,
    // যাতে CSV থেকে লেখা ফেরানো যায়।
    if (section === 'own') {
      const head = ['id', 'শিরোনাম', 'বিভাগ', 'সংক্ষিপ্ত পরিচিতি', 'অবস্থা', 'তৈরি', 'শেষ সম্পাদনা', 'প্রকাশ', 'লেখা'];
      const rows = (Array.isArray(own.articles) ? own.articles : []).map((row) => [row.id, row.title, row.kind, row.excerpt,
        row.status,
        row.created_at ? new Date(row.created_at * 1000).toISOString() : '',
        row.updated_at ? new Date(row.updated_at * 1000).toISOString() : '',
        row.publish_at ? new Date(row.publish_at * 1000).toISOString() : '',
        row.body]);
      return [head, ...rows];
    }
    const head = ['id', 'নাম', 'শিরোনাম', 'লেখা', 'অবস্থা', 'জমা'];
    const rows = latest.writings.map((row) => [row.id, row.name, row.title, row.body, row.status,
      row.created_at ? new Date(row.created_at * 1000).toISOString() : '']);
    return [head, ...rows];
  }

  // --- two-step confirm ------------------------------------------------------
  // `confirm()` is a browser dialog: easy to dismiss by reflex, impossible to
  // style, and it asks the same question whether one row or a hundred are ticked.
  // For the actions that cannot be undone, the button asks here in the page —
  // first press arms it and says exactly what will happen and to how many, second
  // press does it. Anything else (a different action, Escape, a click elsewhere, a
  // tick changing) disarms it, so an armed button is never carried into another
  // moment.
  const armed = new WeakMap();
  // The words an armed bulk button needs: the decision, not the code name.
  const bulkWords = { approved: 'অনুমোদিত', rejected: 'বাতিল', published: 'প্রকাশিত', draft: 'খসড়া', archived: 'সংরক্ষিত' };

  function disarm(button) {
    if (!button || !armed.has(button)) return;
    const state = armed.get(button);
    armed.delete(button);
    button.textContent = state.label;
    button.removeAttribute('data-armed');
    button.classList.remove('is-armed');
    if (state.timer) window.clearTimeout(state.timer);
  }

  function disarmAll() {
    for (const button of document.querySelectorAll('[data-armed]')) disarm(button);
  }

  // label: what the button says at rest; warning: what the second press will do.
  function confirmOnce(button, warning, run) {
    if (!button) { run(); return; }
    if (armed.has(button)) {
      disarm(button);
      run();
      return;
    }
    const label = button.textContent;
    button.setAttribute('data-armed', 'yes');
    button.classList.add('is-armed');
    // `warning` may be a function, so the sentence can count the rows ticked at
    // the moment of the press rather than at the moment of the click.
    button.textContent = typeof warning === 'function' ? warning() : warning;
    // Long enough to read the sentence twice, short enough not to strand an
    // armed button on a page the owner walked away from.
    const timer = window.setTimeout(() => disarm(button), 12000);
    armed.set(button, { label, timer });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') disarmAll();
  });
  document.addEventListener('click', (event) => {
    const here = event.target && event.target.closest ? event.target.closest('[data-armed]') : null;
    for (const button of document.querySelectorAll('[data-armed]')) if (button !== here) disarm(button);
  }, true);

  function downloadCsv(section, button) {
    const table = csvFor(section);
    if (table.length < 2) {
      say(messageEl, 'নামানোর মতো কিছু নেই — এই তালিকাটি খালি।', 'info');
      return;
    }
    const text = '\ufeff' + table.map((line) => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
    const stamp = new Date().toISOString().slice(0, 10);
    const name = 'dawahx-' + section + '-' + stamp + '.csv';
    try {
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      // The object URL is held by the download until it starts; releasing it at once
      // cancels the download in some browsers.
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      say(messageEl, name + ' নামানো হয়েছে (' + bnDigits(table.length - 1) + 'টি সারি)।', 'ok');
    } catch (_) {
      say(messageEl, 'ফাইল তৈরি করা যায়নি।', 'error');
    }
    if (button) button.blur();
  }

  for (const button of document.querySelectorAll('[data-admin-csv]')) {
    button.addEventListener('click', () => downloadCsv(currentSection(), button));
  }

  // --- the whole database, as one file -------------------------------------
  // Everything on this site that a reader wrote, and everything the owner wrote,
  // lives in one D1 database with no other copy anyone can reach. The CSV above is
  // a working list of the rows on screen; this is the file that could rebuild the
  // site's writing if the database were lost, so it asks the Worker for all of it —
  // every status, no limit — and names the file with the day it was taken.
  async function downloadBackup(button) {
    if (button.dataset.busy) return;
    button.dataset.busy = 'yes';
    button.textContent = 'ব্যাকআপ তৈরি হচ্ছে…';
    say(messageEl, 'সব বিষয়ের ব্যাকআপ তৈরি হচ্ছে — ডাটাবেস বড় হলে কিছুক্ষণ লাগতে পারে।', 'info');
    try {
      const data = await call('/owner/dashboard', { backup: true });
      const backup = data && data.backup;
      if (!backup || !backup.tables) throw Object.assign(Error('failed'), { code: 'failed' });
      const text = JSON.stringify(backup, null, 1);
      const stamp = String(backup.taken_at || new Date().toISOString()).slice(0, 10);
      const name = 'dawahx-backup-' + stamp + '.json';
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      // The numbers come from the file's own counts, so the sentence and the file
      // can never disagree.
      const counts = backup.counts || {};
      const pieces = [
        [counts.comments, 'মন্তব্য'], [counts.questions, 'প্রশ্ন'], [counts.submissions || counts.writings, 'জমা লেখা'],
        [counts.own_articles, 'নিজের লেখা'], [counts.owner_notes, 'নোট'],
      ].filter(([n]) => Number(n) > 0).map(([n, word]) => bnDigits(n) + 'টি ' + word);
      say(messageEl, name + ' নামানো হয়েছে' + (pieces.length ? ' — ' + pieces.join(', ') + '।' : '।'), 'ok');
    } catch (error) {
      if (error.code === 'incorrect') { closeOn401(); return; }
      say(messageEl, error.code === 'rate_limit'
        ? 'সার্ভার এক মিনিটে অনেক অনুরোধ পেয়েছে — এক মিনিটের মতো অপেক্ষা করে আবার চাপুন।'
        : 'ব্যাকআপ তৈরি করা যায়নি — আবার চেষ্টা করুন।', 'error');
    } finally {
      delete button.dataset.busy;
      button.textContent = 'সব বিষয়ের ব্যাকআপ';
    }
  }

  document.querySelector('[data-admin-backup]')?.addEventListener('click', (event) => {
    downloadBackup(event.currentTarget);
  });

  function currentSection() {
    return ['comments', 'questions', 'writings', 'own'].includes(mode) ? mode : 'comments';
  }

  // --- bulk -----------------------------------------------------------------
  // Ten messages that all say «জাযাকাল্লাহু খাইরান» are ten clicks. Each card
  // carries a checkbox; the bar appears only when at least one is ticked, so the
  // page is not permanently wearing a toolbar. The presses go in one request per
  // twenty (`/owner/actions` `batch`), and each row inside it is still run through
  // the route that owns it — so every change is individually true, individually
  // reported, and can still be undone by hand.
  function picked() {
    return [...document.querySelectorAll('.admin-pick:checked')].map((box) => Number(box.dataset.pickId)).filter(Boolean);
  }

  // The bar's own sentence: how many are ticked, and how many of them one press
  // will send. «২০» is the Worker's bound, not a number chosen here.
  const BULK_PER_PRESS = 20;

  function renderBulk() {
    const bar = document.querySelector('[data-admin-bulk]');
    if (!bar) return;
    const ids = picked();
    bar.hidden = ids.length === 0;
    const count = bar.querySelector('[data-bulk-count]');
    if (count) {
      // Bengali digits, and the number of presses it will take when the selection
      // is larger than one request can carry.
      const presses = Math.ceil(ids.length / BULK_PER_PRESS);
      count.textContent = ids.length
        ? bnDigits(ids.length) + 'টি বেছে নেওয়া হয়েছে'
          + (presses > 1 ? ' · ' + bnDigits(presses) + ' ধাপে যাবে' : '')
        : '';
    }
    // The actions that make sense depend on the section on screen.
    for (const button of bar.querySelectorAll('[data-bulk-do]')) {
      button.hidden = button.dataset.bulkFor !== mode;
    }
  }

  // «own» has its own bulk bar (publish, withdraw, archive) because its rows are
  // articles, not comments. It uses the one route that owns an article and the same
  // undo line as everything else.
  function pickedOwn() {
    return [...document.querySelectorAll('.ad-own-pick:checked')].map((box) => Number(box.dataset.pickId)).filter(Boolean);
  }

  function renderOwnBulk() {
    const bar = document.querySelector('[data-own-bulk]');
    if (!bar) return;
    const ids = pickedOwn();
    bar.hidden = ids.length === 0;
    const count = bar.querySelector('[data-own-bulk-count]');
    if (count) count.textContent = ids.length ? ids.length + 'টি লেখা বেছে নেওয়া হয়েছে' : '';
  }

  document.addEventListener('change', (event) => {
    if (event.target && event.target.classList && event.target.classList.contains('ad-own-pick')) renderOwnBulk();
  });

  async function runOwnBulk(next) {
    const ids = pickedOwn();
    if (!ids.length) return;
    const bar = document.querySelector('[data-own-bulk]');
    const count = bar && bar.querySelector('[data-own-bulk-count]');
    let done = 0;
    const before = [];
    setOwnButtons(true);
    sayOwn('সংরক্ষণ হচ্ছে… (০ / ' + bnDigits(ids.length) + ')', 'info');
    try {
      const batch = await runBatch(ids.map((id) => {
        const article = own.articles.find((row) => Number(row.id) === id) || {};
        before.push({ id, status: article.status });
        return { kind: 'own', id, status: next, title: article.title || '', clear_publish_at: next === 'published' };
      }), {
        onProgress: (n, total) => {
          if (count) count.textContent = 'সংরক্ষণ হচ্ছে… ' + bnDigits(n) + ' / ' + bnDigits(total);
          sayOwn('সংরক্ষণ হচ্ছে… (' + bnDigits(n) + ' / ' + bnDigits(total) + ')', 'info');
        },
      });
      done = batch.done;
    } catch (error) {
      if (error.code === 'incorrect') { closeOn401(); return; }
      if (!error.batchUnsupported) {
        sayOwn(ownErrorText(error.code), 'error');
        setOwnButtons(false);
        return;
      }
      // An older Worker: the same writes, one at a time.
      for (const id of ids) {
        const article = own.articles.find((row) => Number(row.id) === id);
        if (!article) continue;
        before.push({ id, status: article.status });
        try {
          await call('/admin/own', { action: 'set', id, status: next, clear_publish_at: next === 'published' });
          done += 1;
        } catch (inner) {
          if (inner.code === 'incorrect') { closeOn401(); return; }
          break;
        }
      }
    }
    setOwnButtons(false);
    if (done) {
      sayOwn(bnDigits(done) + 'টি লেখা হালনাগাদ হয়েছে।', 'ok');
      offerUndo(bnDigits(done) + 'টি লেখার অবস্থা বদলেছে', async () => {
        for (const row of before) {
          try { await call('/admin/own', { action: 'set', id: row.id, status: row.status }); } catch (_) {}
        }
        await loadOwn();
      });
    }
    for (const box of document.querySelectorAll('.ad-own-pick:checked')) box.checked = false;
    renderOwnBulk();
    await loadOwn();
  }

  for (const button of document.querySelectorAll('[data-own-bulk-do]')) {
    button.addEventListener('click', () => {
      const next = button.dataset.ownBulkDo;
      confirmOnce(button, () => bnDigits(pickedOwn().length) + 'টি লেখা ' + (bulkWords[next] || 'বদলে') + ' হবে — নিশ্চিত?',
        () => runOwnBulk(next));
    });
  }
  document.querySelector('[data-own-bulk-clear]')?.addEventListener('click', () => {
    for (const box of document.querySelectorAll('.ad-own-pick:checked')) box.checked = false;
    renderOwnBulk();
  });

  async function runBulk(next) {
    const ids = picked();
    if (!ids.length) return;
    const bar = document.querySelector('[data-admin-bulk]');
    const count = bar && bar.querySelector('[data-bulk-count]');
    if (count) count.textContent = 'সংরক্ষণ হচ্ছে… ০ / ' + ids.length;
    let done = 0;
    const restore = [...ids];
    // One request, not twenty: the Worker runs each row through the comment
    // route itself. Only a Worker too old to know the batch route falls back to
    // a press at a time — the slow way, but still correct.
    try {
      const titles = new Map((latest.comments || []).map((row) => [Number(row.id), row.body || '']));
      const batch = await runBatch(ids.map((id) => ({ kind: 'comments', id, status: next, title: titles.get(id) || '' })), {
        onProgress: (n, total) => { if (count) count.textContent = 'সংরক্ষণ হচ্ছে… ' + bnDigits(n) + ' / ' + bnDigits(total); },
      });
      done = batch.done;
    } catch (error) {
      if (error.code === 'incorrect') { closeOn401(); return; }
      if (!error.batchUnsupported) {
        say(messageEl, consoleErrorText(error.code), 'error');
        return;
      }
      for (const id of ids) {
        try {
          await call('/admin/comments', { action: 'set', id, status: next });
          done += 1;
          if (count) count.textContent = 'সংরক্ষণ হচ্ছে… ' + done + ' / ' + ids.length;
        } catch (inner) {
          if (inner.code === 'incorrect') { closeOn401(); return; }
          break;
        }
      }
    }
    say(messageEl, done === ids.length ? done + 'টি মন্তব্যে কাজ হয়েছে।' : consoleErrorText('failed'), done === ids.length ? 'ok' : 'error');
    if (done) offerUndo(done + 'টি মন্তব্যের সিদ্ধান্ত বদলেছে', async () => {
      for (const id of restore) {
        try { await call('/admin/comments', { action: 'set', id, status: 'pending' }); } catch (_) {}
      }
      load();
    });
    load();
  }

  document.addEventListener('change', (event) => {
    if (!event.target || !event.target.classList) return;
    if (!event.target.classList.contains('admin-pick') && !event.target.classList.contains('ad-own-pick')) return;
    // The armed sentence counted the ticks that were there a second ago; a
    // different set needs a different sentence, so it is disarmed.
    disarmAll();
    renderBulk();
  });
  for (const button of document.querySelectorAll('[data-bulk-do]')) {
    button.addEventListener('click', () => {
      const next = button.dataset.bulkDo;
      confirmOnce(button, () => bnDigits(picked().length) + 'টি মন্তব্য ' + (bulkWords[next] || 'বদলে') + ' হবে — নিশ্চিত?',
        () => runBulk(next));
    });
  }
  document.addEventListener('click', (event) => {
    const clear = event.target && event.target.closest && event.target.closest('[data-bulk-clear]');
    if (!clear) return;
    for (const box of document.querySelectorAll('.admin-pick:checked')) box.checked = false;
    renderBulk();
  });

  // --- keyboard -------------------------------------------------------------
  // j/k move down and up the list, a approves, r rejects, x ticks a card.
  // Nothing here fires while the owner is typing, and nothing fires with a
  // modifier held: those belong to the browser.
  function cards() {
    return [...listEl.querySelectorAll('.admin-card')].map((node) => Number(node.dataset.reviewId) || 0).filter(Boolean);
  }

  function moveFocus(step) {
    const all = [...listEl.querySelectorAll('.admin-card')];
    if (!all.length) return;
    const here = all.indexOf(document.activeElement && document.activeElement.closest ? document.activeElement.closest('.admin-card') : null);
    const next = all[Math.max(0, Math.min(all.length - 1, (here < 0 ? 0 : here) + step))];
    if (!next) return;
    next.setAttribute('tabindex', '-1');
    next.focus({ preventScroll: false });
  }

  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = (event.target && event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (event.target && event.target.isContentEditable)) return;
    if (!password) return;
    const focused = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.admin-card') : null;
    if (event.key === 'j' || event.key === 'k') {
      event.preventDefault();
      moveFocus(event.key === 'j' ? 1 : -1);
      return;
    }
    if (!focused) return;
    const id = Number(focused.dataset.reviewId);
    if (!id) return;
    if (event.key === 'a' && mode === 'comments') { event.preventDefault(); setComment(id, 'approved'); }
    else if (event.key === 'r' && mode === 'comments') { event.preventDefault(); setComment(id, 'rejected'); }
    else if (event.key === 'x') {
      event.preventDefault();
      const box = focused.querySelector('.admin-pick');
      if (box) { box.checked = !box.checked; renderBulk(); }
    }
  });

  // One function so a rail button, a tab and the router in admin-cms.js all open
  // a section the same way.
  // Every panel of the «manage» view, named once. Exactly one of them belongs to
  // the section on screen; the rest are hidden by `showPanels()`. Before this, the
  // queue sections hid the review list and their own panel but nothing hid the
  // article editor, which was left open from an earlier visit — it painted itself
  // under «পরামর্শ» and under «ব্যর্থ প্রশ্ন».
  const MANAGE_PANELS = {
    review: '[data-admin-review-list]',
    failed: '[data-admin-failed-panel]',
    suggestions: '[data-admin-suggest-panel]',
    own: '#admin-own-editor',
  };

  function showPanels(next) {
    const wanted = next === 'failed' ? 'failed'
      : next === 'suggestions' ? 'suggestions'
      : next === 'own' ? 'own'
      : 'review';
    for (const [name, selector] of Object.entries(MANAGE_PANELS)) {
      const node = document.querySelector(selector);
      if (node) node.hidden = name !== wanted;
    }
    return wanted;
  }

  function openSection(next) {
    mode = next;
    if (SECTIONS.includes(next)) rememberSection(next);
    // «ব্যর্থ প্রশ্ন» has no review list of its own: it is a queue read from KV, so
    // the review panel and its filters step aside and only the panel that fits is
    // on screen. Skipping load() matters too: the queue is read by paintFailed(),
    // so opening it must not spend a second admin request on a list it will hide.
    const queue = next === 'failed';
    // «পরামর্শ» is a queue as well, with its own panel. One function hides every
    // panel that is not this section's — including the article editor.
    const suggestQueue = next === 'suggestions';
    showPanels(next);
    // The owner's articles open on what is already public; other sections on
    // what is still waiting for a decision.
    status = mode === 'own' ? 'published' : 'pending';
    syncSections();
    setRail(false);
    if (filtersEl) filtersEl.hidden = queue || suggestQueue;
    renderFilters();
    if (queue) return paintFailed();
    if (suggestQueue) return paintSuggest();
    return load();
  }

  for (const button of [...tabs, ...modeButtons, ...viewButtons]) {
    // A rail entry that also names a panel (data-cms-view) is routed by
    // admin-cms.js, which then announces the section — one request, not two.
    if (button.dataset.cmsView) continue;
    button.addEventListener('click', () => openSection(button.dataset.mode || button.dataset.manage));
  }

  // «দ্রুত কাজ» in the overview lists the same four sections as plain rows. They
  // carry data-manage and nothing else, so nothing opened them before: the rail
  // skipped them (they are not in it) and the router only knew data-cms-view.
  for (const row of document.querySelectorAll('.ad-shortcut[data-manage]')) {
    row.addEventListener('click', (event) => {
      event.preventDefault();
      const kind = row.dataset.manage;
      if (!FILTERS[kind]) return;
      // Ask the router to show the review panel, then open the section here:
      // one click, one panel, one request.
      window.DawahxConsole?.show?.('manage', kind);
      openSection(kind);
    });
  }

  // admin-cms.js owns the panel router (overview / content / youtube / review)
  // and tells this script which review section to open.
  document.addEventListener('dawahx:section', (event) => {
    const next = event.detail && event.detail.mode;
    if (!FILTERS[next]) return;
    if (!password) {
      mode = next;
      // The panels are switched even before the password: the review list must not
      // sit under a queue panel that a bookmark opened.
      showPanels(next);
      syncSections();
      renderFilters();
      return;
    }
    openSection(next);
  });

  // The burger, Escape, the bell and the diagnostics entry are wired once, in
  // admin-cms.js, which owns the shell. Two listeners on one button ran two
  // different actions per press; that is gone.

  // «নিরাপত্তা»: what the server cannot see about a knock — the screen, the
  // browser's own timezone, the device string from Client Hints. Sent with every
  // sign-in attempt (right or wrong) so the log has it even when the attempt was
  // a person at a keyboard rather than a script. Nothing here identifies the
  // person: no fingerprinting, no canvas, no fonts — just what the browser
  // volunteers to any page.
  const securityProbe = (() => {
    let cached = null;
    return () => {
      if (cached) return cached;
      try {
        const ua = navigator.userAgent || '';
        const mobile = navigator.userAgentData
          ? navigator.userAgentData.mobile
          : /Mobi|Android|iPhone|iPad/i.test(ua);
        cached = {
          ok: 1,
          screen: (window.screen ? window.screen.width + '×' + window.screen.height : '') +
            (window.devicePixelRatio > 1 ? '@' + (Math.round(window.devicePixelRatio * 10) / 10) + 'x' : ''),
          tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '').slice(0, 60),
          device: [mobile ? 'mobile' : 'desktop',
            navigator.userAgentData && navigator.userAgentData.platform || '',
            navigator.hardwareConcurrency ? navigator.hardwareConcurrency + 'core' : '',
            navigator.deviceMemory ? navigator.deviceMemory + 'GB' : ''].filter(Boolean).join(' · ').slice(0, 200),
        };
      } catch (_) {
        cached = { ok: 0 };
      }
      return cached;
    };
  })();

  // One sign-in path for the whole page: the form's own submit, a code call from
  // admin-cms.js and a resumed session all end here, so the secret is proved by
  // exactly one request to the route that owns the check.
  async function signIn(secret) {
    password = typeof secret === 'string' && secret ? secret : passwordEl.value;
    if (!password) return say(gateStatus, 'পাসওয়ার্ড দিন।', 'error');
    enterBtn.disabled = true;
    enterBtn.dataset.busy = '';
    say(gateStatus, 'যাচাই করা হচ্ছে…', 'info');
    try {
      // One request answers the whole dashboard (pending comments, questions,
      // writings, the owner's articles). The individual routes are still asked
      // when this Worker is too old to know the summary, and never both at once.
      const dashboard = await openDashboard();
      say(gateStatus, '', '');
      passwordEl.value = '';
      // The Worker has just accepted this secret; keep it for this tab only so
      // the rest of the console and a reload do not ask for it again.
      window.DawahxAdminSession?.remember(password);
      document.documentElement?.setAttribute('data-admin-auth', 'in');
      // «সাইট সাময়িক বন্ধ»: the panel must say "now closed / now open" the moment
      // the owner is in. It costs one small read, not part of the dashboard.
      readClosed();
      panel.hidden = false;
      document.body.classList.add('admin-unlocked');
      // The other half of the console lives on this same page and un-hides with
      // the same attribute; tell it so (it is already on screen in the markup).
      announce('dawahx:unlocked');
      renderFilters();
      // The sign-in request already brought the pending list, so it is shown
      // here with no further trip: unlocking costs one request in total.
      renderComments(dashboard.comments);
      pendingTotals.comments = dashboard.comments.length;
      syncPending();
      setCount('comments', dashboard.comments.length);
      setCount('questions', dashboard.counts.questions);
      setCount('writings', dashboard.counts.writings);
      setCount('own', dashboard.counts.drafts);
      // The footer's suggestion box: the rail badge says how many are waiting. The
      // dashboard carries the number already, so a sign-in costs nothing extra —
      // and the list itself is read when the section is opened.
      if (dashboard.suggestions) paintSuggestSummary(dashboard.suggestion_counts);
      lastCounts = dashboard.counts;
      rememberPaging(dashboard);
      paintDayHead();
      paintToday(lastCounts);
      if (Array.isArray(dashboard.week) && dashboard.week.length) weekRows = dashboard.week;
      paintWeek();
      paintLog(dashboard.log);
      paintUnsub(dashboard.unsubscribed);
      lastDash = dashboard;
      // «ব্যর্থ প্রশ্ন» is a section of its own, read when it is opened (and every
      // thirty seconds while it stays open) instead of on every unlock.
      // The fallback path (an older Worker) did not carry the article list, so it
      // is the one thing still to ask for; the single-call path needs nothing.
      if (!dashboard.single) loadCounts();
      remember('comments', dashboard.comments);
      remember('questions', dashboard.questions || []);
      remember('writings', dashboard.writings || []);
      if (dashboard.own) remember('own', dashboard.own.articles);
      if (dashboard.own) {
        // The editor's own copy of the articles, filled from the same answer so
        // opening «নিজের লেখা» does not ask again.
        own.articles = dashboard.own.articles;
        own.events = dashboard.own.events;
        own.loaded = true;
        renderOwnList();
      }
      // The day's progress counts articles as well as the queue, so it is painted
      // after the articles are in hand — never before, or a published article
      // would be missing from today's numbers.
      paintProgress();
      // The greeting line confirms the password once; after a few seconds it folds
      // away so the day's work is the first thing on the screen. Bound once, so a
      // second sign-in cannot stack timers on it.
      if (!helloWire) {
        helloWire = true;
        const hello = document.querySelector('.ad-unlocked');
        if (hello) {
          hello.dataset.seen = 'no';
          window.setTimeout(() => { hello.dataset.seen = 'yes'; }, 5200);
          hello.addEventListener('click', () => { hello.dataset.seen = 'yes'; });
        }
      }
      // A shortcut from the home screen (admin.html#own) lands on that section
      // rather than on the overview, once the password has been accepted.
      const wanted = sectionFromHash();
      if (wanted) goToSection(wanted);
      // A hash typed later (or a shortcut pressed while the tab is open) is
      // followed too, and never asks for a password it does not have. Registered
      // once: signing in again must not stack a second listener.
      if (!hashListener) {
        hashListener = true;
        window.addEventListener('hashchange', () => {
          const next = sectionFromHash();
          if (next && next !== mode) goToSection(next);
        });
      }
      // Signing in is the first moment the overview is on screen, so the «is the
      // site built» line is asked for here as well as on every section open.
      loadBuiltStamp();
      say(messageEl, '');
    } catch (error) {
      password = '';
      if (error.code !== 'rate_limit') shakeGate();
      say(gateStatus, error.code === 'incorrect' ? 'পাসওয়ার্ড ঠিক নয়।' : error.code === 'rate_limit' ? 'সার্ভার এক মিনিটে অনেক অনুরোধ পেয়েছে — এক মিনিটের মতো অপেক্ষা করে আবার ঢুকুন। পাসওয়ার্ড ঠিকই আছে।' : 'সার্ভারে পৌঁছানো যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।', 'error');
    } finally {
      enterBtn.disabled = false;
      delete enterBtn.dataset.busy;
    }
  }

  gate?.addEventListener('submit', event => {
    event.preventDefault();
    signIn(passwordEl.value);
  });

  signOut?.addEventListener('click', () => {
    window.DawahxAdminSession?.clear();
    document.documentElement?.setAttribute('data-admin-auth', 'out');
    password = '';
    passwordEl.value = '';
    panel.hidden = true;
    document.body.classList.remove('admin-unlocked');
    setCount('visible', NaN);
    setCount('comments', NaN);
    setCount('questions', NaN);
    setCount('writings', NaN);
    setCount('own', NaN);
    own.loaded = false;
    own.articles = [];
    own.events = [];
    own.selected = 0;
    if (ownEditor) ownEditor.hidden = true;
    if (ownListEl) ownListEl.replaceChildren();
    if (ownPreviewEl) ownPreviewEl.replaceChildren();
    setSnapshot({});
    setOwnButtons(true);
    const bell = document.getElementById('admin-bell');
    if (bell) {
      const badge = bell.querySelector('[data-admin-count="pending"]');
      if (badge) { badge.hidden = true; badge.textContent = ''; }
    }
    say(gateStatus, 'বেরিয়ে গেছেন। আবার ঢুকতে পাসওয়ার্ড দিন।', 'info');
    passwordEl.focus();
  });

  // A session this tab already proved means
  // one password per tab, not one per page. The Worker still checks the secret:
  // a stale copy answers 401 and the gate comes back.
  // Coming back to this page in the same tab should not mean typing the secret
  // again. The Worker still decides whether it is valid: if this copy is stale,
  // the first request answers 401 and the gate comes back.
  // Opening a section from inside a list (a search result, a row of the daily
  // strip). `DawahxConsole.show` only unhides the panel — it deliberately does not
  // announce a section, because its other callers have already switched. These two
  // callers have not, so they must switch first or the panel opens on the list that
  // happened to be loaded before, which looks like the click did nothing.
  // The address carries the section (`admin.html#comments`), so the manifest's
  // shortcuts — and a bookmark, and the browser's back button — open the same
  // place. `history.replaceState` keeps one entry per section change, not two.
  const SECTIONS = ['overview', 'comments', 'questions', 'writings', 'own', 'failed', 'suggestions', 'closure', 'security'];
  let hashListener = false;
  let helloWire = false;
  function rememberSection(kind) {
    try {
      const hash = '#' + kind;
      if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
    } catch (_) {}
  }

  function sectionFromHash() {
    const kind = String(window.location.hash || '').replace(/^#/, '');
    return SECTIONS.includes(kind) ? kind : '';
  }

  function goToSection(kind) {
    if (!SECTIONS.includes(kind)) return;
    // «সাইট বন্ধকরণ» and «নিরাপত্তা» are dashboard views of their own, like the
    // overview: the review lists below own the rest.
    if (kind === 'overview' || kind === 'closure' || kind === 'security') {
      window.DawahxConsole?.show?.(kind);
      rememberSection(kind);
      if (kind === 'security') loadSecurity();
      return;
    }
    window.DawahxConsole?.show?.('manage', kind);
    rememberSection(kind);
    if (!FILTERS[kind]) return;
    if (password) { openSection(kind); return; }
    mode = kind;
    status = 'pending';
    syncSections();
    renderFilters();
  }

  // --- «আজকের অগ্রগতি» ---------------------------------------------------------
  // Today, counted from stored timestamps only: answers written today (the time
  // the answer was saved), comments and submissions read today (their own
  // timestamp), and articles published today. Nothing here is estimated and
  // nothing is a visitor figure — if a row has no timestamp it is not counted.
  function dayStart() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
  }

  function sinceToday(rows, field) {
    const start = dayStart();
    return (Array.isArray(rows) ? rows : []).filter((row) => Number(row[field]) >= start).length;
  }

  // The day panel's head reads «শুক্রবার, ৫ ডিসেম্বর» and the clock beside it. It
  // is the same pair the console used to paint in the hero card, so it is painted
  // from one place and both the head and any other slot stay in step.
  function paintDayHead() {
    const date = document.querySelector('[data-cms-today]');
    if (date) date.textContent = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'full', timeZone: 'Asia/Dhaka' }).format(new Date());
    const clock = document.querySelector('[data-cms-clock]');
    if (clock) {
      clock.textContent = new Intl.DateTimeFormat('bn-BD', { timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date()) + ' · ঢাকা';
    }
  }

  // The same honest counting, one week back. Only the article log carries an
  // instant for every action, so the week says exactly what that log can prove:
  // how many articles were published and how many were edited. Nothing else is
  // guessed — a comment's own timestamp is overwritten when it is decided, so it
  // cannot be counted by day after the fact.
  // The seven days the Worker counted, in its own words: what arrived and what was
  // answered each day. Every number is a row in a table with a timestamp, so the
  // line can be checked — nothing here is sampled or estimated. `weekRows` is
  // filled by the dashboard answer; with no answer the strip falls back to the
  // article log below, which is the one thing the page can prove by itself.
  let weekRows = [];

  function paintWeekStrip() {
    const box = document.querySelector('[data-admin-week]');
    if (!box) return;
    const rows = Array.isArray(weekRows) ? weekRows : [];
    if (!rows.length) return;
    const totals = rows.reduce((sum, row) => ({
      questions: sum.questions + (Number(row.questions) || 0),
      comments: sum.comments + (Number(row.comments) || 0),
      writings: sum.writings + (Number(row.writings) || 0),
      published: sum.published + (Number(row.published) || 0),
    }), { questions: 0, comments: 0, writings: 0, published: 0 });
    box.replaceChildren();
    const label = document.createElement('span');
    label.className = 'ad-week-label';
    label.textContent = 'শেষ সাত দিন:';
    box.appendChild(label);
    for (const pair of [
      [totals.questions, 'প্রশ্ন'], [totals.comments, 'মন্তব্য'],
      [totals.writings, 'জমা লেখা'], [totals.published, 'লেখা প্রকাশ'],
    ]) {
      if (!pair[0]) continue;
      const item = document.createElement('span');
      item.className = 'ad-week-item';
      const n = document.createElement('b');
      n.textContent = bnDigits(pair[0]);
      item.append(n, document.createTextNode(' ' + pair[1]));
      box.appendChild(item);
    }
    // An honest empty week is still a fact worth saying.
    if (!Object.values(totals).some(Boolean)) {
      box.textContent = 'শেষ সাত দিনে নতুন কিছু আসেনি।';
    }
  }

  function paintWeek() {
    const box = document.querySelector('[data-admin-week]');
    if (!box) return;
    if (Array.isArray(weekRows) && weekRows.length) {
      paintWeekStrip();
      return;
    }
    const start = dayStart() - 6 * 86400;
    const events = Array.isArray(own.events) ? own.events : [];
    const inWeek = (action) => events.filter((event) => event.action === action && Number(event.at) >= start).length;
    const published = inWeek('publish');
    const edited = inWeek('update');
    box.replaceChildren();
    if (!published && !edited) {
      box.textContent = 'শেষ সাত দিনে লেখার লগে নতুন কিছু নেই।';
      return;
    }
    const label = document.createElement('span');
    label.className = 'ad-week-label';
    label.textContent = 'শেষ সাত দিন:';
    box.appendChild(label);
    if (published) {
      const item = document.createElement('span');
      item.className = 'ad-week-item';
      const n = document.createElement('b');
      n.textContent = bnDigits(published);
      item.append(n, document.createTextNode(' লেখা প্রকাশ'));
      box.appendChild(item);
    }
    if (edited) {
      const item = document.createElement('span');
      item.className = 'ad-week-item';
      const n = document.createElement('b');
      n.textContent = bnDigits(edited);
      item.append(n, document.createTextNode(' লেখা সম্পাদনা'));
      box.appendChild(item);
    }
  }

  function paintProgress() {
    const box = document.querySelector('[data-admin-progress]');
    if (!box) return;
    const answers = sinceToday(latest.questions, 'answered_at');
    const comments = sinceToday(latest.comments, 'updated_at');
    const writings = sinceToday(latest.writings, 'updated_at');
    // Publishing is recorded in the article log with the moment it happened, so
    // «published today» is a fact even after the article is edited again later.
    const start = dayStart();
    const published = Array.isArray(own.events)
      ? own.events.filter((event) => event.action === 'publish' && Number(event.at) >= start).length
      : 0;
    const edited = Array.isArray(own.events)
      ? own.events.filter((event) => event.action === 'update' && Number(event.at) >= start).length
      : 0;
    // A cell only appears once there is something to count: an empty day shows one
    // honest sentence instead of five rows all saying «কিছু হয়নি». Nothing is
    // hidden that the owner acted on — a zero is absence, not information.
    const rows = [
      { key: 'answers', n: answers, text: 'প্রশ্নের উত্তর' },
      { key: 'comments', n: comments, text: 'মন্তব্য দেখা' },
      { key: 'writings', n: writings, text: 'জমা লেখা দেখা' },
      { key: 'published', n: published, text: 'লেখা প্রকাশ' },
      { key: 'edited', n: edited, text: 'লেখা সম্পাদনা' },
    ].filter((row) => row.n > 0);
    const total = rows.reduce((sum, row) => sum + row.n, 0);
    box.replaceChildren();
    if (!total) {
      const quiet = document.createElement('p');
      quiet.className = 'ad-progress-head';
      // Two different empty days, said differently: nothing to do yet is calm,
      // while a queue waiting is not. Which one it is comes from the counts the
      // Worker sent, not from a guess.
      const pending = Number(lastCounts && lastCounts.pending && (
        Number(lastCounts.pending.comments) + Number(lastCounts.pending.questions)
        + Number(lastCounts.pending.writings) + Number(lastCounts.pending.drafts)
      ));
      quiet.textContent = pending === 0
        ? 'আজ কিছু বাকি নেই — নতুন কিছু এলে এখানেই দেখা যাবে।'
        : 'আজ এখনো কিছু সারা হয়নি — বাঁ দিকের একটা কাজ দিয়ে শুরু করুন।';
      box.appendChild(quiet);
      return;
    }
    const head = document.createElement('p');
    head.className = 'ad-progress-head';
    head.textContent = 'আজ এখন পর্যন্ত ' + bnDigits(total) + 'টি কাজ সেরে ফেলেছেন।';
    box.appendChild(head);
    const list = document.createElement('div');
    list.className = 'ad-progress-rows';
    for (const row of rows) {
      // number on top, its name under it: a scan of the day, not a sentence to read
      const item = document.createElement('span');
      item.className = 'ad-progress-item';
      item.dataset.has = 'yes';
      const num = document.createElement('b');
      num.textContent = new Intl.NumberFormat('bn-BD').format(row.n);
      const name = document.createElement('span');
      name.textContent = row.text;
      item.append(num, name);
      list.appendChild(item);
    }
    box.appendChild(list);
  }

  // --- the «today» strip ------------------------------------------------------
  // One line at the top of the dashboard answering «what needs me now». Every
  // number is a count the Worker just returned; a row with nothing to do says so
  // instead of disappearing, so the shape of the day is always visible.
  function paintToday(counts) {
    const box = document.querySelector('[data-admin-today]');
    if (!box) return;
    const safe = counts || {};
    // The Worker now sends `pending`; an older one sent only the four totals, which
    // in this route are the pending ones anyway. Nothing is invented when neither
    // is there: the strip says it does not know.
    const known = safe.pending || (Number.isFinite(Number(safe.comments)) ? safe : null);
    if (!known) {
      box.replaceChildren();
      const unknown = document.createElement('span');
      unknown.className = 'ad-today-loading';
      unknown.textContent = 'আজকের হিসাব এখন পাওয়া যাচ্ছে না — একবার আবার চেষ্টা করুন।';
      box.appendChild(unknown);
      return;
    }
    const pending = {
      comments: known.comments,
      questions: known.questions,
      writings: known.writings,
      drafts: known.drafts,
      // Kept through the copy above: the question row uses it to say how long the
      // oldest one has waited.
      oldestQuestion: known.oldestQuestion,
    };
    const idle = !Number(pending.comments) && !Number(pending.questions) && !Number(pending.writings) && !Number(pending.drafts);
    box.replaceChildren();
    const rows = [
      { key: 'comments', n: pending.comments, tone: 'blue', text: 'মন্তব্য অনুমোদনের অপেক্ষায়', ok: 'কোনো মন্তব্য অপেক্ষায় নেই' },
      {
        key: 'questions', n: pending.questions, tone: 'purple', ok: 'সব প্রশ্নের উত্তর দেওয়া',
        // The Worker also returns when the oldest pending question arrived, so the
        // strip can say how long it has waited instead of only how many there are.
        text: pending.questions && waitedDays(pending.oldestQuestion) >= 1
          ? 'প্রশ্নের উত্তর হয়নি (সবচেয়ে পুরোনো ' + bnDigits(waitedDays(pending.oldestQuestion)) + ' দিন)'
          : 'প্রশ্নের উত্তর হয়নি',
      },
      { key: 'writings', n: pending.writings, tone: 'green', text: 'জমা লেখা দেখা হয়নি', ok: 'জমা লেখা বাকি নেই' },
      { key: 'own', n: pending.drafts, tone: 'gold', text: 'খসড়া প্রকাশ হয়নি', ok: 'কোনো খসড়া নেই' },
    ];
    // The health line is the last row and comes from the Worker it already asked.
    if (idle) {
      const done = document.createElement('p');
      done.className = 'ad-today-done';
      done.textContent = 'সব কাজ শেষ — এখন নতুন কিছু লেখার সময়।';
      box.appendChild(done);
    }
    for (const row of rows) {
      if (!Number(row.n)) {
        const quiet = document.createElement('span');
        quiet.className = 'ad-today-item is-done';
        quiet.textContent = '✓ ' + row.ok;
        box.appendChild(quiet);
        continue;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ad-today-item';
      button.dataset.tone = row.tone;
      const badge = document.createElement('b');
      badge.textContent = new Intl.NumberFormat('bn-BD').format(row.n);
      const text = document.createElement('span');
      text.textContent = row.text;
      button.append(badge, text);
      button.addEventListener('click', () => goToSection(row.key));
      box.appendChild(button);
    }
  }

  // --- «উত্তরহীন প্রশ্ন» --------------------------------------------------------
  // The Worker already writes down every question its instant answer could not
  // handle (`ai-worker/unanswered.mjs`), keeps it for thirty days and stores no
  // name and no address — the words of the question and the day. Nothing read
  // them until now. This is the supply side of the site: what people asked for
  // and did not get, which is the next article.
  // --- «ব্যর্থ প্রশ্ন» ---------------------------------------------------------
  // A section of its own, not a card on the dashboard: it is the one place the site
  // already writes down what it could not answer, and the officer's job is to work
  // through it. Every row carries three things and nothing else — the question, the
  // day, why the assistant stopped — plus «দেখা হয়েছে» and «এটা নিয়ে লিখুন».
  //
  // The mark lives on the record in KV (see `unanswered.mjs`), so it costs no table
  // and no migration, and the thirty-day expiry is untouched. A row without the mark
  // is «নতুন»: the officer has not looked at it yet.
  let failedFresh = 0;
  let failedPaintTimer = 0;

  function failedNote(text, className) {
    const note = document.createElement('p');
    note.className = className || 'ad-supply-empty';
    note.textContent = text;
    return note;
  }

  function paintFailedCounts(counts, reachable) {
    const fresh = document.querySelector('[data-admin-failed-count]');
    if (fresh) {
      const n = reachable === false ? NaN : Number(counts && counts.fresh) || 0;
      fresh.textContent = Number.isFinite(n) ? bnDigits(n) : '—';
      fresh.hidden = !(Number.isFinite(n) && n > 0);
      failedFresh = Number.isFinite(n) ? n : 0;
    }
    const summary = document.querySelector('[data-admin-failed-summary]');
    if (summary) {
      if (reachable === false) summary.textContent = 'তালিকা আনা যাচ্ছে না';
      else if (!counts || !counts.total) summary.textContent = 'কিছু নেই';
      else summary.textContent = 'নতুন ' + bnDigits(counts.fresh) + ' · মোট ' + bnDigits(counts.total) + ' (শেষ ৩০ দিন)';
    }
    const all = document.querySelector('[data-admin-failed-all]');
    if (all) all.disabled = !(counts && counts.fresh > 0);
  }

  async function paintFailed() {
    const box = document.querySelector('[data-admin-failed-list]');
    const panel = document.querySelector('[data-admin-failed-panel]');
    if (panel && mode === 'failed') panel.hidden = false;
    if (!box) return;
    let rows = [];
    let counts = null;
    try {
      const data = await call('/owner/dashboard', { failed: true });
      const failed = data && data.failed;
      rows = Array.isArray(failed && failed.rows) ? failed.rows : [];
      counts = (failed && failed.counts) || { total: rows.length, fresh: 0, seen: 0 };
      paintFailedCounts(counts, true);
    } catch (_) {
      // No answer is not «none»: the section says it could not be read, and the rail
      // badge stays empty rather than showing a zero it cannot prove.
      box.replaceChildren(failedNote('ব্যর্থ প্রশ্নের তালিকা এখন আনা যাচ্ছে না — একবার আবার চেষ্টা করুন।'));
      paintFailedCounts(null, false);
      return;
    }
    box.replaceChildren();
    if (!rows.length) {
      box.appendChild(failedNote('শেষ ৩০ দিনে এআই এমন কোনো প্রশ্নে আটকায়নি।'));
      return;
    }
    // Two groups, because the list is a queue: new first, then what was already read.
    // A quiet divider keeps the second group from looking like more of the first.
    let divided = false;
    for (const row of rows) {
      if (row.seen && !divided) {
        divided = true;
        const divider = document.createElement('li');
        divider.className = 'ad-failed-divider';
        divider.setAttribute('aria-hidden', 'true');
        divider.textContent = 'আগে দেখা হয়েছে';
        box.appendChild(divider);
      }
      box.appendChild(failedRow(row));
    }
  }

  function failedRow(row) {
    const item = document.createElement('li');
    item.className = 'ad-supply-item ad-failed-item';
    item.dataset.seen = row.seen === true ? 'true' : 'false';

    const words = document.createElement('b');
    words.textContent = String(row.question || '').slice(0, 240);
    const meta = document.createElement('small');
    // The day is the day it arrived, not an invented timestamp; the reason is the
    // Worker's own two words, in Bengali (see `reasonText`).
    meta.textContent = (row.day || 'তারিখ নেই') + ' · ' + reasonText(row.reason);
    item.append(words, meta);

    const actions = document.createElement('div');
    actions.className = 'ad-failed-actions';

    if (!row.seen) {
      const mark = document.createElement('button');
      mark.type = 'button';
      mark.className = 'ad-btn';
      mark.textContent = 'দেখা হয়েছে';
      mark.addEventListener('click', async () => {
        mark.disabled = true;
        try {
          await call('/owner/actions', { action: 'failed-seen', key: row.key });
          // Repaint from the Worker's own answer rather than editing the DOM twice:
          // one source of truth for the counts and the two groups.
          await paintFailed();
        } catch (_) {
          mark.disabled = false;
          item.appendChild(failedNote('চিহ্ন দেওয়া যায়নি — একবার আবার চেষ্টা করুন।'));
        }
      });
      actions.appendChild(mark);
    } else {
      const done = document.createElement('span');
      done.className = 'ad-failed-seen';
      done.textContent = '✓ দেখা হয়েছে';
      actions.appendChild(done);
    }

    // «এটা নিয়ে লিখুন» opens the owner's editor with the question as the seed of
    // the title. It writes nothing: the owner still has to write the piece.
    if (row.question) {
      const write = document.createElement('button');
      write.type = 'button';
      write.className = 'ad-btn';
      write.textContent = 'এটা নিয়ে লিখুন';
      write.addEventListener('click', () => {
        window.DawahxConsole?.show?.('manage', 'own');
        if (ownTitleInput && !ownTitleInput.value.trim()) ownTitleInput.value = String(row.question).slice(0, 90);
        ownBody?.focus();
      });
      actions.appendChild(write);
    }
    item.appendChild(actions);
    return item;
  }

  // The section's own controls: mark everything as read, and refresh by hand. Both
  // live in admin.js because both need the password the review panel already holds.
  document.addEventListener('click', async (event) => {
    const all = event.target.closest && event.target.closest('[data-admin-failed-all]');
    if (all) {
      all.disabled = true;
      try {
        await call('/owner/actions', { action: 'failed-seen', all: true });
      } catch (_) {
        all.disabled = false;
      }
      await paintFailed();
      return;
    }
    const refresh = event.target.closest && event.target.closest('[data-admin-failed-refresh]');
    if (refresh) {
      refresh.disabled = true;
      await paintFailed();
      refresh.disabled = false;
    }
  });

  // A question that failed five minutes ago should appear without a reload. The
  // refresh runs only while the section is on screen, so a closed panel costs
  // nothing at all.
  function startFailedClock() {
    if (failedPaintTimer) window.clearInterval(failedPaintTimer);
    failedPaintTimer = window.setInterval(() => {
      const panel = document.querySelector('[data-admin-failed-panel]');
      if (!panel || panel.hidden || !password) return;
      paintFailed();
    }, 30000);
  }
  // The clock starts the first time the section is opened and never runs before
  // that: a console sitting on «মন্তব্য» must not spend a request every thirty
  // seconds on a list nobody is reading.
  document.addEventListener('dawahx:section', (event) => {
    if (event.detail && event.detail.mode !== 'failed') return;
    paintFailed();
    startFailedClock();
  });

  // --- «পরামর্শ» ---------------------------------------------------------------
  // The footer's suggestion box, on every page of the site and open to every
  // reader: an idea for the site, or something broken on it. Nothing here is
  // published — the list is the owner's alone, read in the one dashboard request
  // the console already sends (`/owner/dashboard` carries `suggestions`).
  //
  // Three states, all real writes in D1: «অপেক্ষায়» (pending), «দেখা হয়েছে»
  // (seen — read, still worth keeping) and «বাতিল» (rejected — put away). The
  // «সংগ্রহ» tab brings the rejected ones back, so a dismissal is not a delete
  // unless the owner presses «মুছে ফেলুন» on a line of machine text.
  const SUGGEST_FILTERS = [['pending', 'অপেক্ষায়'], ['seen', 'দেখা হয়েছে'], ['rejected', 'সংগ্রহ']];
  let suggestStatus = 'pending';
  let suggestCounts = { pending: 0, seen: 0, rejected: 0 };

  // The head line and the rail badge read the same two numbers, so one function
  // paints both — at sign-in (from the dashboard's counts) and after every write.
  function paintSuggestSummary(counts) {
    if (counts) suggestCounts = counts;
    const total = (Number(suggestCounts.pending) || 0) + (Number(suggestCounts.seen) || 0) + (Number(suggestCounts.rejected) || 0);
    const summary = document.querySelector('[data-admin-suggest-summary]');
    if (summary) {
      summary.textContent = !total
        ? 'এখনও কোনো পরামর্শ আসেনি'
        : 'অপেক্ষায় ' + bnDigits(suggestCounts.pending) + ' · মোট ' + bnDigits(total);
    }
    const badge = document.querySelector('[data-admin-suggest-count]');
    if (badge) {
      badge.textContent = Number(suggestCounts.pending) > 0 ? bnDigits(suggestCounts.pending) : '';
      badge.hidden = !(Number(suggestCounts.pending) > 0);
    }
    return total;
  }

  function paintSuggestFilters() {
    const box = document.querySelector('[data-admin-suggest-filters]');
    if (!box) return;
    box.replaceChildren();
    for (const [value, label] of SUGGEST_FILTERS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label + (suggestCounts[value] ? ' (' + bnDigits(suggestCounts[value]) + ')' : '');
      button.dataset.suggestStatus = value;
      button.setAttribute('aria-pressed', value === suggestStatus ? 'true' : 'false');
      button.addEventListener('click', () => {
        suggestStatus = value;
        paintSuggestFilters();
        paintSuggest();
      });
      box.appendChild(button);
    }
  }

  function suggestNote(text, className) {
    const note = document.createElement('p');
    note.className = className || 'ad-supply-empty';
    note.textContent = text;
    return note;
  }

  async function suggestWrite(id, status, kind) {
    return writeOne('suggestions', { id, action: kind || 'set', status });
  }

  function suggestRow(row) {
    const item = document.createElement('li');
    item.className = 'ad-supply-item';
    item.dataset.suggestId = String(row.id);
    // The kind is one of the form's three fixed words; the name is optional and
    // the body is the reader's own text — all of it goes in as textContent.
    const who = document.createElement('b');
    who.textContent = (String(row.name || '').trim() || 'অতিথি') + ' · ' + String(row.kind || 'পরামর্শ');
    const words = document.createElement('small');
    words.textContent = String(row.body || '');
    words.style.whiteSpace = 'pre-wrap';
    const meta = document.createElement('small');
    meta.textContent = when(row.created_at) + ' · ' + (row.status === 'seen' ? 'দেখা হয়েছে' : row.status === 'rejected' ? 'বাতিল' : 'অপেক্ষায়');

    const actions = document.createElement('div');
    actions.className = 'ad-failed-actions';

    const act = async (button, status, done, kind) => {
      button.disabled = true;
      try {
        await suggestWrite(Number(row.id), status, kind);
        await paintSuggest();
        say(messageEl, done, 'ok');
      } catch (error) {
        button.disabled = false;
        if (error.code === 'incorrect') { closeOn401(); return; }
        item.appendChild(suggestNote('কাজটি সম্পন্ন হয়নি — একবার আবার চেষ্টা করুন।'));
      }
    };

    if (row.status === 'pending') {
      const seen = document.createElement('button');
      seen.type = 'button';
      seen.className = 'ad-btn';
      seen.textContent = 'দেখা হয়েছে';
      seen.addEventListener('click', () => act(seen, 'seen', 'দেখা হয়েছে হিসেবে চিহ্ন দেওয়া হয়েছে।'));
      actions.appendChild(seen);
    }

    if (row.status !== 'rejected') {
      // «বাতিল» — the press the owner asked for. Two steps, so a slip of the
      // thumb does not put a real suggestion away.
      const drop = document.createElement('button');
      drop.type = 'button';
      drop.className = 'ad-btn';
      drop.textContent = 'বাতিল';
      drop.addEventListener('click', () => {
        confirmOnce(drop, 'নিশ্চিত? আবার চাপুন', () => act(drop, 'rejected', 'পরামর্শটি বাতিল করা হয়েছে। «সংগ্রহ»-তে আছে।'));
      });
      actions.appendChild(drop);
    } else {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'ad-btn';
      back.textContent = 'ফিরিয়ে আনুন';
      back.addEventListener('click', () => act(back, 'pending', 'পরামর্শটি আবার তালিকায় ফিরেছে।'));
      actions.appendChild(back);
    }

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'ad-btn';
    remove.textContent = 'মুছে ফেলুন';
    remove.addEventListener('click', () => {
      confirmOnce(remove, 'নিশ্চিত? আবার চাপুন', () => act(remove, '', 'পরামর্শটি মুছে ফেলা হয়েছে।', 'delete'));
    });
    actions.appendChild(remove);

    item.append(who, words, meta, actions);
    return item;
  }

  // The list, from the dashboard's own answer. No extra route and no extra
  // request: the one `/owner/dashboard` call the console already makes for this
  // section carries `suggestions` and `suggestion_counts`.
  let suggestRows = [];

  async function paintSuggest() {
    const box = document.querySelector('[data-admin-suggest-list]');
    const panel = document.querySelector('[data-admin-suggest-panel]');
    if (panel && mode === 'suggestions') panel.hidden = false;
    if (box) {
      box.replaceChildren(suggestNote('পরামর্শ আনা হচ্ছে…'));
    }
    const visible = document.querySelector('[data-admin-suggest-visible]');
    try {
      const data = await call('/owner/dashboard', { suggestions: suggestStatus });
      const list = Array.isArray(data && data.suggestions) ? data.suggestions : [];
      suggestRows = list.filter((row) => String(row.status || 'pending') === suggestStatus);
      suggestCounts = (data && data.suggestion_counts) || { pending: 0, seen: 0, rejected: 0 };
      paintSuggestSummary();
      paintSuggestFilters();
      if (!box) return;
      box.replaceChildren();
      if (visible) visible.textContent = bnDigits(suggestRows.length);
      if (!suggestRows.length) {
        box.appendChild(suggestNote(suggestStatus === 'pending'
          ? 'এখন কোনো নতুন পরামর্শ অপেক্ষায় নেই। পাঠকেরা ফুটারের বাক্স থেকে লিখলে এখানে দেখা যাবে।'
          : suggestStatus === 'seen'
            ? 'দেখা হয়েছে বলে চিহ্নিত কোনো পরামর্শ নেই।'
            : 'বাতিল করা কোনো পরামর্শ নেই।'));
        return;
      }
      for (const row of suggestRows) box.appendChild(suggestRow(row));
    } catch (_) {
      if (box) box.replaceChildren(suggestNote('পরামর্শের তালিকা এখন আনা যাচ্ছে না — একবার আবার চেষ্টা করুন।'));
      if (visible) visible.textContent = '—';
    }
  }

  // The section's one control: ask for the list again by hand, for a suggestion
  // sent a minute ago. Nothing else is pressed here — each row's own buttons are
  // the whole job, so there is no batch to get wrong.
  document.addEventListener('click', async (event) => {
    const refresh = event.target.closest && event.target.closest('[data-admin-suggest-refresh]');
    if (!refresh) return;
    refresh.disabled = true;
    await paintSuggest();
    refresh.disabled = false;
  });

  // The panel is read when the section opens — `openSection` above is the one
  // path every entry takes (rail, shortcut row, hash), so no second listener is
  // added here: two would mean two requests for one press.

  function reasonText(reason) {
    const known = {
      no_candidates: 'মিলে যাওয়া কিছু পাওয়া যায়নি',
      low_confidence: 'আত্মবিশ্বাস কম ছিল',
      no_answer: 'উত্তর তৈরি হয়নি',
      disabled: 'ইনস্ট্যান্ট উত্তর বন্ধ ছিল',
      error: 'উত্তর দিতে গিয়ে সমস্যা হয়েছিল',
    };
    const key = String(reason || '');
    return known[key] || (key ? key : 'কারণ লেখা নেই');
  }

  // --- «কী কী করা হলো» --------------------------------------------------------
  // The change log: one line for every approval, rejection, answer or backup, with
  // the moment it happened. Read from the same dashboard answer, so it costs no
  // extra request on a page that has just loaded it.
  const LOG_WORDS = {
    comments: 'মন্তব্য', questions: 'প্রশ্ন', writings: 'জমা লেখা', own: 'নিজের লেখা',
    // The footer's suggestion box, and the two older sections whose lines used to
    // print their raw code (`failed`, `seen`, `seen-all`, `live`, `say`).
    suggestions: 'পরামর্শ', failed: 'ব্যর্থ প্রশ্ন',
    // The closure switch, which used to be missing from this log entirely.
    site_status: 'সাইটের অবস্থা',
  };
  const LOG_ACTIONS = {
    'set:approved': 'অনুমোদিত', 'set:rejected': 'বাতিল', 'set:pending': 'অপেক্ষায় ফেরানো',
    'set:accepted': 'গৃহীত', 'set:published': 'প্রকাশিত', 'set:draft': 'খসড়া',
    'set:archived': 'সংরক্ষিত', 'answer:approved': 'উত্তর দিয়ে প্রকাশিত',
    'answer:pending': 'উত্তর সংরক্ষিত', delete: 'মুছে ফেলা', backup: 'ব্যাকআপ',
    // A suggestion read, put away, or brought back — written by the section above.
    // (`set:rejected` above already says «বাতিল»; one word for both sections.)
    'set:seen': 'দেখা হয়েছে',
    // The failed-question queue's own two writes, and the old live-chat answer.
    'seen': 'দেখা হয়েছে', 'seen-all': 'সব দেখা হয়েছে', 'live': 'লাইভ চ্যাট (বন্ধ)',
    'say': 'উত্তর',
  };

  function paintLog(rows) {
    const box = document.querySelector('[data-admin-log]');
    const empty = document.querySelector('[data-admin-log-empty]');
    if (!box) return;
    const list = Array.isArray(rows) ? rows : [];
    box.replaceChildren();
    if (empty) empty.hidden = list.length > 0;
    for (const row of list.slice(0, 20)) {
      const line = document.createElement('li');
      const what = document.createElement('b');
      what.textContent = LOG_WORDS[row.kind] || String(row.kind || '');
      const did = document.createElement('i');
      did.textContent = LOG_ACTIONS[row.action] || String(row.action || '');
      const when = document.createElement('span');
      when.textContent = row.at ? whenShort(row.at) : '—';
      line.append(what, did);
      // The title is the only thing that says *what* was changed, so it is shown
      // when there is one — cut, never parsed.
      const title = String(row.title || '').trim();
      if (title) {
        const named = document.createElement('i');
        named.textContent = '· ' + title.slice(0, 60);
        line.append(named);
      }
      line.append(when);
      box.appendChild(line);
    }
  }

  // «এখন», «৩ মিনিট আগে», «গতকাল»… in the reader's own numbers.
  function whenShort(at) {
    const seconds = Math.max(0, Math.floor(Date.now() / 1000 - Number(at || 0)));
    if (!Number.isFinite(seconds)) return '—';
    if (seconds < 60) return 'এখন';
    if (seconds < 3600) return bnDigits(Math.floor(seconds / 60)) + ' মিনিট আগে';
    if (seconds < 86400) return bnDigits(Math.floor(seconds / 3600)) + ' ঘণ্টা আগে';
    if (seconds < 172800) return 'গতকাল';
    return bnDigits(Math.floor(seconds / 86400)) + ' দিন আগে';
  }

  // The day's own sentence, in the place the old strip used to say «সব কাজ শেষ».
  function paintQuiet(done) {
    const box = document.querySelector('[data-admin-progress]');
    if (!box || !done) return;
    const quiet = document.createElement('p');
    quiet.className = 'ad-progress-head';
    quiet.textContent = 'আজ কিছু বাকি নেই — নতুন প্রশ্ন এলে এখানেই দেখা যাবে।';
    box.appendChild(quiet);
  }

  // --- «যাঁরা আর চান না» -------------------------------------------------------
  // A reader can stop the site's emails with one signed link; the dashboard carries
  // the list so the owner can see it before sending anything. The link in the
  // answer is built by the Worker, never here — its signature needs the secret.
  function paintUnsub(rows) {
    const box = document.querySelector('[data-admin-unsub]');
    if (!box) return;
    const list = Array.isArray(rows) ? rows : [];
    box.replaceChildren();
    box.hidden = !list.length;
    for (const row of list.slice(0, 40)) {
      const line = document.createElement('span');
      line.className = 'ad-unsub';
      const who = document.createElement('b');
      who.textContent = String(row.email || '');
      const when = document.createElement('i');
      when.textContent = row.at ? whenShort(row.at) : '';
      line.append(who, when);
      box.appendChild(line);
    }
  }

  // --- «সাইট হালনাগাদ» --------------------------------------------------------
  // One press asks the Worker to start the «Build site data» workflow. The token
  // that starts it lives in a Worker secret; this page never sees it, and no
  // request from here names a workflow or a branch — the route has both fixed.
  let syncBusy = false;
  async function startSync(button) {
    if (syncBusy) return;
    syncBusy = true;
    const state = document.querySelector('[data-admin-sync-state]');
    button.disabled = true;
    button.textContent = 'শুরু হচ্ছে…';
    if (state) state.textContent = '';
    try {
      const data = await call('/owner/sync', {});
      const run = data && data.run;
      if (state) {
        state.textContent = run && run.number
          ? 'চালু হয়েছে — রান #' + bnDigits(run.number) + (run.status ? ' (' + run.status + ')' : '') + '। কয়েক মিনিটে শেষ হবে।'
          : 'চালু হয়েছে। Actions পাতায় অগ্রগতি দেখা যাবে।';
      }
      if (run && run.url) {
        const link = document.createElement('a');
        link.href = run.url;
        link.rel = 'noopener noreferrer';
        link.target = '_blank';
        link.textContent = 'Actions-এ দেখুন ↗';
        link.className = 'cm-note';
        state?.appendChild(document.createTextNode(' '));
        state?.appendChild(link);
      }
    } catch (error) {
      if (error.code === 'incorrect') { closeOn401(); return; }
      if (state) state.textContent = syncText(error.code);
    } finally {
      syncBusy = false;
      button.disabled = false;
      button.textContent = 'সাইটের ডেটা নতুন করে বানান';
    }
  }

  // --- «সাইট বন্ধকরণ» ---------------------------------------------------------
  // Two presses and one clock, in their own section. The Worker keeps the truth
  // (D1 `site_status`), the reader's app.js draws the notice, and this panel says
  // exactly what is going on: «এখন বন্ধ — ৩ ঘণ্টা ১০ মিনিট বাকি», «শুক্রবার ২২:০০
  // থেকে বন্ধ», or «সাইট এখন চালু». A booked window is one row too: `starts_at`
  // is when the notice begins, `until` when it lifts. Nothing is cached here, so a
  // wrong-looking state is re-read from the Worker instead of guessed at.
  const closedBox = () => document.querySelector('[data-admin-closed-state]');
  const closedMessage = () => document.querySelector('[data-admin-closed-message]');
  const closedBanner = () => document.querySelector('[data-admin-closed-banner]');
  const closedBadge = () => document.querySelector('[data-admin-closed-badge]');
  let closedBusy = false;
  let lastClosed = null;

  function closedLeft(ms) {
    const minutes = Math.max(1, Math.round(ms / 60000));
    if (minutes < 60) return bnDigits(minutes) + ' মিনিট';
    const hours = Math.floor(minutes / 60), rest = minutes % 60;
    if (hours < 24) return bnDigits(hours) + ' ঘণ্টা' + (rest ? ' ' + bnDigits(rest) + ' মিনিট' : '');
    const days = Math.floor(hours / 24), h = hours % 24;
    return bnDigits(days) + ' দিন' + (h ? ' ' + bnDigits(h) + ' ঘণ্টা' : '');
  }

  /* বাংলা তারিখ ও সময়, হাতে গড়া: «শুক্রবার, ৫ ডিসেম্বর, রাত ১০:০০». Intl-এর
     উপর ভরসা করা হয় না — কিছু ব্রাউজারে বাংলা ডেটা অসম্পূর্ণ, «10:00 PM» আসে।
     ঢাকা UTC+6, ডে-লাইট সেভিং নেই। */
  const BN_DAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
  const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই',
    'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  function partOfDay(hour) {
    if (hour < 5) return 'রাত';
    if (hour < 6) return 'ভোর';
    if (hour < 12) return 'সকাল';
    if (hour < 16) return 'দুপুর';
    if (hour < 19) return 'বিকাল';
    if (hour < 20) return 'সন্ধ্যা';
    return 'রাত';
  }
  function closedClock(ms) {
    const d = new Date(ms + 6 * 3600000);
    const hour = d.getUTCHours();
    return BN_DAYS[d.getUTCDay()] + ', ' + bnDigits(d.getUTCDate()) + ' ' + BN_MONTHS[d.getUTCMonth()] +
      ', ' + partOfDay(hour) + ' ' + bnDigits(hour % 12 === 0 ? 12 : hour % 12) + ':' +
      (d.getUTCMinutes() < 10 ? '০' : '') + bnDigits(d.getUTCMinutes());
  }

  /* A `datetime-local` value is the owner's wall clock in Dhaka, not this
     browser's: the Worker stores an absolute moment, so the two must agree even
     when the laptop is set to another country. */
  function closedFromInput(value) {
    if (!value) return 0;
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(value));
    if (!match) return 0;
    const [, y, mo, d, h, mi] = match.map(Number);
    // Bangladesh is UTC+6 and has no daylight saving: one rule, no surprises.
    return Date.UTC(y, mo - 1, d, h - 6, mi);
  }

  function closedState(data) {
    const now = Date.now();
    const until = Number(data && data.until) || 0;
    const start = Number(data && data.starts_at) || 0;
    const running = Boolean(data && data.closed) && until > now;
    const scheduled = Boolean(data && data.scheduled) && start > now;
    return { running, scheduled, until, start, reason: String((data && data.reason) || ''), now };
  }

  function paintClosed(data) {
    if (data) lastClosed = data;
    const state = closedState(data);
    const hint = closedBox();
    if (hint) {
      hint.textContent = state.running
        ? 'এখন বন্ধ — ' + closedLeft(state.until - state.now) + ' বাকি'
        : state.scheduled ? 'নির্ধারিত — ' + closedLeft(state.start - state.now) + ' পরে বন্ধ হবে'
          : 'সাইট এখন চালু';
      hint.dataset.tone = state.running ? 'closed' : state.scheduled ? 'scheduled' : 'open';
    }
    // The banner repeats the same words, larger, for whoever just opened the section.
    const banner = closedBanner();
    if (banner) {
      banner.hidden = !state.running && !state.scheduled;
      banner.dataset.tone = state.running ? 'closed' : 'scheduled';
      banner.querySelector('[data-admin-closed-banner-text]').textContent = state.running
        ? 'এখন বন্ধ — ' + closedClock(state.until) + ' পর্যন্ত (বাকি ' + closedLeft(state.until - state.now) + ')'
        : 'নির্ধারিত বন্ধ — ' + closedClock(state.start) + ' থেকে ' + closedClock(state.until) + ' পর্যন্ত';
    }
    // The rail badge tells the owner at a glance, from any section.
    const badge = closedBadge();
    if (badge) {
      badge.hidden = !state.running && !state.scheduled;
      badge.textContent = state.running ? 'বন্ধ' : 'নির্ধারিত';
    }
    const openBtn = document.querySelector('[data-admin-closed-open]');
    const closeBtn = document.querySelector('[data-admin-closed-close]');
    const cancelBtn = document.querySelector('[data-admin-closed-cancel]');
    // «চালু করুন» only means something while the site is closed (or booked);
    // «বন্ধ করুন» stays live, because booking a *different* window while one is
    // running is a real thing the owner may want to do.
    if (openBtn) openBtn.disabled = !state.running && !state.scheduled;
    if (closeBtn) closeBtn.disabled = false;
    if (cancelBtn) cancelBtn.hidden = !state.scheduled;
    return state;
  }

  function closedText(code) {
    if (code === 'too_short') return 'খুব কম সময় — অন্তত ৫ মিনিট দিন।';
    if (code === 'too_long') return 'এক চাপে সর্বোচ্চ এক বছর বন্ধ রাখা যায় — তারিখটা দেখে নিন, অথবা কম সময় দিয়ে আবার চাপুন।';
    if (code === 'too_far') return 'শুরুর সময় এক বছরের বেশি দূরে হতে পারে না — তারিখটা দেখে নিন।';
    if (code === 'invalid_window') return 'খোলার সময় শুরুর সময়ের পরে হতে হবে — দুটো তারিখ উল্টে গেছে।';
    if (code === 'invalid_time') return 'সময়টা ঠিক করে দিন — কয়েক মিনিট বা একটি তারিখ, যেকোনো একটি।';
    if (code === 'rate_limit') return 'একটু পরে আবার চাপুন — সার্ভার এক মুহূর্ত অপেক্ষা করতে বলেছে।';
    if (code === 'unavailable') return 'Worker এখন উত্তর দিচ্ছে না — কিছু বদলায়নি, সাইট আগের মতোই আছে।';
    // The one failure the owner can actually fix, and the one that looked like a
    // generic «কাজটি হলো না» when the audit migration stopped half-way: the
    // database is missing a column this build writes to.
    if (code === 'schema_outdated') return 'ডাটাবেজের কাঠামো পুরোনো — একবার D1 কনসোলে মাইগ্রেশনটি চালাতে হবে (comments-schema.sql)। কিছু বদলায়নি।';
    return 'কাজটি হলো না — একবার আবার চেষ্টা করুন।';
  }

  /* «বন্ধ-খোলার রেকর্ড» — the database's own history, newest first. The timeline
     view already hands over Dhaka time and the Bengali sentence, so this only
     decides how it looks. A failed read leaves the previous list alone: an old
     record is better than an empty one. */
  function paintClosedHistory(events) {
    const list = document.querySelector('[data-admin-closed-history]');
    const empty = document.querySelector('[data-admin-closed-history-empty]');
    const state = document.querySelector('[data-admin-closed-history-state]');
    if (!list) return;
    const rows = Array.isArray(events) ? events : [];
    list.textContent = '';
    if (empty) empty.hidden = rows.length > 0;
    if (state) state.textContent = rows.length ? bnDigits(rows.length) + 'টি সারি' : 'খালি';
    for (const event of rows) {
      const li = document.createElement('li');
      li.dataset.action = String(event.action || '');
      const when = document.createElement('time');
      // The view's `at_dhaka` is `YYYY-MM-DD HH:MM:SS` in Bangladesh time.
      when.dateTime = String(event.at ? new Date(Number(event.at) + 6 * 3600000).toISOString() : '');
      when.textContent = trimDhaka(event.at_dhaka);
      const what = document.createElement('b');
      what.textContent = String(event.what_happened || event.action || '');
      const detail = document.createElement('small');
      const bits = [];
      if (event.start_dhaka) bits.push('শুরু ' + trimDhaka(event.start_dhaka));
      if (event.open_dhaka) bits.push('খুলবে ' + trimDhaka(event.open_dhaka));
      if (event.prev_open_dhaka) bits.push('আগে ছিল ' + trimDhaka(event.prev_open_dhaka));
      if (event.reason) bits.push('কারণ: ' + event.reason);
      detail.textContent = bits.join(' · ');
      // One cell per row, not three loose children. The row is a two-column grid
      // (dot, then text), so grid auto-placement would put the first child in the
      // wide column and every later one in the dot's 10px column — which is how
      // «সাইট চালু করা হলো» once appeared one letter per line.
      const cell = document.createElement('div');
      cell.className = 'ad-closed-history-row';
      cell.append(when, what);
      if (bits.length) cell.append(detail);
      li.append(cell);
      list.append(li);
    }
  }

  /* The press must reach an open reader tab before its next poll. The console and
     the site share an origin (GitHub Pages), so one message over a `BroadcastChannel`
     wakes every other tab of this site at once — and stores nothing (this console
     never touches web storage; the truth is D1, and a tab that missed the message
     simply asks on its next poll). */
  const siteChannel = (() => {
    try {
      return typeof BroadcastChannel === 'function' ? new BroadcastChannel('dawahx-site-status') : null;
    } catch (_) { return null; }
  })();
  function announceClosed(data) {
    if (!siteChannel) return;
    try {
      siteChannel.postMessage({ at: Date.now(), closed: Boolean(data && data.closed) });
    } catch (_) { /* no channel: the reader's poll still covers it */ }
  }

  /* `2026-12-06 15:59:14` → `৬ ডিসেম্বর, ৩:৫৯` */
  function trimDhaka(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(value || ''));
    if (!match) return String(value || '');
    const [, , month, day, hour, minute] = match.map(Number);
    return bnDigits(day) + ' ' + BN_MONTHS[month - 1] + ', ' +
      partOfDay(hour) + ' ' + bnDigits(hour % 12 === 0 ? 12 : hour % 12) + ':' +
      (minute < 10 ? '০' : '') + bnDigits(minute);
  }

  async function readClosedHistory() {
    try {
      const data = await call('/owner/site-status', { action: 'history', limit: 30 });
      paintClosedHistory(data.events);
      // The same answer carries the current state, so one request keeps both panels
      // honest — the record and «এখন বন্ধ/চালু» can never disagree on screen.
      if (data && typeof data.closed === 'boolean') paintClosed(data);
    } catch (error) {
      if (error.code === 'incorrect') { closeOn401(); return; }
      const state = document.querySelector('[data-admin-closed-history-state]');
      if (state) state.textContent = 'রেকর্ড আনা যায়নি';
    }
  }

  document.querySelector('[data-admin-closed-history-refresh]')
    ?.addEventListener('click', () => readClosedHistory());

  async function readClosed() {
    try {
      paintClosed(await call('/owner/site-status', { action: 'read' }));
    } catch (error) {
      if (error.code === 'incorrect') { closeOn401(); return; }
      const hint = closedBox();
      if (hint) hint.textContent = 'অবস্থা জানা যায়নি';
    }
  }

  async function pressClosed(action, payload, say) {
    if (closedBusy || !password) return;
    closedBusy = true;
    const message = closedMessage();
    const buttons = [...document.querySelectorAll('[data-admin-closed-close],[data-admin-closed-open],[data-admin-closed-cancel]')];
    buttons.forEach((b) => { b.disabled = true; });
    if (message) message.textContent = say || 'পাঠানো হচ্ছে…';
    try {
      const data = await call('/owner/site-status', { action, ...payload });
      announceClosed(data);
      const state = paintClosed(data);
      if (message) {
        message.textContent = state.running
          ? 'সাইট বন্ধ হয়েছে — ' + closedClock(state.until) + ' এ নিজেই চালু হবে (বাকি ' + closedLeft(state.until - Date.now()) + ')।'
          : 'কাজ হয়েছে — সাইট এখন চালু, পাঠকেরা আগের মতোই সব দেখতে পাবেন।';
      }
    } catch (error) {
      if (error.code === 'incorrect') { closeOn401(); return; }
      if (message) message.textContent = closedText(error.code);
      paintClosed(await call('/owner/site-status', { action: 'read' }).catch(() => null));
    } finally {
      closedBusy = false;
      buttons.forEach((b) => { b.disabled = false; });
      paintClosed(lastClosed);
      // The press just wrote a line of history: show it without another thought.
      readClosedHistory();
    }
  }

  let closedPicked = 120;   // the highlighted length button; 2 hours by default
  document.querySelectorAll('[data-admin-closed-for]').forEach((button) => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.adminClosedFor) === closedPicked));
    button.addEventListener('click', () => {
      closedPicked = Number(button.dataset.adminClosedFor) || 120;
      document.querySelectorAll('[data-admin-closed-for]').forEach((other) => {
        other.setAttribute('aria-pressed', String(other === button));
      });
      // A picked length is "from now", so a booked start no longer applies.
      for (const name of ['[data-admin-closed-from]', '[data-admin-closed-until]']) {
        const field = document.querySelector(name);
        if (field) field.value = '';
      }
    });
  });

  // «১ ঘণ্টা পরে খুলবে» — fills the end field, keeping a start the owner typed.
  document.querySelectorAll('[data-admin-closed-open-in]').forEach((button) => {
    button.addEventListener('click', () => {
      const minutes = Number(button.dataset.adminClosedOpenIn) || 60;
      const startField = document.querySelector('[data-admin-closed-from]');
      const untilField = document.querySelector('[data-admin-closed-until]');
      const base = (startField && closedFromInput(startField.value)) || Date.now();
      if (!untilField) return;
      const at = new Date(base + minutes * 60000);
      // `datetime-local` wants the local wall clock; convert the Dhaka instant.
      const dhaka = new Date(at.getTime() + 6 * 3600000);
      untilField.value = dhaka.toISOString().slice(0, 16);
    });
  });

  document.querySelector('[data-admin-closed-close]')?.addEventListener('click', () => {
    const startField = document.querySelector('[data-admin-closed-from]');
    const untilField = document.querySelector('[data-admin-closed-until]');
    const reasonField = document.querySelector('[data-admin-closed-reason]');
    const reason = reasonField ? String(reasonField.value || '').trim() : '';
    const start = closedFromInput(startField && startField.value);
    const until = closedFromInput(untilField && untilField.value);
    // A typed window wins over the length buttons: the owner wrote it on purpose.
    if (start && until) { pressClosed('close', { from: start, until, reason }, 'নির্ধারিত করা হচ্ছে…'); return; }
    if (until) {
      if (until <= Date.now() + 60000) { if (closedMessage()) closedMessage().textContent = 'খোলার সময় ভবিষ্যতে হতে হবে।'; return; }
      pressClosed('close', { from: Date.now(), until, reason }, 'বন্ধ করা হচ্ছে…');
      return;
    }
    if (start) { if (closedMessage()) closedMessage().textContent = 'শুরুর সময়ের সাথে «আবার খুলবে» সময়টাও দিন।'; return; }
    pressClosed('close', { minutes: closedPicked, reason }, 'বন্ধ করা হচ্ছে…');
  });

  document.querySelector('[data-admin-closed-open]')?.addEventListener('click', () => pressClosed('open', {}, 'চালু করা হচ্ছে…'));

  // «নির্ধারিত বন্ধ বাতিল করুন» — the same write as «চালু করুন»: the row is
  // cleared, so a booking and a running closure are cancelled the same way.
  document.querySelector('[data-admin-closed-cancel]')?.addEventListener('click', () => pressClosed('open', {}, 'নির্ধারিত বন্ধ বাতিল হচ্ছে…'));

  // A booked closure starts on its own; the panel must not sit on stale words
  // while the owner watches it. Opening the section re-reads the Worker.
  document.addEventListener('dawahx:section', (event) => {
    const detail = (event && event.detail) || {};
    // One request, not two: the history answer carries the current state as well,
    // so entering the section paints the switch and the record from the same read.
    if (detail.mode === 'closure' || detail.view === 'closure') readClosedHistory();
  });
  // Coming back to the tab re-reads: a booked window may have started while the
  // owner was elsewhere. No timer runs in the background — the section is read
  // when it is opened, when the tab returns, and after every press.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && password) readClosed();
  });

  function syncText(code) {
    if (code === 'sync_not_configured') return 'এখনো চালু করা হয়নি — Worker-এ GITHUB_SYNC_TOKEN নামের সিক্রেট যোগ করুন (Actions: write)।';
    if (code === 'sync_denied') return 'টোকেনটি অনুমতি দিচ্ছে না — Actions: write অনুমতি দরকার।';
    if (code === 'sync_missing') return 'ওয়ার্কফ্লোটি খুঁজে পাওয়া যায়নি — টোকেনটি এই রিপো দেখতে পারে কি না দেখুন।';
    if (code === 'sync_busy') return 'সবে একবার চালানো হয়েছে — এক মিনিট পরে আবার চাপুন।';
    if (code === 'rate_limit') return 'সার্ভার এক মিনিটে অনেক অনুরোধ পেয়েছে — এক মিনিটের মতো অপেক্ষা করে আবার চাপুন।';
    return 'শুরু করা যায়নি — একবার আবার চেষ্টা করুন।';
  }

  document.querySelector('[data-admin-sync]')?.addEventListener('click', (event) => startSync(event.currentTarget));

  // The editor's own article list, fetched once, from whichever answer arrived.
  // It is asked for in one of two ways: the sign-in's summary already carried it,
  // or the fallback path did not and it is fetched here — never twice.
  async function fillOwn() {
    try {
      const data = await call('/admin/own', { action: 'list' });
      own.articles = Array.isArray(data.articles) ? data.articles : [];
      own.events = Array.isArray(data.events) ? data.events : [];
      own.loaded = true;
      setCount('own', own.articles.filter((row) => row.status === 'draft').length);
      if (mode === 'own') renderOwnList();
    } catch (_) {
      setCount('own', NaN);
    }
  }

  // The only counts still missing after a fallback sign-in: the owner's drafts.
  async function loadCounts() {
    await fillOwn();
  }

  // Both halves load this page. This script proves the secret (one request to the
  // route that owns the check) and then opens the manager half with the same
  // secret; the event carries no password, only the fact that the page is open.
  // --- «নিরাপত্তা» — কে টোকা দিল --------------------------------------------
  // The log the Worker keeps: every wrong password, every real sign-in. Read with
  // the same password and the same one-request habit as the rest of the console;
  // the answer is bounded server-side, so «আরও» is not needed and not offered.
  const SECURITY = {
    list: document.querySelector('[data-admin-security-list]'),
    empty: document.querySelector('[data-admin-security-empty]'),
    summary: document.querySelector('[data-admin-security-summary]'),
    hint: document.querySelector('[data-admin-security-hint]'),
    retention: document.querySelector('[data-admin-security-retention]'),
    refresh: document.querySelector('[data-admin-security-refresh]'),
    badge: document.querySelector('[data-admin-security-badge]'),
    worstWrap: document.querySelector('[data-admin-security-worst-wrap]'),
    worst: document.querySelector('[data-admin-security-worst]'),
    ipFilter: document.querySelector('[data-admin-security-ip-filter]'),
    ipOnly: document.querySelector('[data-admin-security-only-ip]'),
    ipText: document.querySelector('[data-admin-security-ip-text]'),
    clear: document.querySelector('[data-admin-security-clear]'),
    rows: [],
    summary: null,
    // The address a row in the table was pressed for; '' means every row.
    chosenIp: '',
    loaded: false,
  };

  // Bengali relative time, short enough for a list row: «এখন», «৫ মিনিট আগে»,
  // «২ ghণ্টা আগে», and then the date itself.
  function agoText(seconds) {
    const secs = Math.max(0, Math.floor(Date.now() / 1000 - Number(seconds || 0)));
    if (secs < 60) return 'এইমাত্র';
    const mins = Math.floor(secs / 60);
    if (mins < 60) return bnDigits(mins) + ' মিনিট আগে';
    const hours = Math.floor(mins / 60);
    if (hours < 24) return bnDigits(hours) + ' ঘণ্টা আগে';
    const days = Math.floor(hours / 24);
    if (days < 30) return bnDigits(days) + ' দিন আগে';
    return new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' })
      .format(new Date(Number(seconds) * 1000));
  }

  // The parts of a row a person actually reads. Empty values are dropped rather
  // than shown as a dash: a field Cloudflare did not send is not «অজানা», it is
  // simply absent, and a row full of dashes hides the fields that are there.
  function securityMeta(row) {
    const where = [row.city, row.region, row.country].filter(Boolean).join(', ');
    const net = [row.org, row.asn ? 'AS' + row.asn : ''].filter(Boolean).join(' · ');
    const device = [row.browser && row.browser + (row.browser_version ? ' ' + row.browser_version : ''),
      row.system && row.system + (row.system_version ? ' ' + row.system_version : ''),
      row.kind].filter(Boolean).join(' · ');
    const extra = [row.device, row.screen && 'স্ক্রিন ' + row.screen, row.client_tz, row.lang].filter(Boolean).join(' · ');
    return [where, net, device, extra].filter(Boolean);
  }

  function paintSecurity(summary = SECURITY.summary) {
    SECURITY.summary = summary;
    const list = SECURITY.list;
    if (!list) return;
    // Only failures are grown in this console, but a row written by an earlier
    // build can still say `ok`; it is filtered out rather than trusted.
    const failures = SECURITY.rows.filter((r) => r.outcome !== 'ok');
    const shown = SECURITY.chosenIp ? failures.filter((r) => r.ip === SECURITY.chosenIp) : failures;
    list.textContent = '';
    for (const row of shown) {
      const item = document.createElement('li');
      item.className = 'ad-sec-row';
      item.dataset.outcome = 'fail';
      if (Number(row.attempts) >= 3) item.dataset.burst = '1';

      const dot = document.createElement('span');
      dot.className = 'ad-sec-dot';
      dot.setAttribute('aria-hidden', 'true');
      item.append(dot);

      const what = document.createElement('div');
      what.className = 'ad-sec-what';
      const time = document.createElement('time');
      time.dateTime = new Date(Number(row.at) * 1000).toISOString();
      time.textContent = agoText(row.at);
      time.title = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium', timeStyle: 'medium' })
        .format(new Date(Number(row.at) * 1000));
      const ip = document.createElement('b');
      ip.className = 'ad-sec-ip';
      ip.textContent = row.ip ? (row.ip_hashed ? 'ছদ্মনাম ' + row.ip : row.ip) : 'IP পাওয়া যায়নি';
      const tag = document.createElement('span');
      tag.className = 'ad-sec-tag';
      tag.dataset.tone = Number(row.attempts) >= 3 ? 'bad' : 'warn';
      tag.textContent = Number(row.attempts) > 1 ? 'ভুল পাসওয়ার্ড ×' + bnDigits(row.attempts) : 'ভুল পাসওয়ার্ড';
      what.append(time, ip, tag);
      if (row.path) {
        const where2 = document.createElement('span');
        where2.className = 'ad-sec-tag';
        where2.dataset.tone = 'warn';
        where2.textContent = String(row.path).replace(/^\//, '');
        what.append(where2);
      }
      item.append(what);

      const meta = document.createElement('div');
      meta.className = 'ad-sec-meta';
      for (const part of securityMeta(row)) {
        const span = document.createElement('span');
        span.textContent = part;
        meta.append(span);
      }
      if (meta.childElementCount) item.append(meta);
      list.append(item);
    }

    // The honest empty states: nothing at all, or nothing for the chosen address.
    const none = shown.length === 0;
    if (SECURITY.empty) {
      SECURITY.empty.hidden = !none;
      SECURITY.empty.textContent = none
        ? (SECURITY.chosenIp
          ? 'এই ঠিকানা থেকে আর কোনো সারি নেই। «ফিল্টার বাতিল» চাপুন।'
          : 'এখনও কেউ ভুল পাসওয়ার্ড দিয়ে ঢোকার চেষ্টা করেনি।')
        : '';
    }

    // The chips above the list. There is no success count any more, by design:
    // a correct password writes nothing, so a «successful sign-ins: 0» chip would
    // be a lie dressed up as information.
    if (SECURITY.summary) SECURITY.summary.hidden = !summary;
    if (summary) {
      const chip = (name) => document.querySelector('[data-admin-security-chip="' + name + '"]');
      const set = (name, tone, label, value) => {
        const node = chip(name);
        if (!node) return;
        node.dataset.tone = tone;
        node.textContent = '';
        const b = document.createElement('b');
        b.textContent = value;
        node.append(label + ' ', b);
      };
      set('fails', summary.fails_1h >= 5 ? 'bad' : summary.fails_24h ? 'warn' : 'ok',
        '২৪ ঘণ্টায়:', bnDigits(summary.fails_24h));
      set('ips', summary.ips_24h >= 5 ? 'bad' : summary.ips_24h > 1 ? 'warn' : 'ok',
        'আলাদা IP:', bnDigits(summary.ips_24h));
      const last = summary.last_fail;
      set('last', last ? 'warn' : 'ok',
        'শেষ চেষ্টা:', last ? agoText(last.at) : 'কোনোটা নয়');
      if (SECURITY.hint) {
        SECURITY.hint.textContent = summary.fails_1h
          ? 'এক ঘণ্টায় ' + bnDigits(summary.fails_1h) + ' বার ভুল চেষ্টা'
          : (summary.total ? 'শান্ত' : 'কোনো চেষ্টা নেই');
      }
      paintWorst(summary.worst || []);
    }

    // The address filter bar: only shown when a table row was pressed, so it
    // never sits there doing nothing.
    if (SECURITY.ipFilter) SECURITY.ipFilter.hidden = !SECURITY.chosenIp;
    if (SECURITY.clear) SECURITY.clear.hidden = !SECURITY.chosenIp;
    if (SECURITY.ipText) SECURITY.ipText.textContent = SECURITY.chosenIp || '';

    if (SECURITY.retention && summary) {
      SECURITY.retention.hidden = false;
      SECURITY.retention.textContent = 'সর্বশেষ ' + bnDigits(SECURITY.rows.length) +
        'টি ঘটনা রাখা হয়। ' + bnDigits(summary.retention_days) +
        ' দিন পরে IP স্বয়ংক্রিয়ভাবে ছদ্মনামে বদলায়, কিন্তু ঘটনার বাকি বিবরণ থাকে।';
    }
    // A red dot on the rail when someone is hammering the door, so the owner sees
    // it without opening the section.
    if (SECURITY.badge && summary) {
      SECURITY.badge.hidden = !summary.fails_1h;
      SECURITY.badge.textContent = summary.fails_1h ? bnDigits(summary.fails_1h) : '';
    }
  }

  // The address table: who tried most often. Pressing a row filters the list
  // below to that address — the one thing a five-column table is for.
  function paintWorst(worst) {
    if (!SECURITY.worst || !SECURITY.worstWrap) return;
    SECURITY.worstWrap.hidden = worst.length === 0;
    SECURITY.worst.textContent = '';
    for (const entry of worst) {
      const tr = document.createElement('tr');
      tr.tabIndex = 0;
      if (entry.ip && entry.ip === SECURITY.chosenIp) tr.setAttribute('aria-selected', 'true');
      const cell = (text, className) => {
        const td = document.createElement('td');
        if (className) td.className = className;
        td.textContent = text || '—';
        return td;
      };
      const count = document.createElement('td');
      count.className = 'ad-sec-count';
      count.textContent = bnDigits(entry.fails);
      if (entry.fails >= 3) count.dataset.hot = '1';
      tr.append(
        cell(entry.hashed ? 'ছদ্মনাম ' + entry.ip : entry.ip),
        cell([entry.city, entry.country].filter(Boolean).join(', ')),
        cell(entry.org),
        count,
        cell(agoText(entry.last)),
      );
      const choose = () => {
        SECURITY.chosenIp = SECURITY.chosenIp === entry.ip ? '' : entry.ip;
        paintSecurity();
      };
      tr.addEventListener('click', choose);
      tr.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); }
      });
      SECURITY.worst.append(tr);
    }
  }

  async function loadSecurity() {
    if (!password) return;
    if (SECURITY.hint) SECURITY.hint.textContent = 'পড়া হচ্ছে…';
    try {
      const data = await call('/admin/security', { limit: 200 });
      SECURITY.rows = Array.isArray(data.log) ? data.log : [];
      SECURITY.loaded = true;
      paintSecurity(data.summary || null);
    } catch (error) {
      if (SECURITY.hint) SECURITY.hint.textContent = error.code === 'rate_limit'
        ? 'একটু পরে আবার দেখুন' : 'পড়া যায়নি';
    }
  }

  if (SECURITY.refresh) SECURITY.refresh.addEventListener('click', () => loadSecurity());
  // The address table is the filter now; the checkbox only repeats the state it
  // set, so it can be cleared from the same bar that announced it.
  if (SECURITY.ipOnly) SECURITY.ipOnly.addEventListener('change', () => {
    if (!SECURITY.ipOnly.checked) { SECURITY.chosenIp = ''; paintSecurity(); }
  });
  if (SECURITY.clear) SECURITY.clear.addEventListener('click', () => {
    SECURITY.chosenIp = '';
    if (SECURITY.ipOnly) SECURITY.ipOnly.checked = false;
    paintSecurity();
  });

  // Merged, not replaced: admin-cms.js hangs the panel router (`show`) on the
  // same object, and this script loads after it. Overwriting here used to drop
  // the router, which is why the overview's quick rows did nothing.
  // For the tests (and for any future console script): the closure section's own
  // two helpers, which read and write the Worker's one row.
  window.DawahxConsole = Object.assign(window.DawahxConsole || {}, {
    signIn, goToSection,
    closure: {
      read: () => readClosed(),
      press: (action, payload) => pressClosed(action, payload || {}),
      history: () => readClosedHistory(),
    },
    // «লগইন লগ»: the section's own reader and filter, so a test (or a future
    // console script) can drive it without simulating a rail click.
    security: {
      read: () => loadSecurity(),
      filter: (ip) => { SECURITY.chosenIp = ip || ''; paintSecurity(); },
      rows: () => SECURITY.rows.slice(),
    },
  });

  async function resume() {
    const remembered = window.DawahxAdminSession?.password;
    // Never take over a session that is already being used on this page.
    if (!remembered || password) return;
    say(gateStatus, 'আবার যাচাই করা হচ্ছে…', 'info');
    // The same path as a typed password: one request, and on failure the card
    // comes back with its own words instead of a flash of an open page.
    await signIn(remembered);
    if (!password) say(gateStatus, 'আবার পাসওয়ার্ড দিন।', 'info');
  }

  syncSections();
  renderFilters();
  resume();
})();
