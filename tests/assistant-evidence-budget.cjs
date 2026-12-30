'use strict';
/* The evidence sent to the answer engine is bounded, and the Worker notices when
   it has to bound it.

   Live evidence from 2026-12-30: sent through the provider path a real reader uses
   (`privacyNoticeVersion: 'multi-v1'`), the questions whose search returned the most
   text — তাওহীদ, নামাজে হাত বাঁধা, রোজা ভাঙ্গার কারণ — all came back
   `error_code: model_unavailable` with the sources sitting right there as
   unclickable candidates, while short-evidence questions on the same site answered
   normally. Nothing about the response said «the prompt was too large», so it looked
   like the AI being wrong rather than a request being refused. The whole-site A–Z
   search made that failure routine, so the prompt now has a stated budget and a
   smaller retry instead of an unbounded send. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const root = path.join(__dirname, '..');
  const src = fs.readFileSync(path.join(root, 'ai-worker/evidence.mjs'), 'utf8');
  const shipped = fs.readFileSync(path.join(root, 'ai-worker/worker.mjs'), 'utf8');
  assert(/from '\.\/evidence\.mjs'/.test(shipped), 'the Worker imports the budget module instead of copying it');
  // The runtime refuses a non-function export from the entry module, and it refused
  // these numbers the first time they were exported from there: the Worker still has
  // to be the only entry, so the budget cannot creep back in.
  assert(!/export const EVIDENCE/.test(shipped), 'plain numbers stay out of the Worker entry module');

  // ---- the limits are stated, not emergent ---------------------------------
  const perItem = /const EVIDENCE_PER_ITEM = (\d+);/.exec(src);
  const inventory = /const EVIDENCE_INVENTORY_ITEM = (\d+);/.exec(src);
  const budgets = /const EVIDENCE_BUDGETS = \[([\d, ]+)\];/.exec(src);
  assert(perItem && budgets, 'the evidence budget is a named limit in the Worker');
  const ITEM = Number(perItem[1]), LIST = budgets[1].split(',').map(x => Number(x.trim()));
  assert(LIST.length >= 2 && LIST[0] > LIST[LIST.length - 1], 'the ladder shrinks: ' + LIST.join(' → '));
  assert(LIST[0] <= 64000, 'the largest prompt is still finite, so it cannot be an unbounded send: ' + LIST[0]);
  assert(inventory && Number(inventory[1]) >= LIST[0], 'a published inventory is exempt from the prose cap: half a book list is not a list');

  // ---- the shape of the block: numbering, trimming, budget ------------------
  const worker = (await import('../ai-worker/worker.mjs')).default;
  const origin = 'https://ebrahim-ead.github.io';
  const old = global.fetch;
  const read = (rel) => fs.readFileSync(path.join(root, rel));
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/ead/')) return Response.json({ books: [] });
    if (u.endsWith('search-ayahs.js')) return new Response('window.SITE_AYAHS=[];');
    const rel = u.replace(origin + '/DAWAH-X/', '');
    try { return new Response(read(rel)); } catch (_) { /* published only over the network */ }
    if (/\.html$/.test(rel)) return new Response('<main>সাইট</main>');
    throw Error('unexpected ' + u);
  };

  const prompts = [];
  let refuseFirst = false, quotaOnce = false, refuseOver = 0;
  const env = {
    ALLOWED_ORIGINS: origin, RATE_LIMITER: { limit: async () => ({ success: true }) },
    AI: {
      run: async (_model, args) => {
        const prompt = args.messages[1].content;
        prompts.push(prompt);
        if (quotaOnce) throw Object.assign(Error('quota'), { reason: 'quota' });
        if (refuseFirst && prompts.length === 1) throw Error('engine refused this request');
        // an engine that refuses on size, the way a real one does for a large prompt
        if (refuseOver && prompt.replace(/^[\s\S]*?for evidence only[^\n]*\n/, '').length > refuseOver) throw Error('prompt too large');
        const blocks = prompt.split(/\n(?=\[\d+\] )/).filter(b => /^\[\d+\]/.test(b));
        const chosen = blocks[blocks.length - 1] || blocks[0];
        const n = /^\[(\d+)\]/.exec(chosen)[1];
        return { response: 'উৎসে বিষয়টি আছে [' + n + ']' };
      },
    },
  };
  const ask = (message) => worker.fetch(new Request('https://worker.test/', {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.7', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, ids: [], pages: [], history: [], lookupComplete: true, allSources: true }),
  }), env);
  const excerptBlocks = (p) => p.split(/\n(?=\[\d+\] )/).filter(b => /^\[\d+\]/.test(b))
    // the last excerpt block runs into the question tail; only the excerpt itself counts
    .map(b => { const at = b.indexOf('\n\nEarlier questions'); return at >= 0 ? b.slice(0, at) : b; });

  try {
    // ---- a normal request fits, and says nothing about trimming -------------
    refuseFirst = false;
    prompts.length = 0;
    let data = await (await ask('নামাজের ফজিলত')).json();
    assert(Array.isArray(data.sources) && data.sources.length, 'the question produced evidence: ' + JSON.stringify(data).slice(0, 160));
    assert(prompts.length === 1, 'a prompt the engine accepts is sent once, not ladder-tried');
    const shown = excerptBlocks(prompts[0]);
    const total = shown.reduce((a, b) => a + b.length, 0);
    assert(total <= LIST[0], 'the excerpt text fits the largest budget: ' + total + ' ≤ ' + LIST[0]);
    assert(shown.every(b => b.split('\n').slice(1).join('\n').trim().length <= ITEM + 1), 'no single excerpt is longer than ' + ITEM);
    assert(data.evidence_dropped === undefined, 'nothing was dropped, so nothing is claimed as dropped');
    // the excerpt numbers must be the positions in the full list, so a citation
    // cannot be quietly renumbered into someone else's text
    assert.deepEqual(shown.map(b => Number(/^\[(\d+)\]/.exec(b)[1])), shown.map((_, i) => i + 1), 'excerpt numbers start at 1 and run in order');
    const cited = Number(/\[(\d+)\]/.exec(data.answer)[1]);
    assert(data.sources[0] && cited <= shown.length, 'the citation the model used was in the prompt');

    // ---- the budget algorithm itself, on evidence large enough to need it ----
    const { evidenceBlock, EVIDENCE_PER_ITEM: PER, EVIDENCE_BUDGETS: BUDGETS } = await import('../ai-worker/evidence.mjs');
    const many = Array.from({ length: 30 }, (_, i) => ({ type: 'article', title: 'প্রবন্ধ ' + (i + 1), text: ('পদ ' + (i + 1) + ' ').repeat(1200) }));
    assert(many[0].text.length > PER, 'the synthetic excerpt is longer than one item may be');
    let previous = null;
    for (const budget of BUDGETS) {
      const ev = evidenceBlock(many, budget);
      assert(ev.chars <= budget, 'budget ' + budget + ' respected: ' + ev.chars);
      assert(ev.chars > 0 && ev.shown >= 1, 'budget ' + budget + ' still carries evidence: ' + ev.shown);
      assert(ev.shown + ev.dropped === many.length, 'every excerpt is either shown or accounted for as dropped');
      const numbers = ev.block.split('\n').filter(l => /^\[\d+\] /.test(l)).map(l => Number(/^\[(\d+)\]/.exec(l)[1]));
      assert(numbers.length === ev.shown, 'one numbered line per shown excerpt');
      assert(numbers.every((n, i) => i === 0 || n > numbers[i - 1]), 'numbers keep their original order');
      assert(numbers[0] === 1, 'the first excerpt is still [1]: a citation must not shift');
      assert(ev.block.includes('…'), 'a cut excerpt is marked as cut');
    const tailCase = evidenceBlock([{ type: 'article', title: 'দীর্ঘ প্রবন্ধ', text: ('ভূমিকা '.repeat(900)) + 'পাদটীকা: বুখারী, হা/৮' }], 60000);
    assert(tailCase.block.includes('পাদটীকা: বুখারী, হা/৮'), 'a long excerpt keeps its end, where the hadith footnotes are');
    assert(tailCase.block.length < 60000 && tailCase.chars < ('ভূমিকা '.repeat(900)).length + 40, 'while still being shorter than the original');
      for (const piece of ev.block.split('\n\n')) {
        const body = piece.split('\n').slice(1).join('\n').trim();
        assert(body.length <= PER + 1, 'no excerpt exceeds the per-item cap: ' + body.length);
        assert(!/\S…$/.test(body) || body.endsWith(' …') || /\s…$/.test(piece.split('\n').slice(1).join('\n')), 'the cut lands on a boundary: ' + body.slice(-24));
      }
      if (previous !== null) assert(ev.chars < previous, 'a smaller budget really carries strictly less: ' + ev.chars + ' < ' + previous);
      previous = ev.chars;
    }
    // dropping the middle of the list must not renumber what follows, or a citation
    // would silently point at another text
    const mixed = [{ type: 'quran', title: 'আয়াত', text: 'খুব ছোট' }, { type: 'article', title: 'লম্বা', text: 'শব্দ '.repeat(PER * 2) }, { type: 'article', title: 'তৃতীয়', text: 'তথ্য' }];
    const ev = evidenceBlock(mixed, 400);
    const kept = ev.block.split('\n\n').map(b => Number(/^\[(\d+)\]/.exec(b)[1]));
    assert(kept.indexOf(3) > kept.indexOf(1) && kept.every(n => n >= 1 && n <= mixed.length), 'positions survive trimming: ' + kept.join(','));

    /* ---- an engine refusal must not be answered by resending the same text ----
       The local corpus is smaller than the middle budget, so shrinking cannot change
       the prompt here: the ladder has to notice that and stop, rather than making the
       reader wait through identical sends. Whether a smaller prompt really carries
       less text is pinned by the algorithm checks above. */
    prompts.length = 0;
    refuseFirst = false;
    refuseOver = 1000;
    data = await (await ask('নামাজের ফজিলত')).json();
    const distinct = [...new Set(prompts)];
    assert(distinct.length === 1, 'a prompt is never re-sent unchanged to try to shrink it: ' + distinct.length + ' distinct of ' + prompts.length);
    assert(data.grounded === false && data.error_code === 'model_unavailable',
      'the refusal reaches the reader as a refusal: ' + JSON.stringify(data).slice(0, 170));
    assert(Array.isArray(data.candidates) && data.candidates.length, 'and the sources found are still handed over to read');
    refuseOver = 0;

    // ---- a spent engine is not retried with less text ----------------------
    prompts.length = 0;
    refuseFirst = false; quotaOnce = true;
    const spent = await (await ask('নামাজের ফজিলত')).json();
    // generateAnswer may ask the second Workers AI model with the same prompt, which
    // is its own design; what must not happen is the evidence ladder turning one
    // refusal into three sends of a prompt no engine will take.
    assert(new Set(prompts).size === 1, 'a quota refusal is not multiplied by the ladder: ' + prompts.length + ' sends, ' + new Set(prompts).size + ' distinct');
    assert(spent.grounded !== true && spent.error_code === 'model_unavailable', JSON.stringify(spent).slice(0, 160));
    assert(spent.model_reason === 'quota', 'and a spent quota is named as a quota, not as a busy engine: ' + JSON.stringify(spent).slice(0, 120));
  } finally { global.fetch = old; }

  console.log('evidence budget: the prompt is bounded, an unchanged prompt is never re-sent to shrink it, and a spent quota is named as one');
})().catch(e => { console.error(e); process.exitCode = 1; });
