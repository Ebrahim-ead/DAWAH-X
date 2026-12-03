'use strict';
// Two promises about a bad connection, and one about the tab being closed by
// accident:
//
//   1. when the browser says there is no connection, a failing action's line says
//      so — «আবার চেষ্টা করুন» alone is advice nobody can follow offline;
//   2. the connection coming back is said out loud and the list is read again,
//      once, without the owner pressing anything;
//   3. the editor's text survives a closed tab (localStorage) while the secret
//      that unlocks the panel never goes there — a draft is text, the password is
//      not.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const admin = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
const draft = fs.readFileSync(path.join(root, 'admin-draft.js'), 'utf8');
const session = fs.readFileSync(path.join(root, 'admin-session.js'), 'utf8');

// --- 1. offline is said, in one place ---------------------------------------
assert(/navigator\.onLine === false/.test(admin), 'the console asks the browser whether it is online');
assert(/ইন্টারনেট সংযোগ নেই বলে মনে হচ্ছে/.test(admin), 'and has one sentence for it, in Bengali');
// The sentence is added by say(), which every status line goes through; it may
// never replace the failing request's own sentence (that one names the cause).
assert(/function say\(target, text, tone\)/.test(admin));
const sayBody = admin.slice(admin.indexOf('function say(target, text, tone)'), admin.indexOf('function say(target, text, tone)') + 900);
assert(/tone === 'error'/.test(sayBody), 'only failures get the connection hint');
assert(/text = text \+ ' ' \+ OFFLINE/.test(sayBody), 'the hint is appended, never substituted');
assert(/text\.includes\('ইন্টারনেট সংযোগ নেই'\)/.test(sayBody), 'and not said twice when the caller already said it');

// --- 2. the way back ---------------------------------------------------------
assert(/addEventListener\('online'/.test(admin), 'the page listens for the connection returning');
assert(/addEventListener\('offline'/.test(admin), 'and for it going away');
const onlineBlock = admin.slice(admin.indexOf("addEventListener('online'"), admin.indexOf("addEventListener('online'") + 800);
assert(/await load\(\)/.test(onlineBlock), 'the list that failed is read again by itself');
assert(/সংযোগ ফিরেছে/.test(onlineBlock), 'and the owner is told');

// --- 3. drafts outlive the tab, secrets do not -------------------------------
assert(/localStorage/.test(draft), 'a closed tab does not take the draft with it');
assert(/sessionStorage/.test(draft), 'this tab\'s copy is still read first');
// The header may explain the choice; the code must not carry it out.
assert(!/localStorage\s*\./.test(session), 'the password never reaches localStorage');
const draftSources = draft + admin;
assert(!/localStorage[^;]{0,120}(password|session)/i.test(draftSources), 'nothing about the session is written there');

console.log('offline and drafts: no connection is said out loud, the way back re-reads by itself, and text outlives the tab while the password does not');
