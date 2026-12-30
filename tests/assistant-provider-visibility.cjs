'use strict';
/* Which engine answered, and what the others did.

   Two failures lived here. `GEMINI_MODEL` holding exactly the chain limit cut the
   built-in older models off the end, so a busy morning on the newest models left
   nothing to try inside Gemini. And nothing told anyone: the request quietly
   continued to OpenRouter and then Workers AI, and the only trace was that answers
   had become weaker. Both are closed here, and `/version` can finally say which
   build is deployed. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

(async () => {
  const { geminiModels } = await import('../ai-worker/gemini.mjs');

  // ---- the chain always keeps a model the owner did not name ----------------
  const named4 = 'gemini-4-hydrogen,gemini-3.8-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite';
  const chain4 = geminiModels({ GEMINI_MODEL: named4 });
  assert.equal(chain4.length, 5, 'the chain holds five attempts: ' + chain4.join(', '));
  assert(chain4.includes('gemini-2.5-flash-lite'), 'a built-in spare survives an owner list of four: ' + chain4.join(', '));
  assert.equal(chain4[0], 'gemini-4-hydrogen', 'the owner’s own order still comes first');

  const chain5 = geminiModels({ GEMINI_MODEL: named4 + ',gemini-3.9-x' });
  assert(chain5.includes('gemini-2.5-flash-lite'), 'five named models still leave a spare: ' + chain5.join(', '));
  assert.equal(chain5.length, 5, 'the chain never grows past its limit');
  assert.deepEqual(geminiModels({}), geminiModels({ GEMINI_MODEL: 'gemini-2.5-flash-lite' }), 'naming the default is the same as naming nothing');
  assert(geminiModels({ GEMINI_MODEL: 'javascript:alert(1),gemini-2.5-flash-lite' }).every(m => /^gemini-[a-z0-9.-]{3,60}$/.test(m)), 'a variable cannot name an arbitrary endpoint');

  // ---- the answer says who wrote it -----------------------------------------
  const { default: worker } = await import('../ai-worker/worker.mjs');
  const origin = 'https://ebrahim-ead.github.io';
  const old = global.fetch;
  const KEY = 'or-test-' + 'k'.repeat(40);
  const GEMKEY = 'disposable-gemini-key';
  let gem = [], or = [], cf = [], cfQueue = [];
  const gemini = (status, text) => status === 200 ? Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }) : new Response('', { status });
  const openRouter = (status, text) => status === 200 ? Response.json({ choices: [{ finish_reason: 'stop', message: { content: text } }], usage: { completion_tokens: 12 } }) : new Response('', { status });
  const queue = (box, list) => { let i = 0; box.shiftResult = () => list[Math.min(i++, list.length - 1)]; };
  global.fetch = async (input, options) => {
    const url = String(input);
    if (url.startsWith('https://generativelanguage.googleapis.com/')) { gem.push(url); return gem.shiftResult(); }
    if (url.startsWith('https://openrouter.ai/')) { or.push(url); return or.shiftResult(); }
    return new Response('<html><body><main><h1>DAWAH X</h1><p>সালাত সম্পর্কিত সাইটের পাঠ।</p></main></body></html>', { headers: { 'Content-Type': 'text/html' } });
  };
  const envAI = { run: async (model, args) => { cf.push(model); const next = cfQueue.shift(); if (next instanceof Error) throw next; return next; } };
  const env = { ALLOWED_ORIGINS: origin, RATE_LIMITER: { limit: async () => ({ success: true }) }, AI: envAI, GEMINI_ENABLED: 'true', gem: GEMKEY, OPENROUTER_ENABLED: 'true', OPENROUTER_MODELS: 'openrouter/free', key: KEY };
  const ask = async (e = env) => {
    const r = await worker.fetch(new Request('https://worker.test/', {
      method: 'POST', headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.3', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'নামাজ কী?', ids: [], pages: ['about.html'], history: [], lookupComplete: true, privacyNoticeVersion: 'multi-v1' }),
    }), e);
    return { status: r.status, body: await r.json() };
  };
  const reset = () => { gem = []; or = []; cf = []; cfQueue = []; };

  try {
    reset(); queue(gem, [gemini(200, 'জেমিনাই উত্তর [1]।')]);
    let r = await ask();
    assert.equal(r.body.answered_by, 'gemini', 'a normal answer names its engine');
    assert.equal(r.body.provider_attempts, undefined, 'nothing failed, so nothing is reported');
    assert(!JSON.stringify(r.body).includes(GEMKEY) && !JSON.stringify(r.body).includes(KEY), 'no key leaves the Worker');

    reset(); queue(gem, [gemini(429, ''), gemini(429, ''), gemini(429, ''), gemini(429, ''), gemini(429, '')]);
    queue(or, [openRouter(200, 'ওপেনরাউটার উত্তর [1]।')]);
    r = await ask();
    assert.equal(r.body.answered_by, 'openrouter', 'the fallback engine is disclosed');
    assert(Array.isArray(r.body.provider_attempts) && r.body.provider_attempts.some(x => x.startsWith('gemini:')), 'and the refusal that caused it: ' + JSON.stringify(r.body.provider_attempts));
    assert(or.length === 1, 'OpenRouter was asked once');

    // Workers AI answering after both outside engines fail is the case the reader
    // is told about, so the payload has to carry it.
    reset(); queue(gem, [gemini(503, '')]); queue(or, [new Response('', { status: 503 })]); cfQueue = [{ response: 'Workers AI উত্তর [1]।' }];
    r = await ask();
    assert.equal(r.body.answered_by, 'workers_ai', 'the last-resort engine is visible');
    assert.deepEqual(r.body.provider_attempts, ['gemini:http503', 'openrouter:http503'], JSON.stringify(r.body.provider_attempts));
    // The reason has to be specific enough to act on: a refused model name and a
    // provider outage are different problems, and both used to say «unavailable».
    reset(); queue(gem, [gemini(400, '')]); queue(or, [new Response('', { status: 404 })]);
    cfQueue = [{ response: 'Workers AI উত্তর [1]।' }];
    r = await ask();
    assert.deepEqual(r.body.provider_attempts, ['gemini:http400', 'openrouter:http404'], JSON.stringify(r.body.provider_attempts));

    // Workers AI failures keep Cloudflare's own code, so «the model refused this
    // prompt» and «the binding is broken» are not reported as the same thing.
    reset(); queue(gem, [gemini(400, '')]); queue(or, [new Response('', { status: 400 })]);
    cfQueue = [Object.assign(new Error('Usage limit reached'), { code: 7002 })];
    r = await ask();
    assert(r.body.provider_attempts.includes('workers_ai:ai7002'), JSON.stringify(r.body.provider_attempts));
    assert(!JSON.stringify(r.body).includes('Usage limit reached'), 'the provider message never leaves the Worker');

    // older cached clients stay inside Cloudflare, and say so
    reset(); cfQueue = [{ response: 'Workers AI উত্তর [1]।' }];
    const legacy = await worker.fetch(new Request('https://worker.test/', {
      method: 'POST', headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.4', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'নামাজ কী?', ids: [], pages: ['about.html'], history: [], lookupComplete: true }),
    }), env);
    const legacyBody = await legacy.json();
    assert.equal(gem.length, 0, 'a client that never agreed to an outside provider is not sent to one');
    /* Cloudflare-only is a decision, not a failure, so it carries no attempts list —
       «Workers AI answered because the others refused» and «this client never asked
       the others» stay distinguishable from the payload alone. */
    assert.equal(legacyBody.provider_attempts, undefined, 'a choice is not reported as a failure');
  } finally { global.fetch = old; }

  // ---- /version finally answers «which code is deployed?» --------------------
  const src = fs.readFileSync('ai-worker/worker.mjs', 'utf8');
  const build = /const BUILD = '([^']+)'/.exec(src);
  assert(build, 'worker.mjs carries a BUILD stamp');
  assert(/^\d{4}-\d{2}-\d{2}-/.test(build[1]), 'the stamp starts with a date so staleness is visible: ' + build[1]);
  assert(/env\.BUILD_ID/.test(src) && /\[0-9a-f\]\{7,40\}/.test(src), 'a deploy may name the exact commit, and only a hex value is accepted');
  assert(fs.existsSync('tests/worker-build-fingerprint.json'), 'the build stamp is enforced by a fingerprint test');

  // ---- the reader sees a last-resort answer, and only that one --------------
  class Element {
    constructor(tag) { Object.assign(this, { tagName: tag, children: [], listeners: {}, attrs: {}, value: '', hidden: false, offsetHeight: 0, textContent: '', innerHTML: '', className: '', clientHeight: 200, scrollTop: 0, scrollHeight: 0 }); }
    append(...xs) { for (const x of xs) { if (typeof x !== 'string') x.parent = this; this.children.push(x); } }
    appendChild(x) { this.append(x); return x; }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); }
    setAttribute(n, v) { this.attrs[n] = String(v); } focus() {} addEventListener(n, f) { this.listeners[n] = f; } querySelectorAll() { return []; }
    // The client scrolls the answer into view and measures it; without these the
    // whole render throws and every assertion below sees the error bubble instead.
    getBoundingClientRect() { return { top: 0, left: 0, width: 100, height: this.offsetHeight }; }
  }
  const words = (el, out = []) => { if (el.textContent) out.push(String(el.textContent)); for (const c of el.children || []) words(c, out); return out; };
  const runClient = async (payload) => {
    const body = new Element('body'), head = new Element('head'), panel = new Element('aside');
    const chat = new Element('div'), form = new Element('form'), input = new Element('textarea'), send = new Element('button'), close = new Element('button');
    panel.querySelector = (s) => ({ '.dxa-chat': chat, form, textarea: input, '.dxa-close': close }[s]);
    form.querySelector = () => send;
    const document = { documentElement: new Element('html'), activeElement: null, currentScript: { src: 'https://example.test/DAWAH-X/assistant.js' }, head, body, createElement: (t) => (t === 'aside' ? panel : new Element(t)) };
    const context = {
      document, window: { dawahxAssistantSearch: async () => ({ texts: [], videos: null, limited: true }), scrollTo() {} },
      URL, fetch: () => Response.json(payload), Response, AbortController, TextEncoder, setTimeout, clearTimeout, console,
      // shareAnswer() builds a shareable link; without these the render throws and
      // every status bubble below is the generic error one instead.
      btoa: (x) => Buffer.from(String(x), 'binary').toString('base64'), atob: (x) => Buffer.from(String(x), 'base64').toString('binary'),
    };
    vm.runInNewContext(fs.readFileSync('assistant.js', 'utf8'), context);
    input.value = 'নামাজ কী?';
    form.listeners.submit({ preventDefault() {} });
    for (let i = 0; i < 40 && send.disabled; i++) await new Promise(r => setImmediate(r));
    return words(chat);
  };
  const answered = (by, attempts) => ({ answer: 'উত্তর [1]।', grounded: true, sources: [{ number: 1, title: 'DAWAH X', path: 'about.html' }], answered_by: by, ...(attempts ? { provider_attempts: attempts } : {}) });

  const fallback = await runClient(answered('workers_ai', ['gemini:quota', 'openrouter:quota']));
  assert(fallback.some(t => t.includes('বিকল্প ইঞ্জিন')), 'a last-resort answer is disclosed to the reader');

  const normal = await runClient(answered('gemini'));
  assert(!normal.some(t => t.includes('বিকল্প ইঞ্জিন')), 'a normal answer is not cluttered with provider talk');

  console.log('provider visibility: Gemini keeps a spare model, every answer says who wrote it, and /version reports the deployed build');
})().catch(e => { console.error(e); process.exitCode = 1; });
