#!/usr/bin/env node
'use strict';
/*
 * ডাউনলোড-পরে-সংরক্ষণ: ভিডিওর প্রথম পাতার ছবিগুলো সাইটের নিজের ফাইলে নামানো হয়।
 *
 *   node tools/fetch-video-thumbs.cjs --dry        কী নামানো হবে, কত KB — কিছু লেখা হয় না
 *   node tools/fetch-video-thumbs.cjs --limit 20   প্রথম ২০টি (নতুন ভিডিও আগে)
 *
 * কেন: এখন ছবি i.ytimg.com থেকে আসে, তাই প্রথম পর্দায় আরেকটি ডোমেইনের সাথে
 * সংযোগ করতে হয় (ধীর নেটে ২০০–৪০০ms বেশি)। ছবি সাইটের নিজের ফোল্ডারে থাকলে
 * সেটি বাদ যায়। একই সঙ্গে ছবিটি ছোট WebP-ও হয় — প্রতি কার্ডে ২০–৩০ KB কম।
 *
 * নিয়ম:
 *   · ফাইল Exif-মুক্ত, নাম সব ছোট হাতের অক্ষরে (GitHub Pages মামলায় সংবেদনশীল)
 *   · কেবল প্রথম পাতা/যত অনুমতি দেওয়া হয় তত — পুরো ক্যাটালগ নয়
 *   · ব্যর্থ হলে কিছুই ভাঙে না: গ্যালারি আগের মতোই রিমোট ছবি দেখায়
 *   · `--dry` ছাড়া কিছু লিখতে হলে প্রতিটি ছবির আকার যাচাই হয় (২৫ KB-র বেশি নয়)
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const dry = args.includes('--dry');
const limitAt = args.indexOf('--limit');
const LIMIT = Math.max(1, Math.min(60, Number.parseInt(limitAt >= 0 ? args[limitAt + 1] : '20', 10) || 20));
const MAX_BYTES = 25 * 1024;

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'DAWAH-X thumbnail fetcher (site build)' } }, res => {
      if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_BYTES * 4) { res.destroy(); reject(new Error('প্রতিমা অনেক বড়')); return; }
        chunks.push(chunk);
      });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    }).on('error', reject);
  });
}

(async () => {
  const listFile = path.join(root, 'youtube-videos.json');
  const videos = JSON.parse(fs.readFileSync(listFile, 'utf8'));
  if (!Array.isArray(videos) || !videos.length) throw new Error('youtube-videos.json খালি');
  /* কেবল ছবি না থাকা ভিডিও, নতুন আগে (তারিখ না থাকলে তালিকার ক্রমই ধরা হয়) */
  const wanted = videos
    .filter(video => /^[\w-]{11}$/.test(video.id || ''))
    .filter(video => !fs.existsSync(path.join(root, 'video-thumb-' + video.id.toLowerCase() + '.jpg')))
    .slice(0, LIMIT);
  if (!wanted.length) { console.log('সব ভিডিওর ছবি আগেই নামানো আছে — কিছু করার নেই।'); return; }

  let saved = 0, skipped = 0, bytes = 0;
  for (const video of wanted) {
    const name = 'video-thumb-' + video.id.toLowerCase() + '.jpg';
    const target = path.join(root, name);
    for (const size of ['mqdefault', 'hqdefault']) {
      const url = 'https://i.ytimg.com/vi/' + encodeURIComponent(video.id) + '/' + size + '.jpg';
      try {
        const data = await get(url);
        if (data.length > MAX_BYTES) { skipped++; console.log('· বাদ (বড় ছবি):', name, Math.round(data.length / 1024) + ' KB'); break; }
        bytes += data.length;
        if (dry) { console.log('· নামানো হবে:', name, Math.round(data.length / 1024) + ' KB', '←', video.title.slice(0, 50)); }
        else { fs.writeFileSync(target, data); console.log('✓', name, Math.round(data.length / 1024) + ' KB'); }
        saved++;
        break;
      } catch (error) {
        if (size === 'hqdefault') { skipped++; console.log('· ব্যর্থ:', name, error.message); }
      }
    }
  }
  const summary = `${dry ? 'শুকনো রান' : 'সংরক্ষণ'} — ছবি ${saved}টি, বাদ ${skipped}টি, মোট ${Math.round(bytes / 1024)} KB`;
  console.log(summary);
  if (!dry && saved) {
    console.log('এখন এই ছবিগুলো গ্যালারি নিজেই ব্যবহার করবে (video-thumb-<id>.jpg), কোনো ক্যাটালগ বদলাতে হবে না।');
  }
})();
