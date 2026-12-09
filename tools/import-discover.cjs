#!/usr/bin/env node
/* DAWAH X — উৎস সাইটগুলোর নিজের তালিকা (আর্কাইভ) পড়ে ঠিক করে "কোন লেখা এখনো আনা হয়নি"।
   texts/ ও ক্যাটালগ শুধু আগে-আনা লেখার তালিকা; তাই নতুন সংখ্যা/নতুন বিভাগের লেখা
   import-texts.cjs কখনো দেখতেই পেত না। এই ধাপ প্রতিটি সাইটের নিজের আর্কাইভ পাতা
   (monthly_archive/<n>, category_archive/<id>, /bn/posts?page=n, /article?page=n) হেঁটে
   সব লেখার শিরোনাম+ঠিকানা বের করে tools/discovered.json-এ রাখে; পরে
   `node tools/import-discovered.cjs` সেগুলো texts/ ফরম্যাটেই নামায়।

   চালানো: node tools/import-discover.cjs            (সব সাইট)
           node tools/import-discover.cjs at ai      (শুধু এই ক'টি)
           DISCOVER_MINUTES=40 node tools/import-discover.cjs   (সময়সীমা)
   নিয়ন্ত্রণ: tools/discover-request.json {"hosts":[...],"issues":[..],"cats":[..],"minutes":45}
   আউটপুট: tools/discovered.json {v,updated,sites:{<code>:{name,counts,errors,items:[{u,t,d,c}]}}} */
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'tools', 'discovered.json');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const REQ = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'discover-request.json'), 'utf8')); } catch (e) { return {}; }
})();
const MINUTES = +(process.env.DISCOVER_MINUTES || REQ.minutes || 45);
const DEADLINE = Date.now() + MINUTES * 60000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);

/* keyOfUrl — app.js ও import-texts.cjs-এর সাথে হুবহু এক */
const keyOfUrl = u => { try { u = decodeURI(u); } catch (e) {}
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0'); };

async function get(u, ms = 30000) {
  for (let a = 0; a < 3; a++) {
    try {
      const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
      const res = await fetch(u, { headers: { 'user-agent': UA, 'accept-language': 'bn,en;q=0.8' }, redirect: 'follow', signal: ac.signal });
      const html = await res.text(); clearTimeout(tm);
      if (res.status === 429 || res.status >= 500) { await sleep(4000 * (a + 1)); continue; }
      return { status: res.status, html, final: res.url };
    } catch (e) { await sleep(2500 * (a + 1)); }
  }
  return { status: 0, html: '' };
}

/* পাওয়া লেখার তালিকা — ঠিকানা ধরে একবারই */
function collector() {
  const map = new Map();
  return {
    add(u, t, d, c) {
      if (!u) return;
      const key = u.replace(/[?#].*$/, '').replace(/\/+$/, '');
      const old = map.get(key);
      const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
      if (old) { if (!old.t && t) old.t = clean(t); if (!old.d && d) old.d = clean(d); return; }
      map.set(key, { u: key, t: clean(t), d: clean(d), c: clean(c) });
    },
    list() { return [...map.values()]; },
    get size() { return map.size; }
  };
}

const attr = (tag, name) => { const m = new RegExp(name + '\\s*=\\s*["\']([^"\']*)["\']', 'i').exec(tag); return m ? m[1] : ''; };
const strip = s => String(s || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#\d+;/g, ' ').replace(/\s+/g, ' ').trim();
const decodeEnt = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');

/* একটি তালিকা-পাতার HTML থেকে <a> ধরে লেখার ঠিকানা বের করা */
function links(html, base, re) {
  const out = [];
  const A = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = A.exec(html))) {
    const href = decodeEnt(attr(m[1], 'href'));
    if (!href) continue;
    let abs; try { abs = new URL(href, base).href; } catch (e) { continue; }
    if (!re.test(abs)) continue;
    out.push({ u: abs, t: strip(m[2]), raw: m[0] });
  }
  return out;
}

/* ---- সাইটভিত্তিক তালিকা ---- */
const SITES = {};

/* at-tahreek.com / al-itisam.com / ikhlasbd.com: একই সফটওয়্যার (CodeIgniter) */
function codeigniter(code, host, name) {
  return {
    code, name, host,
    /* সংখ্যা (issue) — /monthly_archive-এর প্রতিটি লিংক */
    async issues() {
      const r = await get('https://' + host + '/monthly_archive');
      if (r.status !== 200) return { list: [], status: r.status };
      const seen = new Set();
      for (const l of links(r.html, 'https://' + host + '/', new RegExp('/monthly_archive/\\d+'))) {
        const m = /\/monthly_archive\/(\d+)/.exec(l.u); if (m) seen.add(+m[1]);
      }
      return { list: [...seen].sort((a, b) => a - b), status: r.status };
    },
    /* বিভাগ — /category-list (অথবা সাইটের নিজের category_archive লিংক) */
    async cats() {
      const r = await get('https://' + host + '/category-list');
      const seen = new Set();
      if (r.status === 200) for (const m of r.html.matchAll(/category_archive\/(\d+)/g)) seen.add(+m[1]);
      if (!seen.size) { const r2 = await get('https://' + host + '/'); for (const m of (r2.html || '').matchAll(/category_archive\/(\d+)/g)) seen.add(+m[1]); }
      return { list: [...seen].sort((a, b) => a - b), status: r.status };
    },
    async page(url, col, c) {
      const r = await get(url);
      if (r.status !== 200) return r.status;
      for (const l of links(r.html, url, new RegExp('/article_details/\\d+'))) {
        const t = l.t || (/<img\b[^>]*\balt=["']([^"']{4,200})["']/i.exec(l.raw) || [])[1] || '';
        col.add(l.u, t, '', c);
      }
      return 200;
    }
  };
}
SITES.at = codeigniter('at', 'at-tahreek.com', 'মাসিক আত-তাহরীক');
SITES.ai = codeigniter('ai', 'al-itisam.com', 'মাসিক আল-ইতিছাম');
SITES.ik = codeigniter('ik', 'ikhlasbd.com', 'মাসিক আল-ইখলাছ');

/* response-to-anti-islam.com: /bn/posts?page=N, প্রতিটি কার্ডে শিরোনাম+তারিখ */
SITES.ra = {
  code: 'ra', name: 'Response to Anti-Islam', host: 'www.response-to-anti-islam.com',
  async pages() {
    const col = collector(); const errors = []; let n = 0;
    for (let page = 1; page <= 400; page++) {
      if (Date.now() > DEADLINE) { errors.push('সময় শেষ — পাতা ' + page + '-এ থামা হয়েছে'); break; }
      const url = 'https://www.response-to-anti-islam.com/bn/posts' + (page > 1 ? '?page=' + page : '');
      const r = await get(url);
      /* 404/410 = তালিকা শেষ (কিছু সাইট শেষ পাতার পরে 404 দেয়), ব্যর্থতা নয় */
      if (r.status === 404 || r.status === 410) break;
      if (r.status !== 200) { errors.push('পাতা ' + page + ': HTTP ' + r.status); break; }
      const before = col.size;
      /* কার্ড: <a href=".../show/<slug>/<id>">…</a> — শিরোনাম কাছের h2/h3, তারিখ <time> বা লেখায় */
      for (const l of links(r.html, url, /\/show\//)) {
        const idm = /\/(\d{1,8})\/?$/.exec(l.u);
        const t = l.t || '';
        if (!idm || !t || t.length < 8) continue;
        let d = '';
        /* তারিখ কার্ডে (লিংকের বাইরে) থাকে: লিংকের পরের ৬০০ অক্ষরে <time datetime> */
        const at = r.html.indexOf(l.raw);
        const around = at >= 0 ? r.html.slice(at, at + l.raw.length + 600) : l.raw;
        const tm = /datetime=["']([^"']{6,40})["']/i.exec(around);
        if (tm) d = tm[1];
        col.add(l.u.replace(/\/+$/, ''), t, d, '');
      }
      if (col.size === before) { errors.push('পাতা ' + page + ': নতুন লেখা নেই — শেষ'); break; }
      n = page;
      const next = /rel=["']next["']/i.test(r.html) || /\?page=(\d+)/.test(r.html);
      if (!next) break;
      await sleep(700);
    }
    return { col, info: { pages: n }, errors };
  }
};

/* islamicauthors.com: /article?page=N — ক্রমিক সংখ্যাযুক্ত সূচি */
SITES.ia = {
  code: 'ia', name: 'Islamic Authors', host: 'islamicauthors.com',
  async pages() {
    const col = collector(); const errors = []; let n = 0;
    for (let page = 1; page <= 400; page++) {
      if (Date.now() > DEADLINE) { errors.push('সময় শেষ — পাতা ' + page + '-এ থামা হয়েছে'); break; }
      const url = 'https://islamicauthors.com/article' + (page > 1 ? '?page=' + page : '');
      const r = await get(url);
      /* 404/410 = তালিকা শেষ (কিছু সাইট শেষ পাতার পরে 404 দেয়), ব্যর্থতা নয় */
      if (r.status === 404 || r.status === 410) break;
      if (r.status !== 200) { errors.push('পাতা ' + page + ': HTTP ' + r.status); break; }
      const before = col.size;
      /* Svelte ওয়েবসাইট: <a class="list-row" href="/article/<slug>"> */
      for (const l of links(r.html, url, /^https:\/\/islamicauthors\.com\/article\/[^/?#]+$/)) {
        const t = l.t || '';
        if (!t || t.length < 4) continue;
        /* তালিকার শুরুতে ক্রমিক নম্বর ("০১ ") থাকে */
        col.add(l.u, t.replace(/^[০-৯0-9]{1,3}\s+/, ''), '', '');
      }
      if (col.size === before) { errors.push('পাতা ' + page + ': নতুন লেখা নেই — শেষ'); break; }
      n = page;
      if (!/href=["'][^"']*page=(\d+)/.test(r.html)) break;
      await sleep(600);
    }
    return { col, info: { pages: n }, errors };
  }
};

/* ---- মূল কাজ ---- */
(async () => {
  const want = new Set(process.argv.slice(2).filter(a => SITES[a]));
  if (!want.size) for (const c of (REQ.hosts || Object.keys(SITES))) if (SITES[c]) want.add(c);

  /* আগের ফল রাখা হয়, যাতে সময় শেষ হলেও সব সাইটের সর্বশেষ জানা তালিকা থাকে */
  let prev = { v: 1, sites: {} };
  try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) {}
  const result = { v: 1, updated: new Date().toISOString(), sites: { ...(prev.sites || {}) } };
  result.sites = {};

  for (const code of Object.keys(SITES)) {
    if (!want.has(code)) { if (prev.sites && prev.sites[code]) result.sites[code] = prev.sites[code]; continue; }
    const site = SITES[code];
    const t0 = Date.now();
    const entry = { name: site.name, items: [], errors: [], counts: {} };
    try {
      if (site.issues) {
        const col = collector();
        const is = await site.issues();
        const cs = await site.cats();
        entry.counts = { issues: is.list.length, cats: cs.list.length };
        const issueList = Array.isArray(REQ.issues) && REQ.issues.length ? REQ.issues : is.list;
        const catList = Array.isArray(REQ.cats) && REQ.cats.length ? REQ.cats : cs.list;
        log('[' + code + '] সংখ্যা ' + issueList.length + ' · বিভাগ ' + catList.length);
        /* সংখ্যা আগে (নতুন লেখা সাধারণত সেখানেই), তারপর বিভাগ */
        let done = 0;
        for (const n of issueList) {
          if (Date.now() > DEADLINE) { entry.errors.push('সময় শেষ — সংখ্যা ' + n + '-এ থামা হয়েছে'); break; }
          const st = await site.page('https://' + site.host + '/monthly_archive/' + n, col);
          if (st !== 200) entry.errors.push('সংখ্যা ' + n + ': HTTP ' + st);
          done++; entry.counts.issuesDone = done;
          await sleep(450);
        }
        for (const c of catList) {
          if (Date.now() > DEADLINE) { entry.errors.push('সময় শেষ — বিভাগ ' + c + '-এ থামা হয়েছে'); break; }
          const st = await site.page('https://' + site.host + '/category_archive/' + c, col);
          if (st !== 200) entry.errors.push('বিভাগ ' + c + ': HTTP ' + st);
          done++; entry.counts.catsDone = (entry.counts.catsDone || 0) + 1;
          await sleep(450);
        }
        entry.items = col.list();
      } else {
        const r = await site.pages();
        entry.items = r.col.list();
        entry.counts.pages = r.info.pages;
        entry.errors.push(...r.errors);
      }
      /* শিরোনহীন লেখা এখনই বাদ: শিরোনহীন তালিকা-লিংক আনা যায় না */
      entry.items = entry.items.filter(x => x.t && x.t.length >= 4);
      entry.counts.found = entry.items.length;
    } catch (e) {
      entry.errors.push('অপ্রত্যাশিত: ' + String(e && e.message || e).slice(0, 160));
    }
    entry.seconds = Math.round((Date.now() - t0) / 1000);
    entry.updated = new Date().toISOString();
    result.sites[code] = entry;
    log('[' + code + '] পাওয়া ' + (entry.counts.found || 0) + ' · ' + entry.seconds + 's · ত্রুটি ' + entry.errors.length);
  }
  fs.writeFileSync(OUT, JSON.stringify(result) + '\n');
  const totals = Object.fromEntries(Object.entries(result.sites).map(([k, v]) => [k, (v.items || []).length]));
  log('\nমোট: ' + JSON.stringify(totals));
})().catch(e => { console.error(e); process.exit(1); });
