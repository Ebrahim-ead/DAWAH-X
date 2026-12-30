/* DAWAH X — service worker.
   উদ্দেশ্য: পাতা দ্রুত খোলা (আগে থেকেই জমানো কপি) এবং ইন্টারনেট না থাকলেও আগে খোলা
            পাতা ও আগে পড়া লেখা দেখানো।
   নিয়ম: **পাতা** আগে জমানো কপি থেকে দেখানো হয় (সাথে সেটি পেছনে নতুন করে আনা হয় —
         stale-while-revalidate), তাই ক্লিকের পর অপেক্ষা করতে হয় না এবং নতুন সংস্করণও
         পরের খোলায় চলে আসে। প্রতিটি নতুন সংস্করণে VERSION বাড়ে, আর ইনস্টলেই সব পাতা
         নতুন করে আনা হয়, তাই একটি সংস্করণের ভেতরে পুরোনো কপি আটকে থাকে না।
         বাকি ফাইল (CSS/JS/JSON/ছবি) সব সময় আগে ইন্টারনেট থেকে — সেগুলো ছোট ও
         বদলালে সাথেই বদলাতে হয়।
   শুধু নিজের সাইটের ফাইল ও Google Fonts জমানো হয়।
   কোনো ফাইলের তালিকা বদলালে VERSION বাড়ান — পুরোনো জমা মুছে যায়। */
'use strict';
/* v195: `live.js` changed twice (PR #239 taught it to ask /live-now, PR #240 gave
   a file-only answer a 20-minute window). It is in PRECACHE, which is fetched
   once per VERSION at install — so until this number moved, a reader with the app
   already installed kept the older script and never asked the Worker at all. That
   is what «one channel is live but no button» looked like on 2026-12-11. Bump
   this whenever a PRECACHEd file changes, not only when the list does. */
/* v196: app.js now reloads an open page once when a new worker takes over — the
   half of the v195 fix that reaches a tab already on screen. */
/* v197: assistant.js now believes the Worker's own error_code without demanding a
   candidates list — the half of the 2026-12-11 «nothing answers» report that lives
   in the page. content-index.json / content-history.json move with every cron run,
   which is why this number has to travel with them. */
/* v234: the 140px empty band under the footer is gone on every page — style.css and
   effects.js changed together, so a tab holding the old shell must fetch both. */
const VERSION='v234';
const SHELL='dawahx-shell-'+VERSION;   /* পাতার কাঠামো: HTML, CSS, JS, লোগো (ইনস্টলের সময় আনা হয়) */
const PAGES='dawahx-pages-'+VERSION;   /* ব্যবহারের সময় আনা অন্য ফাইল */
const TEXTS='dawahx-texts-'+VERSION;   /* পড়া লেখা (texts/, rel/) */
const FONTS='dawahx-fonts-'+VERSION;
const SAVED='dawahx-saved-texts-v1'; /* explicitly saved records; survives shell upgrades */
const LIMIT={[PAGES]:120,[TEXTS]:300,[FONTS]:30};
const PRECACHE=[
 'index.html','about.html','services.html','questions.html','series.html','sources.html','recent.html','faq.html','fatwa.html',
 'videos.html','ask.html','answers.html','contact.html','read.html','saved.html','policy.html','credits-scripture.html','credits-books.html',
 '404.html','own-writing.html','submit-writing.html','suggest.html','search-all.html','islamic-books.html','islamic-book-collection.html','islamic-book-read.html','assistant-share.html',
 'activate.html','answers.js','own-writing.js','submit-writing.js','comments.js','suggestions.js','assistant-share.js','unified-search.js','islamic-books.js',
 'writing-markdown.js','own-writing.css','unified-search.css','islamic-books.css','islamic-books-hero.jpg','style.css','app.js','reader-assistant-search.js','reader-search-dialog.js','assistant.js',
 'assistant.css','assistant-logo.webp','tawk-chat.js','clarity.js','features.js','prayer-times.js','quote-card.js','series.js','read-outline.js','discovery.js',
 'effects.js','live.js','youtube-gallery.js','logo.webp','logo-dark.webp','logo-icon.webp','favicon.svg','hero.webp','hero-sm.webp',
 'hero.jpg','founder.webp','founder-sm.webp','fonts-arabic.css','manifest.webmanifest','stats.json','cross-links.json','islamic-books-catalog.js','content-index.json',
 'content-history.json','texts/index.json','admin.webmanifest'];
// These files form the minimum offline homepage; optional assets may fail.
/* Any file the reader needs to see a page and its top navigation. The console
   page (admin.html) is deliberately not critical: they are noindex
   and useless without a network, and a deploy where one of them 404s must not
   take the whole offline shell — and therefore the offline test — down with it. */
const CRITICAL=new Set(['./','index.html','style.css','app.js','effects.js']);
const FONT_HOSTS=['fonts.googleapis.com','fonts.gstatic.com'];
/* The offline shell is the only page a reader sees when nothing else can load,
   so it must not be the one page with a blank browser tab. The icon is inline
   SVG: a separate favicon request is exactly what cannot be relied on offline. */
const OFFLINE_ICON='<link rel="icon" href="data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#08151a"/><path d="M32 12l4.6 13.9H51l-11.6 8.4 4.4 13.6L32 39.5l-11.8 8.4 4.4-13.6L13 25.9h14.4z" fill="#f6c453"/></svg>')+'">';
const OFFLINE='<!doctype html><html lang="bn"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ইন্টারনেট সংযোগ নেই — DAWAH X</title>'+OFFLINE_ICON
 +'<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#08151a;color:#edf3fa;font-family:system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box">'
 +'<div style="max-width:420px"><h1 style="font-size:22px;color:#f6c453;margin:0 0 12px">ইন্টারনেট সংযোগ নেই</h1>'
 +'<p style="line-height:1.8;margin:0 0 18px">এই পাতাটি আগে খোলা হয়নি, তাই ইন্টারনেট ছাড়া দেখানো যাচ্ছে না। সংযোগ ফিরলে আবার চেষ্টা করুন।</p>'
 +'<p style="margin:0"><a href="'+self.registration.scope+'index.html" style="color:#ffe09a">হোম পেজে যান</a></p></div></body></html>';

self.addEventListener('install',event=>{
 /* একই সঙ্গে অল্প কয়েকটি অফলাইন ফাইল আনি, যাতে প্রথম পাতার ছবির সাথে ব্যান্ডউইথের প্রতিযোগিতা না হয়। */
 event.waitUntil(caches.open(SHELL).then(async cache=>{
  let next=0;const failed=[];
  const worker=async()=>{while(next<PRECACHE.length){const url=PRECACHE[next++];try{const res=await fetch(new Request(url,{cache:'reload'}));if(!res.ok)throw Error('HTTP failure');await cache.put(url,res)}catch(_){if(CRITICAL.has(url))failed.push(url)}}};
  await Promise.all(Array.from({length:3},worker));
  if(failed.length){await caches.delete(SHELL);throw Error('Critical offline shell unavailable: '+failed.join(', '))}
 }).then(()=>self.skipWaiting()));
});

self.addEventListener('activate',event=>{
 const keep=new Set([SHELL,PAGES,TEXTS,FONTS,SAVED]);
 event.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('dawahx-')&&!keep.has(n)).map(n=>caches.delete(n)))).then(()=>self.clients.claim()));
});

/* জমা নির্দিষ্ট সংখ্যার বেশি হলে সবচেয়ে পুরোনোগুলো বাদ */
const trim=name=>caches.open(name).then(cache=>cache.keys().then(keys=>{const extra=keys.length-(LIMIT[name]||100);
 return extra>0?Promise.all(keys.slice(0,extra).map(k=>cache.delete(k))):null})).catch(()=>{});
const store=(name,request,response)=>caches.open(name).then(cache=>cache.put(request,response)).then(()=>trim(name)).catch(()=>{});

/* How long a cached page may be shown without asking the network again. It
   matches the pages' Cache-Control and nothing more. */
const PAGE_FRESH=60*60*1000;
const STAMP='x-dawahx-cached';
/* The browser already sent If-None-Match, so a 304 has no body of its own; the
   copy kept in the cache is what the reader gets, and it needs a timestamp of its
   own, because the browser's own header on a 304 says nothing about when the file
   last changed. */
const withStamp=response=>{
 try{
  if(!response.body||typeof Response!=='function'||typeof Headers!=='function')return response;
  const headers=new Headers(response.headers);
  headers.set(STAMP,String(Date.now()));
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
 }catch(_){return response}
};
const freshEnough=response=>{
 /* A cached response whose headers cannot be read is treated as fresh: the page
    is still the one this version stored, and a missing timestamp must never mean
    "go to the network" on a phone with no signal. */
 let stamp=NaN;
 try{stamp=Number(response&&response.headers&&response.headers.get&&response.headers.get(STAMP))}catch(_){stamp=NaN}
 if(!stamp||Number.isNaN(stamp))return true;
 return Date.now()-stamp<PAGE_FRESH;
};
const fromCache=async(request,isPage,name)=>{
 // The network-first runtime cache may contain a newer version of a precached
 // file. Search it before the install-time shell and never use unrelated caches.
 const runtime=await caches.open(name),shell=await caches.open(SHELL);
 let hit=await runtime.match(request)||await shell.match(request);
 if(!hit&&name===TEXTS)hit=await (await caches.open(SAVED)).match(request);
 /* read.html?k=…: fall back to the cached page shell without its query. */
 if(!hit&&isPage)hit=await runtime.match(request,{ignoreSearch:true})||await shell.match(request,{ignoreSearch:true});
 if(!hit&&isPage&&new URL(request.url).pathname.endsWith('/'))hit=await runtime.match('index.html')||await shell.match('index.html');
 return hit;
};

self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 let url;try{url=new URL(request.url)}catch(_){return}
 if(url.protocol!=='https:'&&url.protocol!=='http:')return;
 if(request.headers.has('range'))return;

 /* ফন্ট (নিজের সাইটের fonts/ ফোল্ডার): জমানো থাকলে সেটিই, সাথে পেছনে নতুনটি আনা */
 if(url.origin===self.location.origin&&/\/fonts\/[^/]+\.woff2$/.test(url.pathname.toString())){
  event.respondWith(caches.open(FONTS).then(cache=>cache.match(request)).catch(()=>null).then(hit=>{
   const fresh=fetch(request).then(res=>{if(res&&res.ok)event.waitUntil(store(FONTS,request,res.clone()));return res});
   if(hit){event.waitUntil(fresh.catch(()=>{}));return hit}
   return fresh;
  }));
  return;
 }

 /* Google Fonts (পুরোনো জমানো কপি থাকলে): জমানো থাকলে সেটিই, সাথে পেছনে নতুনটি আনা */
 if(FONT_HOSTS.includes(url.hostname)){
  event.respondWith(caches.open(FONTS).then(cache=>cache.match(request)).catch(()=>null).then(hit=>{
   const fresh=fetch(request).then(res=>{if(res&&(res.ok||res.type==='opaque'))event.waitUntil(store(FONTS,request,res.clone()));return res});
   if(hit){event.waitUntil(fresh.catch(()=>{}));return hit}
   return fresh;
  }));
  return;
 }
 if(url.origin!==self.location.origin)return;          /* YouTube ইত্যাদি: হাত দেওয়া হয় না */

 const isPage=request.mode==='navigate';
 const path=url.pathname;
 /* live.json সবসময় ইন্টারনেট থেকে (কতক্ষণ লাইভ আছে তা জমানো কপিতে ঠিক থাকবে না) */
 if(/\/live\.json$/.test(path)){event.respondWith(fetch(request,{cache:'no-store'}).catch(()=>new Response('{"v":1,"live":[]}',{status:200,headers:{'Content-Type':'application/json'}})));return}
 const name=/\/(texts|rel)\/[^/]+\.json$/.test(path)?TEXTS:PAGES;
 /* Navigation: the cached page is served at once and refreshed in the background.
    A page the reader has opened before — or that app.js prefetched while the
    pointer sat on its link — opens on the next click without waiting for the
    network, and the fresh copy (new content, new pictures) is in place before
    the page after that. Nothing stale survives a deploy: a new VERSION installs
    a new shell, so the cached copy IS the current release. With no cached copy
    the network is the only way, and it is awaited, as before. */
 if(isPage){
  event.respondWith((async()=>{
   /* A cached page is served at once — but not forever. `staleWhileRevalidate`
      only inside the window promised by Cache-Control (an hour here), so a reader
      who opens the site again later gets a page that matches the assets now on
      disk. Outside that window the page is awaited from the network, with the
      cached copy as the offline fallback. A cached page that never expires was
      how a phone could show yesterday's markup beside today's stylesheet. */
   let hit=null;
   try{hit=await fromCache(request,true,name)}catch(_){hit=null}
   if(hit&&!freshEnough(hit))hit=null;
   const fresh=fetch(request).then(res=>{
    if(res&&res.ok&&res.type==='basic'){
     /* The stamped copy is only what goes into the cache; the reader gets the
        network's own response object, untouched. */
     event.waitUntil(store(name,request,withStamp(res.clone())));
    }
    return res;
   });
   if(hit){event.waitUntil(fresh.catch(()=>{}));return hit}
   try{return await fresh}
   catch(_){return new Response(OFFLINE,{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}})}
  })());
  return;
 }
 /* Everything else (CSS, JS, pictures, data) is still revalidated, but the
    answer for "did it change?" is a one-packet If-None-Match/If-Modified-Since
    question: GitHub Pages answers 304 Not Modified, and the browser then hands
    over the copy it kept — no file is downloaded again, so a repeat visit paints
    at once instead of re-downloading style.css and app.js. The response we give
    the page is a normal 200 built from the browser's own copy (a bare 304 is not
    a page asset), and a fresh 200 replaces the stored copy as before. */
 event.respondWith(
  /* `cache:'default'` here meant the browser's own HTTP cache answered for up to
     GitHub Pages' ten minutes — so a deploy could sit unused behind a stale
     `live.js` even after the new file was on the server, and the page would go on
     asking nothing. `no-cache` does not skip the cache: it asks the server, which
     answers 304 when nothing changed, exactly the one-packet question the comment
     below describes. A real change therefore arrives on the next load. */
  fetch(request,{cache:'no-cache'}).then(res=>{
   if(res&&res.ok&&res.type==='basic')event.waitUntil(store(name,request,res.clone()));
   return res;
  }).catch(async()=>{
   const hit=await fromCache(request,isPage,name).catch(()=>null);
   if(hit)return hit;
   return Response.error();
  })
 );
});
