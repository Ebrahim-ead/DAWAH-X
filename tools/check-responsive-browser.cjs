#!/usr/bin/env node
'use strict';
// Browser smoke test against the GitHub Pages project subpath. No real form
// submission, external video playback, or network access to third parties.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
 let url;try{url=decodeURIComponent(new URL(req.url,'http://localhost').pathname)}catch{res.writeHead(400).end();return}
 if(!url.startsWith('/DAWAH-X/')){res.writeHead(404).end();return}
 const file=path.resolve(root,url.slice('/DAWAH-X/'.length)||'index.html');
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
 fs.readFile(file,(err,data)=>{if(err){res.writeHead(404).end();return}res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(data)});
});
// The header menu, in order: eight plain links (হোম · কুরআন · হাদিস · বই ·
// ইসলামিক প্রশ্নোত্তর · প্রশ্নোত্তর · ভিডিও · যোগাযোগ). There is no dropdown: the
// library of published fatwas and the reader's own questions are two sections, so
// they are two entries. The gold ask button in the actions is the shortcut to the
// form, and about/services stay in the footer.
const expectedMenu=['index.html','quran.html','hadith.html','islamic-books.html','fatwa.html','answers.html','videos.html','contact.html'];
// «প্রশ্ন করুন» is in the phone drawer only: the desktop bar already carries the
// gold button to the same form, so the line is hidden there.
const drawerMenu=['ask.html'];
const checkOverflow=async(page,label)=>{
 const sizes=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
 assert(sizes.scroll<=sizes.width+1,`${label}: horizontal overflow ${sizes.scroll-sizes.width}px`);
};
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser,page;
 try{
  const base=`http://127.0.0.1:${server.address().port}/DAWAH-X/`;
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',args:['--no-sandbox']});
  for(const width of [320,390,768,1280])for(const theme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
   let response='true',submissions=[],assistantRequests=[],prayerAvailable=true;
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='127.0.0.1')return route.continue();
    if(url.hostname==='api.aladhan.com'){
     assert.equal(url.searchParams.get('latitude'),'23.7104');assert.equal(url.searchParams.get('longitude'),'90.40744');assert.equal(url.searchParams.get('method'),'1');assert.equal(url.searchParams.get('school'),'0');
     const headers={'Access-Control-Allow-Origin':'*'};if(!prayerAvailable)return route.fulfill({status:503,headers});
     const match=/\/calendar\/(\d{4})\/(\d+)$/.exec(url.pathname);assert(match);const year=+match[1],month=+match[2];
     const names=['Fajr','Sunrise','Dhuhr','Asr','Maghrib','Isha'],values=['05:10','06:25','11:50','15:00','17:20','18:40'];
     const data=Array.from({length:new Date(Date.UTC(year,month,0)).getUTCDate()},(_,i)=>({date:{gregorian:{date:String(i+1).padStart(2,'0')+'-'+String(month).padStart(2,'0')+'-'+year}},timings:Object.fromEntries(names.map((name,j)=>[name,values[j]+' (+06)'])),meta:{timezone:'Asia/Dhaka',latitude:23.7104,longitude:90.40744,method:{id:1,params:{Fajr:18,Isha:18}},school:'STANDARD',offset:Object.fromEntries(names.map(name=>[name,0]))}}));
     return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify({code:200,data})});
    }
    if(url.hostname==='dawahx-assistant.www-mdrazu55555.workers.dev'){
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'};
     if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
     /* «সাইট সাময়িক বন্ধ»: every page of the site now asks this before it paints.
        The answer here is "open", and it must cost nothing on screen; a page that
        never gets an answer has to behave the same way, which is what an abort on
        this host would do too (the switch fails open). */
     if(url.pathname==='/site-status')return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify({ok:true,closed:false,until:0,reason:'',since:0,opened_at:0,now:Date.now()})});
     // postDataJSON() returns null for a body that is not JSON (a CORS probe,
     // or an aborted request), which used to crash the whole run.
     let payload=null;try{payload=route.request().postDataJSON()}catch{}
     payload=payload&&typeof payload==='object'?payload:{};
     assistantRequests.push(payload);
     const result=payload.lookupComplete===false?{needs_sources:true,all_sources:true}:payload.message==='তাওহীদ'?{answer:'লেখার তথ্য [1]',sources:[{number:1,title:'লেখা',key:'0c11409ae22b68'}],grounded:true,source_coverage:{quran:'no_match',hadith:'no_match'}}:{answer:'উৎস অনুসন্ধান অসম্পূর্ণ।',sources:[],grounded:false,partial:true,search_failures:['hadith','site_search']};
     return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify(result)});
    }
    if(url.hostname==='formsubmit.co'){
     const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, Accept'};
     if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
     let body=null;try{body=route.request().postDataJSON()}catch{}
     submissions.push(body&&typeof body==='object'?body:{});return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify({success:response})});
    }
    return route.abort();
   });
   page=await context.newPage();const errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto(base+'index.html',{waitUntil:'domcontentloaded'});await page.evaluate(t=>localStorage.setItem('dawahx-theme',t),theme);
   const visit=async name=>{await page.goto(base+name,{waitUntil:'domcontentloaded'});await page.evaluate(()=>document.fonts.ready);await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme);assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'),theme==='light'?'#f6f5ef':'#08151a',name+' browser theme color');await checkOverflow(page,`${theme} ${width} ${name}`)};
   /* The closure notice is a full-screen overlay: if it ever appeared on an open
      site, every check below would fail with a confusing "not visible". */
   const assertNoClosure=async label=>{
    const shown=await page.evaluate(()=>Boolean(document.getElementById('site-closed')));
    assert(!shown,`${label}: the site is open, so no closure notice may be shown`);
   };
   const checkAssistant=async()=>{
    const trigger=page.locator('.dxa-trigger'),panel=page.locator('#dxa-panel');
    /* The widget is injected after app.js finishes. A timeout here used to say
       only «not visible»; the collected page errors say why. */
    try{await trigger.waitFor()}catch(error){
     const diagnosis=await page.evaluate(()=>({
      note:document.getElementById('assistant-unavailable')?document.getElementById('assistant-unavailable').textContent:null,
      scripts:[...document.scripts].map(s=>s.getAttribute('src')).filter(Boolean),
     })).catch(()=>null);
     throw new Error(`assistant overlay missing (${JSON.stringify(diagnosis)}; page errors: ${JSON.stringify(errors)})`);
    }assert.equal(await panel.isVisible(),false);
    await trigger.click();assert.equal(await panel.isVisible(),true,'assistant panel should open');
    assert.equal(await trigger.getAttribute('aria-expanded'),'true');
    assert.equal(await panel.evaluate(e=>getComputedStyle(e).position),'fixed');
    assert.equal(await page.locator('#dxa-input').evaluate(e=>document.activeElement===e),true);
    await page.keyboard.press('Escape');assert.equal(await panel.isVisible(),false);
    assert.equal(await trigger.getAttribute('aria-expanded'),'false');
   };
   await visit('search-all.html');
   // Count the Quran rows for one word and prove the sharded index actually
   // fetched shards: the page used to read a single 3.5 MB file.
   await page.evaluate(()=>{window.__quranShards=[];const original=window.fetch;window.fetch=function(url){const name=String(url&&url.url||url);if(name.includes('unified-search/quran/'))window.__quranShards.push(name);return original.apply(this,arguments)}});
   for(const input of await page.locator('#unified-form fieldset input').all())await input.setChecked(await input.getAttribute('value')==='quran');
   await page.locator('#unified-query').fill('আল্লাহ');
   await page.locator('#unified-form button').click();
   await page.waitForFunction(()=>document.querySelector('#unified-status').textContent.includes('সম্পন্ন'),null,{timeout:30000});
   assert.equal(await page.locator('#unified-quran a').count(),8,'a common word fills all eight Quran rows');
   const shards=await page.evaluate(()=>window.__quranShards.slice());
   assert(shards.length>0,'the Quran index is read as shards');
   assert(shards.length<=12,'one search never reads more than the first batch of shards');
   await checkOverflow(page,`${theme} ${width} unified search results`);
   await visit('islamic-books.html');
   /* সংখ্যাগুলো এখানে লেখা থাকে না — কার্ড, সংগ্রহ-সংখ্যা ও বই-সংখ্যা তিনটিই
      বিল্ড-তৈরি ক্যাটালগ থেকেই মিলিয়ে দেখা হয়, তাই নতুন সংগ্রহ যোগ করলে এই
      পরীক্ষা নিজেই খাপ খায় (আগে ২৪/৮৫৪ লেখা ছিল, নতুন বই যোগে ভেঙে গিয়েছিল)। */
   await page.waitForFunction(()=>Array.isArray(window.ISLAMIC_BOOKS)&&document.querySelectorAll('.books-card').length===window.ISLAMIC_BOOKS.length,null,{timeout:15000});
   const booksExpected=await page.evaluate(()=>({groups:window.ISLAMIC_BOOKS.length,items:window.ISLAMIC_BOOKS.reduce((n,g)=>n+g.items.length,0)}));
   assert.equal(await page.locator('.books-card').count(),booksExpected.groups,'both book sources are listed');
   const countText=await page.locator('#books-count').textContent();
   /* The counter is written in Bengali numerals now, like the banner above it and
      like every other count on the site; compare in the same digits the reader
      actually sees instead of in Latin ones. */
   const bn=n=>new Intl.NumberFormat('bn-BD').format(n);
   assert(countText.includes(bn(booksExpected.groups)),`collection count should read ${bn(booksExpected.groups)}: ${countText}`);
   assert(countText.includes(bn(booksExpected.items)),`book count should read ${bn(booksExpected.items)}: ${countText}`);
   assert(!/[0-9]/.test(countText),`the counter must not mix Latin digits into Bengali text: ${countText}`);
   await checkOverflow(page,`${theme} ${width} books catalogue`);
   await page.locator('.books-card-main').first().click();
   assert(page.url().includes('islamic-book-collection.html?collection='));await page.locator('.books-volume').first().waitFor();assert.equal(await page.locator('.books-volume').count(),14);
   await checkOverflow(page,`${theme} ${width} book collection`);
   await page.addInitScript(()=>{window.pdfjsLib={GlobalWorkerOptions:{},getDocument:()=>({promise:Promise.resolve({numPages:10,getPage:async()=>({getViewport:({scale})=>({width:600*scale,height:800*scale}),render:()=>({promise:Promise.resolve(),cancel(){}})}),destroy(){}}),destroy(){}})}});
   await page.locator('.books-volume').first().click();assert(page.url().includes('islamic-book-read.html?book='));
   /* The reader's page counter is written in Bengali numerals now, like the rest
      of the site; wait for what the reader actually sees. */
   await page.waitForFunction(()=>document.querySelector('#books-status').textContent.includes('পৃষ্ঠা ১ / ১০'));
   await checkOverflow(page,`${theme} ${width} book reader`);await page.locator('#books-next').click();await page.waitForFunction(()=>document.querySelector('#books-status').textContent.includes('পৃষ্ঠা ২ / ১০'));
   await page.locator('#books-back').click();assert(page.url().includes('islamic-book-collection.html?collection='));
   // দ্বিতীয় উৎস: Google Drive সংগ্রহ — ডাউনলোড লিংক আছে, নিজের রিডার নেই, পৃষ্ঠা-স্মৃতি নেই
   await visit('islamic-book-collection.html?collection=ibzakir');
   await page.locator('.books-volume').first().waitFor();assert.equal(await page.locator('.books-volume').count(),49,'Drive collection lists every file');
   assert.equal(await page.locator('.books-volume-download').count(),49,'each Drive row downloads');
   await checkOverflow(page,`${theme} ${width} drive collection`);
   await page.locator('.books-volume').first().click();assert(page.url().includes('islamic-book-read.html?book=zn0'));
   // পৃষ্ঠাটি domcontentloaded-এ ফেরে, তাই স্ক্রিপ্ট চালানোর আগেই দৃশ্যমানতার দাবি করা যাবে না
   await page.locator('#books-drive-block').waitFor({state:'visible'});
   assert.match(await page.locator('#books-drive-frame').getAttribute('src'),/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{20,}\/preview$/,'Drive preview is a Drive URL');
   assert.equal(await page.locator('#books-pdf-block').isVisible(),false,'no PDF.js pane for Drive files');
   assert(await page.locator('#books-download').isVisible());
   assert.equal(await page.locator('#books-bookmark').isVisible(),false,'no page memory for Drive files');
   await checkOverflow(page,`${theme} ${width} drive reader`);
   await visit('islamic-books.html');
   await visit('index.html');await checkAssistant();
   assert(await page.locator('.home-scripture').isVisible(),'home Quran/Hadith section must be visible');
   assert(await page.locator('.home-scripture .scripture-card[href="quran.html"]').isVisible());
   assert(await page.locator('.home-scripture a[href="hadith.html"]').isVisible());
   await page.waitForFunction(()=>document.querySelector('[data-prayer="fajr"] time')?.textContent.includes('০৫:১০'));
   assert.equal(await page.locator('.prayer-card time[datetime]').count(),6,'all prayer times load in browser');
   const aiLink=page.getByRole('link',{name:'DAWAH X AI',exact:true});
   assert.equal(await aiLink.getAttribute('href'),'https://dawah-x.github.io/card/');
   assert((await aiLink.boundingBox()).height>=44,'AI link has a usable touch target');
   if(width===390&&theme==='light'){
    await context.route('https://dawah-x.github.io/card/',route=>route.fulfill({status:200,contentType:'text/html',body:'<title>Destination</title>'}));
    // বাইরের লিংক সব জায়গায় নতুন ট্যাবে খোলে (target="_blank"), তাই এখানেও পপআপ
    const [aiPage]=await Promise.all([context.waitForEvent('page'),aiLink.click()]);
    // নতুন ট্যাব প্রথমে about:blank খোলে, তাই ঠিকানার জন্য অপেক্ষা করতে হয়
    await aiPage.waitForURL(/dawah-x\.github\.io\/card\//,{timeout:15000});
    assert.equal(aiPage.url(),'https://dawah-x.github.io/card/','AI link navigates to the requested site');
    await aiPage.close();
    await visit('index.html');
    prayerAvailable=false;await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#prayer-next')?.textContent.includes('সংরক্ষিত সময়সূচি'));
    assert.equal(await page.locator('.prayer-card time[datetime]').count(),6,'validated cached month is labelled and available offline');
    await page.evaluate(()=>{for(const key of Object.keys(localStorage))if(key.startsWith('dawahx-prayer-'))localStorage.removeItem(key)});
    await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>document.querySelector('#prayer-next')?.textContent.includes('পাওয়া যাচ্ছে না'));
    assert.equal(await page.locator('.prayer-card time[datetime]').count(),0,'without an eligible cache no old times are shown');
    prayerAvailable=true;await visit('index.html');await page.waitForFunction(()=>document.querySelector('[data-prayer="fajr"] time')?.textContent.includes('০৫:১০'));
    await page.evaluate(()=>{window.testSearchCalls=0;window.dawahxAssistantSearch=async()=>{if(++window.testSearchCalls===1)throw Error('temporary');return {texts:[],videos:Promise.resolve([])}}});
    await page.click('.dxa-trigger');await page.fill('#dxa-input','নামাজের সময় কী?');await page.locator('.dxa-form button[type="submit"]').click();
    await page.waitForFunction(()=>document.querySelector('.dxa-chat').textContent.includes('হাদিস, সাইটের লেখা খোঁজা'));
    assert.equal(await page.evaluate(()=>window.testSearchCalls),2,'temporary client search error should be retried');
    assert.equal(assistantRequests.length,1);assert.equal(assistantRequests[0].siteSearchFailed,false);
    await page.fill('#dxa-input','তাওহীদ');await page.locator('.dxa-form button[type="submit"]').click();
    await page.waitForFunction(()=>document.querySelector('.dxa-chat').textContent.includes('সরাসরি কুরআন ও হাদিসের পাঠ মেলেনি'));

    await page.locator('.dxa-close').click();
   }

   await assertNoClosure(`${theme} ${width} home`);
   // «আমাদের সম্পর্কে» stays in the footer; «যোগাযোগ» is in the header (and the footer).
   assert.deepEqual(await page.locator('#menu > a').evaluateAll(links=>links.map(a=>a.getAttribute('href'))),[...expectedMenu,...drawerMenu]);
   assert.equal(await page.locator('#menu .menu-group, #menu details').count(),0,'the dropdown is gone');
   assert.equal(await page.locator('.acts .ask-cta').count(),1,'and one gold ask shortcut');
   // On a phone the button keeps its label (the owner asked for the whole button
   // where the arrow used to be); on a desktop it keeps its full size.
   assert(await page.locator('.acts .ask-cta span').isVisible(),`${width}px: the ask button keeps its label`);
   assert.equal(await page.locator('#menu .ask-cta').count(),0,'the shortcut is not a bar entry');
   if(width<1100){
    // The drawer is the same eight links; every one of them is reachable in one
    // tap, which is what the dropdown cost.
    await page.click('#burger');
    assert.equal(await page.getAttribute('#burger','aria-expanded'),'true','the drawer opens');
    for(const href of [...expectedMenu,...drawerMenu]){
     assert(await page.locator('#menu > a[href="'+href+'"]').isVisible(),`${width}px: the drawer shows ${href}`);
    }
    // The drawer names the ask form, because its button is a small pill here.
    assert(await page.locator('#menu > a[href="ask.html"]').evaluate(a=>a.textContent.trim()==='প্রশ্ন করুন'),'the drawer line says প্রশ্ন করুন');
    await checkOverflow(page,`${width}px open drawer`);
    /* The drawer hangs from the sticky header, and the header hides itself as
       the reader scrolls down (`header.top.is-away`). While the drawer was
       `position:absolute` and the header could still slide, scrolling with the
       menu open carried the button and the whole panel off the top of the
       screen and the page showed through the gap. Scroll — the page is locked
       by design, so this also proves the lock — and then check the geometry the
       reader actually sees: the drawer starts below the bar and its top is on
       screen. */
    /* The bug: scrolling with the drawer open lifted it — and the button — off
       the top of the screen. The properties that make that impossible are what
       is checked, read from the live layout:
         · the drawer is fixed (not positioned against the header),
         · its top is at or below the bar's bottom,
         · its top is on screen,
         · and it does not move when the page is scrolled.
       Read in one evaluate() so the numbers come from the same frame. */
    /* Everything that can be read without scrolling, first. */
    const before = await page.evaluate(() => {
      const menu = document.getElementById('menu'), bar = document.querySelector('header.top');
      const box = menu.getBoundingClientRect();
      const barRect = bar ? bar.getBoundingClientRect() : null;
      return {
        position: getComputedStyle(menu).position,
        top: box.top,
        barBottom: barRect ? barRect.bottom : null,
        locked: document.body.classList.contains('menu-open'),
        scrollY: window.scrollY,
      };
    });
    /* Then scroll the way a reader does — a wheel event, not
       `window.scrollTo()`: `overflow:hidden` stops a user scroll but lets a
       programmatic one through, so `scrollTo()` would move a correct page and
       fail a correct drawer. */
    await page.mouse.move(160, 400);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(150);
    const after = await page.evaluate(() => ({
      top: document.getElementById('menu').getBoundingClientRect().top,
      scrollY: window.scrollY,
    }));
    const geometry = { ...before, afterTop: after.top, afterScrollY: after.scrollY };
    const why=()=>JSON.stringify(geometry);
    assert.equal(geometry.position, 'fixed', `${width}px: the drawer is fixed, not carried by the header — ${why()}`);
    assert(geometry.top >= 0, `${width}px: the open drawer starts on screen (top ${Math.round(geometry.top)}) — ${why()}`);
    assert(geometry.barBottom === null || geometry.top >= geometry.barBottom - 2,
      `${width}px: and below the bar (drawer ${Math.round(geometry.top)}, bar bottom ${Math.round(geometry.barBottom)}) — ${why()}`);
    assert(Math.abs(geometry.afterTop - geometry.top) <= 2,
      `${width}px: scrolling does not move the open drawer (${Math.round(geometry.top)} -> ${Math.round(geometry.afterTop)}) — ${why()}`);
    assert(geometry.locked, `${width}px: the page stays locked while the drawer is open — ${why()}`);
    /* A user's wheel scroll must not move the page: the old bug scrolled the
       page under the open drawer and the sticky header carried it away. */
    assert.equal(geometry.afterScrollY, 0,
      `${width}px: a real wheel scroll does not move the page while the drawer is open — ${why()}`);
    await page.evaluate(()=>scrollTo(0,0));
    await page.click('#burger');
   }
   assert.equal(await page.locator('footer .qlinks a[href="services.html"]').count(),1);
   await page.click('#theme-toggle');assert.notEqual(await page.getAttribute('html','data-theme'),theme);await page.reload();assert.notEqual(await page.getAttribute('html','data-theme'),theme);await page.click('#theme-toggle');
   if(width<1100){await page.click('#burger');assert.equal(await page.getAttribute('#burger','aria-expanded'),'true');await page.keyboard.press('Escape');assert.equal(await page.getAttribute('#burger','aria-expanded'),'false')}
   await page.evaluate(()=>scrollTo(0,1200));await page.waitForFunction(()=>document.querySelector('#back-to-top')?.classList.contains('is-visible'));await page.click('#back-to-top');await page.waitForFunction(()=>scrollY===0);
   for(const name of ['questions.html','fatwa.html']){await visit(name);await checkAssistant()}
   // The questions list shows eight chips, not one per source name.
   await visit('fatwa.html');
   assert.equal(await page.locator('#fchips .chip').count(),9,'eight category chips and «সব»');
   await visit('videos.html');await page.waitForSelector('.video-card');await page.waitForFunction(()=>document.querySelectorAll('.video-chips[data-kind="topic"] .chip').length>3);
   await checkOverflow(page,`${theme} ${width} videos loaded`);
   const dateLabel=await page.locator('.video-card time').first().textContent();
   assert(/[০-৯]/.test(dateLabel)===false&&/[0-9]/.test(dateLabel)&&/[\u0980-\u09ff]/.test(dateLabel),`video date should use Bengali month and Latin digits: ${dateLabel}`);
   if(width<=560){const box=page.locator('.video-chips[data-kind="topic"]');assert(await box.evaluate(e=>e.scrollWidth>e.clientWidth));for(const button of await box.locator('.chip').all())assert((await button.boundingBox()).height>=44)}
   const topic=page.locator('.video-chips[data-kind="topic"] .chip').nth(1);await topic.click();assert.equal(await topic.getAttribute('aria-pressed'),'true');
   await page.fill('#video-search','zzzznotavideo123');await page.waitForFunction(()=>document.querySelector('#video-grid').dataset.count==='0');await page.fill('#video-search','');await page.locator('.video-chips[data-kind="topic"] .chip').first().click();await page.waitForSelector('.video-card');
   // Let the search input's 140ms debounce finish before opening the player;
   // otherwise its pending render replaces the button while the dialog is open.
   await page.waitForTimeout(200);
   const videoButton=page.locator('.video-preview').first();await videoButton.click();
   const dialog=page.locator('.video-lightbox'),frame=dialog.locator('iframe');assert.equal(await dialog.getAttribute('open'),'');assert.equal(await frame.count(),1);
   const frameSrc=await frame.getAttribute('src');
   // Click both the backdrop and unused space inside the dialog: neither closes it.
   await page.mouse.click(1,1);assert.equal(await dialog.getAttribute('open'),'');assert.equal(await frame.getAttribute('src'),frameSrc);
   const box=await dialog.boundingBox();await page.mouse.click(box.x+5,box.y+5);assert.equal(await dialog.getAttribute('open'),'');assert.equal(await frame.getAttribute('src'),frameSrc);
   await page.keyboard.press('Escape');assert.equal(await dialog.getAttribute('open'),'');assert.equal(await frame.getAttribute('src'),frameSrc);
   await dialog.locator('.video-lightbox-close').focus();await page.keyboard.press('Enter');
   assert.equal(await dialog.getAttribute('open'),null);await page.waitForFunction(()=>!document.querySelector('.video-lightbox iframe'));assert(await videoButton.evaluate(el=>document.activeElement===el));
   await visit('read.html?k=00000000000000');await page.waitForFunction(()=>document.querySelector('#read-title')?.textContent.includes('পাওয়া যায়নি'));
   for(const id of ['read-save','quote-open','read-complete'])assert.equal(await page.locator('#'+id).isDisabled(),true,'missing article must not enable '+id);
   await visit('read.html?k=1505f35ad3d6f0');await page.waitForFunction(()=>document.querySelector('#read-body')?.textContent.trim().length>30);
   for(const id of ['read-save','quote-open','read-complete'])assert.equal(await page.locator('#'+id).isEnabled(),true,'loaded article must enable '+id);
   await checkOverflow(page,`${theme} ${width} article loaded`);
   const size=await page.locator('#read-body').evaluate(e=>parseFloat(getComputedStyle(e).fontSize));await page.click('#read-font-up');await page.waitForFunction(before=>parseFloat(getComputedStyle(document.querySelector('#read-body')).fontSize)>before,size);
   if(width<=560)assert((await page.locator('#read-font-up').boundingBox()).height>=44);
   await page.click('#read-save');assert.equal(await page.getAttribute('#read-save','aria-pressed'),'true');await page.reload();assert.equal(await page.getAttribute('#read-save','aria-pressed'),'true');
   await visit('read.html?k=0007877b4d24f5');await page.waitForFunction(()=>document.querySelector('#read-body')?.textContent.includes('লুক্বমান'));
   const articleText=await page.locator('#read-body').textContent();assert(!articleText.includes('প্রসঙ্গসমূহ')&&!articleText.includes('-->'));assert(articleText.includes('রাশেদুল ইসলাম'));
   const preserved=await page.evaluate(()=>{const html='<p>মূল লেখা</p><div class="subjects"><span>প্রসঙ্গসমূহ »: </span><a href="https://ikhlasbd.com/subject_archive/100">বিষয়</a></div><p>আরও লেখা</p>';return safeArticle(html,'','ik').textContent});
   assert(preserved.includes('প্রসঙ্গসমূহ')&&preserved.includes('আরও লেখা'));
   await visit('ask.html');await checkAssistant();
   if(width===390&&theme==='light'){
    let sent,requests=[];await context.route('https://dawahx-assistant.www-mdrazu55555.workers.dev/**',async route=>{
     if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
     sent=route.request().postDataJSON();requests.push(sent);
     if(sent.message==='ব্যর্থ পরীক্ষা')return route.fulfill({status:500,headers:{'Access-Control-Allow-Origin':'*'}});
     let data;if(!sent.lookupComplete)data={needs_sources:true,all_sources:true,...(['কুরআন ২:২৫৫','বুখারী ৮','quran er 2 number surah ki'].includes(sent.message)?{direct_lookup:true}:{})};
     else if(sent.siteSearchFailed)data={answer:'প্রাপ্ত উৎসের তথ্য [1]',grounded:true,partial:true,search_failures:['site_search'],snapshot_search:true,sources:[{number:1,type:'quran',surah:2,verse:43,title:'সূরা আল-বাকারা · 2:43',snapshot:'90aa8a8ae268faf8f615ccfbb642a66d17ca21f9'}]};
     else if(sent.message==='হ্যালো')data={answer:'হ্যালো! কেমন আছেন?',grounded:false,mode:'chat',sources:[]};
     else if(sent.message==='quran er 2 number surah ki')data={answer:'কুরআনের 2 নম্বর সূরা হলো আল-বাকারা। [1]',grounded:true,direct_lookup:true,sources:[{number:1,type:'quran-surah',surah:2,title:'সূরা আল-বাকারা · সূরা নম্বর 2'}]};
     else if(sent.message==='কুরআন ২:২৫৫')data={answer:'আয়াত 2:255 [1]',grounded:true,direct_lookup:true,sources:[{number:1,type:'quran',surah:2,verse:255,title:'সূরা আল-বাকারা · 2:255'}]};
     else if(sent.message==='বুখারী ৮')data={answer:'বুখারী 8 [1]',grounded:true,direct_lookup:true,sources:[{number:1,type:'hadith',book:'bukhari',chapter:2,hadith:8,title:'সহীহ বুখারী · হাদিস 8'}]};
     else if(sent.message==='দীর্ঘ উত্তর পরীক্ষা')data={answer:'শুরু '+('বিস্তারিত কথা। '.repeat(250))+'শেষ [1]',grounded:true,incomplete:true,sources:[{number:1,key:'034d218703d000',title:'উৎস লেখা'}]};
     else if(sent.message==='নামাজের গুরুত্ব কী?')data={answer:'কুরআন ও হাদিস [1] [2]',grounded:true,partial:true,sources:[{number:1,type:'quran',surah:2,verse:43,title:'সূরা আল-বাকারা · 2:43'},{number:2,type:'hadith',book:'bukhari',chapter:8,hadith:350,title:'সহীহ বুখারী · হাদিস 350'}]};
     else {const sources=sent.pages.includes('about.html')?[{number:1,path:'about.html',title:'আমাদের সম্পর্কে'}]:[{number:1,key:'034d218703d000',title:'উৎস লেখা'}];data={answer:'পরীক্ষিত উত্তর [1]',grounded:true,sources}}
     await route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(data)});
    });
    await page.evaluate(()=>{window.assistantSearchCalls=0;window.assistantQueries=[];window.dawahxAssistantSearch=async q=>{window.assistantSearchCalls++;window.assistantQueries.push(q);return {texts:[],videos:new Promise(()=>{})}}});
    await page.locator('.dxa-trigger').click();await page.locator('#dxa-input').fill('হ্যালো');await page.locator('.dxa-form button[type="submit"]').click();
    await page.waitForFunction(()=>document.querySelector('.dxa-message.assistant')?.textContent==='হ্যালো! কেমন আছেন?');
    assert.equal(requests.length,1);assert.equal(requests[0].lookupComplete,true);assert.equal(requests[0].allSources,true);assert.equal(await page.evaluate(()=>window.assistantSearchCalls),1);assert((await page.locator('.dxa-mode').first().textContent()).includes('সাধারণ আলাপ'));
    await page.locator('#dxa-input').fill('একটি প্রশ্ন');await page.locator('.dxa-form button[type="submit"]').click();
    await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===2);
    assert.equal(sent.message,'একটি প্রশ্ন');assert.equal(sent.lookupComplete,true);assert.deepEqual(sent.ids,[]);assert.deepEqual(sent.pages,[]);assert.equal(sent.scriptureSearch,true);assert.equal(sent.history.length,2);assert.equal(await page.locator('.dxa-sources a').first().getAttribute('href'),base+'read.html?k=034d218703d000');
    await page.locator('#dxa-input').fill('DAWAH X কে পরিচালনা করেন?');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===3);assert(sent.pages.includes('about.html'));assert.equal(await page.locator('.dxa-sources a').last().getAttribute('href'),base+'about.html');
    await page.locator('#dxa-input').fill('এর দলিল কী?');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===4);assert(await page.evaluate(()=>window.assistantQueries.some(q=>q.includes('DAWAH X কে পরিচালনা করেন?')&&q.includes('এর দলিল কী?'))));assert.equal(await page.locator('.dxa-video-pending').count()>0,true,'answer must not wait for slow videos');
    await page.locator('#dxa-input').fill('আরও বলুন');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===5);assert(await page.evaluate(()=>window.assistantQueries.some(q=>q.includes('DAWAH X কে পরিচালনা করেন?')&&q.includes('এর দলিল কী?')&&q.includes('আরও বলুন'))));assert(sent.pages.includes('about.html'),'follow-up chain keeps site context');
    await page.locator('#dxa-input').fill('আজ রান্নার উপায় কী?');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===6);assert.equal(await page.evaluate(()=>window.assistantQueries.at(-1)),'আজ রান্নার উপায় কী?');assert.deepEqual(sent.pages,[],'a new subject does not keep old site context');
    const searchCount=await page.evaluate(()=>window.assistantSearchCalls);
    await page.locator('#dxa-input').fill('কুরআন ২:২৫৫');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===7);
    assert.equal(await page.evaluate(()=>window.assistantSearchCalls),searchCount+1,'single request does local search before the Worker resolves the exact lookup');
    assert.equal(await page.locator('.dxa-sources a').last().getAttribute('href'),'https://ebrahim-ead.github.io/ead/quran.html#2:255');
    await page.locator('#dxa-input').fill('বুখারী ৮');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===8);
    assert.equal(await page.locator('.dxa-sources a').last().getAttribute('href'),'https://ebrahim-ead.github.io/ead/hadith.html#bukhari:2:8');
    await page.locator('#dxa-input').fill('quran er 2 number surah ki');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===9);
    assert((await page.locator('.dxa-message.assistant').last().textContent()).includes('আল-বাকারা'));assert.equal(await page.locator('.dxa-sources a').last().getAttribute('href'),'https://ebrahim-ead.github.io/ead/quran.html#2');
    await page.locator('#dxa-input').fill('ব্যর্থ পরীক্ষা');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===10);assert.equal(await page.locator('#dxa-input').inputValue(),'ব্যর্থ পরীক্ষা','failed question should remain available for retry');
    await page.evaluate(()=>{window.dawahxAssistantSearch=async()=>{throw Error('offline')}});
    await page.locator('#dxa-input').fill('নামাজের গুরুত্ব কী?');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===11);
    assert.equal(sent.scriptureSearch,true);assert.equal(sent.siteSearchFailed,true,'site search failure should not prevent scripture search');
    assert((await page.locator('.dxa-message.assistant').last().textContent()).includes('প্রাপ্ত উৎসের তথ্য'));assert((await page.locator('.dxa-mode').last().textContent()).includes('প্রাপ্ত উৎসভিত্তিক'));assert((await page.locator('.dxa-message.status').allTextContents()).some(t=>t.includes('সাইটের লেখা খোঁজা')));assert((await page.locator('.dxa-message.status').last().textContent()).includes('বিকল্প স্থির সংস্করণ'));assert.equal(await page.getByText('ব্যবহৃত বিকল্প উৎসের নির্দিষ্ট সংস্করণ', {exact:false}).last().getAttribute('href'),'https://github.com/Ebrahim-ead/ead/blob/90aa8a8ae268faf8f615ccfbb642a66d17ca21f9/assets/quran/data/suras/2.json');
    assert((await page.locator('.dxa-message.status').allTextContents()).some(t=>t.includes('অনুসন্ধান সম্পূর্ণ হয়নি')));
    await page.evaluate(()=>{window.dawahxAssistantSearch=async()=>({texts:[],videos:new Promise(()=>{})})});
    await page.locator('#dxa-input').fill('দীর্ঘ উত্তর পরীক্ষা');await page.locator('.dxa-form button[type="submit"]').click();await page.waitForFunction(()=>document.querySelectorAll('.dxa-message.assistant').length===12);
    const longResult=await page.evaluate(()=>{const c=document.querySelector('.dxa-chat'),a=Array.from(c.querySelectorAll('.dxa-message.assistant')).at(-1);return {text:a.textContent,top:a.getBoundingClientRect().top-c.getBoundingClientRect().top,height:a.offsetHeight,viewport:c.clientHeight}});
    assert(longResult.text.startsWith('শুরু ')&&longResult.text.endsWith('শেষ [1]'),'long response must not be clipped');
    assert(longResult.height>longResult.viewport&&longResult.top>=0&&longResult.top<25,'long answer must start in view');
    assert((await page.locator('.dxa-message.status').last().textContent()).includes('সম্পূর্ণ করা যায়নি'),'incomplete answer must be clearly flagged');
    await page.locator('.dxa-close').click();assert.equal(await page.locator('#dxa-panel').isVisible(),false);
   }
   assert.equal(await page.locator('#source-answer-form').count(),0,'removed search panel must not be shown');
   await page.click('#askbtn');assert.equal(await page.getAttribute('#an','aria-invalid'),'true');assert.equal(submissions.length,0);
   if(width===390){
    await page.fill('#an','পরীক্ষার নাম');await page.click('#askbtn');assert.equal(await page.getAttribute('#ac','aria-invalid'),'true');
    await page.fill('#ac','invalid');await page.click('#askbtn');assert.equal(await page.getAttribute('#ac','aria-invalid'),'true');
    await page.fill('#ac','test@example.com');await page.click('#askbtn');assert.equal(await page.getAttribute('#ar','aria-invalid'),'true');
    await page.selectOption('#ar',{label:'মুসলিম'});await page.click('#askbtn');assert.equal(await page.getAttribute('#aq','aria-invalid'),'true');assert.equal(submissions.length,0);
    await page.fill('#aq','এটি পরীক্ষার একটি প্রশ্ন।');
    // The remote endpoint is intercepted; quick legitimate submissions are accepted.
    await page.click('#askbtn');// ask.html now confirms the question is stored for review; keep the check on the
    // one sentence the page must show, whichever delivery path succeeded.
    await page.waitForFunction(()=>document.querySelector('#askm').textContent.includes('প্রশ্নটি জমা হয়েছে')); assert.equal(submissions.length,1);assert.equal(submissions[0].email,'test@example.com');assert.equal(await page.inputValue('#aq'),'');
    response='false';await page.fill('#aq','আরেকটি পরীক্ষার প্রশ্ন।');await page.click('#askbtn');await page.waitForSelector('#askm .ask-whatsapp');assert.equal(submissions.length,2);assert(await page.locator('#askm .ask-messenger').count());assert.equal(await page.inputValue('#aq'),'আরেকটি পরীক্ষার প্রশ্ন।');
   }
   assert.deepEqual(errors,[],`${theme} ${width}: page errors`);
   await context.close();page=null;console.log(`${theme} ${width}px: navigation, reading, videos and form passed`);
  }
  // Desktop breakpoints near the navigation's tightest layouts.
  for(const width of [1100,1180,1199,1200,1280,1366,1440,1559,1560,1600,1920])for(const fallback of [false,true]){
   const context=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce',serviceWorkers:'block'});
   if(fallback)await context.route('**/fonts/**',route=>route.abort());
   page=await context.newPage();await page.goto(base+'index.html',{waitUntil:'domcontentloaded'});await page.evaluate(()=>document.fonts.ready);
   // Eight plain links, so each of the eight is measured.
   const bounds=await page.locator('#menu > a:not(.menu-drawer-only)').evaluateAll(items=>items.map(item=>{const b=item.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,scroll:item.scrollWidth,client:item.clientWidth}}));
   const navStyle=await page.locator('#menu').evaluate(menu=>({justify:getComputedStyle(menu).justifyContent,gap:parseFloat(getComputedStyle(menu).columnGap),font:parseFloat(getComputedStyle(menu.querySelector('a')).fontSize)}));
   // The links sit in one centred track between the wordmark and the actions.
   assert.equal(navStyle.justify,'center',`${width}px: the link track is centred`);
   // Eight labels on one line. Where the bundled font is present the row keeps
   // 15px (17px on the widest screens); without it the labels are about a third
   // wider and app.js steps the type down, but never below 13.5px — the old ten
   // labels could only fit by shrinking to 12.5px, which is why the bar was cut.
   assert(navStyle.font>=13.5,`${width}px: navigation text is below the 13.5px floor`);
   if(!fallback){
    assert(navStyle.font>=15,`${width}px: navigation text is below the 15px floor with the web font`);
    if(width>=1920)assert(navStyle.font>=17,`${width}px: navigation text should reach 17px`);
   }
   // The row holds the eight links and nothing else.
   assert.equal(bounds.length,expectedMenu.length,'all eight desktop links stand in the row');
   assert(!(await page.locator('#menu > a.menu-drawer-only').first().isVisible()),`${width}px: the drawer ask line stays out of the desktop bar`);for(let i=0;i<bounds.length;i++){assert(bounds[i].scroll<=bounds[i].client+1,`${width}px fallback=${fallback}: clipped navigation text item ${i}: ${JSON.stringify(bounds[i])}`);if(i){assert(bounds[i].left>=bounds[i-1].right+5,`${width}px: navigation links too close or overlapping`);assert(Math.abs(bounds[i].top-bounds[0].top)<2,`${width}px: wrapped navigation`)}}
   const acts=await page.locator('.acts').boundingBox();assert(bounds.at(-1).right<=acts.x+1,`${width}px: navigation overlaps actions`);
   // The gold shortcut sits in the actions rather than in the row, and with the
   // dropdown gone there is no panel that could cover the links beside it.
   // The ask form is the gold button in the actions here; the drawer's line for it
   // exists in the DOM but must not take up any of the desktop row.
   assert.equal(await page.locator('#menu > a[href="ask.html"]:visible').count(),0,`${width}px: the form is not a bar link`);
   assert(await page.locator('.acts .ask-cta').isVisible(),`${width}px: the gold ask button is in the actions`);
   assert.equal(await page.locator('#menu details, #menu .menu-panel').count(),0,`${width}px: the bar has no dropdown`);
   await checkOverflow(page,`${width}px desktop navigation`);await context.close();page=null;
  }
  console.log('desktop 1100–1920px: one-line navigation with and without the web font, eight plain links, the gold ask button in the actions, যোগাযোগ clear of the buttons');
 }catch(error){
  if(page&&process.env.TEST_ARTIFACT_DIR){try{fs.mkdirSync(process.env.TEST_ARTIFACT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.TEST_ARTIFACT_DIR,'responsive-failure.png'),fullPage:true})}catch{}}
  throw error;
 }finally{await browser?.close();server.close()}
})().catch(error=>{console.error(error);if(process.env.GITHUB_ACTIONS)console.log('::error::'+String(error.stack||error).replace(/%/g,'%25').replace(/\r/g,'%0D').replace(/\n/g,'%0A'));process.exitCode=1});
