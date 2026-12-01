/* The EAD source is public; this gate controls only the DAWAH X entry. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),form=$('own-gate'),password=$('own-password'),visibility=$('own-visibility'),stage=$('own-stage'),lockedCopy=$('own-locked-copy'),unlockedCopy=$('own-unlocked-copy'),button=$('own-submit'),status=$('own-status'),content=$('own-content'),list=$('own-list'),reader=$('own-reader'),article=$('own-article'),title=$('own-title'),source=$('own-source'),lock=$('own-lock'),back=$('own-back');
 function setPasswordVisible(visible){password.type=visible?'text':'password';visibility.setAttribute('aria-pressed',String(visible));visibility.setAttribute('aria-label',visible?'পাসওয়ার্ড লুকান':'পাসওয়ার্ড দেখান');visibility.textContent=visible?'লুকান':'দেখুন'}
 visibility.addEventListener('click',()=>{setPasswordVisible(password.type==='password');password.focus()});
 const scrollBehavior=()=>matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
 const endpoint='https://dawahx-assistant.www-mdrazu55555.workers.dev/own-writing',base='https://ebrahim-ead.github.io/ead/';
 let articles=[];
 const tags=new Set('P BR H2 H3 H4 H5 STRONG B I EM UL OL LI BLOCKQUOTE A DIV SECTION ASIDE SPAN TABLE THEAD TBODY TR TD TH FIGURE FIGCAPTION IMG SUB SUP'.split(' '));
 // Article HTML is treated as untrusted even though the snapshot is from the
 // owner's site: never execute scripts, event handlers, styles or embeds.
 function safeArticle(html,sourceUrl){
  const parsed=new DOMParser().parseFromString('<body>'+html+'</body>','text/html'),fragment=document.createDocumentFragment();
  const copy=(node,parent)=>{for(const child of node.childNodes){
   if(child.nodeType===3){parent.appendChild(document.createTextNode(child.nodeValue));continue}
   if(child.nodeType!==1)continue;
   if(!tags.has(child.tagName)){if(!/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|FORM|SVG|NOSCRIPT)$/i.test(child.tagName))copy(child,parent);continue}
   const el=document.createElement(child.tagName.toLowerCase());
   for(const name of ['lang','dir','start']){const value=child.getAttribute(name);if(value&&/^[a-zA-Z0-9-]{1,30}$/.test(value))el.setAttribute(name,value)}
   const id=child.getAttribute('id');if(id&&/^[a-zA-Z0-9_:.-]{1,100}$/.test(id))el.id='ead-'+id;
   if(child.tagName==='A'){
    const href=child.getAttribute('href')||'';
    if(/^#[a-zA-Z0-9_:.-]+$/.test(href))el.href='#ead-'+href.slice(1);
    else try{const url=new URL(href,sourceUrl);if(['https:','http:'].includes(url.protocol)){el.href=url.href;el.target='_blank';el.rel='noopener noreferrer'}}catch(_){}
   }
   if(child.tagName==='IMG'){
    try{const url=new URL(child.getAttribute('src')||'',sourceUrl);if(url.origin!==new URL(base).origin||!url.pathname.startsWith('/ead/assets/'))continue;el.src=url.href;el.alt=child.getAttribute('alt')||'';el.loading='lazy';el.decoding='async';el.referrerPolicy='no-referrer'}catch(_){continue}
   }
   copy(child,el);parent.appendChild(el);
  }};copy(parsed.body,fragment);return fragment;
 }
 function showList(){reader.hidden=true;article.replaceChildren();list.hidden=false;back.blur();list.scrollIntoView({block:'start',behavior:scrollBehavior()})}
 function open(item){
  if(typeof item.html!=='string')return;
  title.textContent=item.title;source.href=item.source;article.replaceChildren(safeArticle(item.html,item.source));list.hidden=true;reader.hidden=false;title.setAttribute('tabindex','-1');title.focus();reader.scrollIntoView({block:'start',behavior:scrollBehavior()});
 }
 function render(items){
  list.replaceChildren();for(const item of items){
   if(!item||typeof item.title!=='string'||!/^https:\/\/ebrahim-ead\.github\.io\/ead\/[a-z0-9-]+\.html$/.test(item.source||''))continue;
   const card=document.createElement('div');card.className='own-card';const kind=document.createElement('span');kind.className='own-card-kind';kind.textContent=item.kind||'নিজস্ব প্রবন্ধ';
   const heading=document.createElement('h3');heading.textContent=item.title;const desc=document.createElement('p');desc.textContent=item.excerpt||'';const read=document.createElement('button');read.type='button';
   if(item.locked){read.disabled=true;const d=new Date(item.publishAt);read.textContent=Number.isFinite(d.getTime())?'প্রকাশ: '+new Intl.DateTimeFormat('bn-BD',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Dhaka'}).format(d):'প্রকাশের অপেক্ষায়';}
   else if(item.unavailable||typeof item.html!=='string'){read.disabled=true;read.textContent='লেখাটি এখন পাওয়া যাচ্ছে না';}
   else{read.textContent='সম্পূর্ণ প্রবন্ধ পড়ুন →';read.addEventListener('click',()=>open(item))}
   card.append(kind,heading,desc,read);list.append(card);
  }
 }
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(button.disabled||!password.value)return;
  button.disabled=true;status.textContent='যাচাই ও লেখা লোড করা হচ্ছে…';
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:password.value}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(20000)});password.value='';setPasswordVisible(false);
   if(!response.ok){status.textContent=response.status===401?'পাসওয়ার্ড সঠিক নয়।':response.status===429?'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।':'বিভাগটি এখন চালু নেই বা সংযোগে সমস্যা হয়েছে। পরে আবার চেষ্টা করুন।';return}
   const data=await response.json();if(!Array.isArray(data.articles)||!data.articles.length){status.textContent='নতুন প্রবন্ধ বিভাগটি এখনও প্রস্তুত নয়। কিছুক্ষণ পরে আবার চেষ্টা করুন।';return}
   articles=data.articles;render(articles);content.hidden=false;form.hidden=true;stage.classList.add('is-unlocked');lockedCopy.hidden=true;unlockedCopy.hidden=false;list.hidden=false;reader.hidden=true;status.textContent='';lock.focus();
  }catch(_){password.value='';setPasswordVisible(false);status.textContent='সংযোগ পাওয়া যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।'}finally{button.disabled=false}
 });
 back.addEventListener('click',showList);
 lock.addEventListener('click',()=>{articles=[];list.replaceChildren();article.replaceChildren();title.textContent='';source.removeAttribute('href');reader.hidden=true;content.hidden=true;form.hidden=false;stage.classList.remove('is-unlocked');lockedCopy.hidden=false;unlockedCopy.hidden=true;status.textContent='';password.value='';setPasswordVisible(false);password.focus()});
})();
