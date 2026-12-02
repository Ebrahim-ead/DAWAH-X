/* One renderer for «নিজের লেখা», used by the public reader (own-writing.js) and
 * the owner's editor preview (admin.js).
 *
 * The body of an article is plain text with a deliberately small markdown
 * subset: headings (# … ####), paragraphs, ordered and unordered lists,
 * block quotes, horizontal rules, **bold**, *italic*, `code` and
 * [label](https://…) links. Everything is built with DOM nodes and textContent;
 * this file never assigns innerHTML, so a text written in the editor can never
 * become markup or a script on a public page.
 */
(() => {
  'use strict';
  const LINK = /^https?:\/\/[^\s)]+$/i;

  function inline(text) {
    const frag = document.createDocumentFragment();
    const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      if (match.index > last) frag.appendChild(document.createTextNode(text.slice(last, match.index)));
      const token = match[0];
      if (token.startsWith('**')) {
        const strong = document.createElement('strong');
        strong.textContent = token.slice(2, -2);
        frag.appendChild(strong);
      } else if (token.startsWith('`')) {
        const code = document.createElement('code');
        code.textContent = token.slice(1, -1);
        frag.appendChild(code);
      } else if (token.startsWith('[')) {
        const cut = token.indexOf('](');
        const label = token.slice(1, cut);
        const href = token.slice(cut + 2, -1);
        if (!LINK.test(href)) {
          frag.appendChild(document.createTextNode(label));
        } else {
          const link = document.createElement('a');
          link.href = href;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          link.textContent = label;
          frag.appendChild(link);
        }
      } else {
        const em = document.createElement('em');
        em.textContent = token.slice(1, -1);
        frag.appendChild(em);
      }
      last = match.index + token.length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    return frag;
  }

  function renderBody(text, options) {
    const base = (options && options.headingBase) || 2;
    const frag = document.createDocumentFragment();
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    let paragraph = [];
    let list = null;
    let listOrdered = false;

    const flushParagraph = () => {
      if (!paragraph.length) return;
      const p = document.createElement('p');
      p.appendChild(inline(paragraph.join(' ')));
      frag.appendChild(p);
      paragraph = [];
    };
    const flushList = () => {
      if (list) frag.appendChild(list);
      list = null;
    };

    for (const raw of lines) {
      const line = raw.trimEnd();
      if (!line.trim()) {
        flushParagraph();
        flushList();
        continue;
      }
      const heading = /^(#{1,4})\s+(.*)$/.exec(line);
      const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
      const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
      const quote = /^>\s?(.*)$/.exec(line);
      if (heading) {
        flushParagraph();
        flushList();
        const level = Math.min(6, base + heading[1].length - 1);
        const h = document.createElement('h' + level);
        h.appendChild(inline(heading[2]));
        frag.appendChild(h);
      } else if (ordered || bullet) {
        flushParagraph();
        const wantOrdered = Boolean(ordered);
        if (!list || listOrdered !== wantOrdered) {
          flushList();
          list = document.createElement(wantOrdered ? 'ol' : 'ul');
          listOrdered = wantOrdered;
        }
        const item = document.createElement('li');
        item.appendChild(inline((ordered || bullet)[1]));
        list.appendChild(item);
      } else if (quote) {
        flushParagraph();
        flushList();
        const block = document.createElement('blockquote');
        const p = document.createElement('p');
        p.appendChild(inline(quote[1]));
        block.appendChild(p);
        frag.appendChild(block);
      } else if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
        flushParagraph();
        flushList();
        frag.appendChild(document.createElement('hr'));
      } else {
        flushList();
        paragraph.push(line.trim());
      }
    }
    flushParagraph();
    flushList();
    return frag;
  }

  // A short, plain-text summary for the card list, derived from the body when
  // the owner leaves the excerpt empty.
  function summarise(text, max) {
    const plain = String(text || '')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^>\s?/gm, '')
      .replace(/^\s*[-*]\s+/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    const limit = max || 160;
    return plain.length > limit ? plain.slice(0, limit - 1).trimEnd() + '…' : plain;
  }

  window.DawahxMarkdown = { renderBody, summarise, inline };
})();
