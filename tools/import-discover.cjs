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
    /* পুরোনো ঠিকানার ধাঁচ, যাতে আগে-আনা লেখাগুলোও তালিকায় ধরা পড়ে */
    alt: /\/show\/[^/]+\/\d+$/,
    pages: page => 'https://www.response-to-anti-islam.com/bn/posts' + (page > 1 ? '?page=' + page : '')
  },
  ia: {
    code: 'ia', name: 'Islamic Authors', host: 'islamicauthors.com', kind: 'listing',
    item: /\/article\/[^/?#]+$/, sitemap: 'https://islamicauthors.com/sitemap.xml',
    pages: page => 'https://islamicauthors.com/article' + (page > 1 ? '?page=' + page : '')
  }
};

/* sitemap-এ article_details-এর সাথে শিরোনাম নেই; শিরোনাম আসে তালিকা-পাতা থেকে।
   তাই আত-তাহরীক/আল-ইতিছামেও তালিকা-পাতা পড়া হয় — সংখ্যা ও বিভাগ দুটোই। */
async function magazinePages(site, col) {
  const info = { issues: [], cats: [], pages: 0, errors: [] };
  const base = 'https://' + site.host;
  const r = await get(base + '/monthly_archive');
  if (r.status === 200) {
    for (const m of r.html.matchAll(/monthly_archive\/(\d+)/g)) if (!info.issues.includes(+m[1])) info.issues.push(+m[1]);
  } else info.errors.push('monthly_archive: HTTP ' + r.status);
  info.issues.sort((a, b) => a - b);
  const c = await get(base + '/category-list');
  if (c.status === 200) for (const m of c.html.matchAll(/category_archive\/(\d+)/g)) if (!info.cats.includes(+m[1])) info.cats.push(+m[1]);
  info.cats.sort((a, b) => a - b);
  /* সর্বশেষ সংখ্যা আগে: নতুন লেখা সাধারণত সেখানেই; তারপর বাকি সংখ্যা, তারপর বিভাগ */
  const issueOrder = [...info.issues].reverse();
  const issueList = info.issues.length > 24 ? issueOrder.slice(0, 24) : issueOrder;
  info.pagesOrder = [...issueList.map(n => ({ t: 'issue', n })), ...info.cats.map(n => ({ t: 'cat', n }))];
  for (const step of info.pagesOrder) {
    if (Date.now() > DEADLINE) { info.errors.push('সময় শেষ — ' + (step.t === 'issue' ? 'সংখ্যা ' : 'বিভাগ ') + step.n + '-এ থামা হয়েছে'); break; }
    const url = base + '/' + (step.t === 'issue' ? 'monthly_archive/' : 'category_archive/') + step.n;
    const p = await get(url);
    if (p.status !== 200) { info.errors.push(url.replace(base + '/', '') + ': HTTP ' + p.status); continue; }
    const found = links(p.html, url, /\/article_details\/\d+$/, { imgAlt: true });
    for (const l of found) col.add(l.u, l.t, '', site.name);
    info.pages++;
    if (step.t === 'issue') info.issuesDone = (info.issuesDone || 0) + 1;
    else info.catsDone = (info.catsDone || 0) + 1;
    await sleep(400);
  }
  return info;
}

async function listingPages(site, col) {
  const info = { pages: 0, errors: [] };
  for (let page = 1; page <= 500; page++) {
    if (Date.now() > DEADLINE) { info.errors.push('সময় শেষ — পাতা ' + page + '-এ থামা হয়েছে'); break; }
    const url = site.pages(page);
    const r = await get(url);
    /* 404/410 = তালিকা শেষ (সাইট শেষ পাতার পরে 404 দেয়), ব্যর্থতা নয় */
    if (r.status === 404 || r.status === 410) break;
    if (r.status !== 200) { info.errors.push('পাতা ' + page + ': HTTP ' + r.status); break; }
    const before = col.size;
    for (const l of links(r.html, url, site.item, { imgAlt: true })) {
      /* তালিকার শুরুতে ক্রমিক নম্বর ("০১ ") থাকলে বাদ */
      const t = (l.t || '').replace(/^[০-৯0-9]{1,3}\s+/, '');
      if (!t || t.length < 4) continue;
      let d = '';
      const at = r.html.indexOf(l.raw);
      const around = at >= 0 ? r.html.slice(at, at + l.raw.length + 700) : l.raw;
      const tm = /datetime=["']([^"']{6,40})["']/i.exec(around);
      if (tm) d = tm[1];
      col.add(l.u.replace(/\/+$/, ''), t, d, site.name);
    }
    info.pages = page;
    if (col.size === before) { info.errors.push('পাতা ' + page + ': নতুন লেখা নেই — তালিকা শেষ'); break; }
    if (!/href=["'][^"']*[?&]page=\d+/.test(r.html)) break;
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
        /* ১) সাইটম্যাপ = সাইটের সব লেখার ঠিকানা (শিরোনাম ছাড়া) — কিছু না হারানোর নিশ্চয়তা */
        const sm = await sitemap('https://' + site.host + '/sitemap.xml', u => site.item.test(u));
        entry.counts.sitemap = sm.urls.length;
        entry.errors.push(...sm.errors);
        for (const u of sm.urls) col.add(u, '', '', site.name);
        /* ২) তালিকা-পাতা = শিরোনাম (ও নতুন লেখা, যেটি এখনো সাইটম্যাপে ওঠেনি) */
        const info = await magazinePages(site, col);
        entry.errors.push(...info.errors);
        entry.totalIssues = info.issues.length;
        entry.issues = info.issues;
        entry.cats = info.cats;
        entry.counts.issues = info.issues.length;
        entry.counts.cats = info.cats.length;
        entry.counts.issuePages = info.issuesDone || 0;
        entry.counts.catPages = info.catsDone || 0;
      } else {
        const info = await listingPages(site, col);
        entry.errors.push(...info.errors);
        entry.counts.pages = info.pages;
      }
      entry.items = col.list();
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
