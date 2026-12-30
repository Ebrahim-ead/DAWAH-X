/* How much source text the answer engine is sent.
   The whole-site (A–Z) search can return far more text than the engines accept:
   a request that is too large is refused outright, and a refusal used to look
   exactly like «the AI is not working» with nothing to show for it. So the
   evidence is now bounded, and bounded honestly — an excerpt that does not fit
   keeps its number but is simply never sent, so the model cannot cite what it
   was not given, and the citation list still resolves [n] to the right source.
   Long Bengali passages are cut at a word boundary, because a quotation that
   runs past the cut can no longer be verified and the whole answer is rejected. */
const EVIDENCE_PER_ITEM = 4000;
/* The published book list is evidence as a whole: a catalogue cut in half does not
   say what the collection holds, and the assistant used to answer those questions
   from the complete list. So an inventory keeps its full text, prose gets trimmed,
   and the total stays finite so a request is never an unbounded send. */
const EVIDENCE_INVENTORY_ITEM = 60000;
const EVIDENCE_BUDGETS = [60000, 30000, 12000];
function trimExcerpt(text, limit) {
  const value = String(text || '');
  if (value.length <= limit) return value;
  /* Keep both ends and drop the middle. An article's footnotes — the hadith numbers
     that make a citation checkable — sit at its end, and a cut that only keeps the
     beginning throws exactly the part the reader would need to verify the answer.
     The gap is marked, so the model can see that text is missing rather than
     pretending the excerpt ran straight on. */
  const headCut = Math.floor(limit * 0.65), tailCut = Math.floor(limit * 0.3);
  const headAt = boundary(value, headCut, 'end');
  const tailAt = boundary(value, value.length - tailCut, 'start');
  return value.slice(0, headAt) + '\n…\n' + value.slice(tailAt);
}
function boundary(value, at, where) {
  const para = where === 'end' ? value.lastIndexOf('\n', at) : value.indexOf('\n', at);
  if (para > 0 && (where === 'end' ? para > at * 0.5 : para < at + 400)) return para;
  const space = where === 'end' ? value.lastIndexOf(' ', at) : value.indexOf(' ', at);
  return space > 0 ? space : at;
}
function evidenceBlock(refs, budget) {
  const lines = [];
  let used = 0;
  for (let i = 0; i < refs.length; i++) {
    const r = refs[i] || {};
    const cap = r.inventory ? EVIDENCE_INVENTORY_ITEM : EVIDENCE_PER_ITEM;
    const line = '[' + (i + 1) + '] ' + String(r.title || '').slice(0, 200) + '\n' + trimExcerpt(r.text, cap);
    if (used + line.length > budget) continue;
    used += line.length;
    lines.push(line);
  }
  return { block: lines.join('\n\n'), shown: lines.length, dropped: refs.length - lines.length, chars: used };
}


export { EVIDENCE_PER_ITEM, EVIDENCE_INVENTORY_ITEM, EVIDENCE_BUDGETS, trimExcerpt, evidenceBlock };
