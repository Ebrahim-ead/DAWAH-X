// লেখার অংশ-সম্পাদক — লেখা যোগ করার জায়গাটি এক বড় টেক্সটএরিয়া নয়, ছোট ছোট
// অংশের সারি: অনুচ্ছেদ, উপশিরোনাম, তালিকা ও উদ্ধৃতি। প্রতিটি অংশের নিজের বাক্স
// থাকে, তাই কোথায় কী লিখতে হবে তা নিয়ে প্রশ্ন জাগে না; আর শিরোনাম, তালিকা ও
// উদ্ধৃতির ফাঁক-মাপ সাইট নিজেই ঠিক করে।
//
// এখানে কোনও নতুন ফরম্যাট নেই। অংশগুলোকে পুরোনো সাধারণ লেখায় (markdown)
// রূপান্তর করা হয় এবং সেই লেখাই textarea-তে রাখা হয় — তাই সংরক্ষণ, খসড়া,
// প্রিভিউ ও Worker:publish — সব আগের পথেই চলে, আর আগে প্রকাশিত সব লেখা
// একইভাবে পড়া যায়। পুরোনো লেখা খোলার সময় লেখাটি আবার অংশে ভাগ করা হয়,
// যাতে সম্পাদনাও একই রকম সহজ হয়।
(function () {
  'use strict';

  // পুরোনো লেখা থেকে অংশ আলাদা করার নিয়ম। ক্রম গুরুত্বপূর্ণ: প্রথমে ছোট
  // শিরোনাম, তারপর বাকি।
  var HEADING = /^(#{1,4})[ \t]+(.*)$/;
  var BULLET = /^[ \t]*[-*•][ \t]+(.*)$/;
  var ORDERED = /^[ \t]*\d{1,3}[.)][ \t]+(.*)$/;
  var QUOTE = /^>[ \t]?(.*)$/;

  function emptyLines(text) {
    return String(text || '').replace(/\r\n?/g, '\n').split('\n');
  }

  // --- লেখা → অংশ ------------------------------------------------------------
  // একটানা লেখা একটি অনুচ্ছেদ; ফাঁকা লাইন অনুচ্ছেদ ভাগ করে। শিরোনাম, তালিকা
  // ও উদ্ধৃতি নিজের ধরন নিয়ে আলাদা অংশ হয়। ফাঁকা অংশ কখনও তৈরি হয় না, তাই
  // “গ্যাপ” নিয়ে ভাবতে হয় না — সাইট নিজেই সেগুলো দেয়।
  function parse(text) {
    var sections = [];
    var lines = emptyLines(text);
    var para = [];
    var list = null;      // { ordered: bool, items: [] }
    var quote = [];

    function flushPara() {
      if (!para.length) return;
      var body = para.join('\n').trim();
      if (body) sections.push({ type: 'para', text: body });
      para = [];
    }
    function flushList() {
      if (list && list.items.length) sections.push({ type: 'list', ordered: list.ordered, items: list.items.slice() });
      list = null;
    }
    function flushQuote() {
      if (!quote.length) return;
      var body = quote.join('\n').trim();
      if (body) sections.push({ type: 'quote', text: body });
      quote = [];
    }
    function flushAll() { flushPara(); flushList(); flushQuote(); }

    for (var i = 0; i < lines.length; i += 1) {
      var raw = lines[i];
      var line = raw.replace(/[ \t]+$/, '');
      if (!line.trim()) { flushAll(); continue; }
      var heading = HEADING.exec(line);
      var bullet = BULLET.exec(line);
      var ordered = ORDERED.exec(line);
      var quoted = QUOTE.exec(line);
      if (heading) {
        flushAll();
        sections.push({ type: 'heading', text: heading[2].trim() });
      } else if (bullet || ordered) {
        flushPara(); flushQuote();
        var wantOrdered = Boolean(ordered);
        if (!list || list.ordered !== wantOrdered) { flushList(); list = { ordered: wantOrdered, items: [] }; }
        list.items.push((ordered || bullet)[1].trim());
      } else if (quoted) {
        flushPara(); flushList();
        quote.push(quoted[1]);
      } else if (quote.length) {
        // A quote continues on the lines under it until a blank line: the
        // published text writes it that way, and dropping those lines would
        // silently lose the end of a quotation.
        quote.push(line);
      } else {
        flushList();
        para.push(line);
      }
    }
    flushAll();
    return sections;
  }

  // --- অংশ → লেখা ------------------------------------------------------------
  // এখানেই “সাইট নিজে সাজায়”: শিরোনামের আগে-পরে ঠিক একটাই ফাঁকা লাইন, তালিকার
  // প্রতিটি পয়েন্ট নিজের লাইনে, উদ্ধৃতি > দিয়ে। তাই যা দেখছেন ঠিক সেটাই
  // প্রকাশিত হবে, আর পাঠকপাতার মার্জিন-ফাঁক নিজে থেকেই সুন্দর থাকে।
  function serialize(sections) {
    var blocks = [];
    for (var i = 0; i < sections.length; i += 1) {
      var s = sections[i];
      if (!s) continue;
      if (s.type === 'heading') {
        var head = String(s.text || '').trim();
        if (head) blocks.push('## ' + head);
      } else if (s.type === 'list') {
        var items = (s.items || []).map(function (x) { return String(x || '').trim(); }).filter(Boolean);
        if (!items.length) continue;
        blocks.push(items.map(function (item, n) { return s.ordered ? (n + 1) + '. ' + item : '- ' + item; }).join('\n'));
      } else if (s.type === 'quote') {
        var quote = String(s.text || '').trim();
        if (!quote) continue;
        blocks.push(quote.split('\n').map(function (line) { return '> ' + line; }).join('\n'));
      } else {
        var text = String(s.text || '').trim();
        if (text) blocks.push(text);
      }
    }
    return blocks.join('\n\n');
  }

  // ছোট, নিরাপদ হিসাব: কত অক্ষর লিখেছেন (ফাঁকা অংশ বাদে)।
  function count(sections) {
    var total = 0;
    for (var i = 0; i < sections.length; i += 1) {
      var s = sections[i];
      total += String((s && (s.text || (s.items || []).join(' '))) || '').trim().length;
    }
    return total;
  }

  // নতুন অংশের খালি কাঠামো — বোতাম চাপলে এটি যোগ হয়।
  function blank(type) {
    if (type === 'list') return { type: 'list', ordered: false, items: [''] };
    if (type === 'heading') return { type: 'heading', text: '' };
    if (type === 'quote') return { type: 'quote', text: '' };
    return { type: 'para', text: '' };
  }

  // উপরে-নিচে সরানো, এক ধাপ। প্রথম অংশ আরও উপরে যেতে পারে না।
  function move(sections, from, delta) {
    var to = from + delta;
    if (to < 0 || to >= sections.length) return false;
    var picked = sections.splice(from, 1)[0];
    sections.splice(to, 0, picked);
    return true;
  }

  // একটি খালি অংশ মুছে দিলে বাকিগুলো আপনার-নিজের ক্রমে থাকে; একটাই অংশ থাকলে
  // সেটি খালি করে দেওয়া হয়, যাতে লেখার জায়গা কখনও সম্পূর্ণ শূন্য না হয়।
  function remove(sections, at) {
    if (at < 0 || at >= sections.length) return;
    sections.splice(at, 1);
    if (!sections.length) sections.push(blank('para'));
  }

  // পুরো লেখা একসাথে পেস্ট করলে (অথবা আগের লেখা খুললে) তার আকার অনুযায়ী
  // অংশ তৈরি হয়। খালি লেখা মানে একটি খালি অনুচ্ছেদ, যাতে লেখা শুরু করা যায়।
  function fromText(text) {
    var sections = parse(text);
    return sections.length ? sections : [blank('para')];
  }

  var api = {
    parse: parse,
    serialize: serialize,
    count: count,
    blank: blank,
    move: move,
    remove: remove,
    fromText: fromText,
  };
  if (typeof window !== 'undefined') window.DawahxSections = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
