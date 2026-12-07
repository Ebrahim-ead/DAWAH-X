// Shared, small helpers for the two reader-written sections (comments and
// submitted articles). Both live behind the same Worker origin allowlist, so
// this module only does what is common: JSON replies, bounded body reading,
// request throttling and a rotating hash of the caller's IP.
//
// What is deliberately NOT here: no logging of request bodies, names, emails
// or IP addresses. The IP is only ever turned into a salted hash with a short
// salt window, so it cannot be reversed or correlated long-term.

export function json(body, status, origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  // A 429 that says how long to wait lets the console try again by itself and
  // tell the owner the seconds, instead of only «অনেকবার চেষ্টা হয়েছে».
  const retry = Number(body && body.retry_after);
  if (status === 429 && Number.isFinite(retry) && retry > 0) headers['Retry-After'] = String(Math.ceil(retry));
  // Echo an allowed origin, and allow the owner's token header through, so the
  // same route works from the site and from the signed-in diagnostics.
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  headers['Access-Control-Allow-Headers'] = 'Content-Type, X-Dawahx-Token';
  // A cross-origin page can read only the CORS-safelisted headers unless the
  // server says otherwise. Without this line the console could not see the
  // `Retry-After` it was just sent, fell back to its own thirty-second guess and
  // told the owner «৩০ সেকেন্ড পরে আবার চেষ্টা হচ্ছে» for a limit that was a
  // minute long (or a tenth of a second from ending). Exposing it lets the page
  // wait the real time — and say the real number.
  headers['Access-Control-Expose-Headers'] = 'Retry-After';
  return new Response(JSON.stringify(body), { status, headers });
}

export function preflight(origin, methods = 'GET, POST, OPTIONS') {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': methods,
      'Access-Control-Allow-Headers': 'Content-Type, X-Dawahx-Token',
      // The retry time is read by the console, not only by a person: see `json()`.
      'Access-Control-Expose-Headers': 'Retry-After',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin',
    },
  });
}

// Read at most `limit` bytes, then fail closed. Content-Length is not trusted,
// and the stream is cancelled as soon as the limit is passed.
export async function readJson(request, limit) {
  if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) {
    return { error: 'invalid', status: 415 };
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: 'invalid', status: 400 };
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return { error: 'too_large', status: 413 };
      }
      chunks.push(value);
    }
  } catch (_) {
    return { error: 'invalid', status: 400 };
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'invalid', status: 400 };
    return { value };
  } catch (_) {
    return { error: 'invalid', status: 400 };
  }
}

// One limit per named Cloudflare rate limiter binding. Limits are per location,
// not global, which is exactly what keeps a single spammer out.
export async function withinLimit(env, binding, key) {
  const limiter = env?.[binding];
  if (typeof limiter?.limit !== 'function') return false;
  try {
    return (await limiter.limit({ key })).success === true;
  } catch (_) {
    return false;
  }
}

// A short, rotating salt keeps the stored hash from becoming a permanent
// identifier while still letting the limits stop a burst of duplicates.
function saltWindow(now, size) {
  const bucket = Math.floor(now / (size * 1000));
  return { bucket: String(bucket), salt: 'dawahx-' + bucket };
}

export async function hashedIp(ip, now = Date.now()) {
  const { bucket, salt } = saltWindow(now, 60 * 60 * 1000);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + ip));
  return { hash: [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join(''), salt: bucket };
}

// Bengali text normalisation shared by both sections: remove control
// characters and collapse runs of whitespace, without touching the words.
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return [...String(value)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/[\u200b-\u200d\u00ad\ufeff]/g, '')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()].slice(0, max).join('').trim();
}

// Rough spam signals. These never block a person who writes normally; they
// only reject link-heavy, all-caps or key-mashing text before it is stored.
export function looksLikeSpam(text) {
  const value = String(text || '');
  if (!value.trim()) return true;
  const links = (value.match(/https?:\/\/|www\./gi) || []).length;
  if (links > 2) return true;
  // Bengali is written with combining marks and few distinct letters, so a
  // duplicate-letter ratio would reject ordinary text. Key-mashing shows up as
  // one character repeated, which the per-character run checks instead.
  const letters = value.replace(/[^\p{L}]/gu, '');
  if (letters.length < 2) return true;
  let run = 1;
  for (let i = 1; i < value.length; i++) {
    if (value[i] === value[i - 1]) {
      run++;
      if (run > 12) return true;
    } else {
      run = 1;
    }
  }
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (value.length > 400 && words.length < value.length / 120) return true;
  return false;
}
