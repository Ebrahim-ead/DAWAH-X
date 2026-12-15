/* «নিজের লেখা» — the owner's collection, open to every reader.
 *
 * The articles are written in admin.html and stored by the Worker. This page
 * asks /own-articles for the published ones and renders each body with a small,
 * fixed markdown subset. Nothing here ever inserts HTML: every node is built
 * with textContent, so a text written in the editor cannot become a script.
 */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const endpoint = 'https://dawahx-assistant.www-mdrazu55555.workers.dev';
  const listEl = $('own-list');
  const statusEl = $('own-status');
  const reader = $('own-reader');
  const articleEl = $('own-article');
  const titleEl = $('own-title');
  const metaEl = $('own-meta');
  const sourceEl = $('own-source');
  const sourceWrap = $('own-source-wrap');
  const backBtn = $('own-back');
  const countEl = $('own-count');
  if (!listEl) return;

  let articles = [];
  // Reader-side filters: a search box and one chip per kind. Both only narrow
  // what is already loaded, so they work offline and can never hide a source
  // that failed to load — the list itself still shows whatever arrived.
  const searchEl = $('own-search');
  const tagsEl = $('own-tags');
  let query = '';
  let activeTag = '';
  const scrollBehavior = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  const say = (text, tone) => {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    statusEl.dataset.tone = tone || '';
  };

  const dateFormat = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'long', timeZone: 'Asia/Dhaka' });
  const whenText = (seconds) => {
    const at = Number(seconds) * 1000;
    return Number.isFinite(at) && at > 0 ? dateFormat.format(new Date(at)) : '';
  };

  // The renderer lives in writing-markdown.js so the editor preview and this
  // page can never drift apart. It only ever builds text nodes.
  const markdown = window.DawahxMarkdown;
  const renderBody = (text) => markdown.renderBody(text, { headingBase: 2 });
  // A source link is only offered when it is an ordinary web address.
  const LINK = /^https?:\/\/[^\s)]+$/i;

  // --- list and reader ----------------------------------------------------
  function showList() {
    reader.hidden = true;
    articleEl.replaceChildren();
    listEl.hidden = false;
    if (location.hash.startsWith('#')) history.replaceState(null, '', location.pathname + location.search);
    backBtn.blur();
    listEl.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
  }

  // The archive stores rendered HTML from the original EAD pages. It is passed
  // through the same allow-list as before: only the handful of tags the reading
  // column needs survive, no attributes except a plain href, and nothing that
  // can run.
  const ALLOWED = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'HR', 'CODE', 'PRE', 'A', 'DIV', 'SPAN', 'SUP', 'SUB', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
  function safeArchive(html) {
    const out = document.createDocumentFragment();
    let doc;
    try {
      // A detached document: nothing in it is loaded, so no image or iframe can
      // even start a request while the tree is being cleaned.
      doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    } catch (_) {
      return out;
    }
    const copy = (node, parent) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          parent.appendChild(document.createTextNode(child.nodeValue));
          continue;
        }
        if (child.nodeType !== 1) continue;
        const name = child.tagName;
        if (!ALLOWED.has(name)) {
          // A script, style or embedded frame is dropped with its contents; any
          // other unknown element (a wrapper <section>, say) keeps its words.
          if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|IFRAME|OBJECT|EMBED|SVG|MATH|FORM)$/.test(name)) continue;
          copy(child, parent);
          continue;
        }
        const element = document.createElement(name.toLowerCase());
        if (name === 'A') {
          const href = child.getAttribute('href') || '';
          if (/^https?:\/\//i.test(href)) {
            element.href = href;
            element.target = '_blank';
            element.rel = 'noopener noreferrer';
          }
        }
        copy(child, element);
        parent.appendChild(element);
      }
    };
    copy(doc.body || doc.documentElement, out);
    return out;
  }

  function bodyOf(article) {
    if (typeof article.body === 'string' && article.body) return renderBody(article.body);
    if (typeof article.html === 'string' && article.html) return safeArchive(article.html);
    return document.createDocumentFragment();
  }

  function open(article, viaHash) {
    titleEl.textContent = article.title;
    if (metaEl) {
      const kind = article.kind || 'নিজস্ব প্রবন্ধ';
      const date = whenText(article.publish_at || article.created_at);
      metaEl.textContent = 'লেখক: Ebrahim Ead' + (date ? ' · ' + date : '') + (kind ? ' · ' + kind : '');
    }
    if (sourceWrap && sourceEl) {
      if (LINK.test(article.source || '')) {
        sourceEl.href = article.source;
        sourceWrap.hidden = false;
      } else {
        sourceEl.removeAttribute('href');
        sourceWrap.hidden = true;
      }
    }
    articleEl.replaceChildren(bodyOf(article));
    listEl.hidden = true;
    reader.hidden = false;
    titleEl.setAttribute('tabindex', '-1');
    titleEl.focus({ preventScroll: true });
    if (!viaHash) history.replaceState(null, '', '#w/' + String(article.id));
    reader.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
  }

  function render(items) {
    listEl.replaceChildren();
    if (countEl) {
      const total = articles.length;
      const shown = items.length;
      countEl.textContent = shown
        ? new Intl.NumberFormat('bn-BD').format(shown) + 'টি লেখা' + (shown !== total ? ' (মোট ' + new Intl.NumberFormat('bn-BD').format(total) + ')' : '')
        : '';
    }
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'own-empty';
      empty.textContent = articles.length
        ? 'এই খোঁজে কোনো লেখা মেলেনি। অন্য শব্দ বা ধরন দিয়ে চেষ্টা করুন।'
        : 'এখনও কোনো লেখা প্রকাশ করা হয়নি। লেখাগুলো শীঘ্রই এখানে আসবে, ইনশাআল্লাহ।';
      listEl.appendChild(empty);
      return;
    }
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'own-card';

      const kind = document.createElement('span');
      kind.className = 'own-card-kind';
      kind.textContent = item.kind || 'নিজস্ব প্রবন্ধ';
      // Cards from the older collection are labelled so a reader can tell where
      // a text came from without opening it.
      if (item.html && !item.body) kind.dataset.origin = 'archive';

      const heading = document.createElement('h3');
      heading.textContent = item.title;

      const desc = document.createElement('p');
      desc.textContent = item.excerpt || markdown.summarise(item.body || '', 180);

      const foot = document.createElement('div');
      foot.className = 'own-card-foot';
      const date = document.createElement('span');
      date.className = 'own-card-date';
      const stamp = item.publish_at ? (typeof item.publish_at === 'number' ? item.publish_at : Date.parse(item.publish_at) / 1000) : item.created_at;
      date.textContent = whenText(stamp);

      const read = document.createElement('button');
      read.type = 'button';
      read.textContent = 'সম্পূর্ণ লেখাটি পড়ুন';
      read.addEventListener('click', () => open(item));

      foot.append(read, date);
      card.append(kind, heading, desc, foot);
      listEl.appendChild(card);
    }
  }

  const kindOf = (item) => item.kind || 'নিজস্ব প্রবন্ধ';
  function filtered() {
    const q = query.trim().toLowerCase();
    return articles.filter((item) => {
      if (activeTag && kindOf(item) !== activeTag) return false;
      if (!q) return true;
      return (item.title + ' ' + (item.excerpt || '') + ' ' + kindOf(item)).toLowerCase().includes(q);
    });
  }

  function buildTags() {
    if (!tagsEl) return;
    const kinds = [];
    for (const item of articles) {
      const kind = kindOf(item);
      if (!kinds.includes(kind)) kinds.push(kind);
    }
    if (kinds.length < 2) {
      // One kind (or none) is not a choice — a lone chip would just be noise.
      tagsEl.replaceChildren();
      tagsEl.hidden = true;
      return;
    }
    tagsEl.hidden = false;
    tagsEl.replaceChildren();
    for (const label of ['সব', ...kinds]) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip' + ((activeTag || 'সব') === label ? ' on' : '');
      chip.setAttribute('aria-pressed', String((activeTag || 'সব') === label));
      chip.textContent = label;
      chip.addEventListener('click', () => {
        activeTag = label === 'সব' ? '' : label;
        buildTags();
        render(filtered());
      });
      tagsEl.appendChild(chip);
    }
  }

  function openFromHash() {
    const match = /^#w\/([a-z0-9-]{1,60})$/i.exec(location.hash);
    if (!match) return false;
    const key = match[1].toLowerCase();
    const found = articles.find((item) => String(item.id).toLowerCase() === key);
    if (!found) return false;
    open(found, true);
    return true;
  }

  const request = async (path) => {
    const response = await fetch(endpoint + path, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('status ' + response.status);
    const data = await response.json();
    return Array.isArray(data.articles) ? data.articles : [];
  };

  // Two sources, one list. The owner's new articles come from the database and
  // are the reason this page needs no redeploy; the older EAD collection is a
  // fixed archive of the sixteen long pieces. Whichever is available is shown —
  // one failing must not hide the other.
  async function load() {
    say('লেখাগুলো আনা হচ্ছে…', 'info');
    const [fresh, archive] = await Promise.allSettled([
      request('/own-articles'),
      request('/own-articles/archive'),
    ]);
    const fromDb = fresh.status === 'fulfilled' ? fresh.value : [];
    const fromArchive = archive.status === 'fulfilled' ? archive.value : [];
    articles = [...fromDb, ...fromArchive];
    if (!articles.length) {
      say(
        fresh.status === 'rejected' && archive.status === 'rejected'
          ? 'লেখাগুলো এখন আনা যাচ্ছে না। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।'
          : '',
        fresh.status === 'rejected' && archive.status === 'rejected' ? 'error' : '',
      );
    } else {
      say('', '');
    }
    buildTags();
    render(filtered());
    if (!openFromHash()) listEl.hidden = false;
  }

  if (searchEl && typeof searchEl.addEventListener === 'function') {
    searchEl.addEventListener('input', () => {
      query = searchEl.value || '';
      render(filtered());
    });
  }

  backBtn?.addEventListener('click', showList);
  window.addEventListener('hashchange', () => {
    if (!openFromHash()) showList();
  });

  load();
})();
