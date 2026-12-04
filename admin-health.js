/* ==========================================================================
   পরিচালকের এক-পর্দার স্বাস্থ্য-দৃশ্য।
   প্রতিটি সংখ্যা সাইটের নিজের ফাইল থেকে আসে — content-index.json, stats.json,
   live.json, content-history.json। কোনো অনুমান, কোনো বানানো গ্রাফ নয়: কোনো
   ফাইল না পেলে সেটাই লেখা থাকে («পাওয়া যায়নি»), আর কারণও লেখা থাকে।
   টোকেন বা ইমেইল কিছুই এখানে আসে না — এই স্ক্রিপ্ট কেবল প্রকাশ্য ফাইল পড়ে।
   ========================================================================== */
(() => {
  'use strict';

  const box = document.querySelector('[data-admin-health]');
  if (!box) return;

  const bn = n => String(n).replace(/[0-9]/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  const num = n => (typeof n === 'number' && Number.isFinite(n) ? bn(n.toLocaleString('en-US')) : '—');
  const age = stamp => {
    const then = Date.parse(stamp || '');
    if (Number.isNaN(then)) return 'সময় অজানা';
    const mins = Math.round((Date.now() - then) / 60000);
    if (mins < 1) return 'এইমাত্র';
    if (mins < 90) return bn(mins) + ' মিনিট আগে';
    const hours = Math.round(mins / 60);
    if (hours < 36) return bn(hours) + ' ঘণ্টা আগে';
    return bn(Math.round(hours / 24)) + ' দিন আগে';
  };
  /* ২০২৬-১২-০২-এর মতো তারিখ বাংলা অঙ্কে, মাসের নাম ছাড়াই (ফাইল যেমন লেখে) */
  const bnTime = value => String(value || '').replace(/[0-9]/g, d => '০১২৩৪৫৬৭৮৯'[d]);
  const getJSON = url => fetch(url, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null);

  function card(label, value, note, tone) {
    const wrap = document.createElement('article');
    wrap.className = 'ad-health-card';
    if (tone) wrap.dataset.tone = tone;
    const small = document.createElement('span');
    small.className = 'ad-health-label';
    small.textContent = label;
    const strong = document.createElement('b');
    strong.className = 'ad-health-value';
    strong.textContent = value;
    wrap.append(small, strong);
    if (note) {
      const p = document.createElement('small');
      p.className = 'ad-health-note';
      p.textContent = note;
      wrap.append(p);
    }
    return wrap;
  }

  function rows(title, lines) {
    const section = document.createElement('section');
    section.className = 'ad-health-group';
    const h = document.createElement('h3');
    h.textContent = title;
    const list = document.createElement('ul');
    for (const [name, value] of lines) {
      const li = document.createElement('li');
      const a = document.createElement('span');
      a.textContent = name;
      const b = document.createElement('b');
      b.textContent = value;
      li.append(a, b);
      list.append(li);
    }
    section.append(h, list);
    return section;
  }

  async function paint() {
    const [index, stats, live, history] = await Promise.all([
      getJSON('content-index.json'),
      getJSON('stats.json'),
      getJSON('live.json'),
      getJSON('content-history.json'),
    ]);
    box.replaceChildren();
    /* content-history.json keeps `days` as a date → count map */
    const rawDays = history && history.days && typeof history.days === 'object' ? history.days : {};
    const days = Object.keys(rawDays).sort().map(date => ({ date, texts: Number(rawDays[date]) || 0 }));

    /* ---- উপরের সারি: কত লেখা, কত হাদিস, কত ভিডিও, কত বই ---- */
    const sources = (index && index.sources) || {};
    const top = document.createElement('div');
    top.className = 'ad-health-top';
    top.append(
      card('মোট লেখা', num(sources.texts), stats && stats.updated ? 'হালনাগাদ ' + bnTime(stats.updated) : '', 'green'),
      card('হাদিস', num(sources.hadith), index && index.hadith ? bn(index.hadith.books.length) + ' গ্রন্থ' : '', 'blue'),
      card('ভিডিও', num(sources.videos), index && index.videos ? bn(index.videos.week) + 'টি এই সপ্তাহে' : '', 'purple'),
      card('বই', num(sources.books), 'পাঠ-পাতা প্রস্তুত', 'gold'),
    );
    box.append(top);

    /* ---- মাঝের সারি: কোন অংশ কত পুরোনো ---- */
    const freshness = [];
    if (index) freshness.push(['সাইটের সূচি তৈরি', age(index.generated)]);
    if (stats) freshness.push(['পরিসংখ্যান লেখা', age(stats.updated ? stats.updated + 'T00:00:00Z' : '')]);
    if (live) freshness.push(['লাইভ তথ্য দেখা', age(live.updated)]);
    if (history && days.length) freshness.push(['ইতিহাসের দিন', bn(days.length) + 'টি']);
    if (!freshness.length) freshness.push(['ফাইল পাওয়া যায়নি', 'content-index.json নেই']);
    const middle = document.createElement('div');
    middle.className = 'ad-health-mid';
    middle.append(rows('কতটা হালনাগাদ', freshness));

    /* ---- ভিডিওর সৎ সংখ্যা: তারিখ না থাকলে সেটাও লেখা থাকে ---- */
    if (index && index.videos) {
      const v = index.videos;
      middle.append(rows('ভিডিওর হিসাব', [
        ['মোট', num(v.total)],
        ['প্রকাশের তারিখ আছে', num(v.withDate)],
        ['তারিখ অজানা', num(v.datesUnknown)],
        ['লুকানো (ব্লকলিস্ট)', num(v.blocked)],
        ['এই মুহূর্তে লাইভ', num(v.liveNow)],
      ]));
    }
    box.append(middle);

    /* ---- নিচের সারি: দীর্ঘদিনের ধারা, যদি ইতিহাস থাকে ---- */
    if (days.length) {
      const last = days.slice(-14);
      const chart = document.createElement('div');
      chart.className = 'ad-health-chart';
      chart.setAttribute('role', 'img');
      const peak = Math.max(1, ...last.map(d => Number(d.texts) || 0));
      chart.setAttribute('aria-label', `শেষ ${last.length} দিনে লেখা যোগ হয়েছে — দিনপ্রতি সবচেয়ে বেশি ${bn(peak)}টি`);
      for (const day of last) {
        const bar = document.createElement('span');
        const value = Number(day.texts) || 0;
        bar.style.setProperty('--h', String(Math.max(4, Math.round((value / peak) * 100))) + '%');
        bar.title = (day.date || '') + ' — ' + bn(value) + 'টি লেখা';
        bar.setAttribute('aria-hidden', 'true');
        chart.append(bar);
      }
      if (!chart.children.length) chart.textContent = 'ইতিহাসে এখনো দিন নেই।';
      box.append(rows('শেষ ১৪ দিনে লেখা', [['সর্বোচ্চ দিনে', bn(peak) + 'টি']]));
      box.append(chart);
    }

    const foot = document.createElement('p');
    foot.className = 'ad-health-foot';
    foot.textContent = !index
      ? 'content-index.json পাওয়া যায়নি — সাইটের সূচি তৈরি হলে এই পর্দা নিজেই ভরে যাবে।'
      : 'সব সংখ্যা সাইটের প্রকাশ্য ফাইল থেকে; কোনো অনুমান যোগ করা হয় না।';
    box.append(foot);
  }

  paint();
  /* ফিরে এলে বা প্যানেল আবার খুললে একবার নতুন করে পড়া হয় */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') paint();
  });
})();
