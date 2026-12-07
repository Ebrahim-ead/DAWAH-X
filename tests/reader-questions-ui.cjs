'use strict';
// The question -> answer -> publish loop, from the browser's side.
//
// What must never break:
//   - ask.html still reaches the Worker (one failed path cannot lose a question);
//   - the admin console has a tab that can write and publish an answer;
//   - the new public page is a real page: one <h1>, in the menu, in the sitemap,
//     precached, and it never renders reader text as HTML.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');

// --- 1. the ask form saves twice, and says what actually happened -------------
const app = read('app.js');
assert(/const ASK_DB="https:\/\/dawahx-assistant\.www-mdrazu55555\.workers\.dev\/questions"/.test(app),
  'the ask form knows the questions route');
assert(/askDbSave/.test(app), 'the ask page has a database save path');
// The e-mail path and the database path must both run, and neither may be
// skipped when the other fails.
// The form's ONE handler is its submit event (the fields are inside a real <form>),
// with a click fallback for an older cached page; both run send().
const submit = app.slice(app.indexOf('const send=async()=>{'), app.indexOf('/* ---- পড়ার জায়গা মনে রাখা'));
assert(/form\.addEventListener\("submit"/.test(submit), 'the ask form is submitted through the form, not a lone button');
assert(/Promise\.all\(/.test(submit), 'both delivery paths run together');
assert(/if\(!stored&&!ok\)throw new Error\("not delivered"\)/.test(submit), 'only a double failure is reported as undelivered');
assert(/আপনার দেওয়া ইমেইল বা ফোনে জানানো হবে/.test(submit), 'the reader is told the answer may come to them');
// The database call must not carry the honeypot value through.
assert(/website:""/.test(app), 'the database call sends an empty honeypot field');

// --- 2. the admin console can write and publish ------------------------------
const adminHtml = read('admin.html');
const adminJs = read('admin.js');
assert(/data-manage="questions"/.test(adminHtml), 'the console has a questions section (the rail entry, now that the tab strip is gone)');
assert(/প্রশ্ন ও উত্তর/.test(adminHtml), 'the tab is labelled in Bengali');
assert(/\/admin\/questions/.test(adminJs), 'the console calls the questions review route');
assert(/answerEditor/.test(adminJs), 'each question gets an answer box');
assert(/action: 'answer'/.test(adminJs), 'the answer and the approval travel in one request');
assert(/status: next \}/.test(adminJs) || /answer, status: next/.test(adminJs), 'the approval status is sent with the answer');
// Every string that came from a reader must be inserted as text.
const questionsSection = adminJs.slice(adminJs.indexOf('function renderQuestions'), adminJs.indexOf('async function load()'));
assert(/textContent/.test(questionsSection), 'question text is rendered with textContent');
assert(!/innerHTML/.test(questionsSection), 'question text is never rendered as HTML');
// The contact address is shown to the owner and nowhere else.
assert(/item\.contact/.test(questionsSection), 'the owner can read the reply address');
assert(!/contact/.test(read('answers.js')), 'the public script never asks for a contact address');

// --- 3. the public page ------------------------------------------------------
const answers = read('answers.html');
const script = read('answers.js');
assert.equal((answers.match(/<h1[\s>]/g) || []).length, 1, 'answers.html has exactly one <h1>');
assert.equal(/<body data-page="answers">/.test(answers), true);
assert(/<section id="answers"/.test(answers), 'the page pairs data-page with its section');
// answers.html is its own bar entry («প্রশ্নোত্তর», separate from the library's
// «ইসলামিক প্রশ্নোত্তর»), so its own copy of the header marks it current.
const answersNav=answers.slice(answers.indexOf('<nav'), answers.indexOf('</nav>'));
assert(/<a href="answers.html" aria-current="page" class="on">প্রশ্নোত্তর<\/a>/.test(answersNav),
  'answers.html lights its own bar entry');
assert(/<link href="https:\/\/ebrahim-ead\.github\.io\/DAWAH-X\/answers\.html" rel="canonical"\/>/.test(answers), 'the page is canonical');
assert(/data-answers-list/.test(answers) && /data-answers-filter/.test(answers), 'the page has a list and a filter');
assert(/noindex/.test(answers) === false, 'the public page may be indexed');

// Answers are plain paragraphs made with createElement + textContent.
assert(/document\.createElement\('p'\)/.test(script), 'answers become real paragraphs');
assert(!/innerHTML/.test(script), 'answers.js never uses innerHTML');
assert(/credentials: 'omit'/.test(script), 'no credentials are sent to the Worker');
assert(/referentPolicy|referrerPolicy: 'no-referrer'/.test(script), 'no referrer is leaked');
assert(/root\.hidden = true/.test(script), 'an outage hides the section instead of showing an empty box');

// --- 4. the page is wired into the site -------------------------------------
const sw = read('sw.js');
assert(/'answers\.html'/.test(sw) && /'answers\.js'/.test(sw), 'the page and its script are precached');
assert(!/VERSION='v99'/.test(sw), 'the cache version was bumped for this change');
const sitemap = read('sitemap-static.xml');
assert(sitemap.includes('/DAWAH-X/answers.html'), 'the page is in the sitemap');
const ask = read('ask.html');
assert(/data-answers="" data-hide-empty="" data-limit="5" hidden=""/.test(ask), 'ask.html shows the newest answers, and starts hidden');
assert(/hideEmpty/.test(script), 'an empty list keeps the ask-page section hidden');
assert(/src="answers\.js"/.test(ask), 'ask.html loads the answers script');
// The ask page's own answer section links to answers.html, which is where the
// reader's published answers live — and it is a bar entry of its own, right after
// the library («ইসলামিক প্রশ্নোত্তর»), because the two answer different things.
const menu = read('index.html').match(/<nav\b[^>]*\bid="menu"[^>]*>([\s\S]*?)<\/nav>/)[1];
const order = [...menu.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(m => m[1]);
assert.equal(order[order.indexOf('fatwa.html') + 1], 'answers.html', 'the reader answers follow the library');

// --- 5. the owner documentation names the new database ----------------------
const docs = read('ai-worker/d1-setup.md');
assert(docs.includes('01c0ff92-271c-4252-9f7c-d77624e2e116'), 'the setup notes carry the real database id');
assert(/questions-schema\.sql/.test(docs), 'the setup notes point at the schema file');
assert(/db\.dawahx_questions|dawahx_questions/.test(docs), 'the setup notes name the database');
const toml = read('wrangler.toml');
assert(/binding = "QUESTIONS"[\s\S]*?database_id = "01c0ff92-271c-4252-9f7c-d77624e2e116"/.test(toml), 'the Worker binds the questions database');

console.log('reader questions (browser side): ask form saves twice, console can answer and publish, public page wired, precached, sitemapped and documented');
