'use strict';
/* «Search the whole site, give the answer, show the video from our own gallery.»

   Three things are pinned here, all of them things the site used to be able to get
   wrong silently:
   - a video that reaches the model must not hand it a youtube.com address, because
     the reader is shown DAWAH X's own gallery;
   - a long question must still be searched instead of abandoned at a ceiling;
   - the prompt must tell the model to point at a relevant video and to answer
     outright once the evidence is there. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const root = path.join(__dirname, '..');
  const origin = 'https://ebrahim-ead.github.io';
  const worker = (await import('../ai-worker/worker.mjs')).default;
  const old = global.fetch;
  const read = (rel) => fs.readFileSync(path.join(root, rel));
  const served = [];
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/ead/')) return Response.json({ books: [] });
    if (u.endsWith('search-ayahs.js')) return new Response('window.SITE_AYAHS=[];');
    const rel = u.replace(origin + '/DAWAH-X/', '');
    served.push(rel);
    try { return new Response(read(rel)); } catch (e) { /* published only over the network */ }
    if (/\.html$/.test(rel)) return new Response('<main>সাইট</main>');
    throw Error('unexpected ' + u);
  };

  let prompt = '', marker = '';
  const env = {
    ALLOWED_ORIGINS: origin, RATE_LIMITER: { limit: async () => ({ success: true }) },
    AI: {
      run: async (_model, args) => {
        prompt = args.messages[1].content;
        const blocks = prompt.split(/\n(?=\[\d+\] )/);
        const chosen = blocks.find((b) => /^\[\d+\]/.test(b) && b.includes(marker)) || blocks.find((b) => /^\[\d+\]/.test(b));
        const n = chosen ? chosen.match(/^\[(\d+)\]/)[1] : '1';
        return { response: 'উৎসে বিষয়টি আছে [' + n + ']' };
      },
    },
  };
  const ask = (message) => worker.fetch(new Request('https://worker.test/', {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.5', 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, ids: [], pages: [], history: [], lookupComplete: true, allSources: true }),
  }), env);

  try {
    // ---- a video is offered from this site, never from YouTube ----------------
    marker = 'DAWAH X ভিডিও গ্যালারিতে প্রকাশিত';
    const found = await ask('নামাজের ফজিলত');
    const data = await found.json();
    const video = (data.sources || []).find((s) => s && s.type === 'video');
    assert(video, 'the catalogue video is cited as a source: ' + JSON.stringify((data.sources || []).map((s) => s && s.type)));
    assert(/^[A-Za-z0-9_-]{11}$/.test(video.videoId), 'the citation carries the gallery id');
    /* the video's own evidence line must not carry a watch address. An article that
       quotes a channel by name may still mention YouTube — that is the site's text,
       not the assistant being handed an outbound link to paste */
    const videoLines = prompt.split('\n').filter((l) => l.includes('ভিডিও: '));
    assert(videoLines.length, 'the model was shown the video as evidence');
    assert(videoLines.every((l) => !/youtube\.com|youtu\.be/i.test(l)), 'no video line points off-site: ' + videoLines[0]);
    assert(videoLines.every((l) => l.includes('DAWAH X')), 'the evidence says the video is published on this site');

    // ---- a long question is searched, not dropped -----------------------------
    const src = fs.readFileSync(path.join(root, 'ai-worker/site-search.mjs'), 'utf8');
    const groupCap = /const MAX_QUESTION_GROUPS = (\d+);/.exec(src);
    assert(groupCap && Number(groupCap[1]) > 10, 'more than ten subject words of a question are searched');
    const shardCap = /const MAX_BODY_SHARDS = (\d+);/.exec(src);
    const reserve = /const TEXT_FETCH_RESERVE = (\d+);/.exec(src);
    assert(shardCap && reserve, 'the index budget is a stated limit, not a silent bail');
    assert(!/if \(shardIds\.length > \d+\) return \{ failed: false, hits: new Map\(\)/.test(src),
      'a question with too many index files is no longer answered with nothing');

    // the same question, worded long enough to need many index files, still comes
    // back with candidates and never spends more upstream requests than the Worker allows
    const { siteSearch } = await import('../ai-worker/site-search.mjs');
    const long = 'সফরে অবস্থায় চার রাকাত নামাজ কত রাকাত আদায় করা হয় এবং বাড়িতে পূর্ণ চার রাকাত পড়া কি আবশ্যিক মুকীম যাত্রী ইমামে মাযমুম জামাত';
    served.length = 0;
    const mirrors = new Set(); mirrors.fetches = 0; mirrors.diagnostics = [];
    const wide = await siteSearch(long, mirrors, { limit: 6 });
    const shards = served.filter((x) => /^search\/\d{3}\.json$/.test(x));
    assert(shards.length > 0, 'the body index was read at all');
    assert(shards.length <= Number(shardCap[1]), 'and no further: ' + shards.length);
    assert(mirrors.fetches <= 40, 'the request keeps inside its subrequest budget: ' + mirrors.fetches);
    assert(wide.items.length > 0, 'a long question still returns candidates: ' + JSON.stringify(wide.items.map((i) => i.title)));

    // ---- the model is told what to do with a relevant video -------------------
    const workerSrc = fs.readFileSync(path.join(root, 'ai-worker/worker.mjs'), 'utf8');
    const system = /const SYSTEM = `([\s\S]*?)`;/.exec(workerSrc);
    assert(system, 'the grounded prompt is present');
    assert(/DAWAH X video that bears on the question[\s\S]*?point the reader to it/.test(system[1]), 'the prompt asks for the video to be offered');
    assert(/only its title and channel are known here/.test(system[1]), 'and forbids inventing what the video says');
    assert(/supplied excerpts do answer the question, answer it directly/.test(system[1]), 'a found answer is given outright, not deferred');
    assert(/Do not claim to have read or searched a PDF or a video/.test(system[1]), 'the old honesty rule survives');

    console.log('assistant site answers: videos stay on-site, long questions are searched, and a found answer is given outright');
  } finally { global.fetch = old; }
})().catch((e) => { console.error(e); process.exitCode = 1; });
