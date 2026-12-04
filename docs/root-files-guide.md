# রুট ফোল্ডারের ফাইল-তালিকা ও শ্রেণিবিভাগ

শাখা `arena/f961b878-dawah-x` · ভিত্তি `main @ 02442220`

## প্রথমেই: «truncated to 1,000 files» মানে কী

রুটে **1771**টি ফাইল, পুরো রিপোতে **31,247**টি। GitHub-এর ফাইল-ব্রাউজার এক পাতায় সর্বোচ্চ **১,০০০**টি দেখায়, বাকিগুলো লুকিয়ে রাখে — এজন্যই ওই হলুদ বারটি আসে। **এটি কোনো ত্রুটি নয়**, কোনো ফাইল হারায়ও না, merge-ও ব্যর্থ হয় না।

## এক নজরে

| শ্রেণি | ফাইল | আকার |
|---|---:|---:|
| হাদিস পাঠ — সংকুচিত (.json.gz) | 828 | 27.1 MB |
| কুরআন অনুবাদ/তাফসীর — সূরাভিত্তিক অংশ | 460 | 40.9 MB |
| পাতা (HTML) | 241 | 4.1 MB |
| তথ্য (.json) | 113 | 16.4 MB |
| ছবি | 38 | 1.4 MB |
| কোড ও স্ক্রিপ্ট (.js) | 37 | 4.1 MB |
| নথি/লাইসেন্স | 18 | 398 KB |
| ফতোয়া/প্রশ্ন ক্যাটালগ অংশ | 17 | 8.5 MB |
| সাইট-মেটা | 8 | 2.7 MB |
| স্টাইল (.css) | 7 | 254 KB |
| অন্যান্য (ডট-ফাইল ইত্যাদি) | 2 | 0 KB |
| ফন্ট | 2 | 318 KB |
| **মোট** | **1771** | **106.2 MB** |

## রুটের বাইরে (ফোল্ডার)

| ফোল্ডার | ফাইল | কী আছে |
|---|---:|---|
| `.arena/` | 4 | এজেন্ট-সেশন টুলিং |
| `.github/` | 16 | CI/CD ওয়ার্কফ্লো |
| `.ideavo/` | 3 | এডিটরের সহায়ক ফাইল |
| `ai-worker/` | 25 | Worker — মন্তব্য, প্রশ্ন, লেখা, ভিডিও |
| `books-source/` | 14 | বইয়ের কাঁচা উৎস — ইসলামিক বই সমাহারের ১৪টি `.tsv` (গ্রুপ, নাম, লেখক, Drive আইডি বা ব্লগ লিংক) |
| `fonts/` | 6 | ওয়েবফন্ট |
| `hadith-search/` | 33 | হাদিস খোঁজার অংশ |
| `rel/` | 256 | সম্পর্কিত লেখার লিংক |
| `s/` | 24207 | কুরআন-হাদিসের পাঠ, বাই-বাই ভাগ করা |
| `search/` | 580 | খোঁজার সূচি |
| `tests/` | 122 | রিগ্রেশন টেস্ট (১২২টি) |
| `texts/` | 4090 | পড়ার লেখা (প্রতি লেখা একটি ফাইল) |
| `tools/` | 122 | নির্মাণ ও যাচাই স্ক্রিপ্ট |
| `unified-search/` | 34 | সম্মিলিত খোঁজার পাতা ও স্ক্রিপ্ট |

## কোড ও স্ক্রিপ্ট — রুটে যা থাকতেই হবে (৩৭টি)

| ফাইল | কাজ |
|---|---|
| `admin-cms.js` | প্যানেলের কনটেন্ট অংশ |
| `admin-diagnostics.js` | সংযোগ পরীক্ষা |
| `admin-gate-fx.js` | পাসওয়ার্ড পাতার 3D অ্যানিমেশন |
| `admin-session.js` | লগইন সেশন |
| `admin.js` | প্যানেলের মূল নিয়ন্ত্রণ |
| `answers.js` | প্রশ্নোত্তর |
| `app.js` | সাইটের মূল স্ক্রিপ্ট (নেভ, থিম, সাধারণ আচরণ) |
| `assistant-share.js` | সহায়কের উত্তর শেয়ার |
| `assistant.js` | সহায়ক (AI) বাক্স |
| `books-pdf.min.mjs` | PDF পড়ার ভিউয়ার |
| `books-pdf.worker.min.mjs` | PDF ভিউয়ারের পেছনের কর্মী |
| `comments.js` | মন্তব্য |
| `console-theme.js` | প্যানেলের থিম |
| `discovery.js` | ঘুরে দেখা/সুপারিশ |
| `effects.js` | দৃশ্য-প্রভাব |
| `features.js` | পাতার ফিচার চালু/বন্ধ |
| `islamic-books-catalog.js` | দুই উৎসের বইয়ের তালিকা (২৪ সংগ্রহ, ৮৫৪টি বই/খণ্ড) |
| `islamic-books.js` | বইয়ের সংগ্রহ |
| `live.js` | লাইভ সম্প্রচার |
| `own-writing.js` | «নিজের লেখা» পাতা |
| `prayer-times.js` | নামাজের সময় |
| `quote-card.js` | উদ্ধৃতি-কার্ড |
| `reader-assistant-search.js` | পাঠের ভেতরে খোঁজা |
| `scripture-app.js` | কুরআন-হাদিস পাঠক |
| `scripture-fflate.js` | gzip খোলার ছোট লাইব্রেরি |
| `scripture-hadith-index.js` | হাদিসের সূচি |
| `scripture-quran-data.js` | আয়াতের মূল পাঠ |
| `scripture-quran-meta.js` | সূরার তথ্য |
| `scripture-route.js` | পাঠকের রুট |
| `scripture-shell.js` | পাঠকের কাঠামো |
| `scripture-surahs.js` | সূরার তালিকা |
| `submit-writing.js` | লেখা জমার পাতা |
| `sw.js` | Service worker — অফলাইন ও জমা রাখা |
| `unified-search.js` | সম্মিলিত খোঁজা |
| `writing-markdown.js` | লেখার মার্কডাউন |
| `youtube-gallery.js` | ভিডিও তালিকা, তারিখ, বিষয়-বোতাম |

### রুটে রাখা লাগে কেন

`scripture-app.js` চলে `scripture-bn-<সূরা>.js` পথ ধরে (জাভাস্ক্রিপ্টে গাঁথা নাম), আর ২৪১টি HTML পাতা নিজেদের পাশ থেকে স্ক্রিপ্ট ডাকে। এদের ফোল্ডারে সরালে **পাঠক, প্যানেল, সার্ভিস ওয়ার্কার ও ৬টি চেক স্ক্রিপ্ট** — সব জায়গায় পথ বদলাতে হবে; একটা ভুল হলেই সাইটের সবচেয়ে বড় অংশ (কুরআন-হাদিস পাঠ) কাজ করা বন্ধ করবে।

## সবচেয়ে বড় ১৫টি ফাইল

| আকার | ফাইল |
|---|---|
| 6.8 MB | `source-data.json` |
| 3.4 MB | `fatwa-catalog-part-00.js` |
| 2.6 MB | `scripture-tafsir-ibn-kathir-2.js` |
| 2.6 MB | `youtube-videos.json` |
| 2.2 MB | `sitemap-articles-1.xml` |
| 2.1 MB | `scripture-bn-translation.js` |
| 1.8 MB | `fatwa-catalog-part-01.js` |
| 1.5 MB | `scripture-tafsir-ibn-kathir-4.js` |
| 1.3 MB | `fatwa-catalog-part-05.js` |
| 1.3 MB | `scripture-quran-data.js` |
| 1.3 MB | `books-pdf.worker.min.mjs` |
| 1.1 MB | `scripture-tafsir-ibn-kathir-5.js` |
| 1.0 MB | `scripture-tafsir-2.js` |
| 1006 KB | `scripture-tafsir-ibn-kathir-3.js` |
| 918 KB | `scripture-en-translation.js` |

## নথি ও লাইসেন্স (১৮টি)

- `README.md`
- `agents.md`
- `books-pdf-license.txt`
- `domain-setup.md`
- `islamic-books-credits.md`
- `robots.txt`
- `scripture-credits.md`
- `scripture-license-fflate.txt`
- `scripture-license-hadith-api-unlicense.txt`
- `scripture-license-mishkat-source-note.txt`
- `scripture-license-notosansbengali-ofl.txt`
- `scripture-license-qul-ibn-kathir-source-note.txt`
- `scripture-license-quran-json-cc-by-sa-4.txt`
- `scripture-license-quran-meta-mit.txt`
- `scripture-license-spa5k-tafsir-api-mit.txt`
- `site-notes.md`
- `youtube-setup.md`

