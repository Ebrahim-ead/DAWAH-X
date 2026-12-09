// What the assistant knows about DAWAH X itself. This is the single list the
// worker derives its page allow-list, titles and gateway note from, so a new
// section cannot be answerable in one place and unknown in another.
//
// Keep every path a fixed, published HTML file in this repository. The worker
// only ever fetches paths named here, and only from the site origin.

export const SITE_SECTIONS = [
  { path: 'index.html', title: 'DAWAH X হোম', what: 'সাইটের মূল পাতা — আল-কুরআন, হাদিস, ইসলামিক বই, প্রশ্নোত্তর, ভিডিও ও সালাতের সময়ের সারসংক্ষেপ, সাথে দাওয়াহর পরিচয় ও সামাজিক পাতার লিংক' },
  { path: 'questions.html', title: 'প্রশ্ন ও ফতোয়ার সূচি', what: 'সাইটের সব প্রশ্ন, ফতোয়া ও প্রবন্ধ এক তালিকায় খোঁজা — বিষয়, লেখক ও ধরন অনুযায়ী ছাঁকা যায়' },
  { path: 'read.html', title: 'লেখা পড়ুন', what: 'একটি নির্দিষ্ট লেখা তার নিজের পাতায় পড়া, সূত্র ও একই বিষয়ের অন্য লেখার সংযোগসহ' },
  { path: 'suggest.html', title: 'পরামর্শ', what: 'সাইট বা বিষয়বস্তু নিয়ে পরামর্শ ও সংশোধনের প্রস্তাব পাঠানোর ফর্ম' },
  { path: 'assistant-share.html', title: 'শেয়ার করা উত্তর', what: 'কেউ শেয়ার করা সহায়ক উত্তরের অংশ; এখানে মূল উৎস যাচাইয়ের কথা স্পষ্ট বলা থাকে' },
  { path: 'quran.html', title: 'আল-কুরআন', what: '১১৪ সূরার আরবি পাঠ, বাংলা ও ইংরেজি অনুবাদ, তিলাওয়াতের অডিও এবং শেষ পড়ার জায়গা থেকে চালু করার সুবিধা' },
  { path: 'hadith.html', title: 'হাদিসের গ্রন্থসমূহ', what: 'ছয়টি সহিহ গ্রন্থসহ হাদিসের সংগ্রহ ও শব্দ দিয়ে হাদিস খোঁজা; প্রতিটি হাদিসে গ্রন্থ, অধ্যায় ও নম্বর' },
  { path: 'islamic-books.html', title: '\u0987\u09b8\u09b2\u09be\u09ae\u09bf\u0995 \u09ac\u0987\u09df\u09c7\u09b0 \u09a4\u09be\u09b2\u09bf\u0995\u09be', what: 'লেখক/সংগ্রহ অনুযায়ী সাজানো বইয়ের তালিকা — প্রতিটি বইয়ের লেখক, উৎস ফাইল ও পড়ার পথ' },
  { path: 'islamic-book-collection.html', title: 'ইসলামিক বইয়ের সংগ্রহ', what: 'একজন লেখকের সব বই এক পাতায়; বই খুঁজে বেছে নেওয়ার তালিকা' },
  { path: 'islamic-book-read.html', title: 'ইসলামিক বইয়ের পাঠক', what: 'উৎস থেকে অনলাইনে বই পড়া, পৃষ্ঠা ওল্টানো, জুম, ডাউনলোড এবং Google Drive প্রিভিউ' },
  { path: 'fatwa.html', title: 'ইসলামিক প্রশ্নোত্তর', what: 'দৈনন্দিন মাসআলা-মাসায়েলের ফতোয়া, প্রবন্ধ ও প্রশ্নোত্তর এক সূচিতে; ফতোয়া ও সাধারণ প্রবন্ধ আলাদা চিহ্নিত' },
  { path: 'answers.html', title: 'পাঠকের প্রশ্নোত্তর', what: 'পাঠক DAWAH X-কে যে প্রশ্ন পাঠিয়েছেন এবং অনুমোদনের পর প্রকাশিত উত্তর; এই উত্তরের বিষয়গুলোও সহায়ক উত্তর দিতে ব্যবহার হয়' },
  { path: 'ask.html', title: 'প্রশ্ন পাঠান', what: 'যেকোনো প্রশ্ন বা সংশয় পাঠানোর ফর্ম — বিষয় বেছে নেওয়া, নাম ও যোগাযোগ, গোপনীয়তার নোট' },
  { path: 'submit-writing.html', title: 'নিজের লেখা যুক্তকরণ', what: 'পাঠকের নিজের লেখা জমা দেওয়ার ফর্ম; অনুমোদনের আগে সরাসরি প্রকাশ হয় না' },
  { path: 'own-writing.html', title: 'নিজের লেখা', what: 'লেখক Ebrahim Ead-এর নিজের প্রবন্ধের সংগ্রহ, পুরো লেখা এখানেই পড়া যায়; এই প্রবন্ধগুলোর বিষয়বস্তুও সহায়ক উত্তর দিতে ব্যবহার হয়' },
  { path: 'series.html', title: 'লেখার সিরিজ', what: 'ধারাবাহিক লেখার পর্ব এক জায়গায়, শিরোনাম থেকে পর্বের ক্রম মিলিয়ে সাজানো' },
  { path: 'sources.html', title: 'প্রকাশনা', what: 'কোন প্রকাশনার লেখা সাইটে আছে — প্রকাশনা বেছে তার সংগ্রহ দেখা' },
  { path: 'recent.html', title: 'সাম্প্রতিক লেখা ও ভিডিও', what: 'প্রকাশের তারিখ অনুযায়ী নতুন লেখা ও ভিডিওর তালিকা' },
  { path: 'videos.html', title: 'ভিডিও', what: 'DAWAH X ও অন্যান্য ইসলামি চ্যানেলের ভিডিও, প্রতি পাতায় ২০টি; নতুন আপলোড স্বয়ংক্রিয়ভাবে যোগ হয়' },
  { path: 'search-all.html', title: 'সমন্বিত অনুসন্ধান', what: 'কুরআন, হাদিস, লেখা, ইসলামিক বই ও ভিডিও একসাথে খোঁজা, বিভাগ বেছে নেওয়ার সুবিধা' },
  { path: 'saved.html', title: 'সংরক্ষিত লেখা', what: 'পড়তে ভালো লাগা লেখা এই ব্রাউজারেই জমা থাকে; অন্য ডিভাইসে দেখা যায় না' },
  { path: 'faq.html', title: 'সাধারণ প্রশ্ন', what: 'সংগ্রহ থেকে বাছাই করা সংক্ষিপ্ত প্রশ্নোত্তর, পূর্ণ সূত্রের লিংকসহ' },
  { path: 'about.html', title: 'আমাদের সম্পর্কে', what: 'DAWAH X-এর পরিচয়, কাজের পদ্ধতি, সহযোগিতা ও প্রতিষ্ঠাতা Ebrahim Ead' },
  { path: 'services.html', title: 'আমাদের সেবাসমূহ', what: 'সাইটে কী কী সেবা আছে — কুরআন ও সুন্নাহর শিক্ষা, প্রশ্নের উত্তর, ফতোয়া, বই ও ভিডিও' },
  { path: 'contact.html', title: 'যোগাযোগ', what: 'ইমেইল, ফোন, হোয়াটসঅ্যাপ ও Facebook/YouTube — সংশোধন বা প্রশ্নের জন্য যোগাযোগের উপায়' },
  { path: 'policy.html', title: 'উৎস ও সংশোধন নীতি', what: 'লেখা কোথা থেকে আসে, রেফারেন্স কীভাবে দেওয়া হয়, ভুল হলে কী হয়, স্বত্ব, দায়মুক্তি ও সংশোধনের নীতি' },
];

export const SITE_PAGES = Object.fromEntries(SITE_SECTIONS.map(x => [x.path, x.title]));
// Pages whose published HTML is only a loading shell: their real content is
// rendered by JavaScript, so a raw fetch cannot be quoted as the page's text.
export const DYNAMIC_PAGES = new Set(['quran.html', 'hadith.html', 'sources.html', 'recent.html', 'islamic-book-collection.html', 'islamic-book-read.html']);
export const SECTION_WHAT = Object.fromEntries(SITE_SECTIONS.map(x => [x.path, x.what]));
// One paragraph the models get in every grounded prompt: what exists, and what
// none of these pages can prove. Written once so the wording cannot drift.
export const SITE_MAP = 'এই সাইটের বিভাগ: ' + SITE_SECTIONS.map(x => x.title + ' (' + x.path + ') — ' + x.what).join('; ') + '।';
export const GATEWAY_NOTE = 'সাইট-বিষয়ক প্রশ্নের উত্তর উপরে দেওয়া বিভাগের বিবরণ ও প্রাপ্ত পাতার পাঠ থেকেই দিতে হবে; কোনো বিভাগ বাদ পড়লে বা তালিকায় না থাকলে সে সম্পর্কে অনুমান করবেন না।';

// A short, safe list for a model that needs only names: never paths, never
// fetched content, never a count it could misstate.
export const SECTION_NAMES = SITE_SECTIONS.map(x => x.title);
