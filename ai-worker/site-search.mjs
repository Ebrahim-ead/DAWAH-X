// Whole-site text search, server side. The browser's own index (search/, rel/)
// only reaches the first few thousand articles through client-supplied keys, so
// a question whose answer lives in one of the other twenty thousand texts used
// to be answered with "not found". This module matches the site's own inverted
// index and relation files, then reloads each candidate from texts/.
//
// Everything here is candidate discovery. A hit is not evidence of relevance,
// a count is not a verdict, and the returned text is the source's own body.
import {sourceText} from './source-fetch.mjs';
import {fold} from './topic-search.mjs';

const SITE = 'https://ebrahim-ead.github.io/DAWAH-X/';
const MAX_FETCHES = 40;
const TTL = 30 * 60 * 1000;
// Small caches only: a Workers isolate is shared by many requests.
let metaCache = null, keysCache = null, stopCache = null, titlesCache = null;
const shardCache = new Map(), relCache = new Map(), titleShardCache = new Map();

function remember(slot, map, file, value, mirrored) {
  if (slot === 'shard' || slot === 'rel' || slot === 'tshard') map.set(file, { value, mirrored, until: Date.now() + TTL });
}
async function cachedJSON(file, kind, mirrors, limit) {
  const map = kind === 'rel' ? relCache : kind === 'tshard' ? titleShardCache : shardCache;
  const single = kind === 'title' ? titlesCache : kind === 'meta' ? metaCache : null;
  const hit = single || map.get(file);
  if (hit && hit.until > Date.now()) { if (hit.mirrored) mirrors?.add(SITE + file); return hit.value; }
  const used = new Set();
  // A Worker has a hard limit on upstream requests per request. Whole-site search
  // must spend that budget on answers, not on index shards: once the per-request
  // budget is used up, stop reading more shards and let the caller report a
  // bounded (limited) result instead of failing the whole request with a bare
  // 503. The budget is generous enough for every fixed sample question.
  if (mirrors && typeof mirrors.fetches === 'number') {
    if (mirrors.fetches >= MAX_FETCHES) { const e = Error('Source budget exhausted'); e.code = 'budget'; throw e; }
    mirrors.fetches++;
  }
  const value = JSON.parse(await sourceText(SITE + file, limit || 2 * 1024 * 1024, used));
  const mirrored = used.has(SITE + file);
  if (mirrored) mirrors?.add(SITE + file);
  const entry = { value, mirrored, until: Date.now() + TTL };
  if (kind === 'title') titlesCache = entry;
  else if (kind === 'meta') metaCache = entry;
  else remember(kind, map, file, value, mirrored);
  return value;
}

// The site's fold (app.js `foldBn`) drops no letters and keeps word shapes that
// searchAlts/suffix tables were built for; the worker's fold rewrites more and
// would ask the index for tokens it does not contain. Keep the index keys as
// the site writes them.
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const FOLD_MAP = { 'ী': 'ি', 'ূ': 'ু', 'ঈ': 'ই', 'ঊ': 'উ', 'ছ': 'স', 'শ': 'স', 'ষ': 'স', 'য': 'জ', 'ণ': 'ন', 'ৎ': 'ত' };
export function siteFold(value) {
  return String(value ?? '').normalize('NFC').toLowerCase()
    .replace(/[০-৯]/g, d => String(BN_DIGITS.indexOf(d)))
    .replace(/[\u200b-\u200d\u00ad\ufeff\u0981]/g, '')
    .replace(/([\p{L}\p{M}])[‘’'ʼ](?=\p{L})/gu, '$1')
    .replace(/\u09af\u09bc/g, '\u09df').replace(/\u09a1\u09bc/g, '\u09dc').replace(/\u09a2\u09bc/g, '\u09dd')
    .replace(/([কত])\u09cd\u09ac/g, '$1')
    .replace(/[ীূঈঊছশষযণৎ]/g, c => FOLD_MAP[c]);
}
const PREFIX = t => { const a = [...t]; return a[1] === '\u09cd' ? a.slice(0, 5).join('') : a.slice(0, 3).join(''); };
function shardOf(token, count) {
  const p = PREFIX(token);
  let h = 0x811c9dc5;
  for (let i = 0; i < p.length; i++) { h ^= p.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) % count;
}
// Postings are a varint-delta base64 string, same encoding the site reads.
function decode(raw, max) {
  if (typeof raw !== 'string' || raw.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw Error('Invalid postings');
  const bytes = atob(raw), out = [];
  let value = 0, shift = 0, prev = -1;
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes.charCodeAt(i);
    value += (c & 127) * 2 ** shift;
    if (c & 128) { shift += 7; if (shift > 28) throw Error('Invalid postings'); }
    else {
      const id = prev + value;
      if (!Number.isSafeInteger(id) || id < 0 || id >= max || (out.length && id <= prev)) throw Error('Invalid postings');
      out.push(id); prev = id; value = 0; shift = 0;
    }
  }
  if (shift) throw Error('Invalid postings');
  return out;
}

// Bengali words the question may use for the same thing. Closed, small list;
// each pair is two spellings of one word in these sources, not a claim that two
// concepts are the same. Index keys are siteFold'ed on both sides.
const PAIRS = [
  ['নামাজ', 'সালাত', 'ছালাত'], ['রোজা', 'সিয়াম', 'সাওম', 'রোযা'], ['কুরআন', 'কোরআন', 'কুরান', 'কোরান'],
  ['হাদিস', 'হাদীস', 'হাদীছ'], ['অজু', 'ওজু', 'উজু', 'ওযু'], ['দোয়া', 'দোআ', 'দুআ', 'দুয়া'],
  ['বিয়ে', 'বিবাহ'], ['মসজিদ', 'মাসজিদ'], ['জুমা', 'জুম্মা', 'জুমআ'], ['কুরবানি', 'কোরবানি'],
  ['বিতর', 'বিতির', 'বেতের'], ['সেহরি', 'সাহরি', 'সাহারি'], ['রাকাত', 'রাকআত'], ['হজ', 'হজ্জ'],
  ['ওমরা', 'উমরা'], ['রাসুল', 'রসুল'], ['মুহাম্মদ', 'মুহাম্মাদ', 'মোহাম্মদ'], ['জান্নাত', 'জন্নত'],
  ['জাহান্নাম', 'জাহান্নম'], ['ফজিলত', 'ফযিলত', 'ফযীলত', 'মর্যাদা', 'গুরুত্ব', 'বৈশিষ্ট্য'], ['বিদআত', 'বেদাত'], ['ঈমান', 'ইমান'],
  ['গুনাহ', 'গুনাহ্', 'পাপ'], ['নফল', 'নফিল'], ['তাহাজ্জুদ', 'তাহাজুদ'], ['আকিকা', 'আকীকা', 'আক্বীকা'],
  ['জাকাত', 'যাকাত'], ['ফিতরা', 'ফিত্রা'], ['সুদ', 'সূদ', 'রিবা'], ['মদ', 'মাদক', 'মদ্যপান', 'অ্যালকোহল'],
  // Everyday words the visitor types but the sources publish in another form.
  // সদকা is the visitor's word; the corpus writes সাদাকা/ছাদাক্বা. গিবত is
  // indexed with গ as well, but the common গীবত spelling must reach it.
  ['সদকা', 'সাদাকা', 'ছাদাকা', 'ছাদাক্বা', 'দান', 'খয়রাত'], ['গিবত', 'গীবত'], ['কবর', 'কবরস্থান', 'মাজার'],
  ['শিরক', 'সিরক'], ['তাওবা', 'তওবা', 'তাওবাহ'], ['পর্দা', 'সতর', 'হিজাব', 'নিকাব'],
  ['তালাক', 'তালাক্ব'], ['মহর', 'মোহর'], ['ইদ্দত', 'ইদত'], ['মিরাস', 'উত্তরাধিকার', 'ওয়ারিশ'],
  ['ওয়াক্ত', 'ওক্ত', 'নামাজের সময়'], ['ফরজ', 'ফরয', 'ফরজসমূহ'], ['সুন্নত', 'সুন্নাহ', 'সুন্নৎ'],
  ['মাকরুহ', 'মকরুহ'], ['নাজায়েজ', 'নাজায়েয', 'হারাম'], ['জায়েজ', 'জায়েয', 'বৈধ', 'হালাল'],
  ['গোসল', 'গুসুল'], ['অন্ত্যেষ্টিক্রিয়া', 'জানাজা', 'জানাযা'], ['যাবতীয়', 'সব'],
  ['আকীদা', 'আক্বীদা'], ['তাওহীদ', 'তৌহিদ'], ['শাফায়াত', 'শুফাআ'],
];
const SYNONYMS = new Map();
for (const group of PAIRS) {
  const forms = [...new Set(group.map(siteFold))];
  for (const form of forms) SYNONYMS.set(form, forms);
}
// Bengali spelling in these sources is not standardised: the same published
// word appears as নামায/নামাজ, সূদ/সুদ, ঈমান/ইমান, নূহ/নুহ. The site's own fold
// keeps those distinctions, so ask the index with the ordinary spelling too.
// This only widens lookup; nothing is masked in the text the model reads.
const ORTHOGRAPHY = [
  [/য(?=\p{L})/gu, 'জ'], [/\u09df/g, 'য়'], [/\u09dc/g, 'ড়'], [/\u09dd/g, 'ঢ়'],
  [/ী/g, 'ি'], [/ূ/g, 'ু'], [/ি\u09df/g, 'ি'], [/ছ/g, 'স'],
];
function normalizeBengali(word) {
  let out = String(word);
  for (const [from, to] of ORTHOGRAPHY) out = out.replace(from, to);
  return out.normalize('NFC');
}
// One code-point substitution, insertion or deletion in the middle of a word.
// A single hit is a candidate spelling, never a verdict. Words shorter than four
// letters are left alone: two short words one edit apart are usually different
// words, and two missing letters are not guessed at.
// Spelling differences the sources themselves are inconsistent about are not
// charged as edits: a doubled consonant (হজ্জ/হজ, তাহাজ্জুদ/তাহাজুদ) and an
// incomplete or absent য় (ওয়াক্ত/ওাক্ত/ওকত).
const undouble = w => String(w).replace(/([\u0995-\u09b9])\u09cd\1/g, '$1');
const dropYa = w => String(w).replace(/\u09df/g, '').replace(/\u09af/g, '').replace(/\u09bc/g, '');
// One edit in the middle of a word. Four letters or more, same first letter, and
// at most one insertion or deletion, so a short everyday word is never turned
// into a different one. Prefixes are compared after those two equivalences.
export function typoDistance(a, b) {
  const one = (x, y) => {
    const p = [...x], q = [...y];
    if (p.length < 4 || q.length < 4 || p.length > 24 || q.length > 24) return Infinity;
    if (p[0] !== q[0] || Math.abs(p.length - q.length) > 1) return Infinity;
    let i = 0, j = 0, edits = 0;
    while (i < p.length && j < q.length) {
      if (p[i] === q[j]) { i++; j++; continue; }
      if (++edits > 1) return Infinity;
      if (p.length === q.length && p[i] === q[j + 1] && p[i + 1] === q[j]) { i += 2; j += 2; }
      else if (p.length > q.length) i++;
      else if (p.length < q.length) j++;
      else { i++; j++; }
    }
    return edits + (p.length - i) + (q.length - j);
  };
  let best = Infinity;
  for (const [x, y] of [[a, b], [undouble(a), undouble(b)], [dropYa(a), dropYa(b)]]) best = Math.min(best, one(x, y));
  return best;
}
// The site's index folds য into জ, which is right for finding a word and wrong
// for judging one: সূরা যুমার and জুম‘আর are different words that the index
// cannot tell apart. When choosing between candidates, presence is re-checked
// with a fold that keeps that pair apart.
const STRICT_MAP = { 'ী': 'ি', 'ূ': 'ু', 'ঈ': 'ই', 'ঊ': 'উ', 'ছ': 'স', 'শ': 'স', 'ষ': 'স', 'ণ': 'ন', 'ৎ': 'ত' };
function strictFold(value) {
  return String(value ?? '').normalize('NFC').toLowerCase()
    .replace(/[০-৯]/g, d => String(BN_DIGITS.indexOf(d)))
    .replace(/[\u200b-\u200d\u00ad\ufeff\u0981]/g, '')
    .replace(/([\p{L}\p{M}])[‘’'ʼ](?=\p{L})/gu, '$1')
    .replace(/\u09af\u09bc/g, '\u09df').replace(/\u09a1\u09bc/g, '\u09dc').replace(/\u09a2\u09bc/g, '\u09dd')
    .replace(/([কত])\u09cd\u09ac/g, '$1')
    .replace(/[ীূঈঊছশষণৎ]/g, c => STRICT_MAP[c]);
}
// A group is present when the word the visitor typed is in the text, or when
// any spelling of it the index accepts is. The first half is what keeps the
// index's য/জ merge from confirming a word the source never wrote (সূরা যুমার
// is not জুম‘আর); the second keeps a source that spells the word its own way
// (ফযীলত for ফজিলত) from losing a match it has earned.
const formsPresent = (text, forms) => {
  if (!text) return false;
  if (typeof forms.typed === 'string' && forms.typed && text.includes(forms.typed)) return true;
  return forms.some(form => text.includes(strictFold(form)));
};

// The site's fold is not the worker's; ask the index with both so a word that
// differs by শ/স or য/জ is found either way.
function variants(token) {
  const normalized = normalizeBengali(token);
  const forms = new Set([token, siteFold(token), fold(token), normalized, siteFold(normalized), fold(normalized)]);
  const extra = [...forms];
  for (const form of extra) for (const synonym of SYNONYMS.get(form) || []) forms.add(synonym);
  // The sources write the Arabic hamza as ‘, ’ or ʼ inside a word (জুম‘আর,
  // রাসূলুল্লাহ) and the index splits the word at that mark. The visitor writes
  // জুমার, which folds to জুমার; the source's জুম‘আর folds to জুমআর. The hamza's
  // own vowel is the only difference, so every word is also asked with আ and া
  // swapped, and with the mark kept or removed. Lookup only widens: the text the
  // model reads and the question the visitor sees are untouched.
  for (const form of [...forms]) {
    const joined = String(form).replace(/[‘’'ʼ`´]/g, '');
    if (joined !== form) forms.add(joined);
    for (const variant of [joined, form]) {
      const withVowel = variant.replace(/া/g, 'আ'), withoutVowel = variant.replace(/আ/g, 'া');
      if (withVowel !== variant) forms.add(withVowel);
      if (withoutVowel !== variant) forms.add(withoutVowel);
    }
    const split = String(form).replace(/[‘’'ʼ`´]/g, ' ');
    for (const piece of split.split(/\s+/)) if ([...piece].length >= 3) forms.add(piece);
  }
  // The index tokenizes whole words, so a case ending is a different key. Every
  // form — the word typed and each synonym it reached — is asked both whole and
  // stemmed: হজের finds হজ, and the হজ্জ synonym must also offer হজ্জের, which
  // is the spelling the sources actually publish (হজ্জ ফরজ হয়).
  for (const form of [...forms]) {
    const stem = form.replace(/(?:গুলোকে|গুলোর|গুলোতে|গুলো|গুলি|দেরকে|দের|টির|টিকে|টি|টা|কে|তে|ের|রা|েরা|ে|র)$/u, '');
    if ([...stem].length >= 3 && stem !== form) forms.add(stem);
  }
  return [...forms].filter(x => [...x].length >= 2 && [...x].length <= 60);
}

// English/Bengali everyday words a visitor may type instead of the site's own
// terminology. Only used to widen candidate discovery; the question itself is
// unchanged for the model and in the reply.
const ENGLISH = {
  marriage: 'বিবাহ', marry: 'বিবাহ', wedding: 'বিবাহ', prayer: 'সালাত', namaz: 'নামাজ', fasting: 'রোজা',
  fast: 'রোজা', charity: 'দান', zakat: 'জাকাত', hajj: 'হজ', umrah: 'উমরা', alcohol: 'মদ', wine: 'মদ',
  interest: 'সুদ', usury: 'সুদ', music: 'সংগীত', divorce: 'তালাক', wife: 'স্ত্রী', husband: 'স্বামী',
  parents: 'পিতা-মাতা', mother: 'মা', father: 'বাবা', child: 'সন্তান', children: 'সন্তান', death: 'মৃত্যু',
  grave: 'কবর', hell: 'জাহান্নাম', paradise: 'জান্নাত', sin: 'গুনাহ', repentance: 'তাওবা', forgive: 'ক্ষমা',
  patience: 'ধৈর্য', truth: 'সত্য', lie: 'মিথ্যা', justice: 'ইনসাফ', knowledge: 'জ্ঞান', teacher: 'শিক্ষক',
};
export function widen(query) {
  const words = String(query || '').match(/[A-Za-z]+/g) || [];
  return [...new Set(words.map(w => ENGLISH[w.toLowerCase()]).filter(Boolean))];
}

// Collect the title postings of every asked form. The return value is the raw
// evidence, not a pre-computed score: which titles carry which asked form (and
// how strongly), and which forms the index has seen at all. Rarity, grouping
// and the combination with the body index happen in the scoring block below,
// where the whole question is visible.
async function titleHits(tokens, mirrors, meta, titles) {
  const count = titles.shards, lists = [];
  const shardIds = [...new Set(tokens.map(t => shardOf(t, count)))];
  for (let i = 0; i < shardIds.length; i += 4) {
    const batch = shardIds.slice(i, i + 4);
    const parts = await Promise.allSettled(batch.map(n => cachedJSON('search/t' + String(n).padStart(2, '0') + '.json', 'tshard', mirrors, 2 * 1024 * 1024)));
    parts.forEach((part, j) => { if (part.status === 'fulfilled') lists.push([batch[j], part.value]); });
    if (parts.some(p => p.status === 'rejected')) return { failed: true, seen: new Set(), exact: new Set(), perForm: new Map() };
  }
  const byShard = new Map(lists), seen = new Set(), exacts = new Set();
  const ids = raw => {
    if (typeof raw !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw Error('Invalid title postings');
    return decode(raw, meta.n);
  };
  // form → {id: points}. A form is credited once per title however many title
  // words it reaches, so a word spelled two ways does not count twice.
  const perForm = new Map();
  for (const token of tokens) {
    const data = byShard.get(shardOf(token, count));
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    let list = null;
    // A title that begins with the word the visitor wrote is the strongest
    // sign the article is about it; a longer word that merely starts with the
    // same letters (সুদ → সুদৃশ্য) is weaker, so it counts less.
    const exact = Object.hasOwn(data, token) ? ids(data[token]) : null;
    if (exact) {
      seen.add(token); exacts.add(token);
      list = new Map();
      for (const id of exact) list.set(id, 6);
      perForm.set(token, list);
    }
    if ([...token].length >= 3) for (const key in data) {
      if (key === token || !key.startsWith(token)) continue;
      // A case ending on the same stem is the same word (যাকাতের/যাকাত); any
      // other continuation is a different word that merely shares a prefix.
      const sameWord = /(?:গুলোকে|গুলোর|গুলোতে|গুলো|গুলি|দেরকে|দের|টির|টিকে|টি|টা|কে|তে|ের|রা|েরা)$/u.test(key);
      seen.add(token);
      list = list || new Map();
      const weigh = sameWord ? 4 : 1;
      for (const id of ids(data[key])) list.set(id, Math.max(list.get(id) || 0, weigh));
      perForm.set(token, list);
    }
  }
  return { failed: false, seen, exact: exacts, perForm };
}

// The site publishes its own spelling vocabulary with a hash of the index it was
// built from; refuse it when the hash does not match, so a stale word list can
// never suggest a word this index does not contain.
let typoCache = null;
async function typoVocabulary(mirrors, meta, titles) {
  if (typoCache && typoCache.until > Date.now()) return typoCache.value;
  const used = new Set();
  const data = JSON.parse(await sourceText(SITE + 'search/typo-vocab.json', 2 * 1024 * 1024, used));
  if (used.has(SITE + 'search/typo-vocab.json')) mirrors?.add(SITE + 'search/typo-vocab.json');
  if (data?.v !== 1 || data.n !== meta.n || typeof data.hash !== 'string' || data.hash !== titles.typoHash || !Array.isArray(data.words) || data.words.length > 60000) throw Error('Invalid spelling index');
  const value = data.words.filter(w => typeof w === 'string' && [...w].length >= 4 && [...w].length <= 24 && /^[\u0980-\u09ff]+$/u.test(w));
  typoCache = { value, until: Date.now() + TTL };
  return value;
}

// Body index (search/NNN.json): word → article ids, for answers whose wording is
// in the body while the title says something else.
// How many subject words of one question are searched, and how many index files
// that may cost. Ten was the original ceiling: an eleventh word was never looked
// up, so an article that answered the question through that word alone was out of
// reach, and a long question was reported as unanswered. The ceiling now sits with
// the files it can afford — every group costs about one index file, and the request
// still has to leave room for the article texts it fetches afterwards.
const MAX_QUESTION_GROUPS = 16;
// How many index files one question may read. The Worker has a hard limit on
// upstream requests per invocation, and the answer texts still need their share.
const MAX_BODY_SHARDS = 24;
/* Reading the index is the part of one request that may be cut short: the articles
   found still have to be read, and the other source files still have to be asked.
   Without a reserve a long question spent every upstream request on index shards and
   then reached no article text at all — many files searched, nothing to show. */
const TEXT_FETCH_RESERVE = 12;

async function bodyHits(groups, mirrors, meta) {
  const tokens = [...new Set(groups.flat())];
  const count = meta.shards, shardIds = [...new Set(tokens.map(t => shardOf(t, count)))];
  /* Each asked word hashes into exactly one body-index file, and that one file
     holds every article carrying the word — so reading it searches the word
     completely. A long question, though, can name more files than one request may
     read. The old behaviour was to read none of them and report a bounded search:
     a reader who wrote a full sentence got «the site holds no answer» while the
     answers sat in the very files that were skipped. Now the files that carry the
     subject are read first. A word counted in more than one spelling group is the
     word the question is really about, and a longer word carries more meaning than
     the everyday verb beside it, so both raise a file's claim on the budget. */
  const groupCount = new Map();
  for (const forms of groups) for (const token of new Set(forms)) groupCount.set(token, (groupCount.get(token) || 0) + 1);
  const claims = new Map();
  for (const token of tokens) {
    const shard = shardOf(token, count);
    const claim = claims.get(shard) || { shard, strength: 0 };
    claim.strength += (groupCount.get(token) || 0) * 10 + [...token].length;
    claims.set(shard, claim);
  }
  const spent = mirrors && typeof mirrors.fetches === 'number' ? mirrors.fetches : 0;
  const room = Math.max(4, Math.min(MAX_BODY_SHARDS, MAX_FETCHES - spent - TEXT_FETCH_RESERVE));
  const wanted = [...claims.values()].sort((a, b) => b.strength - a.strength || a.shard - b.shard)
    .slice(0, room).map(claim => claim.shard);
  const byShard = new Map();
  for (let i = 0; i < wanted.length; i += 3) {
    const batch = wanted.slice(i, i + 3);
    const parts = await Promise.allSettled(batch.map(n => cachedJSON('search/' + String(n).padStart(3, '0') + '.json', 'shard', mirrors, 4 * 1024 * 1024)));
    parts.forEach((part, j) => {
      if (part.status !== 'fulfilled' || !part.value || typeof part.value !== 'object' || Array.isArray(part.value)) return;
      byShard.set(batch[j], part.value);
    });
  }
  const hits = new Map(), seen = new Set(), perForm = new Map();
  for (const token of tokens) {
    const data = byShard.get(shardOf(token, count));
    if (!data) continue;
    const exact = Object.hasOwn(data, token) ? data[token] : null;
    if (!exact) continue;
    seen.add(token);
    const ids = decode(exact, meta.n);
    perForm.set(token, ids);
    for (const id of ids) hits.set(id, (hits.get(id) || 0) + 1);
  }
  return { failed: false, hits, seen, perForm, limited: byShard.size !== shardIds.length };
}

function sideOf(titles, id) {
  const bits = titles.side;
  if (typeof bits !== 'string') return 'f';
  const code = bits.charCodeAt(id >> 3);
  return Number.isNaN(code) ? 'f' : (code >> (id & 7)) & 1 ? 'f' : 'q';
}
function keyOf(keys, id) { return keys.substr(id * 14, 14); }

async function relations(keysList, mirrors) {
  const files = [...new Set(keysList.map(k => k.slice(-2)))], out = new Map();
  for (let i = 0; i < files.length; i += 3) {
    const batch = files.slice(i, i + 3);
    const parts = await Promise.allSettled(batch.map(f => cachedJSON('rel/' + f + '.json', 'rel', mirrors, 2 * 1024 * 1024)));
    parts.forEach((part, j) => {
      if (part.status !== 'fulfilled' || !part.value || typeof part.value !== 'object') return;
      for (const key in part.value) out.set(key, part.value[key]);
    });
  }
  return out;
}

// Ranking is deliberately simple and explainable: a title that carries the
// question's rare words outranks one that only repeats its everyday words, then
// a higher title score, then many question words present. It orders candidates
// only; the worker still reloads each article and the model decides relevance.
export function rank(candidates, wanted) {
  const num = (value, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
  return [...candidates].sort((a, b) => num(b.score) - num(a.score) || num(b.titleScore) - num(a.titleScore) || num(b.groups) - num(a.groups) || String(a.key || '').localeCompare(String(b.key || ''))).slice(0, wanted);
}

export async function siteSearch(query, mirrors, options = {}) {
  try { return await search(query, mirrors, options) }
  catch (error) {
    // Every caller is a best-effort widening of an answer that already has its
    // own sources, so a broken index is reported as "not available", never as a
    // failure that discards a good answer or hides the other results.
    const code = typeof error?.code === 'string' ? error.code : '';
    console.warn('assistant-source corpus unavailable', /^(?:network|timeout|http-\d+|size|empty|stream|redirect)$/.test(code) ? code : 'invalid');
    return { items: [], failed: false, unavailable: true, limited: false };
  }
}
async function search(query, mirrors, options = {}) {
  const limit = Number.isInteger(options.limit) ? Math.min(Math.max(options.limit, 1), 8) : 4;
  const raw = String(query || '');
  // The visitor's own words, and the index fold of them. The index is asked
  // with the folded form, but a published title is checked against the words
  // the visitor wrote, because the index fold joins spellings the reader keeps
  // apart (যাকাত/জাকাত, যুমার/জুম‘আর) and would confirm a word the title does
  // not really contain.
  const askedWords = (String(raw).normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [])
    .map(w => w.replace(/[০-৯]/g, d => String(BN_DIGITS.indexOf(d))))
    .filter(w => [...w].length >= 2 && [...w].length <= 40);
  const words = (siteFold(raw).match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter(w => [...w].length >= 2 && [...w].length <= 40);
  if (!words.length) return { items: [], failed: false, limited: true };
  const meta = await cachedJSON('search/meta.json', 'meta', mirrors, 256 * 1024);
  const titles = await cachedJSON('search/titles.json', 'title', mirrors, 256 * 1024);
  if (!meta || meta.v !== 1 || !Number.isInteger(meta.n) || meta.n < 1 || meta.n > 200000 || !Number.isInteger(meta.shards) || meta.shards < 1 || meta.shards > 2048) throw Error('Invalid search metadata');
  if (!Array.isArray(meta.stop)) throw Error('Invalid search metadata');
  if (!titles || titles.v !== 1 || titles.n !== meta.n || !Number.isInteger(titles.shards) || titles.shards < 1 || titles.shards > 512 || typeof titles.side !== 'string') throw Error('Invalid title index');
  let keys;
  if (keysCache && keysCache.until > Date.now()) keys = keysCache.value;
  else {
    const used = new Set();
    keys = await sourceText(SITE + 'search/keys.txt', 4 * 1024 * 1024, used);
    keysCache = { value: keys, until: Date.now() + TTL, mirrored: used.has(SITE + 'search/keys.txt') };
    if (keysCache.mirrored) mirrors?.add(SITE + 'search/keys.txt');
  }
  if (typeof keys !== 'string' || keys.length !== meta.n * 14) throw Error('Invalid search keys');
  const stop = new Set(meta.stop.map(x => siteFold(String(x))));

  // Question words that carry no subject are not searched, but the whole
  // question still goes to the model unchanged.
  const groups = [];
  for (const word of words) {
    const forms = variants(word).filter(form => !stop.has(form));
    if (!forms.length) continue;
    if (groups.some(g => g.some(f => forms.includes(f)))) continue;
    // Remember the word as typed: a spelling variant is a different spelling of
    // the same word, so it must never be reported as a correction.
    forms.asked = word;
    // The form the visitor typed, folded the strict way. Lookup still uses
    // every variant; only the judgement of "is this word really in the title"
    // uses this, so the index's য/জ merge cannot manufacture a match.
    const typed = askedWords.find(w => variants(w).some(f => forms.includes(f)));
    forms.typed = strictFold(typed || word);
    groups.push(forms);
    if (groups.length === MAX_QUESTION_GROUPS) break;
  }
  for (const extra of widen(raw)) {
    const forms = variants(extra).filter(form => !stop.has(form));
    if (forms.length && !groups.some(g => g.some(f => forms.includes(f)))) groups.push(forms);
  }
  if (!groups.length) return { items: [], failed: false, limited: true };

  // A word the index has never seen is usually a misspelling. Before widening,
  // try the nearest word from the site's own vocabulary and search that too —
  // recorded as a suggestion, never silently presented as what was asked.
  let correction = null;
  const expanded = [...new Set(groups.flat())];
  const titled = await titleHits(expanded, mirrors, meta, titles);
  if (titled.failed) return { items: [], failed: true, limited: false };
  // A word whose very first index key is unknown is untrusted. Comparing only
  // exact keys (not word-beginning matches) keeps a real word like নামাজ from
  // being "corrected", while a misspelling still reaches its real spelling.
  // The word the visitor actually wrote counts as known when any of its forms is:
  // a spelling variant is a different way to write the same word, not a typo.
  // Orthographic variants are asked of the index first (see variants), so the
  // words compared for a misspelling are the site's own spelled forms; asking
  // with a spelling the index does not contain would flag every correct word.
  // A word is unknown when neither the form the visitor typed nor any of its
  // accepted spellings is in the index. Checking only the typed form would flag
  // every ordinary word whose spelling variant is the one the site publishes.
  const absent = groups.filter(g => !g.some(f => titled.seen.has(f)));
  if (absent.length === 1) {
    const candidate = groups.find(g => g === absent[0]).asked;
    if (candidate) {
      const words = await typoVocabulary(mirrors, meta, titles);
      // Exactly one distinct word may be one edit away. Two equally close words
      // mean the spelling is ambiguous, so nothing is suggested.
      const close = new Set();
      for (const word of words) if (typoDistance(candidate, word) === 1) close.add(word);
      const best = close.size === 1 ? [...close][0] : null;
      if (best) {
        correction = { from: candidate, to: best };
        for (const form of variants(best)) if (!stop.has(form)) { groups.push([form]); expanded.push(form); }
      }
    }
  }
  let title = titled;
  if (correction) {
    title = await titleHits(expanded, mirrors, meta, titles);
    if (title.failed) return { items: [], failed: true, limited: false };
  }
  const body = await bodyHits(groups, mirrors, meta);
  // Every asked word is worth its rarity: the logarithm of how many documents
  // the index holds per document that carries it. A word the title index never
  // saw — the everyday verbs and question words that fill these titles — is
  // worth nothing, which is what stops «দেওয়া যাবে» from choosing the article.
  // When the title index has no entry at all, the body posting width stands in.
  const weightOf = (forms, perForm) => {
    let best = 0;
    for (const form of forms) {
      const list = perForm.get(form);
      const size = list ? list.size : 0;
      if (size > 0) best = Math.max(best, Math.log(1 + meta.n / size));
    }
    return best;
  };
  const weights = groups.map(forms => weightOf(forms, title.perForm) || weightOf(forms, body.perForm));
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  // Presence is counted per group, not per form: a title that spells the word
  // two ways is not twice as relevant, and a group is credited once. Title
  // evidence is the article's own statement of what it is about; body evidence
  // says it at least discusses the subject somewhere.
  const rows = new Map();
  // Title and body presence are counted separately: an article whose title is
  // on the subject but whose body index misses a spelling still earned the
  // title credit, and vice versa.
  const add = (id, g, field, points) => {
    if (!weights[g]) return;
    let row = rows.get(id);
    if (!row) { row = { id, titleScore: 0, coverage: 0, bodyCoverage: 0, groups: 0, body: 0, inTitle: new Set(), inBody: new Set() }; rows.set(id, row); }
    if (field === 'title') row.titleScore += points || 0;
    const seen = field === 'title' ? row.inTitle : row.inBody;
    if (seen.has(g)) return;
    seen.add(g);
    row.groups = row.inTitle.size + row.inBody.size;
    if (field === 'title') row.coverage += weights[g];
    else row.bodyCoverage += weights[g];
  };
  for (let g = 0; g < groups.length; g++) {
    for (const form of groups[g]) {
      const list = title.perForm.get(form);
      if (list) for (const [id, points] of list) add(id, g, 'title', points);
    }
  }
  for (let g = 0; g < groups.length; g++) {
    for (const form of groups[g]) for (const id of body.perForm.get(form) || []) add(id, g, 'body', 0);
  }
  for (const [id, row] of rows) row.body = body.hits.get(id) || 0;
  for (const row of rows.values()) {
    // How many asked words the article carries anywhere, for the final gate.
    row.groups = new Set([...row.inTitle, ...row.inBody]).size;
    delete row.inTitle; delete row.inBody;
  }
  // A title is the strongest statement of what an article is about, so title
  // coverage weighs four times as much as body coverage. The remaining points
  // break ties inside a coverage band.
  const scored = [...rows.values()].map(row => {
    const cover = totalWeight ? row.coverage / totalWeight : 0;
    const bodyCover = totalWeight ? row.bodyCoverage / totalWeight : 0;
    return { ...row, cover, score: cover * 4 + bodyCover + Math.min(row.titleScore, 40) / 100 };
  }).sort((a, b) => b.score - a.score || b.body - a.body || a.id - b.id);
  // The index credits a title word through its own spelling-only match, which
  // joins homographs readers keep apart (যুমার/জুম‘আর, সুদ/সুদৃশ্য). So the best
  // candidates are looked at by their published title and category, and credit
  // is recomputed from what those really say. A candidate that neither text
  // confirms keeps no credit, so a shallow index coincedence cannot outrank an
  // article that states the subject.
  const probes = scored.slice(0, 24);
  const probeRel = await relations(probes.map(row => keyOf(keys, row.id)), mirrors);
  for (const row of probes) {
    const record = probeRel.get(keyOf(keys, row.id));
    const title = Array.isArray(record) ? strictFold(record[0] || '') : '';
    const category = Array.isArray(record) ? strictFold(record[1] || '') : '';
    let titleCoverage = 0, bodyCoverage = 0, titleGroups = 0, bodyGroups = 0;
    for (let g = 0; g < groups.length; g++) {
      if (!weights[g]) continue;
      if (formsPresent(title, groups[g])) { titleCoverage += weights[g]; titleGroups += 1; }
      else if (formsPresent(category, groups[g])) { bodyCoverage += weights[g]; bodyGroups += 1; }
    }
    row.realCoverage = titleCoverage;
    row.realBodyCoverage = bodyCoverage;
    row.realGroups = titleGroups;
    row.realBodyGroups = bodyGroups;
  }
  // Confirmed title coverage weighs four times as much as confirmed category
  // coverage; the index score only separates candidates that confirm the same
  // amount. This is the order the returned articles are chosen in.
  // Breadth matters as much as weight. The size of one word's inverse document
  // frequency says nothing about whether the article answers the question, so
  // the weight is multiplied by the share of the question's own words the text
  // really carries. Without that factor a single rare but incidental word
  // («হজের …») outranks an article that has both the subject and the question's
  // intent («ফিতরার পরিমাণ কতটুকু?»).
  const breadth = groups.filter((_, g) => weights[g]).length || 1;
  const reordered = probes.map(row => {
    const cover = totalWeight ? (row.realCoverage || 0) / totalWeight : 0;
    const bodyCover = totalWeight ? (row.realBodyCoverage || 0) / totalWeight : 0;
    return {
      ...row,
      key: row.key || keyOf(keys, row.id),
      rankScore: cover * (row.realGroups || 0) / breadth * 4
        + bodyCover * (row.realBodyGroups || 0) / breadth
        + Math.min(row.titleScore, 40) / 100,
    };
  }).sort((a, b) => b.rankScore - a.rankScore || b.body - a.body || a.id - b.id);
  const picked = rank(reordered, 20);
  const groupShape = groups.map(g => new Set(g));
  const rel = new Map();
  for (const row of picked) { const record = probeRel.get(row.key); if (record) rel.set(row.key, record); }
  // Ties are common: many published questions are "about" the same two words.
  // When two candidates carry the same share of the question, the shorter title
  // is the more focused answer — a title that is nearly the question itself
  // beats one that mentions both words in passing among twenty others.
  const focus = new Map();
  for (const row of picked) {
    const record = rel.get(row.key);
    const title = Array.isArray(record) ? String(record[0] || '') : '';
    if (!title.trim()) continue;
    // Strict fold: the index merges য and জ, which would let সূরা যুমার pose
    // as জুম‘আর. A focused title says the word really.
    const folded = strictFold(title);
    const present = groups.filter(g => formsPresent(folded, g)).length;
    const length = Math.max(1, (folded.match(/[\p{L}\p{M}\p{N}]+/gu) || []).length);
    focus.set(row.key, (present / length) * Math.min(1, present / Math.max(1, groupShape.length)));
  }
  // Focus only breaks a real tie. Coverage — how much of the question's own
  // weight the article actually carries — is the stronger statement, so a short
  // title that shares three filler words can never jump over an article that
  // carries the subject itself.
  const coverOf = row => ((row.realCoverage || 0) + (row.realBodyCoverage || 0)) / (totalWeight || 1);
  picked.sort((a, b) => coverOf(b) - coverOf(a) || (focus.get(b.key) || 0) - (focus.get(a.key) || 0) || b.score - a.score || a.key.localeCompare(b.key));
  const items = [];
  for (const row of picked) {
    const record = rel.get(row.key);
    if (!Array.isArray(record) || typeof record[0] !== 'string' || !record[0].trim()) continue;
    const titleText = String(record[0] || ''), categoryText = String(record[1] || '');
    const matched = groups.filter(g => formsPresent(titleText, g) || formsPresent(categoryText, g)).length;
    // The old safeguard — two asked words visible in the title or category —
    // stays for the ordinary case. A candidate that carries most of the
    // question's weight in its title needs no second word in the category:
    // «জুমার ফজিলত» must reach the জুমআ article whose source calls the virtue
    // মর্যাদা. Everyday words carry no weight, so they never open this door.
    // A word-for-word confirmed match on the question's rare words is the bar;
    // the old two-word rule still covers the cases where the source says the
    // same thing in another word (ফজিলত written মর্যাদা).
    const confirmed = (row.realCoverage || 0) > 0 || (row.realBodyCoverage || 0) >= (totalWeight || 1) * 0.6;
    if (!confirmed && matched < Math.min(groupShape.length, 2)) continue;
    items.push({ key: row.key, side: sideOf(titles, row.id), title: record[0].slice(0, 250), category: typeof record[1] === 'string' ? record[1].slice(0, 120) : '', matched, titleScore: row.titleScore, coverage: Math.round(row.cover * 100) / 100 });
    if (items.length === limit) break;
  }
  return { items, failed: false, limited: body.limited === true || groups.length >= MAX_QUESTION_GROUPS, ...(correction ? { correction } : {}) };
}

// Reload one article from texts/ so the model gets the published body, not a
// possibly edited index. Returns null when the record is missing or unusable.
export async function siteArticle(key, mirrors) {
  if (typeof key !== 'string' || !/^[a-f0-9]{14}$/.test(key)) return null;
  const used = new Set();
  const data = JSON.parse(await sourceText(SITE + 'texts/' + key.slice(-3) + '.json', 4 * 1024 * 1024, used));
  if (used.has(SITE + 'texts/' + key.slice(-3) + '.json')) mirrors?.add(SITE + 'texts/' + key.slice(-3) + '.json');
  const record = data?.[key];
  if (!record || typeof record !== 'object' || typeof record.h !== 'string' || !record.h.trim()) return null;
  return {
    title: String(record.t || '').slice(0, 250),
    html: record.h,
    source: typeof record.c === 'string' ? record.c.slice(0, 120) : '',
    url: typeof record.u === 'string' && /^https?:\/\//.test(record.u) ? record.u.slice(0, 500) : '',
    mirrored: used.has(SITE + 'texts/' + key.slice(-3) + '.json'),
  };
}
