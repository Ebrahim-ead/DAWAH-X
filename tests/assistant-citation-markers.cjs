'use strict';
/* A grounded answer quotes its evidence as [1] [2] … The numbers used to be plain
   text, so checking a claim meant scanning the list below the answer by eye. They
   are buttons now, and each one moves the reader to the source it names.

   This runs the real assistant.js against a minimal DOM. Two details are on
   purpose: the harness has no `scrollIntoView` (a control must survive a browser
   or test context that lacks it) and the answer carries a Bengali-digit marker and
   a number no excerpt was supplied for. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  class Element {
    constructor(tag) {
      this.tagName = tag; this.children = []; this.listeners = {}; this.attrs = {};
      this.value = ''; this.hidden = false; this.offsetHeight = 0;
      this.clientHeight = 200; this.scrollTop = 0; this.scrollHeight = 0;
      this.className = ''; this.textContent = '';
    }
    append(...xs) { for (const x of xs) { if (typeof x !== 'string') x.parent = this; this.children.push(x); } }
    appendChild(x) { this.append(x); return x; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); }
    setAttribute(name, value) { this.attrs[name] = String(value); }
    focus() { this.focused = true; }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    querySelectorAll() { return []; }
    click() { if (this.listeners.click) this.listeners.click(); }
  }

  const body = new Element('body'), head = new Element('head'), panel = new Element('aside');
  const chat = new Element('div'), form = new Element('form'), input = new Element('textarea');
  const send = new Element('button'), close = new Element('button');
  panel.querySelector = (s) => ({ '.dxa-chat': chat, form, textarea: input, '.dxa-close': close }[s]);
  form.querySelector = () => send;

  const SOURCES = [
    { number: 1, title: 'সালাতের গুরুত্ব', key: '1289166d87d0da' },
    { number: 2, title: 'ভিডিও · সালাত', type: 'video', videoId: 'aaaaaaaaaaa' },
    // rejected by the same rule that dropped it server-side: no usable path
    { number: 3, title: 'সন্দেহজনক', key: '../../malicious' },
  ];
  const document = {
    currentScript: { src: 'https://example.test/DAWAH-X/assistant.js' },
    head, body,
    createElement: (tag) => (tag === 'aside' ? panel : new Element(tag)),
  };
  const fetch = async () => Response.json({ answer: 'প্রথম [1], ভিডিও [২], তৃতীয় [3], এমন এক [7]', sources: SOURCES, grounded: true });
  const context = {
    document, window: { dawahxAssistantSearch: async () => ({ texts: [], videos: null, limited: true }) },
    URL, fetch, Response, AbortController, TextEncoder, setTimeout, clearTimeout, console,
  };
  vm.runInNewContext(fs.readFileSync('assistant.js', 'utf8'), context);

  input.value = 'সালাত কী?';
  form.listeners.submit({ preventDefault() {} });
  for (let i = 0; i < 20 && send.disabled; i++) await new Promise((r) => setImmediate(r));

  const answerBubble = chat.children.find((x) => x.className === 'dxa-message assistant');
  assert(answerBubble, 'the answer is shown');
  const markers = answerBubble.children.filter((x) => x && x.tagName === 'button');
  assert.equal(markers.length, 2, 'only numbers that carry a rendered source become buttons');
  assert.deepEqual(markers.map((x) => x.textContent), ['[1]', '[২]'], 'ASCII and Bengali digits are both markers');
  assert(markers.every((x) => x.className === 'dxa-cite'), 'the marker is styled as a citation');
  assert(markers.every((x) => x.type === 'button'), 'it is a button, so it cannot change the page hash route');
  assert.equal(markers[0].attrs['aria-label'], 'উৎস 1 এর লেখা দেখুন');

  /* the untouched text still reaches the reader, and an invented number is not
     quietly promoted into a link to whatever happens to be third in the list */
  const words = answerBubble.children.filter((x) => typeof x === 'string').join('');
  assert(words.includes('প্রথম'), 'the sentence keeps its wording');
  assert(words.includes('[3]'), 'a dropped source stays plain text');
  assert(words.includes('[7]'), 'a number with no excerpt stays plain text');

  const box = chat.children.find((x) => x.className === 'dxa-sources');
  assert(box, 'the citation list is rendered');
  const anchors = box.children.filter((x) => x && x.tagName === 'a');
  assert.deepEqual(anchors.map((x) => x.textContent), ['[1] সালাতের গুরুত্ব', '[2] ভিডিও · সালাত'], 'the unverified key is not linked');
  assert(anchors.every((x) => x.className.startsWith('dxa-cite-link')), 'each source is addressable');
  assert(anchors[1].href.includes('videos.html?v=aaaaaaaaaaa'), 'the video opens on this site, not on YouTube');

  // a click highlights the right source; the harness has no scrollIntoView at all
  markers[1].click();
  assert.equal(anchors[1].className, 'dxa-cite-link dxa-cite-hop-a', 'the video source is highlighted');
  assert.equal(anchors[0].className, 'dxa-cite-link', 'and only that one');
  assert.equal(anchors[1].focused, true, 'focus moves to the source so a keyboard reader lands on it');
  markers[1].click();
  assert.equal(anchors[1].className, 'dxa-cite-link dxa-cite-hop-b', 'a second click re-starts the highlight without a timer');
  markers[0].click();
  assert.equal(anchors[0].className, 'dxa-cite-link dxa-cite-hop-a', 'the other source can be reached too');

  console.log('assistant citation markers: answer numbers jump to their source, and only to a real one');
})().catch((e) => { console.error(e); process.exitCode = 1; });
