'use strict';
// Ranking, not candidate discovery, decides whether the assistant answers or
// says «তথ্য নেই». The old ranker let every question word count the same, so
// «দেওয়া যাবে» chose a question about জমি-কিস্তি over the article about
// নিকটাত্মীয়দের যাকাত. These cases are pinned against the real published
// index, with the site's own files standing in for the origin.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
(async () => {
  const root = path.resolve(__dirname, '..');
  const { siteSearch } = await import('../ai-worker/site-search.mjs');
  const old = global.fetch;
  try {
    global.fetch = async u => {
      u = String(u).replace('https://ebrahim-ead.github.io/DAWAH-X/', '');
      const file = path.join(root, u);
      if (!file.startsWith(root) || !fs.existsSync(file)) return new Response('', { status: 404 });
      return new Response(fs.readFileSync(file));
    };
    const search = async q => siteSearch(q, new Set(), { limit: 6 });

    // 1) The rare words decide. যাকাত is the subject, দেওয়া/যাবে are filler;
    //    the article about who may receive zakat must come first, not a
    //    question that merely shares the filler.
    const zakat = await search('যাকাত কাদের দেওয়া যায়');
    assert.equal(zakat.failed, false, 'the index must load');
    assert(zakat.items.length > 0, 'a question about zakat must find articles');
    const first = zakat.items[0].title;
    assert(/যাকাত/.test(first), 'the first result must be about zakat, got: ' + first);
    assert(zakat.items.slice(0, 3).some(x => /কাদের|কাকে|নিকটাত্মীয়|পিতা-মাতা|ফকির|মিসকিন/.test(x.title)),
      'the recipient of zakat must be among the first results, got: ' + zakat.items.map(x => x.title).join(' | '));

    // 2) A homograph must not win. The index folds য into জ, so সূরা যুমার
    //    matches জুম‘আ; the published title decides, and a real জুম‘আ answer wins.
    const juma = await search('জুমার ফজিলত');
    assert.equal(juma.failed, false);
    for (const hit of juma.items) {
      assert(!/সূরা\s*যুমার|আয-যুমার/.test(hit.title), 'a সূরা যুমার question must never answer a জুমআ question: ' + hit.title);
    }
    assert(juma.items.some(x => /জুমআর|জুম‘আর|জুমার|জুম্মার/.test(x.title)) || juma.items.length === 0,
      'a জুমআ article must be preferred when one is found, got: ' + juma.items.map(x => x.title).join(' | '));

    // 3) A shared everyday word is not a match. No result may be chosen only
    //    because the question and the title share common words.
    const parda = await search('পর্দার বিধান');
    assert(parda.items.length > 0, 'purdah must find articles');
    assert(parda.items.slice(0, 3).some(x => /পর্দা/.test(x.title)), 'the purdah article must rank, got: ' + parda.items.map(x => x.title).join(' | '));
    assert(parda.items[0].coverage >= 0.6, 'the best result must carry most of the question, got ' + parda.items[0].coverage);

    // 4) Every result is distinct and comes from the published site.
    const seen = new Set();
    for (const hit of parda.items) {
      assert(!seen.has(hit.key), 'no article may be returned twice');
      seen.add(hit.key);
      assert(/^[a-f0-9]{14}$/.test(hit.key), 'a result key must be a real article key');
    }

    // 5) The search stays inside the worker's network budget.
    const mirrors = new Set();
    mirrors.fetches = 0;
    await siteSearch('যাকাত কাদের দেওয়া যায়', mirrors, { limit: 6 });
    assert(mirrors.fetches <= 44, 'the search must respect the 44-fetch source budget, used ' + mirrors.fetches);
  } finally {
    global.fetch = old;
  }
  console.log('search ranking: rare words decide, homographs lose, common words never win, budget respected ✓');
})().catch(error => {
  console.error(error);
  process.exit(1);
});
