'use strict';
// The assistant must learn the site's newest content, not only the published
// corpus. Two sources are newer than the static index and live in D1:
//
//   · the owner's own writing (own_articles)
//   · the answers the owner approved for reader questions (questions)
//
// This test pins both the retrieval module and the worker plumbing, with D1
// and the model mocked, so it proves the citations can be produced — never the
// religious accuracy of an answer.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
(async () => {
  const root = path.resolve(__dirname, '..');
  const { ownSources } = await import('../ai-worker/site-own-sources.mjs');
  const { default: worker } = await import('../ai-worker/worker.mjs');

  // A D1 stand-in: one published essay and one approved answer, plus a draft
  // and a pending row that must never surface.
  const ownRows = [
    { id: 42, title: 'যাকাত কাদের দেওয়া যায়', kind: 'নিজস্ব প্রবন্ধ', excerpt: 'হকদার আট শ্রেণি', body: 'যাকাত কাদের দেওয়া যায় — ফকির, মিসকিন, ঋণগ্রস্ত ও মুসাফির এই সম্পদ পাওয়ার হকদার।', source_url: 'https://example.org/zakat', created_at: 1, publish_at: 0 },
    { id: 41, title: 'এখনও প্রকাশিত হয়নি', kind: 'নিজস্ব প্রবন্ধ', excerpt: 'যাকাত কাদের দেওয়া যায়', body: 'যাকাত কাদের দেওয়া যায় — ভবিষ্যতের লেখা', source_url: '', created_at: 1, publish_at: 4102444800 },
  ];
  const qaRows = [
    { id: 7, name: 'রহিম', topic: 'যাকাত', question: 'যাকাত কাদের দেওয়া যায়?', answer: 'যাকাত ফকির ও মিসকিনকে দেওয়া যায়।', answered_at: 1 },
  ];
  const db = rows => ({ prepare: () => ({ bind: () => ({ all: async () => ({ results: rows }) }) }) });
  const env = { OWN_WRITING: db(ownRows), QUESTIONS: db(qaRows) };

  // 1) The module finds both, and never a draft.
  const found = await ownSources('যাকাত কাদের দেওয়া যায়', env);
  assert.equal(found.failed, false, 'both stores answered');
  assert(found.items.length >= 2, 'the essay and the approved answer must both be found');
  const keys = found.items.map(x => x.key);
  assert(keys.includes('own:42'), 'the published essay must be evidence');
  assert(keys.includes('qa:7'), 'the approved reader answer must be evidence');
  assert(!keys.includes('own:41'), 'an essay whose publication instant has not passed must never be evidence');
  const essay = found.items.find(x => x.key === 'own:42');
  assert.equal(essay.url, '/own-writing.html#w/42', 'the essay must cite its own page in the form the page opens');
  const qa = found.items.find(x => x.key === 'qa:7');
  assert.equal(qa.url, '/answers.html', 'the question answer must cite the answers page');
  assert(!/রহিম/.test(JSON.stringify(found.items)), 'the reader name is never fetched into evidence');

  // 2) An unrelated question selects nothing: no vague padding.
  const unrelated = await ownSources('সূর্যোদয়ের সময় নামাজের নিষেধ কী', env);
  assert.equal(unrelated.items.length, 0, 'an unrelated question must not be padded with a vague essay');

  // 3) A missing store is not a failure; a broken store is reported honestly.
  assert.equal((await ownSources('যাকাত কাদের দেওয়া যায়', {})).items.length, 0, 'no bindings means no newer evidence');
  assert.equal((await ownSources('যাকাত কাদের দেওয়া যায়', {})).failed, false, 'no bindings is not an outage');
  const broken = { prepare: () => ({ bind: () => ({ all: async () => { throw new Error('D1 down'); } }) }) };
  assert.equal((await ownSources('যাকাত কাদের দেওয়া যায়', { QUESTIONS: broken })).failed, true, 'a store error must be reported');

  // 4) The worker turns the essay into a citation the reader can open.
  const siteFetch = async u => {
    u = String(u).replace('https://ebrahim-ead.github.io/DAWAH-X/', '');
    const file = path.join(root, u);
    if (!file.startsWith(root) || !fs.existsSync(file)) return new Response('', { status: 404 });
    return new Response(fs.readFileSync(file));
  };
  const old = global.fetch;
  let prompt = '';
  const ai = {
    run: async (model, options) => {
      prompt = JSON.stringify(options.messages || '');
      return { response: 'যাকাত ফকির, মিসকিন ও ঋণগ্রস্ত ব্যক্তিরা পান [1]।' };
    },
  };
  try {
    global.fetch = siteFetch;
    const request = new Request('https://worker.test/', {
      method: 'POST',
      headers: { Origin: 'https://ebrahim-ead.github.io', 'CF-Connecting-IP': '192.0.2.7', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: 'যাকাত কাদের দেওয়া যায়', allSources: true, lookupComplete: true, scriptureSearch: true,
        ids: [], pages: [], history: [], privacyNoticeVersion: 'multi-v1', unansweredLogging: true,
      }),
    });
    const res = await worker.fetch(request, {
      AI: ai, OWN_WRITING: db(ownRows), QUESTIONS: db(qaRows),
      ALLOWED_ORIGINS: 'https://ebrahim-ead.github.io',
      RATE_LIMITER: { limit: async () => ({ success: true }) },
    }, { waitUntil() {} });
    assert.equal(res.status, 200, 'the assistant answers');
    const body = await res.json();
    assert.equal(body.grounded, true, 'a sourced answer is grounded');
    const cited = (body.sources || []).map(x => x.path || '');
    assert(cited.includes('own-writing.html'), 'the owner essay must be citable, got ' + cited.join(','));
    const source = (body.sources || []).find(x => x.path === 'own-writing.html');
    assert.equal(source.anchor, 'w/42', 'the citation must point at the exact essay');
    assert(prompt.includes('যাকাত কাদের দেওয়া যায়'), 'the essay text must reach the model');
  } finally {
    global.fetch = old;
  }
  console.log('own writing and approved answers: retrieved, filtered, cited and honest about an outage ✓');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
