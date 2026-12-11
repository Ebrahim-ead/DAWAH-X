'use strict';
// «লাইভ দেখুন» asked live — the Worker's `/live-now` route.
//
// The point of the route is that a stream gets a button without waiting for
// GitHub's ten-minute cron, which is not a clock. So the test is about the three
// things that decide whether a channel is live:
//
//   1. `/channel/<id>/live` answers `302 Location: watch?v=<id>`  → live
//   2. a `200` whose body says `"isLive": true`                    → live
//   3. everything else — a redirect to the channel page, a bare watch link,
//      an error, a timeout                                   → not live
//
// The fourth thing is the one that keeps the site honest: when every channel says
// no, the answer must still be a valid empty list (so the client hides the
// button), not an error (the client would keep the stale file it has).
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const workerDir = path.join(root, 'ai-worker');

// Every request the route makes, so the test can answer by URL and count fetches.
let seen = [];
let routes = {};
let cacheStore = null;
let cachePuts = 0;

global.fetch = async (input) => {
  const url = String(input);
  seen.push(url);
  const answer = routes[url] || routes['*'];
  const value = typeof answer === 'function' ? answer(url) : answer;

  if (value === 'timeout') throw Object.assign(new Error('aborted'), { name: 'AbortError' });
  if (!value) return new Response('', { status: 404 });

  const { status = 200, location = '', body = '' } = value;
  const headers = new Headers();
  if (location) headers.set('location', location);
  return new Response(body, { status, headers });
};

// A stand-in for `caches.default`: one entry, and a count of writes.
global.caches = {
  default: {
    match: async () => (cacheStore ? new Response(JSON.stringify(cacheStore), { headers: { 'Content-Type': 'application/json' } }) : undefined),
    put: async (_key, response) => { cachePuts += 1; cacheStore = await response.json(); },
  },
};

function request(method = 'GET') {
  return new Request('https://dawahx.example/live-now', { method });
}

const CHANNELS = [
  { id: 'UCnYA8VEMUbs64MrJqUn7XHw', title: 'DAWAH X' },
  { id: 'UCsdrsrt-_eB_x3R85GVqwVQ', title: 'Dr. Zakaria' },
];

const liveUrl = (id) => 'https://www.youtube.com/channel/' + id + '/live?hl=en&gl=BD';
const oembedUrl = (video) => 'https://www.youtube.com/oembed?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + video) + '&format=json';

(async () => {
  const { liveNow } = await import(pathToFileURL(path.join(workerDir, 'live-now.mjs')).href);
  const env = { VIDEO_CHANNELS: JSON.stringify(CHANNELS) };

  // --- 1. a redirect to a video is a stream ------------------------------------
  liveNow.__resetMemory(); seen = []; cacheStore = null; cachePuts = 0;
  routes = {
    [liveUrl(CHANNELS[0].id)]: { status: 302, location: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=youtu.be' },
    [liveUrl(CHANNELS[1].id)]: { status: 302, location: 'https://www.youtube.com/channel/' + CHANNELS[1].id },
    [oembedUrl('dQw4w9WgXcQ')]: { status: 200, body: JSON.stringify({ title: 'সরাসরি তাফসীর' }) },
  };
  let answer = await (await liveNow(request(), env, 'https://dawahx.example')).json();
  assert.equal(answer.live.length, 1, 'one channel is live, the other is not');
  assert.equal(answer.live[0].id, 'dQw4w9WgXcQ', 'the video id comes from the redirect');
  assert.equal(answer.live[0].title, 'সরাসরি তাফসীর', 'and the title from oEmbed');
  assert.equal(answer.live[0].channel, 'DAWAH X', 'the channel keeps its name');
  assert.equal(answer.from, 'worker', 'the Worker says it was the one that asked');

  // A redirect to the channel page is what YouTube sends when nothing is live.
  const redirectedToChannel = answer.live.find((entry) => entry.channelId === CHANNELS[1].id);
  assert.equal(redirectedToChannel, undefined, 'a redirect to the channel is not a stream');

  // --- 2. the edge cache answers the next reader without a fetch ---------------
  // Clear the per-isolate memory first: with it warm, the module answers from
  // memory (which is the point of it) and never reaches the edge cache at all.
  // A cold isolate is what this step is about.
  liveNow.__resetMemory?.();
  seen = [];
  answer = await (await liveNow(request(), env, 'https://dawahx.example')).json();
  assert.equal(answer.from, 'cache', 'the second reader is answered from the cache');
  assert.equal(seen.length, 0, 'and YouTube is not asked again');
  assert.equal(cachePuts, 1, 'the first answer was put in the cache once');
  // Every branch answers the same shape — the client does not have to know which
  // one replied, and a reader hitting a warm isolate must not get a thinner answer.
  assert.equal(answer.v, 1, 'the cached answer carries the version too');
  assert.equal(answer.checked, CHANNELS.length, 'and the channel count');
  assert.ok(/^\d{4}-\d{2}-\d{2}T/.test(answer.updated), 'and its timestamp');

  // --- 3. a body that says isLive is a stream when no redirect came -----------
  liveNow.__resetMemory(); seen = []; cacheStore = null;
  const longVideo = 'b1Bn2CoPXlA';
  routes = {
    [liveUrl(CHANNELS[0].id)]: {
      status: 200,
      body: '<link rel="canonical" href="https://www.youtube.com/watch?v=' + longVideo + '">' + '"isLive":true',
    },
    [liveUrl(CHANNELS[1].id)]: { status: 200, body: 'channel page, nothing live' },
    [oembedUrl(longVideo)]: { status: 200, body: JSON.stringify({ title: 'জুমার খুতবা' }) },
  };
  answer = await (await liveNow(request(), env, 'https://dawahx.example')).json();
  assert.equal(answer.live.length, 1, 'the body flag is enough when the redirect is missing');
  assert.equal(answer.live[0].id, longVideo, 'with the canonical video id');

  // --- 4. the same flag on a page whose canonical has no id is NOT a stream ----
  liveNow.__resetMemory(); seen = []; cacheStore = null;
  routes = {
    // `isLive` appears in the markup of a channel page even when the channel is
    // not streaming, and a canonical without `v=` would give an empty id.
    [liveUrl(CHANNELS[0].id)]: { status: 200, body: '<link rel="canonical" href="https://www.youtube.com/channel/x">"isLive":true' },
    [liveUrl(CHANNELS[1].id)]: { status: 200, body: 'nothing' },
  };
  answer = await (await liveNow(request(), env, 'https://dawahx.example')).json();
  assert.equal(answer.live.length, 0, 'a flag with no video id is not a stream');

  // --- 5. every channel failing is an empty list, not an error ----------------
  liveNow.__resetMemory(); seen = []; cacheStore = null;
  routes = { '*': { status: 0 } };
  const failed = await liveNow(request(), env, 'https://dawahx.example');
  assert.equal(failed.status, 200, 'the route still answers 200');
  const failedBody = await failed.json();
  assert.deepEqual(failedBody.live, [], 'with an empty list, so the button hides rather than lies');

  // --- 6. a throwing fetch (a timeout) is the same quiet no -------------------
  liveNow.__resetMemory(); seen = []; cacheStore = null;
  routes = { '*': 'timeout' };
  const timedOut = await (await liveNow(request(), env, 'https://dawahx.example')).json();
  assert.deepEqual(timedOut.live, [], 'a timeout is not a stream');

  // --- 7. the answer is the shape live.js already reads ----------------------
  // live.js validates `id` with /^[A-Za-z0-9_-]{11}$/ and reads `updated`, `live`;
  // the cron's live.json carries `v` and `checked` too. Both must be present, or
  // the client would treat a good answer as malformed.
  liveNow.__resetMemory(); seen = []; cacheStore = null;
  routes = {
    [liveUrl(CHANNELS[0].id)]: { status: 302, location: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
    [liveUrl(CHANNELS[1].id)]: { status: 302, location: 'https://www.youtube.com/channel/' + CHANNELS[1].id },
    [oembedUrl('dQw4w9WgXcQ')]: { status: 200, body: JSON.stringify({ title: 'x' }) },
  };
  const shaped = await (await liveNow(request(), env, 'https://dawahx.example')).json();
  assert.equal(shaped.v, 1, 'the version field live.js expects');
  assert.ok(/^\d{4}-\d{2}-\d{2}T/.test(shaped.updated), 'an ISO timestamp, as the file has');
  assert.equal(shaped.checked, CHANNELS.length, 'and how many channels were asked');
  for (const entry of shaped.live) assert.ok(/^[\w-]{11}$/.test(entry.id), 'every id is a valid video id');

  // --- 8. CORS preflight, because the page is on another origin --------------
  const preflight = await liveNow(request('OPTIONS'), env, 'https://dawahx.example');
  assert.equal(preflight.status, 204, 'the preflight is answered');
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://dawahx.example',
    'for the allowed origin only');

  console.log('✓ «লাইভ দেখুন»: the Worker asks YouTube now — redirect, flag, failure and cache all behave');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
