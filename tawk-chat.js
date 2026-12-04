/* DAWAH X — «কথা বলুন» (tawk.to লাইভ চ্যাট)
   উদ্দেশ্য: পাঠক সরাসরি মানুষের সাথে কথা বলতে পারে; উত্তর দেন সাইটের তত্ত্বাবধায়ক।

   - tawk.to-র স্ক্রিপ্ট বাটনে চাপ দেওয়ার আগে লোডই হয় না। পাঠকের প্রথম পাতা
     তাই তৃতীয় পক্ষের কোনো কোডের জন্য অপেক্ষা করে না — যে চ্যাট খুলবে না, তার
     জন্য সাইট ধীর হবে না।
   - বাটনটি ডান-নিচে; এআই সহকারী বাঁ-নিচে (assistant.css) — দুটো একটার উপর
     আরেকটা পড়ে না।
   - tawk.to-র নিজের ভাসমান বাটন বন্ধ রাখা হয় (hideWidget), নাহলে সাইটে দুটো
     চ্যাট বাটন দেখাত। চ্যাট চলাকালীন সময়েও সেটি বন্ধ থাকে।
   - চ্যাট অ্যাডমিন প্যানেলে (admin.html) যায় না: ওই পাতা app.js লোড করে না।
   - ইন্টারনেট না থাকলে বা স্ক্রিপ্ট আটকে গেলে পাঠক নীরবে কিছু হারায় না —
     «পরে আবার চেষ্টা করুন» লেখাটি দেখে, বাকি সাইট আগের মতোই চলে। */
'use strict';
(function () {
  /* tawk.to ড্যাশবোর্ড → Administration → Channels → Chat Widget।
     এই দুটো মান গোপন নয়; এগুলো পাবলিক সাইটের embed ঠিকানা। */
  var PROPERTY = '6b13105ce2258aa1a44594eb';
  var WIDGET = '1k917frbb';
  var EMBED = 'https://embed.tawk.to/' + PROPERTY + '/' + WIDGET;
  /* স্ক্রিপ্ট না এলে বাটনটি আবার চাপা যাবে — একবার ব্যর্থ হয়ে চিরকাল নিষ্ক্রিয় নয়। */
  var GIVE_UP_MS = 15000;

  var here = (document.currentScript && document.currentScript.src)
    || (document.querySelector('script[src$="tawk-chat.js"]') || {}).src
    || location.href;
  var css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('tawk-chat.css', here).href;
  document.head.appendChild(css);

  var trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'dxc-trigger';
  trigger.dataset.state = 'idle';
  trigger.setAttribute('aria-label', 'কথা বলুন — সাইটের তত্ত্বাবধায়কের সাথে চ্যাট');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.6 3.6A.8.8 0 0 1 4 18.9V6.5Z"/></svg>'
    + '<span class="dxc-label">কথা বলুন</span>';
  var note = document.createElement('p');
  note.className = 'dxc-note';
  note.id = 'tawk-unavailable';
  note.setAttribute('role', 'status');
  note.hidden = true;
  note.textContent = 'চ্যাট এখন খুলছে না — ইন্টারনেট ঠিক থাকলে একটু পরে আবার চাপুন। বাকি সাইট আগের মতোই কাজ করছে।';

  var state = 'idle';      /* idle → loading → ready | failed */
  var giveUp = 0;
  var loaded = false;

  function setState(next) {
    state = next;
    trigger.dataset.state = next;
    trigger.disabled = next === 'loading';
    trigger.setAttribute('aria-busy', next === 'loading' ? 'true' : 'false');
    note.hidden = next !== 'failed';
  }

  /* tawk.to প্রস্তুত হলে তার নিজের বাটন লুকিয়ে চ্যাট খুলে দেওয়া হয়। */
  function openChat() {
    try {
      if (window.Tawk_API && typeof window.Tawk_API.maximize === 'function') window.Tawk_API.maximize();
    } catch (_) { /* tawk.to নিজেই সামলে নেবে */ }
  }

  function load() {
    if (loaded || state === 'loading') return;
    loaded = true;
    setState('loading');
    /* tawk.to এই hook-গুলো ডাকে; এগুলো আগে থেকে বসানো থাকে যাতে স্ক্রিপ্ট
       যত দ্রুতই প্রস্তুত হোক, একটি ডাকও হারিয়ে না যায়। */
    var api = window.Tawk_API = window.Tawk_API || {};
    window.Tawk_LoadStart = window.Tawk_LoadStart || new Date();
    api.hideWidget = function () { return false; };
    api.onLoad = function () { setState('ready'); openChat(); };
    api.onChatMaximized = function () {
      setState('ready');
      trigger.setAttribute('aria-expanded', 'true');
    };
    api.onChatMinimized = function () { trigger.setAttribute('aria-expanded', 'false'); };

    var script = document.createElement('script');
    script.async = true;
    script.charset = 'UTF-8';
    script.src = EMBED;
    script.setAttribute('crossorigin', '*');
    script.onerror = function () { loaded = false; setState('failed'); };
    document.head.appendChild(script);

    /* তৃতীয় পক্ষের স্ক্রিপ্ট কখনো কখনো নীরবে আটকে যায় (বিজ্ঞাপন-ব্লকার, বা tawk.to-র
       দিকের সমস্যা): তখন বাটনকে চিরকাল «লোড হচ্ছে» দেখিয়ে রাখা হয় না। */
    window.clearTimeout(giveUp);
    giveUp = window.setTimeout(function () {
      if (state !== 'loading') return;
      loaded = false;
      setState('failed');
    }, GIVE_UP_MS);
  }

  trigger.addEventListener('click', function () {
    if (state === 'ready') { openChat(); return; }
    load();
  });

  document.body.append(trigger, note);
})();
