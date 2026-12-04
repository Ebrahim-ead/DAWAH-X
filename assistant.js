/* DAWAH X assistant. Set the deployed HTTPS Worker URL here; leave blank until deployment. */
(()=>{
 'use strict';
 const API_URL='https://dawahx-assistant.www-mdrazu55555.workers.dev';
 /* `document.currentScript` is null when this file is injected as a module or
    evaluated outside a script tag; the widget must still find its own assets.
    Prefer this file's own address, then its <script> tag, then the page. */
 const assetBase=new URL('.',(document.currentScript&&document.currentScript.src)||
  (document.querySelector('script[src$="assistant.js"]')||{}).src||
  new URL('assistant.js',location.href).href);
 const url=path=>new URL(path,assetBase).href;
 const css=document.createElement('link');css.rel='stylesheet';css.href=url('assistant.css');document.head.appendChild(css);
 const trigger=document.createElement('button');trigger.type='button';trigger.className='dxa-trigger';trigger.setAttribute('aria-label','এআই সহকারী চ্যাট খুলুন');trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls','dxa-panel');
 const logo=document.createElement('img');logo.src=url('assistant-logo.webp');logo.alt='';logo.width=72;logo.height=72;trigger.appendChild(logo);
 const panel=document.createElement('aside');panel.id='dxa-panel';panel.className='dxa-panel';panel.hidden=true;panel.setAttribute('aria-label','DAWAH X এআই সহকারী');
 panel.innerHTML='<header class="dxa-head"><div><span class="dxa-mark" aria-hidden="true">✦</span><div><strong>DAWAH X সহকারী</strong><small>জানুন, বুঝুন, উৎস খুঁজুন</small></div></div><button class="dxa-close" type="button" aria-label="চ্যাট বন্ধ করুন">×</button></header><div class="dxa-chat" role="log" aria-live="polite" aria-relevant="additions"><div class="dxa-welcome"><span>আসসালামু আলাইকুম</span><h2>কী জানতে চান?</h2><div class="dxa-prompts"><button type="button">সালাতের গুরুত্ব কী?</button><button type="button">রোজা সম্পর্কে জানতে চাই</button></div></div></div><div class="dxa-bottom"><p class="dxa-privacy">প্রশ্ন Cloudflare, Google ও (কোটা শেষ হলে) OpenRouter-এর মাধ্যমে পরিচালিত AI সেবায় পাঠানো হতে পারে। নিচে অনুমতি দিলে উত্তর না পাওয়া কিছু প্রশ্ন ৩০ দিন পর্যন্ত রাখা হতে পারে। এআই উত্তর দিতে না পারলে আর টিম অনলাইন থাকলে, সম্মতি দিলে টিম পুরো কথোপকথন পড়ে উত্তর দিতে পারেন (সর্বোচ্চ ১৫ মিনিট নিষ্ক্রিয় থাকা পর্যন্ত)। ব্যক্তিগত তথ্য দেবেন না। <a href="'+url('policy.html')+'#ai-privacy">বিস্তারিত</a></p><label class="dxa-log-preference"><input class="dxa-log-toggle" type="checkbox">উত্তর না পাওয়া প্রশ্ন টিমকে উন্নয়নের জন্য সর্বোচ্চ ৩০ দিন সংরক্ষণের অনুমতি দিচ্ছি। ব্যক্তিগত তথ্য দেবেন না।</label><span class="dxa-log-status" role="status"></span><form class="dxa-form"><label class="dxa-sr" for="dxa-input">আপনার প্রশ্ন</label><textarea id="dxa-input" rows="1" maxlength="2000" placeholder="আপনার প্রশ্ন লিখুন…" required></textarea><button type="submit" aria-label="প্রশ্ন পাঠান">➜</button></form><div class="dxa-footer"><button type="button" class="dxa-reset">নতুন কথোপকথন</button><span>এআই-এর উত্তর যাচাই করুন</span><a href="'+url('ask.html')+'">টিমকে প্রশ্ন করুন ↗</a></div></div>';
 document.body.append(trigger,panel);
 const chat=panel.querySelector('.dxa-chat'),form=panel.querySelector('form'),input=panel.querySelector('textarea'),send=form.querySelector('button'),close=panel.querySelector('.dxa-close');
 let history=[],busy=false;
 // Explicit opt-in only; old opt-outs remain off. Blocked storage fails closed.
 const logKey='dawahx-assistant-unanswered-logging-v1',logToggle=panel.querySelector('.dxa-log-toggle'),logStatus=panel.querySelector('.dxa-log-status');
 function storedLogging(){try{return window.localStorage.getItem(logKey)==='on'}catch(_){return false}}
 function loggingEnabled(){return logToggle.checked&&storedLogging()}
 logToggle.checked=storedLogging();logToggle.addEventListener('change',()=>{try{window.localStorage.setItem(logKey,logToggle.checked?'on':'off');logStatus.textContent=''}catch(_){logToggle.checked=false;logStatus.textContent='পছন্দ সংরক্ষণ করা যায়নি; প্রশ্ন সংগ্রহ বন্ধ থাকবে।'}});

 // Voice is opt-in per question. Recognition may use the browser vendor's
 // service; it is not sent for inference until the recognized text is submitted.
 const voiceWindow=typeof window==='object'?window:{};
 const SpeechRecognition=voiceWindow.SpeechRecognition||voiceWindow.webkitSpeechRecognition;
 let recognition=null,voicePending=false,speechToken=0,stopSpeech=()=>{},speakAnswer=null;
 const synth=voiceWindow.speechSynthesis;
 if(synth&&typeof voiceWindow.SpeechSynthesisUtterance==='function'){
  const stop=document.createElement('button');stop.type='button';stop.className='dxa-voice-stop';stop.hidden=true;stop.textContent='কণ্ঠ থামান';stop.setAttribute('aria-label','উত্তর পড়া থামান');form.parentNode.appendChild(stop);
  stopSpeech=()=>{speechToken++;stop.hidden=true;try{synth.cancel()}catch(_){}};
  stop.addEventListener('click',stopSpeech);
  speakAnswer=text=>{
   stopSpeech();let voices=[];try{voices=synth.getVoices()||[]}catch(_){}
   const voice=voices.find(v=>/^bn(?:-|$)/i.test(v.lang||''))||voices.find(v=>/bengali/i.test(v.name||''));
   if(!voice){bubble('বাংলা কণ্ঠ পাওয়া যায়নি। ডিভাইসের text-to-speech সেটিংসে বাংলা কণ্ঠ চালু করুন।','status');return}
   const chunks=(String(text).replace(/\s+/g,' ').match(/[^।!?]+[।!?]?/g)||[]).flatMap(part=>part.match(/.{1,180}(?:\s|$)|.{1,180}/gu)||[]).slice(0,100);
   if(!chunks.length)return;stop.hidden=false;const token=speechToken;let i=0;
   const next=()=>{if(token!==speechToken)return;if(i>=chunks.length){stopSpeech();return}const u=new voiceWindow.SpeechSynthesisUtterance(chunks[i++]);u.lang=voice.lang||'bn-BD';u.voice=voice;u.onend=next;u.onerror=()=>{if(token===speechToken){stopSpeech();bubble('কণ্ঠে উত্তর চালানো যায়নি। আবার চেষ্টা করুন।','status')}};try{synth.speak(u)}catch(_){stopSpeech();bubble('কণ্ঠে উত্তর চালানো যায়নি।','status')}};next();
  };
 }
 if(SpeechRecognition){
  const mic=document.createElement('button');mic.type='button';mic.className='dxa-mic';mic.textContent='🎙';mic.setAttribute('aria-label','কণ্ঠে প্রশ্ন বলুন');form.appendChild(mic);
  mic.addEventListener('click',()=>{if(busy)return;if(recognition){recognition.abort();return}stopSpeech();const r=new SpeechRecognition();recognition=r;r.lang='bn-BD';r.interimResults=false;r.continuous=false;mic.setAttribute('aria-pressed','true');
   r.onresult=e=>{const result=e.results&&e.results[0];const text=result&&result.isFinal&&result[0]&&result[0].transcript;if(typeof text==='string'&&text.trim()){input.value=text.trim();voicePending=true;submit(input.value)}};
   r.onerror=e=>{if(e.error!=='aborted')bubble('কণ্ঠ শনাক্ত করা যায়নি। মাইক্রোফোনের অনুমতি বা সংযোগ পরীক্ষা করুন।','status')};r.onend=()=>{if(recognition===r)recognition=null;mic.setAttribute('aria-pressed','false')};
   try{r.start()}catch(_){recognition=null;mic.setAttribute('aria-pressed','false');bubble('মাইক্রোফোন চালু করা যায়নি।','status')}
  });
 }
 const reset=panel.querySelector('.dxa-reset');
 // The poll pauses while the panel is closed, so nothing is spent on a chat nobody
 // is looking at. Coming back to it resumes the conversation instead of leaving the
 // visitor on a page that has quietly stopped listening.
 let liveResume=null;
 function liveResumePoll(fn){liveResume=fn}
 if(typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&!panel.hidden&&typeof liveResume==='function')try{liveResume()}catch(_){}
 });
 if(reset)reset.addEventListener('click',()=>{if(busy)return;stopSpeech();if(recognition)recognition.abort();voicePending=false;history=[];chat.replaceChildren();input.value='';bubble('নতুন কথোপকথন শুরু হয়েছে। কী জানতে চান?','status');input.focus()});
 function open(){panel.hidden=false;trigger.setAttribute('aria-expanded','true');input.focus()}
 function shut(){stopSpeech();if(recognition)recognition.abort();panel.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.focus()}
 trigger.addEventListener('click',()=>panel.hidden?open():shut());close.addEventListener('click',shut);panel.addEventListener('keydown',e=>{if(e.key==='Escape')shut()});
 function bubble(text,kind){const el=document.createElement('div');el.className='dxa-message '+kind;el.textContent=text;chat.append(el);chat.scrollTop=chat.scrollHeight;return el}
 function sources(found,videoTask){
  if(!found.length&&!videoTask)return;
  const box=document.createElement('div');box.className='dxa-sources';const title=document.createElement('strong');title.textContent='খুঁজে পাওয়া সংশ্লিষ্ট লেখা ও ভিডিও (উৎস হিসেবে যাচাইকৃত নয়)';box.append(title);
  function add(item){const a=document.createElement('a');a.textContent=(item.id?'ভিডিও · ':item.side==='f'?'ইসলামিক প্রশ্নোত্তর · ':'নাস্তিকতা বিষয়ক প্রশ্নোত্তর · ')+item.title;a.href=item.id?url('read.html?v='+encodeURIComponent(item.id)):url('read.html?k='+encodeURIComponent(item.k));a.target='_blank';a.rel='noopener noreferrer';box.append(a)}
  found.forEach(add);chat.append(box);
  if(videoTask){const pending=document.createElement('span');pending.className='dxa-video-pending';pending.textContent='ভিডিও খোঁজা হচ্ছে…';box.append(pending);
   Promise.resolve(videoTask).then(items=>{const nearBottom=chat.scrollHeight-chat.scrollTop-chat.clientHeight<100;pending.remove();const videos=Array.isArray(items)?items.slice(0,2):[];videos.forEach(add);if(!found.length&&!videos.length)box.remove();if(nearBottom)chat.scrollTop=chat.scrollHeight}).catch(()=>{pending.remove();if(!found.length)box.remove()})}
  chat.scrollTop=chat.scrollHeight;
 }
 // Every published section the assistant may cite. Keep in step with
 // ai-worker/site-knowledge.mjs; an unknown path is dropped from citations.
 const sitePages=new Set(['index.html','quran.html','hadith.html','islamic-books.html','islamic-book-collection.html','islamic-book-read.html','questions.html','fatwa.html','answers.html','ask.html','submit-writing.html','own-writing.html','series.html','sources.html','recent.html','videos.html','search-all.html','saved.html','faq.html','about.html','services.html','contact.html','policy.html']);
 function isFollowUp(q){const t=q.trim();return /^(?:আমার ক্ষেত্রে|আমার অবস্থায়|আমার অবস্থায়|আমি সফরে থাকলে|আমি অসুস্থ থাকলে|আমি গর্ভবতী হলে|আমি যদি|আমার যদি)(?:\s|[?？।!,:ঃ]|$)/u.test(t)||/^(?:এটা|এটি|এগুলো|ওটা|সেটা|সেটি|সেগুলো|এর|এদের|তার|তাদের|তাহলে|আর|আরও|আরো|তারপর|এ বিষয়ে|এ বিষয়ে|ওই বিষয়ে|ওই বিষয়ে|এই আয়াতের|এই আয়াতের|এই হাদিসের|এই হাদীসের|এ আয়াতের|এ আয়াতের|এ হাদিসের|এ হাদীসের)(?:\s|[?？।!,:ঃ]|$)/u.test(t)||/^(?:কেন|কীভাবে|কিভাবে|কখন|কোথায়|কোথায়|বিস্তারিত|ব্যাখ্যা)(?:\s*(?:বলুন|বলেন|বলবেন|জানান|করুন|চাই|দিন))?\s*[?？।!]*$/u.test(t)||/^(?:why|how|what about (?:it|that|this)|explain|tell me more)[?.!\s]*$/i.test(t)}
 function searchContext(q){if(!isFollowUp(q))return q;const parts=[q],users=history.filter(m=>m.role==='user');for(let i=users.length-1;i>=0;i--){parts.push(users[i].content);if(!isFollowUp(users[i].content))break}return parts.join(' ')}
 function pageMatches(q){const site=/(?:dawah\s*x|দা[ওউ]য়?া?হ|দাওয়াহ|দাওয়াহ|ওয়েবসাইট|ওয়েবসাইট|ওয়েবসাইট|সাইট|আপনাদের|তোমাদের)/i.test(q);if(!site)return [];const pages=['about.html'];if(/সেবা|কার্যক্রম|কাজ|উদ্দেশ্য|service/i.test(q))pages.push('services.html');if(/যোগাযোগ|ফোন|নম্বর|whatsapp|হোয়াটসঅ্যাপ|হোয়াটসঅ্যাপ/i.test(q))pages.push('contact.html');if(/নীতি|তথ্যসূত্র|উৎস|রেফারেন্স|সংশোধন/i.test(q))pages.push('policy.html');return pages}
 function citations(items,candidates=false){if(!items.length)return;const box=document.createElement('div');box.className='dxa-sources';const title=document.createElement('strong');title.textContent=candidates?'সম্ভাব্য উৎস — প্রশ্নের উত্তর হিসেবে যাচাই করা হয়নি':'উত্তরে উল্লেখিত উৎস — মূল লেখা যাচাই করুন';box.append(title);
  function link(label,href){const a=document.createElement('a');a.textContent=label;a.href=href;a.target='_blank';a.rel='noopener noreferrer';box.append(a)}
  function snapshot(item,repo,path){if(/^[a-f0-9]{40}$/.test(item.snapshot||''))link('ব্যবহৃত বিকল্প উৎসের নির্দিষ্ট সংস্করণ (সাইটের বর্তমান পাঠ ভিন্ন হতে পারে)'+(item.key?' · লেখার ID: '+item.key:''),'https://github.com/Ebrahim-ead/'+repo+'/blob/'+item.snapshot+'/'+path)}
  const books={bukhari:'বুখারী',muslim:'মুসলিম','abu-dawud':'আবু দাউদ',tirmidhi:'তিরমিজি',nasai:'নাসাঈ','ibn-majah':'ইবনে মাজাহ',mishkat:'মিশকাত'};
  for(const item of items){if(!item||!Number.isInteger(item.number)||item.number<1||typeof item.title!=='string')continue;
   if(item.type==='quran-surah'&&Number.isInteger(item.surah)&&item.surah>=1&&item.surah<=114){
    link('['+item.number+'] '+item.title+' · Ebrahim Ead','https://ebrahim-ead.github.io/ead/quran.html#'+item.surah);
    snapshot(item,'ead','assets/quran/data/index.json');continue;
   }
   if(item.type==='quran'&&Number.isInteger(item.surah)&&item.surah>=1&&item.surah<=114&&Number.isInteger(item.verse)&&item.verse>=1&&item.verse<=286){
    link('['+item.number+'] '+item.title+' · Ebrahim Ead', 'https://ebrahim-ead.github.io/ead/quran.html#'+item.surah+':'+item.verse);
    snapshot(item,'ead','assets/quran/data/suras/'+item.surah+'.json');continue;
   }
   if(item.type==='hadith'&&Object.prototype.hasOwnProperty.call(books,item.book)&&Number.isInteger(item.chapter)&&item.chapter>=0&&item.chapter<=200&&Number.isInteger(item.hadith)&&item.hadith>=1&&item.hadith<=20000){
    link('['+item.number+'] '+item.title+' · Ebrahim Ead','https://ebrahim-ead.github.io/ead/hadith.html#'+item.book+':'+item.chapter+':'+item.hadith);
    snapshot(item,'ead','assets/hadith/data/'+item.book+'/'+item.chapter+'.json');continue;
   }
   // A record from this site's own hadith reader (hadith-search/) links to the
   // same record in the reader, not to another site's edition.
   if(item.type==='hadith'&&item.origin==='dawahx'&&typeof item.book==='string'&&/^[a-z]+$/.test(item.book)&&Number.isInteger(item.chapter)&&item.chapter>=0&&Number.isInteger(item.hadith)&&item.hadith>=1){
    link('['+item.number+'] '+item.title+' · DAWAH X',url('hadith.html')+'#/hadith2/'+item.book+'/'+item.hadith);continue;
   }
   // A video from the catalogue opens in this site's own gallery, which loads
   // the same eleven-character id the catalogue published.
   if(item.type==='video'&&typeof item.videoId==='string'&&/^[\w-]{11}$/.test(item.videoId)){
    link('['+item.number+'] '+item.title,url('videos.html?v='+item.videoId));continue;
   }
   // A book name opens the site's own book list with that name filled in, so the
   // reader sees the collection it belongs to instead of a bare claim.
   if(item.type==='book'&&item.origin==='dawahx'&&typeof item.title==='string'&&item.title.trim()){
    link('['+item.number+'] '+item.title,url('islamic-books.html?q='+encodeURIComponent(item.title.slice(0,60))));continue;
   }
   if(!/^[a-f0-9]{14}$/.test(item.key||'')&&!sitePages.has(item.path))continue;
   link('['+item.number+'] '+item.title,item.path&&sitePages.has(item.path)?url(item.path):url('read.html?k='+encodeURIComponent(item.key)));snapshot(item,'DAWAH-X',item.path==='islamic-books.html'?'islamic-books-catalog.js':item.path&&sitePages.has(item.path)?item.path:'texts/'+item.key.slice(-3)+'.json');
  }chat.append(box);chat.scrollTop=chat.scrollHeight}
 function manualSearch(){const box=document.createElement('div');box.className='dxa-sources';const a=document.createElement('a');a.href=url('search-all.html');a.textContent='নিজে কুরআন, ২৮ হাদিস সংগ্রহ ও বইয়ের তালিকায় খুঁজুন ↗';a.target='_blank';a.rel='noopener noreferrer';box.append(a);chat.append(box);}
 // A share link is a clearly labelled, user-controlled excerpt in the URL
 // fragment; it is not a server-stored or authenticated AI answer.
 function shareAnswer(question,data){
  if(!data.grounded||!Array.isArray(data.sources)||!data.sources.length)return;
  const trim=(v,n)=>{const chars=[...String(v||'')];return chars.length>n?chars.slice(0,n).join('')+'…':chars.join('')};
  const docs=data.sources.slice(0,3).map(item=>{
   let href='';if(item.type==='quran-surah'&&Number.isInteger(item.surah))href='https://ebrahim-ead.github.io/ead/quran.html#'+item.surah;
   else if(item.type==='quran'&&Number.isInteger(item.surah)&&Number.isInteger(item.verse))href='https://ebrahim-ead.github.io/ead/quran.html#'+item.surah+':'+item.verse;
   else if(item.type==='hadith'&&/^(bukhari|muslim|abu-dawud|tirmidhi|nasai|ibn-majah|mishkat)$/.test(item.book||'')&&Number.isInteger(item.chapter)&&Number.isInteger(item.hadith))href='https://ebrahim-ead.github.io/ead/hadith.html#'+item.book+':'+item.chapter+':'+item.hadith;
   else if(/^[a-f0-9]{14}$/.test(item.key||''))href=url('read.html?k='+item.key);
   else if(sitePages.has(item.path))href=url(item.path);
   return href?{title:(Number.isInteger(item.number)?'['+item.number+'] ':'')+trim(item.title,100),href}:null;
  }).filter(Boolean);
  if(!docs.length)return;
  const dataText=JSON.stringify({v:1,q:trim(question,300),a:trim(data.answer,1000),sources:docs});
  const bytes=new TextEncoder().encode(dataText);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
  const link=url('assistant-share.html')+'#'+btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const message='প্রশ্ন: '+trim(question,300)+'\n\nএআই উত্তরের অংশ — যাচাই প্রয়োজন:\n'+trim(data.answer,350)+'\n\nউৎস: '+docs.map(x=>x.title).join(', ')+'\nসম্পূর্ণ শেয়ার করা অংশ ও উৎস: '+link;
  const box=document.createElement('div');box.className='dxa-share';const note=document.createElement('span');note.textContent='শেয়ার লিংকে প্রশ্ন ও উত্তরের অংশ থাকবে; ব্যক্তিগত তথ্য থাকলে শেয়ার করবেন না। লিংকটি সম্পাদনযোগ্য, উৎস যাচাই করুন।';box.append(note);
  const wa=document.createElement('a');wa.textContent='WhatsApp';wa.href='https://wa.me/?text='+encodeURIComponent(message);wa.target='_blank';wa.rel='noopener noreferrer';box.append(wa);
  if(typeof navigator!=='undefined'&&typeof navigator.share==='function'){const button=document.createElement('button');button.type='button';button.textContent='Messenger / আরও';button.addEventListener('click',()=>{try{navigator.share({title:'DAWAH X · AI উত্তরের অংশ',text:message}).catch(()=>{})}catch(_){}});box.append(button)}
  chat.append(box);
 }
 async function requestAnswer(payload){
  // Keep the most recent complete turns while respecting the Worker's byte limit.
  payload={...payload,history:payload.history.slice()};let encoded=JSON.stringify(payload);
  while(payload.history.length&&new TextEncoder().encode(encoded).length>15000){payload.history.splice(0,2);encoded=JSON.stringify(payload)}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),120000);let res;
  try{res=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:encoded,signal:controller.signal})}finally{clearTimeout(timer)}
  if(!res.ok){
   if(res.status===502){try{const data=await res.json();if(data.error_code==='model_unavailable'&&Array.isArray(data.candidates)){const error=Error('model_unavailable');error.candidates=data.candidates.slice(0,6);error.partial=data.partial===true;error.quota=data.model_reason==='quota';error.guidance=typeof data.answer==='string'?data.answer:'';throw error}}catch(error){if(error.message==='model_unavailable')throw error}}
   throw Error(String(res.status));
  }return res.json();
 }
 function modeLabel(mode){const el=document.createElement('div');el.className='dxa-mode';el.textContent=mode==='chat'?'সাধারণ আলাপ · সাইটের উৎসভিত্তিক নয়':mode==='source_quote'?'কাছাকাছি প্রশ্নের মূল লেখা · প্রযোজ্যতা যাচাই করা হয়নি':mode==='failed'?'উৎস অনুসন্ধান সম্পূর্ণ হয়নি':mode==='verification'?'উত্তর যাচাই করা যায়নি':mode==='no-source'?'খুঁজে পাওয়া উৎসে পর্যাপ্ত তথ্য নেই':'প্রাপ্ত উৎসভিত্তিক উত্তর';chat.append(el)}

 // «টিমের সাথে কথা বলুন» — a real conversation with a person, not one answer.
 // Offered only when the Worker has just said the team is online, and only on an
 // honest refusal. The visitor opts in once; from then on every turn is written to
 // the transcript the team reads, and the team's turns appear here, labelled as
 // theirs. The visitor can end it at any time, and fifteen quiet minutes end it too.
 let livePoll=0,liveToken='',liveSince=0,liveEnded=false;
 function stopLivePoll(){if(livePoll){clearTimeout(livePoll);livePoll=0}}
 async function askLive(action,extra){
  const res=await fetch(API_URL+'/questions/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra})});
  const data=await res.json().catch(()=>({}));
  if(res.status===429)throw Object.assign(Error('429'),{code:'rate_limit',retry:Number(data.retry_after)||30});
  if(!res.ok)throw Object.assign(Error('failed'),{code:String(data.error||'failed')});
  return data;
 }
 function offerLive(question,config,aiNote){
  stopLivePoll();liveToken='';liveSince=0;liveEnded=false;
  const box=document.createElement('div');box.className='dxa-live';
  const intro=document.createElement('p');intro.className='dxa-live-note';
  intro.textContent='টিমের একজন এখন অনলাইন আছেন। চাইলে এই কথোপকথনটি তাঁর সাথে চালিয়ে যেতে পারেন — আপনার পরের প্রশ্নের উত্তরও তাঁরা দিতে পারবেন।';
  const consent=document.createElement('p');consent.className='dxa-live-note dxa-live-consent';
  consent.textContent='সম্মতি দিলে এখনকার এই কথোপকথন (আপনার প্রশ্ন, এআই-এর উত্তর) DAWAH X টিম পড়তে পারবেন এবং উত্তর দিতে পারবেন। কথোপকথন জমা থাকে সর্বোচ্চ ১৫ মিনিট নিষ্ক্রিয় থাকা পর্যন্ত; আপনি যেকোনো সময় «কথোপকথন শেষ করুন» চাপতে পারেন। ব্যক্তিগত তথ্য লিখবেন না।';
  const button=document.createElement('button');button.type='button';button.className='dxa-live-go';
  button.textContent='সম্মতি দিয়ে টিমের সাথে কথা বলুন';
  const note=document.createElement('p');note.className='dxa-live-note';note.setAttribute('role','status');
  box.append(intro,consent,button,note);chat.append(box);
  const askLink=()=>{const p=document.createElement('p');p.className='dxa-live-note';
   p.append('পরে উত্তর চাইলে ');const a=document.createElement('a');a.href=url('ask.html');a.textContent='টিমকে প্রশ্ন পাঠান';p.append(a,' পাতাটি ব্যবহার করুন।');return p};
  const gapMs=Math.max(6000,Number(config&&config.poll_ms)||12000);
  // Ending it in one place: the poll stops, the chat stops sending to the team, and
  // the visitor is told plainly why nothing more will arrive.
  const finish=text=>{stopLivePoll();liveEnded=true;liveDetach();note.textContent=text;box.append(askLink());button.hidden=true;};
  const showTeam=text=>{
   const label=document.createElement('div');label.className='dxa-live-label';
   label.textContent='টিমের লেখা উত্তর · যাচাইকৃত উৎস নয়';
   const said=bubble(text,'assistant');
   said.after(label);
   chat.scrollTop=chat.scrollHeight;
  };
  // The visitor's next turn: written to the transcript, then the chat waits for the
  // team's reply. Failure here must never look like a sent message.
  const say=async(text)=>{
   try{
    const done=await askLive('say',{token:liveToken,text});
    liveSince=Number(done.at)||liveSince;
    note.textContent='টিম পড়ছেন… উত্তর এলে এখানেই আসবে।';
    poll();
    return true;
   }catch(error){
    send.disabled=false;
    if(error.code==='expired'||error.code==='closed'){finish('কথোপকথনটি বন্ধ হয়ে গেছে — টিমের সাথে যোগাযোগ রাখা যায়নি।');return false}
    note.textContent='আপনার বার্তাটি পাঠানো যায়নি — আবার লিখুন।';
    return false;
   }
  };
  const poll=async()=>{
   if(liveEnded)return;
   if(panel.hidden){stopLivePoll();return}
   try{
    const data=await askLive('status',{token:liveToken,since:liveSince});
    if(data.state==='closed'){finish('টিম কথোপকথনটি শেষ করেছেন। পরে আবার চেষ্টা করুন।');return}
    if(data.state!=='open'){finish(data.state==='expired'?'কথোপকথনটি ১৫ মিনিট নিষ্ক্রিয় থাকায় শেষ হয়েছে।':'কথোপকথনটি আর নেই।');return}
    if(Array.isArray(data.turns)&&data.turns.length){
     for(const turn of data.turns)showTeam(String(turn.text||''));
     liveSince=Number(data.since)||liveSince;
     note.textContent='টিমের সাথে কথোপকথন চলছে — আপনার পরের প্রশ্ন লিখুন।';
    }
    livePoll=setTimeout(poll,gapMs);
   }catch(error){
    const wait=error.code==='rate_limit'?Math.max(12000,(Number(error.retry)||30)*1000):gapMs*2;
    livePoll=setTimeout(poll,wait);
   }
  };
  button.addEventListener('click',async()=>{
   button.disabled=true;note.textContent='কথোপকথন শুরু হচ্ছে…';
   try{
    const data=await askLive('ask',{question,aiNote});
    if(data.online===false||data.error==='offline'){
     // The switch went off between the reply and the press: say so instead of
     // leaving a transcript nobody is reading.
     note.textContent='টিম এইমাত্র অফলাইন হয়েছেন। এখনই কথা বলা যাবে না।';
     box.append(askLink());button.hidden=true;return;
    }
    liveToken=data.token;liveSince=0;liveEnded=false;
    intro.remove();button.hidden=true;
    // The visitor can always stop it. A stopped conversation is stopped for both.
    const endBtn=document.createElement('button');endBtn.type='button';endBtn.className='dxa-live-end';
    endBtn.textContent='কথোপকথন শেষ করুন';
    endBtn.addEventListener('click',async()=>{
     endBtn.disabled=true;
     try{await askLive('close',{token:liveToken})}catch(_){}
     finish('কথোপকথনটি আপনি শেষ করেছেন। নতুন করে শুরু করতে আবার প্রশ্ন করুন।');
    });
    box.appendChild(endBtn);
    note.textContent='টিম আপনার কথোপকথন পড়ছেন… উত্তর এলে এখানেই আসবে।';
    liveAttach(say,text=>finish(text));
    liveResumePoll(()=>{if(!liveEnded&&liveToken)poll()});
    poll();
   }catch(error){
    button.disabled=false;
    note.textContent=error.code==='rate_limit'?'একটু দ্রুত খোলা হচ্ছে; কয়েক সেকেন্ড পরে আবার চেষ্টা করুন।':'কথোপকথন শুরু করা যায়নি — একবার আবার চেষ্টা করুন।';
   }
  });
 }
 // While a conversation is open, the chat's next question belongs to it: it is
 // written to the transcript the team reads, and the assistant does not answer it on
 // its own. A visitor who never pressed the button sees no change at all.
 let liveSend=null,liveStop=null;
 function liveAttach(sendTurn,stopTurn){liveSend=sendTurn;liveStop=stopTurn}
 function liveDetach(){liveSend=null;liveStop=null;stopLivePoll()}
 async function submit(q){q=q.trim();if(!q||busy)return;
  // A conversation with the team is open: the visitor's next question is their next
  // turn, and the team reads it. The assistant does not answer over them, and no
  // search is run for a question that is not going to the model.
  if(liveSend){
   bubble(q,'user');input.value='';
   busy=true;send.disabled=true;if(reset)reset.disabled=true;
   try{await liveSend(q)}finally{busy=false;send.disabled=false;if(reset)reset.disabled=false;if(!panel.hidden)input.focus()}
   return
  }const voiceQuestion=voicePending,sourceFilter='all';voicePending=false;stopSpeech();busy=true;send.disabled=true;if(reset)reset.disabled=true;input.value='';bubble(q,'user');const status=bubble('উত্তর তৈরি হচ্ছে…','status');
  try{
   if(!API_URL)throw Error('unsupported');
   // Search first and send one Worker request per question. The server still
   // independently detects direct numbered lookups and ignores candidates for
   // them; a local index outage must not prevent those exact text lookups.
   status.textContent='প্রাসঙ্গিক উৎস খোঁজা হচ্ছে…';let texts=[],videos=null,siteSearchFailed=false,siteSearchLimited=false,spelling=null;
   const searchQ=searchContext(q),pages=sourceFilter==='all'?pageMatches(searchQ):[];
   if(sourceFilter==='all')try{let result;try{result=await window.dawahxAssistantSearch(searchQ)}catch(_){}if(!result)result=await window.dawahxAssistantSearch(searchQ);if(!result)throw Error('search unavailable');texts=result.texts.slice(0,6);videos=result.videos;siteSearchLimited=result.limited===true;spelling=result.correction||null}catch(_){siteSearchFailed=true}
   status.textContent='প্রাপ্ত উৎস থেকে উত্তর তৈরি হচ্ছে…';
   const data=await requestAnswer({message:q,ids:texts.map(x=>x.k),pages,history,lookupComplete:true,scriptureSearch:true,siteSearchFailed,siteSearchLimited,sourceFilter,privacyNoticeVersion:'multi-v1',unansweredLogging:loggingEnabled(),...(spelling?{searchCorrection:spelling}:{}),allSources:true});
   if(data.direct_lookup===true)spelling=null;
   else if(data.grounded===true&&sourceFilter==='all')sources(texts,videos);
   if(typeof data.answer!=='string'||!data.answer.trim()||!Array.isArray(data.sources)||typeof data.grounded!=='boolean'||(data.grounded&&!data.sources.length))throw Error('unsupported');
   status.remove();if(data.grounded===true&&data.sources.some(s=>s&&s.key))bubble('উত্তরটি উল্লেখিত লেখাগুলোর বক্তব্যের সারাংশ; মতভেদ থাকতে পারে। মূল উৎস যাচাই করুন।','status');const corrected=data.searchCorrection&&typeof data.searchCorrection.from==='string'&&typeof data.searchCorrection.to==='string'?data.searchCorrection:spelling;
   if(corrected&&typeof corrected.from==='string'&&typeof corrected.to==='string')bubble('উৎস খোঁজায় সম্ভাব্য বানান ব্যবহার করা হয়েছে: '+corrected.from+' → '+corrected.to+'। অর্থ ভিন্ন হলে প্রশ্নটি সংশোধন করুন।','status');modeLabel(data.mode==='chat'?'chat':data.mode==='source_quote'?'source_quote':data.grounded?'grounded':data.verification_failed?'verification':data.partial?'failed':'no-source');const answerBubble=bubble(data.answer,'assistant');if(voiceQuestion&&!panel.hidden){if(speakAnswer)speakAnswer(data.answer);else bubble('এই ব্রাউজারে কণ্ঠে উত্তর শোনানোর সুবিধা নেই।','status')}citations(data.sources,data.mode==='source_quote');shareAnswer(q,data);if(data.grounded===false&&data.mode!=='source_quote'&&Array.isArray(data.candidates))citations(data.candidates.slice(0,6),true);if(data.grounded===false&&data.mode!=='chat')manualSearch();if(data.grounded===false&&data.mode!=='chat'&&data.live)offerLive(q,data.live,typeof data.answer==='string'?data.answer:'');if(data.partial===true){const labels={quran:'কুরআন',hadith:'হাদিস',site_search:'সাইটের লেখা খোঁজা',site_pages:'সাইটের তথ্য',articles:'বাছাই করা লেখা',corpus:'সাইটের লেখার সূচি',videos:'ভিডিও তালিকা',books:'বইয়ের তালিকা',direct_lookup:'নির্দিষ্ট আয়াত বা হাদিস'};
    const failed=Array.isArray(data.search_failures)?[...new Set(data.search_failures.filter(x=>Object.prototype.hasOwnProperty.call(labels,x)).map(x=>labels[x]))]:[];
    bubble(failed.length?'এই অংশগুলোতে সমস্যা হয়েছে: '+failed.join(', ')+'। অনুসন্ধান সম্পূর্ণ হয়নি।':'কিছু উৎস এই মুহূর্তে পাওয়া যায়নি; অনুসন্ধান সম্পূর্ণ হয়নি।','status')}if(data.search_limited===true)bubble(data.mode==='chat'?'এই সাধারণ কথায় বিষয়ভিত্তিক উৎস অনুসন্ধান সীমিত ছিল।':'উৎসগুলোতে বিষয়ভিত্তিক অনুসন্ধান সীমিত ছিল; প্রয়োজন হলে বিষয় ও প্রাসঙ্গিক শর্ত স্পষ্ট করে আবার চেষ্টা করুন।','status');if(data.grounded===true&&data.source_coverage){const c=data.source_coverage,names={quran:'কুরআন',hadith:'হাদিস'};
    const missing=Object.keys(names).filter(k=>c[k]==='no_match').map(k=>names[k]),skipped=Object.keys(names).filter(k=>c[k]==='skipped').map(k=>names[k]);
    if(missing.length)bubble('সীমিত অনুসন্ধানে সরাসরি '+missing.join(' ও ')+'ের পাঠ মেলেনি; এর মানে এই নয় যে সেখানে কোনো দলিল নেই।','status');
    if(skipped.length)bubble(skipped.join(' ও ')+'-এ বিষয়ভিত্তিক অনুসন্ধান করা যায়নি।','status')}
   if(data.snapshot_search===true)bubble('কিছু অনুসন্ধান বা উৎসে বিকল্প স্থির সংস্করণ ব্যবহার হয়েছে; বর্তমান সাইটের পাঠ ভিন্ন হতে পারে। বিকল্প পাঠ ব্যবহার হলে উৎসের পাশে সংস্করণের লিংক দেওয়া আছে।','status');
   if(data.incomplete===true)bubble('উত্তর সম্পূর্ণ করা যায়নি। প্রশ্নটি ছোট অংশে ভাগ করে আবার করুন।','status');
   // Start a long answer at its beginning instead of jumping past it to citations.
   if(answerBubble.offsetHeight>chat.clientHeight*0.7)chat.scrollTop+=answerBubble.getBoundingClientRect().top-chat.getBoundingClientRect().top-8;
   history.push({role:'user',content:q},{role:'assistant',content:data.answer.slice(0,2000)});history=history.slice(-8);
   // The team is in this conversation, so they read what was just answered too.
   // Best effort and silent: a missed copy must never spoil the answer on screen.
   if(liveToken&&!liveEnded)try{await askLive('note',{token:liveToken,text:data.answer.slice(0,1800)})}catch(_){}
  }catch(e){status.remove();if(!input.value)input.value=q;
   if(e.message==='model_unavailable'){
    bubble((e.quota?'এআই সেবা দৈনিক ব্যবহারের সীমা শেষ হয়েছে বলে জানিয়েছে।':'এআই দিয়ে ব্যাখ্যা তৈরির সেবা এখন কাজ করছে না।')+' নিচে সম্ভাব্য উৎস দেওয়া হলো; এগুলো আপনার প্রশ্নের সঠিক উত্তর কি না যাচাই করা হয়নি। মূল লেখা দেখুন বা পরে আবার চেষ্টা করুন।'+(e.guidance?'\n\n'+e.guidance:''),'assistant');
    citations(e.candidates||[],true);if(e.partial)bubble('কিছু উৎসে অনুসন্ধান সম্পূর্ণ হয়নি।','status');manualSearch();
   }else {manualSearch();bubble(e.message==='429'?'অনেকগুলো অনুরোধ এসেছে। একটু পরে আবার চেষ্টা করুন।':e.message==='search'?'সাইটের লেখা এখন খোঁজা যাচ্ছে না। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।':e.message==='unsupported'?'এআই সেবা এখনো হালনাগাদ হয়নি। পরে আবার চেষ্টা করুন, অথবা টিমকে প্রশ্ন পাঠান।':'এখন উত্তর পাওয়া যাচ্ছে না। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন, অথবা টিমকে প্রশ্ন পাঠান।','assistant')}}

  finally{busy=false;send.disabled=false;if(reset)reset.disabled=false;if(!panel.hidden)input.focus()}
 }
 // «নতুন কথোপকথন» ends the live conversation as well: leaving a transcript open
// while the visitor starts somewhere else would show the team a half-finished chat.
 if(reset)reset.addEventListener('click',()=>{
  // Ending a live conversation here also tells the team's console, so it does not
  // sit on a transcript the visitor has already walked away from.
  if(liveStop){try{liveStop('কথোপকথনটি শেষ হয়েছে।')}catch(_){}}
  if(liveToken&&!liveEnded){const token=liveToken;liveEnded=true;try{fetch(API_URL+'/questions/live',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'close',token}),keepalive:true})}catch(_){}}
  liveDetach();
},{capture:true});
form.addEventListener('submit',e=>{e.preventDefault();submit(input.value)});
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}});
 panel.querySelectorAll('.dxa-prompts button').forEach(b=>b.addEventListener('click',()=>submit(b.textContent)));
})();
