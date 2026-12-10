'use strict';
/* The search corpus stores 26,472 article keys as one 370,608-character string,
   and every lookup is a positional slice of 14 characters.

   This started as .substr(n*14, 14). When Node deprecated substr the obvious
   replacement .slice(n*14, n*14+14) looked identical — but it is not, for a
   non-numeric index: substr(NaN, 14) reads as (0, 14) and returns the first key,
   while slice(NaN, NaN) returns an empty string. An empty key turns into the URL
   "rel/.json", that request 404s, and the whole suggestion search returns null —
   the reader sees no matches at all, with no error message.

   So the start index goes through keyAt(), and this test pins both halves of the
   contract: a numeric index lands on the right key, and a broken index still
   lands on the first one instead of an empty string. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

assert(/const keyAt=n=>\{/.test(app), 'the positional lookup goes through one helper');

/* Evaluate the helper exactly as written in app.js. */
/* Brace-match the arrow body; the body contains semicolons, so a regex on ";"
   would cut it in half. */
const at = app.indexOf('const keyAt=n=>');
assert.ok(at >= 0, 'keyAt is defined');
let depth = 0, end = at, seen = false;
for (let i = app.indexOf('{', at); i < app.length; i++) {
  const ch = app[i];
  if (ch === '{') { depth++; seen = true; }
  else if (ch === '}') { depth--; if (seen && depth === 0) { end = i + 1; break; } }
}
/* Rebuild it as an arrow function, exactly as app.js declares it. */
const body = app.slice(app.indexOf('const keyAt=', at) + 'const keyAt='.length, end);
const keyAt = new Function('"use strict"; return (' + body + ');')();

const keys = '000012f9761f36' + '185d853e2426ae' + '11df79032aec67';
const read = (n) => keys.slice(keyAt(n), keyAt(n) + 14);

assert.equal(read(0), '000012f9761f36', 'record 0 reads the first key');
assert.equal(read(1), '185d853e2426ae', 'record 1 reads the second');
assert.equal(read(2), '11df79032aec67', 'record 2 reads the third');

/* The trap: every one of these used to be NaN*14, which slice turned into "". */
for (const broken of [NaN, undefined, null, 'abc', {}, Infinity, -Infinity, -1 * 14]) {
  const at = keyAt(broken);
  assert.ok(Number.isFinite(at) && at >= 0, 'a broken index must still give a usable start (' + String(broken) + ')');
  assert.equal(read(broken), '000012f9761f36',
    'a broken index falls back to the first key, never to an empty one (' + String(broken) + ')');
}

/* No site may still carry the unguarded form. */
assert(!/\.slice\(id\*14,14\)/.test(app), 'no unguarded slice(n*14, 14) is left');
/* Strip comments before looking for the deprecated call, so documentation that
   mentions it by name does not read as a use of it. */
const codeOnly = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
assert(!/\.substr\(/.test(codeOnly), 'and substr is gone from app.js');
assert.equal((app.match(/keys\.slice\(keyAt\(id\),keyAt\(id\)\+14\)/g) || []).length, 5,
  'all five positional lookups use the helper');

console.log('key lookup: a numeric index reads the right key and a broken index never yields an empty one');
