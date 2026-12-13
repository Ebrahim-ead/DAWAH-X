'use strict';
/* Bengali has two spellings for the same letter: «য়» can be the single
   precomposed codepoint U+09DF, or U+09AF (ya) followed by U+09BC (nukta).
   They render identically and compare equal under NFC, but `String.includes`
   and `assert.match` compare raw codepoints — so a test written one way fails
   against code written the other way, with no visible difference in the diff.

   That bug has now broken CI four separate times (reader status text, books
   pagination, the legacy-collection notice, the Darimi source note). Fixing one
   literal at a time only moves the failure along, because the underlying
   problem is comparing un-normalised text at all.

   These helpers normalise first, so a Bengali assertion is about the words and
   never about how the editor happened to encode them. */
const nfc=s=>String(s==null?'':s).normalize('NFC');

/** True when `haystack` contains `needle`, regardless of codepoint spelling. */
const includes=nfc;
function has(haystack, needle) {
  return nfc(haystack).includes(nfc(needle));
}
/** Case-sensitive regex test against normalised text. */
function matches(text, re) {
  const flags = re.flags.includes('u') ? re.flags : re.flags + 'u';
  return new RegExp(re.source, flags).test(nfc(text));
}
/** assert.equal for Bengali strings. */
function same(a, b) {
  return nfc(a) === nfc(b);
}

module.exports = {nfc, has, matches, same, includes};
