// কনটেন্ট স্টুডিও — লেখার কাঠামো আর সংরক্ষিত লেখার মধ্যে সেতু।
//
// অ্যাডমিন প্যানেলে লেখা হয় চারটি ধাপে: ধরন, পরিচিতি, মূল লেখা (ভূমিকা +
// অধ্যায় + উপসংহার), তথ্যসূত্র। কিন্তু সংরক্ষিত লেখা পুরোনো দিনের সাধারণ
// লেখাই (markdown) থাকে — তাই Worker, D1, খসড়া, সংস্করণ-ইতিহাস আর আগের সব
// প্রকাশিত লেখা কিছুই বদলায় না।
//
// এই ফাইলটি দুই দিকের কাজ করে:
//   · serialize() — ধাপগুলোর লেখা → markdown
//   · parse()     — যেকোনো markdown → ভূমিকা / অধ্যায় / উপসংহার / তথ্যসূত্র
//
// দ্বিতীয় দিকটাই আসল: পুরোনো লেখা (চাই সেটি `#` দিয়ে লেখা হোক বা `## ` দিয়ে)
// খুললে সেটি আবার অধ্যায়ে ভাগ হয়ে যায়, তাই পুরোনোটাও একই সহজে সম্পাদনা করা
// যায় — আর কিছুই হারায় না।
(function () {
  'use strict';

  // একটি অংশের আগে-পরে ঠিক একটাই ফাঁকা লাইন — এখানেই "সাইট নিজে সাজায়"।
  const clean = (text) => String(text == null ? '' : text).replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();

  // লেখা থেকে শব্দসংখ্যা — বাংলা, আরবি, ইংরেজি সবই গোনা হয়।
  function wordCount(text) {
    const body = clean(text).replace(/[#>*_`[\]()!]/g, ' ');
    const words = body.split(/\s+/).filter((word) => word.length && !/^[-–—·•]+$/.test(word));
    return words.length;
  }

  function blank() {
    return { intro: '', chapters: [], outro: '', refs: [] };
  }

  // --- ধাপগুলো → markdown ---------------------------------------------------
  // শিরোনামগুলো `## ` — একই মাত্রা, তাই প্রকাশিত পাতায় অধ্যায়গুলো সমান।
  function serialize(state) {
    const blocks = [];
    const intro = clean(state && state.intro);
    if (intro) blocks.push(intro);
    for (const chapter of (state && state.chapters) || []) {
      const title = clean(chapter && chapter.title);
      const body = clean(chapter && chapter.body);
      if (!title && !body) continue;
      // শিরোনামের মাত্রা মনে রাখা হয়: পুরোনো লেখায় `### উপশিরোনাম` থাকলে
      // সেটি `##` হয়ে যাবে না — লেখকের লেখা অপরিবর্তিত থাকে।
      const level = Number(chapter && chapter.level) >= 1 && Number(chapter.level) <= 6
        ? Number(chapter.level) : 2;
      if (title) blocks.push('#'.repeat(level) + ' ' + title);
      if (body) blocks.push(body);
    }
    const outro = clean(state && state.outro);
    if (outro) blocks.push(outro);
    const refs = ((state && state.refs) || [])
      .map((ref) => ({ name: clean(ref && ref.name), url: clean(ref && ref.url) }))
      .filter((ref) => ref.url);
    if (refs.length) {
      // তথ্যসূত্র একটি তালিকা, তাই পাঠকপাতায় অন্য তালিকার মতোই দেখায়।
      blocks.push(refs.map((ref) => '- ' + (ref.name ? ref.name + ' — ' : '') + ref.url).join('\n'));
    }
    return blocks.join('\n\n');
  }

  // --- markdown → ধাপগুলো ----------------------------------------------------
  // নিয়ম: প্রথম `## ` শিরোনামের আগের লেখা ভূমিকা; প্রতিটি `## ` শিরোনাম আর তার
  // নিচের লেখা একটি অধ্যায়; শেষের তালিকাটি (যদি সবে তথ্যসূত্র হয়) তথ্যসূত্র;
  // আর শেষ অধ্যায়ের শেষ অনুচ্ছেদটি উপসংহার — কেবল তখনই যখন সেটি আলাদা করার
  // মতো (তিন অনুচ্ছেদের বেশি)।
  //
  // উপসংহার আলাদা করা ঐচ্ছিক, তাই কখনো লেখা হারায় না: সন্দেহ হলে সবটুকুই শেষ
  // অধ্যায়ের মধ্যে থাকে, আর লেখক প্রিভিউতে ঠিক আগের মতোই দেখেন।
  function splitBlocks(text) {
    // ফাঁকা লাইন দিয়ে ভাগ; তবে তালিকা ও উদ্ধৃতির ভেতরের ফাঁকা লাইন আলাদা করে না
    const lines = clean(text).split('\n');
    const blocks = [];
    let buffer = [];
    const flush = () => { if (buffer.length) blocks.push(buffer.join('\n')); buffer = []; };
    for (const line of lines) {
      if (!line.trim()) { flush(); continue; }
      buffer.push(line);
    }
    flush();
    return blocks;
  }

  function isListBlock(block) {
    return block.split('\n').every((line) => /^[ \t]*([-*•]|\d{1,3}[.)])[ \t]+/.test(line));
  }

  function parseRefLine(line) {
    const m = /^[ \t]*[-*•][ \t]+(.+)$/.exec(line);
    if (!m) return null;
    const text = m[1].trim();
    // "নাম — https://…" অথবা শুধু একটি ঠিকানা
    const at = text.search(/https?:\/\/\S+$/);
    if (at < 0) return null;
    const url = text.slice(at).trim();
    const name = text.slice(0, at).replace(/[—–-]\s*$/, '').trim();
    return { name, url };
  }

  function parse(text) {
    const state = blank();
    const blocks = splitBlocks(text);
    if (!blocks.length) return state;

    // শেষ ব্লকটি যদি পুরোটাই তালিকা আর প্রতিটি সারিতে URL থাকে — সেটিই তথ্যসূত্র
    const last = blocks[blocks.length - 1];
    if (blocks.length > 1 && isListBlock(last)) {
      const refs = last.split('\n').map(parseRefLine);
      if (refs.every(Boolean)) {
        state.refs = refs;
        blocks.pop();
      }
    }

    // কেবল `## ` বা তার বেশি মাত্রার শিরোনামই অধ্যায় ভাগ করে। `# ` শিরোনাম
    // আগের দিনের লেখায় পুরো লেখার নাম ছিল — সেটিকে ভূমিকা হিসেবেই রাখা হয়,
    // নইলে পুরোনো লেখার প্রথম অংশ হারিয়ে যেত।
    const CHAPTER = /^(#{2,6})[ \t]+(.+)$/;
    let chapters = [];
    let current = null;
    let lead = [];
    for (const block of blocks) {
      const lines = block.split('\n');
      const heading = lines.length === 1 ? CHAPTER.exec(lines[0]) : null;
      if (heading) {
        if (current) chapters.push(current);
        current = { title: heading[2].trim(), level: heading[1].length, parts: [] };
        continue;
      }
      if (current) current.parts.push(block);
      else lead.push(block);
    }
    if (current) chapters.push(current);

    state.intro = lead.join('\n\n');

    if (!chapters.length) {
      // কোনো শিরোনামই নেই — পুরো লেখা ভূমিকা; অধ্যায় যোগ করলে ভাগ হবে।
      return state;
    }

    // শেষ অধ্যায়ের শেষ অনুচ্ছেদ উপসংহার হিসেবে আলাদা করা হয়, যদি সেটি
    // আলাদা করার মতো বড় হয় (তিনের কম অনুচ্ছেদ হলে কিছুই সরানো হয় না)।
    const tail = chapters[chapters.length - 1];
    if (tail.parts.length >= 3) {
      state.outro = tail.parts.pop();
    }
    state.chapters = chapters.map((chapter) => ({
      title: chapter.title,
      body: chapter.parts.join('\n\n'),
      level: chapter.level,
    }));
    // শিরোনামহীন খালি অধ্যায় বাদ
    state.chapters = state.chapters.filter((chapter) => chapter.title || chapter.body);
    return state;
  }

  const api = { blank, parse, serialize, wordCount };
  if (typeof window !== 'undefined') window.DawahxStudio = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
