// সাতটি পরামর্শ — এক এক করে, উৎস ফাইল পড়ে যাচাই করা হয়।
//   (১) সংবাদপত্র/লেখার ইতিহাস, (২) সাইট কখন বানানো হয়েছে, (৩) সাইটের নিজের
//   লেখা ও ভিডিওতে খোঁজা, (৪) নিজের লেখার CSV ও একসাথে অনেক লেখা বদলানো,
//   (৫) প্রশ্নে পরিচালকের নিজের নোট, (৬) ফোনের হোম স্ক্রিন থেকে এক চাপে খোলা,
//   (৭) আজকের অগ্রগতি — শুধু সংরক্ষিত সময় থেকে গোনা।
// প্রতিটি পরীক্ষা ফাইলটাই পড়ে: কোনো ব্রাউজার নেই, তাই যা যাচাই করা যায় তা হলো
// কোডে কী আছে আর কী নেই।
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const admin = read('admin.js');
const html = read('admin.html');
const find = read('admin-find.js');
const questions = read('ai-worker/questions.mjs');
const tables = read('ai-worker/ensure-tables.mjs');
const worker = fs.readdirSync(path.join(root, 'ai-worker')).filter((n) => n.endsWith('.mjs'))
  .map((n) => read('ai-worker/' + n)).join('\n');
const sw = read('sw.js');

// --- 1. a writing's own history ---------------------------------------------
assert(/function renderOwnHistory/.test(admin), 'the editor can paint its own history');
assert(/data-own-history/.test(html), 'and the list has somewhere to live in the page');
assert(/data-own-history-toggle/.test(html), 'the list opens on demand, it does not push the editor down');
assert(/EVENT_WORDS/.test(admin), 'each stored action is said in Bengali, not shown as a code');
// The history is written from the row titles the list already holds — no extra request.
assert(/own\.events/.test(admin) && /own\.articles/.test(admin), 'the history uses the answer already in hand');

// --- 2. was the site built after the last change? ---------------------------
assert(/function loadBuiltStamp/.test(admin), 'the console reads when the index was built');
assert(/content-index\.json/.test(admin), 'and it reads it from the site index itself, not a new route');
assert(/function paintBuildState/.test(admin) && /data-admin-build/.test(html), 'the answer has a place on the page');
assert(/ad-build-state/.test(html), 'with a tone for «current» and «stale»');
assert(/\+ 60000/.test(admin), 'a minute of slack, so a save is never called stale by the clock');

// --- 3. search reaches the site's own texts and videos ----------------------
assert(/texts:/.test(find) && /videos:/.test(find), 'search indexes texts and videos as well as the queue');
assert(/href/.test(find), 'a site row is opened by its address, because it has no admin id');
assert(/SITE_ROW_MAX/.test(admin) && /recent-data\.json/.test(admin), 'the rows come from the file the site already publishes');
// A hit with an address opens in a new tab; the console stays where it was.
assert(/noopener/.test(admin) || /_blank/.test(admin), 'opening a site row leaves the console open');

// --- 4. CSV and bulk for own articles --------------------------------------
assert(/own:/.test(admin), 'the CSV builder knows the own-article section');
assert(/'শিরোনাম', 'বিভাগ', 'সংক্ষিপ্ত পরিচিতি'/.test(admin), 'and its columns are the article\'s own, in Bengali');
assert(/function pickedOwn/.test(admin) && /function runOwnBulk/.test(admin), 'many articles can be changed at once');
assert(/data-own-bulk/.test(html), 'with a bar that says how many are picked');
assert(/data-own-bulk-clear/.test(html), 'and a way to unpick them without saving');
// Bulk is the same route, one article at a time — no new endpoint.
assert(!/own-bulk|ownBulk/.test(worker), 'bulk publishes through the route that already owns an article');
assert(/offerUndo/.test(admin.slice(admin.indexOf('function runOwnBulk'), admin.indexOf('function runOwnBulk') + 2600)),
  'and a bulk change can be undone like every other change');

// --- 5. the owner's note on a question ------------------------------------
assert(/owner_notes/.test(tables), 'the note has its own table, created on first use');
assert(/TABLE_NAMES\s*=\s*\[[^\]]*'owner_notes'/.test(tables), 'and health counts it like the others');
assert(/action === 'note'/.test(questions), 'the questions route writes it');
assert(/DELETE FROM owner_notes/.test(questions), 'and clears it when the question is deleted');
// A note is the owner's: it never appears on the public answer list.
const publicPart = questions.slice(questions.indexOf('async function replyQuestions'));
assert(!/owner_notes|note_at|\.note\b/.test(publicPart), 'a note never reaches the reader\'s route');
assert(/function questionNote/.test(admin), 'the card has the field');
assert(/textarea/.test(admin.slice(admin.indexOf('function questionNote'), admin.indexOf('function questionNote') + 2500)),
  'in a box that can hold more than one line');

// --- 6. one tap from the phone ------------------------------------------
const manifest = JSON.parse(read('admin.webmanifest'));
assert(manifest.start_url.includes('admin.html'), 'the console manifest opens the console');
assert(manifest.name.includes('পরিচালনা'), 'and it is named in Bengali');
assert(manifest.display === 'standalone', 'installed, it opens without the browser frame');
assert(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'the icons the phone asks for are there');
assert(/rel="manifest"/.test(html) && /admin\.webmanifest/.test(html), 'the console page points at its own manifest');
assert(/apple-touch-icon/.test(html), 'and iOS can add it too');
// It is not the reader's manifest: the reader is never installed into the console.
assert(manifest.start_url !== './index.html', 'the reader\'s manifest is left alone');
assert(/'admin\.webmanifest'/.test(sw), 'the manifest is available offline as well');
// A shortcut is a hash on the same page, so the console has to honour it — and
// keep the address in step as the owner moves between sections.
assert(/const SECTIONS = \['overview', 'comments', 'questions', 'writings', 'own', 'failed', 'suggestions', 'closure', 'security'\]/.test(admin),
  'the sections a shortcut may name are listed in one place — including «ব্যর্থ প্রশ্ন», «পরামর্শ», «সাইট বন্ধকরণ» and «নিরাপত্তা»');
assert(/history\.replaceState\(null, '', hash\)/.test(admin), 'the address follows the section, without stacking entries');
assert(/sectionFromHash\(\)/.test(admin), 'and a hash opens the section it names after sign-in');

// --- 7. today's progress, from stored timestamps only --------------------
assert(/function paintProgress/.test(admin) && /data-admin-progress/.test(html), 'the overview has a progress block');
const progress = admin.slice(admin.indexOf('function paintProgress'), admin.indexOf('function paintProgress') + 2600);
assert(/answered_at/.test(progress) && /updated_at/.test(progress), 'answers and reads are counted from their own timestamps');
assert(/dayStart/.test(progress), 'and only today\'s are counted');
assert(/event\.action === 'publish'/.test(progress), 'publishing is counted from the article log, not guessed');
assert(!/visitor|pageview|analytics/i.test(progress), 'no visitor numbers anywhere near it');

// --- the rules that still hold -------------------------------------------
for (const source of [admin, find]) assert(!/\.innerHTML\s*=/.test(source), 'still text, never markup');
assert(/v1[2-9][0-9]/.test(sw), 'the service worker cache moved on with these files');

console.log('the seven follow-ups: an article history, a build that can be checked, a search over the site\'s own texts and videos, CSV and bulk for own articles, a private note on a question, one-tap console install with shortcuts that open the right section, and a day counted from stored timestamps pass');
