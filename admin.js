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
  const tabs = [...document.querySelectorAll('[data-mode]')];
  const gateStatus = gate?.querySelector('[data-admin-status]');
  const messageEl = document.querySelector('[data-admin-message]');
  const modeButtons = [...document.querySelectorAll('.ad-link[data-mode]')];
  const counts = new Map([...document.querySelectorAll('[data-admin-count]')].map(el => [el.dataset.adminCount, el]));
  const rail = document.getElementById('admin-rail');
  const burger = document.getElementById('admin-burger');
  const signOut = document.getElementById('admin-signout');
  const jump = document.querySelector('[data-admin-jump="diagnostics"]');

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

  // A wrong password shakes the gate once; the motion is purely decorative.
  function shakeGate() {
    if (!gate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    gate.classList.remove('is-error');
    void gate.offsetWidth;
    gate.classList.add('is-error');
    window.setTimeout(() => gate.classList.remove('is-error'), 700);
  }

  async function call(path, payload) {
    const res = await fetch(BASE + path, {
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
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw Object.assign(Error('incorrect'), { code: 'incorrect' });
    if (res.status === 429) throw Object.assign(Error('rate_limit'), { code: 'rate_limit' });
    if (!res.ok) throw Object.assign(Error('failed'), { code: data.error || 'failed' });
    return data;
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

  // The rail and the count cards both mirror state that only this script knows:
  // which section is open, and how many rows each pending list returned. They
  // hold the same data-* hooks, so one write updates every copy.
  function setCount(name, value) {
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
    for (const button of [...modeButtons, ...tabs]) {
      button.setAttribute('aria-pressed', button.dataset.mode === mode ? 'true' : 'false');
    }
  }

  function setRail(open) {
    document.body.classList.toggle('ad-rail-open', open);
    burger?.setAttribute('aria-expanded', open ? 'true' : 'false');
    let scrim = document.querySelector('.ad-scrim');
    if (open && !scrim) {
      scrim = document.createElement('div');
      scrim.className = 'ad-scrim';
      scrim.addEventListener('click', () => setRail(false));
      document.body.appendChild(scrim);
    } else if (!open && scrim) {
      scrim.remove();
    }
  }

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
        load();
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
      const meta = `${item.article} · ${item.name || 'অতিথি'} · ${when(item.created_at)} · ${item.status}`;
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
      const meta = [item.name, item.email ? '(' + item.email + ')' : '', item.section, when(item.created_at), item.status, item.note ? 'নোট: ' + item.note : '']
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
        'জমা: ' + when(item.created_at), item.status,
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

  async function load() {
    say(messageEl, 'লোড হচ্ছে…', 'info');
    try {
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
        panel.hidden = true;
        password = '';
        shakeGate();
        say(gateStatus, 'পাসওয়ার্ড ঠিক নয়।', 'error');
        return;
      }
      say(messageEl, error.code === 'rate_limit' ? 'অনেকবার চেষ্টা হয়েছে; একটু পরে আবার করুন।' : 'লোড করা যায়নি।', 'error');
    }
  }

  for (const button of [...tabs, ...modeButtons]) {
    button.addEventListener('click', () => {
      mode = button.dataset.mode;
      status = 'pending';
      syncSections();
      setRail(false);
      renderFilters();
      load();
    });
  }

  burger?.addEventListener('click', () => setRail(!document.body.classList.contains('ad-rail-open')));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') setRail(false);
  });
  document.querySelector('[data-admin-jump="review"]')?.addEventListener('click', () => {
    setRail(false);
    document.querySelector('.ad-grid .ad-panel')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  document.getElementById('admin-bell')?.addEventListener('click', () => {
    setRail(false);
    document.querySelector('.ad-grid .ad-panel')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  jump?.addEventListener('click', () => {
    setRail(false);
    const box = document.getElementById('admin-diagnostics');
    if (!box || box.hidden) return say(gateStatus, 'আগে পাসওয়ার্ড দিয়ে ঢুকুন।', 'info');
    box.open = true;
    box.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });

  gate?.addEventListener('submit', async event => {
    event.preventDefault();
    password = passwordEl.value;
    if (!password) return say(gateStatus, 'পাসওয়ার্ড দিন।', 'error');
    enterBtn.disabled = true;
    enterBtn.dataset.busy = '';
    say(gateStatus, 'যাচাই করা হচ্ছে…', 'info');
    try {
      await call('/admin/comments', { action: 'list', status: 'pending' });
      say(gateStatus, '', '');
      passwordEl.value = '';
      panel.hidden = false;
      document.body.classList.add('admin-unlocked');
      renderFilters();
      await load();
    } catch (error) {
      password = '';
      if (error.code !== 'rate_limit') shakeGate();
      say(gateStatus, error.code === 'incorrect' ? 'পাসওয়ার্ড ঠিক নয়।' : error.code === 'rate_limit' ? 'অনেকবার চেষ্টা হয়েছে; একটু পরে আবার করুন।' : 'সংযোগ করা যায়নি।', 'error');
    } finally {
      enterBtn.disabled = false;
      delete enterBtn.dataset.busy;
    }
  });

  signOut?.addEventListener('click', () => {
    password = '';
    passwordEl.value = '';
    panel.hidden = true;
    document.body.classList.remove('admin-unlocked');
    setCount('visible', NaN);
    setCount('comments', NaN);
    setCount('questions', NaN);
    setCount('writings', NaN);
    const bell = document.getElementById('admin-bell');
    if (bell) {
      const badge = bell.querySelector('[data-admin-count="pending"]');
      if (badge) { badge.hidden = true; badge.textContent = ''; }
    }
    say(gateStatus, 'বেরিয়ে গেছেন। আবার ঢুকতে পাসওয়ার্ড দিন।', 'info');
    passwordEl.focus();
  });

  syncSections();
  renderFilters();
})();
