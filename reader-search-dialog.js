/* «সাইটে খুঁজুন» — কুরআন ও হাদীছের পাতার জন্য।
   ---------------------------------------------------------------------------
   index.html-এ এই বোতামটি app.js তৈরি করে, কিন্তু quran.html ও hadith.html
   app.js লোড করে না (ওরা scripture-app.js চালায়)। ফলে ওই দুই পাতায় সাইটের
   নিজের খোঁজা একেবারেই ছিল না — ব্যবহারকারী যে «সব পাতায় একই নেভিগেশন ও
   search» চেয়েছিলেন, সেটি এই ফাঁক থেকেই আসছিল।

   পুরো app.js ওখানে লোড করা যায় না (তার অনেক কিছু ওই পাতায় নেই), তাই এই
   ছোট ফাইলটি কেবল বোতাম ও ফলাফলের তালিকা বানায়, আর লেখা খোঁজার কাজটা
   reader-assistant-search.js-এর দawahxAssistantSearch()-কে দেয়। ওই ফাইল
   ইতিমধ্যেই quran.html ও hadith.html-এ লোড করা আছে, তাই নতুন কোনো অনুরোধ
   বা নতুন কোনো ডেটা ফাইল লাগে না। ------------------------------------------- */
(function () {
  'use strict';
  if (window.__dxSearchMounted) return;
  if (!document.querySelector('header.top .acts')) return;
  if (document.getElementById('dxp-open')) return;   /* app.js আগেই বসিয়ে দিয়েছে */
  window.__dxSearchMounted = true;

  var SEARCH_TIMEOUT = 13000;
  var dlg = null, input = null, list = null, note = null, timer = 0, seq = 0;

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function build() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'dxs';
    dlg.id = 'dxs';
    dlg.setAttribute('aria-label', 'সাইটে খুঁজুন');
    dlg.innerHTML =
      '<form class="dxs-form" method="dialog">' +
        '<label class="dxs-label" for="dxs-q">সাইটে খুঁজুন</label>' +
        '<input id="dxs-q" type="search" autocomplete="off" enterkeyhint="search" ' +
               'placeholder="লেখা খুঁজুন — নামাজ, তাকদীর, যাকাত…" aria-describedby="dxs-note">' +
        '<button class="dxs-close" type="submit" value="close" aria-label="বন্ধ করুন">×</button>' +
      '</form>' +
      '<p class="dxs-note" id="dxs-note" role="status" aria-live="polite"></p>' +
      '<div class="dxs-list" role="list"></div>';
    document.body.appendChild(dlg);
    input = dlg.querySelector('#dxs-q');
    list = dlg.querySelector('.dxs-list');
    note = dlg.querySelector('#dxs-note');

    input.addEventListener('input', function () {
      clearTimeout(timer);
      var q = input.value.trim();
      if (q.length < 2) { list.innerHTML = ''; note.textContent = 'অন্তত দুটি অক্ষর লিখুন।'; return; }
      note.textContent = 'খোঁজা হচ্ছে…';
      timer = setTimeout(function () { run(q); }, 260);
    });
    return dlg;
  }

  function render(hits, q) {
    list.innerHTML = [];
    if (!hits.length) {
      note.textContent = '“' + q + '” — কোনো লেখা পাওয়া যায়নি। অন্য শব্দে চেষ্টা করুন।';
      return;
    }
    var n = hits.length;
    try { n = new Intl.NumberFormat('bn-BD').format(n); } catch (e) { n = String(n); }
    note.textContent = '“' + q + '” — ' + n + 'টি লেখা';
    var frag = document.createDocumentFragment();
    hits.forEach(function (h) {
      var a = document.createElement('a');
      a.className = 'dxs-r';
      a.setAttribute('role', 'listitem');
      a.href = 'read.html?k=' + encodeURIComponent(h.k) + '&from=' + encodeURIComponent(h.side || 'q');
      a.innerHTML = '<span class="dxs-tag">' + esc(h.side === 'f' ? 'ফতোয়া' : 'প্রশ্নোত্তর') + '</span>' +
                    '<b>' + esc(h.title) + '</b>';
      a.addEventListener('click', function () { close(); });
      frag.appendChild(a);
    });
    list.appendChild(frag);
  }

  function run(q) {
    var mine = ++seq;
    var budget = new Promise(function (_, reject) {
      setTimeout(function () { reject(new Error('timeout')); }, SEARCH_TIMEOUT);
    });
    var ask = window.dawahxAssistantSearch
      ? Promise.resolve(window.dawahxAssistantSearch(q))
      : Promise.reject(new Error('search unavailable'));
    Promise.race([ask, budget]).then(function (res) {
      if (mine !== seq) return;                       /* a newer keystroke won */
      render((res && res.texts) || [], q);
    }).catch(function () {
      if (mine !== seq) return;
      note.textContent = 'খোঁজা যাচ্ছে না — ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
      list.innerHTML = '';
    });
  }

  function open() {
    build();
    if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } }
    else dlg.setAttribute('open', '');
    setTimeout(function () { input.focus(); input.select(); }, 30);
  }
  function close() {
    if (!dlg) return;
    if (typeof dlg.close === 'function') { try { dlg.close(); } catch (e) {} }
    dlg.removeAttribute('open');
  }

  /* --- the button itself, in the same header slot app.js uses ------------- */
  var acts = document.querySelector('header.top .acts');
  var burger = acts.querySelector('#burger');
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dxp-trigger dxp-trigger-in';
  btn.id = 'dxp-open';
  btn.setAttribute('aria-label', 'সাইটে খুঁজুন');
  btn.setAttribute('aria-keyshortcuts', 'Control+K Meta+K');
  btn.title = 'সাইটে খুঁজুন (Ctrl+K)';
  btn.innerHTML = '<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" fill="none" r="7" stroke="currentColor" stroke-width="2"></circle><path d="m20.2 20.2-3.7-3.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path></svg>';
  btn.addEventListener('click', open);
  if (burger) acts.insertBefore(btn, burger); else acts.appendChild(btn);

  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K') && !typing) { e.preventDefault(); open(); }
    else if (e.key === 'Escape' && dlg && dlg.hasAttribute('open')) { close(); }
  });
})();
