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
  const pendingTotals = { comments: NaN, questions: NaN, writings: NaN };
  let mode = 'comments';
  let status = 'pending';

  const FILTERS = {
    comments: [['pending', 'অনুমোদনের অপেক্ষায়'], ['approved', 'অনুমোদিত'], ['rejected', 'বাতিল']],
    questions: [['pending', 'উত্তরের অপেক্ষায়'], ['approved', 'প্রকাশিত'], ['rejected', 'বাতিল']],
    writings: [['pending', 'নতুন জমা'], ['accepted', 'গৃহীত'], ['rejected', 'বাতিল']],
    own: [['published', 'প্রকাশিত'], ['draft', 'খসড়া'], ['archived', 'সংরক্ষিত']],
  };

  const timeFormat = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
  const when = seconds => {
    const at = Number(seconds) * 1000;
    return Number.isFinite(at) && at > 0 ? timeFormat.format(new Date(at)) : '';
  };

  function say(target, text, tone) {
    if (!target) return;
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

  // The whole dashboard from one request, with an honest fallback.
  //
  // `/owner/dashboard` is the fast path: one password check and one answer for
  // comments, questions, writings and the owner's articles. A Worker deployed
  // before that route answers 404 (the origin gate lets it through because the
  // token header is valid), and then the four older lists are asked instead —
  // slowly, but never wrong. `single` tells the caller which happened so the
  // counts are not asked for a second time.
  async function openDashboard() {
    try {
      const data = await call('/owner/dashboard', {});
      return {
        single: true,
        comments: Array.isArray(data.comments) ? data.comments : [],
        counts: {
          comments: Array.isArray(data.comments) ? data.comments.length : 0,
          questions: Number(data.counts && data.counts.questions) || 0,
          writings: Number(data.counts && data.counts.writings) || 0,
          drafts: Number(data.counts && data.counts.drafts) || 0,
        },
        own: Array.isArray(data.articles)
          ? { articles: data.articles, events: Array.isArray(data.events) ? data.events : [] }
          : null,
      };
    } catch (error) {
      // A refused password is the owner's business; everything else (an old
      // Worker, a route that has not been deployed) falls back to the lists.
      if (error.code === 'incorrect') throw error;
      const [comments, questions, writings] = await Promise.all([
        call('/admin/comments', { action: 'list', status: 'pending' }),
        call('/admin/questions', { action: 'list', status: 'pending' }),
        call('/admin/writings', { action: 'list', status: 'pending' }),
      ]);
      return {
        single: false,
        comments: Array.isArray(comments.comments) ? comments.comments : [],
        counts: {
          comments: Array.isArray(comments.comments) ? comments.comments.length : 0,
          questions: Array.isArray(questions.questions) ? questions.questions.length : 0,
          writings: Array.isArray(writings.submissions) ? writings.submissions.length : 0,
          drafts: NaN,
        },
        own: null,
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
        status = value;
        renderFilters();
        // The owner's own articles are already in memory; filtering them must
        // not spend an admin request or a rate-limit token.
        if (mode === 'own') renderOwnList();
        else load();
      });
      filtersEl.appendChild(button);
    }
  }

  function card(title, meta, text, actions) {
    const wrap = document.createElement('article');
    wrap.className = 'admin-card';
    wrap.classList.add('is-fresh');
    const head = document.createElement('h3');
    head.textContent = title;
    const info = document.createElement('p');
    info.className = 'admin-meta';
    info.textContent = meta;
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
      button.addEventListener('click', action.run);
      row.appendChild(button);
    }
    wrap.append(head, info, body, row);
    return wrap;
  }

  async function setComment(id, next) {
    say(messageEl, 'সংরক্ষণ হচ্ছে…', 'info');
    try {
      await call('/admin/comments', { action: 'set', id, status: next });
      say(messageEl, 'সংরক্ষণ হয়েছে।', 'ok');
      load();
    } catch (error) {
      say(messageEl, error.code === 'rate_limit' ? 'একটু পরে আবার চেষ্টা করুন।' : 'সংরক্ষণ করা যায়নি।', 'error');
    }
  }

  async function deleteComment(id) {
    if (!confirm('এই মন্তব্যটি সম্পূর্ণ মুছে ফেলবেন?')) return;
    say(messageEl, 'মুছে ফেলা হচ্ছে…', 'info');
    try {
      await call('/admin/comments', { action: 'delete', id });
      say(messageEl, 'মুছে ফেলা হয়েছে।', 'ok');
      load();
    } catch (_) {
      say(messageEl, 'মুছে ফেলা যায়নি।', 'error');
    }
  }

  async function setWriting(id, next, note) {
    say(messageEl, 'সংরক্ষণ হচ্ছে…', 'info');
    try {
      await call('/admin/writings', { action: 'set', id, status: next, note: note || '' });
      say(messageEl, next === 'accepted' ? 'গৃহীত হিসেবে চিহ্নিত। প্রকাশ করতে tools/manual/ দিয়ে আমদানি করুন।' : 'সংরক্ষণ হয়েছে।', 'ok');
      load();
    } catch (_) {
      say(messageEl, 'সংরক্ষণ করা যায়নি।', 'error');
    }
  }

  function renderComments(comments) {
    listEl.replaceChildren();
    setCount('visible', comments.length);
    setCount('comments', comments.length);
    noteRecent('comments', comments);
    if (!comments.length) {
      const empty = document.createElement('p');
      empty.className = 'admin-empty';
      empty.textContent = 'এই অবস্থায় কোনো মন্তব্য নেই।';
      listEl.appendChild(empty);
      return;
    }
    for (const item of comments) {
      const meta = `${item.article || item.page || 'সাইটের পাতা'} · ${item.name || 'অতিথি'} · ${when(item.created_at)} · ${statusLabel(item.status)}`;
      listEl.appendChild(card(item.name || 'অতিথি', meta, item.body, [
        item.status !== 'approved' ? { label: 'অনুমোদন করুন', className: 'ok', run: () => setComment(item.id, 'approved') } : null,
        item.status !== 'rejected' ? { label: 'বাতিল করুন', className: 'no', run: () => setComment(item.id, 'rejected') } : null,
        { label: 'মুছুন', run: () => deleteComment(item.id) },
      ]));
    }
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
        item.status !== 'accepted' ? { label: 'গৃহীত', className: 'ok', run: () => setWriting(item.id, 'accepted') } : null,
        item.status !== 'rejected' ? { label: 'বাতিল', className: 'no', run: () => setWriting(item.id, 'rejected') } : null,
        { label: 'নোট লিখুন', run: () => { const note = prompt('এই জমার জন্য নিজের নোট (শুধু আপনি দেখবেন):', item.note || ''); if (note !== null) setWriting(item.id, item.status, note); } },
      ];
      listEl.appendChild(card(item.title, meta, item.body, actions));
    }
  }

  /* প্রশ্নের উত্তর লিখে এক চাপে প্রকাশ: উত্তর ও অনুমোদন একসাথে যায়, তাই
     «অনুমোদিত কিন্তু উত্তরের ঘর ফাঁকা» অবস্থা তৈরি হতে পারে না। */
  function answerEditor(item) {
    const box = document.createElement('div');
    box.className = 'admin-answer';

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

    const bar = document.createElement('div');
    bar.className = 'admin-answer-bar';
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

    bar.appendChild(publish);
    if (unpublish) bar.appendChild(unpublish);
    box.append(label, field, bar);
    return box;
  }

  async function saveAnswer(id, answer, next, button) {
    if (button) {
      button.disabled = true;
      button.dataset.busy = '';
    }
    say(messageEl, 'সংরক্ষণ হচ্ছে…', 'info');
    try {
      await call('/admin/questions', { action: 'answer', id, answer, status: next });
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
    if (!confirm('এই প্রশ্নটি সম্পূর্ণ মুছে ফেলবেন?')) return;
    say(messageEl, 'মুছে ফেলা হচ্ছে…', 'info');
    try {
      await call('/admin/questions', { action: 'delete', id });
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
        item.status === 'approved' ? 'প্রকাশিত: ' + when(item.answered_at) : '']
        .filter(Boolean).join(' · ');
      // Named `entry`: `const card = card(...)` would reference the binding
      // before it is initialised and throw at runtime.
      const entry = card(item.question, meta, item.answer || 'উত্তর এখনো লেখা হয়নি।', [
        item.status !== 'rejected' ? { label: 'বাতিল', className: 'no', run: () => setQuestionStatus(item.id, 'rejected') } : null,
        { label: 'প্রশ্নটি মুছুন', run: () => deleteQuestion(item.id) },
      ]);
      entry.appendChild(answerEditor(item));
      listEl.appendChild(entry);
    }
  }

  async function setQuestionStatus(id, next) {
    say(messageEl, 'সংরক্ষণ হচ্ছে…', 'info');
    try {
      await call('/admin/questions', { action: 'set', id, status: next });
      say(messageEl, next === 'approved' ? 'প্রকাশিত হয়েছে।' : 'সংরক্ষণ হয়েছে।', 'ok');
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
  const ownCountEl = document.querySelector('[data-own-count]');
  const ownTotalEl = document.querySelector('[data-own-total]');
  const ownSaveBtn = document.getElementById('own-save-draft');
  const ownPublishBtn = document.getElementById('own-publish');
  const ownNewBtn = document.getElementById('own-new');
  const markdown = window.DawahxMarkdown;

  const ownDigits = (n) => new Intl.NumberFormat('bn-BD').format(n);

  function sayOwn(text, tone) {
    say(ownStateEl, text, tone);
  }

  function ownFields() {
    return {
      title: ownTitleInput ? ownTitleInput.value.trim() : '',
      kind: ownKindInput ? ownKindInput.value.trim() : '',
      excerpt: ownExcerptInput ? ownExcerptInput.value.trim() : '',
      source: ownSourceInput ? ownSourceInput.value.trim() : '',
      publishAt: ownPublishInput ? ownPublishInput.value : '',
      body: ownBody ? ownBody.value : '',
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
    if (ownKindInput) ownKindInput.value = own.snapshot.kind;
    if (ownExcerptInput) ownExcerptInput.value = own.snapshot.excerpt;
    if (ownSourceInput) ownSourceInput.value = own.snapshot.source;
    if (ownPublishInput) ownPublishInput.value = own.snapshot.publishAt;
    if (ownBody) ownBody.value = own.snapshot.body;
    refreshOwnPreview();
  }

  function refreshOwnPreview() {
    const fields = ownFields();
    if (ownCountEl) ownCountEl.textContent = ownDigits(fields.body.trim().length) + ' অক্ষর · ' + ownDigits(fields.title.trim().length) + ' শিরোনামে';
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
      setCount('own', own.articles.filter((item) => item.status === 'draft').length);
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

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'danger';
      remove.textContent = 'মুছুন';
      remove.addEventListener('click', () => deleteOwn(item));
      actions.appendChild(remove);

      row.append(main, actions);
      ownListEl.appendChild(row);
    }
    setCount('own', own.articles.filter((item) => item.status === 'draft').length);
  }

  function ownErrorText(code) {
    if (code === 'title_required') return 'শিরোনাম অন্তত তিন অক্ষরের দিন।';
    if (code === 'body_required') return 'লেখার ঘরটি খালি রাখা যাবে না।';
    if (code === 'conflict') return 'অন্য কোথাও থেকে লেখাটি বদলেছে — «সম্পাদনা» চেপে নতুন অবস্থাটি নিন।';
    if (code === 'rate_limit') return 'সার্ভার এই মুহূর্তে বেশি অনুরোধ পেয়েছে — কয়েক সেকেন্ড পরে আবার সংরক্ষণ করুন।';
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
      setCount('own', own.articles.filter((item) => item.status === 'draft').length);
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
      await call('/admin/own', { action: 'set', id: article.id, status: next, clear_publish_at: next === 'published' });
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
    if (!window.confirm('«' + article.title + '» সম্পূর্ণ মুছে ফেলবেন? এটি ফেরানো যাবে না।')) return;
    setOwnButtons(true);
    sayOwn('মোছা হচ্ছে…', 'info');
    try {
      await call('/admin/own', { action: 'delete', id: article.id });
      own.articles = own.articles.filter((item) => item.id !== article.id);
      if (own.selected === article.id) loadOwnIntoEditor(null);
      else renderOwnList();
      setCount('own', own.articles.filter((item) => item.status === 'draft').length);
      sayOwn('লেখাটি মুছে ফেলা হয়েছে', 'ok');
    } catch (error) {
      sayOwn(ownErrorText(error.code), 'error');
    } finally {
      setOwnButtons(false);
    }
  }

  // Writing tools: insert the marker around the selection (or at the caret) and
  // keep the caret where the owner was typing.
  function insertMarker(marker) {
    if (!ownBody) return;
    const start = ownBody.selectionStart ?? ownBody.value.length;
    const end = ownBody.selectionEnd ?? start;
    const value = ownBody.value;
    const before = value.slice(0, start);
    const chosen = value.slice(start, end);
    const after = value.slice(end);
    let text;
    let caret;
    if (marker === '## ' || marker === '- ' || marker === '> ') {
      const lineStart = before.lastIndexOf('\n') + 1;
      const atLineStart = lineStart === start;
      text = value.slice(0, atLineStart ? lineStart : start) + marker + value.slice(atLineStart ? lineStart : start);
      caret = (atLineStart ? lineStart : start) + marker.length + (atLineStart ? 0 : chosen.length);
    } else {
      text = before + marker + chosen + marker + after;
      caret = start + marker.length + chosen.length + (chosen ? marker.length : 0);
    }
    ownBody.value = text;
    ownBody.focus();
    ownBody.setSelectionRange(caret, caret);
    refreshOwnPreview();
  }

  ownBody?.addEventListener('input', refreshOwnPreview);
  for (const input of [ownTitleInput, ownKindInput, ownExcerptInput, ownSourceInput, ownPublishInput]) {
    input?.addEventListener('input', refreshOwnPreview);
  }
  for (const button of document.querySelectorAll('[data-insert]')) {
    button.addEventListener('click', (event) => {
      event.preventDefault();
      insertMarker(button.dataset.insert);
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
        if (ownEditor) ownEditor.hidden = false;
        // The editor keeps its own list and filters; the review list below the
        // tabs would otherwise sit there empty.
        if (filtersEl) filtersEl.hidden = false;
        if (listEl) listEl.hidden = true;
        if (!own.loaded) await loadOwn();
        else renderOwnList();
        say(messageEl, '', '');
        return;
      }
      if (ownEditor) ownEditor.hidden = true;
      if (listEl) listEl.hidden = false;
      if (mode === 'comments') {
        const data = await call('/admin/comments', { action: 'list', status });
        renderComments(Array.isArray(data.comments) ? data.comments : []);
      } else if (mode === 'questions') {
        const data = await call('/admin/questions', { action: 'list', status });
        renderQuestions(Array.isArray(data.questions) ? data.questions : []);
      } else {
        const data = await call('/admin/writings', { action: 'list', status });
        renderWritings(Array.isArray(data.submissions) ? data.submissions : []);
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
    if (code === 'rate_limit') return 'সার্ভার এই মুহূর্তে বেশি অনুরোধ পেয়েছে — কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।';
    if (code === 'unavailable') return 'সার্ভারের ডাটাবেস এখন পাওয়া যাচ্ছে না — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
    if (code === 'failed') return 'এই অংশটি লোড করা যায়নি — একবার আবার চেষ্টা করুন।';
    return 'লোড করা যায়নি — একবার আবার চেষ্টা করুন।';
  }

  // One function so a rail button, a tab and the router in admin-cms.js all open
  // a section the same way.
  function openSection(next) {
    mode = next;
    // The owner's articles open on what is already public; other sections on
    // what is still waiting for a decision.
    status = mode === 'own' ? 'published' : 'pending';
    syncSections();
    setRail(false);
    renderFilters();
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
      syncSections();
      renderFilters();
      return;
    }
    openSection(next);
  });

  // The burger, Escape, the bell and the diagnostics entry are wired once, in
  // admin-cms.js, which owns the shell. Two listeners on one button ran two
  // different actions per press; that is gone.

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
      // The fallback path (an older Worker) did not carry the article list, so it
      // is the one thing still to ask for; the single-call path needs nothing.
      if (!dashboard.single) loadCounts();
      if (dashboard.own) {
        // The editor's own copy of the articles, filled from the same answer so
        // opening «নিজের লেখা» does not ask again.
        own.articles = dashboard.own.articles;
        own.events = dashboard.own.events;
        own.loaded = true;
        renderOwnList();
      }
      say(messageEl, '');
    } catch (error) {
      password = '';
      if (error.code !== 'rate_limit') shakeGate();
      say(gateStatus, error.code === 'incorrect' ? 'পাসওয়ার্ড ঠিক নয়।' : error.code === 'rate_limit' ? 'সার্ভার এই মুহূর্তে বেশি অনুরোধ পেয়েছে — কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।' : 'সার্ভারে পৌঁছানো যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।', 'error');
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
  // Merged, not replaced: admin-cms.js hangs the panel router (`show`) on the
  // same object, and this script loads after it. Overwriting here used to drop
  // the router, which is why the overview's quick rows did nothing.
  window.DawahxConsole = Object.assign(window.DawahxConsole || {}, { signIn });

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
