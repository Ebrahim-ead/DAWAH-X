/* admin-find.js — one box that searches everything the owner looks after.
 *
 * The console keeps four lists in four places (comments, questions, submitted
 * writings, the owner's own articles) and each has its own filter. Finding one
 * reader's message meant knowing which list it started in. This module keeps an
 * index of whatever the dashboard already loaded and scores matches against it,
 * so «জাকারিয়া» comes back with a comment, a question and an article, each
 * labelled with the section it came from.
 *
 * Design rules it follows:
 *   · no request of its own — it searches the rows the page is already holding;
 *   · no markup from the data — every result is built with textContent;
 *   · Bengali is matched folded (কার/মাত্রা ignored for the score), so «জাকারিয়া»
 *     finds «জাকারিয়া» whether the yeh or the nukta was typed;
 *   · an empty box is not a search: the list below it is untouched.
 */
(() => {
  'use strict';
  if (window.DawahxFind) return;

  const SECTIONS = {
    comments: { label: 'মন্তব্য', fields: ['name', 'body', 'article'] },
    // The owner's private note is part of a question: «যে প্রশ্নে লিখেছিলাম সূত্র
    // লাগবে» is a way of finding it. It is indexed for search only — the note
    // itself is still shown on the card and nowhere else.
    questions: { label: 'প্রশ্ন', fields: ['name', 'question', 'answer', 'note'] },
    writings: { label: 'জমা লেখা', fields: ['name', 'title', 'body'] },
    own: { label: 'নিজের লেখা', fields: ['title', 'excerpt', 'body'] },
    // The site itself, from the index the page already loads: a text or a video the
    // owner wants to cite in an answer. These carry a link instead of an id.
    texts: { label: 'সাইটের লেখা', fields: ['title', 'kind'] },
    videos: { label: 'ভিডিও', fields: ['title', 'channel'] },
  };

  // What a Bengali reader types and what the text holds differ by these marks: a
  // search must not fail because one side has a hasanta the other does not.
  const fold = (value) => String(value || '')
    .replace(/[\u200b-\u200d\u00ad\ufeff]/g, '')
    // The precomposed ড় ঢ় য় are the same letters as base + nukta; both spellings
    // reach the same consonant here, or «জাকারিয়া» typed by a reader would miss
    // «জাকারিয়া» typed by the owner.
    .replace(/\u09dc/g, '\u09a1')
    .replace(/\u09dd/g, '\u09a2')
    .replace(/\u09df/g, '\u09af')
    .replace(/[\u0981-\u0983\u09bc-\u09cd\u09d7\u09e2\u09e3]/g, '')
    .replace(/[\u09e6-\u09ef]/g, (digit) => String(digit.charCodeAt(0) - 0x09e6))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  let index = [];

  /** Replace the searchable set. Called whenever a list arrives. */
  function load(rows) {
    index = [];
    for (const section of Object.keys(SECTIONS)) {
      const list = Array.isArray(rows && rows[section]) ? rows[section] : [];
      for (const row of list) {
        if (!row) continue;
        // A console row is identified by its id; a site row by its link. Anything
        // with neither could not be acted on, so it is not indexed.
        if (row.id == null && !row.href) continue;
        const fields = SECTIONS[section].fields;
        const haystack = fold(fields.map((field) => row[field]).filter(Boolean).join(' \u0001 '));
        if (!haystack) continue;
        // The name in its own field, so «জাকারিয়া হোসেন» is a reader, not a phrase
        // that happens to appear in a body — searching by name is the most common
        // search the owner makes, and two words of a name must both land on it.
        const name = section === 'comments' || section === 'questions' || section === 'writings'
          ? fold(row.name) : '';
        index.push({
          section,
          id: Number(row.id),
          title: String(row.title || row.question || row.name || row.body || '').slice(0, 90),
          body: String(row.body || row.question || row.answer || row.excerpt || '').slice(0, 160),
          at: Number(row.created_at || row.updated_at) || 0,
          status: String(row.status || ''),
          href: String(row.href || ''),
          name,
          haystack,
        });
      }
    }
    return index.length;
  }

  /**
   * Search the index. Words must all appear (AND), and a word that starts a
   * field scores higher than one buried inside it. Returns at most `limit` rows.
   */
  function search(query, limit) {
    const words = fold(query).split(' ').filter(Boolean);
    if (!words.length) return [];
    const scored = [];
    for (const entry of index) {
      let score = 0;
      let all = true;
      // A word found in the reader's name is worth more than one found in the
      // text: «জাকারিয়া» should bring his messages first, not every comment that
      // mentions him.
      const nameHit = entry.name && words.every((word) => entry.name.includes(word));
      for (const word of words) {
        const at = entry.haystack.indexOf(word);
        if (at < 0) { all = false; break; }
        score += at === 0 || entry.haystack[at - 1] === ' ' ? 3 : 1;
      }
      if (all && nameHit) score += 4;
      if (!all) continue;
      // Newer first when the words weigh the same: the owner looks for what just
      // arrived far more often than for something from last year.
      scored.push({ entry, score: score + Math.min(1, entry.at / 4e9) });
    }
    scored.sort((a, b) => b.score - a.score || b.entry.at - a.entry.at);
    return scored.slice(0, Math.max(1, Number(limit) || 20)).map((row) => row.entry);
  }

  window.DawahxFind = {
    load,
    search,
    get size() { return index.length; },
    fold,
    label: (section) => (SECTIONS[section] || {}).label || section,
  };
})();
