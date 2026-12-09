// The channels whose uploads the site shows, in one place.
//
// The list used to live only in tools/video-channels.json, which is a Node file
// the Worker cannot read. It is repeated here so the Worker can ask YouTube
// itself; tools/check-video-channels.cjs fails the build if the two lists ever
// disagree, so a channel added in one place cannot be silently missed in the
// other.
//
// A deployment may override the list without a code change by setting the
// VIDEO_CHANNELS secret to JSON: `[{"id":"UC…","title":"…"}]`.
export const CHANNELS = [
  { id: 'UCnYA8VEMUbs64MrJqUn7XHw', title: 'DAWAH X' },
  { id: 'UCsdrsrt-_eB_x3R85GVqwVQ', title: 'Professor Dr. Abubakar Muhammad Zakaria' },
  { id: 'UCMjwytkTZpf2WhR7iDm3jVw', title: 'Salafi Manhaj 2 · সালাফী মানহাজ' },
  { id: 'UCClsYw7y1BTTtTT8-EE_GPw', title: 'Peace TV Bangla · PeaceTVprogram' },
  { id: 'UCc6cxJCSSaLxd4JE_GHxsEA', title: 'Attahreek TV' },
  { id: 'UCtip528n2pKDumGCvftZPIg', title: 'Al-Itisam TV' },
  { id: 'UCiqrAAWEzcRZttPHFyeJDpA', title: 'Haramain Bangla TV' },
  { id: 'UCd1RxRQKzgh4tEvZ8K7fnLQ', title: 'As Salafi' },
  // Added from their handles. The channel id is filled in by the first
  // tools/update-videos.cjs run (it reads the id from the channel's own page and
  // the name from the feed), and the id is copied here. Until then the entry is
  // listed with an empty id: the newest-uploads route skips it rather than
  // guessing an id, and tests/live-uploads.cjs holds both lists to the same set
  // of channels by handle so nothing is quietly dropped on one side only.
  { id: '', handle: '@anZumTv24', title: '' },
  { id: '', handle: '@TafseerulQuranTablig', title: '' },
  { id: '', handle: '@ShaikhMotiurRahmanOfficial', title: '' },
  { id: '', handle: '@SunnahSolutionOfficial', title: '' },
];

// A channel id starts with "UC" and is 24 characters long. The real ids below are
// exactly that; the looser bound keeps a deployment's own override working while
// still refusing anything that is not a channel.
const ID = /^UC[\w-]{20,24}$/;

export function videoChannels(env) {
  const raw = env && env.VIDEO_CHANNELS;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.channels) ? parsed.channels : null;
      if (list) {
        const clean = list
          .map((entry) => ({
            id: String((entry && (entry.id || entry.channelId)) || '').trim(),
            title: String((entry && entry.title) || '').trim().slice(0, 120),
          }))
          .filter((entry) => ID.test(entry.id));
        if (clean.length) return clean;
      }
    } catch (_) {
      // A malformed override must not empty the site's newest-uploads strip.
    }
  }
  // A channel whose id is not known yet cannot be asked for; skipping it keeps one
  // unfinished line from emptying the strip.
  return CHANNELS.filter((channel) => ID.test(channel.id)).map((channel) => ({ id: channel.id, title: channel.title }));
}
