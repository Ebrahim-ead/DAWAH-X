#!/usr/bin/env node
'use strict';
/*
 * One command that prepares «নিজের লেখা» for the owner's editor.
 *
 * It does the three things the new section needs from Cloudflare, and nothing
 * that needs a password, a token or a dashboard:
 *
 *   1. checks that wrangler is available and that you are logged in;
 *   2. points both `wrangler.toml` files at the comments database — the
 *      owner's articles keep their tables there, beside the comments and the
 *      videos added from the panel, so there is no fifth database to create and
 *      no placeholder id that can refuse a Workers Build;
 *   3. applies `ai-worker/own-articles-schema.sql` to it.
 *
 * It never prints a secret and never touches ADMIN_PASSWORD. Deploying the
 * Worker afterwards (`npx wrangler deploy`) is a separate, deliberate step.
 *
 * Usage:
 *   node tools/setup-own-writing.cjs            # create if needed, then migrate
 *   node tools/setup-own-writing.cjs --check    # report only, change nothing
 */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const DB = 'dawahx_comments'; // the owner's tables live here (see comments-schema.sql)
const SCHEMA = path.join('ai-worker', 'own-articles-schema.sql');
const TOML_FILES = ['wrangler.toml', path.join('ai-worker', 'wrangler.toml')];
const PLACEHOLDER = 'REPLACE_WITH_DATABASE_ID'; // no longer used; kept for old checkouts

const args = process.argv.slice(2);
const checkOnly = args.includes('--check') || args.includes('-n');
const json = args.includes('--json');

function run(command, argv, options = {}) {
  const result = spawnSync(command, argv, {
    cwd: root,
    encoding: 'utf8',
    stdio: options.capture === false ? 'inherit' : 'pipe',
    shell: process.platform === 'win32',
    env: { ...process.env, NO_COLOR: '1', CI: checkOnly && !options.capture ? '1' : process.env.CI },
  });
  return {
    ok: result.status === 0 && !result.error,
    status: result.status,
    out: (result.stdout || '').trim(),
    err: (result.stderr || '').trim(),
    error: result.error,
  };
}

// wrangler may be installed locally, globally, or available through npx.
function wrangler() {
  const local = path.join(root, 'node_modules', '.bin', 'wrangler');
  if (fs.existsSync(local)) return { command: local, prefix: [] };
  const global = run('sh', ['-c', 'command -v wrangler']);
  if (global.ok && global.out) return { command: global.out.split('\n')[0], prefix: [] };
  return { command: 'npx', prefix: ['--yes', 'wrangler'] };
}

function currentIds() {
  const found = new Map();
  for (const file of TOML_FILES) {
    const full = path.join(root, file);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');
    // Grab the binding block that names our database, then its id.
    const block = text.split('[[d1_databases]]').find((part) => part.includes(`database_name = "${DB}"`));
    const id = block ? (block.match(/database_id\s*=\s*"([^"]*)"/) || [])[1] : undefined;
    found.set(file, { text, id });
  }
  return found;
}

function writeId(ids, databaseId) {
  const changed = [];
  for (const [file, entry] of ids) {
    if (!entry.text || entry.id === databaseId) continue;
    const next = entry.text.split('[[d1_databases]]').map((part) => {
      if (!part.includes(`database_name = "${DB}"`)) return part;
      return part.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${databaseId}"`);
    }).join('[[d1_databases]]');
    if (next !== entry.text) {
      fs.writeFileSync(path.join(root, file), next);
      changed.push(file);
    }
  }
  return changed;
}

function listDatabases(w) {
  const listing = run(w.command, [...w.prefix, 'd1', 'list', '--json']);
  if (listing.ok) {
    try {
      const parsed = JSON.parse(listing.out);
      const rows = Array.isArray(parsed) ? parsed : parsed?.result || [];
      return rows.map((row) => ({ name: row.name, id: row.uuid || row.id }));
    } catch (_) { /* fall through to the text listing */ }
  }
  const text = run(w.command, [...w.prefix, 'd1', 'list']);
  if (!text.ok) return null;
  const rows = [];
  for (const line of text.out.split('\n')) {
    const match = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/.exec(line);
    if (!match) continue;
    const name = /^\s*[│|]?\s*([a-z0-9_]+)\s/i.exec(line);
    rows.push({ name: name ? name[1] : '', id: match[1] });
  }
  return rows;
}

function log(message) { if (!json) console.log(message); }

(function main() {
  const report = { step: 'start', database: DB, id: null, created: false, migrated: false, files: [], ok: false, error: null };
  const finish = (extra) => {
    Object.assign(report, extra || {});
    if (json) console.log(JSON.stringify(report, null, 2));
    if (!report.ok && report.error && !json) {
      console.error('\n✗ ' + report.error);
      process.exitCode = 1;
    }
    return report;
  };

  const ids = currentIds();
  const declared = [...new Set([...ids.values()].map((entry) => entry.id).filter(Boolean))];
  const hasRealId = declared.some((id) => id !== PLACEHOLDER);

  const w = wrangler();
  log('«নিজের লেখা» সেটআপ\n');
  log('wrangler: ' + (w.prefix.length ? 'npx wrangler' : path.basename(w.command)));

  const who = run(w.command, [...w.prefix, 'whoami']);
  // wrangler exits 0 even when nobody is logged in, so read what it said.
  const signedOut = /not authenticated|wrangler login|CLOUDFLARE_API_TOKEN/i.test(who.out + who.err);
  if (!who.ok || signedOut) {
    return finish({
      step: 'auth',
      error: 'wrangler-এ লগইন নেই। আগে `npx wrangler login` চালান (অথবা CLOUDFLARE_API_TOKEN দিন), তারপর এই স্ক্রিপ্ট আবার চালান।\n'
        + 'কোনো পাসওয়ার্ড বা টোকেন এখানে লিখবেন না।',
    });
  }

  // Already configured and the database exists? Then only the schema is left.
  let databaseId = hasRealId ? declared.find((id) => id !== PLACEHOLDER) : null;
  const rows = listDatabases(w);
  if (!rows) return finish({ step: 'list', id: databaseId, error: 'Cloudflare থেকে D1 তালিকা আনা যায়নি। ইন্টারনেট বা wrangler সংস্করণ দেখুন।' });
  const existing = rows.find((row) => row.name === DB);
  if (existing) databaseId = existing.id;

  if (!databaseId) {
    if (checkOnly) return finish({ step: 'check', error: 'ডেটাবেস এখনও তৈরি হয়নি; --check ছাড়া চালালে এটি তৈরি হবে।' });
    log('ডেটাবেস তৈরি হচ্ছে: ' + DB + ' …');
    const created = run(w.command, [...w.prefix, 'd1', 'create', DB]);
    if (!created.ok) {
      return finish({ step: 'create', error: 'ডেটাবেস তৈরি করা যায়নি:\n' + (created.err || created.out || 'unknown error') });
    }
    report.created = true;
    const createdId = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(created.out + ' ' + created.err);
    databaseId = createdId ? createdId[1] : null;
    if (!databaseId) {
      const again = listDatabases(w);
      databaseId = again?.find((row) => row.name === DB)?.id || null;
    }
    if (!databaseId) return finish({ step: 'create', error: 'ডেটাবেস তৈরি হয়েছে কিন্তু তার id পাওয়া যায়নি। `npx wrangler d1 list` চালিয়ে id দুই wrangler.toml-এ বসান।' });
    log('তৈরি হয়েছে: ' + databaseId);
  } else {
    log('ডেটাবেস আগেই আছে: ' + databaseId);
  }

  if (report.created || !hasRealId) {
    const changed = checkOnly ? [] : writeId(ids, databaseId);
    report.files = changed;
    if (changed.length) log('id বসানো হয়েছে: ' + changed.join(', '));
    if (!changed.length && !hasRealId) {
      return finish({ step: 'write', id: databaseId, error: 'wrangler.toml-এ id বসানো যায়নি। হাতে database_id = "' + databaseId + '" বসান।' });
    }
  }

  if (checkOnly) {
    log('\nযা যা আছে ঠিক আছে। স্কিমা প্রয়োগ করতে --check ছাড়া চালান।');
    return finish({ step: 'check', id: databaseId, ok: true });
  }

  log('টেবিল তৈরি হচ্ছে (' + SCHEMA + ') …');
  const migrated = run(w.command, [...w.prefix, 'd1', 'execute', DB, '--remote', '--file=' + SCHEMA]);
  if (!migrated.ok) {
    return finish({ step: 'migrate', id: databaseId, error: 'স্কিমা প্রয়োগ করা যায়নি:\n' + (migrated.err || migrated.out || 'unknown error') });
  }
  report.migrated = true;

  log('\n✓ সব প্রস্তুত।');
  log('  এখন চালান:  npx wrangler deploy');
  log('  তারপর admin.html খুলে «নিজের লেখা» বিভাগে প্রথম লেখাটি লিখুন।');
  log('  ADMIN_PASSWORD সেট করা আছে কিনা Cloudflare ড্যাশবোর্ডে একবার দেখে নিন — সেটি ছাড়া এডিটর খুলবে না।');
  return finish({ step: 'done', id: databaseId, ok: true });
})();
