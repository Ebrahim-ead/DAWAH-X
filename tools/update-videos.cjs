#!/usr/bin/env node
/* নতুন ভিডিও স্বয়ংক্রিয়ভাবে যোগ করা — .github/workflows/update-videos.yml এটি নির্দিষ্ট সময় পরপর চালায়।

   কী করে: tools/video-channels.json-এর প্রতিটি চ্যানেলের পাবলিক আপলোড-ফিড
   (https://www.youtube.com/feeds/videos.xml?channel_id=…, সর্বশেষ ১৫টি ভিডিও; API key লাগে না) পড়ে,
   যে ভিডিও youtube-videos.json-এ নেই সেগুলো তালিকার শুরুতে (নতুনটি আগে) যোগ করে।

   - চ্যানেলের channelId ফাঁকা থাকলে চ্যানেলের পাতা (ও তালিকার একটি পুরনো ভিডিওর পাতা) থেকে বের করে
     video-channels.json-এ লিখে রাখে; পরের বার আর খুঁজতে হয় না।
   - addSince-এর আগের ভিডিও যোগ হয় না (স্থির সংগ্রহে ইচ্ছা করে বাদ রাখা পুরনো ভিডিও যেন ঢুকে না পড়ে)।
   - ফিডের ১৫-এন্ট্রির জানালা সরে গেলে ভিডিও হারায় না: প্রতিটি চ্যানেলের তালিকায় ইতিমধ্যে থাকা
     সর্বশেষ ভিডিও ফিডের চেয়ে পুরোনো হলে tools/video-catchup.cjs দিয়ে পুরো "/videos" তালিকা
     পেছনে হেঁটে হারানো ভিডিওগুলোও আনা হয় (CATCHUP_PER_CHANNEL-সীমা পর্যন্ত)।
   - সরাসরি ভিডিও মুছে ফেলে না; আলাদা audit-videos.cjs অনুপলভ্যতা যাচাই করে। কোনো চ্যানেলের ফিড না পেলে সেটি বাদ দিয়ে বাকিগুলো দেখে;
     ব্যর্থতায় রান "failed" হয় না (প্রতি আধা ঘণ্টায় ইমেইল না আসার জন্য), লগে ::warning:: থাকে।

   চালানো:  node tools/update-videos.cjs          (ফাইল বদলায়)
            node tools/update-videos.cjs --dry    (শুধু দেখায়)
   পরীক্ষা: VIDEO_FIXTURES=<ফোল্ডার> দিলে নেটওয়ার্কের বদলে সেই ফোল্ডারের ফাইল পড়ে (নাম = encodeURIComponent(url))। */
'use strict';
const fs=require('fs'),path=require('path');
/* `hidden()` covers both lists: videos YouTube no longer serves *and* the
   hand-reviewed off-topic ones. Seeding `known` from it means an automated
   backfill can never re-add a clip a person already removed — that is exactly
   what happened once: a scheduled backfill put 41 reviewed clips back and the
   first page filled with party politics again. */
const {hidden}=require('./video-blocklist.cjs');
const {catchUp}=require('./video-catchup.cjs');
const ROOT=path.join(__dirname,'..');
const LIST=path.join(ROOT,'youtube-videos.json');
const CONFIG=path.join(__dirname,'video-channels.json');
const STATS=path.join(ROOT,'stats.json'); // হোমপেজের পরিসংখ্যান (ভিডিওর সংখ্যাটুকু এই স্ক্রিপ্টই হালনাগাদ করে)
const DRY=process.argv.includes('--dry');
const FIXTURES=process.env.VIDEO_FIXTURES||'';
const MAX_NEW=80; // এক রানে এর বেশি নতুন ভিডিও এলে কিছু একটা ভুল — কিছুই যোগ হয় না
const CATCHUP_PER_CHANNEL=Math.max(0,+(process.env.CATCHUP_PER_CHANNEL||60))||60; // প্রতি চ্যানেলে catch-up-এ সর্বোচ্চ নতুন
const CATCHUP_MAX_PAGES=Math.max(1,+(process.env.CATCHUP_MAX_PAGES||8))||8;
const STALE_MS=+(process.env.STALE_HOURS||24)*3600000; // এত পুরোনো "সর্বশেষ" মানে ফিডের জানালা সরে গেছে
const HEADERS={
  'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language':'en-US,en;q=0.9',
  'Cookie':'CONSENT=YES+cb; SOCS=CAI' // ইউরোপের সার্ভার থেকে সম্মতির পাতায় না পাঠানোর জন্য
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const warn=msg=>console.log('::warning::'+String(msg).replace(/\r?\n/g,' '));
const ID_RE=/^[\w-]{11}$/,CH_RE=/^UC[\w-]{22}$/;

async function get(url,tries=3){
  if(FIXTURES){
    const f=path.join(FIXTURES,encodeURIComponent(url));
    if(!fs.existsSync(f))throw new Error('fixture missing: '+url);
    return fs.readFileSync(f,'utf8');
  }
  let last;
  for(let i=0;i<tries;i++){
    if(i)await sleep(1500*i);
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
    try{
      const r=await fetch(url,{headers:HEADERS,redirect:'follow',signal:ctl.signal});
      if(!r.ok)throw new Error('HTTP '+r.status);
      return await r.text();
    }catch(e){last=e;}finally{clearTimeout(timer);}
  }
  throw new Error(url+' → '+(last&&last.message||last));
}

const first=(text,patterns)=>{for(const re of patterns){const m=re.exec(text);if(m&&CH_RE.test(m[1]))return m[1];}return '';};
/* চ্যানেলের পাতা থেকে channelId */
async function idFromHandle(handle){
  if(!handle)return '';
  const html=await get('https://www.youtube.com/'+handle);
  return first(html,[
    /<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/,
    /<meta itemprop="(?:identifier|channelId)" content="(UC[\w-]{22})"/,
    /"externalId":"(UC[\w-]{22})"/,
    /"channelUrl":"https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/
  ]);
}
/* তালিকায় থাকা সেই চ্যানেলের একটি ভিডিওর পাতা থেকে channelId (চ্যানেলের পাতা না পেলে, বা মিলিয়ে দেখতে) */
async function idFromVideo(videoId){
  if(!videoId)return '';
  const html=await get('https://www.youtube.com/watch?v='+videoId);
  return first(html,[
    /"videoDetails":\{[^}]*?"channelId":"(UC[\w-]{22})"/,
    /<meta itemprop="channelId" content="(UC[\w-]{22})"/,
    /<meta itemprop="identifier" content="(UC[\w-]{22})"/
  ]);
}
async function resolveChannelId(channel,videos){
  let byHandle='',byVideo='';
  try{byHandle=await idFromHandle(channel.handle);}catch(e){console.log('  চ্যানেলের পাতা পাওয়া যায়নি: '+e.message);}
  const sample=videos.find(v=>v.channelTitle===channel.title);
  try{byVideo=await idFromVideo(sample&&sample.id);}catch(e){console.log('  ভিডিওর পাতা পাওয়া যায়নি: '+e.message);}
  if(byHandle&&byVideo&&byHandle!==byVideo){
    /* দুই পথে দুই রকম উত্তর — ভুল চ্যানেলের ভিডিও ঢোকার চেয়ে এই চ্যানেলটি এবার বাদ দেওয়া ভালো */
    throw new Error('channelId মিলছে না (চ্যানেলের পাতা '+byHandle+', ভিডিওর পাতা '+byVideo+')');
  }
  const id=byHandle||byVideo;
  if(!id)throw new Error('channelId বের করা যায়নি');
  return id;
}

const decode=s=>String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1')
  .replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16)))
  .replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d))
  .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&')
  .replace(/\s+/g,' ').trim();
const tag=(xml,name)=>{const m=new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>').exec(xml);return m?decode(m[1]):'';};
/* ফিডের <entry>-গুলো → [{id,title,publishedAt,channelId}] */
function parseFeed(xml){
  if(!/<feed[\s>]/.test(xml))throw new Error('ফিড নয়');
  const out=[];
  for(const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)){
    const e=m[1],id=tag(e,'yt:videoId'),title=tag(e,'title'),published=tag(e,'published');
    if(!ID_RE.test(id)||!title)continue;
    const t=Date.parse(published);
    /* YouTube's feed writes «2026-12-12T15:00:07+00:00». The rest of the site —
       the sort in this file, the catalogue's newest-first rule, the fake-date
       audit and the gallery's date reader — expects the «….000Z» form every
       other writer produces. Storing the feed string verbatim put hundreds of
       rows out of order and made audit-fixes.cjs fail on the newest uploads. */
    const iso=Number.isNaN(t)?'':new Date(t).toISOString();
    out.push({id,title,publishedAt:iso,time:Number.isNaN(t)?0:t,channelId:tag(e,'yt:channelId')});
  }
  return out;
}
/* ফিডের গোড়ার <title> চ্যানেলের নিজের নাম (YouTube এটাই পাঠায়) — নতুন চ্যানেলের
   নাম মানুষকে টাইপ করতে হয় না। */
function feedTitle(xml){
  const m=/<feed[\s\S]*?<title[^>]*>([\s\S]*?)<\/title>/.exec(xml);
  const name=m?decode(m[1]).trim():'';
  return name&&name.length<=120?name:'';
}
async function fetchFeed(channelId){
  const urls=['https://www.youtube.com/feeds/videos.xml?channel_id='+channelId,
              'https://www.youtube.com/feeds/videos.xml?playlist_id=UU'+channelId.slice(2)]; // একই তালিকা, আরেক ঠিকানা
  let last;
  for(const url of urls){
    try{
      const xml=await get(url);
      const entries=parseFeed(xml);
      /* ফিডের নিজের নাম চ্যানেলের নাম — নতুন চ্যানেলের নাম হাতে লিখতে হয় না */
      entries.feedTitle=feedTitle(xml);
      return entries;
    }catch(e){last=e;}
  }
  throw last;
}

(async()=>{
  const config=JSON.parse(fs.readFileSync(CONFIG,'utf8'));
  const videos=JSON.parse(fs.readFileSync(LIST,'utf8'));
  if(!Array.isArray(videos)||videos.length<1000)throw new Error('youtube-videos.json ঠিক নেই');

  const since=Date.parse(config.addSince||'')||0;
  let blocked={};try{blocked=JSON.parse(fs.readFileSync(path.join(__dirname,'video-audit-state.json'),'utf8')).blocked||{}}catch(e){if(e.code!=='ENOENT')throw e}
  const known=new Set([...videos.map(v=>v.id),...Object.keys(blocked),...hidden()]);
  const byId=new Map(videos.map(v=>[v.id,v]));
  const fresh=[];let configChanged=false,okChannels=0,patched=0;
  const warnings=[]; // চ্যানেলভিত্তিক সমস্যা — শেষে ::warning:: হিসেবে ছাপা হয়
  const live=[]; // চ্যানেলপ্রতি ফিডের সর্বশেষ ভিডিওর সময় — রান শেষে পিছিয়ে থাকা ধরার জন্য
  /* চ্যানেলপ্রতি "নতুনের সীমা" — ফিডের জানালা সরে গেছে কি না বোঝার জন্য দরকার */
  const byChannel=new Map();
  for(const v of videos){
    const t=Date.parse(v.publishedAt||'')||0;
    const row=byChannel.get(v.channelTitle);
    if(!row)byChannel.set(v.channelTitle,{newest:t,count:1});
    else{row.count++;if(t>row.newest)row.newest=t;}
  }

  for(const channel of config.channels){
    /* নাম এখনো অজানা (নতুন চ্যানেল) — handle থেকে channelId, তারপর ফিডের নিজের নাম।
       আগে এখানেই থেমে যেত, তাই নতুন চ্যানেল যোগ করতে হাতে নাম লিখতে হতো; এখন
       tools/video-channels.json-এ শুধু handle রাখলেই প্রথম রান নিজেই বাকিটা ভরে দেয়। */
    if(channel.handle||channel.channelId)console.log('\n'+(channel.title||channel.handle||channel.channelId));
    try{
      if(!CH_RE.test(channel.channelId||'')){
        channel.channelId=await resolveChannelId(channel,videos);configChanged=true;
        console.log('  channelId: '+channel.channelId);
      }
      const entries=await fetchFeed(channel.channelId);
      if(!channel.title){
        const name=entries.feedTitle||'';
        if(!name)throw new Error('চ্যানেলের নাম পাওয়া যায়নি — backfill-videos.cjs একবার চালান');
        channel.title=name;configChanged=true;
      }
      console.log('  '+channel.title);
      okChannels++;
      let added=0,old=0;
      let newestFeed=0;
      for(const e of entries){
        if(e.channelId&&e.channelId!==channel.channelId)continue; // অন্য চ্যানেলের সারি (হওয়ার কথা নয়)
        if(e.time&&e.time>newestFeed)newestFeed=e.time;
        if(known.has(e.id)){
          /* তালিকায় আছে কিন্তু তারিখ ফাঁকা — ফিডের নির্ভুল তারিখ বসিয়ে দেওয়া */
          const row=byId.get(e.id);
          if(row&&!row.publishedAt&&e.publishedAt){row.publishedAt=e.publishedAt;patched++;}
          continue;
        }
        if(!e.time||e.time<since){old++;continue;}
        known.add(e.id);added++;
        fresh.push({id:e.id,title:e.title,channelTitle:channel.title,publishedAt:e.publishedAt,time:e.time});
      }
      console.log('  ফিডে '+entries.length+'টি · নতুন '+added+'টি'+(old?' · পুরনো বলে বাদ '+old+'টি':''));
      /* ফিডের নিজের নতুনতম/পুরোনোতম সময় (এই রানে যোগ হওয়া ধরার আগেই) */
      let feedNewest=0;
      for(const e of entries)if(e.time&&(!e.channelId||e.channelId===channel.channelId)&&e.time>feedNewest)feedNewest=e.time;
      live.push({title:channel.title,newestFeed:feedNewest||newestFeed,stored:byChannel.get(channel.title)||{newest:0,count:0}});

      const stored=byChannel.get(channel.title)||{newest:0,count:0};
      /* ফিডের সর্বশেষ এন্ট্রির সাথে তালিকার সর্বশেষের ফাঁক বড় হলে কয়েকটি রান বাদ পড়েছে —
         ওই ফাঁকে যেগুলো ফিডের ১৫-এন্ট্রির বাইরে চলে গেছে সেগুলো catch-up-এ খোঁজা হয়।
         ফাঁকটা ফিডের এন্ট্রি ধরে মাপা হয় (এই রানে যোগ হওয়া নয়), নইলে প্রথম রানেই হারানো ভিডিও
         নতুন করে "জানা" হয়ে যায় আর খোঁজা হয় না। */
      const gap=stored.newest&&feedNewest?feedNewest-stored.newest:0;
      const stale=gap>STALE_MS;
      const behind=stored.newest?Math.round((Date.now()-stored.newest)/3600000):null;
      if(stale&&CATCHUP_PER_CHANNEL>0){
        console.log('  ফাঁক '+Math.round(gap/3600000)+' ঘণ্টা (তালিকার সর্বশেষ '+(behind===null?'?':behind+' ঘণ্টা আগের')+
          ', ফিডে নতুন '+new Date(feedNewest).toISOString()+') — catch-up চলছে');
        try{
          const res=await catchUp(channel.channelId,known,CATCHUP_PER_CHANNEL,CATCHUP_MAX_PAGES);
          let got=0;
          for(const it of res.items){
            if(it.time&&it.time<since)continue;       // স্থির সংগ্রহের সীমা মানা
            known.add(it.id);got++;
            /* tালিকায় নতুন সারি ঢুকল, তাই ওই চ্যানেলের "সর্বশেষ" এখন এটিই */
            if(it.time>(stored.newest||0)){stored.newest=it.time;stored.count++;}
            fresh.push({id:it.id,title:it.title||'(শিরোনাম পরে পূরণ হবে)',channelTitle:channel.title,publishedAt:it.publishedAt,time:it.time});
          }
          console.log('  catch-up: '+got+'টি ভিডিও পাওয়া গেল'+(res.truncated?' (সীমা ছোঁয়া — পরের রানে বাকি)':'')+
            ' · '+res.pages+' ধাপ');
          if(!got)console.log('  catch-up: নতুন কিছু নেই — তালিকা হালনাগাদ');
        }catch(e){warnings.push(channel.title+': catch-up ব্যর্থ — '+e.message);}
      }else if(stale){
        warnings.push(channel.title+': ফিডের জানালা সরে গেছে, catch-up বন্ধ (CATCHUP_PER_CHANNEL=0)');
      }
    }catch(e){
      warn(channel.title+': '+e.message);
      live.push({title:channel.title,newestFeed:0,stored:byChannel.get(channel.title)||{newest:0,count:0},error:e.message});
    }
  }
  for(const m of warnings)warn(m);

  if(!okChannels)warn('কোনো চ্যানেলের ফিড পাওয়া যায়নি — এবার কিছু বদলায়নি।');

  /* চ্যানেলপ্রতি "সর্বশেষ সংরক্ষিত" — video-channels.json-এ সংরক্ষিত হয়, আর এখানেই দেখা যায়
     কোন চ্যানেল পিছিয়ে আছে (dry run-এও ছাপা হয়, যাতে আগেই ধরা পড়ে)। */
  const stale=[];
  for(const row of live){
    const stored=row.stored.newest||0,feedNewest=row.newestFeed||0;
    if(row.error)console.log('  '+row.title+': ফিড পাওয়া যায়নি ('+row.error+') — পিছিয়ে আছে কি না বলা যাচ্ছে না');
    if(!stored)continue;
    console.log('  '+row.title+': তালিকায় সর্বশেষ '+new Date(stored).toISOString()+' · '+(row.stored.count||0)+'টি');
    if(row.error)continue;
    /* ফিডে এর চেয়ে নতুন কিছু আছে, কিন্তু তালিকা STALE_MS-এর বেশি পুরোনো — পাইপলাইন পিছিয়ে। */
    if(feedNewest>stored&&Date.now()-stored>STALE_MS){
      stale.push(row.title+' — ফিডে '+new Date(feedNewest).toISOString()+' পর্যন্ত, তালিকায় '+
        new Date(stored).toISOString()+' (ফাইলে '+(row.stored.count||0)+'টি)');
    }
  }
  /* পিছিয়ে থাকা চ্যানেল থাকলে রান সবুজ দেখিয়ে চুপ করে থাকে না — ::error:: হিসেবে জানায়। */
  const report=list=>{
    if(list.length)console.log('::error::ভিডিও পাইপলাইন পিছিয়ে আছে: '+list.join(' · '));
    else if(okChannels)console.log('  সব চ্যানেলের তালিকা হালনাগাদ');
  };
  if(fresh.length>MAX_NEW){warn('এক রানে '+fresh.length+'টি নতুন ভিডিও — অস্বাভাবিক, তাই কিছু যোগ করা হয়নি।');fresh.length=0;}
  fresh.sort((a,b)=>b.time-a.time);
  for(const v of fresh)console.log('  + '+v.publishedAt+'  '+v.channelTitle.slice(0,24)+'  '+v.id+'  '+v.title.slice(0,70));
  console.log('\nনতুন ভিডিও: '+fresh.length+'টি · মোট হবে '+(videos.length+fresh.length)+'টি'+
    (patched?' · পুরোনো '+patched+'টির ফাঁকা তারিখ পূরণ হলো':'')+(DRY?' (dry run — কিছু লেখা হয়নি)':''));
  if(DRY){
    report(stale);
    return;
  }
  if(fresh.length||patched){
    /* নতুনগুলো তালিকার শুরুতে, তারিখ অনুযায়ী পুরনো সারিগুলোর মাঝে ঠিক জায়গায় (তালিকার শুরুটা নতুন-থেকে-পুরনো সাজানো) */
    for(const v of fresh.reverse()){
      const record={id:v.id,title:v.title,channelTitle:v.channelTitle,publishedAt:v.publishedAt};
      let at=0;
      while(at<videos.length&&videos[at].publishedAt&&Date.parse(videos[at].publishedAt)>v.time)at++;
      videos.splice(at,0,record);
    }
    /* thumbnail id থেকেই তৈরি হয় — বাড়তি ঘরগুলো মুছে ফেলা (ফাইল হালকা থাকে) */
    for(const v of videos)if(v.thumbnail==='https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg')delete v.thumbnail;
    // Written in one shape: the four fields every reader uses, plus the two owner
    // extras. `duration` was carried for years and read by nothing; dropping it
    // took the file from ~4.2 MB to ~2.7 MB on disk, and writing this shape means
    // an old field cannot creep back in on the next sync.
    const sheet=videos.map(video=>({
      id:video.id,
      title:video.title,
      channelTitle:video.channelTitle||'',
      publishedAt:video.publishedAt||'',
      ...(video.thumbnail?{thumbnail:video.thumbnail}:{}),
      ...(video.ownerAdded?{ownerAdded:true}:{}),
      ...(video.addedAt?{addedAt:video.addedAt}:{}),
    }));
    fs.writeFileSync(LIST,JSON.stringify(sheet));
  }
  /* হোমপেজের পরিসংখ্যান: ভিডিওর সংখ্যা বদলালে stats.json-এ লেখা হয় (বাকি সংখ্যা tools/build-stats.cjs-এর) */
  let stats=null;try{stats=JSON.parse(fs.readFileSync(STATS,'utf8'))}catch(e){}
  if(!stats||stats.videos!==videos.length){stats=Object.assign({},stats,{videos:videos.length});fs.writeFileSync(STATS,JSON.stringify(stats)+'\n');}

  /* চ্যানেলপ্রতি সর্বশেষ ভিডিও ও সংখ্যা video-channels.json-এ লিখে রাখা হয় — পরের রান এটাই দেখে
     বোঝে পাইপলাইন পিছিয়ে পড়েছে কি না (নিরব ব্যর্থতা ধরার উপায়)। */
  let bookChanged=configChanged;
  for(const row of live){
    const channel=config.channels.find(c=>c.title===row.title);
    if(!channel)continue;
    /* শেষ অবস্থা থেকেই লেখা হয় — এই রানে যোগ হওয়া ভিডিওগুলোও হিসাবে ধরা পড়ে,
       নইলে bookkeeping এক রান পিছিয়ে থাকে আর পরের রান নিজের কাজকেই "পিছিয়ে" ভাবে। */
    let newest=row.stored.newest||0,count=row.stored.count||0;
    for(const v of fresh)if(v.channelTitle===row.title){
      if(v.time>newest)newest=v.time;
      count++;
    }
    if(!newest)continue;
    const iso=new Date(newest).toISOString();
    if(channel.lastLatest!==iso||channel.lastCount!==count){
      channel.lastLatest=iso;channel.lastCount=count;bookChanged=true;
    }
  }
  if(bookChanged)fs.writeFileSync(CONFIG,JSON.stringify(config,null,2)+'\n');
  if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'added='+fresh.length+'\n');
  report(stale);
})().catch(e=>{console.error(e);process.exit(1);});
