#!/usr/bin/env node
/* DAWAH X — উৎস সাইটগুলোর নিজের সাইটম্যাপ (ও তালিকা-পাতা) পড়ে ঠিক করা: কোন লেখা এখনো আনা হয়নি।
   ক্যাটালগ (app.js QS/FT + *-catalog-part-*.js) শুধু আগে-আনা লেখার তালিকা; নতুন সংখ্যা,
   নতুন বিভাগ বা পুরোনো আর্কাইভের বাদ-পড়া লেখা সেখানে নেই। এই ধাপ প্রতিটি সাইটের
   sitemap.xml (Children-of-Ur / Next.js) হাঁটে, যেখানে সাইটের **সব** ঠিকানা থাকে,
   এবং articles/issues/categories-সহ পূর্ণ তালিকা tools/discovered.json-এ রাখে।

   চালানো: node tools/import-discover.cjs              (সব সাইট)
           node tools/import-discover.cjs at ra        (শুধু এই ক'টি)
           DISCOVER_MINUTES=40 node tools/import-discover.cjs
   নিয়ন্ত্রণ: tools/discover-request.json {"hosts":[...],"minutes":45,"deep":["at","ai","ik"]}
   আউটপুট: tools/discovered.json
     {v,updated,sites:{<code>:{name,items:[{u,t,d,c}],issues:[n],cats:[n],errors:[],counts:{},...}}} */
'use strict';
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'discovered.json');
const UA = 'DAWAH X library import (+https://github.com/Ebrahim-ead/DAWAH-X)';
const REQ = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'discover-request.json'), 'utf8')); } catch (e) { return {}; } })();
const MINUTES = +(process.env.DISCOVER_MINUTES || REQ.minutes || 45);
const DEADLINE = Date.now() + MINUTES * 60000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);

async function get(u, ms = 45000) {
  let last = '';
  for (let a = 0; a < 3; a++) {
    try {
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
      const res = await fetch(u, { headers: { 'user-agent': UA, 'accept-language': 'bn,en;q=0.8' }, redirect: 'follow', signal: ac.signal });
      const html = await res.text(); clearTimeout(tm);
      if (res.status === 429 || res.status >= 500) { last = 'HTTP ' + res.status; await sleep(3000 * (a + 1)); continue; }
      return { status: res.status, html, final: res.url };
    } catch (e) { last = String(e && e.message || e).slice(0, 90); await sleep(2000 * (a + 1)); }
  }
  return { status: 0, html: '', err: last };
}

const strip = s => String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d)).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const decodeEnt = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
const norm = u => { try { return decodeURIComponent(u); } catch (e) { return u; } };

/* যেসব ঠিকানা সাইটে আর নেই (বাদ পড়া নয়, ওখানে লেখাই নেই — ফরম, বিজ্ঞাপন, মুছে ফেলা)।
   বারবার আনার চেষ্টা না করে তালিকা থেকে বাদ রাখা হয়; tools/discovered-skip.json-এ জমা থাকে। */
const SKIP_FILE = path.join(__dirname, 'discovered-skip.json');
const SKIP = (() => {
  try {
    const j = JSON.parse(fs.readFileSync(SKIP_FILE, 'utf8'));
    return new Set((Array.isArray(j) ? j : j.urls || []).map(u => norm(u).replace(/[?#].*$/, '').replace(/\/+$/, '')));
  } catch (e) { return new Set(); }
})();

/* সাইটম্যাপ: <loc> তালিকা (sitemapindex হলে ভিতরের প্রতিটি সাইটম্যাপও পড়া হয়) */
async function sitemap(root, filter) {
  const urls = [], errors = [], seen = new Set();
  const queue = [root];
  while (queue.length) {
    if (Date.now() > DEADLINE) { errors.push('সময় শেষ — সাইটম্যাপের বাকি অংশ পড়া হয়নি'); break; }
    const sm = queue.shift();
    if (seen.has(sm)) continue;
    seen.add(sm);
    const r = await get(sm);
    if (r.status !== 200) { errors.push(sm.replace(/^https:\/\//, '') + ': HTTP ' + r.status); continue; }
    const locs = [...r.html.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => decodeEnt(m[1]));
    if (/<sitemapindex/i.test(r.html)) { for (const l of locs) if (!seen.has(l)) queue.push(l); continue; }
    for (const l of locs) if (filter(l)) urls.push(l);
    await sleep(300);
  }
  return { urls, errors };
}

/* তালিকা-পাতার HTML থেকে <a> ধরে লেখা (url, শিরোনাম) */
function links(html, base, re, opts = {}) {
  const out = [];
  const A = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = A.exec(html))) {
    const href = decodeEnt((/href\s*=\s*["']([^"']*)["']/i.exec(m[1]) || [])[1] || '');
    if (!href) continue;
    let abs; try { abs = new URL(href, base).href; } catch (e) { continue; }
    if (!re.test(abs)) continue;
    let t = strip(m[2]);
    if (!t && opts.imgAlt) t = (/<img\b[^>]*\balt=["']([^"']{4,200})["']/i.exec(m[0]) || [])[1] || '';
    out.push({ u: abs, t, raw: m[0] });
  }
  return out;
}

function collector() {
  const map = new Map();
  return {
    add(u, t, d, c) {
      if (!u) return;
      const key = norm(u).replace(/[?#].*$/, '').replace(/\/+$/, '');
      const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
      const old = map.get(key);
      if (old) { if (!old.t && t) old.t = clean(t); if (!old.d && d) old.d = clean(d); if (!old.c && c) old.c = clean(c); return; }
      map.set(key, { u: key, t: clean(t), d: clean(d), c: clean(c) });
    },
    list() { return [...map.values()]; },
    get size() { return map.size; }
  };
}

/* ---- সাইটভিত্তিক নিয়ম ----
   magazine: একই সফটওয়্যার (CodeIgniter) — sitemap-এ article_details + category_archive + monthly_archive
   listing : Svelte/Next তালিকা-পাতা, sitemap-এ প্রতিটি লেখার ঠিকানা নেই */
const SITES = {
  at: { code: 'at', name: 'মাসিক আত-তাহরীক', host: 'at-tahreek.com', kind: 'magazine', item: /\/article_details\/\d+$/ },
  ai: { code: 'ai', name: 'মাসিক আল-ইতিছাম', host: 'al-itisam.com', kind: 'magazine', item: /\/article_details\/\d+$/ },
  ik: { code: 'ik', name: 'মাসিক আল-ইখলাছ', host: 'ikhlasbd.com', kind: 'magazine', item: /\/article_details\/\d+$/ },
  ra: {
    code: 'ra', name: 'Response to Anti-Islam', host: 'www.response-to-anti-islam.com', kind: 'listing',
    /* লেখার ঠিকানা /bn/posts/<id>/<slug> (আগের রেকর্ডে /show/<slug>/<id>) */
    item: /\/bn\/posts\/\d+\/[^/]+$/,
    pages: page => 'https://www.response-to-anti-islam.com/bn/posts' + (page > 1 ? '?page=' + page : ''),
    /* কার্ডের লেখায় আগে বিভাগের ব্যাজ বসে ("রাসুলুল্লাহ (ﷺ) … জবাব নবী(ﷺ) …");
       শিরোনাম বুঝতে ব্যাজটুকু বাদ দেওয়া হয় (ব্যাজ = bg-brand-100 বাক্সের লেখা) */
    card(t, html, raw) {
      const at = html.indexOf(raw);
      const card = at >= 0 ? html.slice(Math.max(0, html.lastIndexOf('<article', at)), at + raw.length + 1500) : raw;
      /* শিরোনাম: একই কার্ডের h3-এর ভেতরের সবচেয়ে বড় লিংক (আসল সাইটে h3-এর ভেতরে
         একটি ফাঁকা লিংকও থাকে; ছোট/ফাঁকা টুকরো নয়, portanto বড়টি) */
      const h = /<h3\b[^>]*>([\s\S]*?)<\/h3>/i.exec(card);
      if (h) {
        const inH = [...h[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(m => strip(m[2])).filter(Boolean);
        if (inH.length) {
          const best = inH.sort((a, b) => b.length - a.length)[0];
          /* h3-এর লেখা = শিরোনাম; কিন্তু তালিকায় ব্যাজ+শিরোনাম জোড়া লাগা থাকলে
             রেঞ্জও বেশি — তখন শিরোনাম-লিংকটির লেখাই নেওয়া হয় */
          return best;
        }
      }
      /* h3 না থাকলে: কার্ডের শুরুতে বসা বিভাগ-ব্যাজটুকু বাদ */
      const bg = /class=["'][^"']*bg-brand-100[^"']*["'][^>]*>([\s\S]*?)<\//i.exec(card);
      const badge = bg ? strip(bg[1]) : '';
      let x = String(t || '');
      if (badge && x.startsWith(badge)) x = x.slice(badge.length).trim();
      return x || badge;
    }
  },
  ia: {
    code: 'ia', name: 'Islamic Authors', host: 'islamicauthors.com', kind: 'listing',
    item: /\/article\/[^/?#]+$/, next: /[?&]page=\d+/,
    pages: page => 'https://islamicauthors.com/article' + (page > 1 ? '?page=' + page : ''),
    /* কার্ডে বিভাগ · শিরোনাম · লেখক · পাঠের সময় একসাথে থাকে; শিরোনাম আলাদা করা হয় */
    card(t, html, raw) {
      const at = html.indexOf(raw);
      const card = at >= 0 ? html.slice(Math.max(0, html.lastIndexOf('<a', at)), at + raw.length + 1200) : raw;
      const m = /class=["'][^"']*\blist-title\b[^"']*["'][^>]*>([\s\S]*?)<\//i.exec(card);
      if (m) return strip(m[1]);
      return String(t || '').split(/(?:\s{2,}|\b\d+\s*মিনিট\b)/)[0];
    }
  }
};

/* আত-তাহরীক / আল-ইতিছাম / আল-ইখলাছ: প্রতি সংখ্যার (monthly_archive/<n>) পাতায়
   সেই সংখ্যার সব লেখা থাকে — শিরোনাম ও লেখকের নামসহ। সংখ্যাগুলো ক্রমিক (১ … সর্বশেষ),
   তাই ১ থেকে সর্বশেষ পর্যন্ত হাঁটলেই সাইটের পুরো আর্কাইভ দেখা হয়। বিভাগ-পাতা
   (category_archive) কোনো ক্রমে সাজানো নয় (পাতা-ভাগও নেই), তাই তার দরকার নেই;
   কোনো লেখা কোনো সংখ্যায় না থাকলে সাইটম্যাপ সেটি ধরে। */
async function magazinePages(site, col) {
  const info = { issues: [], errors: [], pages: 0, latest: 0 };
  const base = 'https://' + site.host;
  const nums = new Set();
  /* ১) সর্বশেষ সংখ্যা: /monthly_archive-এর লিংক + সাইটম্যাপ + এগিয়ে খোঁজা */
  const r = await get(base + '/monthly_archive');
  if (r.status === 200) for (const m of r.html.matchAll(/monthly_archive\/(\d+)/g)) nums.add(+m[1]);
  else info.errors.push('monthly_archive: HTTP ' + r.status);
  let latest = Math.max(0, ...nums);
  for (let k = 1; k <= 24 && Date.now() < DEADLINE; k++) {
    const rr = await get(base + '/monthly_archive/' + (latest + k));
    if (rr.status !== 200) break;
    latest += 1;
    await sleep(300);
  }
  info.latest = latest;
  info.issues = Array.from({ length: latest }, (_, i) => i + 1);
  /* ২) নতুন সংখ্যা আগে, তারপর পুরোনো — সময় শেষ হলে নতুন লেখা আগে পাওয়া যায় */
  const order = [...info.issues].reverse();
  for (const n of order) {
    if (Date.now() > DEADLINE) { info.errors.push('সময় শেষ — সংখ্যা ' + n + '-এ থামা হয়েছে (পুরোনো সংখ্যা বাকি)'); break; }
    const url = base + '/monthly_archive/' + n;
    const p = await get(url);
    if (p.status === 404 || p.status === 410) continue;
    if (p.status !== 200) { info.errors.push('সংখ্যা ' + n + ': HTTP ' + p.status); continue; }
    for (const l of links(p.html, url, /\/article_details\/\d+$/, { imgAlt: true })) {
      /* তালিকার লিংকে "শিরোনাম - লেখক" থাকে; শিরোনামের অংশটুকু রাখা হয়
         (লেখকের নামে ড. / মো. থাকায় ৪০ অক্ষরের সীমা ধরে না, তাই শেষ '-' পর্যন্ত) */
      const t = (l.t || '').replace(/\s+-\s+[^-]{2,90}$/, '').replace(/\s+-\s+\S.*$/, '');
      col.add(l.u, t, '', site.name);
    }
    info.pages++;
    await sleep(400);
  }
  return info;
}

/* তালিকা-পাতা: "পরবর্তী" লিংক ধরে ধরে হাঁটা (কোনো সাইট ?page=N দিলেও একই পাতা দেয়,
   তাই URL অনুমান করা হয় না — সাইটের নিজের লিংকই অনুসরণ করা হয়)। */
async function listingPages(site, col) {
  const info = { pages: 0, errors: [], last: '' };
  let url = site.pages(1), seen = new Set();
  while (url && info.pages < 2000) {
    if (Date.now() > DEADLINE) { info.errors.push('সময় শেষ — পাতা ' + (info.pages + 1) + '-এ থামা হয়েছে'); break; }
    if (seen.has(url)) break;
    seen.add(url);
    const r = await get(url);
    /* 404/410 = তালিকা শেষ (সাইট শেষ পাতার পরে 404 দেয়), ব্যর্থতা নয় */
    if (r.status === 404 || r.status === 410) break;
    if (r.status !== 200) { info.errors.push('পাতা ' + (info.pages + 1) + ': HTTP ' + r.status); break; }
    const before = col.size;
    for (const l of links(r.html, url, site.item, { imgAlt: true })) {
      let t = l.t || '';
      if (site.card) t = site.card(t, r.html, l.raw);
      /* তালিকার শুরুতে ক্রমিক নম্বর ("০১ ") থাকলে বাদ */
      t = t.replace(/^[০-৯0-9]{1,3}\s+/, '');
      if (!t || t.length < 4) continue;
      let d = '';
      const at = r.html.indexOf(l.raw);
      const around = at >= 0 ? r.html.slice(at, at + l.raw.length + 700) : l.raw;
      const tm = /datetime=["']([^"']{6,40})["']/i.exec(around);
      if (tm) d = tm[1];
      col.add(l.u.replace(/\/+$/, ''), t, d, site.name);
    }
    info.pages++;
    info.last = url;
    if (col.size === before) { info.errors.push('পাতা ' + info.pages + ': নতুন লেখা নেই — তালিকা শেষ'); break; }
    /* সাইটের নিজের "পরবর্তী" লিংক (rel="next" নয়, pagination-এর শেষ লিংকও হতে পারে) */
    const tags = [...r.html.matchAll(/<a\b([^>]*)>/gi)].map(m => m[1]);
    let next = tags.find(a => /\brel=["']next["']/i.test(a)) || '';
    if (!next && site.next) next = tags.find(a => site.next.test(decodeEnt((/href\s*=\s*["']([^"']+)["']/i.exec(a) || [])[1] || ''))) || '';
    const nx = decodeEnt((/href\s*=\s*["']([^"']+)["']/i.exec(next) || [])[1] || '');
    url = nx ? (() => { try { return new URL(nx, url).href; } catch (e) { return ''; } })() : '';
    await sleep(600);
  }
  return info;
}

(async () => {
  const want = process.argv.slice(2).filter(a => SITES[a]);
  const targets = want.length ? want : (REQ.hosts && REQ.hosts.length ? REQ.hosts.filter(c => SITES[c]) : Object.keys(SITES));

  let prev = { v: 1, sites: {} };
  try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) {}
  const result = { v: 1, updated: new Date().toISOString(), sites: {} };

  for (const code of Object.keys(SITES)) {
    /* এই রানে যেটি পড়া হচ্ছে না, তার সর্বশেষ জানা তালিকা অপরিবর্তিত থাকে */
    if (!targets.includes(code)) { if (prev.sites && prev.sites[code]) result.sites[code] = prev.sites[code]; continue; }
    const site = SITES[code];
    const t0 = Date.now();
    const col = collector();
    const entry = { name: site.name, items: [], errors: [], counts: {} };
    try {
      if (site.kind === 'magazine') {
        /* ১) সংখ্যা ধরে ধরে পুরো আর্কাইভ (শিরোনামসহ) */
        const info = await magazinePages(site, col);
        /* ২) সাইটম্যাপ = কোনো সংখ্যায় না-থাকা লেখাও (শিরোনাম ছাড়া; পরে বাদ যায়) */
        const sm = await sitemap('https://' + site.host + '/sitemap.xml', u => site.item.test(u));
        entry.counts.sitemap = sm.urls.length;
        entry.errors.push(...sm.errors);
        for (const u of sm.urls) col.add(u, '', '', site.name);
        entry.errors.push(...info.errors);
        entry.totalIssues = info.issues.length;
        entry.counts.issues = info.issues.length;
        entry.counts.issuePages = info.pages;
        entry.latestIssue = info.latest;
      } else {
        const info = await listingPages(site, col);
        entry.errors.push(...info.errors);
        entry.counts.pages = info.pages;
      }
      entry.items = col.list().filter(x => !SKIP.has(norm(x.u).replace(/[?#].*$/, '').replace(/\/+$/, '')));
      /* সাইট এই রানে উত্তর দেয়নি (বা তালিকা আগের চেয়ে অনেক ছোট এসেছে) — পুরোনো তালিকাই রাখা হয়,
         নইলে একটা ব্যর্থ রানে আগে পাওয়া শত শত লেখার ঠিকানা হারিয়ে যায় */
      const keep = prev.sites && prev.sites[code] && Array.isArray(prev.sites[code].items) ? prev.sites[code].items : [];
      if (keep.length && entry.items.length < keep.length * 0.8) {
        entry.errors.push('এই রানে তালিকা ছোট এসেছে (' + entry.items.length + ' ≤ ' + Math.floor(keep.length * 0.8) +
          ') — আগের তালিকা (' + keep.length + ') অপরিবর্তিত রাখা হলো');
        entry.items = keep;
        entry.stale = true;
      }
      entry.counts.listed = entry.items.length;
      entry.counts.found = entry.items.filter(x => x.t && x.t.length >= 4).length;
    } catch (e) {
      entry.errors.push('অপ্রত্যাশিত: ' + String(e && e.stack || e).slice(0, 200));
    }
    entry.seconds = Math.round((Date.now() - t0) / 1000);
    entry.updated = new Date().toISOString();
    result.sites[code] = entry;
    log('[' + code + '] ' + JSON.stringify(entry.counts) + ' · ' + entry.seconds + 's · ত্রুটি ' + entry.errors.length);
    for (const e of entry.errors.slice(0, 6)) log('   · ' + e);
  }
  fs.writeFileSync(OUT, JSON.stringify(result) + '\n');
  log('\nমোট: ' + JSON.stringify(Object.fromEntries(Object.entries(result.sites).map(([k, v]) => [k, (v.items || []).length]))));
})().catch(e => { console.error(e); process.exit(1); });
