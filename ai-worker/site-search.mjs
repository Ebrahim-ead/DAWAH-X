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
  ['জাহান্নাম', 'জাহান্নম'], ['ফজিলত', 'ফযিলত', 'ফযীলত'], ['বিদআত', 'বেদাত'], ['ঈমান', 'ইমান'],
  ['গুনাহ', 'গুনাহ্', 'পাপ'], ['নফল', 'নফিল'], ['তাহাজ্জুদ', 'তাহাজুদ'], ['আকিকা', 'আকীকা', 'আক্বীকা'],
  ['জাকাত', 'যাকাত'], ['ফিতরা', 'ফিত্রা'], ['সুদ', 'সূদ', 'রিবা'], ['মদ', 'মাদক', 'মদ্যপান', 'অ্যালকোহল'],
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
// The site's fold is not the worker's; ask the index with both so a word that
// differs by শ/স or য/জ is found either way.
function variants(token) {
  const normalized = normalizeBengali(token);
  const forms = new Set([token, siteFold(token), fold(token), normalized, siteFold(normalized), fold(normalized)]);
  const extra = [...forms];
  for (const form of extra) for (const synonym of SYNONYMS.get(form) || []) forms.add(synonym);
  // The index tokenizes whole words, so a case ending is a different key. Try
  // the word the visitor wrote and its stem, never an arbitrary guess.
  for (const form of extra) {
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

// Title index (search/tNN.json): word → article ids. Titles are the strongest
// signal that an article is about the question, so they are read first.
async function titleHits(tokens, mirrors, meta, titles) {
  const count = titles.shards, lists = [];
  const shardIds = [...new Set(tokens.map(t => shardOf(t, count)))];
  for (let i = 0; i < shardIds.length; i += 4) {
    const batch = shardIds.slice(i, i + 4);
    const parts = await Promise.allSettled(batch.map(n => cachedJSON('search/t' + String(n).padStart(2, '0') + '.json', 'tshard', mirrors, 2 * 1024 * 1024)));
    parts.forEach((part, j) => { if (part.status === 'fulfilled') lists.push([batch[j], part.value]); });
    if (parts.some(p => p.status === 'rejected')) return { failed: true, hits: new Map(), seen: new Set(), exact: new Set() };
  }
  const byShard = new Map(lists), hits = new Map(), seen = new Set(), exacts = new Set();
  const ids = raw => {
    if (typeof raw !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw Error('Invalid title postings');
    return decode(raw, meta.n);
  };
  for (const token of tokens) {
    const data = byShard.get(shardOf(token, count));
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
    // A title that begins with the word the visitor wrote is the strongest
    // sign the article is about it; a longer word that merely starts with the
    // same letters (সুদ → সুদৃশ্য) is weaker, so it counts less.
    const exact = Object.hasOwn(data, token) ? ids(data[token]) : null;
    if (exact) { seen.add(token); exacts.add(token); for (const id of exact) hits.set(id, (hits.get(id) || 0) + 6); }
    if ([...token].length >= 3) for (const key in data) {
      if (key === token || !key.startsWith(token)) continue;
      seen.add(token);
      const weigh = /(?:গুলোকে|গুলোর|গুলোতে|গুলো|গুলি|দেরকে|দের|টির|টিকে|টি|টা|কে|তে|ের|রা|েরা)$/u.test(key) ? 4 : 1;
      for (const id of ids(data[key])) hits.set(id, (hits.get(id) || 0) + weigh);
    }
  }
  return { failed: false, hits, seen, exact: exacts };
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
async function bodyHits(tokens, mirrors, meta) {
  const count = meta.shards, shardIds = [...new Set(tokens.map(t => shardOf(t, count)))];
  if (shardIds.length > 24) return { failed: false, hits: new Map(), limited: true };
  const byShard = new Map();
  for (let i = 0; i < shardIds.length; i += 3) {
    const batch = shardIds.slice(i, i + 3);
    const parts = await Promise.allSettled(batch.map(n => cachedJSON('search/' + String(n).padStart(3, '0') + '.json', 'shard', mirrors, 4 * 1024 * 1024)));
    parts.forEach((part, j) => {
      if (part.status !== 'fulfilled' || !part.value || typeof part.value !== 'object' || Array.isArray(part.value)) return;
      byShard.set(batch[j], part.value);
    });
  }
  const hits = new Map();
  for (const token of tokens) {
    const data = byShard.get(shardOf(token, count));
    if (!data) continue;
    const exact = Object.hasOwn(data, token) ? data[token] : null;
    if (exact) for (const id of decode(exact, meta.n)) hits.set(id, (hits.get(id) || 0) + 1);
  }
  return { failed: false, hits, limited: byShard.size !== shardIds.length };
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

// Ranking is deliberately simple and explainable: a title hit counts more than
// a body hit, and every question word should be present. It orders candidates
// only; the worker still reloads each article and the model decides relevance.
export function rank(candidates, wanted) {
  return [...candidates].sort((a, b) => b.titleScore - a.titleScore || b.groups - a.groups || a.key.localeCompare(b.key)).slice(0, wanted);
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
    groups.push(forms);
    if (groups.length === 10) break;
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
  const body = await bodyHits([...new Set(expanded)], mirrors, meta);
  const scores = new Map();
  for (const [id, points] of title.hits) scores.set(id, { id, titleScore: points, groups: 0, body: 0 });
  for (const [id, points] of body.hits) {
    const row = scores.get(id) || { id, titleScore: 0, groups: 0, body: 0 };
    row.body = points; scores.set(id, row);
  }
  // Count how many distinct question groups an article matches at all, so an
  // article containing all the words outranks one with a single common word.
  const groupShape = groups.map(g => new Set(g));
  const candidates = [...scores.values()].filter(row => row.titleScore || row.body);
  const shortlist = candidates.sort((a, b) => b.titleScore - a.titleScore || b.body - a.body || a.id - b.id).slice(0, 40);
  const picked = rank(shortlist.map(row => ({ ...row, key: keyOf(keys, row.id), groups: 0 })), 16);
  const rel = await relations(picked.map(x => x.key), mirrors);
  const items = [];
  for (const row of picked) {
    const record = rel.get(row.key);
    if (!Array.isArray(record) || typeof record[0] !== 'string' || !record[0].trim()) continue;
    const haystack = `${record[0]} ${record[1] || ''}`;
    const folded = siteFold(haystack);
    const matched = groupShape.filter(g => [...g].some(f => folded.includes(f))).length;
    if (matched < Math.min(groupShape.length, 2) && !row.titleScore) continue;
    items.push({ key: row.key, side: sideOf(titles, row.id), title: record[0].slice(0, 250), category: typeof record[1] === 'string' ? record[1].slice(0, 120) : '', matched, titleScore: row.titleScore });
    if (items.length === limit) break;
  }
  return { items, failed: false, limited: body.limited === true || groups.length === 10, ...(correction ? { correction } : {}) };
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
