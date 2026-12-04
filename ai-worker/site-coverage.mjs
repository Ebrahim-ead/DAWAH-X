// Whole-site reach for the assistant.
//
// The article search (site-search.mjs) covers the published texts. Three parts
// of DAWAH X live outside that index: the hadith reader's collections
// (hadith-search/), the video catalogue (youtube-videos.json) and the Islamic
// book collections (islamic-books-catalog.js). A question about one of them used
// to be answered from articles alone, or answered «nothing found». These readers
// let the same bounded, candidate-only search reach them as well.
//
// Nothing here is a verdict. A hit is a candidate, and every count is read from
// the file that publishes it, never from memory.
import {sourceText,sourceBytes} from './source-fetch.mjs';
import {fold} from './topic-search.mjs';

const SITE = 'https://ebrahim-ead.github.io/DAWAH-X/';
const TTL = 30 * 60 * 1000;
const hCache = new Map();
let bookCache = null, videoCache = null;

async function cachedJSON(file, mirrors, limit) {
  const hit = hCache.get(file);
  if (hit && hit.until > Date.now()) {
    if (hit.mirrored) mirrors?.add(SITE + file);
    return hit.value;
  }
  const used = new Set();
  const value = JSON.parse(await sourceText(SITE + file, limit, used));
  const mirrored = used.has(SITE + file);
  if (mirrored) mirrors?.add(SITE + file);
  hCache.set(file, { value, mirrored, until: Date.now() + TTL });
  // Small, bounded cache: one isolate serves many requests.
  if (hCache.size > 12) hCache.delete(hCache.keys().next().value);
  return value;
}

// ---- the hadith collections ---------------------------------------------
// The site's hadith reader holds 28 collections (61,910 records). This reads the
// same compact, candidate-only postings that reader's own page searches
// (unified-search/, built by tools/build-unified-search.cjs) with the same
// four-letter key rule, so the server finds exactly the records the reader
// would show. It never supplies the text: every match is reloaded from the
// reader's own published shard before it becomes evidence.
const IDX = 'unified-search/hadith-';
const KEY_LEN = 4;
function shardOf(key) {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0) % 32;
}
// The index was built from this exact normalization (see the builder), so the
// keys are asked for in the same form. It is narrower than the site's fold: a
// folded key would name a word the index does not contain.
function indexKey(word) {
  const plain = String(word || '').normalize('NFC').toLowerCase()
    .replace(/[০-৯]/g, d => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
    .replace(/[\u200b-\u200d\ufeff\u00ad]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
  const key = [...plain].slice(0, KEY_LEN).join('');
  return [...key].length === KEY_LEN ? key : '';
}
// Postings are a varint-delta base64 string: the same encoding the reader reads.
function postings(raw, max) {
  if (typeof raw !== 'string' || raw.length > 4 * 1024 * 1024 || !/^[A-Za-z0-9+/]*={0,2}$/.test(raw)) throw Error('Invalid postings');
  const bytes = atob(raw), out = [];
  let value = 0, shift = 0, prev = 0;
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

// hadithIndexed() reports whether that index was reached. When it was not, the
// scripture search has already disclosed the hadith outage, so it is not
// reported a second time under another name.
let indexed = null;
export function hadithIndexed() { return indexed === true; }

// Chapters whose records contain every searched word, rarest word first. The
// caller reloads the text; a returned chapter is a candidate, not a ruling.
export async function hadithRecords(terms, mirrors, limit = 3) {
  const groups = (Array.isArray(terms) ? terms : [])
    .map(group => [...new Set((Array.isArray(group) ? group : [group]).map(indexKey).filter(Boolean))])
    .filter(group => group.length);
  if (!groups.length) return { items: [], failed: false, limited: true };
  const keys = [...new Set(groups.flat())];
  if (keys.length > 24) return { items: [], failed: false, limited: true };
  const meta = await cachedJSON(IDX + 'meta.json', mirrors, 8 * 1024 * 1024);
  if (!meta || meta.version !== 1 || meta.shards !== 32 || !Array.isArray(meta.docs) || !meta.docs.length
    || meta.docs.length > 100000 || !Array.isArray(meta.books)) throw Error('Invalid hadith index');
  const books = meta.books.map(b => b && typeof b.id === 'string' && /^[a-z]+$/.test(b.id)
    ? { id: b.id, name: typeof b.name === 'string' ? b.name.slice(0, 120) : b.id } : null);
  if (books.some(b => !b)) throw Error('Invalid hadith index');
  const shards = [...new Set(keys.map(shardOf))];
  const byShard = new Map();
  for (let i = 0; i < shards.length; i += 2) {
    const batch = shards.slice(i, i + 2);
    const parts = await Promise.allSettled(batch.map(n => cachedJSON(IDX + String(n).padStart(2, '0') + '.json', mirrors, 8 * 1024 * 1024)));
    parts.forEach((part, j) => {
      if (part.status !== 'fulfilled' || !part.value || typeof part.value !== 'object' || Array.isArray(part.value)) throw Error('Invalid hadith shard');
      byShard.set(batch[j], part.value);
    });
  }
  indexed = true;
  // Within each concept, prefer the rarer matching form so a common word cannot
  // take every slot. The weight orders candidates; it is never evidence.
  const sets = [];
  for (const group of groups) {
    const merged = new Map();
    for (const key of group) {
      const data = byShard.get(shardOf(key));
      if (!data || !Object.hasOwn(data, key)) continue;
      const ids = postings(data[key], meta.docs.length);
      const weight = Math.log(1 + meta.docs.length / (1 + ids.length));
      for (const id of ids) merged.set(id, Math.max(merged.get(id) || 0, weight));
    }
    if (!merged.size) return { items: [], failed: false, limited: false };
    sets.push(merged);
  }
  // A record must carry every concept, not just the commonest one.
  const [smallest, ...rest] = [...sets].sort((a, b) => a.size - b.size);
  const total = (set, id) => set.get(id) || 0;
  const ranked = [...smallest].filter(([id]) => rest.every(set => set.has(id)))
    .sort((a, b) => (b[1] + rest.reduce((n, set) => n + total(set, b[0]), 0)) - (a[1] + rest.reduce((n, set) => n + total(set, a[0]), 0)) || a[0] - b[0])
    .slice(0, 60);
  if (!ranked.length) return { items: [], failed: false, limited: false };
  const chapters = new Map();
  for (const [id, rank] of ranked) {
    const row = meta.docs[id];
    if (!Array.isArray(row) || row.length !== 3 || !Number.isInteger(row[0]) || !(row[0] >= 0 && row[0] < books.length)
      || !Number.isInteger(row[1]) || row[1] < 0 || row[1] > 200 || !Number.isInteger(row[2]) || row[2] < 1 || row[2] > 20000) continue;
    const key = row[0] + ':' + row[1];
    if (!chapters.has(key)) chapters.set(key, { book: books[row[0]], bookIndex: row[0], section: row[1], numbers: [], rank: 0 });
    const chapter = chapters.get(key);
    chapter.numbers.push(row[2]);
    chapter.rank = Math.max(chapter.rank, rank);
  }
  // Round-robin the collections so one book does not fill every slot.
  const perBook = new Map();
  for (const chapter of [...chapters.values()].sort((a, b) => b.rank - a.rank)) {
    if (!perBook.has(chapter.bookIndex)) perBook.set(chapter.bookIndex, []);
    perBook.get(chapter.bookIndex).push(chapter);
  }
  const picked = [], lists = [...perBook.values()];
  for (let round = 0; picked.length < limit && lists.some(list => round < list.length); round++) {
    for (const list of lists) { if (list[round]) picked.push(list[round]); if (picked.length === limit) break; }
  }
  return { items: picked, failed: false, limited: ranked.length === 60 };
}

// The reader publishes its chapter shards gzipped. The bytes are read as bytes
// and decompressed with the platform's own gzip stream — a compressed body is
// never decoded as text first, and a body that is not gzip is used as it is.
async function ungzipBytes(bytes) {
  if (!(bytes[0] === 0x1f && bytes[1] === 0x8b)) return JSON.parse(new TextDecoder().decode(bytes));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

// Reload one chapter from the reader's own shard and keep only the matched
// records. A failed shard is reported, never filled in.
export async function hadithChapterTexts(chapter, mirrors) {
  if (!chapter || !chapter.book || !/^[a-z]+$/.test(chapter.book.id || '') || !Number.isInteger(chapter.section)) return null;
  const file = 'scripture-hadith-' + chapter.book.id + '-' + chapter.section + '.json.gz';
  const used = new Set();
  const raw = await ungzipBytes(await sourceBytes(SITE + file, 8 * 1024 * 1024, used));
  if (!Array.isArray(raw)) return null;
  if (used.has(SITE + file)) mirrors?.add(SITE + file);
  const wanted = new Set(chapter.numbers);
  return raw.filter(row => Array.isArray(row) && row.length === 11 && wanted.has(row[0]) && typeof row[3] === 'string' && row[3].trim());
}

// ---- the video catalogue --------------------------------------------------
// Titles and channel names are searched, never invented. A hit keeps the site's
// own title, channel and id so the reader can open the same video the gallery
// shows; nothing is described that the catalogue does not say.
export async function videoHits(query, mirrors, limit = 4) {
  if (!videoCache || videoCache.until <= Date.now()) {
    const used = new Set();
    const rows = JSON.parse(await sourceText(SITE + 'youtube-videos.json', 8 * 1024 * 1024, used));
    if (!Array.isArray(rows) || rows.length > 40000) throw Error('Invalid video catalogue');
    if (used.has(SITE + 'youtube-videos.json')) mirrors?.add(SITE + 'youtube-videos.json');
    videoCache = { value: rows, until: Date.now() + TTL, mirrored: used.has(SITE + 'youtube-videos.json') };
  }
  const terms = [...new Set((fold(query).match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter(w => [...w].length >= 3))].slice(0, 8);
  if (!terms.length) return { items: [], failed: false, mirrored: false };
  const scored = [];
  for (const row of videoCache.value) {
    if (!row || typeof row.id !== 'string' || !/^[-\w]{11}$/.test(row.id) || typeof row.title !== 'string' || typeof row.channelTitle !== 'string') continue;
    const haystack = fold(row.title + ' ' + row.channelTitle);
    let score = 0;
    for (const term of terms) if (haystack.includes(term)) score++;
    // Every searched word, or at least two of them: one shared word is not a
    // sign that the video is about the question.
    if (score === terms.length || (terms.length > 2 && score >= terms.length - 1)) scored.push({ row, score });
  }
  scored.sort((a, b) => b.score - a.score || String(b.row.publishedAt || '').localeCompare(String(a.row.publishedAt || '')));
  return {
    items: scored.slice(0, limit).map(({ row }) => ({ id: row.id, title: row.title.slice(0, 250), channel: row.channelTitle.slice(0, 120) })),
    failed: false,
    mirrored: videoCache.mirrored === true,
  };
}

// ---- the book collections -------------------------------------------------
// The catalogue is a published script (window.ISLAMIC_BOOKS). Parse the array it
// assigns as data; never execute it. The result describes the inventory.
export async function bookHits(query, mirrors, limit = 4) {
  if (!bookCache || bookCache.until <= Date.now()) {
    const used = new Set();
    const source = await sourceText(SITE + 'islamic-books-catalog.js', 8 * 1024 * 1024, used);
    const at = source.indexOf('[');
    if (at < 0) throw Error('Invalid book catalogue');
    const parsed = JSON.parse(source.slice(at, source.lastIndexOf(']') + 1));
    if (!Array.isArray(parsed) || parsed.length > 400) throw Error('Invalid book catalogue');
    if (used.has(SITE + 'islamic-books-catalog.js')) mirrors?.add(SITE + 'islamic-books-catalog.js');
    bookCache = { value: parsed, until: Date.now() + TTL, mirrored: used.has(SITE + 'islamic-books-catalog.js') };
  }
  const terms = [...new Set((fold(query).match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter(w => [...w].length >= 3))].slice(0, 8);
  if (!terms.length) return { items: [], failed: false, mirrored: false };
  const hits = [];
  for (const group of bookCache.value) {
    if (!group || typeof group.name !== 'string' || !Array.isArray(group.items)) continue;
    const groupHay = fold(group.name + ' ' + (group.writer || ''));
    for (const item of group.items) {
      if (!item || typeof item.name !== 'string') continue;
      const hay = groupHay + ' ' + fold(item.name + ' ' + (item.writer || ''));
      let score = 0;
      for (const term of terms) if (hay.includes(term)) score++;
      if (score === terms.length || (terms.length > 2 && score >= terms.length - 1)) hits.push({ score, group, item });
    }
  }
  hits.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, 'bn'));
  return {
    items: hits.slice(0, limit).map(({ group, item }) => ({
      title: String(item.name).slice(0, 200),
      writer: (typeof item.writer === 'string' ? item.writer : String(group.writer || '')).slice(0, 120),
      collection: String(group.name).slice(0, 120),
    })),
    failed: false,
    mirrored: bookCache.mirrored === true,
  };
}
