
(()=>{
 const root=document.body;
 const menuNode=document.getElementById('menu'),menuToggle=document.getElementById('burger');
 if(menuNode&&menuToggle){const mobileMenu=window.matchMedia('(max-width:1099px)');
 /* The drawer is fixed and hangs below the sticky bar, so it needs the bar's
    real height rather than a guessed one — the bar is 58–72px depending on the
    breakpoint. Measured on load, when the drawer opens, and on a resize that
    crosses a breakpoint. */
 const bar=menuNode.closest('header.top')||document.querySelector('header.top');
 const measureBar=()=>{if(bar){const h=Math.round(bar.getBoundingClientRect().height);if(h>0)document.documentElement.style.setProperty('--topbar-h',h+'px')}};
 measureBar();window.addEventListener('resize',measureBar,{passive:true});
 menuToggle.setAttribute('aria-controls','menu');menuToggle.setAttribute('aria-label','মেনু খুলুন');menuToggle.setAttribute('aria-expanded','false');
 /* Opening the drawer is the one moment the header must be on screen: the panel
    hangs from it. The scroll handler clears the class on its next frame, but
    between the tap and that frame the reader sees the whole menu — button and
    panel — sitting where the header was before it slid away. Clearing it here
    makes the header return in the same frame the drawer opens. */
 const pinHeader=()=>{const bar=document.querySelector('header.top');if(bar)bar.classList.remove('is-away')};
 const syncMenu=()=>{const open=menuNode.classList.contains('open')&&mobileMenu.matches;if(open)pinHeader();
 /* The lock lives on the root element: `body{overflow:hidden}` does not stop a
    page from scrolling, because the scrolling element is <html>. Both are set so
    older engines that did honour the body rule keep working. */
 document.documentElement.classList.toggle('menu-open',open);document.body.classList.toggle('menu-open',open);menuToggle.setAttribute('aria-expanded',String(open));menuToggle.setAttribute('aria-label',open?'মেনু বন্ধ করুন':'মেনু খুলুন')};/* app.js owns the toggle (`menu.classList.toggle('open')`); this click handler
   only mirrors the state, so the lock, the pinned header and `aria-expanded`
   exist in the same frame as the tap. Toggling here as well would cancel
   app.js's toggle and the drawer would never open. */
 menuToggle.addEventListener('click',syncMenu);menuNode.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>menuNode.classList.remove('open')));new MutationObserver(()=>{measureBar();syncMenu()}).observe(menuNode,{attributes:true,attributeFilter:['class']});mobileMenu.addEventListener?.('change',()=>{if(!mobileMenu.matches)menuNode.classList.remove('open');syncMenu()});document.addEventListener('pointerdown',event=>{if(!mobileMenu.matches||!menuNode.classList.contains('open'))return;if(event.target.closest?.('#menu,#burger'))return;menuNode.classList.remove('open')});document.addEventListener('keydown',event=>{if(event.key==='Escape'&&menuNode.classList.contains('open')){menuNode.classList.remove('open');syncMenu();menuToggle.focus()}});syncMenu()}
 const dateNode=document.getElementById('site-date'),timeNode=document.getElementById('site-time');
 if(dateNode&&timeNode){
  /* বাংলাদেশ সময়, বাংলায়: বার ও মাসের নাম বাংলা, সংখ্যা সাইটের বাকি অংশের মতো ইংরেজি অঙ্কে */
  const zone='Asia/Dhaka';let dateFormat,partFormat;
  try{dateFormat=new Intl.DateTimeFormat('bn-BD-u-nu-latn',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:zone});partFormat=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:zone})}catch(_){}
  const dayPart=h=>h<4?'রাত':h<6?'ভোর':h<12?'সকাল':h<15?'দুপুর':h<18?'বিকাল':h<20?'সন্ধ্যা':'রাত';
  const updateClock=()=>{if(!dateFormat||!partFormat)return;const now=new Date(),iso=now.toISOString(),p={};
   for(const x of partFormat.formatToParts(now))p[x.type]=x.value;
   const h=Number(p.hour)%24,text=dateFormat.format(now);
   if(dateNode.textContent!==text){dateNode.textContent=text;dateNode.dateTime=iso}
   timeNode.textContent=dayPart(h)+' '+(h%12||12)+':'+p.minute+':'+p.second;timeNode.dateTime=iso};
  /* প্রতিটি টিকেই DOM লেখা হয় না: যেটুকু দেখা যাচ্ছে (মিনিট) সেটুকু বদলালেই লেখা হয়,
     সেকেন্ড শুধু তখনই যখন ট্যাবটি সামনে আছে। পেছনের ট্যাবে ঘড়ি কাজ করে না। */
  const tick=()=>{
   if(document.hidden)return;
   updateClock();
  };
  updateClock();
  window.setInterval(tick,1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)updateClock()});
  /* হিজরি তারিখ (উম্মুল কুরা হিসাব): চাঁদ দেখার সাথে এক দিন কম-বেশি হতে পারে, তাই ইঙ্গিতে স্পষ্ট রাখা */
  const clockBar=dateNode.closest('.site-clock-inner');
  if(clockBar){
   const hj=document.createElement('span');hj.className='site-clock-hijri';hj.id='site-hijri';
   hj.title='হিজরি তারিখ হিসাব করে দেখানো হয় (উম্মুল কুরা) — স্থানীয় চাঁদ দেখার সাথে এক দিন কম-বেশি হতে পারে';
   clockBar.appendChild(hj);
   const paintHijri=()=>{try{
    const parts={};for(const x of new Intl.DateTimeFormat('bn-BD-u-nu-latn',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Dhaka',calendar:'islamic-umalqura'}).formatToParts(new Date()))parts[x.type]=x.value;
    const text=parts.day+' '+parts.month+' '+parts.year+' হিজরি';
    if(hj.textContent!==text)hj.textContent=text}catch(_){hj.remove()}};
   paintHijri();window.setInterval(paintHijri,60000)
  }}
 const progress=document.getElementById('scroll-progress');
 const backToTop=document.createElement('button');backToTop.type='button';backToTop.id='back-to-top';backToTop.className='back-to-top';backToTop.setAttribute('aria-label','পাতার শুরুতে যান');backToTop.setAttribute('title','উপরে যান');backToTop.innerHTML='<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 19V5M6.5 10.5 12 5l5.5 5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';document.body.appendChild(backToTop);
 backToTop.addEventListener('click',()=>{const behavior=window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';try{window.scrollTo({top:0,behavior})}catch(_){window.scrollTo(0,0)}});
 /* Reading the page's height forces a fresh layout, and a scroll event can arrive
    before that layout is needed — so the number is taken once per frame, and the
    two writes only happen when they actually change (writing the same transform
    every frame makes the compositor work for nothing). The ring under the button
    was the worst offender: a rewritten custom property makes the browser repaint
    that masked conic gradient, every scrolled pixel. It now moves in steps of
    one percent. */
 let lastPct=-1,lastVisible=null,lastEnd=null;
 const updateProgress=()=>{
  const y=window.scrollY;
  const max=document.documentElement.scrollHeight-window.innerHeight;
  const ratio=max>0?Math.min(1,y/max):0;
  if(progress)progress.style.transform='scaleX('+ratio.toFixed(4)+')';
  const pct=Math.round(ratio*100);
  if(pct!==lastPct){lastPct=pct;backToTop.style.setProperty('--pct',String(pct))}
  const visible=y>480;
  if(visible!==lastVisible){lastVisible=visible;backToTop.classList.toggle('is-visible',visible)}
  /* The footer used to carry 140px of empty padding so that none of the floating
     controls could lie on top of its last line. That silent band is gone; instead
     the controls are tucked away for the last 140px of the scroll (style.css,
     html.footer-end). A page that is barely taller than the window is left alone —
     its footer is not something the reader scrolled to, and the AI card must stay
     reachable there. */
  const atEnd=max>170&&max-y<=140;
  if(atEnd!==lastEnd){lastEnd=atEnd;document.documentElement.classList.toggle('footer-end',atEnd)}
 };
 let progressQueued=false;const queueProgress=()=>{if(progressQueued)return;progressQueued=true;requestAnimationFrame(()=>{progressQueued=false;updateProgress()})};
 window.addEventListener('scroll',queueProgress,{passive:true});window.addEventListener('resize',queueProgress);updateProgress();
 const visible=root.querySelector('section#'+root.dataset.page);
 const videoDialog=document.createElement('dialog');videoDialog.className='video-lightbox';videoDialog.setAttribute('aria-label','ভিডিও প্লেয়ার');
 videoDialog.innerHTML='<button type="button" class="video-lightbox-close" aria-label="ভিডিও বন্ধ করুন" autofocus>×</button><div class="video-lightbox-player"></div>';
 document.body.appendChild(videoDialog);
 const videoSlot=videoDialog.querySelector('.video-lightbox-player');let returnToVideo=null;
 const clearVideo=()=>{videoSlot.replaceChildren();document.body.classList.remove('video-modal-open');if(returnToVideo?.isConnected)returnToVideo.focus();returnToVideo=null};
 videoDialog.addEventListener('close',clearVideo);
 videoDialog.querySelector('.video-lightbox-close').addEventListener('click',()=>{if(videoDialog.open)videoDialog.close();else{videoDialog.removeAttribute('open');clearVideo()}});
 // ভিডিও কেবল বন্ধ করার বোতাম দিয়েই বন্ধ হবে; বাইরে ক্লিক বা Escape-এ নয়।
 videoDialog.addEventListener('cancel',event=>event.preventDefault());
 document.addEventListener('click',event=>{const button=event.target.closest?.('.video-preview[data-video-id],.ask-vid[data-video-id],.live-watch[data-video-id]');if(!button)return;const id=button.dataset.videoId;if(!id)return;const player=document.createElement('iframe');player.src='https://www.youtube.com/embed/'+encodeURIComponent(id)+'?autoplay=1&rel=0&playsinline=1';player.title=button.dataset.videoTitle||'DAWAH X video';player.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';player.allowFullscreen=true;player.referrerPolicy='strict-origin-when-cross-origin';player.loading='eager';returnToVideo=button;videoSlot.replaceChildren(player);document.body.classList.add('video-modal-open');if(typeof videoDialog.showModal==='function')videoDialog.showModal();else videoDialog.setAttribute('open','')});
 if(root.dataset.page==='about'){const mobileAbout=window.matchMedia('(max-width:560px)');const syncAbout=()=>document.querySelectorAll('#about details.about-section').forEach(d=>{if(mobileAbout.matches)d.removeAttribute('open');else d.setAttribute('open','')});syncAbout();mobileAbout.addEventListener?.('change',syncAbout)}
 const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 /* ---- স্মার্ট হেডার: নিচে পড়ার সময় হেডার সরে যায়, উপরে টানলে বা কিবোর্ড ফোকাসে ফিরে আসে ---- */
 const topBar=document.querySelector('header.top');
 if(topBar){
  let lastY=window.scrollY,away=0,queued=false,isAway=false;
  /* The class is written only when it changes: adding and removing it every
     frame restarts the header's transition and keeps the sticky bar repainting
     while the reader scrolls. */
  const setAway=value=>{if(value!==isAway){isAway=value;topBar.classList.toggle('is-away',value)}};
  const settle=()=>{
   queued=false;
   const y=window.scrollY,dy=y-lastY;
   /* `away` accumulates how far the reader has scrolled down. When the header
      must come back — near the top, with the menu open, or with focus inside it
      — the accumulator is reset too, or the next scroll down re-hides the bar
      from a stale value and an open drawer is carried off-screen. */
   if(y<140||document.body.classList.contains('menu-open')||topBar.contains(document.activeElement)){setAway(false);away=0}
   else if(dy>0){away+=dy;if(away>70)setAway(true)}
   else if(dy<0){away=0;setAway(false)}
   lastY=y;
  };
  window.addEventListener('scroll',()=>{if(!queued){queued=true;requestAnimationFrame(settle)}},{passive:true});
  topBar.addEventListener('focusin',()=>{setAway(false);away=0});
 }

 const revealSelector='.title,.card,.qcard,.askbox,.ccard,.about,.library-panel,.lrow,.fbrow,.quote,.badge,.joinbtn,.qtools,.field,.field-row,.field-group,.social,.contact-card,.channel-bar,.video-card';
 let io=null;
 if(!reduceMotion&&'IntersectionObserver' in window){io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){const el=e.target;el.classList.add('is-visible');io.unobserve(el);window.setTimeout(()=>{el.style.transitionDelay=''},1000)}}),{threshold:.08})}
 const revealOne=(el,index=0)=>{if(!el.matches||!el.matches(revealSelector))return;if(!el.hasAttribute('data-reveal'))el.setAttribute('data-reveal','');if(reduceMotion||!io){el.classList.add('is-visible');return}el.style.transitionDelay=Math.min(index%7,6)*48+'ms';io.observe(el)};
 /* দৃশ্যমান না হলেও যেন কখনো আটকে না থাকে: যেসব কার্ড পর্দার ঠিক নিচে/উপরে
    (এক পর্দা দূরে) আছে সেগুলোই আগে থেকে দেখিয়ে দেওয়া হয় — স্ক্রল করার আগেই,
    তাই দ্রুত স্ক্রল করলে ফাঁকা জায়গা চোখে পড়ে না। দূরের অংশ আগের মতোই স্ক্রলে
    আসে। «চলাচল কম» চাইলে কিছুই খোঁজা হয় না — সব তখনই দৃশ্যমান। */
 const revealSoon=()=>{
  if(reduceMotion)return;
  const limit=window.innerHeight*2;
  document.querySelectorAll('[data-reveal]:not(.is-visible)').forEach(el=>{
   const r=el.getBoundingClientRect();
   if(r.top<limit&&r.bottom>-window.innerHeight){el.classList.add('is-visible');el.style.transitionDelay='';io?.unobserve(el)}
  });
 };
 const revealTree=scope=>{if(scope.matches&&scope.matches(revealSelector))revealOne(scope);scope.querySelectorAll?.(revealSelector).forEach((el,i)=>revealOne(el,i));revealSoon()};
 /* The card tilt is kept, but it is written once per animation frame and only
    when the numbers change: the old handler ran a forced layout (a
    getBoundingClientRect read) and up to four style writes for every single
    pointer event, so moving the mouse across a row of cards made the page
    stutter. The look is the same — it just cannot outrun the screen. */
 const tiltSelector='.card,.qcard,.ccard,.library-link,.video-card';
 const bindTilt=el=>{if(reduceMotion||el.dataset.tiltBound)return;el.dataset.tiltBound='1';
  let frame=0,next=null,painted='';
  const apply=()=>{frame=0;if(!next)return;const value=next.join(' ');
   if(value===painted)return;painted=value;
   el.style.setProperty('--tilt-x',next[0]);el.style.setProperty('--tilt-y',next[1]);
   el.style.setProperty('--shine-x',next[2]);el.style.setProperty('--shine-y',next[3])};
  el.addEventListener('pointermove',ev=>{if(ev.pointerType==='touch')return;
   const r=el.getBoundingClientRect(),x=(ev.clientX-r.left)/r.width-.5,y=(ev.clientY-r.top)/r.height-.5;
   next=[(-y*5).toFixed(2)+'deg',(x*5).toFixed(2)+'deg',(x*100+50).toFixed(1)+'%',(y*100+50).toFixed(1)+'%'];
   if(!frame)frame=requestAnimationFrame(apply)},{passive:true});
  el.addEventListener('pointerleave',()=>{next=null;painted='';el.style.removeProperty('--tilt-x');el.style.removeProperty('--tilt-y');el.style.removeProperty('--shine-x');el.style.removeProperty('--shine-y')})};
 const tiltTree=scope=>{if(scope.matches&&scope.matches(tiltSelector))bindTilt(scope);scope.querySelectorAll?.(tiltSelector).forEach(bindTilt)};
 if(visible){revealTree(visible);tiltTree(visible);const watcher=new MutationObserver(changes=>changes.forEach(change=>change.addedNodes.forEach(node=>{if(node.nodeType===1){revealTree(node);tiltTree(node)}})));watcher.observe(visible,{childList:true,subtree:true})}
 /* The first screen must never be a hole: one pass as soon as the DOM is ready,
    one after the web font (which moves every box), and one when the page settles. */
 revealSoon();
 if(document.fonts&&document.fonts.ready)document.fonts.ready.then(revealSoon).catch(()=>{});
 window.addEventListener('load',revealSoon,{once:true});
 if(typeof window.requestIdleCallback==='function')window.requestIdleCallback(revealSoon,{timeout:1200});
 else window.setTimeout(revealSoon,600);
 document.querySelectorAll('#menu a').forEach(a=>a.addEventListener('click',()=>document.querySelector('#menu')?.classList.remove('open')));
})();

/* ===== দিন/রাত মোড (theme toggle) — সব পাতায় ===== */
(()=>{
 const KEY='dawahx-theme', root=document.documentElement, btn=document.getElementById('theme-toggle');
 const meta=document.querySelector('meta[name="theme-color"]');
 const DARK_BG='#08151a', LIGHT_BG='#f6f5ef';
 const isLight=()=>root.getAttribute('data-theme')==='light';
 const swapLogos=light=>{
  document.querySelectorAll('img.word').forEach(img=>{
   if(!img.dataset.themeSrc){img.dataset.themeSrc=img.getAttribute('src')||'logo.webp'}
   const want=light?'logo-dark.webp':img.dataset.themeSrc;
   if(img.getAttribute('src')!==want)img.setAttribute('src',want);
  });
 };
 const paint=light=>{
  root.setAttribute('data-theme',light?'light':'dark');
  if(meta)meta.setAttribute('content',light?LIGHT_BG:DARK_BG);
  /* `aria-pressed` says whether the state this control owns is on — here, dark
     mode. It was inverted (`light?'true':'false'`), so a screen reader heard
     «pressed» while the page was in light mode. The accessible name was also
     being rewritten with every toggle, which turns a toggle button into a
     relabelling one: assistive tech then has no stable name to announce and the
     state comes from the label instead of from `aria-pressed`. The name now
     stays `দিন ও রাতের মোড বদলান` (the same text the markup ships) and the
     current mode lives in `aria-pressed` alone. */
  if(btn){btn.setAttribute('aria-pressed',light?'false':'true')}
  swapLogos(light);
 };
 paint(isLight());                       /* pre-paint স্ক্রিপ্ট যা সেট করেছে, সেটাই বহাল */
 btn?.addEventListener('click',()=>{
  const next=!isLight();
  paint(next);
  try{localStorage.setItem(KEY,next?'light':'dark')}catch(e){}
 });
 /* কোনো পছন্দ না থাকলে ফোন/কম্পিউটারের নিজের সেটিং মেনে চলা — সেটিং বদলালে সাথেই বদলায় */
 const mq=window.matchMedia?window.matchMedia('(prefers-color-scheme: light)'):null;
 const stored=()=>{try{return localStorage.getItem(KEY)}catch(e){return null}};
 /* পছন্দ না থাকলে সিস্টেমের সেটিং, আর তারপরও কিছু না জানা গেলে ঘড়ির আলো
    (৫টা–৬টা আলো, বাকিটা অন্ধকার)। সব হিসাব এই ব্রাউজারেই — কোনো সার্ভারে যায় না। */
 const dayLight=()=>{const h=new Date().getHours();return h>=6&&h<18};
 const followSystem=()=>{if(!stored())paint(mq?mq.matches:dayLight())};
 followSystem();
 try{mq?.addEventListener('change',followSystem)}catch(e){}
 /* অন্য ট্যাবে থিম বদলালে (বা পছন্দ মুছে ফেললে) এখানেও বদলাক */
 addEventListener('storage',e=>{if(e.key===KEY)paint(e.newValue?e.newValue==='light':!!mq?.matches)});
})();

/* ===== আরবি ফন্ট দেরিতে: বাংলা ফন্টের সাথে ব্যান্ডউইথের লড়াই বন্ধ ===== */
(()=>{
 const load=()=>{
  if(document.getElementById('fonts-arabic'))return;
  const l=document.createElement('link');l.id='fonts-arabic';l.rel='stylesheet';l.href='fonts-arabic.css';
  document.head.appendChild(l);
 };
 const queue=()=>{if('requestIdleCallback' in window)requestIdleCallback(load,{timeout:2000});else setTimeout(load,120)};
 addEventListener('load',()=>setTimeout(queue,120));
})();
