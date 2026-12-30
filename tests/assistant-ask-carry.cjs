'use strict';
/* When the site has no answer, the assistant must say so and hand over the way to
   ask a human — the same question, already written out, at ask.html?q=… .

   Both ends are checked here: the assistant renders the offer, and the ask page
   actually receives the question without overwriting anything being typed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

(async () => {
  // ---- the assistant side ---------------------------------------------------
  class Element {
    constructor(tag) {
      this.tagName = tag; this.children = []; this.listeners = {}; this.attrs = {};
      this.value = ''; this.hidden = false; this.offsetHeight = 0; this.textContent = '';
      this.clientHeight = 200; this.scrollTop = 0; this.scrollHeight = 0; this.className = '';
    }
    append(...xs) { for (const x of xs) { if (typeof x !== 'string') x.parent = this; this.children.push(x); } }
    appendChild(x) { this.append(x); return x; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    focus() {} addEventListener(name, fn) { this.listeners[name] = fn; } querySelectorAll() { return []; }
  }
  const body = new Element('body'), head = new Element('head'), panel = new Element('aside');
  const chat = new Element('div'), form = new Element('form'), input = new Element('textarea');
  const send = new Element('button'), close = new Element('button');
  panel.querySelector = (s) => ({ '.dxa-chat': chat, form, textarea: input, '.dxa-close': close }[s]);
  form.querySelector = () => send;

  let payload = () => Response.json({
    answer: 'দুঃখিত, আপনার প্রশ্নের নির্ভরযোগ্য উত্তর দেওয়ার মতো তথ্য এই মুহূর্তে খুঁজে পাওয়া উৎসগুলোতে নেই।',
    sources: [], candidates: [{ number: 1, title: 'কাছাকাছি লেখা', key: '1289166d87d0da' }], grounded: false,
  });
  const document = {
    currentScript: { src: 'https://example.test/DAWAH-X/assistant.js' }, head, body,
    createElement: (tag) => (tag === 'aside' ? panel : new Element(tag)),
  };
  const context = {
    document, window: { dawahxAssistantSearch: async () => ({ texts: [], videos: null, limited: true }) },
    URL, fetch: () => payload(), Response, AbortController, TextEncoder, setTimeout, clearTimeout, console,
  };
  vm.runInNewContext(fs.readFileSync('assistant.js', 'utf8'), context);

  const ask = 'আমার কিবলা ভুল দিকে হলে নামাজ কি হয়?';
  input.value = ask;
  form.listeners.submit({ preventDefault() {} });
  for (let i = 0; i < 20 && send.disabled; i++) await new Promise((r) => setImmediate(r));

  const box = chat.children.find((x) => x.className === 'dxa-sources dxa-ask');
  assert(box, 'the no-answer case offers the team a way to be asked');
  assert.equal(box.children[0].textContent, 'DAWAH X-এর লেখায় এই প্রশ্নের উত্তর পাওয়া যায়নি — চাইলে টিমকে প্রশ্নটি পাঠান।');
  const link = box.children.find((x) => x.tagName === 'a');
  assert(link.href === 'https://example.test/DAWAH-X/ask.html?q=' + encodeURIComponent(ask), 'the question travels with the link: ' + link.href);
  assert.equal(link.target, '_blank'); assert.equal(link.rel, 'noopener noreferrer');
  assert(link.textContent.includes('টিমকে এই প্রশ্নটি পাঠান'), 'the reader is not sent anywhere silently');
  assert(chat.children.filter((x) => x.className === 'dxa-sources dxa-ask').length === 1, 'one offer per answer, not one per status line');

  // an outage is not «there is no answer»: the wording must not claim otherwise
  payload = () => Response.json({ error: 'Assistant unavailable', error_code: 'model_unavailable', partial: true, candidates: [] }, { status: 502 });
  input.value = 'আরেক প্রশ্ন';
  form.listeners.submit({ preventDefault() {} });
  for (let i = 0; i < 20 && send.disabled; i++) await new Promise((r) => setImmediate(r));
  const outageBox = chat.children.filter((x) => x.className === 'dxa-sources dxa-ask').pop();
  assert(/উত্তর তৈরি করা যায়নি/.test(outageBox.children[0].textContent), 'an outage is reported as an outage');
  assert(!/উত্তর পাওয়া যায়নি —/.test(outageBox.children[0].textContent), 'it never claims the site lacks the answer');

  // ---- the ask page receives it --------------------------------------------
  const src = fs.readFileSync('app.js', 'utf8');
  const start = src.indexOf('/* ===== প্রশ্ন পাঠানো ====='), end = src.indexOf('/* ---- পড়ার জায়গা মনে রাখা', start);
  assert(start >= 0 && end > start, 'the ask block is still delimited');
  const mk = (id, extra) => Object.assign({
    id, value: '', style: {}, dataset: {}, children: [], events: {}, textContent: '', hidden: false,
    addEventListener(type, fn) { this.events[type] = fn }, append(...xs) { this.children.push(...xs) },
    replaceChildren(...xs) { this.children = xs }, setAttribute() {}, removeAttribute() {}, focus() {}, remove() {},
  }, extra);

  function run(search, drafts) {
    const nodes = {};
    for (const id of ['askbtn', 'aq', 'askm', 'an', 'ac', 'ar', 'ab', 'abot', 'ask-form', 'askwa', 'askhow', 'asksug']) nodes[id] = mk(id);
    nodes.at = mk('at', { options: [{ value: 'আকীদা ও বিশ্বাস', text: 'আকীদা ও বিশ্বাস' }, { value: 'কুরআন', text: 'কুরআন' }] });
    nodes.askcarried = mk('askcarried', { hidden: true });
    if (drafts) Object.assign(nodes, drafts);
    let saved = null;
    const ctx = {
      $: (id) => nodes[id] || null, ASK_ACTION: '', LINKS: {}, MESSENGER: '',
      location: { hostname: 'example.test', search },
      document: { body: { appendChild() {} }, createElement: () => mk('created') },
      sessionStorage: { getItem: () => null, setItem: (k, v) => { saved = [k, v] } },
      // the live suggestion finder belongs to another block; the ask page only asks
      // it for matches, and here it always finds none
      SUGGEST: { find: async () => null },
      window: { open() {} }, fetch: async () => ({ ok: true, json: async () => ({}) }),
      AbortController, URLSearchParams, Promise, setTimeout, clearTimeout, Date, console,
    };
    vm.runInNewContext(src.slice(start, end), ctx);
    return { nodes, saved };
  }

  const carried = run('?q=' + encodeURIComponent(ask) + '&topic=কুরআন', {});
  assert.equal(carried.nodes.aq.value, ask, 'the question arrives written out');
  assert.equal(carried.nodes.askcarried.hidden, false, 'the reader is told where it came from');
  assert.equal(carried.nodes.at.value, 'কুরআন', 'a carried subject selects the published option');
  assert(carried.saved && JSON.parse(carried.saved[1]).aq === ask, 'the carried question is kept as the draft');

  const typed = run('?q=নতুন%20প্রশ্ন', { aq: mk('aq', { value: 'আমি যা লিখছিলাম' }) });
  assert.equal(typed.nodes.aq.value, 'আমি যা লিখছিলাম', 'a draft in progress is never overwritten');
  assert.equal(typed.nodes.askcarried.hidden, true, 'and no banner appears over it');

  const bare = run('', {});
  assert.equal(bare.nodes.aq.value, '', 'a normal visit to ask.html stays empty');
  assert.equal(bare.nodes.askcarried.hidden, true);

  // markup from the address must never reach the page as markup
  const nasty = run('?q=' + encodeURIComponent('<img src=x onerror=alert(1)>'), {});
  assert.equal(typeof nasty.nodes.aq.value, 'string');
  assert.equal(nasty.nodes.aq.value, '<img src=x onerror=alert(1)>', 'it is only ever a field value');
  assert(!('innerHTML' in nasty.nodes.askcarried), 'nothing is written as HTML');

  const huge = run('?q=' + encodeURIComponent('ক'.repeat(9000)), {});
  assert(huge.nodes.aq.value.length <= 4000, 'the carried question is capped to the field limit');

  // the mocked field names have to be the ones the published page actually has
  const page = fs.readFileSync(path.join(__dirname, '..', 'ask.html'), 'utf8');
  assert(/<textarea[^>]*id="aq"[^>]*maxlength="4000"/.test(page), 'ask.html carries the question field the link fills');
  assert(/id="askcarried"/.test(page), 'ask.html publishes the carried-question notice app.js reveals');
  assert(/id="at"/.test(page), 'ask.html still has the subject select');

  console.log('assistant ask carry: no-answer offers the question to the team, and ask.html receives it without clobbering a draft');
})().catch((e) => { console.error(e); process.exitCode = 1; });
