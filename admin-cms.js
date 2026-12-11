/* admin.html — the manager half of the owner's single console.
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

  const gate = $('admin-gate');
  const passwordEl = $('admin-password');
  const enterBtn = $('admin-enter');
  const signOutBtn = $('admin-signout');
  const gateStatus = document.querySelector('[data-admin-status]');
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
  // Every request goes through the shared lane (admin-queue.js): four at a time,
  // and a 429 waits out the window instead of turning into «অনেকবার চেষ্টা
  // হয়েছে». While it waits, the row the owner is looking at says so.
  async function call(path, payload, target) {
    const res = await window.DawahxQueue.send(BASE + path, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', ...(password ? { 'X-Dawahx-Token': encodeURIComponent(password) } : {}) },
      body: JSON.stringify({ password, ...payload }),
    }, {
      onWait: (seconds) => say(target, 'সার্ভার একটু অপেক্ষা করতে বলেছে — ' + bn(seconds) + ' সেকেন্ড পরে আবার চেষ্টা হচ্ছে…', 'info'),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) throw Object.assign(Error('incorrect'), { code: 'incorrect' });
    if (res.status === 429) throw Object.assign(Error('rate_limit'), { code: 'rate_limit' });
    if (!res.ok) throw Object.assign(Error('failed'), { code: data.error || 'failed' });
    session?.touch();
    return data;
  }

  // The two halves of this one page tell each other what happened with a small
  // custom event. A browser without CustomEvent simply skips the notification;
  // nothing breaks. The dispatcher is guarded because a dispatch listener can
  // throw, and this page must never be left half-switched by that.
  function announce(name, detail) {
    try {
      if (typeof CustomEvent !== 'function' || typeof document.dispatchEvent !== 'function') return;
      document.dispatchEvent(new CustomEvent(name, detail ? { detail } : undefined));
    } catch (_) {}
  }

  // --- the shell ------------------------------------------------------------
  // --- the drawer ------------------------------------------------------------
  // Below 900px the rail is an off-canvas drawer. One function opens and closes
  // it, and it is the only one that touches the state: admin.js calls it too
  // (window.DawahxRail) instead of keeping a second copy.
  let railScrim = null;
  function setRail(open) {
    const on = Boolean(open) && window.innerWidth <= 900;
    document.body.classList.toggle('ad-rail-open', on);
    burger?.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on && !railScrim) {
      railScrim = document.createElement('div');
      railScrim.className = 'ad-scrim';
      railScrim.addEventListener('click', () => setRail(false));
      // The scrim belongs in the console's own stacking context, not the body's.
      // `.ad-shell` is `position:relative;z-index:2`, so the rail's z-index 30 is
      // trapped inside it; a body-level scrim at 25 therefore sat *over* the
      // whole drawer and swallowed every tap, which is why nothing in the panel
      // could be pressed on a phone. Inside the shell the scrim still covers the
      // page, and the rail (30) stays above it.
      (document.querySelector('.ad-shell') || document.body).appendChild(railScrim);
    } else if (!on && railScrim) {
      railScrim.remove();
      railScrim = null;
    }
    // A drawer that is open must not let the page behind it scroll.
    document.documentElement.classList.toggle('ad-rail-locked', on);
    if (on) rail?.querySelector('.ad-link, a, button')?.focus({ preventScroll: true });
  }
  window.DawahxRail = { setRail };
  // admin.js owns the review lists but not the router, so it asks this handle to
  // show a panel. Merged, never replaced: admin.js adds `signIn` to the same
  // object when it loads.
  window.DawahxConsole = Object.assign(window.DawahxConsole || {}, {
    show: (next, kind) => show(next, kind, false),
  });

  // --- ভিডিও: a pasted link becomes a video on the site ------------------
  function videoRow(video) {
    const row = document.createElement('div');
    row.className = 'cm-owner-video';
    const thumb = document.createElement('img');
    thumb.loading = 'lazy';
    thumb.decoding = 'async';
    thumb.alt = '';
    /* the row must not jump while the thumbnail arrives */
    thumb.width = 320; thumb.height = 180;
    const id = encodeURIComponent(video.id);
    thumb.src = `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
    thumb.addEventListener('error', () => { thumb.remove(); });
    const copy = document.createElement('div');
    const title = document.createElement('b');
    // An empty title is not a mystery: YouTube did not answer when the link was
    // added. Say exactly that, and offer one retry — never guess a name.
    const missing = !String(video.title || '').trim();
    title.textContent = missing ? '(শিরোনাম এখনো আসেনি)' : video.title;
    const meta = document.createElement('small');
    // ভিডিওর নিজের প্রকাশের তারিখ আগে, তারপর কখন যোগ হয়েছে — চ্যানেলের নাম এখনও রাখা হয় না।
    const parts = [];
    if (video.published_at) parts.push('প্রকাশ ' + videoDate(video.published_at));
    if (video.added_at) parts.push(when(video.added_at) + ' যোগ হয়েছে');
    meta.textContent = parts.join(' · ');
    copy.append(title, meta);
    const actions = document.createElement('div');
    actions.className = 'cm-owner-actions';
    if (missing) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'শিরোনাম আবার আনুন';
      retry.addEventListener('click', async () => {
        retry.disabled = true;
        retry.textContent = 'চেষ্টা চলছে…';
        try {
          const data = await call('/admin/videos', { action: 'retitle', id: video.id }, document.querySelector('[data-cms-video-message]'));
          if (data && data.video && data.video.title) {
            title.textContent = data.video.title;
            retry.remove();
          } else {
            retry.textContent = 'আসেনি — পরে চেষ্টা করুন';
            retry.disabled = false;
          }
        } catch (_) {
          retry.textContent = 'আসেনি — পরে চেষ্টা করুন';
          retry.disabled = false;
        }
      });
      actions.appendChild(retry);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'সরান';
    remove.addEventListener('click', () => removeVideo(video, remove));
    actions.appendChild(remove);
    row.append(thumb, copy, actions);
    return row;
  }

  function renderOwnerVideos(list) {
    const box = document.querySelector('[data-cms-owner-videos]');
    if (!box) return;
    box.replaceChildren();
    const count = document.querySelector('[data-cms-owner-videos-count]');
    // A missing title is a lookup that did not answer, and it is worth saying:
    // the row itself offers the retry, the heading says how many rows need one.
    const untitled = list.filter((row) => !String(row.title || '').trim()).length;
    if (count) {
      count.textContent = list.length
        ? `${bn(list.length)}টি যোগ করা হয়েছে` + (untitled ? ` · ${bn(untitled)}টির শিরোনাম আসেনি` : '')
        : '';
    }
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
      // An older deployment without the route: say so instead of pretending —
      // but keep whatever rows are already on screen rather than wiping them.
      const count = document.querySelector('[data-cms-owner-videos-count]');
      if (count) count.textContent = error.code === 'unavailable'
        ? 'ডাটাবেস বা নতুন Worker এখনও যুক্ত হয়নি'
        : 'তালিকা আনা যায়নি';
    }
  }

  // Published dates are instants; they are shown in Bangladesh time, like every
  // other date on the site. A field the owner fills by hand is a day, so the
  // local noon of that day is used — the date never drifts to the day before or
  // after when it is read back in Dhaka.
  // একই অঙ্ক-রীতি যেটা সাইটের বাকি সব তারিখে (effects.js, youtube-gallery.js) — বাংলা মাস, ইংরেজি অঙ্ক।
  const videoDateFmt = new Intl.DateTimeFormat('bn-BD-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' });
  function videoDate(value) {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : videoDateFmt.format(date);
  }
  function dayToInstant(day) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || '').trim());
    if (!match) return '';
    const at = new Date(match[1] + '-' + match[2] + '-' + match[3] + 'T12:00:00+06:00');
    return Number.isNaN(at.getTime()) ? '' : at.toISOString();
  }
  function todayInDhaka() {
    // en-CA gives YYYY-MM-DD, which is exactly what <input type="date"> wants.
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date());
  }

  (function wireDateField() {
    const dateField = $('cms-video-date');
    if (!dateField) return;
    $('cms-video-date-today')?.addEventListener('click', () => {
      dateField.value = todayInDhaka();
      dateField.focus({ preventScroll: true });
    });
    $('cms-video-date-clear')?.addEventListener('click', () => {
      dateField.value = '';
      dateField.focus({ preventScroll: true });
    });
    // A date cannot be in the future: the site sorts by date, and a video from
    // tomorrow would sit on top of the list.
    dateField.max = todayInDhaka();
  })();

  // One place that turns a failed video request into one true sentence with the
  // next step in it. The old wording («যোগ করা যায়নি») was shown for four
  // different causes, which is why it read as a bug in the panel.
  function videoErrorText(code, action) {
    const verb = action === 'delete' ? 'সরানো' : 'যোগ করা';
    if (code === 'rate_limit') return 'সার্ভার এই মুহূর্তে বেশি অনুরোধ পেয়েছে — এক মিনিট পরে আবার ' + verb + ' করুন।';
    if (code === 'unavailable') return 'সার্ভারের ডাটাবেস এখন পাওয়া যাচ্ছে না — কিছুক্ষণ পরে আবার চেষ্টা করুন।';
    if (code === 'incorrect') return 'সেশন শেষ হয়েছে — আবার পাসওয়ার্ড দিয়ে ঢুকুন।';
    if (code === 'invalid') return 'লিংকটি পড়া যায়নি — পূর্ণ ইউটিউব ঠিকানা দিয়ে আবার চেষ্টা করুন।';
    return verb + ' করা যায়নি — একবার আবার চেষ্টা করুন।';
  }

  async function addVideo(event) {
    event.preventDefault();
    const field = $('cms-video-url');
    const dateField = $('cms-video-date');
    const button = $('cms-video-add');
    const message = document.querySelector('[data-cms-video-message]');
    const value = (field?.value || '').trim();
    if (!value) return say(message, 'আগে ইউটিউবের লিংক দিন।', 'error');
    const typedDay = (dateField?.value || '').trim();
    const published = dayToInstant(typedDay);
    if (typedDay && !published) return say(message, 'তারিখটি ঠিক নেই — ক্যালেন্ডার থেকে বেছে নিন।', 'error');
    button.disabled = true;
    say(message, published ? 'যোগ করা হচ্ছে…' : 'যোগ করা হচ্ছে… তারিখও খোঁজা হবে।', 'info');
    try {
      const data = await call('/admin/videos', { action: 'add', url: value, published_at: published }, message);
      field.value = '';
      if (dateField) dateField.value = '';
      const stored = data.video?.published_at ? videoDate(data.video.published_at) : '';
      const titleNote = data.looked_up === false
        ? 'যোগ হয়েছে — শিরোনাম ইউটিউব থেকে আনা যায়নি, ভিডিওটি আইডি দিয়েই দেখাবে।'
        : 'যোগ হয়েছে — videos.html-এ সবার আগে দেখা যাচ্ছে।';
      say(message, titleNote + (stored
        ? ' প্রকাশের তারিখ: ' + stored + '।'
        : ' প্রকাশের তারিখ পাওয়া যায়নি — চাইলে উপরের ঘরে তারিখ দিয়ে আবার যোগ করুন, তারিখ বসে যাবে।'), 'ok');
      await loadOwnerVideos();
      noteActivity('ভিডিও যোগ হয়েছে', data.video?.title || value, 'purple');
    } catch (error) {
      say(message, error.code === 'invalid_link'
        ? 'এটি ইউটিউবের লিংক নয়। watch / youtu.be / shorts / live লিংক দিন।'
        : videoErrorText(error.code), 'error');
    } finally {
      button.disabled = false;
    }
  }

  async function removeVideo(video, button) {
    if (!window.confirm('«' + (video.title || video.id) + '» সাইটের তালিকা থেকে সরাবেন?')) return;
    button.disabled = true;
    try {
      await call('/admin/videos', { action: 'delete', id: video.id }, document.querySelector('[data-cms-video-message]'));
      await loadOwnerVideos();
      noteActivity('ভিডিও সরানো হয়েছে', video.title || video.id, 'gold');
    } catch (error) {
      button.disabled = false;
      say(document.querySelector('[data-cms-video-message]'), videoErrorText(error.code, 'delete'), 'error');
    }
  }

  function syncNav() {
    for (const button of $$('[data-cms-view]')) {
      const on = button.dataset.cmsView === view
        && (button.dataset.cmsView !== 'manage' || button.dataset.manage === manageKind);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  // admin.html is one page now, so this script is the single router: it shows
  // the panel the owner picked and leaves the section to admin.js, which owns the
  // review lists. The two never write to each other's DOM.
  const VIEWS = ['overview', 'collection', 'youtube', 'closure', 'security', 'manage'];

  function show(next, kind, announceSection) {
    view = VIEWS.includes(next) ? next : 'overview';
    if (kind && MANAGE[kind]) manageKind = kind;
    const tell = announceSection !== false;
    for (const section of $$('.cm-view')) {
      section.hidden = section.id !== 'cms-view-' + view;
    }
    syncNav();
    setRail(false);
    // The review sections belong to admin.js; this page only tells it which one
    // the owner picked. A CustomEvent keeps the two scripts from reaching into
    // each other's nodes.
    // One rule for every entry: admin.js owns the review sections, so a section
    // is opened once here and marked as current exactly as admin.js does it.
    // `view` travels as well as `mode`: the closure section is a view of its own,
    // not a review section, and admin.js re-reads its state and its record when it
    // opens. Without it the record only appeared after a manual refresh — jsdom
    // hid the bug because the test presses the refresh helper directly.
    if (tell) announce('dawahx:section', { mode: view === 'manage' ? manageKind : '', view });
    // Exactly one entry per section is lit: the rail's review entries, and
    // nothing else is pressed while a dashboard panel (content, youtube) is open.
    // (The four-chip tab strip this used to mirror is gone — the rail is the one
    // place that names a section.)
    for (const button of document.querySelectorAll('.ad-link[data-manage]')) {
      const name = button.dataset.mode || button.dataset.manage;
      button.setAttribute('aria-pressed', view === 'manage' && name === manageKind ? 'true' : 'false');
    }
    const url = view === 'overview' ? 'admin.html' : 'admin.html#' + view + (view === 'manage' ? '/' + manageKind : '');
    // replaceState keeps the back button useful for the site, not the console;
    // the hash is still what a reload or a bookmark opens.
    try { history.replaceState(null, '', url); } catch (_) {}
    const pill = document.querySelector('[data-console-pill]');
    if (pill) {
      pill.textContent = view === 'manage'
        ? ((MANAGE[manageKind] || {}).title || 'পরিচালনা প্যানেল')
        : view === 'youtube' ? 'ইউটিউব ও ভিডিও'
          : view === 'collection' ? 'কনটেন্ট'
            : view === 'closure' ? 'সাইট বন্ধকরণ' : 'সারসংক্ষেপ';
      pill.dataset.state = view;
    }
    // The rail is the navigation, so it says which entry is open even when the
    // console was opened from a bookmark.
    document.title = (pill ? pill.textContent : 'পরিচালনা প্যানেল') + ' — DAWAH X';
    if (view === 'youtube') loadOwnerVideos();
    // A section always opens at its top. `scrollTo` is guarded: a browser that
    // ignores smooth scrolling must still jump, not stay where the rail was.
    const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { window.scrollTo({ top: 0, behavior: quiet ? 'auto' : 'smooth' }); } catch (_) { window.scrollTo(0, 0); }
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
    // One activity list on the page, written by admin.js from the lists it
    // loaded; this script only appends what the owner did here.
    const activity = document.querySelector('[data-admin-activity]');
    const empty = document.querySelector('[data-admin-activity-empty]');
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
    // Both slots may be absent: the console's own day panel owns the date line
    // now, and this script must not throw when the page it hosts has no hero.
    const dayNode = document.querySelector('[data-cms-today]');
    if (dayNode) dayNode.textContent = today.format(new Date());
    const clockNode = document.querySelector('[data-cms-clock]');
    if (clockNode) {
      clockNode.textContent = new Intl.DateTimeFormat('bn-BD', {
        timeStyle: 'short', timeZone: 'Asia/Dhaka',
      }).format(new Date()) + ' · ঢাকা';
    }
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
    document.querySelector('[data-cms-chart-avg]').textContent = bn(Number((total / series.length).toFixed(1)));
    document.querySelector('[data-cms-chart-max]').textContent = bn(max);
  }

  async function paintLiveSync() {
    const box = document.querySelector('[data-cms-live]');
    if (!box) return;
    if (!liveCache || Date.now() - liveCache.at > 4 * 60 * 1000) {
      if (liveBusy) return;
      liveBusy = true;
      try {
        // The public route, no password: the gallery reads it without one, so this
        // panel reads exactly what a reader's page reads.
        const res = await fetch(BASE + '/new-videos', { mode: 'cors', credentials: 'omit' });
        const data = res.ok ? await res.json().catch(() => null) : null;
        liveCache = data && Array.isArray(data.videos)
          ? { at: Date.now(), value: data }
          : { at: Date.now(), value: { error: true } };
      } catch (_) {
        liveCache = { at: Date.now(), value: { error: true } };
      } finally {
        liveBusy = false;
      }
    }
    box.replaceChildren();
    for (const [label, value, tone] of liveRows(liveCache.value)) {
      const row = document.createElement('div');
      row.className = 'cm-kv-row';
      if (tone) row.dataset.tone = tone;
      const name = document.createElement('span');
      name.textContent = label;
      const val = document.createElement('b');
      val.textContent = value;
      row.append(name, val);
      box.appendChild(row);
    }
  }

  // --- youtube --------------------------------------------------------------
  // One GET, cached in memory for four minutes: the route's own cache window, so
  // opening the panel again never adds a request. A failed read says so instead
  // of showing an old number as if it were new.
  let liveCache = null; // { at, value } or { at, error }
  let liveBusy = false;

  function minutesAgo(seconds) {
    const mins = Math.max(0, Math.round((Date.now() / 1000 - Number(seconds)) / 60));
    if (mins < 1) return 'এইমাত্র';
    if (mins < 60) return bn(mins) + ' মিনিট আগে';
    const hours = Math.round(mins / 60);
    return bn(hours) + ' ঘণ্টা আগে';
  }

  function liveRows(value) {
    const rows = [];
    if (!value) return rows;
    if (value.error) {
      rows.push(['লাইভ ফিড', 'পড়া যায়নি — আবার চেষ্টা হবে', 'warn']);
      return rows;
    }
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const videos = Array.isArray(value.videos) ? value.videos : [];
    const addedToday = videos.filter((item) => {
      const at = Date.parse(item.published_at || item.publishedAt || '');
      return !Number.isNaN(at) && at >= start;
    }).length;
    rows.push(['লাইভ ফিড পড়া হয়েছে', value.fetched_at ? minutesAgo(value.fetched_at) : '—', 'ok']);
    rows.push(['আজ যোগ হয়েছে', bn(addedToday) + 'টি ভিডিও', addedToday ? 'ok' : '']);
    // Per channel: the newest upload the feed carried, or a plain «নেই» — the
    // answer only speaks about the entries it actually received.
    const byChannel = new Map();
    for (const item of videos) {
      const name = item.channelTitle || 'অজানা চ্যানেল';
      const at = Date.parse(item.published_at || item.publishedAt || '') || 0;
      if (!byChannel.has(name) || at > byChannel.get(name)) byChannel.set(name, at);
    }
    for (const [name, at] of byChannel) {
      rows.push([name, at ? when(at / 1000) : 'সাম্প্রতিক তালিকায় নেই', at ? 'ok' : 'warn']);
    }
    return rows;
  }

  function paintYoutube() {
    // Independent of the catalogue: this panel works from the live route alone,
    // so it paints even when youtube-videos.json has not arrived.
    paintLiveSync();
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
        row.className = 'cm-kv-row';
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
        thumb.width = 120; thumb.height = 90;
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


  // The review sections themselves are admin.js's: it owns the tabs, the
  // filters, the list and the actions. This page only needs their names — for
  // the top-bar pill — and one place to record what the owner did here.
  // The sections the review half of the console can open. «ব্যর্থ প্রশ্ন» is one of
  // them: it is a queue of its own, not a card on the dashboard, and admin.js paints
  // it when the rail names it.
  const MANAGE = {
    comments: { title: 'মন্তব্য পর্যালোচনা' },
    questions: { title: 'প্রশ্নোত্তর' },
    writings: { title: 'জমা পড়া লেখা' },
    own: { title: 'নিজের লেখা' },
    failed: { title: 'ব্যর্থ প্রশ্ন' },
    // The footer's «পরামর্শ» box: a queue of its own, read in admin.js.
    suggestions: { title: 'পরামর্শ' },
  };

  // The bell, the rail badges and the count cards are written by admin.js: it is
  // the half that loads those four lists. This script only reads the numbers that
  // are already on the page (below), so one unlock is one set of requests.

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
      // A build name is a fixed string in the Worker's source, so it can lag behind
      // the deploy that carries it (one deploy shipped new code under an old name).
      // What actually proves «this is the build I just pushed» is the route list:
      // the newest route in the console's own source must be in it.
      const routes = data && Array.isArray(data.routes) ? data.routes : [];
      const build = (data && (data.build || data.version)) || '—';
      // The newest route this console expects: the one that carries the whole
      // dashboard in a single request. A deploy that predates it is named
      // honestly, so the owner knows the console is talking to an older Worker.
      // The newest deploy is the one that can close the site; if this route is
      // missing the console's «সাইট বন্ধ» press would fail, so say so plainly.
      const NEWEST_ROUTE = 'owner/site-status';
      const fresh = routes.includes(NEWEST_ROUTE);
      add('বিল্ড', build + (fresh ? ' · নতুন' : ' · পুরোনো নাম'), fresh ? 'ok' : 'warn');
      add('রুট সংখ্যা', routes.length ? bn(routes.length) : '—');
      add('সর্বশেষ রুট', fresh ? 'যুক্ত (' + NEWEST_ROUTE + ')' : 'নেই — নতুন ডিপ্লয় বাকি', fresh ? 'ok' : 'bad');
      add('নিজের লেখা রুট', routes.includes('admin/own') ? 'যুক্ত' : 'পুরোনো ডিপ্লয়', routes.includes('admin/own') ? 'ok' : 'bad');
    } catch (_) {
      add('Worker উত্তর', 'পৌঁছানো যায়নি', 'bad');
    }
    add('কনটেন্ট সূচি', index ? new Date(index.generated).toLocaleDateString('bn-BD') : 'আসেনি', index ? 'ok' : 'warn');
    add('লগইন সেশন', session?.active ? 'সক্রিয় (এই ট্যাব)' : 'নেই', session?.active ? 'ok' : 'warn');
    // How many requests this tab has spent of the minute it shares with the
    // Worker's limiter. A count of presses, not a reader number — and a warning
    // only when the next press would be refused.
    const queue = window.DawahxQueue;
    if (queue && typeof queue.lastMinute === 'number') {
      const used = queue.lastMinute;
      const cap = queue.perMinute || 10;
      const left = Math.max(0, cap - used);
      add('এই মিনিটে বাকি', bn(left) + ' / ' + bn(cap), left <= 2 ? 'warn' : 'ok');
    }
  }

  // --- sign in / out --------------------------------------------------------
  // One page, one gate: the markup of this script's panels and the review lists
  // are both behind #admin-panel, so unlocking is the whole page opening. The
  // sign-in card itself is hidden by CSS once data-admin-auth="in" is set, which
  // keeps a single source of truth for "is the owner in?".
  let unlocked = false;

  function unlock() {
    unlocked = true;
    document.body.classList.add('admin-unlocked');
    document.documentElement?.setAttribute('data-admin-auth', 'in');
    // the gate is gone, so a drawer that was left open has nothing to sit over
    setRail(false);
  }

  function lock() {
    password = '';
    unlocked = false;
    session?.clear();
    document.body.classList.remove('admin-unlocked');
    document.documentElement?.setAttribute('data-admin-auth', 'out');
    passwordEl.value = '';
    passwordEl.focus();
  }

  async function enterSecret(secret, quiet) {
    // admin.js may have unlocked the same page a moment earlier; it already
    // proved this secret against the Worker, so do not spend a second request.
    if (unlocked && passwordEl.value === '') {
      password = secret;
      await boot();
      return;
    }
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
      // A refused secret closes the page: no half-opened console.
      document.documentElement?.setAttribute('data-admin-auth', 'out');
      document.body.classList.remove('admin-unlocked');
      say(gateStatus,
        error.code === 'incorrect' ? 'পাসওয়ার্ড মিলছে না।'
          : error.code === 'rate_limit' ? 'সার্ভার এই মুহূর্তে বেশি অনুরোধ পেয়েছে — এক মিনিট পরে আবার চেষ্টা করুন।'
            : 'সার্ভারে পৌঁছানো যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।', 'error');
    } finally {
      enterBtn.disabled = false;
    }
  }

  // One submit handler for one page: the review half owns the route that proves
  // the secret, so it signs in and then opens this half. Handing the click over
  // (instead of running both) is what keeps a single unlock to a single request.
  gate?.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = passwordEl.value;
    if (!value) return say(gateStatus, 'পাসওয়ার্ড দিন।', 'error');
    if (!window.DawahxConsole?.signIn) return enterSecret(value);
    window.DawahxConsole.signIn(value);
  });

  // One sign-out for the whole page: both halves keep their state here, so the
  // button is read in both. (admin.js already listens to the same node; it drops
  // the session and the lists, this half closes its own panels.)
  signOutBtn?.addEventListener('click', () => {
    lock();
    setRail(false);
    say(gateStatus, 'বেরিয়ে গেছেন। আবার ঢুকতে পাসওয়ার্ড দিন।', 'info');
  });

  // --- navigation -----------------------------------------------------------
  for (const button of $$('[data-cms-view]')) {
    button.addEventListener('click', () => show(button.dataset.cmsView, button.dataset.manage));
  }
  for (const button of $$('[data-cm-days]')) {
    button.addEventListener('click', () => {
      chartDays = Number(button.dataset.cmDays) || 7;
      for (const other of $$('[data-cm-days]')) other.setAttribute('aria-pressed', other === button ? 'true' : 'false');
      paintChart();
    });
  }
  // The review filters (#admin-filters) are rebuilt by admin.js; nothing here
  // listens to them.
  $('cms-video-form')?.addEventListener('submit', addVideo);
  document.querySelector('.ad-top-brand')?.addEventListener('click', () => show('overview'));
  burger?.addEventListener('click', (event) => {
    event.preventDefault();
    setRail(!document.body.classList.contains('ad-rail-open'));
  });
  // Escape closes the drawer; anything that is not a phone wide enough to show
  // the rail outright closes it too, so a rotated tablet never keeps a scrim.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setRail(false);
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 900 && document.body.classList.contains('ad-rail-open')) setRail(false);
  });
  $('cms-reload')?.addEventListener('click', () => window.location.reload());
  // The bell goes where the work is: the first section that has anything in it.
  // The counts are admin.js's (it loaded the lists), so read them from the rail.
  $('admin-bell')?.addEventListener('click', () => {
    // Opening the bell with nothing waiting should say so, not silently land on
    // an empty comments list and leave the owner wondering what happened.
    let any = false;
    for (const kind of ['comments', 'questions', 'writings', 'own']) {
      for (const node of $$(`[data-admin-count="${kind}"]`)) {
        if (node.textContent.trim() && node.textContent.trim() !== '—') any = true;
      }
    }
    if (!any && !$('admin-bell')?.querySelector('[data-admin-count="pending"]')?.textContent?.trim()) {
      show('overview');
      return;
    }
    for (const kind of ['comments', 'questions', 'writings', 'own']) {
      for (const node of $$(`[data-admin-count="${kind}"]`)) {
        if (node.textContent.trim() && node.textContent.trim() !== '—') { show('manage', kind); return; }
      }
    }
    show('manage', 'comments');
  });
  // «সংযোগ পরীক্ষা» exists for one purpose: show the probe results. The panel is
  // `hidden` until a sign-in, so opening it means unhiding it, opening it and
  // asking for a fresh run — in that order (before this, the row changed the
  // section and nothing else happened).
  function openDiagnostics() {
    const box = $('admin-diagnostics');
    if (!box) return;
    if (document.documentElement.getAttribute('data-admin-auth') !== 'in') {
      return say(document.querySelector('[data-admin-status]'), 'আগে পাসওয়ার্ড দিয়ে ঢুকুন।', 'info');
    }
    show('overview', null, false);
    box.hidden = false;
    box.open = true;
    box.dataset.ran = '';
    box.dispatchEvent(new Event('toggle'));
    box.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    paintHealth();
  }
  for (const link of $$('[data-admin-jump]')) link.addEventListener('click', openDiagnostics);
  $('admin-diagnose')?.addEventListener('click', async () => {
    const box = $('admin-diagnostics');
    if (box) { box.open = true; box.dataset.ran = ''; box.dispatchEvent(new Event('toggle')); }
    await paintHealth();
  });

  // The hash is what a reload, a bookmark or the back button carries, so it is
  // read again whenever it changes — otherwise "back" did nothing at all.
  window.addEventListener('hashchange', () => {
    const [name, kind] = location.hash.replace(/^#/, '').split('/');
    if (!VIEWS.includes(name)) return;
    if (VIEWS.includes(view) && name === view && (!kind || kind === manageKind)) return;
    show(name, kind);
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

  // The review half proved the same secret on this page: open everything here
  // too, and skip a redundant request in enterSecret().
  document.addEventListener('dawahx:unlocked', () => {
    if (!unlocked) { unlock(); enterSecret(session?.password || password, true); }
  });

  document.addEventListener('dawahx:locked', () => {
    // admin.js saw a 401: the same secret is wrong for this half too.
    if (unlocked) { lock(); say(gateStatus, 'আবার পাসওয়ার্ড দিন।', 'info'); }
  });

  async function boot() {
    paintCommon();
    paintOverview();
    paintCollection();
    paintChart();
    paintYoutube();
    paintHealth();
    await loadOwnerVideos();
    const hash = location.hash.replace(/^#/, '');
    const [name, kind] = hash.split('/');
    if (['overview', 'collection', 'youtube', 'closure', 'manage'].includes(name)) show(name, kind);
    else show('overview');
  }

  // Two things must happen before the owner types anything: the sign-in card has
  // to be centred (the page's own CSS decides that) and the dashboard counts
  // have to exist as soon as the index file arrives. The counts are the only
  // thing this script starts before the password; nothing here spends a request
  // or needs the secret.
  async function start() {
    const stampNode = document.querySelector('[data-cms-today]');
    if (stampNode) stampNode.textContent = today.format(new Date());
    paintCommon();
    try {
      await loadIndex();
    } catch (_) {}
    paintCommon();
    paintOverview();
    paintCollection();
    paintChart();
    paintYoutube();
  }

  start();
})();
