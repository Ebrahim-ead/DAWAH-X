/* Optional reader and home features; no external data requests. */
(()=>{
 'use strict';
 const daily=document.getElementById('daily-reading-card');
 if(daily){
  const cards=[...(document.getElementById('daily-reading-templates')?.content.querySelectorAll('.guidance-card')||[])];
  if(cards.length){
   // Dhaka calendar day, independent of the device's time zone.
   const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Dhaka',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
   const n=Math.floor(Date.UTC(+parts.year,+parts.month-1,+parts.day)/86400000);
   daily.append(cards[((n%cards.length)+cards.length)%cards.length].cloneNode(true));
   // The card is above the fold now (the section used to start hidden and only
   // appear once a card was painted, which pushed it below the prayer panel).
   // It is shown in the markup; this only guarantees it if a page still hides it.
   document.getElementById('daily-reading').hidden=false;
  }
 }
 // «পড়া চালিয়ে যান» — দুই জায়গা এক কার্ডে: শেষ খোলা আয়াত (কুরআন) আর শেষ
 // পড়া লেখা (read.html নিজের অবস্থান মনে রাখে, % সহ)। দুটোই এই ব্রাউজারের
 // নিজের সংরক্ষণ; কোনো সার্ভার বা হিসাব নেই, আর কিছু না থাকলে কার্ডটাই থাকে না।
 const keepGoing=document.getElementById('home-keep-going');
 if(keepGoing){
  const parts=[];
  try{
   const last=JSON.parse(localStorage.getItem('dawahx-quran:last')||'null');
   const m=typeof last==='string'&&/^(\d{1,3}):(\d{1,3})$/.exec(last);
   const sN=m&&Number(m[1]),aN=m&&Number(m[2]);
   if(sN&&sN<=114&&aN&&aN<=286)parts.push({href:'quran.html#/s/'+sN+'/a/'+aN,kind:'কুরআন',label:'সূরা '+sN+' · আয়াত '+aN,note:'শেষ পড়া আয়াত থেকে চালিয়ে যান'});
  }catch(_){}
  try{
   const map=JSON.parse(localStorage.getItem('dawahx-pos')||'{}');
   const keys=map&&typeof map==='object'?Object.keys(map):[];
   if(keys.length){
    // newest first, and only an article that still remembers a real position
    const newest=keys.filter(k=>/^[0-9a-f]{14}$/.test(k)&&map[k]&&typeof map[k].p==='number'&&map[k].p>=4)
     .sort((x,y)=>(map[y].t||0)-(map[x].t||0))[0];
    if(newest){
     const pct=Math.max(1,Math.min(99,Math.round(map[newest].p)));
     parts.push({href:'read.html?k='+newest,kind:'লেখা',label:'শেষ পড়তে থাকা লেখাটি',note:'প্রায় '+new Intl.NumberFormat('bn-BD').format(pct)+'% পড়া হয়েছে'});
    }
   }
  }catch(_){}
  if(parts.length){
   const list=document.getElementById('home-keep-go-list');
   for(const one of parts){
    const li=document.createElement('li');
    const a=document.createElement('a');
    a.className='keep-card';a.href=one.href;
    const k=document.createElement('small');k.textContent=one.kind;
    const b=document.createElement('b');b.textContent=one.label;
    const n=document.createElement('span');n.textContent=one.note+' →';
    a.append(k,b,n);li.append(a);list.append(li);
   }
   document.getElementById('home-keep-go-note').textContent='শেষবারের জায়গা কেবল এই ব্রাউজারে সংরক্ষিত — অন্য ডিভাইসে দেখা যাবে না।';
   keepGoing.hidden=false;
  }
 }
 // The Quran reader records the last explicitly opened/selected ayah locally.
 const resume=document.getElementById('scripture-resume');
 if(resume){
  const paintResume=()=>{
   let value;try{value=JSON.parse(localStorage.getItem('dawahx-quran:last')||'null')}catch(_){value=null}
   const match=typeof value==='string'&&/^(\d{1,3}):(\d{1,3})$/.exec(value);
   const s=match&&Number(match[1]),a=match&&Number(match[2]);
   if(!s||s>114||!a||a>286){resume.hidden=true;return}
   resume.href='quran.html#/s/'+s+'/a/'+a;
   resume.textContent='কুরআনের সর্বশেষ খোলা আয়াতে ফিরুন · '+s+':'+a+' →';
   resume.hidden=false;
  };
  paintResume();
  window.addEventListener('storage',e=>{if(e.key==='dawahx-quran:last'||e.key===null)paintResume()});
 }
 const body=document.getElementById('read-body');if(!body)return;
 const key=new URLSearchParams(location.search).get('k')||'';
 if(!/^[0-9a-f]{14}$/.test(key))return;
 const seriesEl=document.getElementById('read-series');
 fetch('series.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{
  const at=data.m?.[key];if(!at)return;const s=data.s?.[at[0]],i=at[1];if(!s||!Array.isArray(s.p))return;
  function link(text,href){const a=document.createElement('a');a.textContent=text.replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d)));a.href=href;seriesEl.append(a)}
  link(s.t+' — '+s.p.length+'টি পর্বের সূচি →','series-'+s.id+'.html');
  if(s.p[i-1])link('← আগের: '+s.p[i-1][1],'s/'+s.p[i-1][0]+'.html');
  if(s.p[i+1])link('পরের: '+s.p[i+1][1]+' →','s/'+s.p[i+1][0]+'.html');
  seriesEl.hidden=false;
 }).catch(()=>{});
 fetch('cross-links.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{
  const matches=data.links.filter(x=>x.texts.some(t=>t.k===key));if(!matches.length)return;
  const box=document.getElementById('read-video-links');for(const x of matches){const a=document.createElement('a');a.className='share-btn';a.href='videos.html?v='+encodeURIComponent(x.id);a.textContent=x.title.replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d)));box.append(a)}
  document.getElementById('read-videos').hidden=false;
 }).catch(()=>{});
 const report=document.getElementById('read-report');
 if(report){const url=new URL('s/'+key+'.html',location.href).href;report.href='https://wa.me/8801783543026?text='+encodeURIComponent('আসসালামু আলাইকুম। এই লেখায় একটি সংশোধন জানাতে চাই:\n'+url+'\nসংশোধনের বিবরণ: ');report.target='_blank';report.rel='noopener noreferrer'}
 const KEY='dawahx-progress',button=document.getElementById('read-complete'),display=document.getElementById('reading-progress');
 const load=()=>{try{const d=JSON.parse(localStorage.getItem(KEY)||'{}');return d&&typeof d==='object'?d:{}}catch(_){return {}}};
 const store=d=>{try{localStorage.setItem(KEY,JSON.stringify(d));return true}catch(_){return false}};
 const paint=()=>{const x=load()[key]||{},done=!!x.done;button.setAttribute('aria-pressed',String(done));button.textContent=done?'পড়া হয়েছে ✓ — চিহ্ন সরান':'পড়া হয়েছে চিহ্নিত করুন';display.textContent=done?'পড়া হয়েছে':(x.p?'পড়ার অগ্রগতি: '+Math.round(x.p)+'%':'পড়ার অগ্রগতি এই ব্রাউজারে সংরক্ষিত থাকবে।')};
 button.addEventListener('click',()=>{if(body.dataset.loaded!=='true')return;const d=load(),x=d[key]||{};x.done=!x.done;x.t=Date.now();if(x.done)x.p=100;else if(x.p===100)x.p=0;d[key]=x;if(store(d))paint();else display.textContent='ব্রাউজারে সংরক্ষণ করা যায়নি।'});
 const update=()=>{if(body.dataset.loaded!=='true'||!body.textContent.trim()||body.textContent.includes('লোড হচ্ছে'))return;
  const rect=body.getBoundingClientRect(),height=rect.height;if(height<20)return;
  const p=Math.max(0,Math.min(100,Math.round((innerHeight-rect.top)/height*100)));
  if(p<2)return;const d=load(),x=d[key]||{};if(x.done||p<=(x.p||0))return;x.p=p;x.t=Date.now();d[key]=x;
  const keys=Object.keys(d);if(keys.length>500)keys.sort((a,b)=>(d[a].t||0)-(d[b].t||0)).slice(0,keys.length-500).forEach(k=>delete d[k]);
  if(store(d))paint();
 };
 /* Reading progress is a note to the future, not a per-frame job: it is
    computed once the reader stops scrolling, so the scroll itself stays empty
    (the old handler read the whole article's text and localStorage every
    frame). «পড়া হয়েছে» and the saved percentage are unchanged. */
 let scrollTimer=0;
 window.addEventListener('scroll',()=>{if(scrollTimer)return;scrollTimer=setTimeout(()=>{scrollTimer=0;update()},350)},{passive:true});
 window.addEventListener('pagehide',update);
 window.addEventListener('storage',e=>{if(e.key===KEY)paint()});paint();
})();
