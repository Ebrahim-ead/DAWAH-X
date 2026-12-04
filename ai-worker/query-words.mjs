// The visitor may type Banglish, English, or Bengali with many Arabic names in
// another script. Search would otherwise see "namaz" or "নামায" as an unknown
// word and find nothing, so these words are mapped to the spelling the site
// itself uses. This is a fuzzy input aid for search: the question that reaches
// the model is never rewritten, and no religious content is generated here.
//
// Every entry is a spelling of a word the site already publishes. Keep the list
// explicit rather than guessing from transliteration patterns: a wrong guess
// would silently search a different subject.

const ROMAN = {
  // worship and pillars
  namaz: 'নামাজ', namaj: 'নামাজ', namaz: 'নামাজ', namazer: 'নামাজের', namajer: 'নামাজের', namaje: 'নামাজে',
  salat: 'সালাত', salah: 'সালাত', salater: 'সালাতের', salatul: 'সালাত', roja: 'রোজা', roza: 'রোজা',
  rojar: 'রোজার', rozar: 'রোজার', siyam: 'সিয়াম', saom: 'সাওম', ramadan: 'রমজান', ramzan: 'রমজান',
  iftar: 'ইফতার', sehri: 'সেহরি', tarabi: 'তারাবি', tarabih: 'তারাবি', tahajjud: 'তাহাজ্জুদ',
  tahajud: 'তাহাজ্জুদ', witr: 'বিতর', rakat: 'রাকাত', rakat: 'রাকাত', farz: 'ফরজ', fard: 'ফরজ',
  sunnat: 'সুন্নত', sunnah: 'সুন্নাহ', nafl: 'নফল', qaza: 'কাজা', kaza: 'কাজা', sajda: 'সিজদা',
  sijda: 'সিজদা', ruku: 'রুকু', wudu: 'অজু', oju: 'অজু', uju: 'অজু', gusul: 'গোসল', gosol: 'গোসল',
  tayammum: 'তায়াম্মুম', azan: 'আজান', ajan: 'আজান', adhan: 'আজান', qibla: 'কিবলা', masjid: 'মসজিদ',
  mosque: 'মসজিদ', madrasa: 'মাদ্রাসা', jumma: 'জুমা', juma: 'জুমা', eid: 'ঈদ', qurbani: 'কুরবানি',
  korbani: 'কুরবানি', akika: 'আকিকা', akika: 'আকিকা', zakat: 'জাকাত', jakat: 'জাকাত', fitra: 'ফিতরা',
  hajj: 'হজ', haj: 'হজ', umrah: 'উমরা', omra: 'উমরা', tawaf: 'তাওয়াফ', talak: 'তালাক', talaq: 'তালাক',
  biye: 'বিয়ে', bie: 'বিয়ে', bibaho: 'বিবাহ', bibah: 'বিবাহ', nikah: 'নিকাহ', kabin: 'কাবিন', mehr: 'মোহর',
  // belief, scripture, persons
  allah: 'আল্লাহ', allaher: 'আল্লাহর', islam: 'ইসলাম', islamer: 'ইসলামের', muslim: 'মুসলিম',
  momin: 'মুমিন', iman: 'ঈমান', imaner: 'ঈমানের', kufur: 'কুফর', shirk: 'শিরক', tauhid: 'তাওহিদ',
  tawhid: 'তাওহিদ', towhid: 'তাওহিদ', nabi: 'নবি', rasul: 'রাসুল', rassul: 'রাসুল', quran: 'কুরআন',
  quraner: 'কুরআনের', koran: 'কুরআন', quran: 'কুরআন', hadis: 'হাদিস', hadith: 'হাদিস', hadiser: 'হাদিসের',
  dua: 'দোয়া', doa: 'দোয়া', dowa: 'দোয়া', dua: 'দোয়া', jannat: 'জান্নাত', jahannam: 'জাহান্নাম',
  gunah: 'গুনাহ', guna: 'গুনাহ', kabira: 'কবিরা', tauba: 'তাওবা', toba: 'তাওবা', istighfar: 'ইস্তিগফার',
  sabr: 'ধৈর্য', dhairjo: 'ধৈর্য', sabr: 'সবর', tawakkul: 'তাওয়াক্কুল', akhlaq: 'আখলাক', akhlaque: 'আখলাক',
  // daily life
  halal: 'হালাল', haram: 'হারাম', suud: 'সুদ', sud: 'সুদ', riba: 'সুদ', mod: 'মদ', madok: 'মাদক',
  alcohol: 'মদ', music: 'সংগীত', gaan: 'গান', gan: 'গান', cinema: 'সিনেমা', tv: 'টিভি', photo: 'ছবি',
  chobi: 'ছবি', job: 'চাকরি', chakri: 'চাকরি', business: 'ব্যবসা', bebosha: 'ব্যবসা', bank: 'ব্যাংক',
  insurance: 'বিমা', lottery: 'লটারি', bid: 'বিড়ি', cigarette: 'সিগারেট', smoking: 'ধূমপান',
  dhumapan: 'ধূমপান', teacher: 'শিক্ষক', shikkhok: 'শিক্ষক', student: 'শিক্ষার্থী', chhatro: 'ছাত্র',
  parent: 'পিতা-মাতা', parents: 'পিতা-মাতা', ma: 'মা', baba: 'বাবা', wife: 'স্ত্রী', stri: 'স্ত্রী',
  husband: 'স্বামী', swami: 'স্বামী', child: 'সন্তান', sontan: 'সন্তান', chele: 'ছেলে', meye: 'মেয়ে',
  father: 'বাবা', mother: 'মা', son: 'ছেলে', daughter: 'মেয়ে', brother: 'ভাই', sister: 'বোন',
  death: 'মৃত্যু', mrittu: 'মৃত্যু', mora: 'মৃত্যু', grave: 'কবর', kobor: 'কবর', milad: 'মিলাদ',
  // question scaffolding
  ki: 'কি', keno: 'কেন', ken: 'কেন', kivabe: 'কিভাবে', kibhabe: 'কিভাবে', kothay: 'কোথায়',
  kothae: 'কোথায়', kokhon: 'কখন', kobe: 'কখন', koto: 'কত', koyti: 'কয়টি', koyta: 'কয়টা',
  kara: 'কারা', kar: 'কার', kake: 'কাকে', kader: 'কাদের', kmon: 'কেমন', kemon: 'কেমন',
  // Banglish question and connecting words a keyboard produces as bare letters
  er: ' ', e: ' ', o: ' ', ar: ' ', ebong: 'এবং', abong: 'এবং', ba: 'বা', hole: 'হলে', hobe: 'হবে',
  hoi: 'হয়', hoy: 'হয়', somoy: 'সময়', shomoy: 'সময়', samay: 'সময়', oyakt: 'ওয়াক্ত', waqt: 'ওয়াক্ত',
  niyom: 'নিয়ম', niyam: 'নিয়ম', bidhan: 'বিধান', hukm: 'হুকুম', hukum: 'হুকুম', hukom: 'হুকুম',
  jonno: 'জন্য', jonyo: 'জন্য', kora: 'করা', korle: 'করলে', korbo: 'করব', korte: 'করতে', kore: 'করে',
  jabe: 'যাবে', jay: 'যায়', jai: 'যায়', nile: 'নিলে', dile: 'দিলে', na: 'না', naki: 'নাকি',
  somporke: 'সম্পর্কে', shomporko: 'সম্পর্কে', bishoye: 'বিষয়ে', bisoye: 'বিষয়ে', golpo: 'গল্প',
};
// Arabic, Persian and Urdu spellings that only mean something after the letter
// and diacritic folding below; a visitor writing Urdu/Hindi Bengali sees these
// as ordinary words, and so does a Muslim reader of the same sources.
// Arabic/Urdu/Hindi grammar words that sit between the Bengali words a visitor
// writes; they are connectors, not subjects, and would otherwise be searched as
// unknown words.
const SCRIPT_STOP = new Set(['का', 'की', 'के', 'में', 'कि', 'क्या', 'है', 'हैं', 'और', 'से', 'को', 'पर', 'का', 'کی', 'کا', 'کے', 'میں', 'کیا', 'ہے', 'ہیں', 'اور', 'سے', 'کو', 'پر', 'the', 'is', 'are', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'what', 'why', 'how', 'when', 'who', 'which', 'can', 'do', 'does', 'did', 'it', 'this', 'that', 'me', 'my', 'we', 'you', 'your']);
const OTHER_SCRIPT = {
  'نماز': 'নামাজ', 'روزہ': 'রোজা', 'روزا': 'রোজা', 'قرآن': 'কুরআন', 'قران': 'কুরআন',
  'حدیث': 'হাদিস', 'زكوة': 'জাকাত', 'زكاة': 'জাকাত', 'حج': 'হজ', 'صلاة': 'সালাত',
  'صلوة': 'সালাত', 'صوم': 'সাওম', 'الله': 'আল্লাহ', 'دعا': 'দোয়া',
  'जन्नत': 'জান্নাত', 'नमाज़': 'নামাজ', 'नमाज': 'নামাজ', 'कुरान': 'কুরআন', 'रोजा': 'রোজা',
  'सूद': 'সুদ', 'शराब': 'মদ', 'حلال': 'হালাল', 'حرام': 'হারাম', 'سود': 'সুদ',
  'نکاح': 'নিকাহ', 'نكاح': 'নিকাহ', 'طلاق': 'তালাক', 'مہر': 'মোহর', 'مهر': 'মোহর',
};

export const ROMAN_WORDS = ROMAN;
// Folds the Arabic/Hindi/Urdu spellings that differ from the Bengali by
// characters only: nukta forms, final ۃ/ہ, and the diacritics that a keyboard
// on another layout inserts. The result is compared against OTHER_SCRIPT keys.
function foldScripts(word) {
  return String(word)
    .replace(/[\u064b-\u0652\u0670\u0640]/g, '')
    .replace(/[\u06c1\u06d5]/g, 'ه')
    .replace(/[\u06cc\u064a]/g, 'ي')
    .replace(/\u06a9/g, 'ك')
    .replace(/\u06c3/g, 'ة')
    .replace(/[\u0649\u064a]/g, 'ي')
    .replace(/[\u093c\u0901]/g, '');
}

// Rewrite only whole words, and only when the word is in these lists. Anything
// else is left exactly as the visitor wrote it, so an unknown name or an
// uncommon spelling is not silently turned into something else.
export const SCRIPT_STOPWORDS = SCRIPT_STOP;
export function localizeWords(text) {
  return String(text ?? '').replace(/[\p{L}\p{M}\p{N}]+/gu, word => {
    const lower = word.toLowerCase();
    if (ROMAN[lower]) return ROMAN[lower];
    const script = OTHER_SCRIPT[word] || OTHER_SCRIPT[foldScripts(word)];
    if (script) return script;
    return SCRIPT_STOP.has(word) || SCRIPT_STOP.has(foldScripts(word)) ? ' ' : word;
  });
}
