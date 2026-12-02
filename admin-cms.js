/* cms.html — the management half of the console.
 *
 * One page, six views: the dashboard, the content library, the YouTube sync,
 * mমন্তব্য / প্রশ্নোত্তর / জমা পড়া লেখা management. Everything it shows is a real
 * number from a real file or a real HTTP answer:
 *
 *   content-index.json / content-history.json  the site's own counters, built by
 *                                              tools/build-content-index.cjs
 *   POST /admin/comments|questions|writings|own  the same guarded routes admin.html uses
 *   GET  /version, /comments                     diagnostics
 *
 * The password is never written to a file, a URL or web storage. It travels to
 * the Worker in the body and as the origin-gate token, exactly as admin.html
 * does it, and the shared session keeps it in this tab's memory only.
 */
(() => {
  'use strict';
  const BASE = 'https://dawahx-assistant.www-mdrazu55555.workers.dev';
  // Hooks are looked up by bare id or by attribute selector, both through $.
  const $ = (key) => (key[0] === '[' || key[0] === '.' ? document.querySelector(key) : document.getElementById(key));
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const gate = $('cms-gate');
  const passwordEl = $('cms-password');
  const enterBtn = $('cms-enter');
  const signOutBtn = $('cms-signout');
  const app = $('cms-app');
  const gateStatus = document.querySelector('[data-cms-status]');
  const rail = $('admin-rail');
  const burger = $('admin-burger');
  const session = window.DawahxAdminSession;

  let password = '';
  let index = null;
  let dayHistory = null; // daily video counts; named apart from window.history
  let view = 'overview';
  let manageKind = 'comments';

  const bn = (value) => (Number.isFinite(Number(value)) ? new Intl.NumberFormat('bn-BD').format(Number(value)) : '—');
  const timeFormat = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
  const when = (seconds) => {
    const at = Number(seconds) * 1000;
    return Number.isFinite(at) && at > 0 ? timeFormat.format(new Date(at)) : '—';
  };
  const today = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'full', timeZone: 'Asia/Dhaka' });

  function say(target, text, tone) {
    if (!target) return;
    target.textContent = text || '';
    target.dataset.tone = tone || '';
  }

  // --- talking to the Worker ------------------------------------------------
  async function call(path, payload) {
    const res = await fetch(BASE + path, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', ...(password ? { 'X-Dawahx-Token': encodeURIComponent(password) } : {}) },
      body: JSON.stringify({ password, ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw Object.assign(Error('incorrect'), { code: 'incorrect' });
    if (res.status === 429) throw Object.assign(Error('rate_limit'), { code: 'rate_limit' });
    if (!res.ok) throw Object.assign(Error('failed'), { code: data.error || 'failed' });
    session?.touch();
    return data;
  }

  // --- the shell ------------------------------------------------------------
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

  // --- ভিডিও: a pasted link becomes a video on the site ------------------
  function videoRow(video) {
    const row = document.createElement('div');
    row.className = 'cm-owner-video';
    const thumb = document.createElement('img');
    thumb.loading = 'lazy';
    thumb.decoding = 'async';
    thumb.alt = '';
    const id = encodeURIComponent(video.id);
    thumb.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
    thumb.addEventListener('error', () => { thumb.remove(); });
    const copy = document.createElement('div');
    const title = document.createElement('b');
    title.textContent = video.title || 'শিরোনামহীন ভিডিও';
    const meta = document.createElement('small');
    meta.textContent = [video.channel, video.added_at ? when(video.added_at) + ' যোগ হয়েছে' : ''].filter(Boolean).join(' · ');
    copy.append(title, meta);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'সরান';
    remove.addEventListener('click', () => removeVideo(video, remove));
    row.append(thumb, copy, remove);
    return row;
  }

  function renderOwnerVideos(list) {
    const box = document.querySelector('[data-cms-owner-videos]');
    if (!box) return;
    box.replaceChildren();
    const count = document.querySelector('[data-cms-owner-videos-count]');
    if (count) count.textContent = list.length ? `${bn(list.length)}টি যোগ করা হয়েছে` : '';
    if (!list.length) {
      const empty = document.createElement('p');
      empty.className = 'cm-empty';
      empty.textContent = 'এখনও কিছু যোগ করা হয়নি। উপরের ঘরে ইউটিউবের লিংক দিলেই সাইটের ভিডিও পাতায় সবার আগে দেখা যাবে।';
      box.appendChild(empty);
      return;
    }
    for (const video of list) box.appendChild(videoRow(video));
  }

  async function loadOwnerVideos() {
    try {
      const data = await call('/admin/videos', { action: 'list' });
      renderOwnerVideos(Array.isArray(data.videos) ? data.videos : []);
    } catch (error) {
      if (error.code === 'incorrect') return lock();
      // An older deployment without the route: say so instead of pretending.
      renderOwnerVideos([]);
      const count = document.querySelector('[data-cms-owner-videos-count]');
      if (count) count.textContent = error.code === 'unavailable'
        ? 'ডাটাবেস বা নতুন Worker এখনও যুক্ত হয়নি'
        : 'তালিকা আনা যায়নি';
    }
  }

  async function addVideo(event) {
    event.preventDefault();
    const field = $('cms-video-url');
    const button = $('cms-video-add');
    const message = document.querySelector('[data-cms-video-message]');
    const value = (field?.value || '').trim();
    if (!value) return say(message, 'আগে ইউটিউবের লিংক দিন।', 'error');
    button.disabled = true;
    say(message, 'যোগ করা হচ্ছে…', 'info');
    try {
      const data = await call('/admin/videos', { action: 'add', url: value });
      field.value = '';
      say(message, data.looked_up === false
        ? 'যোগ হয়েছে — শিরোনাম ইউটিউব থেকে আনা যায়নি, ভিডিওটি আইডি দিয়েই দেখাবে।'
        : 'যোগ হয়েছে — videos.html-এ সবার আগে দেখা যাচ্ছে।', 'ok');
      await loadOwnerVideos();
      noteActivity('ভিডিও যোগ হয়েছে', data.video?.title || value, 'purple');
    } catch (error) {
      say(message,
        error.code === 'invalid_link' ? 'এটি ইউটিউবের লিংক নয়। watch / youtu.be / shorts / live লিংক দিন।'
          : error.code === 'rate_limit' ? 'অনেকবার চেষ্টা — এক মিনিট পরে।'
            : error.code === 'unavailable' ? 'ভিডিও রাখার জায়গা এখনও যুক্ত হয়নি (D1 টেবিল / নতুন Worker)।'
              : 'যোগ করা যায়নি।', 'error');
    } finally {
      button.disabled = false;
    }
  }

  async function removeVideo(video, button) {
    if (!window.confirm('«' + (video.title || video.id) + '» সাইটের তালিকা থেকে সরাবেন?')) return;
    button.disabled = true;
    try {
      await call('/admin/videos', { action: 'delete', id: video.id });
      await loadOwnerVideos();
      noteActivity('ভিডিও সরানো হয়েছে', video.title || video.id, 'gold');
    } catch (_) {
      button.disabled = false;
      say(document.querySelector('[data-cms-video-message]'), 'সরানো যায়নি।', 'error');
    }
  }

  function syncNav() {
    for (const button of $$('[data-cms-view]')) {
      const on = button.dataset.cmsView === view
        && (button.dataset.cmsView !== 'manage' || button.dataset.manage === manageKind);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function show(next, kind) {
    view = next;
    if (kind) manageKind = kind;
    for (const section of $$('.cm-view')) {
      section.hidden = section.id !== 'cms-view-' + next;
    }
    syncNav();
    setRail(false);
    const url = view === 'overview' ? 'cms.html' : 'cms.html#' + view + (view === 'manage' ? '/' + manageKind : '');
    history.replaceState(null, '', url);
    if (view === 'manage') loadManage();
    if (view === 'youtube') loadOwnerVideos();
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  // --- rendering the index --------------------------------------------------
  function paintCommon() {
    if (!index) return;
    const sources = index.sources || {};
    const put = (name, value) => {
      for (const node of $$(`[data-cms-stat="${name}"]`)) node.textContent = bn(value);
    };
    put('scripture', (sources.quran || 0) + (sources.hadith || 0));
    put('writing', (sources.fatwa || 0) + (sources.articles || 0));
    put('questions', sources.questions);
    put('videos', sources.videos);
    for (const name of ['quran', 'hadith', 'fatwa', 'articles', 'books', 'texts']) put(name, sources[name]);
    for (const node of $$('[data-cms-note="scripture"]')) {
      node.textContent = `কুরআন ${bn(sources.quran)} · হাদিস ${bn(sources.hadith)}`;
    }
    for (const node of $$('[data-cms-note="writing"]')) {
      node.textContent = `ফতোয়া ${bn(sources.fatwa)} · প্রবন্ধ ${bn(sources.articles)}`;
    }
    for (const node of $$('[data-cms-note="videos"]')) {
      node.textContent = `সর্বশেষ ২৪ ঘণ্টায় ${bn(index.videos?.day)}টি`;
    }
    for (const node of $$('[data-cms-video]')) node.textContent = bn(index.videos?.[node.dataset.cmsVideo]);
    for (const node of $$('[data-cms-count="videos-day"]')) node.textContent = index.videos?.day ? bn(index.videos.day) : '';
    const stamp = document.querySelector('[data-cms-stamp]');
    if (stamp) stamp.textContent = index.generated ? new Date(index.generated).toLocaleString('bn-BD', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  }

  const LIBRARY = [
    { key: 'quran', page: 'quran.html', tone: 'green', icon: 'book', name: 'আল-কুরআন', note: 'সূরা ও আয়াত — অডিওসহ পড়ার পাতা' },
    { key: 'hadith', page: 'hadith.html', tone: 'blue', icon: 'list', name: 'হাদিস সংগ্রহ', note: 'كتاب অনুযায়ী সাজানো, মূল সনদসহ' },
    { key: 'fatwa', page: 'fatwa.html', tone: 'purple', icon: 'help', name: 'ইসলামিক ফতোয়া', note: 'প্রশ্নভিত্তিক সংক্ষিপ্ত উত্তর' },
    { key: 'articles', page: 'topics.html', tone: 'gold', icon: 'doc', name: 'প্রবন্ধ ও গবেষণা', note: 'বিষয়ভিত্তিক দীর্ঘ পাঠ' },
    { key: 'books', page: 'islamic-books.html', tone: 'green', icon: 'book', name: 'বই ও রিডার', note: 'PDF সংগ্রহ, পাতা ধরে পড়া যায়' },
    { key: 'questions', page: 'answers.html', tone: 'blue', icon: 'help', name: 'প্রশ্নোত্তর', note: 'পাঠকের প্রশ্ন ও অনুমোদিত উত্তর' },
    { key: 'videos', page: 'videos.html', tone: 'purple', icon: 'play', name: 'ইউটিউব ভিডিও', note: 'ছয় চ্যানেলের সংকলন, স্বয়ংক্রিয় সিঙ্ক' },
  ];
  // Each icon is a list of plain SVG shapes; the helper below creates them as
  // real elements. No markup string is ever assigned to innerHTML.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    book: [['path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H19v18H6.5A2.5 2.5 0 0 1 4 18.5v-13Z', 'stroke-linejoin': 'round' }],
      ['path', { d: 'M8 3v18', 'stroke-linecap': 'round' }]],
    list: [['path', { d: 'M5 4h9l5 5v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z', 'stroke-linejoin': 'round' }],
      ['path', { d: 'M13 4v5h5M8.5 13h7M8.5 17h5', 'stroke-linecap': 'round' }]],
    help: [['circle', { cx: '12', cy: '12', r: '9' }],
      ['path', { d: 'M9.3 9a2.7 2.7 0 1 1 3.9 2.4c-.8.5-1.2 1-1.2 2', 'stroke-linecap': 'round' }],
      ['path', { d: 'M12 17h.01', 'stroke-linecap': 'round' }]],
    doc: [['path', { d: 'M5 4h9l5 5v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z', 'stroke-linejoin': 'round' }],
      ['path', { d: 'M13 4v5h5', 'stroke-linejoin': 'round' }]],
    play: [['rect', { height: '13', rx: '4', width: '19', x: '2.5', y: '5.5' }],
      ['path', { d: 'm10 9.5 4.5 2.5-4.5 2.5z', 'stroke-linejoin': 'round' }]],
  };

  function icon(name) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of ICONS[name] || []) {
      const shape = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attrs)) shape.setAttribute(key, value);
      svg.appendChild(shape);
    }
    return svg;
  }

  function libraryRow(entry, total, extra) {
    const row = document.createElement('a');
    row.className = 'cm-lib-row';
    row.href = entry.page;
    row.dataset.tone = entry.tone;
    const badge = document.createElement('span');
    badge.className = 'cm-lib-ic';
    badge.setAttribute('aria-hidden', 'true');
    badge.appendChild(icon(entry.icon));

    const copy = document.createElement('div');
    const name = document.createElement('p');
    name.className = 'cm-lib-name';
    name.textContent = entry.name;
    const note = document.createElement('p');
    note.className = 'cm-lib-note';
    note.textContent = extra || entry.note;
    copy.append(name, note);

    const value = document.createElement('span');
    value.className = 'cm-lib-total';
    value.textContent = bn(total);

    const go = document.createElement('span');
    go.className = 'cm-lib-go';
    go.textContent = 'পাতা দেখুন →';
    row.append(badge, copy, value, go);
    return row;
  }

  function paintOverview() {
    if (!index) return;
    const sources = index.sources || {};
    const library = document.querySelector('[data-cms-library]');
    if (library) {
      library.replaceChildren();
      for (const entry of LIBRARY) library.appendChild(libraryRow(entry, sources[entry.key]));
    }
    const activity = document.querySelector('[data-cms-activity]');
    const empty = document.querySelector('[data-cms-activity-empty]');
    const feed = (window.__cmsRecent || []).slice(0, 6);
    if (activity) {
      activity.replaceChildren();
      for (const item of feed) {
        const row = document.createElement('li');
        if (item.tone) row.dataset.tone = item.tone;
        const body = document.createElement('span');
        body.textContent = item.title;
        const small = document.createElement('small');
        small.textContent = item.meta;
        body.appendChild(small);
        row.appendChild(body);
        activity.appendChild(row);
      }
    }
    if (empty) empty.hidden = feed.length > 0;
    document.querySelector('[data-cms-today]').textContent = today.format(new Date());
    document.querySelector('[data-cms-clock]').textContent = new Intl.DateTimeFormat('bn-BD', {
      timeStyle: 'short', timeZone: 'Asia/Dhaka',
    }).format(new Date()) + ' · ঢাকা';
  }

  function paintCollection() {
    if (!index) return;
    const sources = index.sources || {};
    const box = document.querySelector('[data-cms-collection]');
    if (box) {
      box.replaceChildren();
      for (const entry of LIBRARY) {
        const extra = entry.key === 'books'
          ? `${bn(index.books?.collections)}টি সংগ্রহ · ${bn(index.books?.volumes)}টি খণ্ড`
          : entry.key === 'questions'
            ? `লাইব্রেরিতে ${bn(sources.questions)}টি · পাঠকের প্রশ্ন পৃথকভাবে পর্যালোচনা হয়`
            : `${entry.note}`;
        box.appendChild(libraryRow(entry, sources[entry.key], extra));
      }
    }
    const hadithBox = document.querySelector('[data-cms-hadith-books]');
    if (hadithBox) {
      hadithBox.replaceChildren();
      for (const book of index.hadith?.books || []) {
        const row = document.createElement('div');
        const name = document.createElement('span');
        name.textContent = book.key;
        const count = document.createElement('b');
        count.textContent = bn(book.count);
        row.append(name, count);
        hadithBox.appendChild(row);
      }
    }
    const bookBox = document.querySelector('[data-cms-books]');
    if (bookBox) {
      bookBox.replaceChildren();
      for (const book of index.books?.list || []) {
        const row = document.createElement('div');
        const name = document.createElement('span');
        name.textContent = book.name;
        const count = document.createElement('b');
        count.textContent = bn(book.volumes) + ' খণ্ড';
        row.append(name, count);
        bookBox.appendChild(row);
      }
    }
  }

  // --- the chart: an inline SVG, drawn from real daily counts ---------------
  let chartDays = 7;
  function paintChart() {
    const box = document.querySelector('[data-cms-chart]');
    if (!box) return;
    const all = Array.isArray(dayHistory?.series) ? dayHistory.series : [];
    const series = all.slice(-chartDays);
    if (series.length < 2) {
      box.replaceChildren();
      const note = document.createElement('p');
      note.className = 'cm-empty';
      note.textContent = 'লেখচিত্রের জন্য অন্তত দুই দিনের হিসাব দরকার — সিঙ্ক চলার সাথে সাথে জমা হবে।';
      box.appendChild(note);
      return;
    }
    const W = 620, H = 190, pad = { top: 12, right: 8, bottom: 24, left: 30 };
    const max = Math.max(1, ...series.map((point) => point.count));
    const x = (at) => pad.left + (at * (W - pad.left - pad.right)) / (series.length - 1);
    const y = (value) => H - pad.bottom - (value * (H - pad.top - pad.bottom)) / max;
    const path = series.map((point, at) => `${at ? 'L' : 'M'}${x(at).toFixed(1)} ${y(point.count).toFixed(1)}`).join(' ');
    const area = `${path} L${x(series.length - 1).toFixed(1)} ${H - pad.bottom} L${pad.left} ${H - pad.bottom} Z`;

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `গত ${chartDays} দিনে দিনপ্রতি নতুন ভিডিও: ` + series.map((point) => point.count).join(', '));
    const defs = document.createElementNS(ns, 'defs');
    const gradient = document.createElementNS(ns, 'linearGradient');
    gradient.setAttribute('id', 'cm-fill');
    gradient.setAttribute('x1', '0'); gradient.setAttribute('y1', '0');
    gradient.setAttribute('x2', '0'); gradient.setAttribute('y2', '1');
    for (const [offset, opacity] of [['0', '.34'], ['1', '.02']]) {
      const stop = document.createElementNS(ns, 'stop');
      stop.setAttribute('offset', offset);
      stop.setAttribute('stop-color', '#16c995');
      stop.setAttribute('stop-opacity', opacity);
      gradient.appendChild(stop);
    }
    defs.appendChild(gradient);
    svg.appendChild(defs);

    // Three grid lines with their values, so the shape has a scale.
    for (const value of [0, Math.round(max / 2), max]) {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('class', 'cm-chart-grid');
      line.setAttribute('x1', pad.left); line.setAttribute('x2', W - pad.right);
      line.setAttribute('y1', y(value).toFixed(1)); line.setAttribute('y2', y(value).toFixed(1));
      svg.appendChild(line);
      const label = document.createElementNS(ns, 'text');
      label.setAttribute('class', 'cm-chart-label');
      label.setAttribute('x', 0);
      label.setAttribute('y', (y(value) + 3).toFixed(1));
      label.textContent = bn(value);
      svg.appendChild(label);
    }
    const fill = document.createElementNS(ns, 'path');
    fill.setAttribute('class', 'cm-chart-fill');
    fill.setAttribute('d', area);
    svg.appendChild(fill);
    const stroke = document.createElementNS(ns, 'path');
    stroke.setAttribute('class', 'cm-chart-line');
    stroke.setAttribute('d', path);
    svg.appendChild(stroke);

    // One dot per day, and a date label at each end plus the middle.
    series.forEach((point, at) => {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('class', 'cm-chart-dot');
      dot.setAttribute('r', '2.6');
      dot.setAttribute('cx', x(at).toFixed(1));
      dot.setAttribute('cy', y(point.count).toFixed(1));
      svg.appendChild(dot);
    });
    for (const at of [0, Math.floor(series.length / 2), series.length - 1]) {
      const label = document.createElementNS(ns, 'text');
      label.setAttribute('class', 'cm-chart-label');
      label.setAttribute('x', Math.min(W - 40, Math.max(pad.left - 14, x(at) - 16)).toFixed(1));
      label.setAttribute('y', H - 6);
      label.textContent = new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'short' })
        .format(new Date(series[at].date + 'T12:00:00Z'));
      svg.appendChild(label);
    }
    box.replaceChildren(svg);

    const total = series.reduce((sum, point) => sum + point.count, 0);
    document.querySelector('[data-cms-chart-total]').textContent = bn(total);
    document.querySelector('[data-cms-chart-avg]').textContent = (total / series.length).toFixed(1);
    document.querySelector('[data-cms-chart-max]').textContent = bn(max);
  }

  // --- youtube --------------------------------------------------------------
  function paintYoutube() {
    if (!index) return;
    const videos = index.videos || {};
    const channels = document.querySelector('[data-cms-channels]');
    if (channels) {
      channels.replaceChildren();
      for (const channel of videos.channels || []) {
        const row = document.createElement('article');
        row.className = 'cm-channel';
        const name = document.createElement('div');
        const strong = document.createElement('b');
        strong.textContent = channel.name;
        const small = document.createElement('small');
        small.textContent = channel.latest ? 'সর্বশেষ ' + when(channel.latest / 1000) : 'এই সময়ে নতুন কিছু নেই';
        name.append(strong, small);
        row.appendChild(name);
        for (const [label, value, tone] of [['মোট', channel.total, ''], ['২৪ ঘণ্টা', channel.day, 'green'], ['৭ দিন', channel.week, 'blue']]) {
          const cell = document.createElement('div');
          cell.className = 'cm-channel-num';
          if (tone) cell.dataset.tone = tone;
          const span = document.createElement('span');
          span.textContent = bn(value);
          const caption = document.createElement('small');
          caption.textContent = label;
          cell.append(span, caption);
          row.appendChild(cell);
        }
        channels.appendChild(row);
      }
    }
    const health = document.querySelector('[data-cms-video-health]');
    if (health) {
      health.replaceChildren();
      const rows = [
        ['তারিখ-অজানা সারি', bn(videos.datesUnknown) + ' — তালিকায় রাখা, কিন্তু সময়-রেখায় বসানো হয়নি'],
        ['ব্লকলিস্ট', bn(videos.blocked) + ' — গ্যালারিতে দেখানো হয় না'],
        ['সিঙ্কের শেষ অবস্থা', videos.sync?.state || '—'],
        ['সিঙ্ক শেষ চলেছিল', videos.sync?.ranAt ? new Date(videos.sync.ranAt).toLocaleString('bn-BD') : '—'],
        ['পরবর্তী যাচাই', videos.sync?.auditCursor ? 'এগোচ্ছে' : '—'],
      ];
      for (const [label, value] of rows) {
        const row = document.createElement('div');
        const name = document.createElement('span');
        name.textContent = label;
        const val = document.createElement('b');
        val.textContent = value;
        row.append(name, val);
        health.appendChild(row);
      }
    }
    const newest = document.querySelector('[data-cms-newest-added]');
    if (newest) {
      newest.replaceChildren();
      const items = (videos.newestAdded || []).slice(0, 6);
      if (!items.length) {
        const note = document.createElement('p');
        note.className = 'cm-empty';
        note.textContent = 'তালিকায় কোনো ভিডিও নেই।';
        newest.appendChild(note);
      }
      for (const video of items) {
        const row = document.createElement('div');
        row.className = 'cm-video';
        const thumb = document.createElement('img');
        thumb.className = 'cm-video-thumb';
        thumb.loading = 'lazy';
        thumb.decoding = 'async';
        thumb.alt = '';
        const id = encodeURIComponent(String(video.id || ''));
        thumb.src = `https://i.ytimg.com/vi/${id}/default.jpg`;
        thumb.addEventListener('error', () => { thumb.remove(); });
        const copy = document.createElement('div');
        const title = document.createElement('p');
        title.textContent = video.title || '';
        const meta = document.createElement('small');
        meta.textContent = (video.channel || '') + (video.at ? ' · ' + when(video.at / 1000) : '');
        copy.append(title, meta);
        const link = document.createElement('a');
        link.href = `https://www.youtube.com/watch?v=${id}`;
        link.rel = 'noopener noreferrer';
        link.target = '_blank';
        link.textContent = 'খুলুন ↗';
        row.append(thumb, copy, link);
        newest.appendChild(row);
      }
    }
    const syncState = document.querySelector('[data-cms-sync-state]');
    if (syncState) syncState.textContent = videos.sync?.state || 'স্বয়ংক্রিয়';
  }

  // --- management views -----------------------------------------------------
  const MANAGE = {
    comments: {
      title: 'মন্তব্য পর্যালোচনা', path: '/admin/comments', key: 'comments',
      filters: [['pending', 'অনুমোদনের অপেক্ষায়'], ['approved', 'অনুমোদিত'], ['rejected', 'বাতিল']],
      note: 'অনুমোদনের পরই মন্তব্য সাইটে দেখা যায়। মন্তব্যের পাঠ textContent দিয়ে বসানো হয়, তাই কোনো লিংক বা ট্যাগ চালু হয় না।',
      titleOf: (row) => row.name || 'নামহীন পাঠক',
      metaOf: (row) => [row.article ? 'প্রবন্ধ: ' + row.article : '', when(row.created_at)].filter(Boolean).join(' · '),
      textOf: (row) => row.body || '',
      actions: [['approved', 'অনুমোদন করুন', 'ok'], ['rejected', 'বাতিল', 'no'], ['delete', 'মুছুন', 'no']],
      deletable: true,
    },
    questions: {
      title: 'প্রশ্নোত্তর', path: '/admin/questions', key: 'questions',
      filters: [['pending', 'উত্তরের অপেক্ষায়'], ['approved', 'প্রকাশিত'], ['rejected', 'বাতিল']],
      note: 'উত্তর ও অনুমোদন এক ধাপে হয় — খালি উত্তর ফাঁকা রাখলে Worker তা প্রকাশ করবে না।',
      titleOf: (row) => row.question || row.title || 'প্রশ্ন',
      metaOf: (row) => [row.name ? 'পাঠক: ' + row.name : '', when(row.created_at)].filter(Boolean).join(' · '),
      textOf: (row) => row.answer || '',
      actions: [['approved', 'প্রকাশ করুন', 'ok'], ['rejected', 'বাতিল', 'no'], ['delete', 'মুছুন', 'no']],
      answerable: true,
    },
    writings: {
      title: 'জমা পড়া লেখা', path: '/admin/writings', key: 'submissions',
      filters: [['pending', 'নতুন জমা'], ['accepted', 'গৃহীত'], ['rejected', 'বাতিল']],
      note: 'গৃহীত লেখাও নিজে থেকে প্রকাশ পায় না — admin.html-এর «নিজের লেখা» এডিটরে নিয়ে প্রকাশ করতে হয়।',
      titleOf: (row) => row.title || 'শিরোনামহীন লেখা',
      metaOf: (row) => [row.name ? 'লেখক: ' + row.name : '', when(row.created_at)].filter(Boolean).join(' · '),
      textOf: (row) => row.body || row.text || '',
      actions: [['accepted', 'গ্রহণ করুন', 'ok'], ['rejected', 'বাতিল', 'no']],
    },
    own: {
      title: 'নিজের লেখা', path: '/admin/own', key: 'articles',
      filters: [['published', 'প্রকাশিত'], ['draft', 'খসড়া'], ['archived', 'সংরক্ষিত']],
      note: 'লেখা ও সম্পাদনা admin.html-এর এডিটরে, live প্রিভিউসহ। এখানে অবস্থা বদলানো ও মুছে ফেলা যায়।',
      titleOf: (row) => row.title || 'শিরোনামহীন',
      metaOf: (row) => [row.kind || '', when(row.updated_at), row.status === 'published' && row.publish_at > Math.floor(Date.now() / 1000) ? 'প্রকাশ হবে ' + when(row.publish_at) : ''].filter(Boolean).join(' · '),
      textOf: (row) => row.excerpt || '',
      // «এখনই প্রকাশ» is for a piece whose scheduled time has not come yet: it
      // clears publish_at and publishes in one request.
      actions: [['published', 'প্রকাশ করুন', 'ok'], ['publish_now', 'এখনই প্রকাশ', ''], ['draft', 'প্রত্যাহার', ''], ['archived', 'সংরক্ষণ', ''], ['delete', 'মুছুন', 'no']],
    },
  };

  let rows = [];
  let manageStatus = '';
  let query = '';

  function manageConfig() { return MANAGE[manageKind]; }

  function renderManage() {
    const config = manageConfig();
    const title = document.querySelector('[data-cms-manage-title]');
    if (title) title.textContent = config.title;
    const hint = document.querySelector('[data-cms-manage-hint]');
    if (hint) hint.textContent = config.note;
    const statusSelect = document.querySelector('[data-cms-status]');
    if (statusSelect) {
      const keep = statusSelect.value || config.filters[0][0];
      statusSelect.replaceChildren();
      for (const [value, label] of config.filters) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        statusSelect.appendChild(option);
      }
      statusSelect.value = config.filters.some(([value]) => value === keep) ? keep : config.filters[0][0];
    }
    const list = document.querySelector('[data-cms-manage-list]');
    if (!list) return;
    list.replaceChildren();
    const needle = query.trim().toLowerCase();
    const filtered = rows.filter((row) => {
      if (!needle) return true;
      return [config.titleOf(row), config.metaOf(row), config.textOf(row)]
        .join(' ').toLowerCase().includes(needle);
    });
    const count = document.querySelector('[data-cms-manage-count]');
    if (count) count.textContent = `${bn(filtered.length)} / ${bn(rows.length)}টি`;
    const note = document.querySelector('[data-cms-manage-note]');
    if (note) note.textContent = config.note;
    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'cm-empty';
      empty.textContent = rows.length
        ? 'এই অবস্থায় কোনো সারি নেই।'
        : (manageStatus || 'এই মুহূর্তে কিছু নেই।');
      list.appendChild(empty);
      return;
    }
    for (const row of filtered) {
      const card = document.createElement('article');
      card.className = 'cm-row';
      const main = document.createElement('div');
      const head = document.createElement('h4');
      head.textContent = config.titleOf(row);
      const badge = document.createElement('span');
      badge.className = 'cm-badge';
      badge.dataset.status = row.status || '';
      badge.textContent = (config.filters.find(([value]) => value === row.status) || [])[1] || row.status || '';
      head.appendChild(badge);
      const meta = document.createElement('p');
      meta.className = 'cm-row-meta';
      meta.textContent = config.metaOf(row);
      main.append(head, meta);
      const text = config.textOf(row);
      if (text) {
        const body = document.createElement('p');
        body.className = 'cm-row-text';
        body.textContent = text.length > 600 ? text.slice(0, 600) + '…' : text;
        main.appendChild(body);
      }
      const actions = document.createElement('div');
      actions.className = 'cm-row-actions';
      for (const [status, label, tone] of config.actions) {
        const button = document.createElement('button');
        button.type = 'button';
        if (tone) button.className = tone;
        button.textContent = label;
        button.addEventListener('click', () => act(row, status, label));
        actions.appendChild(button);
      }
      if (manageKind === 'own' && row.id) {
        const link = document.createElement('a');
        link.href = 'own-writing.html#w/' + encodeURIComponent(row.id);
        link.rel = 'noopener noreferrer';
        link.target = '_blank';
        link.textContent = 'সাইটে দেখুন ↗';
        actions.appendChild(link);
      }
      card.append(main, actions);
      list.appendChild(card);
    }
  }

  async function act(row, status, label) {
    const config = manageConfig();
    if (status === 'delete' && !window.confirm('«' + config.titleOf(row) + '» মুছে ফেলবেন? এটি ফেরানো যাবে না।')) return;
    const message = document.querySelector('[data-cms-manage-message]');
    say(message, label + ' …', 'info');
    try {
      const wanted = status === 'publish_now' ? 'published' : status;
      const payload = { action: wanted === 'delete' ? 'delete' : 'set', id: row.id, status: wanted };
      if (status === 'publish_now') payload.clear_publish_at = true;
      if (status === 'delete' && !config.deletable) {
        // Submissions have no delete route of their own: the Worker decides them,
        // so «মুছুন» there means «reject», which is what the button says.
        payload.action = 'set';
        payload.status = 'rejected';
      }
      await call(config.path, payload);
      say(message, label + ' — হয়েছে', 'ok');
      await loadManage();
      loadPending();
      noteActivity(config.title + ': ' + label, config.titleOf(row), 'purple');
    } catch (error) {
      say(message, error.code === 'rate_limit' ? 'অনেকবার চেষ্টা — এক মিনিট পরে।' : 'কাজটি সম্পন্ন হয়নি।', 'error');
    }
  }

  async function loadManage() {
    const config = manageConfig();
    const statusSelect = document.querySelector('[data-cms-status]');
    const status = statusSelect?.value || config.filters[0][0];
    const message = document.querySelector('[data-cms-manage-message]');
    say(message, 'লোড হচ্ছে…', 'info');
    try {
      const data = await call(config.path, { action: 'list', status });
      rows = Array.isArray(data[config.key]) ? data[config.key] : [];
      manageStatus = '';
      say(message, '', '');
      // Pending totals: real numbers from the list the Worker just returned.
      const pendingCount = manageKind === 'own'
        ? rows.filter((row) => row.status === 'draft').length
        : (status === 'pending' ? rows.length : NaN);
      if (Number.isFinite(pendingCount)) {
        for (const node of $$(`[data-cms-pending="${manageKind}"]`)) node.textContent = bn(pendingCount);
        if (pendingCount) noteActivity(config.title, `${bn(pendingCount)}টি অপেক্ষমাণ`, pendingTone(manageKind));
      }
      renderManage();
    } catch (error) {
      rows = [];
      manageStatus = error.code === 'incorrect' ? 'পাসওয়ার্ড মিলছে না — আবার ঢুকুন।' : 'তালিকা আনা যায়নি।';
      say(message, manageStatus, 'error');
      renderManage();
      if (error.code === 'incorrect') lock();
    }
  }

  function pendingTone(kind) {
    return { comments: 'green', questions: 'blue', writings: 'purple', own: 'gold' }[kind] || 'gold';
  }

  const recentActivity = [];
  function noteActivity(title, meta, tone) {
    // A real action in this tab, with the time it happened — nothing invented.
    recentActivity.push({ title, meta: meta + ' · ' + new Date().toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' }), tone });
    window.__cmsRecent = recentActivity;
    paintOverview();
  }

  // Pending badges on the rail and the quick-action list, from the lists the
  // Worker returns. Nothing here is estimated: a failure leaves the badge empty.
  async function loadPending() {
    let waiting = 0;
    const jobs = [
      ['comments', '/admin/comments', 'comments', 'pending'],
      ['questions', '/admin/questions', 'questions', 'pending'],
      ['writings', '/admin/writings', 'submissions', 'pending'],
      ['own', '/admin/own', 'articles', 'draft'],
    ];
    for (const [kind, path, key, status] of jobs) {
      try {
        const data = await call(path, { action: 'list', status });
        const count = Array.isArray(data[key]) ? data[key].length : 0;
        waiting += count;
        for (const node of $$(`[data-cms-pending="${kind}"]`)) node.textContent = count ? bn(count) : '';
      } catch (error) {
        for (const node of $$(`[data-cms-pending="${kind}"]`)) node.textContent = '';
        if (error.code === 'incorrect') return lock();
      }
    }
    // The bell keeps one total for everything waiting on the owner.
    for (const node of $$('[data-admin-count="pending"]')) {
      node.textContent = waiting ? bn(waiting) : '';
      node.hidden = !waiting;
    }
    const bell = $('admin-bell');
    if (bell) {
      bell.setAttribute('aria-label', waiting ? `${bn(waiting)}টি কাজ অপেক্ষায়` : 'অপেক্ষমাণ কাজ নেই');
      bell.title = bell.getAttribute('aria-label');
    }
  }

  // --- health ---------------------------------------------------------------
  async function paintHealth() {
    const box = document.querySelector('[data-cms-health]');
    if (!box) return;
    box.replaceChildren();
    const add = (label, value, tone) => {
      const row = document.createElement('div');
      const name = document.createElement('span');
      name.textContent = label;
      const val = document.createElement('b');
      val.textContent = value;
      if (tone) val.dataset.tone = tone;
      row.append(name, val);
      box.appendChild(row);
    };
    const started = performance.now();
    try {
      const res = await fetch(BASE + '/version', { mode: 'cors', cache: 'no-store' });
      const ms = Math.round(performance.now() - started);
      const data = await res.json().catch(() => null);
      add('Worker উত্তর', `${res.status} · ${ms}ms`, res.ok && data ? 'ok' : 'bad');
      add('বিল্ড', (data && (data.build || data.version)) || '—');
      add('রুট সংখ্যা', data && Array.isArray(data.routes) ? bn(data.routes.length) : '—');
      add('নিজের লেখা রুট', data && Array.isArray(data.routes) && data.routes.includes('admin/own') ? 'যুক্ত' : 'পুরোনো ডিপ্লয়');
    } catch (_) {
      add('Worker উত্তর', 'পৌঁছানো যায়নি', 'bad');
    }
    add('কনটেন্ট সূচি', index ? new Date(index.generated).toLocaleDateString('bn-BD') : 'আসেনি', index ? 'ok' : 'warn');
    add('লগইন সেশন', session?.active ? 'সক্রিয় (এই ট্যাব)' : 'নেই', session?.active ? 'ok' : 'warn');
  }

  // --- sign in / out --------------------------------------------------------
  function unlock() {
    gate.hidden = true;
    app.hidden = false;
    document.body.classList.add('admin-unlocked');
    document.documentElement?.setAttribute('data-admin-auth', 'in');
  }

  function lock() {
    password = '';
    session?.clear();
    gate.hidden = false;
    app.hidden = true;
    document.body.classList.remove('admin-unlocked');
    document.documentElement?.setAttribute('data-admin-auth', 'out');
    passwordEl.value = '';
    passwordEl.focus();
  }

  async function enterSecret(secret, quiet) {
    password = secret;
    enterBtn.disabled = true;
    say(gateStatus, quiet ? '' : 'যাচাই করা হচ্ছে…', 'info');
    try {
      await call('/admin/comments', { action: 'list', status: 'pending' });
      session?.remember(password);
      say(gateStatus, '', '');
      passwordEl.value = '';
      unlock();
      await boot();
    } catch (error) {
      password = '';
      session?.clear();
      say(gateStatus,
        error.code === 'incorrect' ? 'পাসওয়ার্ড মিলছে না।'
          : error.code === 'rate_limit' ? 'অনেকবার চেষ্টা হয়েছে; এক মিনিট পরে আবার।'
            : 'সংযোগ করা যায়নি।', 'error');
    } finally {
      enterBtn.disabled = false;
    }
  }

  gate?.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = passwordEl.value;
    if (!value) return say(gateStatus, 'পাসওয়ার্ড দিন।', 'error');
    enterSecret(value);
  });

  signOutBtn?.addEventListener('click', () => {
    lock();
    say(gateStatus, 'বেরিয়ে গেছেন।', 'info');
  });

  // --- navigation -----------------------------------------------------------
  for (const button of $$('[data-cms-view]')) {
    button.addEventListener('click', () => show(button.dataset.cmsView, button.dataset.manage));
  }
  for (const button of $$('[data-cms-go]')) {
    button.addEventListener('click', () => show(button.dataset.cmsGo, button.dataset.manage));
  }
  for (const button of $$('[data-cm-days]')) {
    button.addEventListener('click', () => {
      chartDays = Number(button.dataset.cmDays) || 7;
      for (const other of $$('[data-cm-days]')) other.setAttribute('aria-pressed', other === button ? 'true' : 'false');
      paintChart();
    });
  }
  document.querySelector('[data-cms-status]')?.addEventListener('change', loadManage);
  let typing = 0;
  document.querySelector('[data-cms-filter]')?.addEventListener('input', (event) => {
    query = event.target.value;
    window.clearTimeout(typing);
    typing = window.setTimeout(renderManage, 120);
  });
  $('cms-video-form')?.addEventListener('submit', addVideo);
  burger?.addEventListener('click', () => setRail(!document.body.classList.contains('ad-rail-open')));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') setRail(false); });
  $('cms-reload')?.addEventListener('click', () => window.location.reload());
  // The bell goes where the work is: the newest waiting list.
  $('admin-bell')?.addEventListener('click', () => {
    for (const kind of ['comments', 'questions', 'writings', 'own']) {
      const badge = document.querySelector(`[data-cms-pending="${kind}"]`);
      if (badge && badge.textContent.trim()) return show('manage', kind);
    }
    show('manage', 'comments');
  });
  for (const link of $$('[data-admin-jump]')) {
    link.addEventListener('click', () => {
      const box = $('cms-diagnostics');
      if (!box) return;
      show('overview');
      box.open = true;
      box.scrollIntoView({ block: 'center' });
    });
  }
  $('cms-diagnose')?.addEventListener('click', async () => {
    const box = $('cms-diagnostics');
    if (box) { box.open = true; box.dataset.ran = ''; box.dispatchEvent(new Event('toggle')); }
    await paintHealth();
  });

  // --- boot -----------------------------------------------------------------
  async function loadIndex() {
    try {
      const [indexResponse, historyResponse] = await Promise.all([
        fetch('content-index.json', { cache: 'no-cache' }),
        fetch('content-history.json', { cache: 'no-cache' }),
      ]);
      index = indexResponse.ok ? await indexResponse.json() : null;
      dayHistory = historyResponse.ok ? await historyResponse.json() : null;
    } catch (_) {
      index = null;
      dayHistory = null;
    }
    if (!index) {
      for (const node of $$('[data-cms-stat]')) node.textContent = '—';
      const library = document.querySelector('[data-cms-library]');
      if (library) {
        const note = document.createElement('p');
        note.className = 'cm-empty';
        note.textContent = 'content-index.json পাওয়া যায়নি — `node tools/build-content-index.cjs` চালিয়ে সাইটের সংখ্যা তৈরি করুন।';
        library.replaceChildren(note);
      }
    }
  }

  async function boot() {
    paintCommon();
    paintOverview();
    paintCollection();
    paintChart();
    paintYoutube();
    paintHealth();
    await loadPending();
    await loadOwnerVideos();
    const hash = location.hash.replace(/^#/, '');
    const [name, kind] = hash.split('/');
    if (['overview', 'collection', 'youtube', 'manage'].includes(name)) show(name, kind);
    else show('overview');
  }

  async function start() {
    document.querySelector('[data-cms-today]').textContent = today.format(new Date());
    await loadIndex();
    paintCommon();
    paintOverview();
    paintCollection();
    paintChart();
    paintYoutube();
    const remembered = session?.password;
    if (remembered) await enterSecret(remembered, true);
  }

  start();
})();
