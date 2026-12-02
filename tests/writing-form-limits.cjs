'use strict';
/* লেখার ফর্মের আচরণ (ব্রাউজার ছাড়াই, vm-এ নকল DOM):
   - ৫০০-এর কম → "কমপক্ষে ৫০০ অক্ষর"
   - সীমার বেশি → কত অক্ষর আছে তা-সহ স্পষ্ট বার্তা (জেনেরিক "জমা নেওয়া যায়নি" নয়)
   - কাউন্টার: over হলে টিক/সবুজ নয়, লাল (data-tone="over"), ৯০%-এর বেশি হলে "near"
   - সার্ভার too_large/body_too_long → স্পষ্ট "ছোট করে পাঠান" বার্তা
   - সফল জমা → ধন্যবাদ বার্তা, ফর্ম খালি
   চালানো: node tests/writing-form-limits.cjs */
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');

const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'submit-writing.js'), 'utf8');

function element(id, value = '') {
  const attrs = {};
  return {
    id, value, style: { setProperty() {} }, dataset: {}, children: [], events: {}, textContent: '', disabled: false,
    classList: { add() {}, remove() {}, toggle() {} }, offsetWidth: 1,
    addEventListener(type, fn) { this.events[type] = fn; }, append(...i) { this.children.push(...i); },
    setAttribute(k, v) { attrs[k] = v; }, getAttribute(k) { return attrs[k]; },
    removeAttribute() {}, focus() {}, scrollIntoView() {},
  };
}

const ids = ['sw-name', 'sw-email', 'sw-title', 'sw-section', 'sw-body', 'sw-own', 'sw-website', 'sw-submit'];
const nodes = Object.fromEntries(ids.map(id => [id, element(id)]));
Object.assign(nodes['sw-name'], { value: 'আবদুল্লাহ' });
Object.assign(nodes['sw-title'], { value: 'শিরোনাম পরীক্ষা' });
Object.assign(nodes['sw-section'], { value: 'ইসলামিক' });
Object.assign(nodes['sw-own'], { checked: true });
const countEl = element('count'), progressEl = element('progress'), statusEl = element('status');

const form = element('submit-form');
form.querySelector = sel => ({
  '#sw-name': nodes['sw-name'], '#sw-email': nodes['sw-email'], '#sw-title': nodes['sw-title'],
  '#sw-section': nodes['sw-section'], '#sw-body': nodes['sw-body'], '#sw-own': nodes['sw-own'],
  '#sw-website': nodes['sw-website'], '[data-submit-status]': statusEl,
  '[data-submit-count]': countEl, '[data-submit-progress]': progressEl,
}[sel] || null);

let reply = { ok: true, body: { saved: true } };
let calls = 0;
const context = {
  document: {
    getElementById: id => (id === 'submit-form' ? form : id === 'sw-submit' ? nodes['sw-submit'] : null),
  },
  window: {
    matchMedia: () => ({ matches: false }), setTimeout: () => 0,
    requestAnimationFrame: fn => { fn(Date.now() + 5000); return 1; },
  },
  performance: { now: () => Date.now() },
  Intl, JSON, Math, Array, String, Number, Promise, Error, URL,
  /* নকল rAF: এক ধাপেই সময় শেষ, যাতে easing লুপ না হয় */
  requestAnimationFrame: fn => { fn(Date.now() + 5000); return 1; },
  navigator: { onLine: true },
  fetch: async (_url, opts) => {
    calls++; context.lastSent = JSON.parse(opts.body);
    // নকল Response: res.json() একবারই পড়া যায় (আসল Response-এর মতো)
    const text = JSON.stringify(reply.body);
    let read = false;
    return { status: reply.status || 200, ok: reply.ok,
      json: async () => { if (read) throw new SyntaxError('body already read'); read = true; return JSON.parse(text); } };
  },
};
context.globalThis = context;
vm.runInNewContext(src, context, { filename: 'submit-writing.js' });

const para = 'আল্লাহ তাআলা বলেন, নিশ্চয়ই আল্লাহ ধৈর্যশীলদের সাথে আছেন। ';
const bengali = n => para.repeat(Math.ceil(n / para.length)).slice(0, n);
const submit = async body => {
  // সফল জমার পরে ফর্ম খালি হয় (আসল পাতার মতো), তাই প্রতিবার ঘরগুলো ভরে নেওয়া হয়
  nodes['sw-name'].value = 'আবদুল্লাহ';
  nodes['sw-title'].value = 'শিরোনাম পরীক্ষা';
  nodes['sw-own'].checked = true;
  nodes['sw-section'].value = 'ইসলামিক';
  nodes['sw-website'].value = '';
  nodes['sw-body'].value = body;
  nodes['sw-body'].events.input && nodes['sw-body'].events.input();
  await form.events.submit({ preventDefault() {} });
};

(async () => {
  // ১. কম অক্ষর → কমপক্ষে ৫০০
  calls = 0;
  await submit(bengali(120));
  assert.equal(calls, 0, 'কম অক্ষরের লেখা পাঠানো যাবে না');
  assert.match(statusEl.textContent, /কমপক্ষে ৫০০/, 'কম অক্ষরের স্পষ্ট বার্তা');

  // ২. সীমার বেশি → কত অক্ষর আছে তা-সহ স্পষ্ট বার্তা, পাঠানো হয় না
  calls = 0;
  nodes['sw-body'].value = bengali(67772);
  nodes['sw-body'].events.input();
  assert.equal(countEl.dataset.tone, 'over', 'সীমার বেশি হলে কাউন্টার over 상태');
  assert.equal(countEl.textContent.includes('✓'), false, 'সীমার বেশি হলে টিক দেখানো যাবে না');
  assert.match(countEl.getAttribute('aria-label'), /বেশি/, 'স্ক্রিন-রিডারে সীমা-ছাড়ানো জানা যায়');
  await submit(bengali(67772));
  assert.equal(calls, 0, 'সীমার বেশি হলে সার্ভারে পাঠানো হয় না');
  assert.match(statusEl.textContent, /সর্বোচ্চ ২০,০০০/, 'সর্বোচ্চ সীমা বাংলা সংখ্যায়');
  assert.match(statusEl.textContent, /৬৭,৭৭১/, 'কত অক্ষর আছে তা-ও বলে (ট্রিমের পরে যত আছে)');
  assert.match(statusEl.textContent, /৪৭,৭৭১ বেশি/, 'কত বেশি, তাও বলে');
  assert.doesNotMatch(statusEl.textContent, /কিছুক্ষণ পরে আবার চেষ্টা করুন/, 'জেনেরিক বার্তা নয়');

  // ৩. ৯০%-এর বেশি হলে "near" — হলুদ সতর্কতা
  nodes['sw-body'].value = bengali(19000);
  nodes['sw-body'].events.input();
  assert.equal(countEl.dataset.tone, 'near', '৯০% ছুঁলে হলুদ');

  // ৪. সীমার ভিতরে — সার্ভারে যায়, সফল হলে ধন্যবাদ ও ফর্ম খালি
  calls = 0; reply = { ok: true, body: { saved: true, pending: true } };
  await submit(bengali(17712));
  assert.equal(calls, 1, '১৭,৭১২ অক্ষরের লেখা অবশ্যই পাঠানো হয়');
  assert.equal([...context.lastSent.body].length, 17712, 'পুরো লেখাই যায় — কাটা পড়ে না');
  assert.match(statusEl.textContent, /ধন্যবাদ/, 'সফল জমার বার্তা');
  assert.equal(nodes['sw-body'].value, '', 'সফল হলে ফর্ম খালি হয়');

  // ৫. সার্ভার too_large বললে (পুরোনো Worker) → স্পষ্ট "ছোট করে পাঠান", জেনেরিক নয়
  calls = 0; reply = { ok: false, status: 413, body: { error: 'too_large' } };
  await submit(bengali(17712));
  assert.equal(calls, 1);
  assert.match(statusEl.textContent, /ছোট করে বা দুই ভাগে/, 'too_large-এর নিজস্ব বার্তা');

  // ৬. সার্ভার body_too_long বললে → একই স্পষ্ট বার্তা
  reply = { ok: false, status: 400, body: { error: 'body_too_long', max: 20000 } };
  await submit(bengali(17712));
  assert.match(statusEl.textContent, /ছোট করে বা দুই ভাগে/, 'body_too_long-এর নিজস্ব বার্তা');

  // ৭. ৪২৯ → "এই মিনিটে একটি লেখা জমা পড়েছে"
  reply = { ok: false, status: 429, body: { error: 'rate_limit' } };
  await submit(bengali(17712));
  assert.match(statusEl.textContent, /এই মিনিটে/, 'রেট-লিমিটের নিজস্ব বার্তা');

  console.log('writing form: কম/বেশি অক্ষর, over/near কাউন্টার, too_large ও ৪২৯ বার্তা, সফল জমা — সব ঠিক ✓');
})().catch(e => { console.error(e); process.exit(1); });
