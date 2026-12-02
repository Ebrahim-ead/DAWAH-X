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

  let password = '';
  let mode = 'comments';
  let status = 'pending';

  const FILTERS = {
    comments: [['pending', 'অনুমোদনের অপেক্ষায়'], ['approved', 'অনুমোদিত'], ['rejected', 'বাতিল']],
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

  async function load() {
    say(messageEl, 'লোড হচ্ছে…', 'info');
    try {
      if (mode === 'comments') {
        const data = await call('/admin/comments', { action: 'list', status });
        renderComments(Array.isArray(data.comments) ? data.comments : []);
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

  tabs.forEach(tab => tab.addEventListener('click', () => {
    mode = tab.dataset.mode;
    status = 'pending';
    tabs.forEach(other => other.setAttribute('aria-pressed', other === tab ? 'true' : 'false'));
    renderFilters();
    load();
  }));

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

  renderFilters();
})();
