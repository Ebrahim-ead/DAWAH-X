/* ==========================================================================
   লেখার সিরিজের সূচি — ২১২টি সিরিজের ভেতরে খোঁজা, অক্ষর অনুযায়ী বাছাই
   আর পৃষ্ঠা ভাগ। পুরোটা JavaScript-এ হয়: স্ক্রিপ্ট না চললেও (বা সার্চ
   ইঞ্জিনের চোখে) পুরো তালিকাটাই আগের মতো দেখা যায়, কোনো লেখা লুকিয়ে যায় না।
   ========================================================================== */
(() => {
  'use strict';

  const list = document.querySelector('.series-index-list');
  if (!list) return;
  const items = [...list.children].filter(li => li.querySelector('a'));
  if (items.length < 2) return;

  const PER = 24;
  const normalize = value => String(value || '')
    .normalize('NFC')
    .toLocaleLowerCase()
    .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
  const bn = n => String(n).replace(/[0-9]/g, d => '০১২৩৪৫৬৭৮৯'[d]);

  /* প্রতিটি সারির শিরোনাম ও খোঁজার টেক্সট একবারই তৈরি হয় */
  const rows = items.map(li => {
    const title = (li.querySelector('b')?.textContent || li.textContent || '').trim();
    return { li, title, text: normalize(title), first: title.slice(0, 1) };
  });

  /* ---- কাঠামো: খোঁজার ঘর, অক্ষরের বোতাম, গোনা, তালিকা, পৃষ্ঠা-বার ---- */
  const bar = document.createElement('div');
  bar.className = 'series-filter';
  bar.innerHTML =
    '<div class="series-search">' +
      '<label class="series-search-label" for="series-q">সিরিজের নাম ধরে খুঁজুন</label>' +
      '<input id="series-q" type="search" inputmode="search" autocomplete="off" placeholder="যেমন: ইখলাছ, তাওহীদ, সিরাত">' +
    '</div>' +
    '<div class="series-letters" role="group" aria-label="শিরোনামের প্রথম অক্ষর দিয়ে বাছাই"><button type="button" class="series-letter on" data-letter="" aria-pressed="true">সব</button></div>';
  const note = document.createElement('p');
  note.className = 'series-filter-note';
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  const pager = document.createElement('div');
  pager.className = 'series-pager';
  pager.hidden = true;
  list.before(bar);
  list.after(note, pager);

  const input = bar.querySelector('#series-q');
  const letters = bar.querySelector('.series-letters');

  /* প্রথম অক্ষরগুলো তালিকা থেকেই আসে — কোনো বানানো তালিকা নয় */
  const seen = new Set();
  for (const row of rows) {
    if (!row.first || seen.has(row.first)) continue;
    seen.add(row.first);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'series-letter';
    button.dataset.letter = row.first;
    button.setAttribute('aria-pressed', 'false');
    button.textContent = row.first;
    letters.append(button);
  }

  /* ---- অবস্থা: ঠিকানায় রাখা হয় (?q=&l=&p=) যাতে লিংক পাঠালে একই জায়গা খোলে ---- */
  const params = new URLSearchParams(location.search);
  let query = (params.get('q') || '').slice(0, 60);
  let letter = params.get('l') || '';
  let page = Math.max(1, parseInt(params.get('p'), 10) || 1);
  if (!seen.has(letter)) letter = '';
  input.value = query;
  if (letter) {
    letters.querySelectorAll('.series-letter').forEach(b => {
      const on = b.dataset.letter === letter;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function sync() {
    const p = new URLSearchParams(location.search);
    if (query) p.set('q', query); else p.delete('q');
    if (letter) p.set('l', letter); else p.delete('l');
    if (page > 1) p.set('p', String(page)); else p.delete('p');
    const url = location.pathname + (p.toString() ? '?' + p.toString() : '') + location.hash;
    try { history.replaceState(history.state, '', url); } catch (_) { /* ঠিকানা বদলানো না গেলেও তালিকা ঠিক */ }
  }

  function draw() {
    const terms = normalize(query).split(' ').filter(Boolean);
    const hits = rows.filter(row => (!letter || row.first === letter) && terms.every(t => row.text.includes(t)));
    const pages = Math.max(1, Math.ceil(hits.length / PER));
    if (page > pages) page = pages;
    const start = (page - 1) * PER;
    const shown = new Set(hits.slice(start, start + PER));
    for (const row of rows) {
      const visible = shown.has(row);
      row.li.hidden = !visible;
    }
    const total = rows.length;
    note.textContent = hits.length === total
      ? `মোট ${bn(total)}টি সিরিজ।`
      : hits.length
        ? `মোট ${bn(total)}টির মধ্যে ${bn(hits.length)}টি মিলেছে${hits.length > PER ? ` · পৃষ্ঠা ${bn(page)} / ${bn(pages)}` : ''}`
        : 'এই খোঁজে কোনো সিরিজ পাওয়া যায়নি — শব্দ ছোট করুন বা «সব» অক্ষর বেছে নিন।';

    pager.replaceChildren();
    pager.hidden = pages <= 1;
    if (pages > 1) {
      const make = (label, target, disabled, aria) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'series-page-btn';
        b.textContent = label;
        if (aria) b.setAttribute('aria-label', aria);
        b.disabled = disabled;
        b.addEventListener('click', () => { page = target; draw(); sync(); list.scrollIntoView({ block: 'start' }); });
        return b;
      };
      const label = document.createElement('span');
      label.className = 'series-page-label';
      label.textContent = `পৃষ্ঠা ${bn(page)} / ${bn(pages)}`;
      pager.append(make('← আগের', page - 1, page <= 1, 'আগের পৃষ্ঠা'), label, make('পরের →', page + 1, page >= pages, 'পরের পৃষ্ঠা'));
    }
  }

  let timer;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { query = input.value.trim().slice(0, 60); page = 1; draw(); sync(); }, 140);
  });
  letters.addEventListener('click', event => {
    const button = event.target.closest('.series-letter');
    if (!button) return;
    letter = button.dataset.letter || '';
    page = 1;
    letters.querySelectorAll('.series-letter').forEach(b => {
      const on = b === button;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    draw(); sync();
  });

  draw(); sync();
})();
