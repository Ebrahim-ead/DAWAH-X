/* DAWAH X — tawk.to লাইভ চ্যাট
   tawk.to-র নিজের ভাসমান বাটনটাই ব্যবহার করা হয়; সাইটের নিজের কোনো চ্যাট
   বাটন নেই।

   - বাটনের চেহারা, নাম, স্বাগত বার্তা — সব tawk.to ড্যাশবোর্ড থেকে বদলানো যায়,
     কোডে হাত দিতে হয় না।
   - চ্যাট অ্যাডমিন প্যানেলে যায় না: ওই পাতা app.js লোড করে না।
   - সাইটে একাধিকবার লোড হলে (একই পাতায় দুবার app.js) দ্বিতীয়বার আর বসে না।

   লেজি: আগে প্রতিটি পাতায় সাথে সাথেই tawk.to-র বাইরের স্ক্রিপ্ট, ফন্ট আর CSS
   নামত — প্রথম আঁকা ধীর হত। এখন embed আসে
     (ক) পাঠক নিজে চ্যাট চাইলে (`[data-tawk-open]` — সাইটের চ্যাট বোতাম),
         অথবা
     (খ) পাতা পুরো শান্ত হওয়ার পরে (requestIdleCallback, নইলে ২.৫ সেকেন্ড পরে)
         পাঠক যদি তখনো ওই পাতায় থাকে।
   মোবাইলে (৪.৫ ইঞ্চি/ধীর সংযোগ) লেজিটা আরও বেশি কাজে দেয়: বাইরের স্ক্রিপ্টের
   জন্য প্রথম আঁকা অপেক্ষা করতে হয় না।

   টাইটেল: tawk.to নতুন মেসেজ এলে document.title বদলে «1 নতুন মেসেজ» করে দিত,
   তাই পাঠকের ট্যাবে লেখাটির নাম হারিয়ে যেত। এখন তেমন সংখ্যা-শিরোনাম আটকে
   সাইটের নিজের শিরোনাম ফিরিয়ে দেওয়া হয় (তফসিল নিচে); tawk শুধু নিজের
   বাটনে সংখ্যা দেখায়। */
'use strict';
(function () {
  if (window.__dawahxTawk) return;
  window.__dawahxTawk = true;

  /* tawk.to ড্যাশবোর্ড → Administration → Channels → Chat Widget।
     এই দুটো মান গোপন নয়; এগুলো পাবলিক সাইটের embed ঠিকানা। */
  var PROPERTY = '6b13105ce2258aa1a44594eb';
  var WIDGET = '1k917frbb';
  var SRC = 'https://embed.tawk.to/' + PROPERTY + '/' + WIDGET;

  window.Tawk_API = window.Tawk_API || {};

  /* tawk.to নতুন মেসেজ এলে document.title বদলে «1 নতুন মেসেজ» করে দেয়, তাই
     পাঠকের ট্যাবে লেখাটির নাম হারিয়ে যায়। `<title>`-এ যা লেখা আছে সেটাই সাইটের
     নাম; tawk-এর «সংখ্যা + কথা» ধাঁচের নাম আটকে সেটাই ফিরিয়ে দেওয়া হয়, আর
     পাঠকের নিজের (অন্য স্ক্রিপ্টের) নাম মেনে নেওয়া হয়।
       - `Tawk_API.setTitle` নীরব: কিছু সংস্করণ এই পথেই টাইটেল লেখে।
       - বাকিরা MutationObserver-এ ধরা পড়ে।
     tawk.to ঠিক এই কাজটাই পেজ-টাইটেলে করে, তাই এটি সাইটের আচরণ বদলায় না —
     কেবল ফিরিয়ে আনে। */
  var siteTitle = (document.querySelector('title') || {}).textContent || document.title;
  window.Tawk_API.setTitle = function () {};
  function guardTitle() {
    var now = document.title;
    if (now !== siteTitle && /^\s*\d+\s+/.test(now)) { document.title = siteTitle; return; }
    siteTitle = now;                    // the page's own new name (an article, a search…)
  }
  try {
    new MutationObserver(guardTitle)
      .observe(document.querySelector('title') || document.head, { childList: true, subtree: true, characterData: true });
  } catch (_) {}

  var loaded = false;
  function load() {
    if (loaded) return;
    loaded = true;
    if (document.querySelector('script[src*="embed.tawk.to"]')) return;
    window.Tawk_LoadStart = new Date();
    var script = document.createElement('script');
    script.async = true;
    script.charset = 'UTF-8';
    script.src = SRC;
    /* 'anonymous' is the only CORS-mode value the spec allows ('*' is not a
       valid attribute value; browsers coerce it, but then a drop of the
       Access-Control-Allow-Origin header would break the widget silently). */
    script.crossOrigin = 'anonymous';
    document.head.appendChild(script);
  }


  /* (ক) পাঠক নিজে চ্যাট চাইলে — সাইটের চ্যাট বোতাম (`data-tawk-open`) */
  function openChat() {
    load();
    var tries = 0;
    function maximize() {
      if (window.Tawk_API && typeof window.Tawk_API.maximize === 'function') window.Tawk_API.maximize();
      else if (tries++ < 40) setTimeout(maximize, 250);
    }
    maximize();
  }
  function onActivate(event) {
    var hit = event.target && event.target.closest && event.target.closest('[data-tawk-open]');
    if (!hit) return;
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openChat();
  }
  document.addEventListener('click', onActivate, true);
  document.addEventListener('keydown', onActivate, true);

  /* (খ) শান্ত সময়ে একবার — পাঠক তখনো পাতায় থাকলে */
  function idleLoad() {
    if (document.visibilityState === 'hidden') return;
    load();
  }
  function schedule() {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(idleLoad, { timeout: 4000 });
    } else {
      setTimeout(idleLoad, 2500);
    }
  }
  if (document.readyState === 'complete') schedule();
  else window.addEventListener('load', schedule, { once: true });
})();
