/* DAWAH X — tawk.to লাইভ চ্যাট
   tawk.to-র নিজের ভাসমান বাটনটাই ব্যবহার করা হয়; সাইটের নিজের কোনো চ্যাট
   বাটন নেই। স্ক্রিপ্টটি async, তাই পাঠকের পাতা তার জন্য অপেক্ষা করে না।

   - বাটনের চেহারা, নাম, স্বাগত বার্তা — সব tawk.to ড্যাশবোর্ড থেকে বদলানো যায়,
     কোডে হাত দিতে হয় না।
   - চ্যাট অ্যাডমিন প্যানেলে যায় না: ওই পাতা app.js লোড করে না।
   - সাইটে একাধিকবার লোড হলে (একই পাতায় দুবার app.js) দ্বিতীয়বার আর বসে না। */
'use strict';
(function () {
  if (window.Tawk_API && window.Tawk_API.embedded) return;
  if (document.querySelector('script[src*="embed.tawk.to"]')) return;

  /* tawk.to ড্যাশবোর্ড → Administration → Channels → Chat Widget।
     এই দুটো মান গোপন নয়; এগুলো পাবলিক সাইটের embed ঠিকানা। */
  var PROPERTY = '6b13105ce2258aa1a44594eb';
  var WIDGET = '1k917frbb';

  window.Tawk_API = window.Tawk_API || {};
  window.Tawk_LoadStart = new Date();

  var script = document.createElement('script');
  script.async = true;
  script.charset = 'UTF-8';
  script.src = 'https://embed.tawk.to/' + PROPERTY + '/' + WIDGET;
  script.setAttribute('crossorigin', '*');
  document.head.appendChild(script);
})();
