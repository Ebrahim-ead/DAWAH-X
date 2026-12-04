// এক ড্যাশবোর্ড, এক প্যানেল — এবং প্যানেলের নতুন সাতটি কাজ।
// ফাইল পড়েই যাচাই করা হয়: ব্রাউজার নেই, তাই যা দেখা যায় তা হলো কোডে কী আছে।
//   (১) তিনবার বলা একই কথা সরানো, (২) «আজকের কাজ» + «আজকের অগ্রগতি» এক প্যানেলে,
//   (৩) স্ট্যাট কার্ডে একই ছন্দ, (৪) মন্তব্য আর প্রশ্নের প্যানেলে ফাঁকা-অবস্থার ভাষা,
//   (৫) «আগেও এসেছে», (৬) এক চাপে ঘন ঘন লাইন, (৭) প্রকাশের আগে চেকলিস্ট,
//   (৮) শিরোনামহীন ভিডিওর পুনরায় চেষ্টা, (৯) শেষ সাত দিন, (১০) ⌘K।
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const html = read('admin.html');
const admin = read('admin.js');
const cms = read('admin-cms.js');
const questions = read('ai-worker/questions.mjs');
const videos = read('ai-worker/videos.mjs');
const dashboard = read('ai-worker/owner-dashboard.mjs');
const sw = read('sw.js');

// --- 1. one place per sentence ---------------------------------------------
assert(!/class="ad-welcome"/.test(html), 'the hero that repeated «আজকের কাজ» is gone');
// Once as a heading, once in the comment that explains the panel; the loading
// line no longer repeats it.
assert((html.match(/>আজকের কাজ</g) || []).length === 1, '«আজকের কাজ» is said once as a heading');
assert(!/\.ad-welcome\{/.test(html), 'its dead rules went with it');
// The gate still uses the kicker; the CSS it shares stays.
assert(/ad-welcome-kicker/.test(html), 'the sign-in card keeps its own kicker');

// --- 2. one panel, two columns --------------------------------------------
assert(/class="ad-day"/.test(html), 'the day is one panel');
assert(/class="ad-day-grid"/.test(html), 'with two columns');
assert(/বাকি আছে/.test(html) && /আজ সেরে ফেলেছেন/.test(html), '«what is left» beside «what got done»');
assert(/data-admin-today/.test(html) && /data-admin-progress/.test(html), 'both halves still have their hooks');
assert(/data-cms-today/.test(html) && /data-cms-clock/.test(html), 'the date and clock moved into the panel head');
assert(/data-cms-stamp/.test(html), 'and the index stamp is still on the page');
// The console paints the date itself, so it cannot be left as a dash.
assert(/function paintDayHead/.test(admin), 'the console paints the day head');
assert(/data-admin-week/.test(html) && /function paintWeek/.test(admin), 'the week line has a painter');

// --- 3. one rhythm in the count cards -------------------------------------
assert(/\.ad-stat\{[^}]*min-height:96px/s.test(html), 'the count cards share one height');
assert(/\.ad-stat::before\{/.test(html), 'and one quiet watermark');
assert(/\.ad-stat \.ad-stat-ic\{/.test(html), 'the icon takes the card\'s tone');
assert(/color-mix\(in srgb,var\(--ad-tone/.test(html), 'tones are derived, not repeated by hand');

// --- 4. the greeting folds itself away ------------------------------------
assert(/data-seen="no"/.test(html) && /\.ad-unlocked\[data-seen="yes"\]/.test(html),
  'the «you are signed in» line is a confirmation that folds away, not a header');
assert(/helloWire/.test(admin), 'and it is wired once, however often the owner signs in');

// --- 5. «আগেও এসেছে» ------------------------------------------------------
assert(/function questionShape/.test(questions), 'the comparison has one implementation');
assert(/action === 'similar-batch'/.test(questions) && /action === 'similar'/.test(questions),
  'the batch and the single question both use it');
assert(/similar: twins/.test(dashboard), 'the sign-in answer carries the hint, so no second request per card');
assert(/function questionTwins/.test(admin), 'the card can show it');
assert(/ad-twin-use/.test(admin) && /window\.confirm/.test(admin.slice(admin.indexOf('function questionTwins'), admin.indexOf('function questionTwins') + 3200)),
  'and reusing an old answer asks before replacing typed words');
// A hint, never a gate: nothing is filled in without a press.
const twins = admin.slice(admin.indexOf('function questionTwins'), admin.indexOf('function questionTwins') + 3200);
assert(!/field\.value = twin\.answer/.test(twins.split("use.addEventListener")[0]),
  'the answer is not pasted in until the owner presses');

// --- 6. the phrase row ----------------------------------------------------
assert(/ANSWER_PHRASES/.test(admin) && /function insertAtCursor/.test(admin),
  'one press inserts a line at the cursor');
assert(/ad-phrase/.test(html), 'the chips have a style');
const insert = admin.slice(admin.indexOf('function insertAtCursor'), admin.indexOf('function insertAtCursor') + 900);
assert(/selectionStart/.test(insert) && /dispatchEvent/.test(insert),
  'it inserts where the caret is and tells the rest of the console about the edit');

// --- 7. the pre-publish checks -------------------------------------------
assert(/const runChecks = \(\) =>/.test(admin) && /\.ad-checks\{/.test(html), 'the checks exist and are styled');
assert(/সূত্র নেই/.test(admin), 'a long answer with no source gets a word about it');
assert(/text\.length < 2[\s\S]{0,120}checks\.hidden = true/.test(admin),
  'an empty box is not warned about');
// Advice, not a gate: the publish button is never disabled by the checks.
assert(!/checks[\s\S]{0,200}publish\.disabled/.test(admin), 'the checks never block publishing');

// --- 8. a video whose title never came ------------------------------------
assert(/action === 'retitle'/.test(videos), 'the owner can ask YouTube once more');
assert(/শিরোনাম আবার আনুন/.test(cms), 'the row offers it in Bengali');
assert(/শিরোনাম আসেনি/.test(cms), 'and the heading says how many rows need it');
// A lookup that failed is never dressed up as a name.
assert(!/শিরোনামহীন ভিডিও/.test(cms), 'no made-up placeholder pretends to be the title');

// --- 9. ⌘K ---------------------------------------------------------------
assert(/event\.metaKey \|\| event\.ctrlKey/.test(admin), 'Ctrl and ⌘ both work');
assert(/data-admin-find/.test(admin), 'and it focuses the search the console already has');

// --- the rules that still hold -------------------------------------------
for (const source of [admin, cms]) assert(!/\.innerHTML\s*=/.test(source), 'still text, never markup');
assert(/prefers-reduced-motion/.test(html), 'reduced motion is still honoured');
assert(/v12[7-9]|v13[0-9]/.test(sw), 'the service worker cache moved on with these files');

console.log('the one-panel dashboard: no repeated hero, «আজকের কাজ» beside today\'s progress, one card rhythm, a greeting that folds away, «আগেও এসেছে», one-press phrases, pre-publish checks, a video title that can be retried, the last seven days and ⌘K pass');
