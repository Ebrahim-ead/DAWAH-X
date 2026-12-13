/* DAWAH X — Microsoft Clarity (সংখ্যাতাত্ত্বিক রেকর্ডিং, সেশন-রিপ্লে ও হিটম্যাপ)

   Microsoft Clarity দেখায় পাঠক কী করছেন: কোন পাতায় কত সময়, কোথায় ক্লিক,
   কোথায় স্ক্রল থেমে যায়, কোথায় রাগে-বিরক্ত হয়ে ফিরে যায় — সাথে গোটা
   সেশনের রিপ্লে ও হিটম্যাপ। ওই ডেটা clarity.microsoft.com-এর ড্যাশবোর্ডে দেখা যায়।

   এই ফাইলটি app.js একবারই লোড করে (tawk-chat.js-এর মতো), তাই ২৬৩টি পাতায়
   আলাদা স্নিপেট বসাতে হয় না। Clarity-র প্রদত্ত স্নিপেট হুবহু এখানে নেই —
   সেটি document.write-নির্ভর, আর সেটি deferred স্ক্রিপ্টে চলে না। চালু
   কমান্ডটি (`clarity('start')`) অবশ্য একই।

   তিনটি নীতি, কঠোরভাবে:
     ১. সাইটের গতি আগে। Clarity-র নিজের স্ক্রিপ্ট ওপরের `queue` ছাড়া কিছুই
        করে না; তাই সেটি কেবল পাঠক কিছুক্ষণ শান্ত হওয়ার পরে (requestIdleCallback,
        নইলে ২.৫ সেকেন্ড) নামে। আগে-পরে scrypt-এর জন্য প্রথম আঁকা অপেক্ষা করে না।
     ২. ব্যর্থতা চাপা। ব্লকার/নেটফল্ট/ডেটা-সেভার — যাই হোক, কেবল এই ফাইলটি
        চুপচাপ শেষ হয়; কোনো ত্রুটি, কোনো ব্যবহারকারী-বার্তা, কোনো ফাঁকা জায়গা
        নয়। সাইট Clarity ছাড়াই পুরোপুরি চলে।
     ৩. নিয়ন্ত্রণ পাঠকের। `?clarity=off` বা localStorage-এ `dawahx-clarity=off`
        থাকলে কোনোকিছুই নামে না, কুকিও বসে না। (Clarity-র নিজের ড্যাশবোর্ডে
        Cookie Consent চালু থাকলে সেটিও প্রযোজ্য।)

   প্রজেক্ট আইডি: https://clarity.microsoft.com/ → Settings → Overview.
   আইডি বদলালে কেবল নিচের PROJECT। প্রজেক্ট বন্ধ/মুছে ফেলা হলে খালি স্ট্রিং —
   তখন ফাইলটি নিঃশব্দে কিছুই করে না। */

'use strict';
(function () {
  /* একটি পাতায় দুবার app.js এলেও Clarity একবারই বসে। */
  if (window.__dawahxClarity) return;
  window.__dawahxClarity = true;

  /* Clarity প্রজেক্ট আইডি — গোপন নয়; এটি প্রতিটি পাতায় প্রকাশ্য embed আইডি। */
  var PROJECT = 'REPLACE_WITH_CLARITY_PROJECT_ID';
  if (!/^[a-z0-9]{6,20}$/i.test(PROJECT)) return;

  /* পাঠকের সম্মতি/নিষেধাজ্ঞা: ?clarity=off বা আগে থেকে সংরক্ষিত নিষেধ। */
  try {
    var flag = new URLSearchParams(location.search).get('clarity');
    if (flag === 'off') { localStorage.setItem('dawahx-clarity', 'off'); return; }
    if (flag === 'on') localStorage.removeItem('dawahx-clarity');
    if (localStorage.getItem('dawahx-clarity') === 'off') return;
  } catch (e) { /* localStorage বন্ধ থাকলেও লোডার চলবে */ }

  /* Clarity-র আগে-পরে কমান্ডের সারি: স্ক্রিপ্ট আসার আগেই clarity('...') নিরাপদ। */
  window.clarity = window.clarity || function () {
    (window.clarity.q = window.clarity.q || []).push(arguments);
  };

  function load() {
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.clarity.ms/tag/' + PROJECT;
    s.setAttribute('data-dawahx', 'clarity');
    /* নেটফল্ট/ব্লকার হলে চুপচাপ থামো — সাইট আগের মতোই চলবে। */
    s.onerror = function () { s.remove(); };
    (document.head || document.documentElement).appendChild(s);
    try { window.clarity('start'); } catch (e) {}
  }

  /* প্রথম আঁকা শেষ হলে তবেই বাইরের স্ক্রিপ্ট — tawk-chat.js-এর মতোই। */
  var idle = function () {
    if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 2500 });
    else setTimeout(load, 1200);
  };
  if (document.readyState === 'complete') idle();
  else addEventListener('load', idle, { once: true });
})();
