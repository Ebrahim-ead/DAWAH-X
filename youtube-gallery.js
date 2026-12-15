(()=>{
  const grid=document.getElementById('video-grid');
  const status=document.getElementById('video-gallery-status');
  const search=document.getElementById('video-search');
  const prev=document.getElementById('video-prev');
  const next=document.getElementById('video-next');
  const pageInput=document.getElementById('video-page-number');
  const pageGo=document.getElementById('video-page-go');
  const pageLabel=document.getElementById('video-page-label');
  if(!grid||!status)return;

  const pageSize=20;
  /* This file is deferred, so document.currentScript is null here; fall back to
     its own tag on the page before falling back to the page address. */
  const scriptUrl=(document.currentScript&&document.currentScript.src)||
    (document.querySelector('script[src$="youtube-gallery.js"]')||{}).src||
    new URL('youtube-gallery.js',location.href).href;
  /* `en-US` forced Latin digits into «মোট ৩২,১৬২টি ভিডিও · পৃষ্ঠা ২ / ১৩৪১»,
     so the gallery counted in digits the rest of the site never uses. */
  const numberFormat=new Intl.NumberFormat('bn-BD');
  const dateFormat=new Intl.DateTimeFormat('bn-BD-u-nu-latn',{month:'long',day:'numeric',year:'numeric',timeZone:'Asia/Dhaka'});
  /* প্রকাশের পর কত দিন «নতুন» ব্যাজ থাকবে — মানটি app.js-এ লেখা (window.DAWAHX_NEW_DAYS)। */
  const NEW_DAYS=window.DAWAHX_NEW_DAYS||3;
  let videos=[];
  let crossLinks=[];
  let page=1;
  let requestedId=new URLSearchParams(location.search).get('v')||'';
  if(!/^[\w-]{11}$/.test(requestedId))requestedId='';
  /* তালিকার অবস্থা (বিষয়, চ্যানেল, খোঁজা, পৃষ্ঠা) ঠিকানার অংশ — বন্ধুকে লিংক
     পাঠালে সে ঠিক একই তালিকা দেখে, আর পেছনের বোতামেও আগের অবস্থায় ফেরা যায়। */
  const boot=new URLSearchParams(location.search);
  const bootText=value=>String(value||'').slice(0,60);
  let topicState=bootText(boot.get('t'));
  let channelState=bootText(boot.get('ch'));
  const bootQuery=bootText(boot.get('q'));
  let userTouched=false; // লিংকের অবস্থা তখনই খাটে, যখন ব্যবহারকারী নিজে কিছু বদলাননি

  /* ===== বিষয় ও চ্যানেলের বোতাম (ফতোয়ার পাতার বিভাগ-বোতামের মতো) =====
     ভিডিওর তালিকায় (youtube-videos.json) কোনো বিভাগ নেই, তাই বিষয় ঠিক হয় শিরোনামের শব্দ মিলিয়ে।
     নিচের তালিকা: [বোতামের নাম, শব্দগুলো]। শব্দের শেষে * = শব্দটি এভাবে শুরু হলেই চলবে; * না থাকলে শব্দটি হুবহু বা
     সাধারণ বিভক্তিসহ (ের, র, ে, তে, কে…) মিলতে হবে। একটি ভিডিও একাধিক বিষয়ে পড়তে পারে; কোনো শব্দ না মিললে শুধু "সব"-এ থাকে।
     বক্তার নামের অংশ (ইউসুফ, ইব্রাহীম, মুফতি, জাকির…) শব্দ হিসেবে দেবেন না — তাতে তাঁর সব ভিডিও ভুল বিষয়ে পড়ে। */
  const VIDEO_TOPICS=[
   ['আক্বীদা','আকীদা* আকিদা* আক্বীদা* আক্বিদা* তাওহীদ* তাওহিদ* তাওহীদ* শিরক* শির্ক* ঈমান* ইমান ইমানদার* কুফর* কুফরী কাফের* সিফাত* তাকদীর* তাকদির* ভাগ্য বিদআত* বিদ\'আত* বেদআত* বিদাত* তহাবিয়্যাহ তাহাবিয়্যাহ ওয়াসিতিয়া* তাওয়াসসুল উসিলা অসিলা মাজার* পীর* তাবিজ* التوحيد العقيدة aqeedah aqidah ইবাদাত* ইবাদত* মানত* জাদু* যাদু* জ্বিন* জিন জিনের tawheed tawhid shirk'],
   ['ছালাত','সালাত* সলাত* স্বলাত* ছালাত* নামাজ* নামায* ওযু* অযু* ওজু* উযু* তায়াম্মুম* গোসল* পবিত্রতা* তাহাজ্জুদ* তারাবী* তারাবি* বিতর* বিতির* সিজদা* সেজদা* রাকাত* রাকআত* আযান* আজান* ইকামত* ইমামতি* মুক্তাদি* মুসল্লি* কসর* কিবলা* জামাআতে কাতার* সুতরা* মাসেহ* হায়েয* হায়েজ* নিফাস* salah salat namaz prayer taraweeh taraaweeh wudu'],
   ['ছিয়াম','রোজা* রোযা* সিয়াম* ছিয়াম* সাওম* রমাদান* রমজান* রমযান* রামাদান* রামাযান* রমাযান* ইফতার* সাহরী* সাহরি* সেহরি* সেহরী* ইতিকাফ* এতেকাফ* ফিতরা* তারাবী* তারাবি* কদর লাইলাতুল শাওয়াল* আশুরা* ramadan ramadhan fasting taraweeh taraaweeh'],
   ['যাকাত ও দান','যাকাত* জাকাত* সদকা* সাদাকা* সাদাক্বা* ছাদাক্বা* সদাকা* দান দানকারী দান-সদকা দান-সাদাকা ফিতরা* উশর* ওশর* ওয়াকফ* zakat zakah sadaqah charity'],
   ['হজ্জ ও কুরবানী','হজ হজ্জ* হজ্ব* হাজী* হাজি উমরা* ওমরা* ওমরাহ* ইহরাম* তাওয়াফ* আরাফা* মিনা মুযদালিফা* যিলহজ্জ* জিলহজ* যিলহজ* কুরবানী* কুরবানি* কোরবানি* কোরবানী* ঈদ ঈদুল* আকিকা* আকীকা* আক্বীক্বা* hajj umrah eid qurbani'],
   ['পরিবার','বিয়ে* বিবাহ* তালাক* স্ত্রী* স্বামী* সন্তান* পিতা পিতা-মাতা* পিতামাতা* মাতা-পিতা* বাবা বাবা-মা* মা-বাবা* পরিবার* পারিবারিক দাম্পত্য* মোহর* দেনমোহর* মোহরানা* নারী* মহিলা* পর্দা* হিজাব* নিকাব* ইদ্দত* সংসার* শ্বশুর* শাশুড়ি* বউ পাত্র* পাত্রী* মাহরাম* প্যারেন্টিং marriage family women hijab'],
   ['লেনদেন','সুদ সুদী সুদি সুদভিত্তিক ঘুষ* ব্যবসা* ব্যাংক* ব্যাংকিং ঋণ* লোন* টাকা* চাকরি* চাকুরি* চাকুরী* চাকরী* বেতন* ইনকাম* উপার্জন* অর্থনীতি* বীমা* ইন্স্যুরেন্স* ইন্সুরেন্স* শেয়ারবাজার* কিস্তি* লেনদেন* ক্রয়* বিক্রয়* বিক্রি* বেচাকেনা* উত্তরাধিকার* মিরাস* মীরাস* ওয়ারিশ* সম্পত্তি* সম্পদ* রিযিক* রিজিক* মুদারাবা* ক্রিপ্টো* বিটকয়েন* ফ্রিল্যান্স* economics banking riba'],
   ['কুরআন','কুরআন* কোরআন* ক্বুরআন* তাফসীর* তাফসির* সূরা* সুরা সুরাহ সূরাহ আয়াত* তিলাওয়াত* তেলাওয়াত* হিফজ* হিফয* হাফেজ* হাফেয* তাজবীদ* তাজবিদ* উলুমুল কুরআনুল quran qur\'an tafsir tafseer surah القرآن'],
   ['হাদীছ','হাদীস* হাদিস* হাদীছ* বুখারী* বুখারি* মিশকাত* তিরমিযী* তিরমিজি* নাসাঈ* সুন্নাহ* সুন্নাত* সুন্নত* রিয়াযুস রিয়াদুস বুলুগুল সিহাহ* মুহাদ্দিস* hadith hadeeth sunnah bukhari البخاري السنة'],
   ['সীরাত ও ইতিহাস','নবী* রাসূল* রাসুল* সাহাবী* সাহাবি* সাহাবা* সাহাবায়ে সীরাত* সিরাত* ইতিহাস* ইতিবৃত্ত* জীবনী* খলিফা* খলীফা* খিলাফত* হিজরত* বদর* উহুদ* মিরাজ* মেরাজ* prophet seerah sahaba history'],
   ['আখিরাত','মৃত্যু* মৃত মারা কবর* জানাযা* জানাজা* দাফন* কাফন* জান্নাত* জাহান্নাম* কিয়ামত* কেয়ামত* ক্বিয়ামত* আখিরাত* আখেরাত* পরকাল* হাশর* দাজ্জাল* ইয়াজুজ* শাফায়াত* পুলসিরাত* বারযাখ* মীযান* ঈসালে ইসালে death jannah hereafter'],
   ['দোয়া ও আত্মশুদ্ধি','দোয়া* দুআ* দু\'আ* দু‘আ* যিকর* যিকির* জিকির* ইস্তিগফার* ইস্তেগফার* দরুদ* দরূদ* রুকইয়া* রুকিয়া* ঝাড়ফুঁক* তাওবা* তওবা* গুনাহ* পাপ* আত্মশুদ্ধি* তাকওয়া* তাক্বওয়া* অন্তর সবর* ধৈর্য* শোকর* আখলাক* চরিত্র* আদব* হিংসা* অহংকার* গীবত* গিবত* রিয়া ইখলাস* dua dhikr zikr tawbah'],
   ['দাওয়াত ও ধর্মতত্ত্ব','দাওয়াত* দাওয়াহ* দাঈ* নাস্তিক* নাস্তিকতা* সংশয়* স্রষ্টা* সৃষ্টিকর্তা* খ্রিস্টান* খৃষ্টান* খ্রিষ্টান* হিন্দু* বৌদ্ধ* ইহুদি* ইহুদী* বাইবেল* বেদ ধর্মগ্রন্থ* তুলনামূলক অমুসলিম* বিজ্ঞান* বিবর্তন* কাদিয়ানী* কাদিয়ানি* শিয়া* dawah christianity hinduism atheism atheist bible comparative religion science'],
   ['মানহাজ','মানহাজ* মানহায* সালাফ* সালাফী* সালাফি* খারেজী* খারেজি* খাওয়ারিজ* মাযহাব* মাজহাব* হানাফী* হানাফি* মুরজিয়া* তাবলীগ* তাবলিগ* জামায়াত* ইখওয়ান* সুফি* সূফী* সুফী* তাসাউফ* তাকলীদ* তাকলিদ* ফিরকা* ফেরকা* আহলে আহলুস মাদখালী* দেওবন্দ* বেরেলভী* ব্রেলভী* manhaj salafi'],
   ['রাজনীতি','রাজনীতি* রাজনৈতিক গণতন্ত্র* গণতান্ত্রিক ভোট* গণভোট* নির্বাচন* ফিলিস্তিন* গাজা* যুদ্ধ* জিহাদ* জেহাদ* শাসন* শাসক* রাষ্ট্র* সরকার* খিলাফত* খেলাফত* আন্দোলন* হরতাল* বিদ্রোহ* ঐক্য* উম্মাহ* সেক্যুলার* ধর্মনিরপেক্ষ* সংবিধান* আইন* politics'],
   ['ইলম','ইলম* ইল্‌ম* জ্ঞান জ্ঞানার্জন* আলেম* আলিম* উলামা* ওলামা* মাদরাসা* মাদ্রাসা* শিক্ষা* শিক্ষক* ছাত্র* ছাত্রী* তালিবুল* পড়াশোনা* লেখাপড়া* কোর্স* ফতোয়া* ফাতাওয়া* ফিকহ* ফিকহুল উসুল* উসূল* knowledge education students'],
   ['প্রশ্নোত্তর','প্রশ্ন প্রশ্নঃ প্রশ্নোত্তর* সওয়াল* জিজ্ঞাসা* প্রশ্ন-উত্তর* q&a question* answers'],
   ['দারস','দারস* দরস* দারসুল* dars'],
   ['জুমুআর খুৎবা','খুৎবা* খুতবা* খুতবাহ* khutbah khutba'],
  ];
  /* চ্যানেলের বোতাম: youtube-videos.json-এর channelTitle → ছোট নাম (তালিকায় না থাকা চ্যানেল নিজের নামেই দেখায়) */
  const VIDEO_CHANNELS=[
    ['DAWAH X','DAWAH X'],
    ['Professor Dr. Abubakar Muhammad Zakaria','ড. আবু বকর যাকারিয়া'],
    ['Salafi Manhaj 2 · সালাফী মানহাজ','সালাফী মানহাজ 2'],
    ['Peace TV Bangla · PeaceTVprogram','Peace TV Bangla'],
    /* বাংলা নামগুলো সাইটের কানোনিক বানান অনুযায়ী (ভিডিও পাতার ফুটনোট ও
       ফতোয়া ক্যাটালগের সাথে এক) — আত-তাহরীক / আল-ইতিছাম। */
    ['Attahreek TV','আত-তাহরীক টিভি'],
    ['Al-Itisam TV','আল-ইতিছাম টিভি'],
    ['Haramain Bangla TV','হারামাইন বাংলা টিভি'],
    ['As Salafi','আস-সালাফী'],
    // নতুন চ্যানেলের নাম YouTube-এর ফিড থেকেই আসে, তাই এখানে ঠিক সেই নামটাই
    // লিখতে হয় — না মিললে চিপে চ্যানেলের পুরো (ইংরেজি) নামটাই দেখাত।
    ['anZum.Tv24','আন যুম টিভি ২৪'],
    ['Tafseerul Quran','তাফসীরুল কুরআন'],
    ['Shaikh Motiur Rahman Official','শাইখ মোতিউর রহমান'],
    ['Sunnah Solution Official','সুন্নাহ সলিউশন'],
  ];
  /* শিরোনামকে মেলানোর উপযোগী করা: যতিচিহ্ন → ফাঁকা (হাইফেন ও ঊর্ধ্বকমা শব্দের ভেতরে থাকে), ছোট হাতের অক্ষর */
  const vtFold=t=>' '+String(t||'').normalize('NFC').toLowerCase().replace(/[\u200c\u200d]/g,'').replace(/[।,!?|()\[\]{}:;"“”…┇•·\/\\#*~=+<>—–_.]+/g,' ').replace(/\s+/g,' ').trim()+' ';
  /* --- বিষয়ের মিল: একটি দীর্ঘ রেগেক্স নয়, একটি Set --------------------------
     Nineteen unicode regular expressions over 13,898 titles cost about 800 ms of
     blocked main thread on the video page — every scroll and tap during that time
     waits. A word can only match at a word boundary, so the title is split into
     words once and each pattern is asked about one fixed word instead: the same
     answer, without the backtracking. Prefix rules ("নামাজ*") accept any word that
     starts with the stem, which is what `[^ ]*` meant before. */
  const vtRules=VIDEO_TOPICS.map(([label,words])=>{
    const exact=new Set(),prefix=[];
    for(const raw of words.split(/\s+/).filter(Boolean)){
      const word=raw.toLowerCase();
      if(word.endsWith('*'))prefix.push(word.slice(0,-1));else exact.add(word);
    }
    return {label,exact,prefix};
  });
  /* The Bengali endings the old pattern allowed after a topic word, as a plain
     list so a title word can be stripped instead of regex-matched. */
  const VT_SUFFIXES=['ের','র','ে','য়','তে','কে','টি','টা','ও','ই','য়ে','য়ের','দের','গুলো','সমূহ','টাই','টিও'].sort((a,b)=>b.length-a.length);
  const topicsOf=new WeakMap();
  let topicsPresent=null;   /* একবারেই সব ভিডিওর বিষয় গুনে রাখি (হাজারো ভিডিওতে ২২টি রেগেক্স বারবার চালানো নয়) */
  const videoTopics=video=>{
    let list=topicsOf.get(video);
    if(list)return list;
    const words=vtFold(video.title).split(' ');
    list=[];
    for(const rule of vtRules){
      let hit=false;
      for(const word of words){
        if(rule.exact.has(word)){hit=true;break}
        /* «নামাজ» লিখলে «নামাজের», «নামাজে», «নামাজটি»-ও ধরা পড়ে */
        for(const suffix of VT_SUFFIXES){
          if(word.length>suffix.length&&word.endsWith(suffix)&&rule.exact.has(word.slice(0,-suffix.length))){hit=true;break}
        }
        if(!hit)for(const stem of rule.prefix){if(word.startsWith(stem)){hit=true;break}}
        if(hit)break;
      }
      if(hit)list.push(rule.label);
    }
    topicsOf.set(video,list);
    return list;
  };
  let topic=topicState;     // '' = সব বিষয়
  let channel=channelState; // '' = সব চ্যানেল (মান: channelTitle)
  const channelName=title=>(VIDEO_CHANNELS.find(row=>row[0]===title)||[0,title])[1];

  /* বোতামের সারি: পাতায় #video-filters না থাকলে সার্চ-বক্সের ঠিক পরে তৈরি হয় */
  const gallery=document.getElementById('video-gallery');
  let filters=document.getElementById('video-filters');
  if(!filters&&gallery){
    filters=document.createElement('div');filters.id='video-filters';filters.className='video-filters';
    const controls=gallery.querySelector('.video-gallery-controls');
    if(controls)controls.after(filters);else grid.before(filters);
  }
  function chip(label,value,current){
    const b=document.createElement('button');
    b.type='button';b.className='chip'+(value===current?' on':'');b.dataset.value=value;b.textContent=label;
    b.setAttribute('aria-pressed',String(value===current));
    /* A long channel name is ellipsised inside its pill; the full name stays
       readable on hover and to a screen reader. */
    b.title=label;b.setAttribute('aria-label',label);
    return b;
  }
  function chipRow(kind,name,items,current){
    const row=document.createElement('div');row.className='video-filter-row';
    const title=document.createElement('span');title.className='video-filter-name';title.id='video-filter-'+kind;title.textContent=name;
    const head=document.createElement('div');head.className='video-filter-head';head.append(title);
    const hint=document.createElement('span');hint.className='video-scroll-hint';hint.textContent='পাশে সরিয়ে আরও দেখুন ↔';head.append(hint);
    const box=document.createElement('div');box.className='qchips video-chips';box.dataset.kind=kind;box.setAttribute('role','group');box.setAttribute('aria-labelledby',title.id);
    box.append(chip('সব','',current),...items.map(item=>chip(item[1],item[0],current)));
    row.append(head,box);
    return row;
  }
  /* তালিকা লোড হওয়ার আগে সব বোতাম দেখায় (পাতা যেন লাফ না দেয়); লোডের পরে যে বিষয়/চ্যানেলে একটিও ভিডিও নেই সেটি বাদ পড়ে */
  function drawFilters(){
    if(!filters)return;
    // পেছনে বিষয় গণনা শেষ হলেও মোবাইলের আড়াআড়ি স্ক্রল-অবস্থান যেন হারিয়ে না যায়।
    const offsets=new Map([...filters.querySelectorAll('.video-chips')].map(box=>[box.dataset.kind,box.scrollLeft]));
    const loaded=videos.length>0;
    let topicItems;
    if(!loaded||!topicsPresent){
      topicItems=VIDEO_TOPICS.map(row=>[row[0],row[0]]);
    }else{
      topicItems=VIDEO_TOPICS.map(row=>row[0]).filter(label=>topicsPresent.has(label)).map(label=>[label,label]);
    }
    /* প্যানেল থেকে যোগ করা ভিডিওর কোনো চ্যানেল নেই, তাই বাছাইয়ের তালিকায়ও আসে না। */
    const names=loaded?[...new Set(videos.filter(video=>!video.ownerAdded).map(video=>video.channelTitle).filter(Boolean))]:VIDEO_CHANNELS.map(row=>row[0]);
    /* হেডারের "চারটি YouTube চ্যানেলের ভিডিও" — চ্যানেল যোগ/বাদ হলে সংখ্যাটা নিজেই বদলাবে */
    const headNote=document.querySelector('.channel-left small');
    if(headNote&&names.length)headNote.textContent=names.length+'টি YouTube চ্যানেলের ভিডিও';
    const order=title=>{const i=VIDEO_CHANNELS.findIndex(row=>row[0]===title);return i<0?VIDEO_CHANNELS.length:i;};
    const channelItems=names.sort((a,b)=>order(a)-order(b)).map(title=>[title,channelName(title)]);
    if(loaded){if(topic&&!topicItems.some(item=>item[0]===topic))topic='';if(channel&&!names.includes(channel))channel='';}
    const note=document.createElement('p');note.className='video-filter-note';
    note.textContent='বিষয়গুলো ভিডিওর শিরোনামের শব্দ দেখে সাজানো; যে ভিডিওর শিরোনামে বিষয়ের শব্দ নেই সেটি শুধু «সব»-এ থাকে।';
    const rows=[chipRow('topic','বিষয়',topicItems,topic)];
    if(channelItems.length>1)rows.push(chipRow('channel','চ্যানেল',channelItems,channel));
    filters.replaceChildren(...rows,note);
    filters.querySelectorAll('.video-chips').forEach(box=>{box.scrollLeft=offsets.get(box.dataset.kind)||0});
  }
  /* বিষয় গণনা একটানা হাজারো ভিডিওতে না চালিয়ে ছোট কাজে ভাগ করি — প্রথম কার্ড আগে দেখা যায়। */
  function prepareTopics(){
    const current=videos,present=new Set();let i=0;
    function batch(){
      if(videos!==current)return;
      const start=performance.now();let processed=0;
      while(i<current.length&&processed<75&&(processed===0||performance.now()-start<8)){
        for(const label of videoTopics(current[i++]))present.add(label);processed++;
      }
      if(i<current.length){setTimeout(batch,0);return}
      topicsPresent=present;
      const active=document.activeElement,kind=active?.closest?.('[data-kind]')?.dataset.kind,value=active?.dataset?.value;
      const hadTopic=Boolean(topic);drawFilters();
      if(hadTopic)render();
      if(kind&&value!==undefined){const box=filters?.querySelector('[data-kind="'+kind+'"]');[...box?.querySelectorAll('button.chip')||[]].find(b=>b.dataset.value===value)?.focus({preventScroll:true})}
    }
    setTimeout(batch,0);
  }
  filters?.addEventListener('click',event=>{
    const b=event.target.closest('button.chip');if(!b)return;
    const kind=b.closest('[data-kind]')?.dataset.kind,value=b.dataset.value||'';
    requestedId='';
    userTouched=true;
    if(kind==='topic')topic=value;else if(kind==='channel')channel=value;else return;
    b.parentElement.querySelectorAll('button.chip').forEach(other=>{const on=other===b;other.classList.toggle('on',on);other.setAttribute('aria-pressed',String(on));});
    page=1;
    sync();
    if(videos.length)render(); // তালিকা লোডের আগে চাপলে বাছাইটি মনে থাকে, লোড হলে খাটে
  });
  drawFilters();

  const baseUrl=new URL('.',scriptUrl);
  const remoteThumb=(id,size='hqdefault')=>`https://i.ytimg.com/vi/${encodeURIComponent(id)}/${size}.jpg`;
  function thumbUrl(video){
    const value=String(video.thumbnail||'');
    if(!value)return remoteThumb(video.id);
    if(/^https:\/\//i.test(value))return value;
    // Local thumbnail files (video-thumb-<id>.jpg) are stored with lowercase names.
    return new URL(value.toLowerCase(),baseUrl).href;
  }
  const normalize=value=>String(value||'').normalize('NFC').toLocaleLowerCase().replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d))).replace(/\s+/g,' ').trim();
  const searchText=new WeakMap();
  function matchingVideos(){
    const terms=normalize(search?.value).split(' ').filter(Boolean);
    let list=requestedId?videos.filter(video=>video.id===requestedId):videos;
    if(channel)list=list.filter(video=>video.channelTitle===channel);
    if(topic)list=list.filter(video=>videoTopics(video).includes(topic));
    if(!terms.length)return list;
    return list.filter(video=>{
      let text=searchText.get(video);
      if(text===undefined){text=normalize(`${video.title} ${video.channelTitle||''}`);searchText.set(video,text);}
      return terms.every(term=>text.includes(term));
    });
  }

  function makeCard(video){
    const article=document.createElement('article');
    article.className='video-card';
    article.setAttribute('data-reveal','');

    const button=document.createElement('button');
    button.type='button';
    button.className='video-preview';
    button.dataset.videoId=video.id;
    button.dataset.videoTitle=video.title;
    button.setAttribute('aria-label',video.title+' — ভিডিওটি এই পেজে চালান');

    const image=document.createElement('img');
    image.loading='lazy';
    image.decoding='async';
    // বোতামের অ্যাক্সেসিবল নামে শিরোনাম আছে; ছবিটি সেই নামের পুনরাবৃত্তি নয়।
    image.alt='';
    /* ছবি আসার আগেই কার্ডের জায়গা ঠিক থাকে, তাই তালিকা লোডের সময় লাফায় না */
    image.width=480; image.height=270;
    image.addEventListener('error',()=>{
      if(!image.dataset.fallback){image.dataset.fallback='1';image.src=remoteThumb(video.id,'mqdefault');return}
      image.hidden=true;button.classList.add('thumb-unavailable');
    });
    const thumbLoaded=()=>{image.classList.add('is-loaded');button.classList.add('has-thumb')};
    image.addEventListener('load',thumbLoaded);
    image.src=thumbUrl(video);
    if(image.complete&&image.naturalWidth)thumbLoaded();
    button.append(image);
    const play=document.createElement('span');play.className='video-play';play.setAttribute('aria-hidden','true');play.textContent='▶';button.append(play);

    const info=document.createElement('div');
    info.className='video-info';
    const heading=document.createElement('h2');
    heading.textContent=video.title;
    const note=document.createElement('span');
    note.className='video-inline-note';
    note.textContent='ভিডিওটি এই পেজেই চলবে';
    /* ক্যাটালগের ভিডিওর চ্যানেলের নাম আগের মতোই থাকে; প্যানেল থেকে যোগ করা
       ভিডিওর কোনো চ্যানেলই নেই, তাই সেখানে ব্যাজটুকুও তৈরি হয় না। */
    if(video.channelTitle){
      const channel=document.createElement('span');
      channel.className='video-channel-label';
      channel.textContent=video.channelTitle;
      info.append(channel);
    }
    info.append(heading);
    if(video.publishedAt){
      const time=document.createElement('time');
      time.dateTime=video.publishedAt;
      const date=new Date(video.publishedAt);
      if(!Number.isNaN(date.getTime())){
        time.textContent=dateFormat.format(date);
        time.title=video.publishedAt;
      }
      info.append(time);
    }else if(video.ownerAdded&&video.addedAt){
      /* প্রকাশের তারিখ অজানা — যোগ করার দিনটাই দেখানো হয়, স্পষ্ট লেবেলসহ। */
      const time=document.createElement('time');
      const date=new Date(video.addedAt*1000);
      time.dateTime=date.toISOString();
      time.textContent=dateFormat.format(date)+' যোগ হয়েছে';
      info.append(time);
    }else{
      /* তারিখ সত্যিই অজানা (ব্যাকফিল করা পুরোনো আর্কাইভের বড় অংশ) — ফাঁকা রাখার
         চেয়ে স্পষ্ট করে লেখা হয়; কোনো তারিখ অনুমান করা হয় না। */
      const time=document.createElement('time');
      time.textContent='তারিখ অজানা';
      time.title='ইউটিউব ফিডে এই ভিডিওর প্রকাশের তারিখ পাওয়া যায়নি';
      info.append(time);
    }
    info.append(note);
    const find=document.createElement('button');find.type='button';find.className='tool-btn video-find-texts';find.textContent='মিল থাকতে পারে এমন লেখা খুঁজুন';
    const results=document.createElement('div');results.className='video-related-texts';results.setAttribute('aria-live','polite');
    find.addEventListener('click',async()=>{find.disabled=true;results.textContent='খোঁজা হচ্ছে…';
      try{const query=video.title.split(/[?|│┇]/u)[0].trim().slice(0,160);const found=await SUGGEST.find(query||video.title.slice(0,160));if(!found)throw Error();results.replaceChildren();
        if(!found.texts.length)results.textContent='শিরোনামের শব্দে কোনো লেখা পাওয়া যায়নি।';
        else{const note=document.createElement('small');note.textContent='শিরোনামের শব্দে পাওয়া ফল; বিষয় মিলিয়ে দেখুন।';results.append(note);
         found.texts.forEach(t=>{const a=document.createElement('a');a.href='s/'+encodeURIComponent(t.k)+'.html';a.textContent=t.title;results.append(a)})}
      }catch(_){results.textContent='খোঁজা যায়নি। সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।'}finally{find.disabled=false}
    });info.append(find,results);
    const related=crossLinks.find(x=>x.id===video.id);
    if(related&&Array.isArray(related.texts)){
      const section=document.createElement('div');section.className='video-related-texts';
      const label=document.createElement('b');label.textContent='একই বিষয়ে লেখা';section.append(label);
      related.texts.forEach(item=>{if(!/^[0-9a-f]{14}$/.test(item.k))return;const a=document.createElement('a');a.href='s/'+item.k+'.html';a.textContent=String(item.t||'').replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d)));section.append(a)});
      info.append(section);
    }
    /* প্রকাশের পর ৩ দিন «নতুন» ব্যাজ — তালিকা নিজে থেকেই আপডেট হয় বলে পাঠক নতুন ভিডিও চিনতে পারেন।
       প্যানেল থেকে যোগ করা ভিডিওর প্রকাশের সময় অজানা থাকতে পারে, তাই সেটি যোগ করার
       সময়কেই গোনা হয়: নতুন কিছু যোগ করলে পাঠক সেটি «নতুন» হিসাবে দেখেন। */
    const badgeFrom=video.publishedAt||(video.addedAt?new Date(video.addedAt*1000).toISOString():'');
    if(badgeFrom){
      const age=Date.now()-Date.parse(badgeFrom);
      if(age>-86400000&&age<NEW_DAYS*86400000){
        const badge=document.createElement('span');
        badge.className='video-new';
        badge.textContent='নতুন';
        button.setAttribute('aria-label','নতুন — '+video.title+' — ভিডিওটি এই পেজে চালান');
        button.append(badge);
      }
    }
    /* শেয়ার — এক চাপে ভিডিওর লিংক WhatsApp-এ, বা Facebook-এ। গ্যালারির ভেতরে
       ভিডিওর নিজের ঠিকানা নেই (এক পাতায় হাজারো ভিডিও), তাই লিংকটি ইউটিউবের
       ভিডিওর; শিরোনামসহ। নতুন জানালা, noopener — কোনো ট্র্যাকিং যোগ হয় না। */
    const share=document.createElement('div');
    share.className='video-share';
    const shareLabel=document.createElement('span');
    shareLabel.textContent='শেয়ার:';
    const link='https://www.youtube.com/watch?v='+encodeURIComponent(video.id);
    const text=encodeURIComponent(video.title+'\n'+link);
    const wa=document.createElement('a');
    wa.className='video-share-btn';
    wa.href='https://wa.me/?text='+text;
    wa.target='_blank';wa.rel='noopener noreferrer';
    wa.textContent='WhatsApp';
    const fb=document.createElement('a');
    fb.className='video-share-btn';
    fb.href='https://www.facebook.com/sharer/sharer.php?u='+encodeURIComponent(link);
    fb.target='_blank';fb.rel='noopener noreferrer';
    fb.textContent='Facebook';
    share.append(shareLabel,wa,fb);
    info.append(share);
    article.append(button,info);
    return article;
  }

  /* ছোট একটি ঘর: «একই তালিকা বন্ধুকে পাঠান» আর «যেখানে ছিলেন সেখানে ফিরুন»।
     তালিকা বাছাই/খোঁজার পরেই দেখানো হয় — শুরুর খালি তালিকার জন্য নয়। */
  const actionsRow=document.createElement('p');
  actionsRow.className='video-actions';
  actionsRow.hidden=true;
  const shareButton=document.createElement('button');
  shareButton.type='button';
  shareButton.className='video-action-btn';
  shareButton.textContent='এই তালিকার লিংক কপি করুন';
  const clearButton=document.createElement('button');
  clearButton.type='button';
  clearButton.className='video-action-btn';
  clearButton.textContent='বাছাই মুছে সব দেখুন';
  actionsRow.append(shareButton,clearButton);
  status.after(actionsRow);

  function refreshActions(){
    const filtered=Boolean(topic||channel||String(search?.value||'').trim()||page>1);
    actionsRow.hidden=!filtered;
    clearButton.hidden=!(topic||channel||String(search?.value||'').trim());
  }
  shareButton.addEventListener('click',async()=>{
    sync();
    const url=location.href;
    try{
      if(navigator.share){await navigator.share({title:'DAWAH X — ভিডিও তালিকা',url});return}
      await navigator.clipboard.writeText(url);
      shareButton.textContent='লিংক কপি হয়েছে ✓';
      setTimeout(()=>{shareButton.textContent='এই তালিকার লিংক কপি করুন'},2200);
    }catch(_){
      /* ক্লিপবোর্ড না থাকলে লিংকটি লিখে দেখানো হয় — চুপচাপ কিছু না-ঘটা নয় */
      status.textContent='লিংকটি হাতে কপি করুন: '+url;
    }
  });
  clearButton.addEventListener('click',()=>{
    userTouched=true;topic='';channel='';page=1;
    if(search)search.value='';
    drawFilters();render();sync();
    scrollTo({top:document.getElementById('video-gallery')?.offsetTop||0,behavior:'smooth'});
  });

  /* ঠিকানায় তালিকার অবস্থা লিখি — অথচ পাতা লাফায় না, নতুন ইতিহাস-এন্ট্রিও জমে না */
  function sync(){
    const p=new URLSearchParams(location.search),q=String(search?.value||'').trim().slice(0,60);
    if(topic)p.set('t',topic);else p.delete('t');
    if(channel)p.set('ch',channel);else p.delete('ch');
    if(q)p.set('q',q);else p.delete('q');
    if(page>1)p.set('p',String(page));else p.delete('p');
    if(requestedId)p.set('v',requestedId);else p.delete('v');
    const url=location.pathname+(p.toString()?'?'+p.toString():'')+location.hash;
    try{history.replaceState(history.state,'',url)}catch(_){/* পুরোনো ব্রাউজারে ঠিকানা বদলাবে না, তালিকা ঠিক থাকবে */}
  }

  function render(){
    /* শ্রেণিবিন্যাস শেষ হওয়ার আগেই বিষয় বাছলে অপেক্ষা দেখাই; সব ভিডিও একসাথে না গুনি। */
    if(topic&&!topicsPresent){status.textContent='বিষয় অনুযায়ী ভিডিও সাজানো হচ্ছে…';return}
    const query=normalize(search?.value);
    const matches=matchingVideos();
    const pages=Math.max(1,Math.ceil(matches.length/pageSize));
    page=Math.min(Math.max(1,page),pages);
    const start=(page-1)*pageSize;
    const pageVideos=matches.slice(start,start+pageSize);
    grid.replaceChildren(...pageVideos.map(makeCard));
    grid.dataset.count=String(pageVideos.length);
    /* ছবি লোড হওয়ার সময় শিমার, তারপর ফেড-ইন (CSS-এ এই চিহ্ন দেখে নিয়ম চালু হয়) */
    grid.dataset.fade='1';

    const picked=(topic?' · বিষয়: '+topic:'')+(channel?' · চ্যানেল: '+channelName(channel):'');
    if(!matches.length){
      status.textContent=(topic||channel)?(query?'এই বাছাইয়ে এই নামে কোনো ভিডিও পাওয়া যায়নি':'এই বাছাইয়ে কোনো ভিডিও নেই')+picked+' — অন্য বিষয় বা «সব» বেছে দেখুন।':'এই নামে কোনো ভিডিও পাওয়া যায়নি।';
    }else{
      status.textContent=`মোট ${numberFormat.format(matches.length)}টি ভিডিও · পৃষ্ঠা ${numberFormat.format(page)} / ${numberFormat.format(pages)} · এক পৃষ্ঠায় ${numberFormat.format(pageSize)}টি`+picked+(query?' · খোঁজার ফলাফল':(topic||channel)?'':' · নতুন ভিডিও স্বয়ংক্রিয়ভাবে যোগ হয়');
    }
    if(pageLabel)pageLabel.textContent=`পৃষ্ঠা ${numberFormat.format(page)} / ${numberFormat.format(pages)}`;
    if(pageInput){pageInput.max=String(pages);pageInput.value=String(page);pageInput.disabled=pages<=1;}
    if(prev)prev.disabled=page<=1;
    if(next)next.disabled=page>=pages;
    if(pageGo)pageGo.disabled=pages<=1;
    refreshActions();
    sync();
  }

  function goToPage(value,scroll=false){
    userTouched=true;
    const target=Number.parseInt(value,10);
    if(!Number.isFinite(target)){if(pageInput)pageInput.value=String(page);return;}
    page=target; // render() clamps to the valid range
    render();
    if(scroll)document.getElementById('video-gallery')?.scrollIntoView({behavior:'smooth',block:'start'});
  }

  /* লিংক থেকে আসা খোঁজা ঘরে বসানো হয় — ব্যবহারকারীর নিজের লেখা কোনোদিন ঢেকে যায় না */
  if(bootQuery&&search&&!search.value)search.value=bootQuery;
  const bootPage=Math.max(1,Number.parseInt(boot.get('p'),10)||1);
  if(bootPage>1)page=bootPage;

  let searchTimer;
  search?.addEventListener('input',()=>{requestedId='';userTouched=true;clearTimeout(searchTimer);searchTimer=setTimeout(()=>{page=1;render();sync();},140);});
  prev?.addEventListener('click',()=>goToPage(page-1,true));
  next?.addEventListener('click',()=>goToPage(page+1,true));
  pageGo?.addEventListener('click',()=>goToPage(pageInput?.value,true));
  pageInput?.addEventListener('keydown',event=>{if(event.key==='Enter')goToPage(pageInput.value,true);});

  fetch(new URL('cross-links.json',baseUrl)).then(r=>r.ok?r.json():null).then(data=>{if(Array.isArray(data?.links)){crossLinks=data.links;if(videos.length)render()}}).catch(()=>{});
  /* ভিডিওর লিংক দেওয়ার পর সেটি সাথে সাথেই এখানে দেখাতে হয়। প্যানেল থেকে যোগ করা
     ভিডিও Worker-এর /videos রুটে থাকে, তাই নতুন করে ডিপ্লয় ছাড়াই তালিকায় আসে।
     এটি ব্যর্থ হলেও নিজের ক্যাটালগ আগের মতোই দেখায় — কেবল অতিরিক্ত ভিডিওগুলো থাকে না। */
  const ownerVideosUrl = (window.DAWAHX_API||'https://dawahx-assistant.www-mdrazu55555.workers.dev') + '/videos';
  const ownerVideos = fetch(ownerVideosUrl,{cache:'no-cache'})
    .then(response=>response.ok?response.json():null)
    .then(data=>{
      if(!Array.isArray(data?.videos))return [];
      const now=Math.floor(Date.now()/1000);
      return data.videos
        .filter(entry=>entry&&/^[\w-]{11}$/.test(entry.id||''))
        .map(entry=>({
          id:entry.id,
          title:String(entry.title||'শিরোনামহীন ভিডিও').slice(0,300),
          /* প্যানেল থেকে যোগ করা ভিডিওর চ্যানেলের নাম দেখানো হয় না — শুধু ভিডিওটাই। */
          channelTitle:'',
          publishedAt:String(entry.published_at||''),
          ownerAdded:true,
          // নতুন যোগ করা ভিডিও «নতুন» হিসাবে গোনা হয়, তাই ব্যাজটি দেখায়।
          addedAt:Number(entry.added_at)||now,
        }));
    })
    .catch(()=>[]);
  /* সদ্য প্রকাশিত ভিডিও: GitHub-এর ক্রন ঘড়ি নয়, তাই ভিডিও ছাড়ার কয়েক মিনিটের
     মধ্যে সব সময় আসে না। Worker নিজেই ইউটিউবের ফিড থেকে নতুন আপলোড আনে
     (/new-videos, চার মিনিট ক্যাশ) — সেটি এখানে যোগ হয়। ব্যর্থ হলে নিজের
     ক্যাটালগই আগের মতো দেখায়, কিছু ভাঙে না। */
  const freshUrl=(window.DAWAHX_API||'https://dawahx-assistant.www-mdrazu55555.workers.dev')+'/new-videos';
  const freshVideos=fetch(freshUrl,{cache:'no-cache'})
    .then(response=>response.ok?response.json():null)
    .then(data=>{
      if(!Array.isArray(data?.videos))return [];
      return data.videos
        .filter(entry=>entry&&/^[\w-]{11}$/.test(entry.id||''))
        .map(entry=>({
          id:entry.id,
          title:String(entry.title||'শিরোনামহীন ভিডিও').slice(0,300),
          channelTitle:String(entry.channelTitle||''),
          publishedAt:String(entry.publishedAt||''),
        }));
    })
    .catch(()=>[]);
  /* The catalogue ships in a columnar form (youtube-videos.min.json): the four
     fields the gallery reads are stored once per column, channel names once in a
     table, and no record carries keys. Same videos, same order — 7.53 MB of text
     becomes 5.64 MB and the parse drops with it. If the min file is missing or
     malformed the plain catalogue is fetched instead, so a stale deploy can never
     leave the page with no videos. */
  const readCatalogue=async()=>{
    const minUrl=new URL('youtube-videos.min.json',baseUrl);
    try{
      const response=await fetch(minUrl.href,{cache:'no-cache'});
      if(!response.ok)throw new Error(String(response.status));
      const packed=await response.json();
      const n=Array.isArray(packed?.id)?packed.id.length:0;
      if(!n||!Array.isArray(packed.title)||!Array.isArray(packed.publishedAt))throw new Error('malformed');
      const names=Array.isArray(packed.channels)?packed.channels:[];
      const extras=packed.extra||{};
      const out=new Array(n);
      for(let i=0;i<n;i++){
        const side=extras[i];
        out[i]={
          id:packed.id[i],
          title:packed.title[i],
          publishedAt:packed.publishedAt[i],
          channelTitle:names[packed.channel[i]]||'',
          thumbnail:side&&side[0]!=null?side[0]:undefined,
          ownerAdded:side&&side[1]!=null?!!side[1]:undefined,
          addedAt:side&&side[2]!=null?side[2]:undefined,
        };
      }
      return out;
    }catch(_){
      const catalogUrl=new URL('youtube-videos.json',baseUrl);
      const response=await fetch(catalogUrl.href,{cache:'no-cache'});
      if(!response.ok)throw new Error(`Catalogue request failed (${response.status})`);
      const data=await response.json();
      if(!Array.isArray(data)||!data.length)throw new Error('Catalogue is empty or malformed');
      return data;
    }
  };
  readCatalogue()
    .then(async data=>{
      if(!Array.isArray(data)||!data.length)throw new Error('Catalogue is empty or malformed');
      // The catalogue file also carries fields this gallery never reads (duration,
      // a thumbnail override, owner extras). They are dropped once, here, so the
      // thousands of card records held in memory stay small.
      const slim=data.map(video=>video&&{
        id:video.id,title:video.title,channelTitle:video.channelTitle,publishedAt:video.publishedAt,
        thumbnail:video.thumbnail,ownerAdded:video.ownerAdded,addedAt:video.addedAt
      }).filter(Boolean);
      /* ফাইল নিজেই নতুন→পুরোনো; তবু একবার নিজে সাজানো হয় — ব্যাকফিলের পরে কোনো
         সারির তারিখ মুছে গেলে সে যেন লুকিয়ে কার্ডের মাথায় না বসে (তারিখহীন সব
         সারি শেষে, নিজেদের ক্রম অটুট)। */
      const orderOf=new Map(slim.map((video,index)=>[video,index]));
      slim.sort((a,b)=>{
        const ta=a.publishedAt?Date.parse(a.publishedAt):0;
        const tb=b.publishedAt?Date.parse(b.publishedAt):0;
        return (tb||0)-(ta||0)||orderOf.get(a)-orderOf.get(b);
      });
      const own=slim.filter(video=>/^[\w-]{11}$/.test(video.id||'')&&typeof video.title==='string');
      if(!own.length)throw new Error('No valid video records');
      /* প্যানেল থেকে যোগ করা ভিডিও সবার আগে, তার নিজের ক্রমে; ক্যাটালগে আগেই থাকলে
         দ্বিতীয়বার দেখানো হয় না। */
      const extras=await ownerVideos;
      const fresh=await freshVideos;
      const seen=new Set(own.map(video=>video.id));
      /* তালিকা তারিখ অনুযায়ী সাজানো (নতুন আগে), তাই প্যানেল থেকে যোগ করা ভিডিওও
         শুধু উপরে নয় — তার নিজের প্রকাশের তারিখের জায়গাতেই বসে। তারিখ না থাকলে
         যোগ করার সময়কেই তার অবস্থান ধরা হয় (কোনো ভুয়া তারিখ লেখা হয় না)। */
      const instantOf=video=>{
        const published=Date.parse(video.publishedAt||'');
        if(!Number.isNaN(published))return published;
        return video.addedAt?video.addedAt*1000:0;
      };
      const merged=own.slice();
      const place=(extra)=>{
        if(!extra||seen.has(extra.id))return;
        seen.add(extra.id);
        const at=instantOf(extra);
        let index=0;
        while(index<merged.length&&instantOf(merged[index])>=at)index++;
        merged.splice(index,0,extra);
      };
      /* সদ্য আপলোড হওয়া ভিডিও আগে বসানো হয়: এগুলোই সবচেয়ে নতুন, আর এদের নিজের
         প্রকাশের তারিখ আছে — কোনো বানানো তারিখ নয়।
         প্রতিটি নতুন সারি পুরো তালিকায় খুঁজে বসানো হয়, তাই সারি অনেক হলে সেই কাজ
         বাড়ে (৫০টি সারিতে ~১৩৫ms)। হাতে যোগ করা ভিডিও সাধারণত কয়েকটি; তবু সীমা
         রাখা হয়েছে: ২৪টির বেশি হলে একবারে সাজিয়ে নেওয়া হয়, একটি একটি করে নয়।
         ফল একই — তারিখ যার বড়, সে আগে; সমান তারিখে নিজের আগের ক্রম। */
      if(fresh.length+extras.length>24){
        const accepted=fresh.concat(extras).filter(extra=>{
          if(!extra||seen.has(extra.id))return false;
          seen.add(extra.id);
          return true;
        });
        accepted.sort((a,b)=>instantOf(b)-instantOf(a));
        merged.push(...accepted);
        /* একবার সাজানোই যথেষ্ট; `splice` দিয়ে একই অ্যারেতে ফেরত বসানো হয় না */
        const ordered=merged.slice().sort((a,b)=>instantOf(b)-instantOf(a));
        merged.length=0;
        merged.push(...ordered);
      }else{
        fresh.forEach(place);
        extras.forEach(place);
      }
      videos=merged;
      /* লিংক থেকে আসা পৃষ্ঠা/বাছাই আগে খাটানো হয়; ব্যবহারকারী এর মধ্যে নিজে কিছু
         বদলে ফেললে সেটিই প্রাধান্য পায়। */
      if(!userTouched){
        if(bootPage>1)page=bootPage;
        const wanted=channelState&&merged.some(video=>video.channelTitle===channelState)?channelState:'';
        if(wanted!==channel){channel=wanted;if(!wanted)channelState='';}
      }
      drawFilters();
      render();
      prepareTopics();
    })
    .catch(error=>{
      console.warn('Static YouTube catalogue could not be loaded:',error);
      status.textContent='ভিডিও তালিকা লোড হয়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
      if(prev)prev.disabled=true;if(next)next.disabled=true;if(pageGo)pageGo.disabled=true;if(pageInput)pageInput.disabled=true;
      if(filters)filters.hidden=true; // তালিকা ছাড়া বাছাই করা যায় না
    });
})();
