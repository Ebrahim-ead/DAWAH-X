#!/usr/bin/env node
/* DAWAH X — উৎস ও ক্রেডিট páginas.
   `scripture-credits.md` ও `islamic-books-credits.md` সাইটের শেলের ভেতরে
   সাজিয়ে দুটি আসল পাতা বানায়: `credits-scripture.html` ও
   `credits-books.html`. আগে লিংকগুলো সরাসরি `.md` ফাইলে যেত, তাই পাঠক সাইটের
   হেডার-ফুটার-থিম ছাড়া কাঁচা Markdown দেখত।

   চালান: node tools/build-credits-pages.cjs
   `.md` ফাইলই মূল — সেগুলো বদলে আবার এই স্ক্রিপ্ট চালালেই পাতা নতুন হয়।
   হেডার, ফুটার, থিম ও স্ক্রিপ্ট index.html/policy.html-এর শেল থেকেই নেওয়া হয়,
   তাই শেল বদলালে নতুন করে চালালে দুই পাতাও বদলায় (check-site এই দুটোকে
   সাধারণ পাতা হিসেবেই দেখে)। */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8');
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---------- a small, deliberately narrow Markdown reader ----------
   Only what the two credit files actually use: # headings, paragraphs,
   `>` quotes, |tables|, -, 1. lists, --- rules, **bold**, *italic*,
   `code` and [links](url). Anything else is shown as plain text, escaped,
   never injected as HTML — these files are documentation, not templates. */
function inline(text) {
  /* Code spans are pulled out FIRST and restored at the very end. The old order
     escaped the text, turned `` `&lt;strong&gt;` `` into a <code> element, and then
     ran the bold rule over the result — which matched the <strong> that had just
     been written and emitted a real bold tag where the credits meant to *show*
     the characters. The page then said «stray <strong>» in bold, with a stray
     </strong> loose in the markup. */
  const codeSpans = [];
  let out = escape(text).replace(/`([^`]+)`/g, (m, inner) => {
    codeSpans.push(inner);
    return '\u0000CODE' + (codeSpans.length - 1) + '\u0000';
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  /* Links, absolute and relative alike. The old pattern only accepted
     https://…, so [books-pdf-license.txt](books-pdf-license.txt) — a link to a
     file in this repo — was never turned into an anchor and printed as raw
     Markdown in the middle of a sentence. Whatever is emitted must stay inside
     this site: a link target can be https, a same-site path, or a mailto, and
     nothing else (no javascript:, no data:). */
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label, href) => {
    if (!/^(https?:\/\/|mailto:|\.{0,2}\/|[\w.-]+\.[a-z]{2,}(?:[?#]|$)|[\w.-]+\/[\w./-]*)/i.test(href) ||
        /^(javascript|data|file|vbscript):/i.test(href)) return m;
    const external = /^https?:\/\//i.test(href);
    return '<a href="' + href + '"' + (external ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + label + '</a>';
  });
  out = out.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  /* restore code spans last so nothing rewrites what is inside them */
  out = out.replace(/\u0000CODE(\d+)\u0000/g, (m, i) => '<code>' + codeSpans[Number(i)] + '</code>');
  return out;
}

function markdown(source) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const flushList = (tag, items) => {
    out.push(`<${tag}>` + items.map((item) => `<li>${inline(item)}</li>`).join('') + `</${tag}>`);
  };
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) { i++; continue; }

    // horizontal rule
    if (/^-{3,}$/.test(trimmed)) { out.push('<hr/>'); i++; continue; }

    // heading
    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      const level = Math.min(heading[1].length + 1, 6); // the page already has an <h1>
      out.push(`<h${level}>${inline(heading[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    // table: a |…| block whose second row is the --- separator
    if (/^\|/.test(trimmed) && /^\|[\s:|-]+\|?$/.test((lines[i + 1] || '').trim())) {
      const cells = (row) => row.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim());
      const body = [];
      i += 2;
      while (i < lines.length && /^\|/.test(lines[i].trim())) { body.push(cells(lines[i].trim())); i++; }
      out.push('<div class="credits-table"><table><tbody>'
        + body.map((row) => '<tr>' + row.map((cell, at) =>
          at === 0 ? `<th scope="row">${inline(cell)}</th>` : `<td>${inline(cell)}</td>`).join('') + '</tr>').join('')
        + '</tbody></table></div>');
      continue;
    }

    // blockquote (consecutive > lines, joined into one quote)
    if (/^>/.test(trimmed)) {
      const quoted = [];
      while (i < lines.length && /^>/.test(lines[i].trim())) {
        quoted.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      out.push('<blockquote>' + quoted.map((one) => `<p>${inline(one)}</p>`).join('') + '</blockquote>');
      continue;
    }

    // unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      flushList('ul', items);
      continue;
    }

    // ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      flushList('ol', items);
      continue;
    }

    // paragraph: consecutive plain lines
    const para = [];
    while (i < lines.length) {
      const next = lines[i].trim();
      if (!next || /^(#{1,6}\s|>|\||[-*]\s|\d+[.)]\s|-{3,}$)/.test(next)) break;
      para.push(next);
      i++;
    }
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return out.join('\n');
}

/* ---------- the shared shell, taken from policy.html ---------- */
const shell = read('policy.html');

function shellParts() {
  // everything up to <body …> plus the sprite/skip-link/header, and the footer/scripts tail
  const bodyAt = shell.indexOf('<body ');
  const mainAt = shell.indexOf('<main id="main-content">') + '<main id="main-content">'.length;
  const afterMain = shell.indexOf('</main>');
  const head = shell.slice(0, bodyAt);
  const top = shell.slice(bodyAt, mainAt);
  const tail = shell.slice(afterMain);           // </main><footer …>…scripts
  return { head, top, tail };
}

const PAGES = [
  {
    file: 'credits-scripture.html',
    source: 'scripture-credits.md',
    title: 'কুরআন ও হাদিসের ক্রেডিট — DAWAH X',
    heading: 'কুরআন ও হাদিসের ক্রেডিট',
    lead: 'কুরআন, তাফসীর, হাদিস ও মেটাডেটা—প্রতিটি পাঠ কোথা থেকে এসেছে, কোন সংস্করণে, আর কোন শর্তে; সবটুকু খোলাখুলি এখানে।',
    description: 'কুরআন, তাফসীর ও হাদিসের পাঠ, অনুবাদ, সংস্করণ, স্ন্যাপশট ও লাইসেন্স—সব এক পাতায়।',
    back: { href: 'quran.html', label: 'কুরআন পাতায় ফিরে যান' },
  },
  {
    file: 'credits-books.html',
    source: 'islamic-books-credits.md',
    title: 'বইয়ের উৎস ও সীমাবদ্ধতা — DAWAH X',
    heading: 'বইয়ের উৎস ও সীমাবদ্ধতা',
    lead: 'পাঠকের তাকে যেসব বই আছে, সেগুলো কোথা থেকে এসেছে আর কোনটা এই সাইটে সংরক্ষিত নয়—সব এখানে।',
    description: 'ইসলামিক বইয়ের উৎস (তাওহীদ লাইব্রেরী, ইসলামিক বই সমাহার, ইসলামহাউস) ও সীমাবদ্ধতা।',
    back: { href: 'islamic-books.html', label: 'বইয়ের তাকে ফিরে যান' },
  },
];

function page(meta, { head, top, tail }) {
  const body = markdown(read(meta.source));
  const url = 'https://ebrahim-ead.github.io/DAWAH-X/' + meta.file;
  let out = head
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(meta.title)}</title>`)
    .replace(/<link href="https:\/\/ebrahim-ead\.github\.io\/DAWAH-X\/[^"]+" rel="canonical"\/>/,
      `<link href="${url}" rel="canonical"/>`)
    .replace(/property="og:url" content="[^"]*"/, `property="og:url" content="${url}"`)
    .replace(/property="og:title" content="[^"]*"/, `property="og:title" content="${escape(meta.title)}"`)
    .replace(/property="og:description" content="[^"]*"/, `property="og:description" content="${escape(meta.description)}"`)
    .replace(/name="twitter:title" content="[^"]*"/, `name="twitter:title" content="${escape(meta.title)}"`)
    .replace(/name="twitter:description" content="[^"]*"/, `name="twitter:description" content="${escape(meta.description)}"`)
    .replace(/name="description" content="[^"]*"/, `name="description" content="${escape(meta.description)}"`);
  // the shared <noscript> shim is for pages that use reveals; reference text does not
  out = out.replace(/<noscript><style>\[data-reveal\][\s\S]*?<\/noscript>/, '');
  const chrome = top.replace('data-page="policy"', 'data-page="policy"');

  const main = `<section id="policy" style="padding-top:0"><div class="wrap">
<div class="title"><h1>${escape(meta.heading)}</h1><p>${escape(meta.lead)}</p></div>
<nav aria-label="এই পাতার অংশ" class="policy-jump"><a href="index.html">হোম</a><a href="policy.html">উৎস ও সংশোধন নীতি</a><a href="${meta.back.href}">${escape(meta.back.label)}</a></nav>
<div class="policy"><article class="pol credits">\n${body}\n</article></div>
</div></section>\n`;
  return out + chrome + main + '</main>' + tail.slice('</main>'.length);
}

const parts = shellParts();
for (const meta of PAGES) {
  const html = page(meta, parts);
  fs.writeFileSync(path.join(ROOT, meta.file), html);
  console.log(`${meta.file} লেখা হয়েছে — ${meta.source} থেকে`);
}
