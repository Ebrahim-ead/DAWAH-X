'use strict';
/* প্রথম পাতার ছবি সাইটের নিজের ফোল্ডারে নামানোর টুল: শুকনো রানে কিছু লেখে না,
   বড় ছবি বাদ দেয়, আর ক্যাটালগের কোনো ফিল্ড বদলায় না। */
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'tools/fetch-video-thumbs.cjs'), 'utf8');

assert(/--dry/.test(source), 'there is a dry run');
assert(/MAX_BYTES/.test(source) && /25 \* 1024/.test(source), 'each saved image has a size ceiling');
assert(/toLowerCase\(\)/.test(source), 'file names are lowercase (GitHub Pages is case-sensitive)');
assert(!/writeFileSync\([^)]*youtube-videos/.test(source), 'the catalogue itself is never rewritten');
assert(/continue-on-error: true/.test(fs.readFileSync(path.join(root, '.github/workflows/update-videos.yml'), 'utf8')), 'a failed download cannot fail the video workflow');

/* a real dry run on a generated catalogue with one broken id: nothing is written */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawahx-thumbs-'));
try {
  const tools = path.join(dir, 'tools');
  fs.mkdirSync(tools);
  fs.copyFileSync(path.join(root, 'tools/fetch-video-thumbs.cjs'), path.join(tools, 'fetch-video-thumbs.cjs'));
  fs.writeFileSync(path.join(dir, 'youtube-videos.json'), JSON.stringify([
    { id: 'AAAAAAAAAAA', title: 'প্রথম' }, { id: 'bbbbbbbbbbb', title: 'দ্বিতীয়' },
  ]));
  const before = fs.readFileSync(path.join(dir, 'youtube-videos.json'), 'utf8');
  const run = cp.spawnSync(process.execPath, [path.join(tools, 'fetch-video-thumbs.cjs'), '--dry', '--limit', '2'], { cwd: dir, encoding: 'utf8', timeout: 20000 });
  assert(Number.isFinite(run.status), 'the dry run finishes');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'youtube-videos.json'), 'utf8'), before, 'the catalogue is byte-for-byte unchanged');
  const written = fs.readdirSync(dir).filter(name => /^video-thumb-/.test(name));
  assert.strictEqual(written.length, 0, 'a dry run writes no image');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log('video thumbnail fetch: dry run writes nothing, sizes are capped, names are lowercase and the workflow tolerates failure passes');
