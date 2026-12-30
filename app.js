
/* ---- পাতা আগেই আনা: কার্সার বা কীবোর্ড যেটাতে আছে, সেটিই আগে নামে ----------------
   Clicking a section link used to cost a full round trip: the browser only began
   asking for the next page after the click. Here the page under the pointer (or
   under keyboard focus) is fetched while the reader is still deciding, so the
   click usually lands on a file that is already in the browser's cache.
   Rules, so this stays cheap and safe:
     - one page at a time, a page is fetched once, and nothing is fetched twice;
     - only plain same-site page links (header, footer, cards) — never a hash,
       a query string, a download, another origin, or the owner's console;
     - never on a slow or metered connection (Save-Data or 2G/3G), where the
       extra download would cost the reader money or slow the page they are on;
     - only after the page's load event, in idle time, so it never competes with
       the page being read. The bytes land in the service worker's own cache. */
{const SKIP=/\/(admin|cms|__forms|404)\.html$/i;
 const conn=navigator.connection||navigator.mozConnection||navigator.webkitConnection||null;
 const worth=()=>conn?(!conn.saveData&&!/^(slow-2g|2g|3g)$/i.test(conn.effectiveType||"")):true;
 const done=new Set();
 let ready=false;
 const warm=href=>{
  if(!ready||!worth())return;
  let url;try{url=new URL(href,location.href)}catch(_){return}
  if(url.origin!==location.origin)return;
  if(url.pathname===location.pathname&&url.search===location.search)return;
  if(SKIP.test(url.pathname)||url.search||url.hash)return;
  if(!/\.html$/.test(url.pathname)&&!/\/$/.test(url.pathname))return;
  if(done.has(url.href))return;
  done.add(url.href);
  // The response stays in the HTTP cache, which the next click (and the service
  // worker) reads. A browser without fetch simply never prefetches.
  try{if(typeof fetch!=="function")return;fetch(url.href,{priority:"low",credentials:"same-origin"}).catch(()=>{})}catch(_){}
 };
 const onLink=event=>{
  const a=event.target&&event.target.closest?event.target.closest("a[href]"):null;
  if(!a)return;
  if(a.target&&a.target!=="_self")return;
  if(a.hasAttribute("download"))return;
  warm(a.getAttribute("href"));
 };
 addEventListener("pointerover",onLink,{passive:true});
 addEventListener("pointerdown",onLink,{passive:true});
 addEventListener("focusin",onLink,{passive:true});
 const start=()=>{ready=true};
 if(document.readyState==="complete")setTimeout(start,0);
 else addEventListener("load",start,{once:true});
}
/* DAWAH X — মূল সাইট স্ক্রিপ্ট (সব পেজে একই ফাইল ব্যবহৃত হয়) */
"use strict";

/* ===== আপনার তথ্য এখানে বদলান ===== */
const LINKS={
  facebook:"https://www.facebook.com/profile.php?id=61595349861689",
  youtube:"https://www.youtube.com/@ead-s3b",
  whatsapp:"https://wa.me/8801783543026", /* WhatsApp নম্বর: দেশের কোডসহ, + বা ফাঁকা ছাড়া */
  personal:"https://ebrahim-ead.github.io/ead/" /* পরিচালকের ব্যক্তিগত সাইট — ফুটার ও “আমাদের সম্পর্কে” পাতার লিংক */
};
const MESSENGER="https://m.me/61595349861689"; /* প্রশ্ন এই Messenger ইনবক্সে যায় */
/* প্রশ্ন পাঠানোর দুটি স্বাধীন পথ, আর কোনোটিই একা নয়:
   (ক) এই সাইটের Worker + Cloudflare D1 (`ASK_DB` নিচে) — প্রশ্ন সেখানে সবসময় জমা থাকে,
       অ্যাডমিন প্যানেলের «প্রশ্ন ও উত্তর» থেকে পড়া যায়; সাইটের বাইরের কোনো সেবার উপর নির্ভর করে না।
   (খ) FormSubmit (formsubmit.co) — প্রশ্ন সরাসরি ইমেইলে পাঠায়, যাতে ফোন না খুলেও উত্তর দেওয়া যায়।
       ঠিকানা টুকরো টুকরো করে জোড়া হয়, যাতে কোড পড়ে স্ক্র্যাপার সহজে ইমেইল পেয়ে স্প্যাম না পাঠায়।

   FormSubmit কখনো কখনো দিনের পর দিন ৫০০ (সার্ভার সমস্যা) দেয় বা অনুমতি (Activation) ফিরে চায় —
   ২০২৬-১২-০৯-এ একবার ঠিক তাই হয়েছিল। তাই ইমেইলের সেবাটি একমাত্র ভরসা নয়:
   · জমা হওয়ার আগেই ডেটাবেজ পথ চলে, তাই ইমেইল ব্যর্থ হলেও প্রশ্ন হারায় না;
   · একটি পথই যদি সফল হয়, পাঠককে ঠিক তা-ই বলা হয়, আর কোথাও না গেলে WhatsApp/Messenger দেখানো হয়। */
const ASK_ACTION="https://formsubmit.co/ajax/"+["www","mdrazu55555"].join(".")+String.fromCharCode(64)+["gmail","com"].join(String.fromCharCode(46));

/* পরিসংখ্যান (ঐচ্ছিক) — GoatCounter: কুকি ছাড়া, ব্যানার/সম্মতি লাগে না, বিনা পয়সায়।
   চালু করতে: goatcounter.com-এ বিনা পয়সার অ্যাকাউন্ট খুলে নিজের সাইট-কোডটি (যেমন "dawahx") এখানে বসান।
   খালি থাকলে সাইট থেকে কোনো বাইরের স্ক্রিপ্টই লোড হয় না (পাঠকের কিছুই ট্র্যাক হয় না)।
   চালু থাকলে লেখা-ভিত্তিক সংখ্যা আসবে; সাথে «কোন শব্দে কিছু পাওয়া যায়নি»-ও জমা হবে (search-none),
   সেটি দেখে বোঝা যাবে পাঠক কী খুঁজছে আর সাইটে কী নেই। */
const ANALYTICS={provider:"goatcounter",code:""};
/* ================================== */
/* ================================== */
/* ভিডিও গ্যালারিতে «নতুন» ব্যাজ কত দিন থাকবে — এই মানটি এক জায়গায় রাখুন। */
window.DAWAHX_NEW_DAYS=3;
/* প্যানেল থেকে যোগ করা ভিডিও (GET /videos) কোন Worker থেকে আসবে — এক জায়গায় লেখা */
window.DAWAHX_API='https://dawahx-assistant.www-mdrazu55555.workers.dev';

const $=id=>document.getElementById(id);
const PAGE=document.body.dataset.page||"";

/* ---- সোশ্যাল লিংক ও ফুটার ---- */
document.querySelectorAll("[data-link]").forEach(a=>{const u=LINKS[a.dataset.link];if(!u||u.includes("YOUR_")){a.hidden=true;a.style.display="none"}else a.href=u});
{const yr=$("yr");if(yr)yr.textContent=new Date().getFullYear()}

/* ---- মোবাইল মেনু ---- */
{const menu=$("menu"),burger=$("burger");
 if(menu&&burger){burger.addEventListener("click",()=>menu.classList.toggle("open"));
  // A link that leads somewhere closes the drawer.
  menu.querySelectorAll("a").forEach(a=>a.addEventListener("click",()=>menu.classList.remove("open")))}}
/* Eight labels on one line. The bundled Bengali font is narrower than the
    system fallback, so the row is measured and the type steps down (never
    below 13.5px) until the bar's spare room is absorbed. Measuring the row
    itself is pointless — it overflows while still in its own line box — so the
    overflow is measured as the last link's edge against the actions, and on
    the widest screens as the row's own spare width. Re-run on resize, on a
    late web font, and whenever the bar's size changes; the drawer ignores
    --menu-fit. */
 {const nav=$("menu");
  if(nav){
   const fit=()=>{
    nav.style.removeProperty("--menu-fit");
    if(innerWidth<1100)return;
    const link=nav.querySelector("a");if(!link)return;
    const acts=nav.parentElement&&nav.parentElement.querySelector(".acts");
    // The declared size is the clamp; with the property removed above, the anchor
    // reports it, and a step is only written once the full size has been tried.
    const base=parseFloat(getComputedStyle(link).fontSize)||15;
    let size=base;
    // Eight entries, two of them long («ইসলামিক প্রশ্নোত্তর», «প্রশ্নোত্তর»), plus
    // the gold button: the row is measured for real here and steps down to the
    // 13.5px floor where it has to, rather than overflowing.
    for(let step=0;step<6;step+=1){
     const last=nav.lastElementChild;
     const tight=last&&acts?last.getBoundingClientRect().right>acts.getBoundingClientRect().left-4:false;
     const narrow=innerWidth>=1560&&nav.scrollWidth>nav.clientWidth+1;
     if(!tight&&!narrow)break;
     size=Math.max(13.5,size-0.5);
     nav.style.setProperty("--menu-fit",size+"px");
     if(size<=13.5)break;
    }
   };
   fit();addEventListener("resize",fit,{passive:true});
   // The web font can arrive after the first measurement, and swapping it
   // changes every label's width. Watch the bar itself so the row is measured
   // again whenever its content box changes, whatever caused the change.
   addEventListener("load",fit);
   if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);
   if(typeof ResizeObserver==="function"){
    let queued=0;
    new ResizeObserver(()=>{if(queued)return;queued=requestAnimationFrame(()=>{queued=0;fit()})}).observe(nav.parentElement||nav);
   }
  }}

/* ---- লেখার লিংক কপি (উত্তরের পেজে) ---- */
document.querySelectorAll("[data-copy-link]").forEach(b=>b.addEventListener("click",async()=>{
 const url=b.dataset.copyLink||location.href,label=b.querySelector("span")||b,old=label.textContent;let ok=false;
 try{await navigator.clipboard.writeText(url);ok=true}catch(e){
  try{const ta=document.createElement("textarea");ta.value=url;ta.setAttribute("readonly","");ta.style.cssText="position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";document.body.appendChild(ta);ta.select();ok=document.execCommand("copy");ta.remove()}catch(e2){}}
 label.textContent=ok?"কপি হয়েছে ✓":"কপি করা যায়নি";setTimeout(()=>{label.textContent=old},2200)}));

/* ---- read.html: আমদানি করা লেখা দেখানো ---- */
const READ_TAGS={P:1,BR:1,B:1,I:1,U:1,SUP:1,SUB:1,H2:1,H3:1,H4:1,UL:1,OL:1,LI:1,BLOCKQUOTE:1,TABLE:1,THEAD:1,TBODY:1,TR:1,TD:1,TH:1,A:1,IMG:1};
/* উৎসের HTML আবার ছেঁকে নেওয়া হয়: শুধু নিরীহ ট্যাগ ও নিরাপদ লিংক থাকে */
function safeArticle(html,pageUrl,source){
 const doc=new DOMParser().parseFromString("<div>"+html+"</div>","text/html"),out=document.createDocumentFragment();
 // Al-Ikhlas appends source-site subject navigation after the article.
 // Remove only the known terminal block; retain all other article content.
 if(source==="ik"){
  const root=doc.body.firstChild,nav=root?.lastElementChild;
  if(nav?.matches('div.subjects')&&[...root.childNodes].slice([...root.childNodes].indexOf(nav)+1).every(n=>n.nodeType===3&&!n.nodeValue.trim())&&
   nav.firstElementChild?.tagName==="SPAN"&&/^প্রসঙ্গসমূহ »:\s*$/.test(nav.firstElementChild.textContent||'')&&
   [...nav.children].slice(1).every(a=>a.tagName==="A"&&/^https:\/\/ikhlasbd\.com\/subject_archive\/\d+$/.test(a.getAttribute("href")||"")))nav.remove();
 }
 const copy=(src,dst)=>{src.childNodes.forEach(n=>{
  if(n.nodeType===3){dst.appendChild(document.createTextNode(n.nodeValue));return}
  if(n.nodeType!==1)return;
  if(!READ_TAGS[n.tagName]){if(!/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|FORM)$/.test(n.tagName))copy(n,dst);return}
  const el=document.createElement(n.tagName);
  if(n.tagName==="A"){const h=n.getAttribute("href")||"",id=n.getAttribute("id")||"";
   if(/^x_?(ftn|ftnref|edn|ednref)\d+$/.test(id))el.id=id;
   if(/^#x_?(ftn|ftnref|edn|ednref)\d+$/.test(h))el.setAttribute("href",h);
   else if(/^https?:\/\//i.test(h)){el.setAttribute("href",h);el.target="_blank";el.rel="noopener nofollow"}}
  if(n.tagName==="IMG"){
   /* Two sources' HTML writes its images protocol-relative («//cdn.printfriendly.com/…»)
      — 4,040 of them — and some write a bare path. Requiring «https://» exactly meant
      every one of those pictures vanished from the article with no explanation, while
      the stored HTML clearly had them. Resolve against the page's own scheme instead,
      and keep refusing anything that is not http(s): a file: or javascript: src is
      still dropped. */
   let src=(n.getAttribute("src")||"").trim();
   if(/^\/\//.test(src))src="https:"+src;
   else if(/^\/(?!\/)/.test(src))src=location.origin+src;
   else if(/^[a-z][a-z0-9+.-]*:/i.test(src)&&!/^https?:/i.test(src))return;
   if(!/^https?:\/\//i.test(src))return;
   el.src=src;el.alt=n.getAttribute("alt")||"";el.loading="lazy";el.decoding="async";el.referrerPolicy="no-referrer";
   /* ছবি মূল সাইট থেকে আসে। না এলে একবার Internet Archive-এ রাখা কপি চেষ্টা করা হয়; সেটিও না এলে ভাঙা ছবির বদলে মূল পেজের লিংকসহ ছোট টীকা */
   let retried=false;el.addEventListener("error",()=>{
    if(!retried&&!/^https:\/\/web\.archive\.org\//i.test(src)){retried=true;el.src="https://web.archive.org/web/2im_/"+src;return}
    const s=document.createElement(pageUrl?"a":"span");s.className="imgmiss";s.textContent="[ছবি"+(el.alt?": "+el.alt:"")+" — মূল পেজে দেখুন"+(pageUrl?" ↗":"")+"]";
    if(pageUrl){s.href=pageUrl;s.target="_blank";s.rel="noopener nofollow"}el.replaceWith(s)})}
  copy(n,el);dst.appendChild(el)})};
 copy(doc.body.firstChild,out);
 /* শিরোনামের স্তর সাজানো: পাতার h1-এর পরে h2 থেকে শুরু, মাঝে কোনো স্তর বাদ না পড়ে (স্ক্রিন-রিডারের জন্য); লেখা বদলায় না */
 const hs=[...out.querySelectorAll("h2,h3,h4")],used=[...new Set(hs.map(h=>+h.tagName[1]))].sort();let prev=1;
 hs.forEach(h=>{const lv=Math.min(used.indexOf(+h.tagName[1])+2,prev+1);prev=lv;if(lv!==+h.tagName[1]){const n=document.createElement("h"+lv);while(h.firstChild)n.appendChild(h.firstChild);h.replaceWith(n)}});
 /* আরবি অনুচ্ছেদ ডান থেকে বামে */
 out.querySelectorAll("p,li,blockquote,td").forEach(b=>{const t=b.textContent,ar=(t.match(/[\u0600-\u06ff]/g)||[]).length,bn=(t.match(/[\u0980-\u09ff]/g)||[]).length;if(ar>12&&ar>bn*3){b.lang="ar";b.dir="rtl";b.classList.add("ar")}});
 return out}
const readTitle=$("read-title");
/* read.html is one page serving every article, and it carries no canonical of its
   own: 2,500 landing pages in s/ describe the same articles, so without this the
   reader page and its landing page are two URLs with one body of text. The
   canonical names the address the reader actually opened (the landing page when
   they arrived from one, read.html itself otherwise), so the two never compete. */
const setReadCanonical=()=>{
 const link=document.querySelector('link[rel="canonical"]');
 if(!link)return;
 /* Points at this page as opened. It is self-referential on purpose: both the
    reader page and the s/ landing pages are noindex,follow, so neither is
    indexed twice and the canonical only has to stop the *crawler that follows*
    from treating the pair as two competing copies of one article. */
 try{link.href=location.origin+location.pathname+location.search}catch(_){}
};
if(readTitle){
 const P=new URLSearchParams(location.search),key=(P.get("k")||"").toLowerCase(),vid=P.get("v")||"",from=P.get("from")==="f"?"f":"q";
 const back=$("read-back"),body=$("read-body"),nav=document.querySelector("[data-read-nav]");
 /* One list, so «back» is the same page whichever list the reader came from. */
 const backHref="fatwa.html",backLabel="ইসলামিক প্রশ্নোত্তর";
 /* তালিকায় পাঠক যে বিভাগ / খোঁজ / পৃষ্ঠায় ছিলেন, "ফিরে যান" লিংক সেখানেই ফেরায় */
 let backTo=backHref;try{const s=sessionStorage.getItem("dawahx-list-"+from);if(s)backTo+="?"+s}catch(e){}
 if(back){back.href=backTo;back.textContent=backLabel}
 // The bar has one «প্রশ্নোত্তর» entry, and both lists are that page now, so a
 // reader article lights the bar link itself. `data-read-nav` travels with that
 // link (tools/build-menu.cjs), which is how the reader finds it here. A saved
 // article lights nothing: it is not a section of the site.
 if(nav&&from==="f"){
  const row=document.querySelector('#menu a[data-read-nav]')||nav;
  if(row){row.setAttribute('aria-current','page');row.classList.add('on')}
 }
 /* Two failures wear the same face here. «This article is not on the site» is
    final — the reader should go back to the list. A failed fetch is not: the
    text exists and the connection did not deliver it, so saying «তালিকায় ফিরে
    যান» pushes the reader away from the page they wanted. The fetch path now
    marks the failure as retryable and fail() offers a reload. */
 const fail=(msg,retry,ways)=>{delete body.dataset.loaded;const box=$("comments");if(box){box.hidden=true;delete box.dataset.article}for(const id of ["read-save","quote-open","read-complete"]){const control=$(id);if(control)control.disabled=true}readTitle.textContent=retry?"লেখাটি আনা যায়নি":ways?"পড়া শুরু করুন":"লেখাটি পাওয়া যায়নি";body.innerHTML=`<p>${msg}</p><p>${retry?`<button type="button" class="askbtn" data-read-retry>আবার চেষ্টা করুন</button> `:""}<a class="askbtn" href="${backHref}">${backLabel} তালিকায় ফিরে যান</a>${ways?` <a class="askbtn" href="search-all.html">সাইটে খুঁজুন</a> <a class="askbtn" href="recent.html">সাম্প্রতিক লেখা</a>`:""}</p>`;const again=body.querySelector("[data-read-retry]");if(again)again.addEventListener("click",()=>location.reload())};
 /* লেখার শেয়ার-লিংক s/<চাবি>.html — সেখানে লেখার নিজের শিরোনাম থাকে (Facebook/WhatsApp-এর প্রিভিউয়ের জন্য), খুললে এই পাতাতেই আসে */
 const shareLinks=(t,k,source)=>{const url=k?new URL("s/"+k+".html",location.href).href:location.href.split("#")[0];
  const excerpt=k?(body.textContent||"").replace(/\s+/g," ").trim():"";
  const short=excerpt.length>220?excerpt.slice(0,220)+"…":excerpt;
  const message="প্রশ্ন: "+t+(short?"\n\nলেখার প্রারম্ভিক অংশ (পূর্ণ প্রসঙ্গ পড়ুন): "+short:"")+(source?"\nউৎস: "+source:"")+"\n\nসম্পূর্ণ লেখা: "+url,share=encodeURIComponent(message);
  const cp=document.querySelector("#read-share [data-copy-link]");if(cp)cp.dataset.copyLink=url;
  /* ফোনে সিস্টেমের নিজের শেয়ার-শিট (WhatsApp/Telegram/যা আছে) — সেখানেই লেখা ও লিংক যায় */
  const shareBox=$("read-share");
  if(shareBox&&typeof navigator.share==="function"){
   let nat=document.getElementById("read-native");
   if(!nat){nat=document.createElement("button");nat.type="button";nat.id="read-native";nat.className="share-btn";
    nat.innerHTML='<svg class="ic" aria-hidden="true"><use href="#link"></use></svg><span>শেয়ার…</span>';shareBox.appendChild(nat)}
   nat.onclick=()=>{try{navigator.share({title:toLatinDigits(t),text:message}).catch(()=>{})}catch(e){}};
  }
  $("read-wa").href="https://wa.me/?text="+share;$("read-fb").href="https://www.facebook.com/sharer/sharer.php?u="+encodeURIComponent(url);$("read-share").hidden=false};
 /* সার্চ থেকে এলে (…&q=শব্দ) লেখার ভেতরে শব্দগুলো দাগিয়ে দেখানো হয়; বানানভেদও ধরা হয় */
 const markHits=(root,q)=>{const terms=[...new Set(searchTokens(q).slice(0,6).flatMap(searchAlts))];if(!terms.length)return;
  const VAR={"ি":"[িী]","ু":"[ুূ]","ই":"[ইঈ]","উ":"[উঊ]","স":"[সশষছ]","জ":"[জয]","ন":"[নণ]","ত":"(?:ত্ব|ত|ৎ)","ক":"(?:ক্ব|ক)","\u09df":"(?:\u09af\u09bc|\u09df)","\u09dc":"(?:\u09a1\u09bc|\u09dc)","\u09dd":"(?:\u09a2\u09bc|\u09dd)"};
  const pat=terms.map(t=>[...t].map(c=>/[0-9]/.test(c)?"["+c+BN_DIGITS[+c]+"]":VAR[c]||c.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("[\\u200c\\u200d\\u0981‘’'ʼ]*")).join("|");
  let re;try{re=new RegExp("(^|[^\\p{L}\\p{M}\\p{N}])((?:"+pat+")[\\p{L}\\p{M}\\p{N}]*)","giu")}catch(e){return}
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
  let n=0,first=null;
  for(const node of nodes){if(n>=300)break;const v=node.nodeValue;re.lastIndex=0;let m,last=0,frag=null;
   while(n<300&&(m=re.exec(v))){const a=m.index+m[1].length,b=a+m[2].length;frag=frag||document.createDocumentFragment();
    const mk=document.createElement("mark");mk.className="hit";mk.textContent=v.slice(a,b);frag.append(v.slice(last,a),mk);first=first||mk;last=b;n++}
   if(frag){frag.append(v.slice(last));node.replaceWith(frag)}}
  if(!first)return;
  const bar=document.createElement("p"),go=document.createElement("button");bar.className="hitbar";go.type="button";go.textContent="প্রথম মিলে যান ↓";
  go.addEventListener("click",()=>first.scrollIntoView({block:"center",behavior:"smooth"}));
  bar.append("“"+q.trim()+"” — এই লেখায় "+formatCount(n)+(n>=300?"+":"")+" জায়গায় পাওয়া গেছে। ",go);root.before(bar)};
 /* "এ বিষয়ে আরও পড়ুন": rel/<চাবির শেষ ২ অক্ষর>.json → {চাবি:[শিরোনাম,বিভাগ,"সম্পর্কিত চাবিগুলো"]} */
 const showRelated=k=>{const box=$("read-more");if(!box)return;const file=x=>fetch("rel/"+x.slice(-2)+".json").then(r=>r.ok?r.json():{}).catch(()=>({}));
  file(k).then(own=>{const me=own[k],ks=me&&me[2]?me[2].match(/.{14}/g)||[]:[];if(!ks.length)return;
   return Promise.all(ks.map(file)).then(parts=>{const items=ks.map((x,i)=>{const r=parts[i][x];return r&&r[0]?[x,r[0],r[1]]:null}).filter(Boolean);if(!items.length)return;
    box.querySelector(".more-list").innerHTML=items.map(r=>`<a class="qcard qcard-own" href="read.html?k=${r[0]}&from=${from}"><small>${escHTML(r[2]||"")}</small><b>${escHTML(r[1])}</b><span>এখানেই পড়ুন ›</span></a>`).join("");box.hidden=false})})};
 /* read.html?v=<id>: তালিকার ইউটিউব ভিডিও এই পাতাতেই চলে (SITE_VIDEOS-এ থাকা ভিডিওই শুধু) */
 const showVideo=()=>{
  if(!siteVideo(vid)){readTitle.textContent="ভিডিওটি পাওয়া যায়নি";body.innerHTML=`<p>এই ভিডিওটি সাইটের তালিকায় নেই।</p><p><a class="askbtn" href="${backHref}">${backLabel} তালিকায় ফিরে যান</a></p>`;return}
  const row=[...FT,...QS].find(r=>videoIdOf(r[2])===vid)||["","ভিডিও"],by=SITE_VIDEOS[vid];
  readTitle.textContent=toLatinDigits(row[1]);document.title=toLatinDigits(row[1])+" — DAWAH X";setReadCanonical();
  const cat=$("read-cat");if(cat&&row[0]){cat.textContent=row[0];cat.hidden=false}
  $("read-meta").innerHTML=[by,"ইউটিউব ভিডিও"].filter(Boolean).map(v=>`<span>${escHTML(v)}</span>`).join('<span aria-hidden="true">·</span>');
  const frame=document.createElement("div"),player=document.createElement("iframe"),tip=document.createElement("p");
  frame.className="video-frame article-video";player.src="https://www.youtube.com/embed/"+encodeURIComponent(vid)+"?rel=0&playsinline=1";player.title=row[1];
  player.allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";player.allowFullscreen=true;player.referrerPolicy="strict-origin-when-cross-origin";
  tip.className="article-video-tip";tip.textContent="ভিডিওটি এই পাতাতেই চলবে — প্লে বোতামে চাপুন।";
  frame.appendChild(player);body.textContent="";body.append(frame,tip);
  $("read-credit").innerHTML=`এই ভিডিওটি <b>${escHTML(by||"ইউটিউব")}</b>-এর ইউটিউব চ্যানেলের (youtube.com)। ইউটিউবের প্লেয়ারে এখানে দেখানো হচ্ছে; ভিডিওর স্বত্ব চ্যানেলের।`;
  const orig=$("read-original"),label=orig.querySelector("span");orig.href="https://www.youtube.com/watch?v="+encodeURIComponent(vid);if(label)label.textContent="ইউটিউবে দেখুন ↗";$("read-source").hidden=false;
  shareLinks(row[1])};
 if(vid)setTimeout(showVideo,0); /* SITE_VIDEOS, QS, FT নিচে সংজ্ঞায়িত */
 /* A reader who opens read.html with no address at all — a bookmark, a typed
    link, a shared URL whose query got cut — saw «ঠিকানাটি সঠিক নয়», which
    blames them for an address they never had. They are new here, so the page
    offers a way in instead: browse the library, search the site, or see what
    is newest. */
 else if(!key)fail("আপনি এখনো কোনো লেখা বেছে নেননি। নিচের যেকোনো পথ ধরে পড়া শুরু করতে পারেন।",false,"start");
 else if(!/^[0-9a-f]{14}$/.test(key))fail("ঠিকানাটি সঠিক নয়।");
 else fetch("texts/"+textBucket(key)+".json").then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(all=>{
  /* An article can move: al-itisam serves the same piece at /article_details/N
     and /view_question_answer/N, and tools/dedupe-texts.cjs keeps one copy. An old
     bookmark, a shared link and an old list card then all ask for a key that no
     longer exists. `LOCAL_TEXTS.alias` maps the retired key to the surviving one
     (measured by tools/build-text-index.cjs), so a moved article still opens
     instead of telling the reader it was never added.

     The table is fetched asynchronously, so a miss waits for it rather than
     giving up — `localTextsReady` resolves to null on pages that never fetch it.

     The render itself lives in a function so the alias path can reuse it. */
  const paint=(x,k)=>{
   if(typeof x.t!=="string"||!x.t.trim()||typeof x.h!=="string"||!x.h.trim()||typeof x.u!=="string"||!/^https?:\/\//i.test(x.u))throw new Error("Invalid article");
  const sourceUrl=new URL(x.u);if(!["http:","https:"].includes(sourceUrl.protocol))throw new Error("Invalid source URL");
  const srcName=TEXT_SOURCES[x.s]||hostOf(x.u);
  readTitle.textContent=toLatinDigits(x.t);document.title=toLatinDigits(x.t)+" — DAWAH X";setReadCanonical();
  const cat=$("read-cat");if(cat&&x.c){cat.textContent=x.c;cat.hidden=false}
  $("read-meta").innerHTML=[srcName,x.a,bnDate(x.d)].filter(Boolean).map(v=>`<span>${escHTML(v)}</span>`).join('<span aria-hidden="true">·</span>');
  body.textContent="";body.appendChild(safeArticle(x.h,/^https?:\/\//i.test(x.u||"")?x.u:"",x.s));
  $("read-credit").innerHTML=`এই লেখাটি <b>${escHTML(srcName)}</b>-এর (${escHTML(hostOf(x.u))})। প্রকাশকের অনুমতিক্রমে এখানে হুবহু তুলে ধরা হয়েছে; লেখার স্বত্ব মূল প্রকাশকের।`+(/^\d{8}/.test(x.w||"")?` এই কপিটি Internet Archive-এ সংরক্ষিত ${x.w.slice(0,4)}-${x.w.slice(4,6)}-${x.w.slice(6,8)} তারিখের সংস্করণ থেকে নেওয়া; মূল পেজে এরপর পরিবর্তন হয়ে থাকতে পারে।`:"");
  $("read-original").href=x.u;$("read-source").hidden=false;
  /* The comment section belongs to one article key; a new article must
     never inherit the previous article's thread. comments.js reads this
     attribute when the section is built. */
  const commentsBox=$("comments");if(commentsBox){commentsBox.dataset.article=k;commentsBox.hidden=false}
  /* A missing article has no thread either: never show the previous one. */
  shareLinks(x.t,k,srcName);
  markHits(body,P.get("q")||"");
  showRelated(k);
  body.dataset.loaded="true";
  for(const id of ["read-save","quote-open","read-complete"]){const control=$(id);if(control)control.disabled=false}
  if(location.hash){const t=document.getElementById(location.hash.slice(1));if(t)t.scrollIntoView()}

  };
  let x=all[key];
  if(x)return paint(x,key);
  return localTextsReady.then(()=>{
   if(LOCAL_TEXTS&&LOCAL_TEXTS.alias&&LOCAL_TEXTS.alias.has(key)){
    const moved=LOCAL_TEXTS.alias.get(key);
    if(moved&&moved!==key){
     /* Move the address too: a reload, a share or a fresh bookmark then lands on
        the article that actually exists. */
     try{const q=new URLSearchParams(location.search);q.set("k",moved);
      history.replaceState(null,"",location.pathname+"?"+q.toString()+(location.hash||""))}catch(e){}
     if(moved.slice(-3)===textBucket(key)&&all[moved])return paint(all[moved],moved);
     return fetch("texts/"+textBucket(moved)+".json").then(r=>r.ok?r.json():{})
      .then(other=>{if(other[moved])return paint(other[moved],moved);fail("এই লেখাটি এখনো সাইটে যোগ হয়নি।")})
      .catch(()=>fail("লেখাটি লোড করা যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।"));
    }
   }
   fail("এই লেখাটি এখনো সাইটে যোগ হয়নি।");
  });
 }).catch(()=>fail("লেখাটি লোড করা যায়নি — ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।",true))}

/* ===== লাইব্রেরি (প্রশ্নোত্তর ও ফতোয়া) — সাধারণ কোড ===== */
const ALL="সব",LIBRARY_PAGE_SIZE=20;
const BN_DIGITS="০১২৩৪৫৬৭৮৯";
const toLatinDigits=v=>String(v).replace(/[০-৯]/g,d=>String(BN_DIGITS.indexOf(d)));
/* তারিখের চেহারা এক: ২০২৬-০৪-২৯ / Apr 29, 2026 / Feb 26, 2018 → «29 এপ্রিল 2026»
   (বাংলা মাসের নাম, সংখ্যা ইংরেজিতে — সাইটের বাকি জায়গার মতোই; escHTML নিজেই সংখ্যা ল্যাটিন করে) */
const BN_MONTH_NAMES=["জানুয়ারি","ফেব্রুয়ারি","মার্চ","এপ্রিল","মে","জুন","জুলাই","আগস্ট","সেপ্টেম্বর","অক্টোবর","নভেম্বর","ডিসেম্বর"];
const EN_MONTH_IDX={jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11};
const bnDate=v=>{const s=String(v||"").trim();if(!s)return "";
 let m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
 if(m&&+m[2]>=1&&+m[2]<=12)return (+m[3])+" "+BN_MONTH_NAMES[+m[2]-1]+" "+m[1];
 m=/^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s*,?\s*(\d{4})$/.exec(s);
 if(m){const i=EN_MONTH_IDX[m[2].slice(0,3).toLowerCase()];if(i!=null)return (+m[1])+" "+BN_MONTH_NAMES[i]+" "+m[3];}
 m=/^([A-Za-z]{3,9})\.?\s+(\d{1,2})\s*,\s*(\d{4})$/.exec(s);
 if(m){const i=EN_MONTH_IDX[m[1].slice(0,3).toLowerCase()];if(i!=null)return (+m[2])+" "+BN_MONTH_NAMES[i]+" "+m[3];}
 return s;};
/* escAttr: শুধু HTML escape (লিংকের জন্য — সংখ্যা বদলানো যাবে না); escHTML: দৃশ্যমান লেখার জন্য, সংখ্যা ইংরেজিতে */
const escAttr=v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll("\"","&quot;");
const escHTML=v=>escAttr(toLatinDigits(v));
/* বানানভেদ মিলিয়ে নেওয়া: হাদিস/হাদীস/হাদীছ, নামাজ/নামায, ছালাত/সালাত, ক্বিয়াম/কিয়াম — সবই একই ধরা হয়।
   foldBn(), searchTokens(), searchShard() — tools/build-site-data.cjs-এর সাথে হুবহু এক হতে হবে */
const FOLD_MAP={"ী":"ি","ূ":"ু","ঈ":"ই","ঊ":"উ","ছ":"স","শ":"স","ষ":"স","য":"জ","ণ":"ন","ৎ":"ত"};
const foldBn=v=>toLatinDigits(String(v||"").normalize("NFC").toLowerCase()).replace(/[\u200b-\u200d\u00ad\ufeff\u0981]/g,"").replace(/([\p{L}\p{M}])[‘’'ʼ](?=\p{L})/gu,"$1").replace(/\u09af\u09bc/g,"\u09df").replace(/\u09a1\u09bc/g,"\u09dc").replace(/\u09a2\u09bc/g,"\u09dd")
 .replace(/([কত])\u09cd\u09ac/g,"$1").replace(/[ীূঈঊছশষযণৎ]/g,c=>FOLD_MAP[c]);
const searchTokens=v=>(foldBn(v).match(/[\p{L}\p{M}\p{N}]+/gu)||[]).filter(t=>{const n=[...t].length;return n>=2&&n<=30});
const searchPrefix=t=>{const a=[...t];return a.slice(0,a[1]==="\u09cd"?5:3).join("")};
const searchShard=(t,n)=>{let h=0x811c9dc5;const p=searchPrefix(t);for(let i=0;i<p.length;i++){h^=p.charCodeAt(i);h=Math.imul(h,0x01000193)}return (h>>>0)%n};
const normalizeSearchText=v=>foldBn(v).trim().replace(/\s+/g," ");
/* একই অর্থের ভিন্ন শব্দ/বানান (foldBn-এর পরের রূপে): একটি লিখলে অন্যগুলোও খোঁজা হয়; শব্দের শেষের বিভক্তি ("নামাজের") বজায় থাকে */
const SEARCH_SYNONYMS=[["নামাজ","সালাত"],["রোজা","সি\u09dfাম","সাওম"],["কোরআন","কুরআন","কোরান","কুরান"],["অজু","ওজু","উজু"],["দো\u09dfা","দোআ","দুআ"],["জুমা","জুমআ","জুমুআ"],["কুরবানি","কোরবানি"],["ওহি","অহি"],["জ\u09dfিফ","জইফ"],["বিদআত","বেদাত"],["ফেরেসতা","ফিরিসতা"],["রাসুল","রসুল"],["মুহাম্মদ","মুহাম্মাদ","মোহাম্মদ"],["রাকাত","রাকআত"],["হজ্জ","হজ"],["ওমরা","উমরা"],["মসজিদ","মাসজিদ"],["বিতর","বিতির","বেতের"],["সেহরি","সাহরি","সাহারি"],["বি\u09dfে","বিবাহ"],["স্রস্টা","সৃস্টিকর্তা"]];
const searchAlts=t=>{for(const g of SEARCH_SYNONYMS)for(const m of g)if(t.startsWith(m)){const rest=t.slice(m.length);return g.map(x=>x+rest)}return [t]};
/* ---- লেখার ভেতরে সার্চ: search/meta.json, search/keys.txt, search/<নম্বর>.json (শব্দ → কোন কোন লেখায় আছে) ----
   শব্দের শুরু মিললেই ধরা হয় ("নামাজ" লিখলে "নামাজের"-ও আসে); একাধিক শব্দ দিলে সবগুলো যে লেখায় আছে সেটিই আসে */
/* DEEP.keys is one long string of 14-character article keys, indexed by position
   in the search corpus. A key is .slice(n*14, n*14+14) — this helper returns that
   start, and keeps the old .substr(n*14,14) behaviour for a non-numeric index:
   substr clamped it to 0 and returned the first key, whereas slice(NaN, NaN) would
   silently return "". Both were wrong in their own way; this is explicit. */
const keyAt=n=>{const at=Number(n)*14;return Number.isFinite(at)&&at>=0?at:0};
/* Every search request is bounded. These fetches used to have no timeout at
   all: on a stalled connection — a phone on a dying 3G cell, a captive portal,
   a proxy that accepts and never answers — the promise simply never settled,
   so the assistant's «প্রাসঙ্গিক উৎস খোঁজা হচ্ছে…» line stayed on screen for as
   long as the reader waited, with no request visible in the network panel and
   no way out. A timeout turns a permanent hang into the ordinary failure path,
   which the caller already knows how to report. */
const SEARCH_TIMEOUT=12000;
/* Race, not AbortController: aborting a pending fetch prints
   `net::ERR_ABORTED` in the reader's console for a request nobody asked to
   see — «দ্রুত টাইপ করে মডাল বন্ধ করলে search/*.json fetch বাতিল» was that noise,
   not a failure. The caller still gets its timeout (the promise rejects at
   SEARCH_TIMEOUT, so a stalled connection keeps the ordinary error path the
   comment above describes); the underlying request is left alone to finish
   or die on its own, and a later attempt reuses the HTTP cache. */
const searchFetch=(url,as)=>{
  const work=fetch(url).then(r=>{if(!r.ok)throw 0;return as==='text'?r.text():r.json()});
  /* The vm sandboxes the regression tests build this block inside model a page
     without timer APIs; without a timer there is simply no timeout to race —
     the caller's own timeout still covers a stalled connection. */
  if(typeof setTimeout!=='function')return work;
  let timer=null;
  const timeout=new Promise((_,rej)=>{timer=setTimeout(()=>rej(Error('timeout')),SEARCH_TIMEOUT)});
  return Promise.race([work,timeout]).then(v=>{clearTimeout(timer);return v},e=>{clearTimeout(timer);throw e});
};
const DEEP={meta:null,stop:null,keys:"",shards:new Map(),ready:null,
 init(){return this.ready||(this.ready=Promise.all([searchFetch("search/meta.json","json"),searchFetch("search/keys.txt","text")])
  .then(([m,k])=>{this.meta=m;this.stop=new Set(m.stop);this.keys=k;return true}).catch(()=>{this.ready=null;return false}))},
 shard(i){let p=this.shards.get(i);if(!p){p=searchFetch("search/"+String(i).padStart(3,"0")+".json","json");this.shards.set(i,p);p.catch(()=>this.shards.delete(i))}return p},
 ids(b64){const s=atob(b64),out=[];let v=0,sh=0,prev=-1;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);v|=(c&127)<<sh;if(c&128)sh+=7;else{prev+=v;out.push(prev);v=0;sh=0}}return out},
 /* ফল: লেখার চাবির Set; খোঁজার মতো শব্দ না থাকলে বা সূচি না পাওয়া গেলে null */
 async find(q){try{const terms=[...new Set(searchTokens(q))];if(!terms.length||!(await this.init()))return null;
   const use=terms.filter(t=>!this.stop.has(t));if(!use.length)return null;
   let acc=null;
   for(const t of use){const set=new Set();
    for(const a of searchAlts(t)){if(this.stop.has(a))continue;const sh=await this.shard(searchShard(a,this.meta.shards));
     for(const tok in sh)if(tok.startsWith(a))for(const id of this.ids(sh[tok]))set.add(id)}
    acc=acc?new Set([...acc].filter(x=>set.has(x))):set;if(!acc.size)break}
   const out=new Set();for(const id of acc)out.add(this.keys.slice(keyAt(id),keyAt(id)+14));return out}catch(e){return null}}};
/* ===== প্রশ্ন লেখার সময় মিলে-যাওয়া লেখা ও ভিডিও (ask.html) =====
   পাঠক প্রশ্ন লিখতে থাকলে সাইটে আগে থেকে থাকা মিলে-যাওয়া লেখা (প্রশ্নোত্তর + ফতোয়া) ও ভিডিও খুঁজে দেয়।
   তথ্য: search/titles.json + search/tNN.json (শিরোনামের শব্দ), search/NNN.json (লেখার ভেতরের শব্দ), rel/NN.json (শিরোনাম), youtube-videos.json (ভিডিও)।
   সাধারণ সার্চের সাথে পার্থক্য: এখানে পুরো বাক্য আসে, তাই সব শব্দ থাকা লাগে না — কম-ব্যবহৃত (বিষয়-নির্দেশক) শব্দের ওজন বেশি,
   শিরোনামে মিল লেখার ভেতরের মিলের চেয়ে বেশি দামি, আর ছোট শিরোনামে মিল লম্বা শিরোনামের চেয়ে বেশি দামি। */
/* বিভক্তি/ক্রিয়ার শেষাংশ (foldBn-এর পরের রূপে): "তাহাজ্জুদের" → "তাহাজ্জুদ", "জানলে" → "জানল" */
const ASK_SUFFIXES=["গুলোকে","গুলোর","গুলোতে","গুলো","গুলি","দেরকে","দের","টির","টিকে","টি","টা","কে","তে","েরা","ের","রা","\u09dfের","সিলেন","সিল","লেন","লাম","লে","বেন","বে","সেন","সে","তেন","েন","\u09df","ে","র","ই","ও"];
/* প্রশ্নে প্রায়ই থাকে কিন্তু বিষয় বোঝায় না এমন শব্দ (foldBn-এর পরের রূপে) */
const ASK_SKIP=new Set("কি কেন কিভাবে কোন কোথা\u09df কখন কত ক\u09df কিনা নাকি জদি তাহলে আমি আমার আমাদের আমরা আপনি আপনার আপনারা জানতে জানাবেন চাই বলুন বলবেন দ\u09dfা প্রস্ন উত্তর সম্পর্কে বিস\u09dfে ব্জাপারে একটি একটা একজন এটা এটি সেটা হবে হ\u09df করা করে করলে করতে জাবে জা\u09df আসে নি\u09dfে থেকে জন্জ এবং অথবা বা ও না ভাই আসসালামু আলাইকুম সালাম ধন্জবাদ প্লিজ অনুগ্রহ কিসু খুব অনেক তো এর এত এতো এতগুলো কেমন হচ্সে হচ্সেন হ\u09dfেসিল করেসিলেন করেসিল করেসেন সিলেন আসেন থাকবে পারি পারব পারবে পারবো জাবেন দিতে নিতে হলো গেলে গেসে দিলে নিলে the an is are was do does did can how what why when who which you your my me we of to in on for and or it this that hello hi please".split(" "));
/* লেখার ভেতরের সূচিতে অতিসাধারণ হওয়ায় বাদ পড়লেও শিরোনামের সূচিতে
   এগুলো গুরুত্বপূর্ণ বিষয়শব্দ। শুধু সহকারীর অনুসন্ধানে সেগুলো বাদ দিই না। */
// Small, explicit Banglish vocabulary used only for source search; unknown
// words remain intact so they are not silently dropped as if understood.
const ROMAN_BN={shishu:'শিশু',sishu:'শিশু',bachcha:'বাচ্চা',baccha:'বাচ্চা',sontan:'সন্তান',nobojatok:'নবজাতক',jonmo:'জন্ম',jonmogrohon:'জন্মগ্রহণ',muslim:'মুসলিম',fitrat:'ফিতরাত',fitrah:'ফিতরাত',prottek:'প্রত্যেক',protyek:'প্রত্যেক',sunechi:'শুনেছি',shunechi:'শুনেছি',hisebe:'হিসেবে',hishebe:'হিসেবে',kore:'করে',naki:'নাকি',namaj:'নামাজ',namaz:'নামাজ',namajer:'নামাজের',namazer:'নামাজের',namaje:'নামাজে',namaze:'নামাজে',salat:'সালাত',salah:'সালাত',salater:'সালাতের',roja:'রোজা',roza:'রোজা',rojar:'রোজার',rozar:'রোজার',siyam:'সিয়াম',quran:'কুরআন',quraner:'কুরআনের',koran:'কুরআন',hadis:'হাদিস',hadith:'হাদিস',hadiser:'হাদিসের',hadither:'হাদিসের',allah:'আল্লাহ',allaher:'আল্লাহর',islam:'ইসলাম',islamer:'ইসলামের',nabi:'নবি',rasul:'রাসুল',fazr:'ফজর',fajr:'ফজর',ramadan:'রমজান',ramzan:'রমজান',doa:'দোয়া',dua:'দোয়া',oju:'অজু',wudu:'অজু',gurutto:'গুরুত্ব',gurutwo:'গুরুত্ব',importance:'গুরুত্ব',rekhe:'রেখে',injection:'ইনজেকশন',nile:'নিলে',venge:'ভেঙে',vange:'ভাঙে',jay:'যায়',ki:'কি',keno:'কেন',kivabe:'কিভাবে',kibhabe:'কিভাবে'};
function normalizeRoman(q){return String(q).replace(/[A-Za-z]+/g,w=>ROMAN_BN[w.toLowerCase()]||w)}
/* Source-preface is not itself the subject, but the original question is kept
   unchanged for the model. Do not strip standalone questions about Sunnah. */
function stripSourcePreface(q){return q.replace(/(?:কুরআন|কোরআন|কুরান|কোরান)(?:ের)?\s*(?:ও|এবং|এবঙ)\s*(?:সুন্নাহ(?:র|ের)?|হাদিস(?:ের)?)\s*(?:আলোকে|অনুজায়ি|অনুসারে|ভিত্তিতে)/gu,' ')}
const ASSISTANT_TITLE_TOPICS=new Set(["সালাত","ইসলাম","আল্লাহ","নবি","রাসুল","ইবাদত"]);
// Interrogative and auxiliary forms are not subjects. This only affects
// assistant candidate search; the full question remains model context.
const ASSISTANT_QUERY_FILLERS=new Set('করব করবো করবেন করি পারবো পারবেন'.split(' ').map(foldBn));
const ASK_LEN="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; /* tools/build-site-data.cjs-এর LEN_CHARS */
const askCp=t=>[...t].length,askMinPrefix=t=>[...t][1]==="\u09cd"?5:3;
/* একটি শব্দ → খোঁজার রূপগুলো [[রূপ, শুরু মিললেই চলবে?]]; শব্দটি (বা তার মূল রূপ) খুব সাধারণ হলে null।
   ছোট মূল রূপ (৩ অক্ষর) হুবহু মিলতে হয় — নইলে "বানর" থেকে "বান" হয়ে "বান্দা"-ও ধরা পড়ত */
// One code-point edit (including an adjacent transposition), same initial
// character. Used only for a unique vocabulary match, never as a verdict.
function oneTypo(a,b){const x=[...a],y=[...b];if(x.length<4||x.length>24||y.length<4||y.length>24||x[0]!==y[0]||Math.abs(x.length-y.length)>1||a===b)return false;
 let i=0,j=0,edits=0;while(i<x.length&&j<y.length){if(x[i]===y[j]){i++;j++;continue}if(++edits>1)return false;
  if(x.length===y.length&&x[i]===y[j+1]&&x[i+1]===y[j]){i+=2;j+=2}else if(x.length>y.length)i++;else if(x.length<y.length)j++;else{i++;j++}}
 return edits+(x.length-i)+(y.length-j)===1;}
function askForms(tok,stop,assistant=false){const out=new Map();
 // Common conjugations of tying/binding differ from article-headword forms.
 // Keep this mapping narrow: it finds candidates, not an answer or a ruling.
 if(/^(?:বাধবো|বাধবে|বাধব|বাধেন|বাধুন|বেধে|বেধেসে|বেধেসেন|বাধার|বাধা)$/u.test(tok))return [["বাধা",true],["বেধে",true],["বাধবে",true]];
 if(assistant&&tok===foldBn('কাকে'))return [[foldBn('কাকে'),true],[foldBn('কাদের'),true]];
 // Colloquial conjugations of giving are candidate alternatives, not a ruling.
 if(assistant&&/^(?:দেব|দেবো|দিব|দিবো|দেবে|দেবেন)$/u.test(tok))return ['দেওয়া','দিতে','দান','প্রদান'].map(x=>[foldBn(x),true]);
 // Nominal forms for breaking are equivalent for candidate discovery only.
 if(assistant&&/^(?:ভাঙা|ভাঙ্গা|ভাঙার|ভাঙ্গার|ভঙ্গ|ভঙ্গের)$/u.test(tok))return [["ভাঙা",true],["ভাঙ্গা",true],["ভঙ্গ",true]];
 for(const a of searchAlts(tok)){if(stop.has(a)||ASK_SKIP.has(a))return null;
  out.set(a,askCp(a)>=askMinPrefix(a));
  for(const s of ASK_SUFFIXES){if(!a.endsWith(s))continue;const r=a.slice(0,-s.length),n=askCp(r);if(n<3)continue;
   if(stop.has(r)||ASK_SKIP.has(r))return null;
   const pre=n>=4&&n>=askMinPrefix(r);if(pre||!out.has(r))out.set(r,pre)}}
 return [...out]}
const SUGGEST={tm:null,side:null,ready:null,tsh:new Map(),relc:new Map(),bodyc:new Map(),vid:null,typo:null,
 typoVocab(){if(!this.typo){this.typo=searchFetch('search/typo-vocab.json','json').then(v=>{if(v?.v!==1||v.n!==DEEP.meta.n||!/^[a-f0-9]{64}$/.test(v.hash||'')||v.hash!==this.tm.typoHash||!Array.isArray(v.words)||v.words.length>50000||v.words.some(w=>typeof w!=='string'||[...w].length>24))throw Error('Invalid spelling index');return v.words});this.typo.catch(()=>{this.typo=null})}return this.typo},
 init(){return this.ready||(this.ready=Promise.all([DEEP.init(),searchFetch("search/titles.json","json")])
  .then(([ok,t])=>{if(!ok||!t||!t.len||!t.side)throw 0;const s=atob(t.side);this.tm=t;this.side=i=>(s.charCodeAt(i>>3)>>(i&7))&1?"f":"q";return true}).catch(()=>{this.ready=null;return false}))},
 tshard(i){let p=this.tsh.get(i);if(!p){p=searchFetch("search/t"+String(i).padStart(2,"0")+".json","json");this.tsh.set(i,p);p.catch(()=>this.tsh.delete(i))}return p},
 rel(k,strict=false){const f=k.slice(-2);let p=this.relc.get(f);if(!p){p=searchFetch("rel/"+f+".json","json");this.relc.set(f,p);p.catch(()=>this.relc.delete(f))}return p.then(o=>{if(strict&&!o[k])throw Error("Search record missing");return o[k]||null},e=>{if(strict)throw e;return null})},
 /* লেখার ফলের বিষয়সূচক শব্দ কাছাকাছি আছে কি না: শব্দ দুটি আলাদা প্রসঙ্গে
    থাকা দীর্ঘ লেখা যেন সম্ভাব্য উত্তর হিসেবে অকারণে না উঠে আসে। */
 async bodyNear(k,groups,strict=false){try{const f=k.slice(-3);let p=this.bodyc.get(f);if(!p){p=searchFetch("texts/"+f+".json","json");this.bodyc.set(f,p);p.catch(()=>this.bodyc.delete(f))}
  const row=(await p)[k];if(!row||!row.h){if(strict)throw Error("Search record missing");return false}const words=searchTokens(String(row.h).replace(/<!--[\s\S]*?-->|<[^>]*>/g," "));
  const hits=groups.map(forms=>{const a=[];for(let i=0;i<words.length;i++)if(forms.some(([x,pre])=>pre?words[i].startsWith(x):words[i]===x))a.push(i);return a});
  if(hits.some(x=>!x.length))return false;for(const i of hits[0])if(hits.every(h=>h.some(j=>Math.abs(j-i)<=70)))return true;return false;
 }catch(e){if(strict)throw e;return false}},
 /* ভিডিওর তালিকা একবারই আনা হয়; শিরোনামের শব্দ → ভিডিও। ৮%-এর বেশি শিরোনামে থাকা শব্দ (বক্তার নাম ইত্যাদি) বাদ */
 videos(){return this.vid||(this.vid=searchFetch("youtube-videos.json","json").then(all=>{
   const list=all.filter(v=>v&&/^[\w-]{11}$/.test(v.id||"")&&typeof v.title==="string"),map=new Map();
   const toks=list.map(v=>[...new Set(searchTokens(v.title).filter(t=>!/^\d+$/.test(t)))]);
   toks.forEach((ts,i)=>ts.forEach(t=>{let l=map.get(t);if(!l)map.set(t,l=[]);l.push(i)}));
   const cap=list.length*.08,len=toks.map(ts=>Math.max(1,ts.filter(t=>map.get(t).length<=cap).length));
   for(const [t,l] of [...map])if(l.length>cap)map.delete(t);
   return {list,map,len,vocab:[...map.keys()]}}).catch(()=>{this.vid=null;return null}))},
 /* T = প্রতিটি শব্দ কোন কোন শিরোনামে আছে, B = কোন কোন লেখার ভেতরে আছে (ভিডিওর জন্য null), w = শব্দের ওজন, raw = শব্দটি কতটা বিরল।
    দেখানোর শর্ত: শিরোনামে অন্তত ২টি শব্দের মিল (অথবা ১টি খুব নির্দিষ্ট শব্দ) এবং প্রশ্নের ওজনের বড় অংশ শিরোনামে আছে;
    অথবা ৩+ শব্দের সবগুলো লেখার ভেতরে আছে এবং শিরোনামেও কিছু মিল আছে */
 score(N,T,B,w,raw,lenOf){const n=T.length,W=w.reduce((x,y)=>x+y,0),tw=new Float32Array(N),tc=new Uint8Array(N),tx=new Float32Array(N),bw=B?new Float32Array(N):null,out=[];
  T.forEach((s,i)=>{for(const id of s){tw[id]+=w[i];tc[id]++;if(raw[i]>tx[id])tx[id]=raw[i]}});
  if(B)B.forEach((s,i)=>{for(const id of s)bw[id]+=w[i]});
  for(let id=0;id<N;id++){if(!tc[id])continue;const M=tw[id],t=M/(M+.5*(W-M)),b=bw?bw[id]/(bw[id]+.5*(W-bw[id])):t;
   if(!((t>=.6&&(tc[id]>=2||tx[id]>=(n===1?3:5)))||(bw&&n>=3&&b>=.999&&t>=.35)))continue;
   const sc=.7*t*(.25+.75*Math.sqrt(Math.min(1,tc[id]/lenOf(id))))+.3*b;if(sc>=.4)out.push([id,sc])}
  return out.sort((x,y)=>y[1]-x[1]||x[0]-y[0])},
 /* ফল: {texts:[{k,side,title,cat}], videos:Promise<[{id,title,channel}]>}; সূচি না পাওয়া গেলে null।
    ভিডিওর তালিকা বড় (প্রথমবার আনতে সময় লাগে), তাই লেখার ফল আগে ফেরে আর ভিডিও আলাদা Promise-এ আসে */
 async find(q,{includeVideos=true,includeBodyMatches=false}={}){try{
   if(!(await this.init()))return null;
   const vp=includeVideos?this.videos():Promise.resolve(null),stop=includeBodyMatches?new Set([...DEEP.stop].filter(t=>!ASSISTANT_TITLE_TOPICS.has(t))):DEEP.stop,seen=new Set(),same=new Set(),G=[],original=[];
   const question=includeBodyMatches?stripSourcePreface(foldBn(normalizeRoman(q))):q,queryWords=searchTokens(question);
   const prayer=includeBodyMatches&&queryWords.some(t=>/^(?:নামাজ|সালাত)/u.test(t));
   for(const t of queryWords){if(/^\d+$/.test(t)||seen.has(t)||(includeBodyMatches&&ASSISTANT_QUERY_FILLERS.has(t)))continue;seen.add(t);
    const f=prayer&&/^(?:পড়ব|পড়বো|পড়বে|পড়বেন)$/u.test(t)?[[t,true],['পড়া',true],['পড়তে',true],['আদায়',true]]:askForms(t,stop,includeBodyMatches);if(!f)continue;
    const id=f.map(x=>x[0]).sort().join("|");if(same.has(id))continue;same.add(id);G.push(f);original.push(t);if(G.length>=12)break}
   if(!G.length)return {texts:[],videos:Promise.resolve([]),limited:true};
   const N=DEEP.meta.n,nb=DEEP.meta.shards,nt=this.tm.shards,B=[],T=[];
   await Promise.all(G.map(async(forms,g)=>{const b=new Set(),t=new Set();
    await Promise.all(forms.map(async([p,pre])=>{const i=searchShard(p,nb),[bs,ts]=await Promise.all([DEEP.shard(i),this.tshard(i%nt)]);
     const take=(sh,set)=>{if(pre){for(const tok in sh)if(tok.startsWith(p))for(const x of DEEP.ids(sh[tok]))set.add(x)}else if(Object.prototype.hasOwnProperty.call(sh,p))for(const x of DEEP.ids(sh[p]))set.add(x)};
     take(bs,b);take(ts,t)}));
    B[g]=b;T[g]=t}));
   // Only one completely unmatched word with another topic may be tried.
   // If several words are one edit away, require exactly one to co-occur in
   // a title with the rarest available topic. Do not guess among ties.
   let correction=null;
   const missing=G.map((_,i)=>!B[i].size&&!T[i].size?i:-1).filter(i=>i>=0);
   if(includeBodyMatches&&G.length>=2&&missing.length===1&&/^[\u0980-\u09ff]+$/u.test(original[missing[0]])&&[...original[missing[0]]].length>=4){
    const i=missing[0],matches=[];for(const word of await this.typoVocab())if(oneTypo(original[i],word)){matches.push(word);if(matches.length>6)break}
    const sets=async word=>{const form=askForms(word,stop,true),b=new Set(),t=new Set();if(!form)return {form,b,t};
     for(const [p,pre] of form){const shard=searchShard(p,nb),[bs,ts]=await Promise.all([DEEP.shard(shard),this.tshard(shard%nt)]);
      const take=(obj,set)=>{if(pre){for(const tok in obj)if(tok.startsWith(p))for(const id of DEEP.ids(obj[tok]))set.add(id)}else if(Object.prototype.hasOwnProperty.call(obj,p))for(const id of DEEP.ids(obj[p]))set.add(id)};take(bs,b);take(ts,t)}return {form,b,t}};
    if(matches.length&&matches.length<=6){const options=await Promise.all(matches.map(async word=>({word,...await sets(word)})));let picks=options;
     if(options.length>1){const anchors=T.filter((s,n)=>n!==i&&s.size).sort((a,b)=>a.size-b.size),anchor=anchors[0];picks=anchor?options.filter(o=>[...o.t].some(id=>anchor.has(id))):[]}
     if(picks.length===1&&picks[0].form&&(picks[0].b.size||picks[0].t.size)){const p=picks[0];G[i]=p.form;B[i]=p.b;T[i]=p.t;correction={from:original[i],to:p.word}}
    }
   }
   /* raw = শব্দটি কত কম লেখায় আছে (বেশি = বেশি নির্দিষ্ট); কোনো লেখায় না থাকা শব্দ (বানান ভুল, নাম) কম ওজন পায় */
   const raw=B.map(s=>s.size?Math.log(N/(1+s.size)):0),w=raw.map(v=>v?Math.min(5,Math.max(1,v)):1.2),L=this.tm.len;
   let ranked=this.score(N,T,B,w,raw,id=>Math.max(1,ASK_LEN.indexOf(L[id])));
   /* A one-word subject can be common yet meaningful (e.g. রোজা). Use
      matching titles as candidates, not answers; the Worker still checks the
      body and the model must establish relevance. Avoid broad short stems. */
   if(includeBodyMatches&&G.length===1&&!ranked.length){
    let candidates=T[0];
    if(!G[0].some(([t])=>askCp(t)>=4||ASSISTANT_TITLE_TOPICS.has(t))){
     // Short subjects can be meaningful, but prefix matching them would also
     // admit unrelated words. Use only exact indexed title tokens here.
     candidates=new Set();
     for(const [form] of G[0])if(askCp(form)===3){const sh=await this.tshard(searchShard(form,nb)%nt);if(Object.prototype.hasOwnProperty.call(sh,form))for(const id of DEEP.ids(sh[form]))candidates.add(id)}
    }
    ranked=[...candidates].map(id=>[id,1/Math.max(1,ASK_LEN.indexOf(L[id]))]).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
   }
   // A general importance question should also consider subject titles even
   // when they do not contain the word "importance". This broadens candidate
   // discovery only; the Worker still receives the complete question and
   // requires the subject in the source before allowing it as evidence.
   if(includeBodyMatches&&G.length>1&&!B.some((b,i)=>!b.size&&!T[i].size)){
    const generic=t=>t.startsWith(foldBn('গুরুত্ব'))||t.startsWith(foldBn('ফজিলত'))||t.startsWith(foldBn('ফযীলত'));
    const subjects=original.map((t,i)=>generic(t)?-1:i).filter(i=>i>=0);
    if(subjects.length===1){const existing=new Set(ranked.map(([id])=>id));
     const extra=[...T[subjects[0]]].filter(id=>!existing.has(id)).map(id=>[id,1/Math.max(1,ASK_LEN.indexOf(L[id]))]);
     extra.sort((a,b)=>b[1]-a[1]||a[0]-b[0]);ranked.push(...extra);
    }
   }
   /* অজানা বিষয়শব্দকে অবহেলা করে সাধারণ শব্দে উত্তর দেওয়া নিরাপদ নয়। */
   if(includeBodyMatches&&G.length>1&&B.some((b,i)=>!b.size&&!T[i].size))ranked=[];
   /* এআই সহকারীর জন্য লেখার ভেতরে মেলা ফলও খুঁজি। অন্তত দুটি বিষয়সূচক শব্দ
      এবং মোট ওজনের প্রায় সব মিলতে হবে।
      শিরোনামের ফল আগে, লেখার ফল পরে: এগুলো সম্ভাব্য উৎস, নিশ্চিত উত্তর নয়। */
   if(includeBodyMatches&&!B.some((b,i)=>!b.size&&!T[i].size)&&["q","f"].some(side=>ranked.filter(([id])=>this.side(id)===side).length<3)){
    const total=w.reduce((a,b)=>a+b,0),sum=new Float32Array(N),counts=new Uint8Array(N);
    B.forEach((set,i)=>{for(const id of set){sum[id]+=w[i];counts[id]++}});
    const seen=new Set(ranked.map(row=>row[0])),body=[];
    for(let id=0;id<N;id++)if(!seen.has(id)&&sum[id]>=total*.98&&G.length>=2&&counts[id]>=2)body.push([id,sum[id]/total]);
    body.sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
    // Many tied body-only candidates have the same index score. Checking only
    // the first 20 keys can miss a nearby passage later in the corpus. Scan in
    // small bounded batches until both categories have enough candidates.
    const candidates=body.slice(0,48),countsBySide=side=>ranked.filter(([id])=>this.side(id)===side).length;
    for(let i=0;i<candidates.length;i+=6){
     if(countsBySide('q')>=3&&countsBySide('f')>=3)break;
     const batch=candidates.slice(i,i+6),near=await Promise.all(batch.map(([id])=>this.bodyNear(DEEP.keys.slice(keyAt(id),keyAt(id)+14),G,includeBodyMatches)));
     ranked.push(...batch.filter((_,j)=>near[j]));
    }
   }
   // A question's intent (when/how) is often expressed by a different word
   // in article titles. Add a bounded set of title candidates and rank them
   // ahead of generic subject hits, without relaxing unknown subject groups.
   // These are still unverified candidates, not answers or semantic proof.
   if(includeBodyMatches&&ranked.length&&!B.some((b,i)=>!b.size&&!T[i].size)){
    const when=queryWords.some(t=>t===foldBn('কখন'));
    const how=queryWords.some(t=>t===foldBn('কিভাবে')||t===foldBn('কীভাবে'));
    const intent=(when?[['কখন',5],['সময়',4],['ওয়াক্ত',4],['সময়সীমা',4],['শুরু',1],['শেষ',1]]:how?[['পদ্ধতি',5],['কিভাবে',5],['যেভাবে',5],['নিয়ম',4]]:[]).map(([word,weight])=>[foldBn(word),weight]);
    const subjects=T.filter((_,i)=>!(prayer&&/^(?:পড়ব|পড়বো|পড়বে|পড়বেন)$/u.test(original[i])));
    if(intent.length&&subjects.length){
     const hits=new Map();await Promise.all(intent.map(async([word,weight])=>{
      const shard=await this.tshard(searchShard(word,nb)%nt);
      for(const tok in shard)if(tok.startsWith(word))for(const id of DEEP.ids(shard[tok]))hits.set(id,Math.max(hits.get(id)||0,weight));
     }));
     const eligible=id=>subjects.every(set=>set.has(id));
     const existing=new Set(ranked.map(([id])=>id));
     const added=[...hits.keys()].filter(id=>!existing.has(id)&&eligible(id)).sort((a,b)=>hits.get(b)-hits.get(a)||a-b).slice(0,80);
     ranked.push(...added.map(id=>[id,0]));
     // For a single subject, retain short general titles alongside more
     // specific how/when titles; the model still checks the actual evidence.
     const priority=id=>eligible(id)?Math.max(hits.get(id)||0,G.length===1&&ASK_LEN.indexOf(L[id])>0&&ASK_LEN.indexOf(L[id])<=4?4:0):0;
     ranked.sort((a,b)=>priority(b[0])-priority(a[0])||b[1]-a[1]||a[0]-b[0]);
    }
   }
   const pick={q:[],f:[]};for(const [id] of ranked){const s=this.side(id);if(pick[s].length<6)pick[s].push(id)}
   const bare=v=>v.replace(/^\s*প্রশ্ন\s*[:ঃ]?\s*\([^)]{0,14}\)\s*[:ঃ]?\s*/,"").trim(),texts=[],seenT=new Set(),remaining=[];
   for(const s of ["q","f"]){const rows=await Promise.all(pick[s].map(id=>{const k=DEEP.keys.slice(keyAt(id),keyAt(id)+14);return this.rel(k,includeBodyMatches).then(r=>r&&r[0]?{k,side:s,title:bare(r[0])||r[0],cat:r[1]||""}:null)}));
    let n=0;for(const r of rows){if(!r)continue;const ft=foldBn(r.title);if(seenT.has(ft))continue;seenT.add(ft);if(n++<3)texts.push(r);else if(includeBodyMatches)remaining.push(r)}}
   if(includeBodyMatches){const rank=new Map(ranked.map(([id],i)=>[DEEP.keys.slice(keyAt(id),keyAt(id)+14),i]));
    // Use all six evidence slots even when only one category has matches.
    remaining.sort((a,b)=>rank.get(a.k)-rank.get(b.k));texts.push(...remaining.slice(0,Math.max(0,6-texts.length)));
    texts.sort((a,b)=>rank.get(a.k)-rank.get(b.k))}
   const videos=vp.then(V=>{const videos=[];
   if(V){const TV=G.map(forms=>{const s=new Set();for(const [p,pre] of forms){if(pre){for(const tok of V.vocab)if(tok.startsWith(p))for(const i of V.map.get(tok))s.add(i)}else{const l=V.map.get(p);if(l)for(const i of l)s.add(i)}}return s});
    const seenV=new Set();for(const [i] of this.score(V.list.length,TV,null,w,raw,i=>V.len[i])){const v=V.list[i],ft=foldBn(v.title);if(seenV.has(ft))continue;seenV.add(ft);videos.push({id:v.id,title:v.title,channel:v.channelTitle||""});if(videos.length>=2)break}}
    return videos}).catch(()=>[]);
   return {texts,videos,...(includeBodyMatches?{limited:true}:{}),...(correction?{correction}:{})}}catch(e){return null}}};
// The imported corpus sometimes spells court as কোটে. Only suggest the
// correction alongside a marriage term, and disclose it to the visitor; the
// original question still goes to the Worker and model unchanged.
async function assistantSearch(q){
 const normalized=foldBn(q),words=normalized.match(/[\p{L}\p{M}\p{N}]+/gu)||[];
 const mistaken=words.find(w=>w==='কোটে'||w==='কোট');
 if(mistaken&&words.some(w=>/^(?:বিবাহ|বিয়ে)(?:ের|ে|র)?$/u.test(w))){
  const corrected=String(q).replace(/(?<![\p{L}\p{M}\p{N}])কোটে?(?![\p{L}\p{M}\p{N}])/u,'কোর্ট');
  const result=await SUGGEST.find(corrected,{includeBodyMatches:true});
  // A second typo cannot be represented by a single correction hint.
  if(result&&!result.correction)return {...result,correction:{from:mistaken,to:'কোর্ট'}};
 }
 return SUGGEST.find(q,{includeBodyMatches:true});
}
/* ===== /মিলে-যাওয়া লেখা ও ভিডিও ===== */
const hostOf=u=>{try{return new URL(u).hostname.replace(/^www\./,"")}catch(e){return""}};
/* সংখ্যা বাংলা অঙ্কে: «২৪,২০৭». হোমপেজের কাউন্ট-আপ тоже এই ফর্ম্যাটারই ব্যবহার করে, তাই অ্যানিমেশনের মাঝপথেও ইংরেজি অঙ্ক আসে না। */
const formatCount=n=>new Intl.NumberFormat("bn-BD").format(n);
/* ---- সাইটেই পড়ার লেখা (texts/…json; tools/import-texts.cjs দিয়ে আনা) ---- */
const TEXT_SOURCES={ai:"মাসিক আল-ইতিছাম",at:"মাসিক আত-তাহরীক",ik:"মাসিক আল-ইখলাছ",ra:"Response to Anti-Islam",fm:"From Muslims",ia:"Islamic Authors",iz:"Insight Zone"};
/* tools/import-texts.cjs-এর keyOfUrl()-এর সাথে হুবহু এক হতে হবে */
function textKey(u){try{u=decodeURI(u)}catch(e){}let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<u.length;i++){const c=u.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}
 h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
 return (4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,"0")}
function textBucket(k){return k.slice(-3)}
/* texts/index.json: {full:{উৎস:code}, alias:{উৎস:[সারির key + লেখার key]}, missing:[key], keys:[key]}
   alias: সূচির ঠিকানাটি পুরোনো বা কাটা, কিন্তু লেখাটি সাইটে অন্য key-তে আছে (tools/build-text-index.cjs)।
   এটি না থাকলে ওই কার্ডগুলো সাইটের পাঠ না পেয়ে উৎস সাইটে চলে যেত। */
const TEXT_HOSTS={ai:"al-itisam.com",at:"at-tahreek.com",ik:"ikhlasbd.com",ra:"www.response-to-anti-islam.com",fm:"www.frommuslims.com",ia:"islamicauthors.com",iz:"www.insightzonebd.com"};
let LOCAL_TEXTS=null;
/* catalog-overlap.json (tools/build-stats.cjs): কতগুলো বাছাইকৃত (FT) সারি তৈরি
   ক্যাটালগেও আছে — «সব» চিপে একই লেখা দুইবার না গোনার জন্য। ফাইল না নামলে ০ ধরা
   হয়, অর্থাৎ পুরোনো আচরণেই চলে; কিছু ভাঙে না। */
let CATALOG_OVERLAP=0,DISTINCT_TOTAL=0,redrawLibrary=null,countedFrozen=false,allPartsCounted=false,overlapSeen=false,GROUP_COUNTS=null,resetLibraryCounts=null;
const catalogOverlapReady=(location.protocol==="file:"?Promise.resolve(0)
 :fetch("catalog-overlap.json").then(r=>r.ok?r.json():null).then(x=>{
   CATALOG_OVERLAP=x&&Number.isFinite(x.alsoInCatalog)?x.alsoInCatalog:0;
   DISTINCT_TOTAL=x&&Number.isFinite(x.distinctTotal)?x.distinctTotal:0;
   GROUP_COUNTS=x&&x.groups&&typeof x.groups==="object"?x.groups:null;
   return CATALOG_OVERLAP
  }).catch(()=>0)).then(n=>{overlapSeen=true;if(resetLibraryCounts)resetLibraryCounts();if(redrawLibrary)redrawLibrary()});
/* The alias table is needed by the reader as well as by the lists: an article that
   moved from /article_details/N to /view_question_answer/N keeps its old key in a
   bookmark, a shared link or an old card, and the reader is the page that has to
   recognise it. read-body tells the reader page apart from every other one. */
const localTextsReady=(location.protocol==="file:"||!($("qgrid")||$("fgrid")||$("read-body"))?Promise.resolve(null):fetch("texts/index.json").then(r=>r.ok?r.json():null).catch(()=>null)).then(x=>{
 if(!x||!x.n)return LOCAL_TEXTS;
 const alias=new Map();
 for(const s in (x.alias||{}))for(const pair of x.alias[s])alias.set(pair.slice(0,14),pair.slice(14));
 LOCAL_TEXTS={hosts:new Set(Object.values(x.full||{})),full:new Set(Object.keys(x.full||{})),alias,missing:new Set(x.missing||[]),keys:new Set(x.keys||[])};return LOCAL_TEXTS});
const localKeyOf=u=>{if(!LOCAL_TEXTS)return"";const k=textKey(u);
 if(LOCAL_TEXTS.keys.has(k))return k;
 if(LOCAL_TEXTS.alias.has(k))return LOCAL_TEXTS.alias.get(k);
 let h="",code="";try{const url=new URL(u);h=url.host;code=Object.keys(TEXT_HOSTS).find(c=>TEXT_HOSTS[c]===h)||""}catch(e){}
 const covered=code?LOCAL_TEXTS.full.has(code):LOCAL_TEXTS.hosts.has(h);
 return covered&&!LOCAL_TEXTS.missing.has(k)?k:""};
/* তালিকার ইউটিউব ভিডিও: কার্ডে চাপলে ইউটিউবে না গিয়ে সাইটের পাঠ-পাতায় (read.html?v=<id>) প্লেয়ার খোলে।
   শুধু এই তালিকার ভিডিওই সাইটে চলে (ভিডিওর id → চ্যানেলের নাম); তালিকায় নতুন ভিডিও দিলে তার id এখানে যোগ করতে হবে */
const SITE_VIDEOS={"pfuxmCur3j4":"Insight Zone","ADf5pMhySeI":"Insight Zone","-Q5qDzfik28":"Insight Zone"};
const siteVideo=id=>Object.prototype.hasOwnProperty.call(SITE_VIDEOS,id);
const videoIdOf=u=>{const m=/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/watch\?(?:[^#]*&)?v=|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(u||"");return m&&siteVideo(m[1])?m[1]:""};

/* ===== সূচির বিভাগ (চিপ) — ৩৪টি নামের বদলে আটটি =====
   The list used to show the 15 topic names and the 17 source names side by side:
   34 chips, most of them rare (চিকিৎসা 6, জ্ঞান 1), and the same publication
   appeared twice — once as its questions and once as its articles. These rules
   fold them: a chip shows its group's rows, and a group's name is what the
   reader searches by. Only the chips change — every row keeps its own source
   name in the data, and the search still matches that name.
   `into` is the group's chip label. */
const CAT_GROUPS=[
 {into:"আকীদা ও বিশ্বাস",cats:["আক্বীদা","বিদআত ও রসম"]},
 {into:"ইবাদত",cats:["ছালাত","ছিয়াম","হজ্জ","যাকাত ও দান","কুরবানী","পবিত্রতা"]},
 {into:"পরিবার ও সমাজ",cats:["পরিবার","উত্তরাধিকার","চিকিৎসা","খাদ্য","জ্ঞান","হাদীছ"]},
 {into:"লেনদেন ও বিবিধ",cats:["লেনদেন","বিবিধ"]},
 {into:"আত-তাহরীক",cats:["আত-তাহরীক · অংশ 1","আত-তাহরীক · অংশ 2","আত-তাহরীক · অংশ 3","আত-তাহরীক · অংশ 4","আত-তাহরীক · অংশ 5","আত-তাহরীক · অংশ 6","আত-তাহরীক · অংশ 7","আত-তাহরীক · অংশ 8","আত-তাহরীক · অংশ 9","আত-তাহরীক · অংশ 10","আত-তাহরীক · অংশ 11","আত-তাহরীক · অংশ 12","আত-তাহরীক · অংশ 13","আত-তাহরীক · অংশ 14","আত-তাহরীক · অংশ 15","আত-তাহরীক · অংশ 16","আত-তাহরীক · অংশ 17","আত-তাহরীক · অংশ 18","আত-তাহরীক · প্রবন্ধ · অংশ 1","আত-তাহরীক · প্রবন্ধ · অংশ 2","আত-তাহরীক · প্রবন্ধ · অংশ 3","আত-তাহরীক · প্রবন্ধ · অংশ 4","আত-তাহরীক · প্রবন্ধ · সূচি 1","আত-তাহরীক · প্রবন্ধ · সূচি 2","আত-তাহরীক · প্রবন্ধ · সূচি 3","আত-তাহরীক · প্রবন্ধ · সূচি 4","আত-তাহরীক · সূচি 13","আত-তাহরীক · সূচি 14","আত-তাহরীক · সূচি 15","আত-তাহরীক · সূচি 16","আত-তাহরীক · সূচি 17","আত-তাহরীক · সূচি 18","আত-তাহরীক · সূচি 1","আত-তাহরীক · সূচি 2","আত-তাহরীক · সূচি 3","আত-তাহরীক · সূচি 4","আত-তাহরীক · সূচি 5","আত-তাহরীক · সূচি 6","আত-তাহরীক · সূচি 7","আত-তাহরীক · সূচি 8","আত-তাহরীক · সূচি 9","আত-তাহরীক · সূচি 10","আত-তাহরীক · সূচি 11","আত-তাহরীক · সূচি 12","আত-তাহরীক","আত-তাহরীক · প্রবন্ধ","আত-তাহরীক · নতুন প্রবন্ধ","আত-তাহরীক · নতুন প্রশ্নোত্তর"]},
 {into:"আল-ইতিছাম",cats:["আল-ইতিছাম · অংশ 1","আল-ইতিছাম · অংশ 2","আল-ইতিছাম · অংশ 3","আল-ইতিছাম · অংশ 4","আল-ইতিছাম · অংশ 5","আল-ইতিছাম · অংশ 6","আল-ইতিছাম · অংশ 7","আল-ইতিছাম · অংশ 8","আল-ইতিছাম · অংশ 9","আল-ইতিছাম · অংশ 10","আল-ইতিছাম · প্রবন্ধ · অংশ 1","আল-ইতিছাম · প্রবন্ধ · অংশ 2","আল-ইতিছাম · প্রবন্ধ · অংশ 3","আল-ইতিছাম · প্রবন্ধ · সূচি 1","আল-ইতিছাম · প্রবন্ধ · সূচি 2","আল-ইতিছাম · প্রবন্ধ · সূচি 3","আল-ইতিছাম · সূচি 8","আল-ইতিছাম · সূচি 9","আল-ইতিছাম · সূচি 10","আল-ইতিছাম · সূচি 1","আল-ইতিছাম · সূচি 2","আল-ইতিছাম · সূচি 3","আল-ইতিছাম · সূচি 4","আল-ইতিছাম · সূচি 5","আল-ইতিছাম · সূচি 6","আল-ইতিছাম · সূচি 7","আল-ইতিছাম","আল-ইতিছাম · প্রবন্ধ","আল-ইতিছাম · অতিরিক্ত প্রশ্নোত্তর","আল-ইতিছাম · নতুন প্রবন্ধ","আল-ইতিছাম · নতুন প্রশ্নোত্তর"]},
 {into:"মাসিক আল-ইখলাছ",cats:["মাসিক আল-ইখলাছ · প্রবন্ধ · অংশ 1","মাসিক আল-ইখলাছ · প্রবন্ধ · অংশ 2","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 1","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 2","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 3","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 4","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 5","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 6","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 7","মাসিক আল-ইখলাছ · প্রবন্ধ · সূচি 1","মাসিক আল-ইখলাছ · প্রবন্ধ · সূচি 2","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · সূচি 6","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · সূচি 7","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · সূচি 1","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · সূচি 2","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · সূচি 3","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · সূচি 4","মাসিক আল-ইখলাছ · প্রশ্নোত্তর · সূচি 5","মাসিক আল-ইখলাছ · প্রশ্নোত্তর","মাসিক আল-ইখলাছ · প্রবন্ধ"]},
 {into:"From Muslims ও অন্যান্য",cats:["Response to Anti-Islam · সূচি 1","Islamic Authors · নতুন লেখা · সূচি 1","Insight Zone · নতুন লেখা · সূচি 1","From Muslims · প্রশ্নোত্তর","From Muslims · প্রবন্ধ","From Muslims · নতুন লেখা","Response to Anti-Islam","Insight Zone · নতুন লেখা","Islamic Authors · নতুন লেখা"]},
];
const CAT_OF=new Map();
for(const group of CAT_GROUPS)for(const cat of group.cats)CAT_OF.set(cat,group.into);

/* cfg: {id:"q"|"f", rows:[[বিভাগ,শিরোনাম,লিংক]], manifest:[{category,src,count}], partsKey, label, hint, loadingText} */
function setupLibrary(cfg){
 const search=$(cfg.id+"search"),chips=$(cfg.id+"chips"),grid=$(cfg.id+"grid"),stat=$(cfg.id+"stat");
 /* পৃষ্ঠা বদলের বার (#qpager / #fpager)। পুরনো HTML-এ শুধু "আরও দেখুন" বোতাম থাকলে তার জায়গায় বারটি বসে */
 let pager=$(cfg.id+"pager");
 if(!pager){const old=$(cfg.id+"more");if(old){pager=document.createElement("nav");pager.className="pager";pager.id=cfg.id+"pager";(old.parentElement&&old.parentElement.classList.contains("qmorewrap")?old.parentElement:old).replaceWith(pager)}}
 if(!search||!chips||!grid||!pager)return null;
 pager.setAttribute("aria-label","পৃষ্ঠা বদল");
 pager.innerHTML='<button type="button" class="pg-btn pg-prev" data-pg="prev">← আগের</button><span class="pg-info"></span><input class="pg-input" type="text" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="পৃষ্ঠা নম্বর লিখুন"><button type="button" class="pg-btn pg-go" data-pg="go">যান</button><button type="button" class="pg-btn pg-next" data-pg="next">পরের →</button><p class="pg-total"></p>';
 const pgPrev=pager.querySelector(".pg-prev"),pgNext=pager.querySelector(".pg-next"),pgGo=pager.querySelector(".pg-go"),pgInput=pager.querySelector(".pg-input"),pgInfo=pager.querySelector(".pg-info"),pgTotal=pager.querySelector(".pg-total");
 /* own = এটি এই তালিকার নিজের পাতা (fatwa.html): তখন বিভাগ, খোঁজ ও পৃষ্ঠা ঠিকানায় (?c= &s= &p=) রাখা হয় */
 const own=Boolean(cfg.deep),PER=LIBRARY_PAGE_SIZE;
 const manifest=cfg.manifest||[];
 const total=manifest.reduce((n,x)=>n+x.count,0);
 const loaded=new Set(),pending=new Map(),pendingBySrc=new Map(),textCache=new WeakMap(),keyCache=new WeakMap();
 /* লেখার ভেতরে সার্চের ফল: deep = যেসব লেখায় শব্দগুলো আছে (চাবির Set), deepFor = কোন খোঁজের জন্য */
 let deep=null,deepFor="",deepSeq=0,deepBusy=false;
 const rowKey=row=>{let k=keyCache.get(row);if(k===undefined){k=localKeyOf(row[2]);if(LOCAL_TEXTS)keyCache.set(row,k)}return k};
 /* একই লেখা দুবার দেখানো হয় না। তুলনা হুবহু লিংকের নয় — একই পত্রিকা একই লেখার দুটি ঠিকানা
    দিতে পারে (at-tahreek.com/article_details/922193 বনাম …/article/922193, ra-র পুরোনো
    /show/<slug>/409 বনাম নতুন /bn/posts/409/<slug>), শতাংশ-এনকোডিং-ও আলাদা হতে পারে
    (%e0… বনাম %E0…, - বনাম %2D)। তাই ঠিকানাটি আগে সরল করা হয় (decodeURI + ছোট হাতের হোস্ট +
    শেষের / বাদ + #… ও ?… বাদ), তারপর উৎসের নিজের আইডি থাকলে (sourceId) সেটিই পরিচয়।
    এটি না থাকলে একই লেখা দুইবার গুনে পৃষ্ঠা-সংখ্যা ফুলে উঠত (৮,২০৮ পৃষ্ঠা দেখাচ্ছিল,
    অথচ প্রকৃত সংখ্যা ১,১৮৮)। */
 const normAddr=u=>{let s=String(u||"").trim(),h="",rest="";try{const x=new URL(s);h=x.host.toLowerCase().replace(/^www\./,"");rest=x.pathname}catch(e){try{rest=decodeURI(s)}catch(e2){rest=s}}
  try{rest=decodeURI(rest)}catch(e){}
  rest=rest.replace(/\/+$/,"");
  return (h?h+"|":"")+rest};
 /* উৎসের নিজের আইডি (tools/source-id.cjs-এর sourceId()-এর সাথে এক) — একই লেখার দুই ঠিকানা চেনার উপায় */
 const sourceId=u=>{const s=String(u||"");let m;
  m=/\/article_details\/(\d+)/.exec(s);if(m)return "a"+m[1];                 /* at / ai / ik */
  m=/\/article\/(\d+)\/?$/.exec(s);if(m)return "a"+m[1];                   /* একই লেখার পুরোনো ঠিকানা */
  m=/\/bn\/posts\/(\d+)(?:\/|$)/.exec(s);if(m)return "r"+m[1];               /* ra নতুন */
  m=/\/show\/[^/]+\/(\d+)\/?$/.exec(s);if(m)return "r"+m[1];                /* ra পুরোনো */
  /* আল-ইতিছামের প্রশ্নোত্তর একই লেখা দুই ঠিকানায় দেয়: /view_question_answer/N আর
     /article_details/N (২৩টি সংখ্যা দুই ধাঁচেই আছে)। তাই দুটোই এক পরিচয় "a"-তে ধরা হয়। */
  m=/\/view_question_answer\/(\d+)/.exec(s);if(m)return "a"+m[1];
  m=/islamicauthors\.com\/article\/([^/?#]+)$/i.exec(s);if(m)return "i"+m[1].toLowerCase();
  return ""};
 /* পরিচয়ে হোস্টও থাকে: at-tahreek আর al-itisam দুজনেই /article_details/130 ধাঁচের ঠিকানা দেয়
    (৫,৩৭২টি সংখ্যা দুই সাইটে একই)। হোস্ট বাদ দিলে ওই লেখাগুলো ভুল করে এক হয়ে যেত। */
 /* হোস্ট: যেমন "at-tahreek.com"। URL না মিললে ফাঁকা — আর ফাঁকা হোস্টে দুটি আলাদা সাইট
    কখনো এক পরিচয় পাবে না, তাই ঠিকানা না মিললে হোস্ট নেওয়া হয় ঠিকানার লেখা থেকেই। */
 const hostOfUrl=u=>{const s=String(u);let h="";try{h=new URL(s).host.toLowerCase()}catch(e){const m=/^[a-z]+:\/\/([^\/?#]+)/i.exec(s);h=m?m[1].toLowerCase():s.toLowerCase().slice(0,40)}
  return h.replace(/^www\./,"")};
 const keyOf=u=>{const id=sourceId(u);return id?"id:"+hostOfUrl(u)+":"+id:"u:"+normAddr(u)};
 /* সারির ক্রম সবসময় একই থাকে: আগে বাছাইকৃত সারি, তারপর manifest-এর ক্রমে প্রতিটি অংশ — কোন অংশ আগে লোড হলো তার উপর নির্ভর করে না (নইলে একই পৃষ্ঠা নম্বরে ভিন্ন লেখা আসত) */
 /* The hand-kept base list and the generated catalogue overlap: every one of the
    399 `FT` rows and 121 of the 124 `QS` rows also appear in a `*-catalog-part-NN`
    file. Concatenating them counted the same article twice, so «সব» said ২৬,৯৪৪
    while the true distinct total is ২৬,৪৭২, and `index` (keyed by `keyOf`) silently
    dropped the base row in favour of the catalogue copy. Base rows the catalogue
    does not carry are still kept — they are the ones that make this list richer
    than the file dump. */
 const base=cfg.rows.slice(),added=new Map();
 let rows=base.slice();const index=new Map(rows.map(x=>[keyOf(x[2]),x]));
 /* Every row the generated catalogue carries, by identity. A base row in here is
    already counted by `manifest`'s own `count`, so it must not be added again.
    The parts are read once here (about 4 MB of JSON, already on the wire for the
    list itself) instead of being counted a fourth time from the declared totals. */
 const allPartKeys=new Set();
 for(const entry of (cfg.manifest||[])){
  const part=(window[cfg.partsKey]||{})[entry.category];
  if(Array.isArray(part))for(const row of part)allPartKeys.add(keyOf(row[2]));
 }
 /* The parts are loaded lazily, so at this point `allPartKeys` still holds only
    whatever an earlier visit left in `window`. The exact figure — how many of the
    hand-kept base rows the generated catalogue also carries — is measured at build
    time by tools/build-stats.cjs into catalog-overlap.json, so «সব» never adds a
    written row twice even before a single part has arrived. */
 const baseKept=base.filter(x=>!allPartKeys.has(keyOf(x[2])));

 /* Already-loaded parts settle this exactly; for a first visit the build-time
    figure stands in. Never subtract more than the list actually holds. */
 const redundant=Math.min((allPartKeys.size?base.length-baseKept.length:(CATALOG_OVERLAP||0)),base.length);
 counted=base.length-redundant;
 base.length=0;base.push(...baseKept);
 /* `index` was built from the untrimmed list; rebuild it so a base row the
    catalogue also carries cannot linger under two identities. */
 rows=base.slice();index.clear();for(const x of rows)index.set(keyOf(x[2]),x);
 /* page = চাওয়া পৃষ্ঠা, pages = মোট পৃষ্ঠা, have = এ পর্যন্ত লোড হওয়া সারিতে যত পৃষ্ঠা হয়; hold = ঠিকানা থেকে ফেরানো পৃষ্ঠা প্রথম লোড শেষ না হওয়া পর্যন্ত ছাঁটা হয় না */
 let cur=ALL,page=1,pages=1,have=1,failed=false,hold=false,restored=false;
 /* touched = পাঠক বিভাগ/সার্চ ছুঁয়েছেন, বা একটি অংশ নামতে শুরু করেছে। তার আগে
    «পৃষ্ঠা ১ / …» সৎ (কিছুই জানা নেই); পরে যা এসেছে তা দিয়েই পৃষ্ঠা গণনা চলে। */
 let touched=false;
 const inCategory=(x,c)=>c===ALL||groupOf(x)===c;
 /* A chip filters by group: its rows are every row whose category folds into it. */
 const groupOf=x=>CAT_OF.get(x[0])||x[0];
 const known=new Set([...rows.map(x=>x[0]),...manifest.map(x=>x.category)]);
 const cats=[ALL,...CAT_GROUPS.map(g=>g.into).filter(name=>CAT_GROUPS.find(g=>g.into===name).cats.some(c=>known.has(c)))];
 const partsFor=c=>c===ALL?manifest:manifest.filter(x=>CAT_GROUPS.some(g=>g.into===c&&g.cats.includes(x.category)));
 /* গ্রুপের মোট লেখা: ক্যাটালগের অংশগুলোর গণনা + বাছাইকৃত সারি (base)। একই লিংক দুই অংশে থাকলে
    কোথাও দুইবার গোনা হয় না — ক্যাটালগ এমনিতেই এক-একটি অনন্য সারি। */
 const countCache=new Map();
 /* catalog-overlap.json এলে ও সব অংশ এলে চিপের সংখ্যা নতুন করে গোনা হয় */
 resetLibraryCounts=()=>countCache.clear();
 /* একই লেখা দুই ক্যাটালগ-অংশে থাকলে চিপে একবারই গোনা হয় — নইলে ফাঁক পূরণের নতুন অংশের
    সারিগুলো পুরোনো অংশের সাথে মিলে সংখ্যা বেশি দেখাত। তালিকা লোড হওয়ার পর প্রকৃত সারি থেকেই
    গোনা হয় (একই পরিচয় একবার); তার আগে অংশগুলোর গণনা ধরে, যেখানে একই `src` দুইবার গোনা হয় না। */
 const partOwner=new Map();                    /* part → তার group */
 for(const x of manifest)partOwner.set(x.category,CAT_OF.get(x.category)||x.category);
 /* base-এর যত সারি এখন পর্যন্ত লোড হওয়া অংশগুলোতেও আছে — সেগুলো «সব»-এ যোগ হবে না */
 const baseDup=()=>base.filter(x=>allPartKeys.has(keyOf(x[2]))).length;
 const countOf=c=>{
  /* «সব»-এর সংখ্যা একটাই সত্য: ক্যাটালগের অনন্য লেখা + ক্যাটালগে নেই এমন
     বাছাইকৃত সারি। ক্যাটালগের অংশ পরে আসে, তাই প্রথম আঁকায় build-time সংখ্যা
     (catalog-overlap.json) ব্যবহার হয়; অংশ লোড হলে index থেকেই নেওয়া হয়। */
  if(c===ALL){
   /* একই সংখ্যা দুই অবস্থাতেই: লোডের আগে build-time অনন্য মোট, লোডের পরে index
      থেকে গণনা — দুই পথেই একই সত্য (২৬,৪৭২)। */
   /* `index` grows as parts load, so `index.size - baseDup()` is the true
      distinct total only once EVERY part's rows are in it. Before that —
      after one part of nineteen, or while a search is running — it counted
      just the loaded slice, and the chip read ২৬,০৭৩ or ৬,৭০২ on a site
      that holds ২৬,৪৭২. Keep the build-time total until the last part
      lands, then switch to the measured one. */
   if(allPartsCounted)return index.size-baseDup();
   if(DISTINCT_TOTAL)return DISTINCT_TOTAL;
   return manifest.reduce((n,x)=>n+x.count,0);
  }
  if(countCache.has(c))return countCache.get(c);
  /* একটি লেখা একটিমাত্র চিপে: overlap-এর build-time গ্রুপ-সত্য আসা পর্যন্ত পুরনো
     আন্দাজ, তারপর সত্যি। সব অংশ এলে `index`-এর ভেতরেই গোনা হয় — দুই পথেই
     যোগফল «সব»-এর সমান (২৬,৪৭২); আগে ছিল ২৬,৯৪৪ (৩৯৯ সারি দুইবার + ৭৩ ডুপ্লিকেট)। */
  let n=null;
  if(allPartsCounted){n=0;for(const x of index.values())if(groupOf(x)===c)n++}
  else if(GROUP_COUNTS&&overlapSeen)n=GROUP_COUNTS[c]||0;
  if(n===null){
   if(loaded.size)n=base.filter(x=>groupOf(x)===c).length+rows.filter(x=>groupOf(x)===c&&!base.includes(x)).length;
   else n=base.filter(x=>groupOf(x)===c).length+manifest.filter(x=>partOwner.get(x.category)===c).reduce((a,x)=>a+x.count,0);
  }
  countCache.set(c,n);return n};
 /* How many parts to fetch when the reader has not asked for anything specific.
    `have` pages are already drawable from `base`; a page they can press should
    always have rows behind it, so we top the catalogue up to roughly twice the
    pages `base` already covers — and never more than three parts at once, so a
    phone is not asked to parse megabytes it does not need yet.
    Once the reader searches or narrows to a category, `load()` is called with
    that view and this budget does not apply: they asked, so we fetch. */
 const DEFAULT_PART_BUDGET=3;
 const defaultPartBudget=(list,bse,per)=>{
  if(!list.length)return list;
  const basePages=Math.max(1,Math.ceil(bse.length/per));
  const target=basePages*2*per;                 /* rows we would like on hand */
  let rows=0,out=[];
  for(const part of list){
   /* `count` is the build-time row count; it is the only size estimate we have
      before the file arrives. A part bigger than the whole target still gets
      included first, otherwise «পরের পৃষ্ঠা» would have nothing to show. */
   if(out.length>=DEFAULT_PART_BUDGET)break;
   if(out.length&&rows+part.count>target)continue;
   out.push(part);rows+=part.count||0;
  }
  return out;
 };
 const isReady=c=>partsFor(c).every(x=>loaded.has(x.category));
 const isLoading=c=>partsFor(c).some(x=>pending.has(x.category));
 /* এখন এই দৃশ্যে সত্যিই কতগুলো সারি আঁকা যায় (base + নামা অংশ, একই পরিচয় একবার) */
 const seenRows=c=>base.filter(x=>inCategory(x,c)).length+rows.filter(x=>inCategory(x,c)&&!base.includes(x)).length;
 /* গোটা দৃশ্যের পৃষ্ঠাসংখ্যা — চিপের সংখ্যা (countOf) থেকেই, তাই পেজার আর চিপ
    কখনো আলাদা কথা বলে না। এখনো না-নামা অংশও এতে ধরা আছে। */
 const totalPages=c=>Math.max(1,Math.ceil(countOf(c)/PER),isReady(c)?Math.ceil(seenRows(c)/PER):0);
 /* Which unloaded parts bring the requested page within reach. A jump to page 900
    is not served by the three smallest files (2 + 3 + 5 rows) — it needs the big
    ones. Rows already on hand count first, then the largest parts are taken until
    the wanted page is covered, and the chosen ones are put back in smallest-first
    order so the page still settles as early as it can. Capped at 8 files a round:
    `load()` simply asks again for the next batch. */
 const MAX_JUMP_PARTS=8;
 const partsToReach=(missing,wanted)=>{
  const need=wanted*PER,onHand=seenRows(cur);
  if(onHand>=need)return [];
  const bySize=missing.slice().sort((a,b)=>(b.count||0)-(a.count||0));let rows=onHand;const pick=[];
  for(const part of bySize){if(pick.length>=MAX_JUMP_PARTS)break;pick.push(part);rows+=part.count||0;if(rows>=need)break;}
  return pick.sort((a,b)=>(a.count||0)-(b.count||0));
 };
 /* The category name is part of what a search matches, so a reader who types a
   publication still finds its rows even though the chips group them. */
 const rowText=row=>{let v=textCache.get(row);if(v===undefined){v=normalizeSearchText(row[0]+" "+row[1]);textCache.set(row,v)}return v};
 const setStatus=text=>{if(stat)stat.textContent=text};
 const query=()=>normalizeSearchText(search.value);

 function draw(){
  const q=query(),terms=q?q.split(" "):[];
  /* চিপের পাশে কয়টি লেখা: ক্যাটালগের নিজের গণনা (manifest) + বাছাইকৃত সারি। সংখ্যা কোনো
     অনুমান নয়, তাই পাঠক এক নজরেই দেখেন কোন গ্রুপে কত লেখা — নতুন উৎস যোগ হলে সংখ্যাই বলে দেয়। */
  chips.innerHTML=cats.map(c=>{const n=countOf(c);return `<button type="button" class="chip${c===cur?" on":""}" data-c="${escAttr(c)}" aria-pressed="${c===cur}">${escHTML(c)}${n?`<span class="chip-n">${formatCount(n)}</span>`:""}</button>`}).join("");
  /* শিরোনামে মিল আগে, তারপর যেগুলোর শুধু লেখার ভেতরে মিল */
  const alts=terms.map(searchAlts),inTitle=x=>{const v=rowText(x);return alts.every(g=>g.some(t=>v.includes(t)))},useDeep=Boolean(q&&deep&&deepFor===q);
  let list,titleHits=0;
  if(useDeep){const a=[],b=[];for(const x of rows){if(!inCategory(x,cur))continue;if(inTitle(x))a.push(x);else if(deep.has(rowKey(x)))b.push(x)}list=a.concat(b);titleHits=a.length}
  else{list=rows.filter(x=>inCategory(x,cur)&&inTitle(x));titleHits=list.length}
  /* «ready» মানে সব অংশ এসেছে — কিন্তু প্রথম পৃষ্ঠা দেখাতে তার দরকার নেই।
     base (app.js-এর নিজের সারি) দিয়েই কয়েক পৃষ্ঠা তৈরি হয়, আর ঠিক ততটুকু
     দেখানো হলে পাঠককে «…» দেখিয়ে অপেক্ষা করানো অর্থহীন। তাই তিনটি অবস্থা:
       ready      — পুরো সূচি এসেছে, পৃষ্ঠাসংখ্যা চূড়ান্ত
       showing    — এখন যা আছে তা-ই দেখানো হচ্ছে, পৃষ্ঠা বদলানো যাবে
       untouched  — ভাগ/সার্চ ছোঁয়া হয়নি, ক্যাটালগ নামানো হয়নি, তাই সংখ্যা অজানা
     আগে কেবল «ready» ছিল, ফলে ৩৯৯টি সারি হাতে থাকা সত্ত্বেও «পৃষ্ঠা ১ / …»
     আর «সূচি লোড হচ্ছে…» দেখাত — ডেটার অপেক্ষা নয়, একটি লজিক ত্রুটি ছিল। */
  const ready=isReady(cur),loading=isLoading(cur),qs=q.length>=2?"&q="+encodeURIComponent(search.value.trim().slice(0,80)):"";
  /* পৃষ্ঠা-সংখ্যা কেবল সত্যিই লোড হওয়া সারি থেকে। আগে manifest-এর `count` ধরে আনুমানিক
     সংখ্যা বসানো হতো; কোনো অংশ লোড না হলে সেই অনুমানই থেকে যেত আর «১ / ৮,২০৮»-এর মতো
     ভুল দেখাত। এখন সূচি লোড হওয়ার আগে «…» দেখানো হয়, লোড হলে সঠিক সংখ্যা। */
  have=Math.max(1,Math.ceil(list.length/PER));
  /* সূচি পুরো লোড না হওয়া পর্যন্ত পৃষ্ঠা-সংখ্যায় এক ধাপ এগোনো যায় — সেই ধাপেই বাকি
     অংশ লোড হতে থাকে (`go()` → `load(cur)`)। সংখ্যাটি ততক্ষণ «…» হিসেবেই দেখানো হয়, অনুমান নয়। */
  /* `pages` = গোটা দৃশ্যের পৃষ্ঠা, চিপের সংখ্যা থেকেই (totalPages) — এখনো না-নামা
     অংশও ধরা আছে। `have` = এই মুহূর্তে সত্যিই আঁকা যায় এমন পৃষ্ঠা। পাঠক `have`-এর
     ভেতরে থাকলে সরাসরি আঁকা হয়; তার বেশি চাইলে তবেই বাকি অংশ নামে, আর তক্ষণ
     `busy` সত্যই সত্যি («পৃষ্ঠা ৩ লোড হচ্ছে…»)।
     আগে `pages` কেবল `have` (+১) ছিল, তাই প্রথম পেইন্টে «১ / ২১» লেখা থাকত —
     অথচ সূচিতে ১,৩২৪ পৃষ্ঠা — আর «পরের» চাপলে ২১-এ গিয়েই থেমে যেত। */
  const untouched=!ready&&!loading&&!hold&&!touched;
  /* catalog-overlap.json lands a beat after app.js. Until then the chip count is
     the raw manifest sum (২৬,৫৪৫) and the overlap is assumed ০ — which would make
     the pager show ১,৩২৮ pages and then drop to ১,৩২৪ as the file arrives, a
     visible flicker on the very number this bar is about. `overlapPending` is
     true only in that window, and the pager waits for it rather than guessing. */
  const overlapPending=Boolean(manifest.length)&&!overlapSeen;
  /* A search makes the final page count unknowable until every part is in: the
     chip's ২৬,৪৭২ is the view's size, not the matches'. Claiming ৭০৫ pages while
     ৭০৮ rows match was the same lie in a new place, so while a search is still
     streaming the pager says «…» and offers one step, which itself fetches. */
  const searching=Boolean(q);
  pages=ready?have:searching?Math.max(have+1,1):Math.max(have,untouched?have+1:0,overlapPending?0:totalPages(cur));
  /* একটি পৃষ্ঠা সত্যি তখনই, যখন তার সারি হাতে আছে — তার বেশি চাওয়া মানে অপেক্ষা,
     তাই `busy`; কিন্তু ততক্ষণ পেজারটি সত্যিই ব্যবহারযোগ্য আর নম্বরটিও সত্যি। */
  if(!(page>=1))page=1;
  if(ready&&page>pages)page=pages;
  if(failed&&!loading&&!hold)page=Math.min(page,pages);
  /* busy = চাওয়া পৃষ্ঠার সারি এখনো আসেনি (সূচি লোড হচ্ছে) */
  const busy=page>have&&!ready,at=Math.min(page,have),first=(at-1)*PER;
  if(list.length){
   grid.innerHTML=busy?`<p class="qnote">পৃষ্ঠা ${formatCount(page)} লোড হচ্ছে…</p>`:list.slice(first,first+PER).map((x,j)=>{const i=first+j,k=localKeyOf(x[2]),v=k?"":videoIdOf(x[2]);return k
    ?`<a class="qcard qcard-own${i>=titleHits?" qcard-deep":""}" href="read.html?k=${k}&from=${cfg.id}${qs}"><small>${escHTML(x[0])}</small><b>${escHTML(x[1])}</b><span>${i>=titleHits?"লেখার ভেতরে পাওয়া গেছে ›":"এখানেই পড়ুন ›"}</span></a>`
    :v?`<a class="qcard qcard-own" href="read.html?v=${encodeURIComponent(v)}&from=${cfg.id}"><small>${escHTML(x[0])}</small><b>${escHTML(x[1])}</b><span>এখানেই দেখুন ›</span></a>`
    :`<a class="qcard" href="${escAttr(x[2])}" target="_blank" rel="noopener"><small>${escHTML(x[0])}</small><b>${escHTML(x[1])}</b><span>${escHTML(hostOf(x[2]))} ↗</span></a>`}).join("");
  }else{
   // «কিছু পাওয়া যায়নি» একা একটি দেয়াল; এর সাথে তিনটি দরজা দিলে পাঠক আটকে
   // থাকে না। লেখা/লিংক সবই সাইটের নিজের, আর নামগুলোই বলে দেয় কী পাওয়া যাবে।
   const searching=loading||(deepBusy&&q);
   grid.innerHTML=searching?`<p class="qnote">খোঁজা হচ্ছে…</p>`
    :failed&&!ready?`<div class="empty-state"><b>সূচি এখন পাওয়া যাচ্ছে না</b><p>ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন। ততক্ষণ সরাসরি তালিকা থেকেও খোঁজা যায়।</p><ul><li><a href="questions.html">নাস্তিকতা বিষয়ক প্রশ্নোত্তর</a></li><li><a href="fatwa.html">ইসলামিক প্রশ্নোত্তর</a></li><li><a href="quran.html">কুরআন</a></li></ul></div>`
    :`<div class="empty-state"><b>“${escHTML(String(q||"").slice(0,40))}” — কিছু পাওয়া যায়নি</b><p>শব্দটি অন্যভাবে লেখা থাকতে পারে, অথবা বিষয়টি এখনো এখানে লেখা হয়নি। নিচের একটা দরজা দিয়ে শুরু করুন।</p><ul><li><a href="quran.html">কুরআনে দেখুন</a></li><li><a href="fatwa.html">ফতোয়ায় খুঁজুন</a></li><li><a href="ask.html">প্রশ্ন পাঠান</a></li></ul></div>`;
  }
  /* পৃষ্ঠা বদলের বার: ← আগের · পৃষ্ঠা ক / খ · নম্বর লেখার ঘর · যান · পরের → (এক পৃষ্ঠায় সব ধরে গেলে বারটি লুকানো থাকে) */
  pager.hidden=pages<=1&&!busy;
  /* যে মুহূর্তে দেখানোর মতো সারি আছে, পৃষ্ঠাসংখ্যাও বলা যায় — «…» তখনই
     সৎ, যখন সত্যিই কিছু জানা নেই (ক্যাটালগও নামেনি, base-ও খালি)। */
  const known=ready||(!searching&&!overlapPending&&pages>1)||page>1;
  pgInfo.innerHTML=`পৃষ্ঠা <b>${formatCount(page)}</b> / ${known?formatCount(pages):"…"}`;
  if(document.activeElement!==pgInput)pgInput.value=String(page);
  /* পৃষ্ঠা বদল সবসময় খোলা — যে পৃষ্ঠার সারি এখনো আসেনি, তার জন্য `go()` নিজেই
     দরকারি অংশ নামায় (`busy` কেবল তালিকার জায়গায় «লোড হচ্ছে» দেখায়)। আগে
     `busy`-তে বোতাম নিষ্ক্রিয় থাকত, ফলে ক্যাটালগ নামার আগে পাঠক এক পৃষ্ঠাও
     এগোতে পারতেন না — আর ২১ নম্বর পৃষ্ঠাতেই পথ শেষ হয়ে যেত। */
  pgPrev.disabled=page<=1;pgNext.disabled=page>=pages;pgGo.disabled=false;pgInput.disabled=false;
  /* «মোট» লাইনটি সবসময় একটি সত্যি বাক্য: চলতি পৃষ্ঠার সারি হাতে থাকলে ঠিক কতটি
     দেখানো হচ্ছে, না থাকলে গোটা সূচিতে কতটি লেখা — «সূচি লোড হচ্ছে…» আর নয়,
     কারণ সংখ্যাটি ম্যানিফেস্ট থেকেই জানা, অনুমান নয়। */
  const totalAll=countOf(ALL),last=Math.min(first+PER,list.length);
  pgTotal.textContent=!list.length?(totalAll?`মোট ${formatCount(totalAll)}টি লেখা`:"")
   :busy?`মোট ${formatCount(totalAll)}টি লেখার মধ্যে ${formatCount(page)} নম্বর পৃষ্ঠা দেখানো হচ্ছে`
   :searching?(ready?`“${search.value.trim().slice(0,40)}” খুঁজে ${formatCount(list.length)}টি পাওয়া গেছে · ${formatCount(first+1)}–${formatCount(last)} দেখানো হচ্ছে`
              :`এখন পর্যন্ত ${formatCount(list.length)}টি মিলেছে · খোঁজা চলছে…`)
   /* «শেষ পৃষ্ঠা» বলতে গোটা সূচির সংখ্যা; «দেখানো হচ্ছে» বলতে এখন যা আঁকা যায় তার
      সংখ্যা — দুটো আলাদা প্রশ্ন, তাই দুটো আলাদা সত্যি বাক্য (আগে ৩৯৯ সারি হাতে
      থাকতেও «মোট ২৬,৪৭২টির মধ্যে ১–২০» লেখা হতো)। */
   :ready?`মোট ${formatCount(list.length)}টির মধ্যে ${formatCount(first+1)}–${formatCount(last)} দেখানো হচ্ছে`
   :overlapPending?`${formatCount(list.length)}টি লেখা এখন হাতে · বাকি সূচির হিসাব আসছে…`
   :`${formatCount(list.length)}টি লেখা এখন হাতে · সূচিতে মোট ${formatCount(totalAll)}টি · পরের পৃষ্ঠা চাইলে বাকিটা আসবে`;
  if(q&&ready&&!loading&&!failed)setStatus(useDeep?`“${search.value.trim()}” — শিরোনামে ${formatCount(titleHits)}টি${list.length>titleHits?`, লেখার ভেতরে আরও ${formatCount(list.length-titleHits)}টি`:""} পাওয়া গেছে`:deepBusy?"লেখার ভেতরেও খোঁজা হচ্ছে…":`“${search.value.trim()}” — শিরোনামে ${formatCount(titleHits)}টি পাওয়া গেছে`);
 }
 /* লেখার ভেতরে খোঁজা (৩ বা তার বেশি অক্ষর); ফল এলে তালিকা আবার আঁকা হয় */
 function runDeep(){const q=query(),seq=++deepSeq;
  if(!cfg.deep||q.length<3){deep=null;deepFor="";deepBusy=false;return}
  if(deepFor===q&&deep){deepBusy=false;return}
  deepBusy=true;DEEP.find(q).then(set=>{if(seq!==deepSeq)return;deepBusy=false;deep=set;deepFor=set?q:"";draw()})}

 function loadPart(entry){
  if(loaded.has(entry.category))return Promise.resolve();
  if(pending.has(entry.category))return pending.get(entry.category);
  /* One <script> per file: two categories can be served by the same part file
     (a part's rows are split by name, not by file), and the second <script> would
     fetch, parse and evaluate the same 800-row file a second time. */
  const bySrc=pendingBySrc.get(entry.src);
  if(bySrc)return bySrc;
  const task=new Promise((resolve,reject)=>{
   const script=document.createElement("script");script.src=entry.src;script.async=true;
   script.onload=()=>{const parts=window[cfg.partsKey]||{},part=parts[entry.category];
    if(!Array.isArray(part)){reject(new Error("catalog chunk missing"));return}
    const fresh=[];
    for(const row of part){const key=keyOf(row[2]),known=index.get(key);
     /* One row per link (two sources can carry the same article); the group
        mapping means the only thing a second category could add is a name the
        chips no longer show. */
     if(!known){index.set(key,row);fresh.push(row)}}
    added.set(entry.category,fresh);rows=base.concat(...manifest.map(m=>added.get(m.category)||[]));
    /* একবার ক্যাটালগ আসা শুরু হলে সংখ্যা আর আন্দাজ নয়, সত্যি: এই অংশটি `base`-এর
       কতগুলো সারি ইতিমধ্যেই বহন করছিল, সেগুলো আর যোগ হবে না। */
    /* `index` holds one entry per identity; the rows in it that also belong to `base`
       must not be added to «সব» a second time. */
    for(const row of part)allPartKeys.add(keyOf(row[2]));
    countedFrozen=true;
    /* every part loaded? then `index` is the whole catalogue and the measured
       total is the truth; until then countOf(ALL) keeps the build-time one. */
    if(manifest.every(m=>loaded.has(m.category))){allPartsCounted=true;countCache.clear()}
    redrawLibrary&&redrawLibrary();
    delete parts[entry.category];loaded.add(entry.category);resolve()};
   script.onerror=()=>{script.remove();reject(new Error("catalog chunk failed"))};
   document.head.appendChild(script)});
  pendingBySrc.set(entry.src,task);
  const clearSrc=()=>pendingBySrc.delete(entry.src);task.then(clearSrc,clearSrc);
  pending.set(entry.category,task);
  const done=()=>pending.delete(entry.category);task.then(done,done);
  return task;
 }

 /* A reader who searches or picks a chip asked for the WHOLE view, not one page of
    it: `loadAll()` walks the parts a batch at a time until the view is complete,
    redrawing after every batch so results appear as they arrive. A reader who
    only opened the page gets `load()`'s few parts and nothing more. */
 async function loadAll(category){
  let guard=0;
  while(!isReady(category)&&guard++<40&&!failed){
   const before=loaded.size;
   await load(category);
   if(loaded.size===before)break;
  }
 }
 async function load(category,want){
  /* Which parts to fetch, and in what order. The old code fetched every part of
     the selected view at once, so opening fatwa.html pulled all 9.0 MB before the
     first page could settle — even though the first page's rows already sit in
     `base` (app.js itself). The rules now:
       1. smallest first, so the time-to-first-useful-page is the shortest part
          rather than the 3.5 MB one;
       2. when the reader has not narrowed anything down, only fill the pages
          they can actually reach — the rest waits until they navigate or
          search;
       3. when they DID navigate (`want`), fetch the parts that cover the rows
          they asked for, filling their pages rather than stacking small parts
          from the top;
       4. and keep going, a few parts per round, until those rows are on hand —
          a deep jump to page 900 must not stop at whatever three parts the
          first round happened to bring. */
  const selected=partsFor(category);
  let missing=selected.filter(x=>!loaded.has(x.category))
    .sort((a,b)=>(a.count||0)-(b.count||0));
  const target=Number.isFinite(want)?Math.max(1,want):0;
  if(target>have&&!isReady(category)){
   missing=partsToReach(missing,target);
   if(!missing.length)return;
   failed=false;touched=true;const jobs=missing.map(loadPart);
   setStatus(cfg.loadingText);draw();
   try{await Promise.all(jobs)}
   catch(e){await Promise.allSettled(jobs);failed=true;setStatus("সূচি লোড হয়নি — ইন্টারনেট সংযোগ দেখে আবার সার্চ/বিভাগ নির্বাচন করুন।")}
   hold=false;draw();sync();
   /* Still short of the page they asked for? `busy` only advances one page past
      what is on hand, so the next round must be asked for that same page — a jump
      to 900 would otherwise stop at 22 and look finished. */
   if(!isReady(category)&&!failed&&(have<pages||page>have))return load(category,page);
   if(restored){restored=false;toTop(true)}
   return;
  }
  missing=defaultPartBudget(missing,base,PER);
  if(!missing.length)return;
  failed=false;touched=true;const jobs=missing.map(loadPart);
  setStatus(cfg.loadingText);draw();
  try{
   await Promise.all(jobs);
   /* সংখ্যাটি তালিকার প্রকৃত সারি থেকে (বাছাইকৃত + পূর্ণ সূচি, একই লিংক একবার) — নিচের পৃষ্ঠা-বারের "মোট"-এর সাথে মেলে */
   setStatus(loaded.size===manifest.length?`সম্পূর্ণ সূচি প্রস্তুত · ${formatCount(rows.length)}টি রেফারেন্স`:`${category===ALL?"সূচি":category+" বিভাগ"} প্রস্তুত · ${formatCount(rows.filter(x=>inCategory(x,category)).length)}টি রেফারেন্স`);
  }catch(e){
   await Promise.allSettled(jobs);failed=true;
   setStatus("সূচি লোড হয়নি — ইন্টারনেট সংযোগ দেখে আবার সার্চ/বিভাগ নির্বাচন করুন।");
  }
  hold=false;draw();sync();
  if(restored){restored=false;toTop(true)}
 }

 /* তালিকার শুরুতে ফেরা (পৃষ্ঠা বদলের বার তালিকার নিচে থাকে) */
 function toTop(instant){const t=stat||chips,r=t.getBoundingClientRect();if(instant&&r.top>=0&&r.top<innerHeight*.6)return;t.scrollIntoView({block:"start",behavior:instant?"auto":"smooth"})}
 /* বিভাগ, খোঁজ ও পৃষ্ঠা ঠিকানায় রাখা হয়: লেখা পড়ে ফিরে এলে বা লিংক পাঠালে একই জায়গা খোলে; পাঠ-পাতার "ফিরে যান" লিংকও এটি ব্যবহার করে */
 function sync(){if(!own)return;const p=new URLSearchParams(),s=search.value.trim().slice(0,80);
  if(cur!==ALL)p.set("c",cur);if(s)p.set("s",s);if(page>1)p.set("p",String(page));const v=p.toString();
  try{history.replaceState(history.state,"",location.pathname+(v?"?"+v:"")+location.hash)}catch(e){}
  try{sessionStorage.setItem("dawahx-list-"+cfg.id,v)}catch(e){}}
 /* পৃষ্ঠা বদল: দরকারি সারি এখনো লোড না হয়ে থাকলে আগে পূর্ণ সূচি আনা হয় */
 function go(n){n=Math.min(Math.max(1,Math.floor(n)||1),pages);pgInput.value=String(n);if(n===page)return;
  page=n;if(n>have&&!isReady(cur))load(cur,page);else draw();
  pgInput.value=String(page);sync();toTop(false)}
 const typedPage=()=>{const n=parseInt(String(pgInput.value).replace(/[০-৯]/g,d=>"০১২৩৪৫৬৭৮৯".indexOf(d)).replace(/[^0-9]/g,""),10);return n>=1?n:page};
 pager.addEventListener("click",e=>{const b=e.target.closest("[data-pg]");if(!b||b.disabled)return;const k=b.dataset.pg;go(k==="prev"?page-1:k==="next"?page+1:typedPage())});
 pgInput.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();go(typedPage());pgInput.blur()}});
 pgInput.addEventListener("focus",()=>pgInput.select());
 /* ঘর ছাড়লে লেখা নম্বরটি মুছে ফেলা হয় না: "যান" চাপলে আগে ঘরটি ফোকাস হারায়, তারপর ক্লিক আসে */

 chips.addEventListener("click",e=>{const b=e.target.closest("[data-c]");if(!b)return;cur=b.dataset.c;page=1;draw();loadAll(cur);sync();chips.querySelector(".chip.on")?.focus({preventScroll:true})});
 let drawTimer;
 const onSearch=now=>{clearTimeout(drawTimer);drawTimer=setTimeout(()=>{page=1;runDeep();draw();if(query().length>=2)loadAll(cur);sync()},now?0:220)};
 search.addEventListener("input",()=>onSearch(false));
 search.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();onSearch(true)}});

 /* প্রথম অবস্থায় (কিছু না লোড হওয়া পর্যন্ত) সূচির নিজের কথা বলা হয়: কয়টি উৎস, কয়টি লেখা —
    পাঠক এক নজরে বুঝবেন নতুন উৎসগুলো যোগ হয়েছে কি না। কোনো সংখ্যা অনুমান নয়: manifest-এর
    গণনাই ক্যাটালগের সারি-সংখ্যা (tools/build-stats.cjs একই সংখ্যা গোনে)। */
 const sourceNames=new Set(manifest.map(x=>x.category.split(" · ")[0]));
 /* The status line and the chip must say the same number: both ask countOf(ALL),
   which refuses to claim a measured total until every part has arrived. Before
   this, a filtered view printed ২৬,০৭৩ in the chip while the header still said
   ২৬,৪৭২ — two «totals» on one screen. */
 const intro=()=>{if(manifest.length)setStatus(`${cfg.label}: ${formatCount(sourceNames.size)}টি উৎস, ${formatCount(countOf(ALL))}টি লেখা — সার্চ করলে, বিভাগ বাছলে বা পরের পৃষ্ঠাগুলোতে গেলে লোড হবে।`)};
 intro();
 /* ঠিকানায় রাখা অবস্থা ফেরানো (?c=বিভাগ &s=খোঁজ &p=পৃষ্ঠা) */
 if(own){const P=new URLSearchParams(location.search),c=P.get("c"),s=(P.get("s")||"").trim().slice(0,80),p=parseInt(P.get("p"),10);
  if(c&&cats.includes(c)){cur=c;restored=true}
  if(s){search.value=s;restored=true}
  if(p>1){page=p;restored=true}
  hold=restored}
 draw();
 if(own){
  if(query().length>=3)runDeep();
  /* ছোট সূচি (cfg.eager) পাতা খুলতেই পুরোটা আনা হয়; বড় সূচি শুধু দরকার হলে */
  const need=cfg.eager?ALL:(cur!==ALL||query().length>=2||page>have)?cur:null;
  if(need!==null&&!isReady(need)){if(page>have)load(need,page);else load(need)}
  else if(restored){hold=false;draw();sync();restored=false;toTop(true)}
 }
 localTextsReady.then(x=>{if(x)draw()});
 /* The overlap file arrives after the first paint; when it does, the chip counts
    have to be recomputed. A named hook keeps that out of the reader's way. */
 redrawLibrary=()=>{if(countedFrozen){draw();return}draw();intro()};
 return {draw,load};
}

/* ===== প্রশ্নোত্তর লাইব্রেরি: [বিষয়, শিরোনাম, মূল লেখার লিংক] — নতুন লেখা এই তালিকায় যোগ করুন ===== */
const QB="https://www.response-to-anti-islam.com/show/";
const QS=[
["নাস্তিক্যবাদ","সৃষ্টিকর্তার অস্তিত্ব নিয়ে কালাম কসমোলজিক্যাল আর্গুমেন্ট","সৃষ্টিকর্তার-অস্তিত্ব-নিয়ে-কালাম-কসমোলজিক্যাল-আর্গুমেন্ট/402"],
["নাস্তিক্যবাদ","আল্লাহর অস্তিত্বঃ কুরআনের আর্গুমেন্ট","আল্লাহর-অস্তিত্বঃ-কুরআনের-আর্গুমেন্ট-/207"],
["নাস্তিক্যবাদ","নাস্তিকতার অবাস্তব প্রস্তাবনা","নাস্তিকতার-অবাস্তব-প্রস্তাবনা-/136"],
["নাস্তিক্যবাদ","অ্যান আপীল টু কমন সেন্স","অ্যান-আপীল-টু-কমন-সেন্স-/145"],
["নাস্তিক্যবাদ","পৃথিবীতে এতো ধর্মের মাঝে কোন ধর্মটি সঠিক?","পৃথিবীতে-এতো-ধর্মের-মাঝে-কোন-ধর্মটি-সঠিক--/134"],
["নাস্তিক্যবাদ","কিন্তু তোমার ধর্ম তো উত্তরাধিকার সূত্রে পাওয়া","কিন্তু-তোমার-ধর্ম-তো-উত্তরাধিকার-সূত্রে-পাওয়া-/135"],
["বিশ্বাস","আল্লাহ কেন শয়তান সৃষ্টি করলেন?","আল্লাহ-কেন-শয়তান-সৃষ্টি-করলেন--/133"],
["বিশ্বাস","আল্লাহ যদি আগে থেকেই সব কিছু জেনে থাকেন তাহলে কেন মানুষের পরীক্ষা নেন?","আল্লাহ-যদি-আগে-থেকেই-সব-কিছু-জেনে-থাকেন-তাহলে-কেন-মানুষের-পরীক্ষা-নেন--/376"],
["বিশ্বাস","তাকদির আগে থেকে নির্ধারিত হলে মানুষের বিচার হবে কেন?","তাকদির-আগে-থেকে-নির্ধারিত-হলে-মানুষের-বিচার-হবে-কেন--যাদের-কাছে-ইসলামের-দাওয়াহ-পৌঁছেনি-তাদের-কী-হবে--/41"],
["বিশ্বাস","নামাজ-রোজার কি আসলেই কোন পার্থিব উপকারিতা আছে?","নামাজ-রোজার-কি-আসলেই-কোন-পার্থিব-উপকারিতা-আছে--/128"],
["বিশ্বাস","জিজিয়া কি আসলেই শোষণমূলক বিধান?","জিজিয়া-কি-আসলেই-শোষণমূলক-বিধান--/197"],
["কুরআন","আল কুরআন সংকলন ও সংরক্ষণের বিস্তারিত ইতিহাস","আল-কুরআন-সংকলন-ও-সংরক্ষণের-বিস্তারিত-ইতিহাস-/254"],
["কুরআন","সাত হারফ কি কুরআনের একাধিক ভার্সন?","সাত-হারফ-কি-কুরআনের-একাধিক-ভার্সন--/124"],
["কুরআন","স্রষ্টার প্রজ্ঞার অনন্য এক নিদর্শন – নাসখ","স্রষ্টার-প্রজ্ঞার-অনন্য-এক-নিদর্শন-–-নাসখ-/66"],
["কুরআন","কুরআন ও বাইবেল : কোন গ্রন্থটি আসলে কপি করে লেখা?","কুরআন-ও-বাইবেল-:-কোন-গ্রন্থটি-আসলে-কপি-করে-লেখা--/114"],
["কুরআন","কুরআনে কি আসলেই খ্রিষ্টানদের ত্রিত্ববাদ (Trinity) নিয়ে ভুল তথ্য আছে?","কুরআনে-কি-আসলেই-খ্রিষ্টানদের-ত্রিত্ববাদ-(Trinity)-নিয়ে-ভুল-তথ্য-আছে--/119"],
["বিজ্ঞান","কুরআন কি পৃথিবীকে সমতল বলছে?","কুরআন-কি-পৃথিবীকে-সমতল-বলছে--/122"],
["বিজ্ঞান","সূর্য ঘোরে নাকি পৃথিবী ঘোরে? সূর্য কি আরশের নিচে সিজদা করে?","সূর্য-ঘোরে-নাকি-পৃথিবী-ঘোরে--সূর্য-কি-আরশের-নিচে-সিজদা-করে--/189"],
["বিজ্ঞান","আল কুরআনে উল্লেখিত ৭ আসমান সম্পর্কিত তথ্য","আল-কুরআনে-উল্লেখিত-৭-আসমান-সম্পর্কিত-তথ্য-/100"],
["বিজ্ঞান","ইসলাম কি ছোঁয়াচে রোগের অস্তিত্ব অস্বীকার করে?","ইসলাম-কি-ছোঁয়াচে-রোগের-অস্তিত্ব-অস্বীকার-করে--/63"],
["বিজ্ঞান","গর্ভের সন্তান কী হবে তা কি একমাত্র আল্লাহই জানেন?","গর্ভের-সন্তান-কী-হবে-তা-কি-একমাত্র-আল্লাহই-জানেন--/77"],
["নবুয়ত","অবিচল আগন্তুক","অবিচল-আগন্তুক-/178"],
["নবুয়ত","তিনটি ঘটনা এবং একটি সত্যের সাক্ষ্য","তিনটি-ঘটনা-এবং-একটি-সত্যের-সাক্ষ্য-/156"],
["নবুয়ত","একটি চাবি ও একজন মহামানব","একটি-চাবি-ও-একজন-মহামানব-/157"],
["নবুয়ত","নিঃসঙ্গ পথযাত্রী","নিঃসঙ্গ-পথযাত্রী-/161"],
["নৈতিকতা","ইসলামে দাসপ্রথা","ইসলামে-দাসপ্রথা-/171"],
["নৈতিকতা","অমুসলিম সংখ্যালঘুদের প্রতি অবশ্যই দয়ালু আচরণ করতে হবে","অমুসলিম-সংখ্যালঘুদের-প্রতি-অবশ্যই-দয়ালু-আচরণ-করতে-হবে-/198"],
["নৈতিকতা","ইসলাম ও বাল্যবিবাহ","ইসলাম-ও-বাল্যবিবাহ-/276"],
["নৈতিকতা","ইসলামে কি নিরাপরাধ নারী-শিশু হত্যার অনুমতি দেয়া হয়েছে?","ইসলামে-কি-নিরাপরাধ-নারী-শিশু-হত্যার-অনুমতি-দেয়া-হয়েছে--/385"],
["নারী","হিজাব কি নারীর নিরাপত্তা দেয়?","হিজাব-কি-নারীর-নিরাপত্তা-দেয়--/337"],
["নারী","ইসলামে পুরুষদের ৪টি পর্যন্ত বিবাহের অনুমতি প্রসঙ্গ","ইসলামে-পুরুষদের-৪টি-পর্যন্ত-বিবাহের-অনুমতি-প্রসঙ্গ-/126"],
["নারী","নারী: স্বাধীনতা না দাসত্ব?","নারী:-স্বাধীনতা-না-দাসত্ব--/214"],
["নারী","ইসলামী আইনে নারীরা কি আসলেই পুরুষের চেয়ে কম উত্তরাধিকার সম্পদ পায়?","ইসলামী-আইনে-নারীরা-কি-আসলেই-পুরুষের-চেয়ে-কম-উত্তরাধিকার-সম্পদ-পায়--/408"],
["হাদিস","হাদিস কি ২০০ হিজরির পরে লিপিবদ্ধ হয়েছিল?","হাদিস-কি-২০০-হিজরির-পরে-লিপিবদ্ধ-হয়েছিল--/265"],
["হাদিস","আবু হুরায়রা(রা.) থেকে এত অধিক পরিমাণে হাদিস বর্ণনা পাওয়া যায় কেন?","আবু-হুরায়রা(রা.)-থেকে-এত-অধিক-পরিমাণে-হাদিস-বর্ণনা-পাওয়া-যায়-কেন--/352"],
["বিবিধ","মুসলিমদের দুরাবস্থা এবং ইসলামের সত্যতা","মুসলিমদের-দুরাবস্থা-এবং-ইসলামের-সত্যতা-/127"],
["বিবিধ","ইসলামোফোবিয়া","ইসলামোফোবিয়া/315"],
["নাস্তিক্যবাদ","প্রাণের উৎপত্তি: বিজ্ঞানের অসম্ভবতা ও স্রষ্টার অস্তিত্ব","https://www.frommuslims.com/%e0%a6%aa%e0%a7%8d%e0%a6%b0%e0%a6%be%e0%a6%a3%e0%a7%87%e0%a6%b0-%e0%a6%89%e0%a7%8e%e0%a6%aa%e0%a6%a4%e0%a7%8d%e0%a6%a4%e0%a6%bf/"],
["নাস্তিক্যবাদ","স্রষ্টার অস্তিত্ব ও চার ধরণের দলীল","https://www.frommuslims.com/%e0%a6%b8%e0%a7%8d%e0%a6%b0%e0%a6%b7%e0%a7%8d%e0%a6%9f%e0%a6%be%e0%a6%b0-%e0%a6%85%e0%a6%b8%e0%a7%8d%e0%a6%a4%e0%a6%bf%e0%a6%a4%e0%a7%8d%e0%a6%ac-%e0%a6%93-%e0%a6%9a%e0%a6%be%e0%a6%b0-%e0%a6%a7/"],
["নাস্তিক্যবাদ","ধর্ম ও দানশীলতা: কেন ধার্মিকরা বেশি দান করেন?","https://www.frommuslims.com/%e0%a6%a7%e0%a6%b0%e0%a7%8d%e0%a6%ae-%e0%a6%93-%e0%a6%a6%e0%a6%be%e0%a6%a8%e0%a6%b6%e0%a7%80%e0%a6%b2%e0%a6%a4%e0%a6%be/"],
["নাস্তিক্যবাদ","আদিমানবের প্রথম ধর্ম: একেশ্বরবাদ — নৃতত্ত্ব কী বলে?","https://www.frommuslims.com/%e0%a6%aa%e0%a7%8d%e0%a6%b0%e0%a6%a5%e0%a6%ae-%e0%a6%a7%e0%a6%b0%e0%a7%8d%e0%a6%ae-%e0%a6%8f%e0%a6%95%e0%a7%87%e0%a6%b6%e0%a7%8d%e0%a6%ac%e0%a6%b0%e0%a6%ac%e0%a6%be%e0%a6%a6/"],
["নবুয়ত","ইসলাম সত্য ধর্ম হওয়ার প্রমাণ: কোরআন ও মুহাম্মদ (সা.)-এর সত্যতা","https://www.frommuslims.com/%e0%a6%b0%e0%a6%be%e0%a6%b8%e0%a7%81%e0%a6%b2%e0%a7%87%e0%a6%b0-%e0%a6%a8%e0%a6%ac%e0%a7%81%e0%a6%af%e0%a6%bc%e0%a6%a4%e0%a7%87%e0%a6%b0-%e0%a6%b8%e0%a6%a4%e0%a7%8d%e0%a6%af%e0%a6%be%e0%a6%a4%e0%a6%be/"],
["বিজ্ঞান","বীর্য কি মেরুদণ্ড ও বক্ষপাঁজর থেকে বের হয়?","https://www.frommuslims.com/%e0%a6%ac%e0%a7%80%e0%a6%b0%e0%a7%8d%e0%a6%af-%e0%a6%95%e0%a6%bf-%e0%a6%ae%e0%a7%87%e0%a6%b0%e0%a7%81%e0%a6%a6%e0%a6%a3%e0%a7%8d%e0%a6%a1-%e0%a6%93-%e0%a6%ac%e0%a6%95%e0%a7%8d%e0%a6%b7%e0%a6%aa/"],
["বিজ্ঞান","উটের মূত্র নিয়ে করা সমস্ত অভিযোগের পোস্টমর্টেম","https://www.frommuslims.com/%e0%a6%89%e0%a6%9f%e0%a7%87%e0%a6%b0-%e0%a6%ae%e0%a7%82%e0%a6%a4%e0%a7%8d%e0%a6%b0%e0%a6%95%e0%a7%87-%e0%a6%95%e0%a7%87%e0%a6%a8%e0%a7%8d%e0%a6%a6%e0%a7%8d%e0%a6%b0-%e0%a6%95%e0%a6%b0%e0%a7%87/"],
["কুরআন","ইতিহাস ও ওহীর পাল্লায় যুলকারনাইন","https://www.frommuslims.com/%e0%a6%af%e0%a7%81%e0%a6%b2%e0%a6%95%e0%a6%be%e0%a6%b0%e0%a6%a8%e0%a6%be%e0%a6%87%e0%a6%a8-%e0%a6%87%e0%a6%a4%e0%a6%bf%e0%a6%b9%e0%a6%be%e0%a6%b8-%e0%a6%93-%e0%a6%93%e0%a6%b9%e0%a7%80%e0%a6%b0/"],
["নারী","হিজাব, নারী স্বাধীনতা ও যৌনতার সম্পর্ক","https://www.frommuslims.com/%e0%a6%b9%e0%a6%bf%e0%a6%9c%e0%a6%be%e0%a6%ac-%e0%a6%a8%e0%a6%be%e0%a6%b0%e0%a7%80-%e0%a6%b8%e0%a7%8d%e0%a6%ac%e0%a6%be%e0%a6%a7%e0%a7%80%e0%a6%a8%e0%a6%a4%e0%a6%be-%e0%a6%93-%e0%a6%af%e0%a7%8c/"],
["নারী","আয়িশা (রা)-কি বোধসম্পন্ন নারী ছিলেন না?","https://www.frommuslims.com/%e0%a6%86%e0%a6%af%e0%a6%bc%e0%a6%bf%e0%a6%b6%e0%a6%be-%e0%a6%b0%e0%a6%be-%e0%a6%95%e0%a6%bf-%e0%a6%ac%e0%a7%8b%e0%a6%a7%e0%a6%b8%e0%a6%ae%e0%a7%8d%e0%a6%aa%e0%a6%a8%e0%a7%8d%e0%a6%a8-%e0%a6%a8/"],
["নাস্তিক্যবাদ","প্রবলেম অব ইভল! মন্দ সমস্যার সমাধান","https://www.insightzonebd.com/প্রবলেম-অব-ইভল"],
["নাস্তিক্যবাদ","মহাবিশ্বের অসীম অতীত কী সম্ভব? এন্ট্রপি ও তাপগতিবিদ্যার আলোকে","https://www.insightzonebd.com/মহাবিশ্বের-অসীম-অতীত-কী-সম্ভব"],
["নাস্তিক্যবাদ","গড অফ দ্য গ্যাপস: নাস্তিকদের একটি জনপ্রিয় যুক্তির দার্শনিক পর্যালোচনা","https://www.insightzonebd.com/গড-অফ-দ্য-গ্যাপস"],
["নাস্তিক্যবাদ","ইসলামে কী যুক্তি চর্চা হারাম? যুক্তিবিদ্যা ও ইলমুল কালাম","https://www.insightzonebd.com/ইসলামে-কী-যুক্তি-চর্চা-হারাম-যুক্তিবিদ্যা-ও-ইলমুল-কালাম"],
["নাস্তিক্যবাদ","ভিডিও: আল্লাহর অস্তিত্ব নিয়ে নির্ভরশীলতার যুক্তি","https://www.youtube.com/watch?v=pfuxmCur3j4"],
["নাস্তিক্যবাদ","ভিডিও: আল্লাহ ন্যায়পরায়ণ হলে শিশুরা কেন কষ্ট পায়?","https://www.youtube.com/watch?v=ADf5pMhySeI"],
["নাস্তিক্যবাদ","নাস্তিকদের অভিযোগের জবাব বিষয়ক বইয়ের তালিকা","https://islamicauthors.com/article/460"],
["বিশ্বাস","আমি কেন ইসলাম ধর্মে বিশ্বাসী এবং ইসলাম ধর্ম পালন করি","https://islamicauthors.com/article/462"],
["বিশ্বাস","আল্লাহ কেন মানুষকে এতো কষ্ট ও বিপদ দেন?","https://islamicauthors.com/article/42"],
["কুরআন","কুরআনের আয়াত কি ছাগলে খেয়ে ফেলেছিল?","https://www.insightzonebd.com/কুরআনের-আয়াত-কি-ছাগলে-খেয়ে-ফেলেছিল"],
["কুরআন","ফরায়েজ নিয়ে বিভ্রান্তির নিরসন","https://islamicauthors.com/article/419"],
["বিজ্ঞান","বিজ্ঞান কি? বিজ্ঞান কাকে বলে?","https://www.insightzonebd.com/বিজ্ঞান-কি"],
["বিজ্ঞান","নাস্তিক মুক্তমনাদের বিজ্ঞানের নামে ভ্রান্ত তথ্যের জবাব","https://islamicauthors.com/article/463"],
["বিজ্ঞান","দর্শন কি? দর্শন কাকে বলে?","https://www.insightzonebd.com/দর্শন-কাকে-বলে"],
["হাদিস","কুরআন হাদিস মানতে হবে কেনো? হাদিস মানার কুরআনি ভিত্তি কি?","https://islamicauthors.com/article/4"],
["নবুয়ত","মুহাম্মদ (ﷺ) কেন ১১টি বিবাহ করলেন?","https://islamicauthors.com/article/120"],
["নৈতিকতা","ইসলামে মুরতাদের শাস্তি মৃত্যুদন্ড কী অমানবিক?","https://www.insightzonebd.com/ইসলামে-মুরতাদের-শাস্তি-মৃত্যুদন্ড-কী-অমানবিক"],
["নৈতিকতা","ইসলামে জিহাদের বিধান; জিহাদ ফি সাবিলিল্লাহ","https://www.insightzonebd.com/ইসলামে-জিহাদের-বিধান"],
["নৈতিকতা","ইসলামী রাষ্ট্রে অমুসলিমদের অধিকার: শরীয়াহর আলোকে একটি বিশ্লেষণ","https://www.insightzonebd.com/ইসলামী-রাষ্ট্রে-অমুসলিম"],
["নারী","ইসলামে নারীরাও তালাক দিতে পারে","https://islamicauthors.com/article/160"],
["নারী","হিজাব ও নারীদেহের তাপমাত্রা","https://islamicauthors.com/article/459"],
["বিবিধ","আদম (আ.) কি আরবিভাষী ছিলেন? তাহলে পৃথিবীতে এত ভাষা কেন?","আদি-পিতা-আদম(আ)-কি-আরবিভাষী-ছিলেন--তাহলে-পৃথিবী-জুড়ে-এত-ভাষা-কেন--/71"],
["বিশ্বাস","ঝড়-বন্যা-ভূমিকম্প এসব কি শুধুই আল্লাহর আজাব?","ঝড়-বন্যা-ভূমিকম্প-এসব-কি-শুধুই-আল্লাহর-আজাব--/398"],
["বিজ্ঞান","কোনটি আগে সৃষ্টি করা হয়েছে, আকাশ নাকি পৃথিবী?","কোনটি-আগে-সৃষ্টি-করা-হয়েছে,-আকাশ-নাকি-পৃথিবী--/397"],
["বিশ্বাস","আল্লাহ সর্বপ্রথম কী সৃষ্টি করেছেন?","আল্লাহ-সর্বপ্রথম-কী-সৃষ্টি-করেছেন--/391"],
["বিশ্বাস","কবরের আযাব: আগে ও পরে মারা যাওয়া ব্যক্তিরা কি যথার্থ শাস্তি পাবে?","কবরের-আযাবঃ-আগে-ও-পরে-মারা-যাওয়া-ব্যক্তিরা-কি-পাপ-অনুযায়ী-যথার্থ-শাস্তি-পাবে--/131"],
["বিজ্ঞান","কুরআন কি আসলেই দাবি করে সৌরজগতে গ্রহ ৭টি?","কুরআন-কি-আসলেই-দাবি-করে-সৌরজগতে-গ্রহ-৭টি--/84"],
["বিশ্বাস","আল্লাহ কি আসলেই মক্কায় পুজিত ৩৬০ দেবতার একজন ছিলেন?","-আল্লাহ-কি-আসলেই-মক্কায়-পুজিত-৩৬০-দেবতার-একজন-ছিলেন--/206"],
["কুরআন","উসমান (রা.)-এর সংকলিত কুরআনের কপিতে কি লিপিকারদের ভুল ছিল?","উসমান(রা.)-সংকলিত-কুরআনের-কপিতে-আসলেই-কি-লিপিকারদের-ভুল-(Scribal-Errors)-বা-ব্যাকরণগত-ভুল-ছিলো--/299"],
["নবুয়ত","রাসূল (ﷺ) কি সাওদা (রা.)-কে বৃদ্ধ হওয়ার কারণে তালাক দিয়েছিলেন?","https://www.frommuslims.com/%e0%a6%b0%e0%a6%be%e0%a6%b8%e0%a7%82%e0%a6%b2-%ef%b7%ba-%e0%a6%95%e0%a6%bf-%e0%a6%b8%e0%a6%be%e0%a6%93%e0%a6%a6%e0%a6%be-%e0%a6%b0%e0%a6%be-%e0%a6%95%e0%a7%87/"],
["কুরআন","কুরআনের অনুরূপ কুরআন বা সূরা তৈরি করা কি সম্ভব? (প্রশ্নোত্তর)","https://www.frommuslims.com/qna/%e0%a6%95%e0%a7%81%e0%a6%b0%e0%a6%86%e0%a6%a8%e0%a7%87%e0%a6%b0-%e0%a6%85%e0%a6%a8%e0%a7%81%e0%a6%b0%e0%a7%82%e0%a6%aa-%e0%a6%95%e0%a7%81%e0%a6%b0%e0%a6%86%e0%a6%a8-%e0%a6%ac%e0%a6%be-%e0%a6%b8/"],
["নাস্তিক্যবাদ","একজন ডিইস্টকে কীভাবে ইসলামের সত্যতা বোঝানো যায়? (প্রশ্নোত্তর)","https://www.insightzonebd.com/question/173"],
["বিশ্বাস","অমুসলিম পরিবারে জন্ম নেওয়া মানুষের জাহান্নামের বিধান কি অমানবিক? (প্রশ্নোত্তর)","https://www.insightzonebd.com/question/156"],
["বিশ্বাস","যাদের কাছে ইসলামের দাওয়াত পৌঁছায়নি, তাদের বিচার কীভাবে হবে? (প্রশ্নোত্তর)","https://www.insightzonebd.com/question/148"],
["বিশ্বাস","মেরাজের রাতের ঘটনা ও বারযাখের জীবন কীভাবে বুঝব? (প্রশ্নোত্তর)","https://www.insightzonebd.com/question/147"],
["বিশ্বাস","মানুষের ইচ্ছা ও আল্লাহর কর্ম: তাকদির ও স্বাধীন ইচ্ছা (প্রশ্নোত্তর)","https://www.insightzonebd.com/question/169"],
["নৈতিকতা","গান-বাজনা কেন ইসলামে নিষিদ্ধ?","https://islamicauthors.com/article/48"],
["নারী","সমান অধিকার কাকে বলে?","https://islamicauthors.com/article/461"],
["নারী","হাদিসে কি নারীদেরকে পুরুষের জন্য ফিতনা বলে হেয় করা হয়েছে?","হাদিসে-কি-নারীদেরকে-পুরুষের-জন্য-বিপর্যয়কর-বা-ফিতনা-বলে-হেয়-করা-হয়েছে--/409"],
["নৈতিকতা","ইসলাম কি অন্য মুসলিমের দোষ গোপন রাখতে বলে অপরাধীকে প্রশ্রয় দেয়?","ইসলাম-কি-অন্য-মুসলিমের-দোষ-গোপন-রাখতে-বলে-অপরাধীকে-প্রশ্রয়-দেয়--/407"],
["বিবিধ","ইসলামে কি ৩-৪টি বাদে সকল প্রকার খেলাধুলা হারাম?","ইসলামে-কি-৩-৪টি-বাদে-সকল-প্রকার-খেলাধুলা-হারাম--/405"],
["নারী","হাওয়া (আ.)-এর জন্যই কি নারীরা সব দুর্দশার মূল?","হাওয়া(আ.)-এর-জন্যই-কি-নারীরা-স্বামীর-সাথে-বেঈমানী-করে-নারীরা-কি-সব-দুর্দশার-মূল--/404"],
["বিজ্ঞান","বনী ইস্রাঈলের পাপের পর থেকে কি খাদ্যে-মাংসে পচন ধরা শুরু হয়?","বনী-ইস্রাঈলের-পাপের-পর-থেকে-কি-খাদ্যে-বা-মাংসে-পচন-ধরা-শুরু-হয়--/403"],
["কুরআন","কুরআনের বর্ণনাকারী ইমাম হাফস কি দুর্বল রাবী ও মিথ্যাবাদী ছিলেন?","কুরআনের-বর্ণনাকারী-ইমাম-হাফস-কি-দুর্বল-রাবী-ও-মিথ্যাবাদী-ছিলেন--/400"],
["বিশ্বাস","কিয়ামতের পূর্বে শেষ যুগে কি ঘোড়া ও তলোয়ার দিয়ে যুদ্ধ হবে?","কিয়ামতের-পূর্বে-শেষ-যুগে-কি-ঘোড়া-ও-তলোয়ার-দিয়ে-যুদ্ধ-হবে--/399"],
["বিশ্বাস","নবী ﷺ কি কিয়ামত অতি দ্রুত হবে মনে করে ভুল ধারণা পোষণ করতেন?","নবী-ﷺ-কি-কিয়ামত-অতি-দ্রুত-হবে-মনে-করে-ভুল-ধারণা-পোষণ-করতেন--/396"],
["বিজ্ঞান","কুরআনে কি উল্কা ও নক্ষত্রকে মিলিয়ে ফেলা হয়েছে?","কুরআনে-কি-উল্কা-ও-নক্ষত্রকে-মিলিয়ে-ফেলা-হয়েছে-শয়তানকে-তাড়ানোর-জন্য-কি-নক্ষত্র-ছুঁড়ে-মারা-হয়--/394"],
["বিশ্বাস","মিরাজের রাতে নবী (ﷺ) কোনটি আগে দেখেন, সিদরাতুল মুনতাহা নাকি বাইতুল মামুর?","মিরাজের-রাতে-নবী-(ﷺ)-কোনটি-আগে-দেখেন-সিদরাতুল-মুনতাহা-নাকি-বাইতুল-মামুর--/393"],
["বিজ্ঞান","সন্তানের লিঙ্গ নির্ধারণ বিষয়ে হাদিস ও বিজ্ঞানের বক্তব্য: একটি পর্যালোচনা","সন্তানের-লিঙ্গ-নির্ধারণ-বিষয়ে-হাদিস-ও-বিজ্ঞানের-বক্তব্য:-একটি-পর্যালোচনা/392"],
["নবুয়ত","নবী ﷺ-এর আল-আমিন উপাধির কাহিনী কতটুকু সত্য?","নবী-ﷺ-এর-আল-আমিন-উপাধীর-কাহিনী-কতটুকু-সত্য-ইসলাম-কি-প্রতিশ্রুতি-ভঙ্গের-শিক্ষা-দেয়--/387"],
["কুরআন","নবী (ﷺ) এবং সাহাবীগণ কি কুরআনের কিছু আয়াত ভুলে গিয়েছিলেন?","নবী(ﷺ)-এবং-সাহাবী(রা.)গণ-কি-কুরআনের-কিছু-আয়াত-ভুলে-গিয়েছিলেন--/386"],
["হাদিস","হাদিসে কি নোংরা পানিকে পবিত্র বলা হয়েছে?","হাদিসে-কি-নোংরা-পানিকে-পবিত্র-বলা-হয়েছে--/384"],
["বিজ্ঞান","আজওয়া খেজুর খেলে কি বিষ কাজ করে না?","আজওয়া-খেজুর-খেলে-কি-বিষ-কাজ-করে-না--/381"],
["কুরআন","সূরা মায়িদাহর ৬৯ নং আয়াতে কি ভুল আছে?","সুরা-মায়িদাহর-৬৯-নং-আয়াতে-কি-ভুল-আছে--/380"],
["কুরআন","কুরআনে উত্তরাধিকার সম্পদ বণ্টন আইনে গাণিতিক ভুলের অভিযোগ ও জবাব","কুরআনে-উত্তরাধিকার-সম্পদ-বণ্টন-আইনে-গাণিতিক-ভুলের-অভিযোগ-ও-এর-জবাব-/142"],
["বিজ্ঞান","মক্কা-মদীনায় কি মহামারী হতে পারে?","মক্কা-মদীনায়-কি-মহামারী-হতে-পারে--/264"],
["বিশ্বাস","হজের সময়ে কি শয়তানের মূর্তিতে পাথর নিক্ষেপ করা হয়?","হজের-সময়ে-কি-শয়তানের-মূর্তিতে-পাথর-নিক্ষেপ-করা-হয়--/330"],
["কুরআন","ফিরআউনের সহচর হামান: কুরআনের ঐতিহাসিক বর্ণনায় কি ভুল আছে?","নবী-মুসা(আ.)-এর-সময়কালে-ফিরআউনের-সহচর-হামান-(Haman)-:-কুরআনের-ঐতিহাসিক-বর্ণনায়-কি-ভুল-আছে--/168"],
["বিশ্বাস","আল্লাহ কি মানুষের সাথে মাধ্যম ছাড়া সরাসরি কথা বলেন?","আল্লাহ-কি-মানুষের-সাথে-কোন-মাধ্যম-ছাড়া-সরাসরি-কথা-বলেন--/95"],
["বিশ্বাস","ইবলিশ কি একজন ফেরেশতা ছিল নাকি জিন?","ইবলিশ-কি-একজন-ফেরেশতা-ছিল-নাকি-জিন--/115"],
["কুরআন","মদের ব্যাপারে কুরআনের বিধান কি স্ববিরোধী?","মদের-ব্যাপারে-কুরআনের-বিধান-কি-স্ববিরোধী--/149"],
["নারী","সব নারীকেই কি তাদের স্বামীর পাঁজরের হাড় থেকে সৃষ্টি করা হয়েছে?","সব-নারীকেই-কি-তাদের-স্বামীর-পাঁজরের-হাড়-থেকে-সৃষ্টি-করা-হয়েছে--/182"],
["কুরআন","আগুনে সব কিছু পুড়ে গেলেও পোড়েনি কুরআন!","আগুনে-সব-কিছু-পুড়ে-গেলেও-পোড়েনি-কুরআন--/346"],
["বিজ্ঞান","জাহান্নামের উত্তাপের কারণে কীভাবে জ্বর হতে পারে?","জাহান্নামের-উত্তাপের-কারণে-কীভাবে-জ্বর-হতে-পারে--/205"],
["কুরআন","জাহান্নামীদের খাদ্য সম্পর্কে কুরআনের বক্তব্যে কি স্ববিরোধিতা আছে?","জাহান্নামীদের-খাদ্য-সম্পর্কে-কুরআনের-বক্তব্যে-কি-স্ববিরোধিতা-আছে--/286"],
["বিজ্ঞান","সূর্যের আরশের নিচে সিজদা করা সংক্রান্ত হাদিসের পর্যালোচনা","সূর্যের-আরশের-নিচে-সিজদা-করা-সংক্রান্ত-হাদিসের-পর্যালোচনা/350"],
["হাদিস","কিয়ামতের প্রথম আলামত কী? হাদিসের তথ্যে কি অসঙ্গতি আছে?","কিয়ামতের-প্রথম-আলামত-কী--এ-প্রসঙ্গে-হাদিসের-তথ্যে-কি-অসঙ্গতি-আছে--/367"],
["বিবিধ","নিরাপদ নগরীতে দুর্ঘটনা কেন ঘটে?","নিরাপদ-নগরীতে-দুর্ঘটনা-কেন-ঘটে--/146"],
["বিজ্ঞান","গ্রেগরী থেকেও নির্ভুল ওমর খৈয়ামের জালালী পঞ্জিকা","https://www.frommuslims.com/%e0%a6%9c%e0%a6%be%e0%a6%b2%e0%a6%be%e0%a6%b2%e0%a7%80-%e0%a6%aa%e0%a6%9e%e0%a7%8d%e0%a6%9c%e0%a6%bf%e0%a6%95%e0%a6%be/"],
["বিবিধ","রোম সম্রাটের সামনে ইমাম বাকিল্লানীর (রহ.) অসাধারণ বুদ্ধিমত্তা","https://www.frommuslims.com/%e0%a6%b0%e0%a7%8b%e0%a6%ae-%e0%a6%b8%e0%a6%ae%e0%a7%8d%e0%a6%b0%e0%a6%be%e0%a6%9f%e0%a7%87%e0%a6%b0-%e0%a6%b8%e0%a6%be%e0%a6%ae%e0%a6%a8%e0%a7%87-%e0%a6%87%e0%a6%ae%e0%a6%be%e0%a6%ae-%e0%a6%ac/"],
["হাদিস","কিছু হাদিস নিয়ে প্রশ্ন (প্রশ্নোত্তর)","https://www.frommuslims.com/qna/%e0%a6%95%e0%a6%bf%e0%a6%9b%e0%a7%81-%e0%a6%b9%e0%a6%be%e0%a6%a6%e0%a6%bf%e0%a6%b8-%e0%a6%a8%e0%a6%bf%e0%a6%af%e0%a6%bc%e0%a7%87-%e0%a6%aa%e0%a7%8d%e0%a6%b0%e0%a6%b6%e0%a7%8d%e0%a6%a8/"],
["নবুয়ত","রাসূল ﷺ আলীকে (রাঃ) দ্বিতীয় বিয়ের অনুমতি দেন নি কেন?","https://www.frommuslims.com/%e0%a6%b0%e0%a6%be%e0%a6%b8%e0%a7%82%e0%a6%b2-%ef%b7%ba-%e0%a6%86%e0%a6%b2%e0%a7%80%e0%a6%95%e0%a7%87-%e0%a6%b0%e0%a6%be%e0%a6%83-%e0%a6%a6%e0%a7%8d%e0%a6%ac%e0%a6%bf%e0%a6%a4%e0%a7%80%e0%a6%af/"],
["বিবিধ","হায়েনা, পঙ্গপাল, বেজি খাওয়া জায়েজ কি? (প্রশ্নোত্তর)","https://www.insightzonebd.com/question/171"],
["নবুয়ত","নবী (ﷺ) কেন জুওয়াইরিয়াহ (রা.)-কে বিয়ে করেছিলেন? (প্রশ্নোত্তর)","https://www.insightzonebd.com/question/158"],
["বিশ্বাস","মুসলিমরা তওবা করলে কি সব অপরাধই ক্ষমা হয়ে যায়?","https://www.insightzonebd.com/মুসলিমরা-তওবা-করলে-কি-সব-অপরাধই-ক্ষমা-হয়ে-যায়"],
["নৈতিকতা","ভিডিও: চারজন সাক্ষী না থাকলে কি জিনার বিচার করা যায় না?","https://www.youtube.com/watch?v=-Q5qDzfik28"],
["নবুয়ত","মহানবী ﷺ-এর একাধিক বিয়ে নিয়ে অভিযোগের জবাব","https://islamicauthors.com/article/157"]
].map(x=>[x[0],x[1],x[2].startsWith("http")?x[2]:encodeURI(QB+x[2])]);

/* ===== ফতোয়া: [বিষয়, প্রশ্ন, al-itisam.com-এর আর্টিকেল নম্বর] — নতুন ফতোয়া এই তালিকায় যোগ করুন ===== */
const AI="https://al-itisam.com/article_details/";
const FT=[
["আক্বীদা","হানাফী, শাফেঈ, সালাফী, আহলেহাদীছ—এগুলো কি ফিরকা?","7034"],
["আক্বীদা","“পাপীকে নয়, পাপকে ঘৃণা করো” বলা বা বিশ্বাস করা যাবে কি?","7035"],
["আক্বীদা","ঔষধ খেয়ে জ্বর ভালো হয়েছে বললে কি শিরক হবে?","7036"],
["আক্বীদা","জিনকে কি বশ করা বা বোতলে আটকে রাখা যায়?","7037"],
["বিবিধ","গণতান্ত্রিক পদ্ধতিতে ক্ষমতায় আসা শাসকের আনুগত্য কি ফরয?","7038"],
["আক্বীদা","মালাকুল মাউতের কাছে তালিকা আছে—এ বিশ্বাস রাখা ইমামের পিছনে ছালাত হবে কি?","7040"],
["আক্বীদা","অসুস্থতা কি নেয়ামত, শাস্তি নাকি পরীক্ষা?","7041"],
["পবিত্রতা","টয়লেটের ভেতর ওযূর সময় বিসমিল্লাহ ও দু‘আ পড়া যাবে কি?","7042"],
["ছালাত","মাসবূক রুকূতে থাকা ইমামকে পেলে তাকবীর ও রাফউল ইয়াদাইন কীভাবে করবে?","7043"],
["ছালাত","একই ব্যক্তির জানাযায় একই ইমাম দুইবার ইমামতি করতে পারেন কি?","7044"],
["ছালাত","আকাশ ফর্সা হলে ফজর পড়া হয় এমন মসজিদে ছালাত পড়া যাবে কি?","7045"],
["ছালাত","বিয়ে না করলে বা অন্ধ-খোঁড়া হলে ইমামতি করা যাবে না—কথাটি কি সঠিক?","7046"],
["ছালাত","জুমআ ছুটে গেলে খুৎবা দিয়ে দ্বিতীয়বার জুমআ পড়া যাবে কি?","7047"],
["ছালাত","সফরে যোহর-আছর ২+২ নাকি ৪+৪ করে পড়ব? একসাথে নাকি আলাদা?","7048"],
["ছালাত","ছালাতে শ্বাসকষ্ট হলে ইনহেলার ব্যবহার করা যাবে কি?","7049"],
["ছালাত","ভয়ে ছালাত আদায় করলে কি কবুল হবে? ওযূ ছাড়া পড়লে শিক্ষক দায়ী?","7050"],
["যাকাত ও দান","মৃতের পরিবারকে হাদিয়া দিলে কি যাকাত আদায় হবে?","7051"],
["যাকাত ও দান","সাহায্যের নিয়্যত করেছিলাম, এখন না দিলে কি গুনাহগার হব?","7052"],
["লেনদেন","ঘুষ ছাড়া বদলি হচ্ছে না, টাকা দিয়ে বদলি নেওয়া জায়েয কি?","7053"],
["বিবিধ","হিন্দু নাপিতের কাছে চুল কাটা ও তাদের সাথে লেনদেন করা যাবে কি?","7054"],
["পরিবার","স্বামী মারা গেলে নাকফুল, দুল, চুড়ি খুলে ফেলা কি জায়েয?","7055"],
["চিকিৎসা","চিকিৎসার জন্য ডাক্তারকে গোপনাঙ্গ দেখানো যাবে কি?","7056"],
["বিবিধ","দাড়ি বড় হলে গিট্টু দিয়ে রাখা কি শরীআতসম্মত?","7057"],
["বিদআত ও রসম","অনুষ্ঠানে কুরআন তেলাওয়াত ও নাশীদের বিধান কী?","7058"],
["বিদআত ও রসম","গর্ভে বাচ্চা মারা গেলে কলা-দুধ-মিষ্টি বিতরণের বিধান আছে কি?","7059"],
["বিদআত ও রসম","বিয়েতে স্বামীর পা ছুঁয়ে সালাম ও একই গ্লাসে শরবত—শরীআত কী বলে?","7060"],
["বিবিধ","কাঁচা পেঁয়াজ খাওয়া কি নাজায়েয?","7061"],
["বিবিধ","কাউকে ‘হুজুর’ বলে সম্বোধন করা যাবে কি?","7062"],
["লেনদেন","আয়কর নথিতে পুরো আয় না দেখিয়ে মাদরাসা-মসজিদে দান করা বৈধ কি?","7063"],
["বিদআত ও রসম","অনুষ্ঠান শেষে হাত তুলে সম্মিলিত মুনাজাত করা যাবে কি?","7064"],
["বিবিধ","Yuzarsif (ইউজারসিফ) নামটি রাখা যাবে কি?","7065"],
["বিবিধ","নামের শেষে মাদানী, সালাফী, কাসেমী, সুফী ইত্যাদি উপাধি লাগানো যাবে কি?","7066"],
["বিবিধ","ঘর বা মসজিদের টিনে প্রাণীর ছবি থাকলে ছালাত ও বিধান কী?","7067"],
["আক্বীদা","“ভিডিও শেয়ার না করলে ক্ষতি হবে” ধরনের কসম দেওয়া যাবে কি?","7068"],
["লেনদেন","হিমাগারে অগ্রিম ভাড়া ফেরতের অতিরিক্ত টাকা কি সূদ?","7069"],
["পরিবার","স্ত্রী সন্তান নিতে না চাইলে চাপ বা তালাক দেওয়া যাবে কি?","7070"],
["পরিবার","স্বামী আয় না বললে স্ত্রীকে মিথ্যা বলা বা গোপন করা যাবে কি?","7071"],
["পরিবার","সন্তানের উপার্জিত সম্পদ কি সবই পিতাকে দিতে বাধ্য?","7072"],
["চিকিৎসা","তৃতীয় সিজারের পর জরায়ু কেটে ফেলা যাবে কি?","7073"],
["পরিবার","মা ও স্ত্রীর ঝামেলায় কার কথা শুনব?","7074"],
["উত্তরাধিকার","বোনদের ভিটে না দিয়ে শুধু ধানী জমি দিলে কি অন্যায় হবে?","7075"],
["উত্তরাধিকার","মৃত স্বামীর ব্যাংকের টাকায় হক্ব আদায়ে মামলা করা যাবে কি?","7076"],
["লেনদেন","নারীরা কি অনলাইনে ব্যবসা করতে পারবে?","7077"],
["হাদীছ","একই হাদীছ ছহীহ, হাসান ও যঈফ বলার কারণ কী? সাধারণ মানুষ কোনটি নেবে?","7078"],
["হাদীছ","সূরা ইয়াসীনের প্রথম ৯ আয়াত পড়লে শত্রু অন্ধ হয়—কথাটি কি সঠিক?","7079"],
["হাদীছ","সূরা আল-কাহফ-এর ফযীলত কী?","7080"],
["লেনদেন","কেনা পোশাক ত্রুটিপূর্ণ হলে দোকান ফেরত না নিলে বিধান কী?","7081"],
["আক্বীদা","কসম করে ভঙ্গ করলে কাফফারা দিতে হবে কি?","7082"],
["আক্বীদা","মিথ্যা সাক্ষ্য দিয়ে তওবা করলে কাফফারা কী?","7083"],
["আক্বীদা","জান্নাতুল ফিরদাউস পাওয়ার জন্য কী কী গুণ প্রয়োজন?","4444"],
["আক্বীদা","আল্লাহর নেয়ামতের শুকরিয়া আদায় করব কীভাবে?","4445"],
["জ্ঞান","একজন মুসলিমের ন্যূনতম কতটুকু ইসলামী জ্ঞান অর্জন ফরয?","4446"],
["আক্বীদা","ছোট গুনাহ বা সুন্নাত ছাড়লে রোগ-শাস্তি আসে—ধারণাটি কি সঠিক?","4447"],
["হজ্জ","ইহরামে ফোঁটায় ফোঁটায় পেশাব হলে আন্ডারওয়্যার ব্যবহার করা যাবে কি?","4448"],
["পবিত্রতা","হায়েয চলাকালে নারীরা কুরআন স্পর্শ বা মুখস্থ তেলাওয়াত করতে পারবে কি?","4449"],
["পবিত্রতা","ওযূর দু‘আ পড়ার সময় আকাশের দিকে তাকাতে বা আঙুল তুলতে হবে কি?","4450"],
["ছালাত","ফজর শেষ করতে গিয়ে নিষিদ্ধ সময় শুরু হলে ছালাত কবুল হবে কি?","4451"],
["ছালাত","সাহু সিজদাহ দিতে ভুলে গেলে করণীয় কী? ছালাত কি বাতিল?","4452"],
["ছালাত","ঘুমে ফজর মিস হলে দেরিতে কাযা পড়া কি চলবে?","4453"],
["ছালাত","সফরে কাযা হওয়া ছালাত ফিরে এসে কছর নাকি পূর্ণ পড়তে হবে?","4454"],
["ছালাত","ফরযের পরের তাসবীহ কি সুন্নাত-নফলের পরে পড়া যাবে?","4455"],
["পবিত্রতা","গুরুতর অসুস্থ ব্যক্তির স্বপ্নদোষ হলে ছালাত কীভাবে পড়বে?","4456"],
["ছালাত","একাধিক ওয়াক্ত কাযা হলে জামাআতে কাযা ছালাত পড়া যাবে কি?","4457"],
["ছালাত","মসজিদে জামাআত চলাকালে আলাদা ছালাত পড়লে কি হবে?","4458"],
["ছালাত","হানাফী ইমামের পিছনে সাহু সিজদা কীভাবে দেব?","4459"],
["ছালাত","জুমআর খুৎবা শোনা কি ওয়াজিব? তাহিয়্যাতুল মসজিদ আগে পড়ব কি?","4460"],
["ছালাত","মুক্তাদী কি ইমামের সাথে সাথে সালাম ফিরাবে?","4461"],
["ছালাত","দূরের মসজিদে যানবাহনে জুমআ পড়তে গেলে ছওয়াব কমে কি?","4462"],
["ছালাত","আযানের আগেই ওয়াক্ত হলে ছালাত আদায় করা যাবে কি?","4463"],
["বিবিধ","একাডেমিক প্র্যাক্টিক্যালে বাধ্য হয়ে প্রাণীর ছবি আঁকলে গুনাহ হবে কি?","4464"],
["লেনদেন","ফিজিশিয়ান স্যাম্পল বিক্রি করা যাবে কি?","4465"],
["লেনদেন","ড্রপশিপিং পদ্ধতিতে পণ্য বিক্রি কি শরীআতসম্মত?","4466"],
["বিদআত ও রসম","আকীকায় খাওয়া-দাওয়ার আয়োজন ও উপহার গ্রহণ করা যাবে কি?","4467"],
["বিদআত ও রসম","পীরের কবরযুক্ত ‘খানকায়ে’ মসজিদে ছালাত আদায় করা জায়েয কি?","4468"],
["ছালাত","ফোনে বা অন্যের কাছে সিজদার আয়াত শুনলে সিজদা দেওয়া ওয়াজিব কি?","4469"],
["বিদআত ও রসম","শুক্রবারে ‘জুম্মা মোবারক’ বলে শুভেচ্ছা জানানো জায়েয কি?","4470"],
["বিবিধ","কিনে বা অন্যকে দিয়ে করিয়ে একাডেমিক এসাইনমেন্ট জমা দেওয়া জায়েয কি?","4471"],
["লেনদেন","ইএমআই (EMI)-তে বিক্রিতে অতিরিক্ত চার্জ ও সেখানে চাকরির বিধান কী?","4472"],
["লেনদেন","সূদ-ঘুষ-ভ্যাট ফাঁকির সাথে জড়িত হিসাব রক্ষকের চাকরি করা যাবে কি?","4473"],
["লেনদেন","সহশিক্ষা প্রতিষ্ঠানে চাকরি করে ইনকাম হালাল হবে কি?","4474"],
["লেনদেন","ইন্সটলমেন্টে সূদ (APR) বা Renting Cost যোগ হলে কি হালাল?","4475"],
["লেনদেন","GST রেজিস্ট্রেশনে মিথ্যা তথ্য দিলে কি ইনকাম হারাম হয়?","4476"],
["লেনদেন","সহশিক্ষা প্রতিষ্ঠানের শিক্ষকের উপার্জন কি হালাল?","4477"],
["খাদ্য","বেনামাযীর যবেহকৃত প্রাণীর গোশত খাওয়া কি হালাল?","4478"],
["পরিবার","দুধ সম্পর্ক সাব্যস্তের নিয়ম কী? একবার ৪-৫ মিনিট খেলে কি হবে?","4479"],
["পরিবার","রাগের মাথায় ‘যাহ তুই তালাক’ বললে কি তালাক পতিত হয়?","4480"],
["হাদীছ","স্বামীকে অসন্তোষের কথা বললে নেক আমল বরবাদ—হাদীছটি কি ছহীহ?","4481"],
["পরিবার","বাবা-মা দ্বীনহীন পাত্রের সাথে বিয়ে দিতে চাইলে মেয়ের করণীয় কী?","4482"],
["পরিবার","মাযারপূজারী আত্মীয়ের সাথে সম্পর্ক রাখা কি জরুরী?","4483"],
["পরিবার","সন্তানের জন্য কি সম্পদ রেখে যাওয়া আবশ্যক?","4484"],
["হাদীছ","পাগড়ি পরে ছালাতে ৭০ গুণ ছওয়াবের হাদীছ কি সঠিক?","4485"],
["আক্বীদা","অন্তরে ঈমান ও অহংকার দুটোই থাকলে ফায়সালা কীভাবে হবে?","4486"],
["আক্বীদা","হজ্জ নিষ্পাপ করে দেয়—এটা কি কাবীরা গুনাহের ক্ষেত্রেও প্রযোজ্য?","4487"],
["বিবিধ","বসে ও দাঁড়িয়ে পানি পান করার শরঈ বিধান কী?","4488"],
["বিবিধ","সময়ের বরকত চাওয়ার জন্য কি দু‘আ পড়া যায়?","4489"],
["বিবিধ","‘অমুক সালাম জানিয়েছেন’ বললে কীভাবে উত্তর দেব?","4490"],
["লেনদেন","ছাত্রজীবনের অপরিশোধিত ঋণ কীভাবে আদায় করব?","4491"],
["বিবিধ","মৃতব্যক্তির মুখমণ্ডল দেখলে কি ছওয়াব হয়?","4492"],
["আক্বীদা","হতাশা ও দুশ্চিন্তা থেকে পরিত্রাণের ইসলামী উপায় কী?","4493"],
["আক্বীদা","মরিয়ম ফুল ঘরে রাখলে রহমত হয়—কথাটি কি সত্য?","2932"],
["আক্বীদা","গৃহপালিত পশু-পাখি মারা গেলে বালা-মুছীবত কেটে যায়—কথাটি কি সঠিক?","2933"],
["আক্বীদা","পীরের দেওয়া লেখা নদীর পানিতে ফেলা কি পাপ?","2934"],
["আক্বীদা","কিয়ামত না হওয়া সত্ত্বেও নবী (ﷺ) জান্নাত-জাহান্নাম কীভাবে দেখলেন?","2935"],
["পরিবার","পীরভক্ত মা বেপর্দায় চললে সন্তানের কি গুনাহ হবে?","2936"],
["বিবিধ","আব্দুল মুবীন নামের শুধু ‘মুবীন’ বলে ডাকলে কি শিরক হবে?","2937"],
["আক্বীদা","আল্লাহ কারো উপর সন্তুষ্ট না অসন্তুষ্ট—বোঝার উপায় আছে কি?","2938"],
["পবিত্রতা","গোসলের পর ছালাতের জন্য কি নতুন করে ওযূ করতে হবে?","2939"],
["পবিত্রতা","গোসল ও ওযূর পরিবর্তে তায়াম্মুম কীভাবে করতে হয়?","2940"],
["বিবিধ","ময়ূর কি নাপাক প্রাণী? ঘরে ময়ূরের পালক রাখা জায়েয কি?","2941"],
["আক্বীদা","জাদুর দৃশ্যযুক্ত মুভি দেখলে কি ৪০ দিনের ছালাত কবুল হয় না?","2942"],
["হাদীছ","যোহরের আগে-পরে ৪ রাকআত পড়লে জাহান্নাম হারামের দলীল কী?","2943"],
["ছালাত","ইকামত কি ইমামের সোজাসুজি দাঁড়িয়ে দিতে হবে?","2944"],
["ছালাত","পর্দায় ও ছালাতে কি পা ঢাকা ফরয?","2945"],
["ছালাত","জুমআর আযানের পর অন্য কাজ করা কি বৈধ?","2946"],
["ছালাত","ঈদের ছালাতের শেষ বৈঠকে ওযূ ভঙ্গ হলে করণীয় কী?","2947"],
["বিবিধ","কবর যিয়ারতের সময় আলাদা কোনো দু‘আ আছে কি?","2948"],
["বিদআত ও রসম","রান্নার চাল থেকে এক মুঠো চাল তুলে রেখে দান করা কি জায়েয?","2949"],
["হাদীছ","মারফূ বা মাওকূফ হাদীছের উপর আমল করা যাবে কি?","2950"],
["বিবিধ","খাওয়ার পর প্লেট চেটে ধোয়া পানি পান করা কি সুন্নাত?","2951"],
["আক্বীদা","‘আমরা রাসূলের গোলাম’ বলা যাবে কি?","2952"],
["বিবিধ","মেয়েরা কি গায়ে আতর মাখতে পারবে?","2953"],
["লেনদেন","হিজামা করিয়ে পারিশ্রমিক নেওয়া যাবে কি?","2954"],
["বিবিধ","হারাম পোস্টে নছীহতমূলক কমেন্ট করা কি জায়েয?","2955"],
["ছালাত","মসজিদে বাংলা খুৎবা চলাকালে বই বিক্রি করা যাবে কি?","2956"],
["বিবিধ","কবরে বস্তায় করে মাটি দেওয়া যাবে কি?","2957"],
["লেনদেন","মসজিদের দোকানে বিড়ি-সিগারেট বিক্রি হলে সেখানে ছালাত পড়া জায়েয কি?","2958"],
["বিদআত ও রসম","মুনাজাত শেষে মুখ মাসাহ করা যাবে কি?","2959"],
["বিবিধ","বিপদে শুধু ‘ইন্না-লিল্লাহ’ বলা যাবে কি?","2960"],
["বিবিধ","হাফ প্যান্ট পরে ফুটবল খেলা কি জায়েয?","2961"],
["পরিবার","হারাম উপার্জনকারী আত্মীয়ের দাওয়াত গ্রহণ ও সম্পর্ক রাখা যাবে কি?","2962"],
["বিবিধ","কারো শরীরে পা লাগলে সালাম বা চুম্বন করা যাবে কি?","2963"],
["বিবিধ","নার্সিং কলেজে হিজাব পরতে না দিলে করণীয় কী?","2964"],
["বিবিধ","মেয়েদের চুড়ি পরা কি বাধ্যতামূলক?","2965"],
["চিকিৎসা","সরকার জোরপূর্বক টিকা দিতে বাধ্য করলে ইসলাম কী বলে?","2966"],
["লেনদেন","ক্র্যাক বা পাইরেটেড সফটওয়্যার ব্যবহারের বিধান কী?","2967"],
["খাদ্য","গাধার মাংস খাওয়া কি হারাম?","2968"],
["লেনদেন","ফিক্সড ডিপোজিটের অতিরিক্ত টাকা নেওয়া কি হালাল?","2969"],
["আক্বীদা","হারাম রিযিক খেলে ইবাদত নাকি দু‘আ কবুল হয় না?","2970"],
["খাদ্য","মাযারে মানতকারী কিন্তু ছালাত আদায়কারীর যবেহকৃত গোশত হালাল কি?","2971"],
["পরিবার","পূর্বের ভুল স্ত্রী জিজ্ঞেস করলে সত্য বলা কি আবশ্যক?","2972"],
["পরিবার","তালাকপ্রাপ্তা নারীকে হিল্লা ছাড়া পুনরায় বিবাহ করা যায় কি?","2973"],
["পরিবার","স্ত্রী খারাপ আচরণ করলে প্রবাসী স্বামী টাকা না দিলে কি গুনাহ হবে?","2974"],
["পরিবার","পাত্রী নির্বাচনে ইসলাম কোন দিক বিবেচনা করতে বলে?","2975"],
["যাকাত ও দান","ছেলে নেই এমন শ্বশুর-শাশুড়িকে দান করা ও দেখাশোনা কার দায়িত্ব?","2976"],
["হাদীছ","‘যে আল্লাহকে সাহায্য করবে’—আয়াতের ব্যাখ্যা কী?","2977"],
["হাদীছ","মূসা (আ.) শেষ নবীর উম্মত হতে চেয়েছেন—হাদীছে প্রমাণিত কি?","2978"],
["লেনদেন","রেজিস্ট্রেশন ফি দিয়ে প্রতিযোগিতায় অংশগ্রহণ কি জুয়া?","2979"],
["যাকাত ও দান","শেয়ার বাজারে লসে আটকে থাকা টাকায় কি যাকাত দিতে হবে?","2980"],
["লেনদেন","ঋণ ফেরত না দিয়ে মৃত ব্যক্তিকে ঋণদাতা মাফ করলেও কি গুনাহ থাকে?","2981"],
["আক্বীদা","রূহ (আত্মা) কী? এটি কি পদার্থ, শক্তি নাকি ভিন্ন সৃষ্টি?","7112"],
["আক্বীদা","জন্মের ৫০ হাজার বছর আগে লেখা ভাগ্য কি মায়ের পেটে আবার লেখা হয়?","7113"],
["আক্বীদা","হিন্দু ধর্ম কি সবচেয়ে প্রাচীন ধর্ম? কোনো নবীর সম্পৃক্ততা আছে কি?","7114"],
["বিদআত ও রসম","রাতারাতি উঠে আসা মসজিদে মুরগি-ছাগল মানত করা যাবে কি?","7115"],
["আক্বীদা","আল্লাহ ‘হও’ বললেই হয়, তবে আসমান-যমীন ছয় দিনে সৃষ্টির হিকমত কী?","7116"],
["আক্বীদা","বিয়ে ও রিযিক কি লাওহে মাহফূযে লেখা আছে?","7117"],
["পবিত্রতা","মাসিক থেকে পবিত্র হওয়ার পর রাতে হালকা হলুদ দাগ দেখলে করণীয় কী?","7118"],
["ছালাত","ছালাতে সূরা পড়ার সময় আঊযু ও বিসমিল্লাহ পুরোটা বলতে হবে কি?","7119"],
["ছালাত","ঈদের খুৎবা শোনা কি ওয়াজিব?","7120"],
["ছালাত","মসজিদের সামনে দেয়ালের কাছে কবর থাকলে সেখানে ছালাত জায়েয কি?","7121"],
["ছালাত","ছালাতে শুধু একদিকে সালাম ফিরিয়ে শেষ করা যাবে কি?","7122"],
["ছালাত","গর্ভকালীন সময়ে বসে ইশারায় ছালাত আদায় করা যাবে কি?","7123"],
["ছালাত","মুকাব্বির মুছল্লী না হলে তার ইক্তিদায় ছালাত হবে কি?","7124"],
["ছালাত","জামাআতে মুছল্লী ভুল করলে (ইমাম রুকূতে, সে সিজদায়) করণীয় কী?","7125"],
["ছিয়াম","নফল ছিয়াম ইচ্ছাকৃত ভাঙলে গুনাহ নাকি কাযা-কাফফারা?","7126"],
["যাকাত ও দান","ব্যাংক ঋণ থাকা অবস্থায় এমপিওভুক্ত শিক্ষকের যাকাত ফরয হবে কি?","7127"],
["যাকাত ও দান","দানের নিয়্যতে রাখা টাকায় ইসলামী বই কিনে পড়া যাবে কি?","7128"],
["বিবিধ","বিশ্বকাপে দল সাপোর্ট, পতাকা, জার্সি ও মিছিল করা যাবে কি?","7129"],
["বিবিধ","দাঁতের ফাঁক বন্ধ বা লম্বা দাঁত কাটা কি সৃষ্টির পরিবর্তন?","7130"],
["লেনদেন","ওয়াকফকৃত মসজিদের উপরের তলা ফ্ল্যাট করে বিক্রি করা যাবে কি?","7131"],
["পরিবার","স্বামী হাত-পা মোজা পরতে বললে গরমে না পরলে কি পাপ হবে?","7132"],
["লেনদেন","বাস কাউন্টারের বাইরে কম ভাড়ায় ভ্রমণ করলে কি পাপ হবে?","7133"],
["লেনদেন","বিকাশ-নগদের রিওয়ার্ড পয়েন্ট ব্যবহার করা জায়েয কি?","7134"],
["বিবিধ","‘আলমগীর’ নাম রাখা কি জায়েয?","7135"],
["পরিবার","ভাতিজি ‘আব্বু’ ডাকতে ও জন্মনিবন্ধনে বাবার জায়গায় নাম দেওয়া যাবে কি?","7136"],
["বিবিধ","শিক্ষণীয় কাল্পনিক গল্প বাচ্চাদের বলা যাবে কি?","7137"],
["বিবিধ","মহিলা মাদ্রাসায় পুরুষ শিক্ষক পড়াতে পারবে কি?","7138"],
["খাদ্য","গরুর অণ্ডকোষ খাওয়া যাবে কি?","7139"],
["লেনদেন","ফেসবুক ‘গিভওয়ে’ আয়োজন ও অংশগ্রহণ শরীআতসম্মত কি?","7140"],
["লেনদেন","রুকইয়া করে অর্থ উপার্জন বা পেশা হিসেবে নেওয়া যাবে কি?","7141"],
["হাদীছ","ফযীলতের ক্ষেত্রে যঈফ হাদীছ কি গ্রহণযোগ্য?","7142"],
["আক্বীদা","জিনে আক্রান্ত নারী শিরকী তাবীয নিতে বাধ্য হলে করণীয় কী?","7143"],
["চিকিৎসা","পোষা বিড়ালকে নিউটার করানো কি জায়েয?","7144"],
["লেনদেন","ধান কিনে রেখে পরে দাম বাড়লে বিক্রি বা স্টক ব্যবসা করা যাবে কি?","7145"],
["লেনদেন","স্টুডেন্ট ভিসায় নির্ধারিত ঘণ্টার বেশি কাজের আয় কি হালাল?","7146"],
["লেনদেন","সেলুনে সুন্নাত পরিপন্থী চুল কাটা ও দাড়ি শেভের আয় কি হালাল?","7147"],
["লেনদেন","অনলাইন ট্রাভেল এজেন্সিতে টাকা জমা দিয়ে টিকিট বুকিংয়ের আয় হালাল কি?","7148"],
["পরিবার","বিয়ের দিন ঠিক হওয়ার পর ভালো পাত্র পেয়ে অন্যত্র বিয়ে দেওয়া শরীআতসম্মত কি?","7149"],
["পরিবার","তালাকে সন্দেহ থেকে ‘একটি হয়ে গেছে’ বললে কি তালাক হবে?","7150"],
["পরিবার","বাবা-মা ডিভোর্স হলে কার সাথে থাকব, কার কথা শুনব?","7151"],
["চিকিৎসা","দুগ্ধপোষ্য সন্তান থাকাকালীন নতুন গর্ভধারণের প্রাথমিক পর্যায়ে গর্ভপাত জায়েয কি?","7152"],
["পরিবার","খোলা তালাকের পর নতুন বিয়ে করলে পূর্বের দুই তালাক বহাল থাকবে কি?","7153"],
["পরিবার","দেনমোহর বাকি রেখে স্বামী মারা গেলে করণীয় কী?","7154"],
["উত্তরাধিকার","যৌথ কেনা জিনিস ও উপহার স্ত্রীর মৃত্যুর পর কীভাবে বণ্টন হবে?","7155"],
["পরিবার","গ্রামের মহিলাদের মাহফিলে মহিলারা অংশগ্রহণ করতে পারবে কি?","7156"],
["আক্বীদা","গায়রত কী? গায়রত কি অহংকারী করে তোলে?","7157"],
["বিদআত ও রসম","গরু-ছাগলের গর্ভফুল বের করতে পুঁইশাকের ডাল ঝুলানো যাবে কি?","7158"],
["বিবিধ","অপছন্দের লোকের সাথে হেসে কথা বললে কি মুনাফিক হব?","7159"],
["আক্বীদা","ইসলামে স্বপ্নের বাস্তবতা কী? সব স্বপ্নের কি ব্যাখ্যা আছে?","7160"],
["পরিবার","মা সন্তানকে অভিশাপ দিলে তার ক্ষতি থেকে বাঁচার উপায় কী?","7161"],
["হজ্জ","ঢাকা-দোহা-জেদ্দা রুটে উমরার মীক্বাত কোনটি, ইহরাম কখন বাঁধব?","6545"],
["হজ্জ","ইফরাদ, তামাত্তু ও কিরান—৭০ বছর বয়সীর জন্য কোনটি উত্তম?","6546"],
["হজ্জ","আড়াই বছরের বাচ্চার হজ্জ হবে কি? তাওয়াফ-সাঈ বাবা-মা করে দিতে পারবে?","6547"],
["হজ্জ","আবেগে সাতটির বেশি কংকর মারলে কি দম ওয়াজিব?","6548"],
["হজ্জ","১১, ১২, ১৩ তারিখ মিনায় রাত্রিযাপন কি ওয়াজিব?","6549"],
["হজ্জ","আরাফার দিনে আল্লাহ কাদের ক্ষমা করেন?","6550"],
["হজ্জ","হজ্জে গল্প-গুজব, সেলফি, ঘোরাফেরায় কি ছওয়াব কমে?","6551"],
["হজ্জ","ঘুষ দিয়ে ভিসা পেলে হজ্জের উপর কি প্রভাব পড়ে?","6552"],
["হজ্জ","বিদায়ী তাওয়াফ না করে মক্কা ছাড়লে হজ্জ হবে কি?","6553"],
["হজ্জ","হাসপাতালে ভর্তি থাকায় হজ্জ করতে না পারলে করণীয় কী?","6554"],
["হজ্জ","মীক্বাত অতিক্রম করে ইহরাম ছাড়া জেদ্দায় গেলে দম ওয়াজিব হবে কি?","6555"],
["হজ্জ","অসুস্থতা বা ভিড়ের কারণে কংকর নিক্ষেপে প্রতিনিধি নিয়োগ করা যাবে কি?","6556"],
["হজ্জ","কা‘বা চত্বরে নারী-পুরুষ পাশাপাশি ছালাত পড়লে ছালাত হবে কি?","6557"],
["হজ্জ","ইহরামে সুগন্ধিযুক্ত সাবান-শ্যাম্পু ব্যবহার করলে দম ওয়াজিব কি?","6558"],
["হজ্জ","তাওয়াফের মাঝে ওযূ ভেঙে গেলে (৫ চক্কর শেষে) করণীয় কী?","6559"],
["হজ্জ","সাঈ-এর গণনায় ভুল হলে কী করবে?","6560"],
["হজ্জ","আরাফার দিন কি বিশ্বব্যাপী এক, নাকি স্থানীয় চাঁদ অনুযায়ী?","6561"],
["হজ্জ","বর্তমান বাস্তবতায় হজ্জে কী কী কাজ করা উচিত নয়?","6562"],
["হজ্জ","পুরুষ-নারীর ইহরামের পোশাক কেমন হবে?","6563"],
["হজ্জ","হজ্জে অন্যায় করলে পাপ বেশি হয়—এর কোনো দলীল আছে কি?","6564"],
["হজ্জ","ওয়ার্ক ভিসাধারী সরকারি পারমিট ছাড়া হজ্জ করলে হজ্জ হবে কি?","6565"],
["হজ্জ","সামর্থ্য থাকার পরও হজ্জ না করলে ইসলাম কী বলে?","6566"],
["যাকাত ও দান","হজ্জের জন্য জমানো নিসাব পরিমাণ টাকায় প্রতিবছর যাকাত দিতে হবে কি?","6567"],
["লেনদেন","যমযমের পানি দেশে এনে বেশি দামে বিক্রি করা জায়েয কি?","6568"],
["হজ্জ","জমি বিক্রি করে হজ্জে যাওয়া যাবে কি, যদি সন্তানরা রাজি না হয়?","6569"],
["আক্বীদা","মক্কা-মদীনায় মৃত্যু কামনা করা জায়েয কি? এর ফযীলত আছে কি?","6570"],
["বিবিধ","হাঁসের ডিমে মুরগির তা দিয়ে বাচ্চা ফোটালে মা-বাচ্চার বিচ্ছেদ কি জায়েয?","6571"],
["কুরবানী","কোন কোন পশু কুরবানী করা যাবে, বয়স কত হতে হবে?","6572"],
["কুরবানী","কী পরিমাণ সম্পদে কুরবানী ওয়াজিব? স্ত্রীর স্বর্ণ কি ধরতে হবে?","6573"],
["হজ্জ","হজ্জের দুম্বার গোশত কি নিজে খাওয়া বা পরিবারের জন্য আনা যাবে?","6574"],
["কুরবানী","কুরবানী দাতা-অদাতা কি যিলহজ্জের চাঁদ দেখার পর নখ-চুল কাটতে পারবে?","6575"],
["কুরবানী","কুরবানীর চামড়ার টাকা কাদের দেওয়া যাবে? লেজকাটা পশু চলবে কি?","6576"],
["কুরবানী","ঈদের আগে অসুস্থ হলে সেই পশু দিয়ে কুরবানী করা যাবে কি?","6577"],
["কুরবানী","এক ব্যক্তির কয়েকটি পশু কুরবানী করার বিধান কী?","6578"],
["কুরবানী","অসচ্ছল প্রতিবেশীকে কুরবানীতে টাকা ও গোশত দেওয়া কি সঠিক?","6579"],
["কুরবানী","১১ বছরের ছেলের পক্ষ থেকে গরু কুরবানী করা যাবে কি?","6580"],
["কুরবানী","কুরবানীর পশু হারিয়ে আরেকটি কিনলে, পরে প্রথমটি পেলে করণীয় কী?","6581"],
["কুরবানী","তিন ভাই একসাথে খেলে একটি ছাগল কুরবানী দিলে কি সঠিক হবে?","6582"],
["কুরবানী","কুরবানীর গরু কেনার ব্যাপারে কী কী দেখে কিনব?","6583"],
["কুরবানী","বলদ গরু ও খাসি কুরবানী করা যাবে না—কথাটি কি সঠিক?","6584"],
["কুরবানী","শরিকানা গরুর গোশত ভাগের আগে নাকি পরে ফকীরকে দিতে হবে?","6585"],
["কুরবানী","একই গরুতে কুরবানী ও আকীকার নিয়্যত করা যাবে কি?","6586"],
["কুরবানী","সম্পূর্ণ কুরবানীর গোশত ফ্রিজে রেখে পরিবার খেলে কুরবানী হবে কি?","6587"],
["কুরবানী","গত ঈদের দুই দিন পর জন্মানো ছাগল কি এবার কুরবানী দেওয়া যাবে?","6588"],
["কুরবানী","বণ্টনের পর অবশিষ্ট কুরবানীর গোশত দাতারা নিতে পারবে কি?","6589"],
["কুরবানী","কয়েকটি গরু যবেহ করলে সব গরু থেকে গোশত দিতে হবে কি?","6590"],
["কুরবানী","আলাদা করে ঈদের ছালাত আগে পড়ে তাড়াতাড়ি কুরবানী করা ঠিক হবে কি?","6591"],
["আক্বীদা","দান-ছাদাকা কি ছালাত-ছিয়ামের ঘাটতি পূরণ করে?","6592"],
["আক্বীদা","সাত সংখ্যা নির্ধারণের (সাঈ, তাওয়াফ, আসমান ইত্যাদি) কোনো কারণ আছে কি?","6593"],
["ছালাত","ফরযের পর সুন্নাত পড়তে জায়গা পরিবর্তন করা কি সুন্নাত?","6594"],
["আক্বীদা","আল্লাহর সত্তা ও গুণ নিয়ে সন্দেহ (OCD) এলে করণীয় কী?","4676"],
["আক্বীদা","৭৩ দলের হাদীছে জান্নাতী দল কারা? অন্যরা কি চিরস্থায়ী জাহান্নামী?","4675"],
["আক্বীদা","জাল হাদীছ প্রচারকারী ও ঝাড়ফুঁককারী ইমামের পিছনে ছালাত জায়েয কি?","4677"],
["আক্বীদা","তাবীয খুললে জিনের আক্রমণ হয়—এ অবস্থায় রোগীর করণীয় কী?","4678"],
["আক্বীদা","হানাফী মাযহাবের কট্টর অনুসারীদের কীভাবে সুন্নাহর দিকে আহ্বান করব?","4679"],
["বিবিধ","মৃতকে তিন দিন পর্যন্ত বিলম্বে দাফন করা যায়—কথাটি কি সঠিক?","4680"],
["আক্বীদা","বান্দার হক্ব নষ্ট করে ক্ষমা চাওয়ার সুযোগ না থাকলে করণীয় কী?","4681"],
["আক্বীদা","গাড়ি-বাড়িতে বদনজর থেকে বাঁচার উপায় কী?","4682"],
["পবিত্রতা","রক্ত কি নাপাক? ছালাতে রক্ত বের হলে ওযূ ভাঙে কি?","4683"],
["ছালাত","৭৮ কিমি দূরে ১৫ দিনের বেশি থাকলে কছর করতে হবে কি?","4684"],
["যাকাত ও দান","এক ভরি সোনা নিসাব নয়, কিন্তু দামে সাড়ে বায়ান্ন ভরি রূপা কেনা যায়—যাকাত লাগবে কি?","4685"],
["যাকাত ও দান","‘জীবিত-মৃত সব মুসলিমের পক্ষ থেকে’ নিয়্যতে দান করা জায়েয কি?","4686"],
["ছিয়াম","শুধু বৃহস্পতিবার ছিয়াম রাখলে কি সাপ্তাহিক ছিয়াম গণ্য হবে?","4687"],
["লেনদেন","পণ্য বিক্রিতে আকর্ষণীয় মিথ্যা কথা বলা যাবে কি?","4688"],
["ছালাত","খুৎবার সময় যাচাইয়ের জন্য মোবাইল বা বই দেখা জায়েয কি?","4689"],
["খাদ্য","হালাল পশুর কাঁচা মাংস বা কাঁচা মাছ খাওয়া জায়েয কি?","4690"],
["বিবিধ","‘বস আপনাকে সালাম দিয়েছেন’ বলে ডেকে পাঠানো কি জায়েয?","4691"],
["যাকাত ও দান","মাইক দিয়ে রাস্তায় গাড়ি আটকে মসজিদ-মাদরাসার চাঁদা তোলা জায়েয কি?","4692"],
["লেনদেন","টেইলার পর্দাবিরোধী পোশাক বানালে কি গুনাহ হবে?","4693"],
["বিবিধ","ফেসবুক-ইউটিউবে আসা মেয়েদের বিজ্ঞাপন দেখতে হলে করণীয় কী?","4694"],
["বিবিধ","পুরুষ শিক্ষকের কাছে মহিলারা ক্লাস বা শিক্ষা অর্জন করতে পারবে কি?","4695"],
["পরিবার","বাবা-মা চাকরি চাইলে ব্যবসা বা কৃষি করা কি জায়েয?","4696"],
["লেনদেন","বিধর্মীদের ধর্মীয় অনুষ্ঠানে দোকান দেওয়া বা ভাড়া দেওয়া বৈধ কি?","4697"],
["লেনদেন","এককালীন পেমেন্টে ফেরতহীন স্বাস্থ্যবীমা কি শরীআতসম্মত?","4698"],
["বিবিধ","দায়িত্বশীলদের পাপাচার বা সহকর্মীর গাফিলতি জানালে কি গীবত হবে?","4699"],
["বিবিধ","খেলা দেখা কি হারাম? ভর্তি পরীক্ষার জন্য খেলার খবর পড়া যাবে কি?","4700"],
["লেনদেন","অনলাইন ট্রাভেল এজেন্সিতে রিচার্জ করে বুকিং কমিশন নেওয়া হালাল কি?","4701"],
["লেনদেন","ধান লাগানোর আগে কম দামে অগ্রিম ধান কেনা কি সূদী কারবার?","4702"],
["লেনদেন","হারাম উপার্জনকারীর হাদিয়া বা দাওয়াত গ্রহণের বিধান কী?","4703"],
["লেনদেন","ভেরিফায়েড সোশ্যাল মিডিয়া অ্যাকাউন্ট তৈরি করে বিক্রির আয় হালাল কি?","4704"],
["লেনদেন","ফ্রি-ফায়ার, পাবজি খেলা ও টুর্নামেন্টে উপার্জন বা গ্রাফিক্স কাজের বিধান কী?","4705"],
["পরিবার","সন্তানকে আলেম বানাতে ৪-৫ বছর বয়স থেকে কীভাবে শুরু করব?","4706"],
["পরিবার","পড়াশোনা শেষ না করলে বাবা-মা কষ্ট পেলে কি গুনাহ হবে?","4707"],
["উত্তরাধিকার","পিতার মৃত্যুতে নাতি-নাতনি দাদার সম্পত্তি পায় না—এর হিকমত কী?","4708"],
["বিবিধ","স্ত্রীর বান্ধবীর বাবা-মাকে ‘আব্বু-আম্মু’ বলা যাবে কি?","4709"],
["পরিবার","প্রবাসে থাকায় স্ত্রীর হক্ব নষ্ট হলে করণীয় কী?","4710"],
["পরিবার","প্রবাসী স্বামী সবটাই শ্বশুরবাড়িতে ব্যয় করলে স্ত্রীর করণীয় কী?","4711"],
["পরিবার","অসুস্থ শ্বশুরের ইস্তিঞ্জা পরিষ্কার করতে বাধ্য পুত্রবধূর বিধান কী?","4712"],
["বিবিধ","সন্তান গর্ভে আসার খবর অন্যকে জানানো শরীআতসম্মত কি?","4713"],
["পরিবার","অভিভাবক ছাড়া বিয়ে করা নারীর বিয়ের হুকুম কী?","4714"],
["বিবিধ","নারীর চুল কাটা বা ছাড়ার নিয়ম কী?","4715"],
["বিবিধ","লুজ ফিটিং রঙিন পোশাকে কি পর্দা আদায় হবে?","4716"],
["বিদআত ও রসম","আকীকার গোশত বণ্টন না করে দাওয়াত দিয়ে অনুষ্ঠান করা কি ঠিক?","4717"],
["আক্বীদা","বিপদ থেকে মুক্তির আমল ও দু‘আ কী কী?","4718"],
["আক্বীদা","কসম করে পাপ ত্যাগের পর আবার করলে তওবা কীভাবে কবুল হবে?","4719"],
["আক্বীদা","জ্ঞান বৃদ্ধির কোনো উপায় বা দু‘আ আছে কি?","4720"],
["আক্বীদা","‘মাকামে মাহমূদ’ কি স্থান নাকি মর্যাদা?","4721"],
["লেনদেন","ব্যবহারহীন ডেবিট কার্ড রাখলে কি গুনাহ হবে?","4722"],
["বিবিধ","এভারেস্টের মতো ঝুঁকিপূর্ণ জায়গা জয় করতে গিয়ে মারা গেলে কি আত্মহত্যা?","4723"],
["যাকাত ও দান","করযে হাসানা কাদের দেওয়া উচিত?","4724"],
["আক্বীদা","প্রবাসে মারা গেলে লাশ আসতে দেরি হলে কবরের সওয়াল-জওয়াব কখন শুরু?","1976"],
["যাকাত ও দান","বিদআতী প্রতিষ্ঠানে দান করা যাবে কি?","1977"],
["হাদীছ","খাদীজা (রা.)-এর কবরের জবাব আল্লাহ নিজে দিয়েছেন—ঘটনাটি কি সত্য?","1978"],
["বিবিধ","ছোটবেলার ছবি ঘরে অ্যালবামে লুকিয়ে রাখা যাবে কি?","1979"],
["বিবিধ","নওমুসলিমের জন্য খাতনা করা কি জরুরী?","1980"],
["ছালাত","মসজিদের প্রাচীরের ভিতরে আলেমকে দাফন করলে সে মসজিদে ছালাত হবে কি?","1981"],
["আক্বীদা","পশু-পাখি মারা গেলে বালা-মুছীবত কেটে যায়—কথাটি কি সঠিক?","1982"],
["বিদআত ও রসম","ফরযের পর আয়াতুল কুরসী পড়ে বুকে ফুঁক দেওয়া শরীআতসম্মত কি?","1983"],
["পবিত্রতা","ওযূর পর ছালাতে দাঁড়ালে সাদাস্রাব হলে করণীয় কী?","1984"],
["ছালাত","সুস্থ অবস্থায় বসে নফল ছালাত আদায় করা কি সঠিক?","1985"],
["ছালাত","কাযা ছালাতের পরেও কি আয়াতুল কুরসী পড়া যাবে?","1986"],
["ছালাত","জামাআতে শেষ বৈঠকে সালাম না ফিরিয়ে চলে গেলে কীভাবে পূর্ণ করবে?","1987"],
["ছালাত","ফরয ছালাত চলাকালীন সুন্নাত পড়া যাবে কি?","1988"],
["হাদীছ","জুমআয় প্রথম আগমনকারী মুয়াযযিন কি বেতনভুক্ত হওয়ায় ছওয়াব পাবে না?","1989"],
["ছালাত","একটি না দুটি সিজদা হয়েছে সন্দেহ হলে করণীয় কী?","1990"],
["ছালাত","ইমাম একটি সিজদা ভুলে সাহু সিজদা ছাড়া সালাম ফিরালে করণীয় কী?","1991"],
["ছালাত","রঙিন জায়নামাযে ছালাত আদায় করা যাবে কি?","1992"],
["ছালাত","প্রাণীর ছবিযুক্ত পোশাক পরে ছালাত আদায় করা যাবে কি?","1993"],
["ছালাত","রাসূল (ﷺ)-এর উপর কি তাহাজ্জুদ ফরয ছিল?","1994"],
["ছালাত","বিতর ছালাত ছুটে গেলে কি কাযা করা যাবে?","1995"],
["ছালাত","বাবা সঠিক পদ্ধতিতে ছালাত না পড়লে সন্তানের করণীয় কী?","1996"],
["ছালাত","পর্দা লঙ্ঘনকারী ইমামের পিছনে ছালাত আদায়ের বিধান কী?","1997"],
["ছালাত","শেষ বৈঠকে তাশাহহুদ পড়ার পর ভুলে দাঁড়িয়ে গেলে করণীয় কী?","1998"],
["ছালাত","মহিলারা পর্দা দিয়ে মসজিদের একাংশে তারাবীহ পড়তে পারবে কি?","1999"],
["ছালাত","তাহাজ্জুদ ছালাতের সঠিক সময় কখন?","2000"],
["বিবিধ","মৃত্যুর সংবাদ মাইকিং করে জানানো যাবে কি?","2001"],
["যাকাত ও দান","ঋণগ্রস্ত বাবাকে ফসলের উশর দেওয়া যাবে কি?","2002"],
["পরিবার","পিতা মারা গেলে ও চাচারা থাকলে মায়ের দ্বিতীয় স্বামী মেয়ের অলী হতে পারে কি?","2003"],
["বিদআত ও রসম","ছবি, ভিডিও, গান ও মিশ্র আপ্যায়নের বিয়েতে দাওয়াত খাওয়া যাবে কি?","2004"],
["চিকিৎসা","বিয়ের আগে ছেলে-মেয়ের রক্ত পরীক্ষা করা কি বৈধ?","2005"],
["বিদআত ও রসম","মেয়ে দেখতে গিয়ে তাকে টাকা দেওয়া বৈধ কি?","2006"],
["পরিবার","ব্যভিচারে গর্ভবতী নারীকে সেই পুরুষ বিয়ে করলে বিয়ে ও সন্তানের হুকুম কী?","2007"],
["পরিবার","পিতার অনুমতি ছাড়া হওয়া বিয়ে পরে মেনে নিলে কি বৈধ?","2008"],
["পরিবার","ছোট বোনের দুধ মায়ের সাথে দেখা করা যাবে কি?","2009"],
["পরিবার","আসবাবপত্র কিনে দিয়ে কি মোহরানা পরিশোধ হবে?","2010"],
["পরিবার","শ্যালিকা বিয়ে হারাম হলেও মাহরাম নয় কেন?","2011"],
["পরিবার","মনে মনে তালাক দিলে কি স্ত্রী তালাক হবে?","2012"],
["লেনদেন","পান চাষাবাদ ও ব্যবসা করা হালাল কি?","2013"],
["বিবিধ","অল্প বয়সে চুল সাদা হলে কালো কলপ লাগানো যাবে কি?","2014"],
["লেনদেন","গর্ভের সন্তান নষ্টের ঔষধ বিক্রি করা জায়েয কি?","2015"],
["লেনদেন","মসজিদের টাকা চুরি করলে করণীয় কী?","2016"],
["লেনদেন","কোম্পানির কালীপূজার বোনাস গ্রহণ করা যাবে কি?","2017"],
["বিবিধ","ক্লাসে বাধ্যতামূলক ছবি আঁকতে হলে ছাত্র-ছাত্রীদের করণীয় কী?","2018"],
["বিবিধ","পরীক্ষার হলে অন্যের খাতা দেখে লেখা সম্পর্কে ইসলাম কী বলে?","2019"],
["লেনদেন","ভবিষ্যতের জন্য সেভিংস অ্যাকাউন্টে টাকা জমা করা যাবে কি?","2021"],
["বিবিধ","এনআইডি-র জন্য নারীদের কপালের চুল ও কান বের করতে হলে করণীয় কী?","2020"],
["লেনদেন","ব্যবসার মালের জন্য সূদি ব্যাংক ঋণ ছাড়া উপায় না থাকলে করণীয় কী?","2022"],
["লেনদেন","ছেলে-মেয়ের আলাদা ব্যবস্থায় গার্মেন্টসে কাজ করা যাবে কি?","2023"],
["বিবিধ","মৃত ব্যক্তির ভিডিও বা অডিও লেকচার শোনা যাবে কি?","2024"],
["হাদীছ","বরই পাতার রস খেলে এলার্জি ভালো হয়—নবী (ﷺ)-এর কথা কি সঠিক?","2025"],
["আক্বীদা","ঈমান আনলেই যদি জান্নাত, তবে আমলের প্রয়োজন কী?","390"],
["আক্বীদা","মুতআ বিবাহকে হালাল মনে করলে কি মুসলিম থাকবে?","391"],
["আক্বীদা","গণক ও জ্যোতিষীদের বই পড়া জায়েয কি?","392"],
["আক্বীদা","মিরাজের রাতে নবী (ﷺ) কি আল্লাহকে স্বচক্ষে দেখেছিলেন?","393"],
["ছালাত","মসজিদের এরিয়ায় কবর থাকলে ছালাত শুদ্ধ হবে কি?","394"],
["আক্বীদা","রাশিচক্রের মাধ্যমে ভবিষ্যৎ জানা যায়—এর কোনো প্রভাব আছে কি?","395"],
["আক্বীদা","যারা তাক্বদীর অস্বীকার করে তাদের বিধান কী?","396"],
["ছালাত","ইমাম আমীন বলার পরও ফাতিহা শেষ না হলে মুক্তাদী কী করবে?","397"],
["ছালাত","একাকী জাহরী ছালাতে সশব্দে কিরাআত না পড়লে ছালাত হবে কি?","398"],
["ছালাত","সফরে কছর কি ফরয? ইচ্ছাকৃত না করলে গুনাহ হবে কি?","399"],
["ছালাত","অসুস্থ ব্যক্তি বাড়িতে ছালাত জমা ও কছর করতে পারবে কি?","400"],
["ছালাত","পা ভাঁজ করে বসতে না পারলে কীভাবে ছালাত আদায় করবে? চেয়ারে বসা যাবে?","401"],
["ছালাত","ঈদের ছালাতের আগে বক্তব্য দেওয়া যাবে কি?","402"],
["ছালাত","একই ইমাম ঈদের জামাআতে একাধিকবার ইমামতি করতে পারে কি?","404"],
["ছালাত","মহিলারা পৃথকভাবে ঈদের জামাআত করতে পারবে কি?","405"],
["বিবিধ","ছোট শিশু মারা গেলে কি গোসল করাতে হবে?","407"],
["যাকাত ও দান","গোপনে দান করার বিশেষ ফযীলত আছে কি?","408"],
["যাকাত ও দান","শিশু ও পাগলের সম্পদে কি যাকাত ওয়াজিব?","409"],
["যাকাত ও দান","যাকাতের টাকা দিয়ে মসজিদ নির্মাণে সহযোগিতা করা যাবে কি?","410"],
["ছিয়াম","রামাযানের কাযার আগে শাওয়ালের ছয় ছিয়াম রাখা যাবে কি?","411"],
["ছিয়াম","ই‘তিকাফে বসার সময় শুরু হয় কখন?","412"],
["ছিয়াম","সফরে ছিয়াম রাখা ভালো নাকি ছেড়ে দেওয়া?","413"],
["হজ্জ","কৃষিনির্ভর পাঁচ বিঘা জমির মালিকের জন্য কি হজ্জ আবশ্যক?","414"],
["হাদীছ","হজ্জ-উমরায় অভাব দূর ও পাপ মাফ হয়—বক্তব্যটি কি হাদীছসম্মত?","415"],
["পরিবার","বিবাহের জন্য মেয়ের কোন কোন অঙ্গ দেখা বৈধ?","416"],
["পরিবার","জোর করে মেয়েকে বিয়ে দিতে চাইলে শরীআতের বিধান কী?","417"],
["পরিবার","দেখা-সাক্ষাতের আগে তালাক দিলে স্ত্রী কি মোহর পাবে?","418"],
["পরিবার","স্বামী দ্বিতীয় বিয়ে করলে প্রথম স্ত্রীর তালাক চাওয়া বৈধ কি?","419"],
["পরিবার","তালাকের পর স্বামী মারা গেলে স্ত্রীর ইদ্দত ও ওয়ারিছ হওয়ার বিধান কী?","420"],
["পরিবার","ইদ্দত পালনকারী নারীকে বিয়ের প্রস্তাব দেওয়া যায় কি?","421"],
["পরিবার","স্ত্রী খেয়াল-খুশিমতো চললে স্বামী কি তালাক দিতে পারে?","422"],
["পরিবার","চাপে পড়ে বিয়ে করলে বিয়ে কি জায়েয? তালাক কীভাবে দেব?","423"],
["লেনদেন","নকল সার্টিফিকেট বানিয়ে চাকরি নেওয়া যাবে কি?","424"],
["বিবিধ","পুরোনো কবরস্থানে মাটি ভরাট করে আবার দাফন করা যাবে কি?","425"],
["উত্তরাধিকার","বাবার জমি বিক্রি করে বিদেশ যাওয়া ভাইয়ের কাছে অন্যদের দাবির বিধান কী?","426"],
["যাকাত ও দান","ব্যাংকের সূদের টাকা মাদরাসায় দান করা যাবে কি?","427"],
["লেনদেন","হারাম মাল দিয়ে মসজিদ বানানো জায়েয কি?","428"],
["লেনদেন","চুক্তি ছাড়া ঋণ পরিশোধে অতিরিক্ত কিছু দিলে তা কি সূদ?","429"],
["বিবিধ","শ্বশুর-শাশুড়িকে আব্বা-আম্মা বলে ডাকা যাবে কি?","430"],
["বিবিধ","এশার পর ঘুমানোর হাদীছ থাকলে রাত জেগে পড়াশোনা কি নিষেধ?","431"],
["বিবিধ","ঈদের দিনে কবর যিয়ারত করা যাবে কি?","432"],
["বিবিধ","‘হাজী’ না বললে মন খারাপ—ছালাত আদায়কারীকে ‘মুছল্লী’ বলা যাবে কি?","433"],
["পরিবার","কতদূর সফরে নারীর মাহরাম প্রয়োজন?","434"],
["লেনদেন","প্রতিষ্ঠানের হিসাবরক্ষক হিসেবে চাকরি করলে কি পাপ হবে?","435"],
["লেনদেন","পান চাষ করে জীবিকা নির্বাহ করা কি হালাল?","436"],
["লেনদেন","ট্যাক্স ফাঁকি দিয়ে বিদেশ থেকে মোবাইল এনে বিক্রি হালাল কি?","437"],
["পরিবার","ছেলের স্ত্রীর সাথে ব্যভিচারে লিপ্ত ব্যক্তি ও নারীর বিধান কী?","438"],
["উত্তরাধিকার","তালাকপ্রাপ্তা মা মারা গেলে আগের স্বামীর সন্তানরা কি মীরাছ পাবে?","439"],
["উত্তরাধিকার","শুধু দুই মেয়ে থাকলে সব সম্পদ মেয়েদের নামে লিখে দেওয়া যাবে কি?","440"],
["আক্বীদা","দু‘আ করলে ফেরেশতারা দু‘আকারীর জন্য দু‘আ করেন—ছহীহ হাদীছ আছে কি?","441"]
].map(x=>[x[0],x[1],AI+x[2]]);

const FATWA_PARTS=[
 {category:"আত-তাহরীক · নতুন প্রবন্ধ",src:"fatwa-catalog-part-07.js",count:31},
 {category:"আত-তাহরীক · নতুন প্রশ্নোত্তর",src:"fatwa-catalog-part-08.js",count:39},
 {category:"আল-ইতিছাম · নতুন প্রবন্ধ",src:"fatwa-catalog-part-09.js",count:24},
 {category:"আল-ইতিছাম · নতুন প্রশ্নোত্তর",src:"fatwa-catalog-part-10.js",count:50},
 {category:"মাসিক আল-ইখলাছ · প্রবন্ধ · অংশ 1",src:"fatwa-catalog-part-37.js",count:908},
 {category:"মাসিক আল-ইখলাছ · প্রবন্ধ · অংশ 2",src:"fatwa-catalog-part-43.js",count:123},
 {category:"মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 1",src:"fatwa-catalog-part-36.js",count:454},
 {category:"মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 2",src:"fatwa-catalog-part-42.js",count:447},
 {category:"মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 3",src:"fatwa-catalog-part-48.js",count:426},
 {category:"মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 4",src:"fatwa-catalog-part-52.js",count:448},
 {category:"মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 5",src:"fatwa-catalog-part-55.js",count:468},
 {category:"মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 6",src:"fatwa-catalog-part-58.js",count:444},
 {category:"মাসিক আল-ইখলাছ · প্রশ্নোত্তর · অংশ 7",src:"fatwa-catalog-part-61.js",count:322},
 {category:"আত-তাহরীক · অংশ 1",src:"fatwa-catalog-part-32.js",count:386},
 {category:"আত-তাহরীক · অংশ 2",src:"fatwa-catalog-part-38.js",count:396},
 {category:"আত-তাহরীক · অংশ 3",src:"fatwa-catalog-part-44.js",count:401},
 {category:"আত-তাহরীক · অংশ 4",src:"fatwa-catalog-part-49.js",count:430},
 {category:"আত-তাহরীক · অংশ 5",src:"fatwa-catalog-part-53.js",count:432},
 {category:"আত-তাহরীক · অংশ 6",src:"fatwa-catalog-part-56.js",count:430},
 {category:"আত-তাহরীক · অংশ 7",src:"fatwa-catalog-part-59.js",count:465},
 {category:"আত-তাহরীক · অংশ 8",src:"fatwa-catalog-part-62.js",count:477},
 {category:"আত-তাহরীক · অংশ 9",src:"fatwa-catalog-part-64.js",count:431},
 {category:"আত-তাহরীক · অংশ 10",src:"fatwa-catalog-part-66.js",count:419},
 {category:"আত-তাহরীক · অংশ 11",src:"fatwa-catalog-part-68.js",count:481},
 {category:"আত-তাহরীক · অংশ 12",src:"fatwa-catalog-part-69.js",count:508},
 {category:"আত-তাহরীক · অংশ 13",src:"fatwa-catalog-part-70.js",count:518},
 {category:"আত-তাহরীক · অংশ 14",src:"fatwa-catalog-part-71.js",count:497},
 {category:"আত-তাহরীক · অংশ 15",src:"fatwa-catalog-part-72.js",count:444},
 {category:"আত-তাহরীক · অংশ 16",src:"fatwa-catalog-part-73.js",count:456},
 {category:"আত-তাহরীক · অংশ 17",src:"fatwa-catalog-part-74.js",count:469},
 {category:"আত-তাহরীক · অংশ 18",src:"fatwa-catalog-part-75.js",count:356},
 {category:"আল-ইতিছাম · অংশ 1",src:"fatwa-catalog-part-33.js",count:419},
 {category:"আল-ইতিছাম · অংশ 2",src:"fatwa-catalog-part-39.js",count:443},
 {category:"আল-ইতিছাম · অংশ 3",src:"fatwa-catalog-part-45.js",count:454},
 {category:"আল-ইতিছাম · অংশ 4",src:"fatwa-catalog-part-50.js",count:527},
 {category:"আল-ইতিছাম · অংশ 5",src:"fatwa-catalog-part-54.js",count:523},
 {category:"আল-ইতিছাম · অংশ 6",src:"fatwa-catalog-part-57.js",count:444},
 {category:"আল-ইতিছাম · অংশ 7",src:"fatwa-catalog-part-60.js",count:511},
 {category:"আল-ইতিছাম · অংশ 8",src:"fatwa-catalog-part-63.js",count:567},
 {category:"আল-ইতিছাম · অংশ 9",src:"fatwa-catalog-part-65.js",count:513},
 {category:"আল-ইতিছাম · অংশ 10",src:"fatwa-catalog-part-67.js",count:240},
 {category:"আত-তাহরীক · প্রবন্ধ · অংশ 1",src:"fatwa-catalog-part-34.js",count:868},
 {category:"আত-তাহরীক · প্রবন্ধ · অংশ 2",src:"fatwa-catalog-part-40.js",count:964},
 {category:"আত-তাহরীক · প্রবন্ধ · অংশ 3",src:"fatwa-catalog-part-46.js",count:1030},
 {category:"আত-তাহরীক · প্রবন্ধ · অংশ 4",src:"fatwa-catalog-part-51.js",count:737},
 {category:"আল-ইতিছাম · প্রবন্ধ · অংশ 1",src:"fatwa-catalog-part-35.js",count:963},
 {category:"আল-ইতিছাম · প্রবন্ধ · অংশ 2",src:"fatwa-catalog-part-41.js",count:1036},
 {category:"আল-ইতিছাম · প্রবন্ধ · অংশ 3",src:"fatwa-catalog-part-47.js",count:253},
 {category:"আল-ইতিছাম · অতিরিক্ত প্রশ্নোত্তর",src:"fatwa-catalog-part-04.js",count:143},
 {category:"Islamic Authors · নতুন লেখা",src:"questions-catalog-part-03.js",count:11},
 {category:"From Muslims · নতুন লেখা",src:"questions-catalog-part-04.js",count:5},
 {category:"Insight Zone · নতুন লেখা",src:"questions-catalog-part-05.js",count:2},
 {category:"Response to Anti-Islam",src:"questions-catalog-part-00.js",count:327},
 {category:"From Muslims · প্রশ্নোত্তর",src:"questions-catalog-part-01.js",count:227},
 {category:"From Muslims · প্রবন্ধ",src:"questions-catalog-part-02.js",count:357},
 {category:"আত-তাহরীক · সূচি 1",src:"fatwa-catalog-part-24.js",count:800},
 {category:"আত-তাহরীক · সূচি 2",src:"fatwa-catalog-part-25.js",count:800},
 {category:"আত-তাহরীক · সূচি 3",src:"fatwa-catalog-part-26.js",count:800},
 {category:"আত-তাহরীক · সূচি 4",src:"fatwa-catalog-part-27.js",count:35},
 {category:"আল-ইতিছাম · সূচি 1",src:"fatwa-catalog-part-28.js",count:313},
 {category:"Response to Anti-Islam · সূচি 1",src:"fatwa-catalog-part-29.js",count:3},
 {category:"Islamic Authors · নতুন লেখা · সূচি 1",src:"fatwa-catalog-part-30.js",count:32},
 {category:"Insight Zone · নতুন লেখা · সূচি 1",src:"fatwa-catalog-part-31.js",count:18}
];
/* One list of questions now: the 929 rows that used to sit behind questions.html
   are the last six sources in FATWA_PARTS, and this is the only library the site
   builds. */
setupLibrary({id:"f",deep:PAGE==="fatwa",rows:FT,manifest:PAGE==="fatwa"?FATWA_PARTS:[],partsKey:"DAWAH_FATWAS_PARTS",label:"পূর্ণ সূচি",loadingText:"প্রশ্নোত্তর ও প্রবন্ধের সূচি লোড হচ্ছে…"});

/* ===== প্রশ্ন পাঠানো =====
   ফর্মে একটিই বোতাম: "প্রশ্ন পাঠান"। নাম, যোগাযোগ (ইমেইল অথবা ফোন — যেকোনো একটি), ধর্মীয় পরিচয় ও প্রশ্ন আবশ্যক।
   ১) ASK_ACTION দিলে প্রশ্ন সেই ঠিকানায় (এখন FormSubmit) সরাসরি জমা হয়।
   ২) সাইট Netlify-তে থাকলে Netlify Forms-এ (`question` ফর্ম) জমা হয়।
   ৩) সরাসরি জমা না হলে (বা জমার কোনো পথ না থাকলে) তখনই WhatsApp ও Messenger-এর বোতাম দেখা দেয়; প্রশ্নটি লেখা অবস্থায় চ্যাট খোলে।
   WhatsApp/Messenger-এ ভিজিটর Send চাপলে তবেই প্রশ্ন পৌঁছায়। */
{const btn=$("askbtn"),wa=$("askwa"),aq=$("aq"),msg=$("askm"),how=$("askhow"),form=$("ask-form");
 if(btn&&aq&&msg){
  const field=id=>($(id)?.value||"").trim();
  /* Netlify Forms শুধু Netlify-তে চলে; GitHub Pages বা নিজস্ব ডোমেইনে সরাসরি জমার জন্য ASK_ACTION লাগে */
  const netlifyHost=/(^|\.)netlify\.app$/i.test(location.hostname);
  const directPossible=Boolean(ASK_ACTION)||netlifyHost;
  /* স্প্যাম ঠেকাতে লুকানো ফাঁদ; দ্রুত পূরণ করা বা autofill ব্যবহার করা
     প্রকৃত পাঠকের প্রশ্ন কেবল সময়ের ভিত্তিতে বাতিল করা হয় না। */
  const looksAutomated=()=>{const trap=$("ab");return !!(trap&&trap.value.trim().length>0)};

/* প্রশ্নের দ্বিতীয় পথ: একই প্রশ্ন Worker-এর D1 ডেটাবেজেও জমা হয়, যাতে অ্যাডমিন
   প্যানেল থেকে উত্তর দিয়ে অনুমোদন করলে সেটি সাইটে দেখা যায়। ইমেইল পাঠানো ব্যর্থ হলেও
   প্রশ্নটি ডেটাবেজে থাকে; ডেটাবেজে জমা না হলেও ইমেইল যায় — একটির ব্যর্থতায় অন্যটি নষ্ট হয় না। */
const ASK_DB="https://dawahx-assistant.www-mdrazu55555.workers.dev/questions";
const askDbSave=async data=>{
 try{
  const ctl=typeof AbortController==="function"?new AbortController():null,timer=ctl?setTimeout(()=>ctl.abort(),12000):0;
  try{
   const r=await (typeof window!=="undefined"&&window.fetch?window.fetch:fetch)(ASK_DB,{method:"POST",mode:"cors",credentials:"omit",cache:"no-store",keepalive:true,
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({name:data.name,contact:data.contact,topic:data.topic,religion:data.religion,question:data.question,website:""}),
    signal:ctl?ctl.signal:undefined});
   if(!r.ok)return false;
   const j=await r.json().catch(()=>null);
   return Boolean(j&&j.saved===true);
  }finally{if(timer)clearTimeout(timer)}
 }catch(e){return false}
};
  if(!directPossible&&how)how.textContent="«প্রশ্ন পাঠান» চাপলে WhatsApp ও Messenger-এর বোতাম আসবে; যেকোনো একটিতে আপনার প্রশ্ন লেখা অবস্থায় চ্যাট খুলবে, সেখানে Send চাপলেই প্রশ্নটি আমাদের কাছে পৌঁছাবে।";

  const copyText=async text=>{
   try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true}}catch(e){}
   let ta;try{ta=document.createElement("textarea");ta.value=text;ta.setAttribute("readonly","");ta.style.cssText="position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";document.body.appendChild(ta);ta.select();ta.setSelectionRange(0,text.length);return !!document.execCommand("copy")}catch(e){return false}finally{ta?.remove()}};
  /* লিংকে খুব লম্বা লেখা দেওয়া যায় না; পাঠক চাইলে পুরো প্রশ্ন কপি করে Paste করতে পারেন */
  const clip=text=>text.length>700?text.slice(0,700)+"…":text;
  const CHAT={
   whatsapp:{name:"WhatsApp",cls:"ask-whatsapp",url:text=>LINKS.whatsapp+"?text="+encodeURIComponent(clip(text))},
   messenger:{name:"Messenger",cls:"ask-messenger",url:text=>MESSENGER+"?text="+encodeURIComponent(clip(text))}
  };

  /* সরাসরি জমা না হলে দেখানো হয়: WhatsApp ও Messenger — দুটি বোতাম (প্রশ্ন লেখা অবস্থায় চ্যাট খোলে) এবং "পুরো প্রশ্ন কপি" */
  const chatOptions=(text,lead)=>{
   const p=document.createElement("span");
   p.textContent=lead+"নিচের WhatsApp বা Messenger বোতামে চাপুন — সেখানে Send চাপলেই প্রশ্নটি পৌঁছাবে। বার্তা ফাঁকা বা অসম্পূর্ণ দেখালে পুরো প্রশ্ন কপি করে Paste করুন।";
   const actions=Object.assign(document.createElement("span"),{className:"ask-actions"});
   for(const kind of ["whatsapp","messenger"]){const app=CHAT[kind];
    actions.append(Object.assign(document.createElement("a"),{href:app.url(text),target:"_blank",rel:"noopener noreferrer",className:app.cls,textContent:app.name+"-এ পাঠান ↗"}))}
   const again=Object.assign(document.createElement("button"),{type:"button",className:"ask-copy",textContent:"পুরো প্রশ্ন কপি করুন"});
   again.addEventListener("click",async()=>{again.textContent=(await copyText(text))?"কপি হয়েছে ✓":"কপি করা যায়নি"});
   actions.append(again);
   msg.replaceChildren(p,actions);
  };

  /* ফর্ম যাচাই করে বার্তা তৈরি করে; সমস্যা থাকলে null */
  /* কোনো ঘরে সমস্যা থাকলে বার্তা দেখিয়ে সেই ঘরে নিয়ে যায়; ঘরটি ঠিক করা শুরু করলে বার্তা মুছে যায় */
  const warn=(el,text)=>{msg.textContent=text;if(el){msg.dataset.for=el.id;el.setAttribute("aria-invalid","true");el.focus()}return null};
  for(const id of ["an","ac","ar","aq"]){const el=$(id);if(el)for(const ev of ["input","change"])el.addEventListener(ev,()=>{el.removeAttribute("aria-invalid");if(msg.dataset.for===id){msg.textContent="";delete msg.dataset.for}})}
  const EMAIL_RE=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  /* ফোন নম্বর: বাংলা বা ইংরেজি অঙ্ক, শুরুতে + চলতে পারে, মাঝের ফাঁকা/হাইফেন/বন্ধনী বাদ দিয়ে ৮–১৫ অঙ্ক; ঠিক থাকলে ইংরেজি অঙ্কে ফেরত দেয় */
  const phoneOf=v=>{const d=v.replace(/[০-৯]/g,ch=>String(ch.charCodeAt(0)-0x09e6)).replace(/[\s().-]/g,"");return /^\+?\d{8,15}$/.test(d)?d:""};
  const compose=()=>{
   const q=aq.value.trim(),nameEl=$("an"),conEl=$("ac"),rel=$("ar");
   delete msg.dataset.for;
   /* আবশ্যক ঘর (ফর্মের ক্রমে): নাম → ইমেইল অথবা ফোন → ধর্মীয় পরিচয় → প্রশ্ন (পুরনো HTML-এ কোনো ঘর না থাকলে সেই শর্ত খাটে না) */
   if(nameEl&&field("an").length<2)return warn(nameEl,"অনুগ্রহ করে আপনার নাম লিখুন।");
   let contact=field("ac");
   if(conEl){
    if(!contact)return warn(conEl,"অনুগ্রহ করে আপনার ইমেইল অথবা ফোন নম্বর দিন (যেকোনো একটি)।");
    if(!EMAIL_RE.test(contact)){const ph=phoneOf(contact);if(!ph)return warn(conEl,"ইমেইল ঠিকানা বা ফোন নম্বরটি ঠিক নেই — আবার দেখে লিখুন।");contact=ph}}
   if(rel&&!rel.value)return warn(rel,"অনুগ্রহ করে আপনার ধর্মীয় পরিচয় বেছে নিন।");
   if(q.length<5)return warn(aq,"অনুগ্রহ করে আপনার প্রশ্ন লিখুন।");
   if(field("abot")){msg.textContent="ফর্মটি পাঠানো হয়নি। অনুগ্রহ করে পাতা রিফ্রেশ করে আবার চেষ্টা করুন।";return null} /* honeypot: বট হলে কিছু পাঠানো হয় না */
   const data={name:field("an"),contact,topic:field("at"),religion:field("ar"),question:q};
   const lines=["আসসালামু আলাইকুম। DAWAH X ওয়েবসাইট থেকে একটি প্রশ্ন:","বিষয়: "+data.topic];
   if(data.religion)lines.push("ধর্মীয় পরিচয়: "+data.religion);
   if(data.name)lines.push("নাম: "+data.name);
   if(data.contact)lines.push("যোগাযোগ: "+data.contact);
   lines.push("","প্রশ্ন: "+q);
   return {data,text:lines.join("\n")};
  };

  /* খসড়া: পাঠক মিলে-যাওয়া লেখা পড়তে গিয়ে ফিরে এলে ফর্মে লেখা যেন না হারায় (শুধু এই ট্যাবে, sessionStorage) */
  const DRAFT="dawahx-ask-draft",draftIds=["an","ac","at","ar","aq"];
  const saveDraft=()=>{try{const d={};for(const id of draftIds){const el=$(id);if(el)d[id]=el.value}sessionStorage.setItem(DRAFT,JSON.stringify(d))}catch(e){}};
  try{const d=JSON.parse(sessionStorage.getItem(DRAFT)||"null");if(d)for(const id of draftIds){const el=$(id);if(el&&typeof d[id]==="string"){el.value=d[id];if(el.value!==d[id]&&el.options)el.selectedIndex=0}}}catch(e){}
  for(const id of draftIds)$(id)?.addEventListener("input",saveDraft);
  /* A question the assistant could not answer arrives here already written:
     `?q=` fills the box, `?topic=` picks one of the published subjects. The values
     come from the address but are only ever assigned to a field — capped, trimmed,
     and never turned into markup — and a draft the reader was already typing wins,
     so nothing typed is overwritten. */
  try{
   const ASK_P=new URLSearchParams(location.search),carried=(ASK_P.get("q")||"").trim().slice(0,4000),carriedTopic=(ASK_P.get("topic")||"").trim();
   if(carried&&!aq.value.trim()){
    aq.value=carried;
    const carry=$("askcarried");if(carry)carry.hidden=false;
    saveDraft();
    // the subject is optional decoration: a page without that <select> (or an
    // older field) must still receive the question
    const at=$("at");if(at&&carriedTopic&&at.options)for(const opt of at.options){if(opt.value===carriedTopic||opt.text===carriedTopic){at.value=opt.value;break}}
    if(typeof aq.scrollIntoView==="function")aq.scrollIntoView({block:"center"})
   }
  }catch(e){}

  /* প্রশ্ন লেখার সময়ই সাইটে থাকা মিলে-যাওয়া লেখা ও ভিডিও দেখানো (SUGGEST) — লেখা নতুন ট্যাবে খোলে, ভিডিও এই পাতাতেই চলে */
  const sug=$("asksug");let sugSeq=0,sugTimer=0,sugFor=null;
  const showSuggestions=async()=>{if(!sug)return;const q=aq.value.trim();if(q===sugFor)return;sugFor=q;const my=++sugSeq;
   const clear=()=>{sug.hidden=true;sug.replaceChildren()};
   if(q.length<6){clear();return}
   const r=await SUGGEST.find(q);if(my!==sugSeq)return;
   if(!r){clear();return}
   const draw=videos=>{if(!r.texts.length&&!videos.length){clear();return}
   const vids=videos.map(v=>`<button type="button" class="ask-vid" data-video-id="${escAttr(v.id)}" data-video-title="${escAttr(v.title)}" aria-label="${escAttr(v.title)} — ভিডিওটি এই পেজে চালান"><span class="ask-vid-thumb"><img alt="" loading="lazy" decoding="async" height="180" src="https://i.ytimg.com/vi/${escAttr(v.id)}/mqdefault.jpg" width="320"><i aria-hidden="true"></i></span><span class="ask-vid-info"><small>ভিডিও${v.channel?" · "+escHTML(v.channel):""}</small><b>${escHTML(v.title)}</b><em>এখানেই দেখুন ›</em></span></button>`).join("");
   const texts=r.texts.map(x=>`<a class="qcard qcard-own" href="read.html?k=${x.k}&from=${x.side}" target="_blank" rel="noopener"><small>${escHTML(!x.cat?(x.side==="f"?"ফতোয়া":"প্রশ্নোত্তর"):x.side==="f"&&!x.cat.includes("প্রবন্ধ")?"ফতোয়া · "+x.cat:x.cat)}</small><b>${escHTML(x.title)}</b><span>এখানেই পড়ুন ›</span></a>`).join("");
   sug.innerHTML=`<p class="ask-sug-head"><b>আপনার প্রশ্নের সাথে মিল আছে — এগুলো সাইটেই আছে</b><span>পাঠানোর আগে একবার দেখে নিন; উত্তর পেয়ে গেলে অপেক্ষা করতে হবে না। না পেলে নিচের বোতামে প্রশ্নটি পাঠিয়ে দিন।</span></p>${vids?`<div class="ask-sug-videos">${vids}</div>`:""}${texts?`<div class="ask-sug-list">${texts}</div>`:""}`;
   sug.hidden=false};
   draw([]);const videos=await r.videos;if(my===sugSeq&&videos.length)draw(videos)};
  if(sug){aq.addEventListener("input",()=>{clearTimeout(sugTimer);sugTimer=setTimeout(showSuggestions,600)});if(aq.value.trim().length>=6)showSuggestions()}

  /* পুরনো (ক্যাশে থাকা) ask.html-এ WhatsApp বোতাম থাকলে সেটিও কাজ করে; নতুন পাতায় বোতামটি নেই */
  if(wa)wa.addEventListener("click",()=>{const m=compose();if(m){chatOptions(m.text,"");try{window.open(CHAT.whatsapp.url(m.text),"_blank","noopener")}catch(e){}}});

  /* The fields now live in a real <form> (ask.html), so Enter submits and the
     browser's own keyboard/reporting behaviour applies. The send still runs here:
     the form's submit is the ONE handler, and it never navigates. */
  const send=async()=>{
   const m=compose();if(!m)return;
   if(looksAutomated()){const trap=$("ab");if(trap)trap.value="";msg.textContent="ফর্মটি পাঠানো হয়নি। অনুগ্রহ করে পাতা রিফ্রেশ করে আবার চেষ্টা করুন।";return}
   const {data,text}=m;
   if(!directPossible){chatOptions(text,"");return}
   btn.disabled=true;msg.textContent="পাঠানো হচ্ছে...";
   /* সাইট প্রথম বার প্রশ্ন পাঠালে FormSubmit ওই ইনবক্সে «Activate Form» লিংক পাঠায়; সেটি
      ক্লিক না করা পর্যন্ত প্রশ্ন success:"false" নিয়ে ফিরে আসে। সেই একটি অবস্থাতেই নিচে
      স্পষ্ট বার্তা দেখানো হয় — ফর্ম নষ্ট নয়, শুধু একবারের অনুমতি বাকি। */
   let needsActivation=false,providerDown=false;
   /* তিনটি অবস্থা আলাদা করে বলা হয়, কারণ পাঠকের জন্য তিনটির অর্থ আলাদা:
      জমা+ইমেইল ঠিক · জমা কিন্তু ইমেইলের সেবা ভাঙা/অনুমতি বাকি · কোথাও জমা হয়নি। */
   const emailFault=()=>needsActivation?"ইমেইলের সেবাটি একবারের অনুমতি (Activation) পায়নি":providerDown?"ইমেইলের সেবাটি এখন নিজেই সমস্যায় (৫০০) আছে":"ইমেইলের সেবা সাড়া দেয়নি";
   try{
    /* দুই পথ একসাথে: ডেটাবেজ (অ্যাডমিন প্যানেল থেকে উত্তর দেওয়ার জন্য) এবং ইমেইল।
       একটির ব্যর্থতা অন্যটিকে আটকায় না, আর কোনোটিই সফল না হলে পাঠককে স্পষ্ট বলা হয়। */
    const dbEmail=EMAIL_RE.test(data.contact)?data.contact:"";
    const [stored,ok]=await Promise.all([
     ASK_DB?askDbSave(data):Promise.resolve(false),
     (async()=>{
      try{
       if(ASK_ACTION){
        /* FormSubmit: ফাঁকা ঘর বাদ; _subject = ইমেইলের শিরোনাম; _captcha:"false" = কোনো reCAPTCHA নয়; _template:"table" = ইমেইলে ঘরগুলো ছকে;
           যোগাযোগের ঘরে ইমেইল থাকলে email ও _replyto হিসেবেও যায় (তখন ইমেইলে Reply চাপলেই উত্তর দেওয়া যায়)।
           উত্তরে success "true" না এলে (যেমন ফর্ম এখনো সক্রিয় করা হয়নি) জমা হয়নি ধরা হয়, যাতে প্রশ্ন নীরবে হারিয়ে না যায় */
        const out={};for(const k in data)if(data[k])out[k]=data[k];
        out._subject="DAWAH X — নতুন প্রশ্ন ("+data.topic+")";out._captcha="false";out._template="table";out._honey="";
        if(dbEmail){out.email=dbEmail;out._replyto=dbEmail}
        const ctl=typeof AbortController==="function"?new AbortController():null,timer=ctl?setTimeout(()=>ctl.abort(),20000):0;
        /* window.fetch-ই ব্যবহার করা হয়: টেস্ট ও কোনো embedder চাইলে এটি বদলে দিতে পারে */
        try{const r=await (typeof window!=="undefined"&&window.fetch?window.fetch:fetch)(ASK_ACTION,{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify(out),signal:ctl?ctl.signal:undefined});
         let j=null;try{j=await r.json()}catch(e){}
         if(/formsubmit\.co/i.test(ASK_ACTION)&&j&&/activ/i.test(String(j.message||"")))needsActivation=true;
         /* providerDown: FormSubmit নিজেই ৫xx/৪২৯ দিলে বা তার JSON পড়া না গেলে — সেবাটি
            সাময়িকভাবে ভাঙা (২০২৬-১২-০৯-এ এমনই ৫০০ এসেছিল)। needsActivation: শুধু অনুমতি
            বাকি। দুটো আলাদা অবস্থা, তাই পাঠককেও আলাদা করে বলা হয়। */
         if(!j&&(r.status>=500||r.status===429||r.status===408))providerDown=true;
         return r.ok&&(/formsubmit\.co/i.test(ASK_ACTION)?Boolean(j)&&String(j.success)==="true":!(j&&typeof j==="object"&&"success" in j&&String(j.success)!=="true"))}
        finally{clearTimeout(timer)}}
       const body=new URLSearchParams({"form-name":"question",...data,"bot-field":""});
       const r=await fetch("__forms.html",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:body.toString()});
       return r.ok&&/netlify/i.test(r.headers.get("server")||"") /* Netlify ছাড়া অন্য হোস্টে ফর্ম জমা হয় না */
      }catch(e){return false}
     })()
    ]);
    if(!stored&&!ok)throw new Error("not delivered");
    /* ডেটাবেজে জমা হলে প্রশ্নটি অ্যাডমিন প্যানেলে অপেক্ষমাণ থাকে: উত্তর দিয়ে অনুমোদন
       করলেই সেটি ওয়েবসাইটে দেখা যাবে — তাই এটিই পাঠককে জানানো সবচেয়ে দরকারি তথ্য। */
    msg.textContent=stored
     ?((needsActivation||providerDown)
       ?"প্রশ্নটি জমা হয়েছে এবং অ্যাডমিন প্যানেলে অপেক্ষমাণ আছে — অ্যাডমিন প্যানেল থেকে উত্তর দেওয়া যাবে। "+emailFault()+", তাই ইমেইলে কপিটি আসেনি; সেটি ঠিক হলে পরের প্রশ্নগুলো ইমেইলেও যাবে। উত্তর দিয়ে অনুমোদন করা হলে তা এই পাতার নিচে প্রকাশিত হবে।"
       :"প্রশ্নটি জমা হয়েছে। উত্তর দিয়ে অনুমোদন করা হলে তা এই পাতার নিচে প্রকাশিত হবে; প্রযোজ্য হলে আপনার দেওয়া ইমেইল বা ফোনে জানানো হবে।")
     :((needsActivation||providerDown)
       ?"প্রশ্নটি ডেটাবেজেও জমা হয়নি, আর "+emailFault()+" — তাই এই মুহূর্তে প্রশ্নটি পৌঁছায়নি। নিচের WhatsApp বা Messenger বোতামে একবার পাঠিয়ে দিন; প্রশ্নটি লেখা অবস্থায় চ্যাট খুলবে, শুধু Send চাপুন।"
       :"প্রশ্নটি জমা হয়েছে। উত্তর দেওয়া হলে আপনার দেওয়া ইমেইল বা ফোনে জানানোর চেষ্টা করা হবে; নির্দিষ্ট সময় বা নিশ্চয়তা নেই।");
    aq.value="";saveDraft();showSuggestions();
   }catch(e){
    chatOptions(text,(needsActivation||providerDown)
     ?"প্রশ্নটি ডেটাবেজেও জমা হয়নি, আর "+emailFault()+"। নিচের একটি বোতামে প্রশ্নটি পাঠিয়ে দিন — লেখা অবস্থায় চ্যাট খুলবে। "
     :"সরাসরি জমা হয়েছে কি না নিশ্চিত করা যায়নি। আবার পাঠালে একই প্রশ্ন দুবার পৌঁছাতে পারে। ");
   }
   btn.disabled=false;
  };
  if(form){form.addEventListener("submit",event=>{event.preventDefault();send()})}
  else btn.addEventListener("click",send);
 }}

/* ---- পড়ার জায়গা মনে রাখা (read.html): ফিরে এলে «যেখানে ছিলেন সেখানে যান» বোতাম ----
   যা ব্রাউজারেই থাকে (localStorage), কোনো সার্ভারে যায় না; ৩০ দিন পরে নিজেই বাতিল */
(()=>{
 const body=$("read-body");if(!body)return;
 const KEY="dawahx-readpos",id=(location.search||"").replace(/^\?/,"");
 if(!/^(k|v)=/.test(id))return;
 let timer=0;
 const savePos=()=>{try{localStorage.setItem(KEY,JSON.stringify({id:location.search,y:Math.round(scrollY),t:Date.now()}))}catch(e){}};
 addEventListener("scroll",()=>{clearTimeout(timer);timer=setTimeout(savePos,700)},{passive:true});
 addEventListener("pagehide",savePos);                       /* ট্যাব বন্ধ/বেরিয়ে গেলেও জায়গা থাকে */
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden")savePos()});
 let got=null;try{got=JSON.parse(localStorage.getItem(KEY)||"null")}catch(e){}
 if(!got||got.id!==location.search||!(got.y>700)||!(Date.now()-got.t<1000*60*60*24*30))return;
 const bar=document.createElement("button");
 bar.type="button";bar.className="read-pos";bar.textContent="যেখানে ছিলেন সেখানে যান ↓";
 bar.addEventListener("click",()=>{try{scrollTo({top:got.y,behavior:"smooth"})}catch(e){scrollTo(0,got.y)}bar.remove()});
 body.parentNode.insertBefore(bar,body);
})();

/* ---- পড়ার সরঞ্জাম (read.html): লেখার আকার, সংরক্ষিত লেখা, প্রিন্ট ----
   সংরক্ষিত লেখার তালিকা ব্রাউজারেই (localStorage) থাকে — কোনো সার্ভারে যায় না */
const readTools=$("read-tools");
if(readTools){
 const article=$("read"),SAVED_KEY="dawahx-saved",SCALE_KEY="dawahx-read-scale";
 const question=()=>new URLSearchParams(location.search);
 const savedList=()=>{try{const a=JSON.parse(localStorage.getItem(SAVED_KEY)||"[]");return Array.isArray(a)?a:[]}catch(e){return[]}};
 const storeList=a=>{try{localStorage.setItem(SAVED_KEY,JSON.stringify(a.slice(0,200)));return true}catch(e){return false}};
 const curKey=()=>question().get("k")||"";
 // Keep only the saved records, not entire multi-article buckets. CacheStorage
 // can be denied or evicted, so bookmarking is never advertised as a guarantee.
 let pinQueue=Promise.resolve();
 const pinSaved=(list,changed,adding)=>{
  pinQueue=pinQueue.catch(()=>{}).then(async()=>{
   if(!window.caches||typeof Response!=="function")throw Error("cache unavailable");
   const cache=await window.caches.open("dawahx-saved-texts-v1"),wanted=new Set(list.map(x=>x.k).filter(k=>/^[0-9a-f]{14}$/.test(k)));
   const bucket=textBucket(changed),target=new URL("texts/"+bucket+".json",location.href).href;
   let entries={};const old=await cache.match(target);if(old)entries=await old.json();
   if(!entries||typeof entries!=="object"||Array.isArray(entries))entries={};
   if(adding){const response=await fetch(target);if(!response.ok)throw Error("text unavailable");const full=await response.json();if(!full[changed])throw Error("missing text");entries[changed]=full[changed]}
   for(const key of Object.keys(entries))if(!wanted.has(key)||textBucket(key)!==bucket)delete entries[key];
   if(Object.keys(entries).length)await cache.put(target,new Response(JSON.stringify(entries),{headers:{"Content-Type":"application/json; charset=utf-8"}}));else await cache.delete(target);
   // Saving the 201st item evicts an old bookmark; remove orphaned cache keys.
   for(const req of await cache.keys()){if(req.url===target)continue;const res=await cache.match(req);if(!res)continue;const data=await res.json();for(const k of Object.keys(data))if(!wanted.has(k))delete data[k];
    if(!Object.keys(data).length)await cache.delete(req);else await cache.put(req,new Response(JSON.stringify(data),{headers:{"Content-Type":"application/json; charset=utf-8"}}));}
  });return pinQueue;
 };
 const countEl=$("read-saved-count");
 const paintCount=()=>{if(countEl)countEl.textContent=formatCount(savedList().length)};
 /* লেখার আকার: A− / A+ (ব্রাউজারে মনে থাকে) */
 const applyScale=v=>{
  const s=Math.min(1.4,Math.max(.85,Math.round(v*100)/100));
  if(article)article.style.setProperty("--read-scale",String(s));
  try{localStorage.setItem(SCALE_KEY,String(s))}catch(e){}
  const dn=$("read-font-down"),up=$("read-font-up");
  if(dn)dn.disabled=s<=.86;if(up)up.disabled=s>=1.39;
  return s;
 };
 const scaleOf=()=>parseFloat((article&&article.style.getPropertyValue("--read-scale"))||"1")||1;
 let saved_scale=1;try{saved_scale=parseFloat(localStorage.getItem(SCALE_KEY)||"1")||1}catch(e){}
 applyScale(saved_scale);
 const dnBtn=$("read-font-down"),upBtn=$("read-font-up");
 if(dnBtn)dnBtn.addEventListener("click",()=>applyScale(scaleOf()-.1));
 if(upBtn)upBtn.addEventListener("click",()=>applyScale(scaleOf()+.1));
 // Reader preferences stay on this device. A fixed allowlist prevents arbitrary CSS values.
 const spacing=$("read-line"),focus=$("read-focus"),copy=$("read-copy-text"),copyStatus=$("read-copy-status");
 if(spacing){let saved="1.95";try{saved=localStorage.getItem("dawahx-read-line")||saved}catch(e){}if(!["1.75","1.95","2.25"].includes(saved))saved="1.95";
  const applyLine=v=>{if(!["1.75","1.95","2.25"].includes(v))return;article.style.setProperty("--read-line",v);spacing.value=v;try{localStorage.setItem("dawahx-read-line",v)}catch(e){}};
  applyLine(saved);spacing.addEventListener("change",()=>applyLine(spacing.value));}
 if(focus){const setFocus=on=>{document.body.classList.toggle("read-focus",on);focus.setAttribute("aria-pressed",String(on));focus.textContent=on?"পড়ার মোড বন্ধ করুন":"পড়ার মোড"};
  focus.addEventListener("click",()=>setFocus(!document.body.classList.contains("read-focus")));document.addEventListener("keydown",e=>{if(e.key==="Escape"&&document.body.classList.contains("read-focus")){setFocus(false);focus.focus()}});}
 if(copy)copy.addEventListener("click",async()=>{const body=$("read-body");if(body?.dataset.loaded!=="true"){if(copyStatus)copyStatus.textContent="লেখা এখনও লোড হয়নি।";return}const text=body.innerText||body.textContent||"";let ok=false;
  try{await navigator.clipboard.writeText(text);ok=true}catch(e){try{const ta=document.createElement("textarea");try{ta.value=text;ta.setAttribute("readonly","");ta.style.cssText="position:fixed;top:0;left:0;width:1px;height:1px;opacity:0";document.body.appendChild(ta);ta.select();ok=document.execCommand("copy")}finally{ta.remove();copy.focus()}}catch(e2){}}
  if(copyStatus)copyStatus.textContent=ok?"লেখা কপি হয়েছে।":"কপি করা যায়নি; লেখা নির্বাচন করে কপি করুন।";});

 /* সংরক্ষণ: বোতাম চাপলে লেখাটি পড়ার তালিকায় যোগ হয় বা বাদ যায় */
 const saveBtn=$("read-save"),saveLabel=$("read-save-label");
 const canSave=/^[0-9a-f]{14}$/.test(curKey());
 if(saveBtn)saveBtn.disabled=!canSave||$("read-body")?.dataset.loaded!=="true";
 const paintSave=()=>{
  const on=canSave&&savedList().some(x=>x.k===curKey());
  if(saveBtn)saveBtn.setAttribute("aria-pressed",on?"true":"false");
  if(saveLabel)saveLabel.textContent=on?"তালিকায় আছে":"সংরক্ষণ করুন";
 };
 if(saveBtn)saveBtn.addEventListener("click",()=>{
  if(!canSave||$("read-body")?.dataset.loaded!=="true")return;
  const k=curKey();let list=savedList();
  const adding=!list.some(x=>x.k===k);
  if(!adding)list=list.filter(x=>x.k!==k);
  else{
   const title=(($("read-title")&&$("read-title").textContent)||"").trim(),cat=(($("read-cat")&&$("read-cat").textContent)||"").trim();
   if(!title||title.indexOf("লোড হচ্ছে")>=0)return;
   list.unshift({k,t:title,c:cat,d:new Date().toISOString().slice(0,10),f:question().get("from")==="f"?"f":"q"});
  }
  if(!storeList(list)){if(saveLabel)saveLabel.textContent="সংরক্ষণ করা যায়নি";return}
  paintSave();paintCount();
  pinSaved(list.slice(0,200),k,adding).catch(()=>{if(adding&&saveLabel&&savedList().some(x=>x.k===k))saveLabel.textContent="তালিকায় আছে · অফলাইন কপি রাখা যায়নি"});
 });
 const printBtn=$("read-print");
 if(printBtn)printBtn.addEventListener("click",()=>window.print());
 paintCount();paintSave();
}

/* ===== সাইট জুড়ে সার্চ (⌘K / Ctrl+K, হেডারের খোঁজা বোতাম, অথবা "/") =====
   শিরোনামের সূচি (search/titles.json + search/tNN.json) দিয়ে সঙ্গে সঙ্গে ফল দেখানো হয়;
   পূর্ণ লেখার ভেতরে খুঁজতে "সব ফলাফল দেখুন" — সেটি প্রশ্নোত্তর পাতার নিজের সার্চে নিয়ে যায় (?s=শব্দ)। */
/* One list of questions, so both sides of the search report the same section. */
const DXP_SIDE={q:"ইসলামিক প্রশ্নোত্তর",f:"ইসলামিক প্রশ্নোত্তর"};
const DXP_HINTS=["নামাজ","রোজা","তাকদীর","যাকাত","হিজাব","জুমা","কুরআন","তাওহীদ","কুরবানি","দো‘আ"];
const DXP={
 dlg:null,input:null,body:null,count:null,all:null,items:[],active:-1,timer:0,seq:0,
 /* প্রশ্নের শব্দগুলো → প্রতি শব্দের খোঁজার রূপগুলো (ভাঁজ করা রূপ; বাদ পড়া সাধারণ শব্দ ও শুধু সংখ্যা বাদ) */
 terms(q){const out=[],seen=new Set();
  for(const t of searchTokens(q)){if(/^\d+$/.test(t)||seen.has(t))continue;seen.add(t);
   const forms=[];for(const alt of searchAlts(t)){if(DEEP.stop.has(alt)||ASK_SKIP.has(alt))continue;if(forms.indexOf(alt)<0)forms.push(alt)}
   if(forms.length)out.push(forms);if(out.length>=5)break}
  return out},
 /* প্রতিটি শব্দ কোন কোন শিরোনামে আছে → শব্দের বিরলতা দিয়ে ওজন; প্রায় সব শব্দ থাকা শিরোনামই ধরা হয় */
 async find(q){
  if(!(await SUGGEST.init()))return {kind:"error"}; /* DEEP.stop/meta এখানেই তৈরি হয়, তাই আগে ডাকা হয় */
  const groups=this.terms(q);
  if(!groups.length)return {kind:"none"};
  const N=SUGGEST.tm.n||DEEP.meta.n,nt=SUGGEST.tm.shards,sets=[];
  await Promise.all(groups.map(async forms=>{const set=new Set();
   for(const a of forms){const sh=await SUGGEST.tshard(searchShard(a,nt));
    for(const tok in sh)if(tok.startsWith(a))for(const id of DEEP.ids(sh[tok]))set.add(id)}
   sets.push(set)}));
  if(sets.some(s=>!s.size))return {kind:"none"};
  const weights=sets.map(s=>Math.min(4,Math.max(.7,Math.log(N/(1+s.size))))),W=weights.reduce((a,b)=>a+b,0),score=new Map();
  sets.forEach((s,i)=>{for(const id of s)score.set(id,(score.get(id)||0)+weights[i])});
  const pass=[...score].filter(x=>x[1]>=W*.62).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);
  const top=pass.slice(0,10),rows=[];
  await Promise.all(top.map(([id],i)=>{
   /* ছোট শিরোনাম আগে: একই মিল থাকলে সংক্ষিপ্ত, বিষয়-নির্দেশক শিরোনাম বেশি কাজে লাগে */
   const k=DEEP.keys.slice(keyAt(id),keyAt(id)+14);
   return SUGGEST.rel(k).then(r=>{if(r&&r[0])rows.push({k,side:SUGGEST.side(id),title:toLatinDigits(r[0]).replace(/^\s*প্রশ্ন\s*[:ঃ]?\s*(\([^)]{0,14}\))?\s*[:ঃ]?\s*/,""),cat:r[1]||"",len:[...r[0]].length,rank:i})}).catch(()=>{})}));
  rows.sort((a,b)=>a.rank-b.rank||a.len-b.len);
  const out=[],seenT=new Set();
  for(const r of rows){const f=foldBn(r.title);if(!r.title||seenT.has(f))continue;seenT.add(f);out.push(r);if(out.length>=7)break}
  return {kind:out.length?"ok":"none",rows:out,total:pass.length};
 },
 /* ---- ছোট উপস্থিতি: হেডারে বোতাম + সার্চের জানালা ---- */
 /* লেখার সংখ্যা stats.json থেকে (না পেলে পুরোনো হিসাবটি) */
 /* লেখার সংখ্যা stats.json থেকে। সংখ্যাটি না আসা পর্যন্ত কিছুই লেখা হয় না —
    আগে «২০,০০৫» দেখিয়ে পরে ২৪,২০৭-এ বদলে যেত, যা পাঠককে ভুল সংখ্যা দেখাত। */
 total(){return this.n||0},
 countText(){const n=this.total();return n>0?formatCount(n)+"টি লেখার শিরোনাম":"লেখার শিরোনাম"},
 /* সাম্প্রতিক খোঁজাগুলো (সর্বোচ্চ ৫টি) ব্রাউজারে জমা থাকে */
 recent(){try{const a=JSON.parse(localStorage.getItem("dawahx-recent")||"[]");return Array.isArray(a)?a.slice(0,5).filter(x=>typeof x==="string"&&x.trim()):[]}catch(e){return[]}},
 keepRecent(q){const t=String(q||"").trim();if(t.length<2)return;
  try{const a=this.recent().filter(x=>x!==t);a.unshift(t);localStorage.setItem("dawahx-recent",JSON.stringify(a.slice(0,5)))}catch(e){}},
 build(){
  if(this.dlg)return;
  fetch("stats.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(s=>{
   if(!s||!(s.texts>0)||s.texts===this.n)return;
   this.n=s.texts;
   /* জানালাটি যদি খোলা থাকে আর লেখা খালি থাকে, ওই একটি লাইনই আবার আঁকা হয় —
      যাতে চোখের সামনে সংখ্যা বদলে না যায় (আগে ২০,০০৫ → ২৪,২০৭ হতো)। */
   if(this.dlg&&this.dlg.open&&this.input&&!this.input.value.trim())this.idle();
  }).catch(()=>{});
  const dlg=document.createElement("dialog");
  dlg.className="dxp";dlg.id="dxp";dlg.setAttribute("aria-label","সাইটে খুঁজুন");
  dlg.innerHTML='<div class="dxp-box"><div class="dxp-head">'
   +'<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" fill="none" r="7" stroke="currentColor" stroke-width="2"></circle><path d="m20.2 20.2-3.7-3.7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"></path></svg>'
   +'<input aria-label="সাইটে খুঁজুন" autocomplete="off" enterkeyhint="search" id="dxp-q" placeholder="লেখা খুঁজুন — নামাজ, তাকদীর, হিজাব…" type="search"/>'
   +'<button aria-label="সার্চ বন্ধ করুন" class="dxp-close" type="button">×</button></div>'
   +'<div class="dxp-body" id="dxp-body"></div>'
   +'<div class="dxp-foot"><span aria-live="polite" class="dxp-count" id="dxp-count"></span><a class="dxp-all" href="fatwa.html" id="dxp-all">সব ফলাফল দেখুন ›</a></div></div>';
  document.body.appendChild(dlg);
  this.dlg=dlg;this.input=dlg.querySelector("#dxp-q");this.body=dlg.querySelector("#dxp-body");
  this.count=dlg.querySelector("#dxp-count");this.all=dlg.querySelector("#dxp-all");
  dlg.querySelector(".dxp-close").addEventListener("click",()=>this.close());
  dlg.addEventListener("click",e=>{if(e.target===dlg)this.close()});
  dlg.addEventListener("close",()=>{clearTimeout(this.timer);document.body.classList.remove("dxp-open");this.input.value="";this.render("",null);this.active=-1});
  this.input.addEventListener("input",()=>{clearTimeout(this.timer);const q=this.input.value;this.timer=setTimeout(()=>this.run(q),200)});
  this.input.addEventListener("keydown",e=>{
   const list=this.items;
   if(e.key==="ArrowDown"||e.key==="ArrowUp"){if(!list.length)return;e.preventDefault();
    this.active=e.key==="ArrowDown"?Math.min(list.length-1,this.active+1):Math.max(0,this.active-1);this.paintActive();return}
   if(e.key==="Enter"){e.preventDefault();const go=list[this.active]||list[0];if(go)location.href=go.href;return}
   if(e.key==="Escape"){e.preventDefault();this.close()}
  });
 },
 mount(){
  /* দুই জায়গায় বোতাম: ছোট পর্দায় হেডারের ডানে (মেনু তখন লুকানো, তাই জায়গা আছে),
     বড় পর্দায় হেডার ভরে থাকে বলে উপরের ঘড়ির-বারের ডান প্রান্তে — কোনোটিই লেআউট টানে না */
  const make=(id,cls)=>{
   const btn=document.createElement("button");
   btn.type="button";btn.id=id;btn.className="dxp-trigger "+cls;
   btn.setAttribute("aria-label","সাইটে খুঁজুন");btn.setAttribute("aria-keyshortcuts","Control+K Meta+K");btn.title="সাইটে খুঁজুন (Ctrl+K)";
   btn.innerHTML='<svg aria-hidden="true" class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" fill="none" r="7" stroke="currentColor" stroke-width="2"></circle><path d="m20.2 20.2-3.7-3.7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"></path></svg>';
   btn.addEventListener("click",()=>this.open());
   return btn;
  };
  /* «সাইটে খুঁজুন» belongs with the site's own navigation, so it now sits in the
     header on every width. It used to be appended to the Bangladesh-time bar on
     wide screens (and only there), which put a site-wide control inside a
     clock, made the two bars disagree about where search lives, and left the
     header without one on the pages whose clock bar is compact. One header
     slot, one button, same place on every page. */
  const acts=document.querySelector("header.top .acts");
  if(acts&&!document.getElementById("dxp-open"))acts.insertBefore(make("dxp-open","dxp-trigger-in"),acts.querySelector("#burger"));
  document.addEventListener("keydown",e=>{
   const tag=(e.target&&e.target.tagName||"").toLowerCase(),typing=tag==="input"||tag==="textarea"||tag==="select"||e.target.isContentEditable;
   if((e.key==="k"||e.key==="K")&&(e.metaKey||e.ctrlKey)&&!e.altKey){e.preventDefault();this.dlg&&this.dlg.open?this.close():this.open();return}
   if(e.key==="/"&&!typing&&!e.ctrlKey&&!e.metaKey&&!e.altKey){const d=this.dlg;if(d&&d.open)return;e.preventDefault();this.open()}
  });
 },
 open(){
  this.build();
  if(this.dlg.open)return;
  this.active=-1;
  if(typeof this.dlg.showModal==="function")this.dlg.showModal();else this.dlg.setAttribute("open","");
  document.body.classList.add("dxp-open");
  this.render("",null);
  const self=this;setTimeout(()=>{self.input&&self.input.focus()},30);
 },
 close(){
  const d=this.dlg;if(!d)return;
  clearTimeout(this.timer);
  if(typeof d.close==="function"&&d.open)d.close();else{d.removeAttribute("open");this.input.value="";this.render("",null)}
  document.body.classList.remove("dxp-open");
 },
 run(q){
  const term=q.trim(),mine=++this.seq;
  if(term.length<2){this.render(term,null);return}
  this.render(term,{kind:"loading"});
  this.find(term).then(res=>{
   if(mine!==this.seq)return;
   if(res.kind==="ok")this.keepRecent(term);
   if(res.kind==="none")this.render(term,{kind:"none"});
   else if(res.kind==="error")this.render(term,{kind:"error"});
   else this.render(term,res);
  }).catch(()=>{if(mine===this.seq)this.render(term,{kind:"error"})});
 },
 /* খালি অবস্থা: সাম্প্রতিক খোঁজা ও জনপ্রিয় বিষয়।
    একই শব্দ দুই জায়গায় দেখানো হয় না — «জনপ্রিয় বিষয়» থেকে চাপা শব্দটি
    পরের বার «সাম্প্রতিক খোঁজা»-তে উঠে আসে, তাই তখন সেটি সেখান থেকেই বাদ যায়।
    লেখার সংখ্যা না জানা থাকলে সংখ্যা লেখা হয় না (আগে ভুল সংখ্যা দেখাত)। */
 idle(){
  const rec=this.recent();
  const seen=new Set(rec.map(t=>foldBn(t)));
  const popular=DXP_HINTS.filter(t=>!seen.has(foldBn(t)));
  const chip=(t,attr)=>'<button class="dxp-chip'+(attr==="data-recent"?" dxp-chip-recent":"")+'" type="button" '+attr+'="'+escAttr(t)+'">'+escHTML(t)+'</button>';
  this.body.innerHTML='<p class="dxp-note">যে বিষয়ে জানতে চান লিখুন — সাইটের '+this.countText()+' খোঁজা হয়।</p>'
   +(rec.length?'<p class="dxp-note dxp-note-sub">সাম্প্রতিক খোঁজা</p><div class="dxp-hints">'+rec.map(t=>chip(t,"data-recent")).join("")+'</div>':'')
   +(popular.length?'<p class="dxp-note'+(rec.length?' dxp-note-sub':'')+'">জনপ্রিয় বিষয়</p><div class="dxp-hints">'+popular.map(h=>chip(h,"data-hint")).join("")+'</div>':'');
  const pick=t=>{this.input.value=t;this.input.focus();this.run(t)};
  this.body.querySelectorAll("[data-hint]").forEach(b=>b.addEventListener("click",()=>pick(b.dataset.hint)));
  this.body.querySelectorAll("[data-recent]").forEach(b=>b.addEventListener("click",()=>pick(b.dataset.recent)));
 },

 /* ফল দেখানো: চিপ (শুরুতে), বার্তা, অথবা মিলে যাওয়া শিরোনামের তালিকা */
 render(q,res){
  if(!this.body)return;
  this.items=[];this.active=-1;
  const term=q.trim(),go=this.all;
  if(go)go.href="fatwa.html"+(term?"?s="+encodeURIComponent(term):"");
  if(go)go.hidden=!res||res.kind!=="ok";
  if(!res||(res.kind!=="loading"&&term.length<2)){
   this.count.textContent="";
   this.idle();
   return;
  }
  if(res.kind==="loading"){this.count.textContent="খোঁজা হচ্ছে…";this.body.innerHTML='<p class="dxp-note dxp-loading">“'+escHTML(term)+'” খোঁজা হচ্ছে…</p>';return}
  if(res.kind==="error"){this.count.textContent="";this.body.innerHTML='<p class="dxp-note">সার্চের তথ্য আনা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।</p>';return}
  if(res.kind!=="ok"){this.count.textContent="";try{ /* পরিসংখ্যান: কোন শব্দে কিছু পাওয়া যায়নি (একই শব্দে বারবার নয়) */
   this._missed=this._missed||new Set();
   if(!this._missed.has(term)){this._missed.add(term);window.dawahxTrack?.("search-none/"+encodeURIComponent(term).slice(0,60))}}catch(e){}
   this.body.innerHTML='<p class="dxp-note">শিরোনামে “'+escHTML(term)+'” পাওয়া যায়নি। <a class="dxp-all" href="fatwa.html?s='+encodeURIComponent(term)+'">লেখার ভেতরে খুঁজুন ›</a></p>';return}
  this.count.textContent="“"+toLatinDigits(term)+'” — '+formatCount(res.total)+"টি শিরোনামে মিলেছে";
  this.body.innerHTML=res.rows.map(r=>{
   const href="read.html?k="+escAttr(r.k)+"&from="+r.side+"&q="+encodeURIComponent(term);
   return '<a class="dxp-r" href="'+href+'"><span class="dxp-tag dxp-tag-'+r.side+'">'+(DXP_SIDE[r.side]||"লেখা")+'</span><b>'+escHTML(r.title)+'</b>'+(r.cat?'<small>'+escHTML(r.cat)+'</small>':'')+'</a>';
  }).join("");
  this.items=[...this.body.querySelectorAll("a.dxp-r")];
  this.items.forEach((a,i)=>{a.addEventListener("mouseenter",()=>{this.active=i;this.paintActive()})});
  this.paintActive();
 },
 paintActive(){
  this.items.forEach((a,i)=>a.classList.toggle("is-active",i===this.active));
  const cur=this.items[this.active];if(cur&&cur.scrollIntoView)cur.scrollIntoView({block:"nearest"});
 }
};
DXP.mount();

/* ---- কাগজে পড়া: রাতের মোড ↔ কাগজের মোড (পছন্দ ব্রাউজারে মনে থাকে) ---- */
const paperBtn=$("read-paper");
if(paperBtn){
 const paperOn=()=>document.documentElement.dataset.paper==="1";
 const paintPaper=on=>{paperBtn.setAttribute("aria-pressed",on?"true":"false");
  const l=$("read-paper-label"),ic=$("read-paper-icon");
  if(l)l.textContent=on?"রাতের মোডে ফিরুন":"কাগজে পড়ুন";
  if(ic)ic.textContent=on?"◑":"▤"};
 paintPaper(paperOn());
 paperBtn.addEventListener("click",()=>{
  const on=!paperOn();
  if(on)document.documentElement.dataset.paper="1";else delete document.documentElement.dataset.paper;
  try{if(on)localStorage.setItem("dawahx-read-paper","1");else localStorage.removeItem("dawahx-read-paper")}catch(e){}
  paintPaper(on);
 });
}

/* ---- পড়ার সহায়ক: ভাসমান সূচি + লেখার ভেতরে খোঁজা --------------------------
   두 가지 모두 이미 페이지에 있는 글에서만 만들어짐 — কোনো অনুরোধ নেই, কোনো
   বাইরের গ্রন্থাগার নেই। শিরোনামগুলো (h2/h3) থেকেই সূচি; মিল খোঁজা হাইলাইট করে
   এবং আগের/পরের মিলে যায়। ৪৪px-এর কম কোনো চাপার জায়গা নেই। */
{

 const aids=()=>{
  var readBody=$("read-body"),readArticle=$("read");
  if(readBody.dataset.loaded!=="true")return;
  if(readArticle.dataset.aids==="on")return;
  const heads=[...readBody.querySelectorAll("h2,h3")].filter(h=>(h.textContent||"").trim().length>1);
  // --- ভাসমান সূচি (শুধু ৩ বা তার বেশি শিরোনাম থাকলে ---
  let toc=null;
  if(heads.length>=4){
   toc=document.createElement("nav");toc.className="read-toc";toc.setAttribute("aria-label","এই লেখার সূচি");
   const title=document.createElement("b");title.textContent="এই লেখায়";toc.append(title);
   heads.forEach((h,i)=>{
    if(!h.id)h.id="part-"+(i+1);
    const a=document.createElement("a");a.href="#"+h.id;a.textContent=(h.textContent||"").trim().slice(0,48);
    a.dataset.target=h.id;a.addEventListener("click",e=>{e.preventDefault();
     const calm=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
     h.scrollIntoView({block:"start",behavior:calm?"auto":"smooth"});
     try{history.replaceState(null,"","#"+h.id)}catch(_){}
    });
    toc.append(a);
   });
   document.body.append(toc);
   // যা পড়া হচ্ছে সেই সারিটি আলোকিত — IntersectionObserver, কোনো স্ক্রল-হিসাব নয়
   if(typeof IntersectionObserver==="function"){
    const links=[...toc.querySelectorAll("a")];
    const seen=new Map();
    const io=new IntersectionObserver(entries=>{
     for(const e of entries)seen.set(e.target.id,e.isIntersecting);
     // The last heading that has been passed is «where you are»; the first is
     // only a candidate once the reader is actually in the article.
     const here=[...heads].reverse().find(h=>seen.get(h.id));
     links.forEach(a=>a.classList.toggle("is-here",!!here&&a.dataset.target===here.id));
     toc.classList.toggle("is-on",!!here);
    },{rootMargin:"-20% 0px -60% 0px"});
    heads.forEach(h=>io.observe(h));
   }else{toc.classList.add("is-on")}
  }
  // --- লেখার ভেতরে খোঁজা ---
  const tools=document.createElement("div");tools.className="find-in-text";tools.setAttribute("role","search");
  const q=document.createElement("input");q.type="search";q.placeholder="এই লেখায় শব্দ খুঁজুন";
  q.setAttribute("aria-label","এই লেখায় শব্দ খুঁজুন");q.autocomplete="off";
  const cnt=document.createElement("span");cnt.className="find-count";cnt.setAttribute("aria-live","polite");
  const prev=document.createElement("button");prev.type="button";prev.className="tool-btn";prev.textContent="↑ আগের";
  const next=document.createElement("button");next.type="button";next.className="tool-btn";next.textContent="পরের ↓";
  const clear=document.createElement("button");clear.type="button";clear.className="tool-btn";clear.textContent="মুছুন";
  tools.append(q,cnt,prev,next,clear);
  const bar=readBody.previousElementSibling;
  if(bar&&bar.classList&&bar.classList.contains("read-progress"))bar.insertAdjacentElement("afterend",tools);
  else readBody.parentElement.insertBefore(tools,readBody);
  let hits=[],at=-1;
  // Marking splits text nodes; clearing puts the plain text back, so the next
  // search starts from the article as it was written.
  const clearMarks=()=>{for(const m of [...readBody.querySelectorAll("mark.hit")]){const parent=m.parentNode;
    if(parent)parent.replaceChild(document.createTextNode(m.textContent),m)}
   readBody.normalize();hits=[];at=-1;cnt.textContent=""};
  const highlight=(term)=>{
   clearMarks();
   const t=String(term||"").trim();
   if(t.length<2)return;
   const walker=document.createTreeWalker(readBody,NodeFilter.SHOW_TEXT),nodes=[];
   while(walker.nextNode())nodes.push(walker.currentNode);
   const low=t.toLowerCase();
   for(const node of nodes){
    if(hits.length>=400)break;
    const v=node.nodeValue||"",i=v.toLowerCase().indexOf(low);
    if(i<0)continue;
    const frag=document.createDocumentFragment();let last=0,from=i;
    while(from>=0&&hits.length<400){
     frag.append(document.createTextNode(v.slice(last,from)));
     const mk=document.createElement("mark");mk.className="hit";mk.textContent=v.slice(from,from+t.length);
     frag.append(mk);hits.push(mk);last=from+t.length;from=v.toLowerCase().indexOf(low,last);
    }
    frag.append(document.createTextNode(v.slice(last)));
    node.replaceWith(frag);
   }
   cnt.textContent=hits.length?formatCount(hits.length)+(hits.length>=400?"+":"")+" মিল":"মেলেনি";
   if(hits.length)go(0);
  };
  const go=(i)=>{if(!hits.length)return;
   hits.forEach(m=>m.classList.remove("is-now"));
   at=(i+hits.length)%hits.length;
   const m=hits[at];m.classList.add("is-now");
   const calm=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
   m.scrollIntoView({block:"center",behavior:calm?"auto":"smooth"});
   cnt.textContent=formatCount(at+1)+" / "+formatCount(hits.length);
  };
  let timer=0;
  q.addEventListener("input",()=>{clearTimeout(timer);timer=setTimeout(()=>highlight(q.value),220)});
  q.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();go(at+1)}});
  next.addEventListener("click",()=>go(at+1));
  prev.addEventListener("click",()=>go(at-1));
  clear.addEventListener("click",()=>{q.value="";clearMarks();q.focus()});
  readArticle.dataset.aids="on";
 };
 /* এই অংশটি এখন সব পাতায় চলে (নিচের ব্লকের আগেই ঘোষণা দরকার হয়), তাই লেখা
    না থাকা পাতায় কিছুই করে না — নইলে null দেখতে গিয়ে পাতা আটকে যেত।
    `if` দিয়ে মোড়া, কারণ এই ফাইলে ফেরত যাওয়ার অধিকার নেই। */
 if(readBody&&readArticle){
 if(typeof MutationObserver==="function")new MutationObserver(aids).observe(readBody,{childList:true,subtree:false});
 setTimeout(aids,300);setTimeout(aids,1300);
 }
}

/* ---- পড়ার সময় + শেষবারের জায়গা (লেখা লোড হওয়ার পর হিসাব হয়) ---- */
/* The reading-aids block above already uses these; without an earlier `var`
   they are still in the temporal dead zone and the whole file stops at the
   first reference («Cannot access 'readBody' before initialization»). */
var readBody=$("read-body"),readMeta=$("read-meta"),readArticle=$("read");
if(readBody&&readArticle){
 const POS_KEY="dawahx-pos";
 const posMap=()=>{try{const v=JSON.parse(localStorage.getItem(POS_KEY)||"{}");return v&&typeof v==="object"?v:{}}catch(e){return{}}};
 const storePos=o=>{try{localStorage.setItem(POS_KEY,JSON.stringify(o))}catch(e){}};
 const readKey=()=>{try{return new URLSearchParams(location.search).get("k")||""}catch(e){return""}};
 const RK=readKey();
 /* লেখার ভেতরে কতটা পড়া হয়েছে (০–১) */
 const frac=()=>{const r=readArticle.getBoundingClientRect();const total=Math.max(1,r.height-window.innerHeight);
  return Math.max(0,Math.min(1,(-r.top)/total))};
 let restored=false;
 const paintTime=()=>{
  if(!readMeta||readMeta.querySelector(".read-time"))return;
  const text=(readBody.innerText||"").trim();
  if(text.length<200)return;
  const mins=Math.max(1,Math.round(text.split(/\s+/).length/140));
  const dot=document.createElement("span");dot.setAttribute("aria-hidden","true");dot.textContent="·";
  const sp=document.createElement("span");sp.className="read-time";sp.textContent="≈ "+formatCount(mins)+" মিনিট";
  readMeta.append(dot,sp);
 };
 const offerResume=()=>{
  if(restored||!RK)return;
  const m=posMap(),e=m[RK];
  if(!e||typeof e.p!=="number"||e.p<8||Date.now()-(e.t||0)>1000*60*60*24*60)return;
  if(document.querySelector(".resume-bar"))return;
  restored=true;
  const bar=document.createElement("p");bar.className="resume-bar";
  const go=document.createElement("button");go.type="button";go.className="resume-go";
  go.textContent="আগেরবার যেখানে ছিলেন ("+formatCount(Math.round(e.p))+"%) — সেখানে যান ↓";
  go.addEventListener("click",()=>{
   const r=readArticle.getBoundingClientRect(),abs=r.top+window.scrollY,total=Math.max(1,r.height-window.innerHeight);
   const calm=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
   try{window.scrollTo({top:Math.max(0,abs+total*(e.p/100)-12),behavior:calm?"auto":"smooth"})}catch(_){window.scrollTo(0,Math.max(0,abs+total*(e.p/100)-12))}
   bar.remove();
  });
  const close=document.createElement("button");close.type="button";close.className="resume-close";
  close.setAttribute("aria-label","এই বার্তা সরান");close.textContent="×";
  close.addEventListener("click",()=>bar.remove());
  bar.append(go,close);
  const crumbs=readArticle.querySelector(".crumbs");
  if(crumbs)crumbs.insertAdjacentElement("afterend",bar);else readArticle.querySelector(".article-wrap")?.prepend(bar);
 };
 const afterPaint=()=>{paintTime();offerResume();offerDone()};
 if(typeof MutationObserver==="function")new MutationObserver(afterPaint).observe(readBody,{childList:true,subtree:false});
 setTimeout(afterPaint,260);setTimeout(afterPaint,1200);
 /* ---- পড়া শেষ হয়েছে — একবার গুনে রাখা হয়, যাতে সংখ্যাটি সৎ থাকে ----
    কেবল একটি সংখ্যা ব্রাউজারে জমা থাকে (কোন্ লেখা, কখন) — কোনো সার্ভারে যায় না।
    পুরোটা পড়ার পর লেখার নিচে ছোট করে «পড়া শেষ» লেখা ওয়েবপেজের মতো দেখানো হয়,
    কিন্তু কোনো ব্যাজ/পুরস্কার নেই: পাঠকের তথ্য সাজিয়ে রাখা এখানে উদ্দেশ্য নয়। */
 const DONE_KEY="dawahx-read-done";
 const doneMap=()=>{try{const v=JSON.parse(localStorage.getItem(DONE_KEY)||"{}");return v&&typeof v==="object"?v:{}}catch(e){return{}}};
 const markDone=()=>{
  if(!RK)return 0;
  const m=doneMap();if(m[RK])return 0;
  m[RK]=Date.now();
  const ks=Object.keys(m);if(ks.length>500)ks.sort((a,b)=>m[a]-m[b]).slice(0,ks.length-500).forEach(k=>delete m[k]);
  try{localStorage.setItem(DONE_KEY,JSON.stringify(m))}catch(e){return 0}
  return Object.keys(m).length;
 };
 const readDoneBox=$("read-done-count");
 const paintDoneCount=()=>{
  if(!readDoneBox)return;
  const n=Object.keys(doneMap()).length;
  readDoneBox.hidden=n<1;
  const out=readDoneBox.querySelector("[data-read-done-count]");
  if(out)out.textContent=formatCount(n);
 };
 const offerDone=()=>{
  if(!RK||readBody.dataset.loaded!=="true")return;
  if(document.querySelector(".read-done"))return;
  /* `innerText` is a rendered-layout property: it is undefined in a DOM without
     layout (a test harness, a background tab that has not painted). Reading it
     through a fallback keeps the reader usable instead of throwing inside a
     MutationObserver, where the exception is swallowed and nothing else on the
     page runs. */
  const shown=(readBody.innerText!==undefined?readBody.innerText:readBody.textContent)||"";
  if(shown.trim().length<400)return;
  const p=document.createElement("p");
  p.className="read-done";
  /* সংখ্যাটি «সংরক্ষিত» বারের পাশে দেখানো হয় — ছোট, সৎ, আর কোনো ব্যাজ নেই */
  p.textContent="এখানেই লেখাটি শেষ। পুরোটা পড়ার জন্য ধন্যবাদ।";
  const count=readDoneBox;
  const setCount=n=>{if(count){count.hidden=n<1;const out=count.querySelector("[data-read-done-count]");if(out)out.textContent=formatCount(n)}};
  const save=()=>{const n=markDone();if(n)setCount(n)};
  let timer=0;
  const near=()=>{
   const r=readArticle.getBoundingClientRect();
   if(r.bottom-window.innerHeight<120)save();
  };
  window.addEventListener("scroll",()=>{if(timer)return;timer=requestAnimationFrame(()=>{timer=0;near()})},{passive:true});
  p.setAttribute("aria-live","polite");
  readBody.append(p);
  setCount(Object.keys(doneMap()).length);
  near();
 };
 paintDoneCount();
 /* লেখার অবস্থান জমানো একটা ব্যাপার, প্রতিটি স্ক্রলড ফ্রেমে আরেকটা নয়।
    আগে প্রতি ফ্রেমেই inText + localStorage পড়া-লেখা হতো — পড়ার সময় স্ক্রল আটকে যাওয়ার
    সবচেয়ে বড় কারণ এটাই ছিল। এখন স্ক্রল শুধু «শেষবার কখন দেখেছি» লিখে রাখে, আর হিসাবটা
    থামার ৪০০ms পরে হয় (টাইমার স্ক্রলের ভেতরে কোনো কাজ করে না)। */
 const saveNow=()=>{
  const text=readBody.innerText||readBody.textContent||'';
  if(!RK||text.trim().length<200)return;
  const p=Math.round(frac()*100);
  if(p<4||p>98)return;
  const m=posMap();m[RK]={p,t:Date.now()};
  const ks=Object.keys(m);
  if(ks.length>60)ks.sort((a,b)=>(m[a].t||0)-(m[b].t||0)).slice(0,ks.length-60).forEach(k=>delete m[k]);
  storePos(m);
 };
 let timer=0;
 const later=()=>{timer=0;saveNow()};
 window.addEventListener("scroll",()=>{if(timer)return;timer=setTimeout(later,400)},{passive:true});
 window.addEventListener("pagehide",()=>{if(timer){clearTimeout(timer);timer=0}saveNow()});
}

/* ---- "পড়ে শুনুন": ব্রাউজারের নিজের বাংলা ভয়েস দিয়ে লেখা শোনা (কোনো সার্ভার বা ডাউনলোড লাগে না) ---- */
const listenBtn=$("read-listen");
if(listenBtn){
 const synth=window.speechSynthesis,listenBody=$("read-body"),listenLabel=$("read-listen-label"),listenIcon=$("read-listen-icon");
 if(!synth||typeof SpeechSynthesisUtterance!=="function")listenBtn.remove();
 else{
  let voice=null,chunks=[],idx=0,on=false;
  const warn=msg=>{let p=document.getElementById("read-listen-note");if(!p){p=document.createElement("p");p.id="read-listen-note";p.className="read-listen-note";listenBtn.insertAdjacentElement("afterend",p)}p.textContent=msg};
  const clearWarn=()=>{const p=document.getElementById("read-listen-note");if(p)p.remove()};
  const pick=()=>{let all=[];try{all=synth.getVoices()||[]}catch(e){}
   voice=all.find(v=>/^bn/i.test(v.lang||""))||all.find(v=>/bengali/i.test(v.name||""))||null;return voice};
  pick();
  if(typeof synth.addEventListener==="function")synth.addEventListener("voiceschanged",pick);
  /* লেখাকে ছোট ছোট টুকরোয় ভাগ করা হয় (দীর্ঘ বাক্য কিছু ব্রাউজারে কাটা পড়ে) */
  const split=text=>{const parts=String(text||"").replace(/\s+/g," ").trim().match(/[^।!?\n]+[।!?]?/g)||[];const out=[];let cur="";
   for(const p of parts){if((cur+p).length>170&&cur){out.push(cur.trim());cur=p}else cur+=p}
   if(cur.trim())out.push(cur.trim());return out};
  const stop=()=>{on=false;idx=0;try{synth.cancel()}catch(e){}
   listenBtn.setAttribute("aria-pressed","false");listenBtn.classList.remove("is-playing");
   if(listenLabel)listenLabel.textContent="পড়ে শুনুন";if(listenIcon)listenIcon.textContent="▶"};
  const speakNext=()=>{
   if(!on)return;
   if(idx>=chunks.length){stop();return}
   const u=new SpeechSynthesisUtterance(chunks[idx++]);
   u.lang=(voice&&voice.lang)||"bn-BD";if(voice)u.voice=voice;u.rate=1;u.pitch=1;u.volume=1;
   u.onend=()=>{if(on)setTimeout(speakNext,70)};
   u.onerror=()=>{if(on)stop()};
   try{synth.speak(u)}catch(e){stop()}};
  const start=()=>{
   const title=($("read-title")&&$("read-title").textContent)||"";
   const text=(title?title+"। ":"")+((listenBody&&listenBody.innerText)||"");
   if([...text.replace(/\s+/g,"")].length<30){warn("শোনার মতো লেখা এখনো আসেনি — লেখাটি লোড হওয়ার পর আবার চাপুন।");return}
   clearWarn();
   if(!pick()){warn("এই ব্রাউজারে বাংলা ভয়েস নেই। ফোন বা কম্পিউটারের সেটিংসে বাংলা (Text-to-Speech) ভয়েস যোগ করলে এই বোতামটি কাজ করবে।");return}
   chunks=split(text).slice(0,500);idx=0;on=true;
   listenBtn.setAttribute("aria-pressed","true");listenBtn.classList.add("is-playing");
   if(listenLabel)listenLabel.textContent="শোনা থামান";if(listenIcon)listenIcon.textContent="❚❚";
   speakNext()};
  listenBtn.addEventListener("click",()=>{on?stop():start()});
  window.addEventListener("pagehide",()=>{try{synth.cancel()}catch(e){}});
 }
}

/* ---- স্ক্রল গভীরতা ছোট করে: মোবাইলে ঠিকানা-বার সরে যায়, লেখা বেশি দেখা যায় ----
   নিচে স্ক্রল করলে উপরের হেডার (লোগো, মেনু) সরে যায়, একটু উপরে টানলেই ফিরে আসে।
   কেবল ভিতরে স্ক্রল করা যায় এমন পর্দায়, আর কেউ «চলাচল কম» চাইলে কিছুই হয় না। */
(()=>{
 const header=document.querySelector("header.top");
 if(!header||!window.matchMedia)return;
 const limited=window.matchMedia("(prefers-reduced-motion:reduce)");
 let last=window.scrollY||0,queued=0;
 const apply=()=>{
  queued=0;
  if(limited.matches||innerWidth>900){header.classList.remove("is-tucked");return}
  const y=window.scrollY||0;
  if(y>last+24&&y>140)header.classList.add("is-tucked");
  else if(y<last-16||y<90)header.classList.remove("is-tucked");
  last=y;
 };
 window.addEventListener("scroll",()=>{if(!queued)queued=requestAnimationFrame(apply)},{passive:true});
 limited.addEventListener?.("change",apply);
})();

/* ---- হোমপেজের পরিসংখ্যান: stats.json (tools/build-stats.cjs) থেকে সংখ্যা ----
   সংখ্যা হাতে লেখা থাকে না, তাই নতুন লেখা বা ভিডিও যোগ হলে নিজে থেকেই ঠিক দেখায় */
const statStrip=document.querySelector("[data-stats]");
if(statStrip){
 fetch("stats.json",{cache:"no-cache"}).then(r=>r.ok?r.json():null).then(s=>{
  if(!s)return;
  /* সংখ্যা শূন্য থেকে গুনে ওঠে (চলাচল কম চাইলে সরাসরি বসে যায়) */
  const calm=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  statStrip.querySelectorAll("[data-stat]").forEach(el=>{
   const v=s[el.dataset.stat];
   if(typeof v!=="number"||v<=0)return;
   if(calm||v<20){el.textContent=formatCount(v);return}
   /* The count-up used to begin at 0, so the strip read «0 লেখা» during the
      first frames. It now starts three quarters of the way there and settles
      quickly: the motion still reads as a count, but the number is never a
      wrong number on screen. */
   const dur=620,t0=performance.now(),from=Math.round(v*0.75);
   const step=now=>{const t=Math.max(0,Math.min(1,(now-t0)/dur)),eased=1-Math.pow(1-t,3);
    el.textContent=formatCount(Math.round(from+(v-from)*eased));
    if(t<1)requestAnimationFrame(step);else el.textContent=formatCount(v)};
   requestAnimationFrame(step);
  });
  /* বইয়ের সংখ্যা একই ফাইল থেকে: হোমপেজের কার্ডে হাতে লেখা সংখ্যা আর নেই, তাই
     তালিকা বাড়লে বা কমলে নিজে থেকেই ঠিক দেখায়। */
  const bookLine=document.querySelector("[data-books-line]");
  if(bookLine&&typeof s.books==="number"&&s.books>0){
   const tail=bookLine.textContent.trim();   // «বই ও খণ্ড — ডাউনলোড ও অনলাইন পাঠ»
   bookLine.textContent=formatCount(s.books)+"টি "+tail;
  }
 }).catch(()=>{});
}

/* ---- পরিসংখ্যান লোড (কেবল ANALYTICS.code ভরা থাকলে) ---- */
window.dawahxTrack=()=>{};   /* কোথাও কল হলেও কোড না থাকলে নীরবে কিছুই হয় না */
if(ANALYTICS.provider==="goatcounter"&&ANALYTICS.code){
 const sc=document.createElement("script");
 sc.async=true;sc.src="https://gc.zgo.at/count.js";
 sc.setAttribute("data-goatcounter","https://"+ANALYTICS.code+".goatcounter.com/count");
 document.head.appendChild(sc);
 window.dawahxTrack=path=>{try{if(window.goatcounter&&goatcounter.count)goatcounter.count({path:String(path),event:true})}catch(e){}};
}

/* ---- অফলাইন: আগে খোলা পাতা ও পড়া লেখা ইন্টারনেট ছাড়াও খোলে (sw.js) ---- */
if(navigator.serviceWorker&&(location.protocol==="https:"||location.hostname==="localhost"||location.hostname==="127.0.0.1")){
 window.addEventListener("load",()=>{navigator.serviceWorker.register("sw.js").catch(()=>{})});
 /* A new sw.js takes over at once (skipWaiting + clients.claim), but the page
    already on screen is still running the scripts it loaded — after a VERSION
    bump that is the *old* live.js, the very file the bump was meant to replace.
    One reload closes that gap. Only when a controller already existed: on a
    first visit there is nothing stale to replace, and reloading then would make
    a reader's first open blink for no reason. */
 if(navigator.serviceWorker.controller)navigator.serviceWorker.addEventListener("controllerchange",()=>location.reload());
}

/* এআই সহকারী — অনুসন্ধান সূচি প্রয়োজন হলে তবেই লোড হয়। */
window.dawahxAssistantSearch=q=>assistantSearch(q);
/* The assistant is loaded next to this file. `document.currentScript` is empty
   when app.js arrives as a module or from a deferred shim, so fall back to this
   script's own address on the page (script 404s still need no fallback). The URL
   fallback keeps the widget working instead of throwing silently. */
{
  const here=(document.currentScript&&document.currentScript.src)||
    (document.querySelector('script[src$="app.js"]')||{}).src||
    new URL('app.js',location.href).href;
  const script=document.createElement('script');
  script.src=new URL('assistant.js',here).href;
  script.defer=true;
  /* If the widget's own file cannot be fetched, the page still works — but the
     reader is told, in a small line, instead of silently losing the assistant. */
  script.onerror=()=>{
    if(document.querySelector('.dxa-trigger'))return;
    let note=document.getElementById('assistant-unavailable');
    if(!note){
      note=document.createElement('p');
      note.id='assistant-unavailable';
      note.className='assistant-unavailable';
      note.setAttribute('role','status');
      note.textContent='এআই সহকারী এই মুহূর্তে খুলছে না — পাতা আগের মতোই কাজ করছে। আবার চেষ্টা করতে পাতা রিফ্রেশ করুন।';
      (document.querySelector('footer')||document.body).prepend(note);
    }
  };
  /* No hurry for a floating button in a corner: loading it during the first
     paint competed with the hero picture and the first data requests, and the
     first seconds are exactly when the page has to feel quick. It still appears
     by itself a moment later. */
  const attach=()=>{if(!script.isConnected)document.body.appendChild(script)};
  const idle=()=>{if('requestIdleCallback' in window)requestIdleCallback(attach,{timeout:2500});else setTimeout(attach,1200)};
  if(document.readyState==='complete')idle();
  else addEventListener('load',idle,{once:true});
}

/* tawk.to লাইভ চ্যাট — tawk.to-র নিজের ভাসমান বাটন। এআই সহকারীর মতোই এখান
   থেকেই লোড হয়, তাই ২৩৯টি পাতায় আলাদা করে কিছু বসাতে হয় না। স্ক্রিপ্ট async,
   তাই পাতা তার জন্য অপেক্ষা করে না। চ্যাট অ্যাডমিন প্যানেলে যায় না — ওই পাতা
   এই app.js লোড করে না। */
{
  const here=(document.currentScript&&document.currentScript.src)||
    (document.querySelector('script[src$="app.js"]')||{}).src||
    new URL('app.js',location.href).href;
  const script=document.createElement('script');
  script.src=new URL('tawk-chat.js',here).href;
  script.defer=true;
  /* চ্যাট না এলেও সাইট আগের মতোই চলে; কেবল নিচে জানানো হয়, নীরবে হারায় না। */
  script.onerror=()=>{
    let note=document.getElementById('chat-unavailable');
    if(!note){
      note=document.createElement('p');
      note.id='chat-unavailable';
      note.className='assistant-unavailable';
      note.setAttribute('role','status');
      note.textContent='চ্যাট এই মুহূর্তে খুলছে না — পাতা আগের মতোই কাজ করছে। পরে আবার চেষ্টা করুন।';
      (document.querySelector('footer')||document.body).prepend(note);
    }
  };
  document.body.appendChild(script);
}

/* Microsoft Clarity — সেশন-রিপ্লে, হিটম্যাপ ও পাঠকের আচরণ। লোডারটি
   tawk-chat.js-এর মতোই এক জায়গা থেকে আসে, তাই ২৬৩টি পাতায় আলাদা স্নিপেট নেই।
   clarity.js নিজেই প্রথম আঁকা শেষ হওয়া পর্যন্ত অপেক্ষা করে, আর নেটফল্ট/ব্লকারে
   চুপচাপ থেমে যায় — সাইটের গতি বা কাজে কোনো হাত নেই। */
{
  const here=(document.currentScript&&document.currentScript.src)||
    (document.querySelector('script[src$="app.js"]')||{}).src||
    new URL('app.js',location.href).href;
  const tag=document.createElement('script');
  tag.src=new URL('clarity.js',here).href;
  tag.defer=true;
  /* Clarity না এলে পাঠককে কিছু বলার দরকার নেই — বিশ্লেষণ সাইটের কাজ নয়। */
  tag.onerror=()=>tag.remove();
  document.body.appendChild(tag);
}

/* ---- «সাইট সাময়িক বন্ধ»: মালিকের এক চাপ, পাঠকের এক পর্দা ---------------------
   The owner presses a button in the console and sets a time; until then every
   page shows a notice instead of the content. Three rules:

   1. The truth is one row in D1, read from GET /site-status. Missing answer, a
      broken Worker or a slow network all mean **open** — an outage in the Worker
      must never hide the site from readers.
   2. The clock decides, in the reader's own time: when `until` has passed the
      notice lifts by itself, so forgetting «সাইট চালু করুন» cannot shut the site
      for good. A closure booked for later (`starts_at`) is waited for on screen,
      not painted early.
   3. The word "closed" is about the content, not the site's identity: the notice
      is drawn over the page, the footer keeps its links, the address bar keeps
      working, and admin.html is never covered because it does not load app.js.

   The notice is built here, once, and toggled by class. A page that is already
   open is re-checked when it comes back to the front and every 20 seconds while
   it is closed, so opening the site in the console reaches an open tab quickly. */
(function () {
  var API = window.DAWAHX_API || 'https://dawahx-assistant.www-mdrazu55555.workers.dev';
  var TITLE = document.title;
  var box = null;
  var state = null;
  var timer = 0;
  var inerted = [];
  /* How long a covered page waits before asking again. The owner asked for the
     switch to take effect immediately, so this is short: one tiny request (the
     Worker answers in a few ms and the answer is ~150 bytes). 20 seconds was
     fast enough to be called "fast" and far too slow to be called immediate. */
  var ASK_MS = 5000;

  /* বাংলা অঙ্কে সংখ্যা */
  var bn = function (n) { return new Intl.NumberFormat('bn-BD').format(Number(n) || 0); };
  /* দীর্ঘ রূপ: «২ দিন, ৫ ঘণ্টা ও ২০ মিনিট» — পড়তে সহজ, এক নজরে বোঝা যায় */
  function leftLong(ms) {
    var minutes = Math.max(1, Math.round(ms / 60000));
    var days = Math.floor(minutes / 1440), hours = Math.floor((minutes % 1440) / 60), mins = minutes % 60;
    var parts = [];
    if (days) parts.push(bn(days) + ' দিন');
    if (hours) parts.push(bn(hours) + ' ঘণ্টা');
    if (mins && !days) parts.push(bn(mins) + ' মিনিট');
    if (!parts.length) parts.push(bn(minutes) + ' মিনিট');
    return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' ও ' + parts[parts.length - 1] : parts[0];
  }
  /* বাংলা তারিখ ও সময়, হাতে গড়া: «শনিবার, ৬ ডিসেম্বর, বিকাল ৫:১৩».
     Intl-এর উপর ভরসা করা হয় না — কিছু ব্রাউজারে বাংলা ডেটা অসম্পূর্ণ থাকে এবং
     «৫:১৩ PM» লেখা আসে। সাইটের নিয়ম এক: বাংলা অঙ্ক, বাংলা মাস, বাংলা সময়। */
  var BN_DAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
  var BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই',
    'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
  /* ঢাকার ঘড়ি: UTC+6, ডে-লাইট সেভিং নেই */
  function dhaka(ms) { return new Date(ms + 6 * 3600000); }
  function partOfDay(hour) {
    if (hour < 5) return 'রাত';
    if (hour < 6) return 'ভোর';
    if (hour < 12) return 'সকাল';
    if (hour < 16) return 'দুপুর';
    if (hour < 19) return 'বিকাল';
    if (hour < 20) return 'সন্ধ্যা';
    return 'রাত';
  }
  /* স্বল্প রূপ: «শনিবার, ৬ ডিসেম্বর, বিকাল ৫:১৩» */
  function clock(ms) {
    var d = dhaka(ms);
    var hour = d.getUTCHours();
    return BN_DAYS[d.getUTCDay()] + ', ' + bn(d.getUTCDate()) + ' ' + BN_MONTHS[d.getUTCMonth()] +
      ', ' + partOfDay(hour) + ' ' + bn(hour % 12 === 0 ? 12 : hour % 12) + ':' +
      (d.getUTCMinutes() < 10 ? '০' : '') + bn(d.getUTCMinutes());
  }

  var CARD = [
    '<div class="site-closed-card">',
      '<div class="site-closed-top"><span class="site-closed-mark" aria-hidden="true">⏸</span>',
        '<span class="site-closed-chip" data-closed-chip>সাময়িক বিরতি</span></div>',
      '<h1 id="site-closed-title" tabindex="-1" data-closed-heading>ওয়েবসাইটটি সাময়িকভাবে বন্ধ</h1>',
      '<p class="site-closed-lead">কিছু সময়ের জন্য সাইটটি বন্ধ রাখা হয়েছে — রক্ষণাবেক্ষণ ও উন্নয়নের কাজ চলছে।',
        'একটু ধৈর্য ধরুন; নির্ধারিত সময়ে সাইটটি নিজে থেকেই আবার খুলে যাবে, ইনশাআল্লাহ।</p>',
      /* the countdown is the loudest thing on the card: four boxes that update */
      '<div class="site-closed-count" data-closed-count aria-hidden="true">',
        '<div class="site-closed-cell"><b data-closed-days>০</b><span>দিন</span></div>',
        '<div class="site-closed-cell"><b data-closed-hours>০</b><span>ঘণ্টা</span></div>',
        '<div class="site-closed-cell"><b data-closed-mins>০</b><span>মিনিট</span></div>',
      '</div>',
      '<p class="site-closed-when" data-closed-when></p>',
      '<p class="site-closed-reason" data-closed-reason hidden></p>',
      '<ul class="site-closed-points">',
        '<li><b>পড়াশোনা বন্ধ হয়নি</b> — আগে যা পড়েছেন বা সেভ করেছেন, তা আপনার ডিভাইসেই আছে।</li>',
        '<li><b>প্রশ্ন পাঠানো যাবে</b> — সাইট খোলার পর «প্রশ্নের পাতা» থেকে জিজ্ঞাসা করতে পারবেন।</li>',
        '<li><b>জরুরি যোগাযোগ</b> — নিচের লিংক থেকে সরাসরি মেসেজ দিন।</li>',
      '</ul>',
      '<p class="site-closed-links">',
        '<a href="contact.html">যোগাযোগ করুন</a><span aria-hidden="true">·</span>',
        '<a href="faq.html">সাধারণ জিজ্ঞাসা</a><span aria-hidden="true">·</span>',
        '<a href="policy.html">নীতি</a>',
      '</p>',
      '<p class="site-closed-foot">DAWAH X · সত্যের সন্ধানে, জ্ঞানের আলোয়</p>',
    '</div>',
  ].join('');

  /* The words on the card — the only part that changes while the notice stands. */
  function render(s) {
    if (!box) return;
    var now = Date.now();
    var start = s.starts_at || 0;
    var untilNode = box.querySelector('[data-closed-when]');
    var chip = box.querySelector('[data-closed-chip]');
    var reason = box.querySelector('[data-closed-reason]');
    var count = box.querySelector('[data-closed-count]');
    if (start && now < start) {
      chip.textContent = 'শীঘ্রই বন্ধ';
      untilNode.textContent = 'বন্ধ হবে: ' + clock(start) + ' — শুরু হতে বাকি ' + leftLong(start - now);
      count.hidden = true;
    } else {
      chip.textContent = 'সাময়িক বিরতি';
      count.hidden = false;
      var mins = Math.max(0, Math.round((s.until - now) / 60000));
      box.querySelector('[data-closed-days]').textContent = bn(Math.floor(mins / 1440));
      box.querySelector('[data-closed-hours]').textContent = bn(Math.floor((mins % 1440) / 60));
      box.querySelector('[data-closed-mins]').textContent = bn(mins % 60);
      untilNode.textContent = 'আবার খুলবে: ' + clock(s.until) + ' — বাকি ' + leftLong(s.until - now);
    }
    reason.hidden = !s.reason;
    reason.textContent = s.reason ? 'কারণ: ' + s.reason : '';
  }

  function tick() {
    timer = 0;
    if (!state) return;
    // The booked start and the set end are both the clock's job: a notice showing
    // «বন্ধ হবে …» must become a real closure the moment its time comes, and a
    // closure must lift the moment its time is up — without waiting for a request.
    if (state.starts_at && Date.now() >= state.starts_at) state.starts_at = 0;
    if (Date.now() >= state.until) { open(); return; }
    render(state);
    check();                       // the owner may have opened the site early
  }

  function paint(s) {
    if (!box) {
      box = document.createElement('div');
      box.id = 'site-closed';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-labelledby', 'site-closed-title');
      box.innerHTML = CARD;
      document.body.appendChild(box);
      // Real modality, not a painted-on block: everything behind the notice stops
      // taking focus and clicks (the notice's own links stay live). `inert` is
      // ignored by older browsers, where the overlay still covers the screen.
      inerted = [];
      Array.prototype.forEach.call(document.body.children, function (child) {
        if (child === box || child.hasAttribute('inert')) return;
        child.setAttribute('inert', '');
        inerted.push(child);
      });
      // A keyboard reader who was focused behind the notice would have nowhere to
      // go once it is inert; the heading takes the focus instead.
      var heading = box.querySelector('[data-closed-heading]');
      if (heading) heading.focus({ preventScroll: true });
    }
    render(s);
    document.documentElement.classList.add('site-closed-on');
    document.body.classList.add('site-closed-on');
    document.title = 'সাময়িক বন্ধ — ' + TITLE;
    // The notice keeps itself right, and lifts the moment the owner's time is up.
    // One timer, owned here: `render()` writes only the words on the card. While
    // the notice stands it also re-asks the Worker, so pressing «সাইট চালু করুন»
    // in the console clears a reader's screen within a few seconds — no reload.
    // Only a covered page runs this: an ordinary page keeps no timer at all.
    if (!timer) timer = setTimeout(tick, ASK_MS);
  }

  function open() {
    var was = Boolean(state);
    state = null;
    clearTimeout(timer);
    timer = 0;
    inerted.forEach(function (child) { child.removeAttribute('inert'); });
    inerted = [];
    document.documentElement.classList.remove('site-closed-on');
    document.body.classList.remove('site-closed-on');
    if (document.title !== TITLE) document.title = TITLE;
    if (box) box.remove();
    box = null;
    // `was` is kept only for the caller's benefit (tests and the console log).
    return was;
  }

  function check() {
    if (document.visibilityState === 'hidden') return;
    // A page that must never be covered — the console, if it ever loads this file —
    // says so on its root element. The console today does not load app.js at all.
    if (document.documentElement.hasAttribute('data-no-site-closed')) return;
    fetch(API + '/site-status', { mode: 'cors', credentials: 'omit', cache: 'no-store' })
      .then(function (response) { return response.ok ? response.json() : null; })
      .then(function (data) {
        if (!data || !data.ok) { open(); return; }             // no answer means open
        var until = Number(data.until) > 0 ? Number(data.until) : 0;
        var start = Number(data.starts_at) > 0 ? Number(data.starts_at) : 0;
        var now = Date.now();
        // Booked for later: show it now, and let the countdown close the site.
        var upcoming = start > now && until > start;
        if (!data.closed && !upcoming) { open(); return; }
        if (!until || until <= now) { open(); return; }
        state = { until: until, starts_at: upcoming ? start : 0, reason: String(data.reason || '') };
        paint(state);
      })
      .catch(function () { open(); });
  }

  // One small seam for the tests: the same functions the page uses, so the
  // notice can be driven without a network. Nothing else reads it.
  window.DawahxSiteStatus = { check: check, open: open, interval: ASK_MS };
  if (document.body) check();
  else document.addEventListener('DOMContentLoaded', check, { once: true });
  // Coming back to the tab (or back online) is the cheap moment to ask again.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') check();
  });
  window.addEventListener('online', check);
  // The owner closes the site from the console, which is another tab. The console
  // posts one message on a `BroadcastChannel` the moment it presses; this page
  // hears it and asks at once, so a reader's screen changes in the time of one
  // small request instead of at the next poll. Nothing is stored anywhere, and a
  // browser without the API simply keeps polling.
  try {
    if (typeof BroadcastChannel === 'function') {
      new BroadcastChannel('dawahx-site-status').onmessage = function () { check(); };
    }
  } catch (_) { /* no channel: the poll is the fallback */ }
})();
