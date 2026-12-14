#!/usr/bin/env node
/* Build source browsing and chronological publication lists from local data. */
'use strict';
const fs=require('fs'),path=require('path');const {ROOT,SITE,fromQuestions}=require('./page-template.cjs');
const SRC={at:'মাসিক আত-তাহরীক',ai:'মাসিক আল-ইতিছাম',ik:'মাসিক আল-ইখলাছ',fm:'From Muslims',ra:'Response to Anti-Islam',iz:'Insight Zone',ia:'Islamic Authors'};
const {textDate}=require('./text-date.cjs');
const latin=v=>String(v||'').replace(/[০-৯]/g,c=>String('০১২৩৪৫৬৭৮৯'.indexOf(c)));
const dateOf=v=>{const d=textDate(v);return d.length===7?d+'-01':d};
/* একটি তারিখ — একটি ধাঁচ: «৭ ডিসেম্বর, ২০২৬» (দিন না থাকলে «ডিসেম্বর ২০২৬»)।
   আগে `shown` মূল ডেটার যেমন ছিল তেমনই দেখাত (Dec 07, 2026 / ডিসেম্বর 06, 2026 /
   2026-11-18 — এক তালিকায় তিন ধরনের ফরম্যাট), পাঠকের সামনে এক ধরনের মাস ও সংখ্যা। */
const BN_MONTHS=['জানুয়ারি','ফেব্রুয়ারি','মার্চ','এপ্রিল','মে','জুন','জুলাই','আগস্ট','সেপ্টেম্বর','অক্টোবর','নভেম্বর','ডিসেম্বর'];
/* উৎসের তারিখে মাসের নাম নানা বানানে এসেছে — জানুয়ারী/জানুয়ারি, অগাস্ট/আগস্ট ইত্যাদি। */
const MONTH_ALIAS={'জানুয়ারি':0,'জানুয়ারী':0,'ফেব্রুয়ারি':1,'ফেব্রুয়ারী':1,'ফেব্রুয়ার':1,'মার্চ':2,'এপ্রিল':3,'মে':4,'জুন':5,'জুলাই':6,'আগস্ট':7,'অগাস্ট':7,'সেপ্টেম্বর':8,'সেপ্টেম্বর':8,'অক্টোবর':9,'অক্টোবর':9,'নভেম্বর':10,'ডিসেম্বর':11};
const EN_MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const bn=n=>String(n).replace(/[0-9]/g,d=>'০১২৩৪৫৬৭৮৯'[d]);
const fmtShown=raw=>{
 const s=latin(String(raw||'')).trim().replace(/T.*$/,'');
 if(!s)return '';
 let m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);if(m)return bn(+m[3])+' '+BN_MONTHS[+m[2]-1]+', '+bn(m[1]);
 m=/^(\d{4})-(\d{1,2})$/.exec(s);if(m)return BN_MONTHS[+m[2]-1]+' '+bn(m[1]);
 m=/^(\d{1,2})\s*([\p{L}\p{M}]+?)\s*,?\s*(\d{4})$/u.exec(s);
 if(m&&MONTH_ALIAS[m[2]]!==undefined)return bn(+m[1])+' '+BN_MONTHS[MONTH_ALIAS[m[2]]]+', '+bn(m[3]);
 m=/^([\p{L}\p{M}]+?)\s+(\d{1,2})\s*,?\s*(\d{4})$/u.exec(s);
 if(m&&MONTH_ALIAS[m[1]]!==undefined)return bn(+m[2])+' '+BN_MONTHS[MONTH_ALIAS[m[1]]]+', '+bn(m[3]);
 m=/^([\p{L}\p{M}]+?)\s+(\d{4})$/u.exec(s);
 if(m&&MONTH_ALIAS[m[1]]!==undefined)return BN_MONTHS[MONTH_ALIAS[m[1]]]+' '+bn(m[2]);
 m=/^([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
 if(m){const mi=EN_MONTHS.indexOf(m[1].slice(0,3).toLowerCase());if(mi>=0)return bn(+m[2])+' '+BN_MONTHS[mi]+', '+bn(m[3])}
 return s;};
const sources={};for(const code in SRC)sources[code]=[];const recent=[];
for(const f of fs.readdirSync(path.join(ROOT,'texts'))){if(!/^[0-9a-f]{3}\.json$/.test(f))continue;const o=JSON.parse(fs.readFileSync(path.join(ROOT,'texts',f),'utf8'));for(const k in o){const x=o[k],t=latin(x.t||'').trim();if(!sources[x.s]||!t)continue;const row=[k,t,x.s==='ai'||x.s==='at'?'f':'q'];sources[x.s].push(row);const d=dateOf(x.d);if(d)recent.push({k,t,s:x.s,d,shown:fmtShown(x.d)})}}
for(const code in sources)sources[code].sort((a,b)=>a[1].localeCompare(b[1],'bn')||a[0].localeCompare(b[0]));
recent.sort((a,b)=>b.d.localeCompare(a.d)||a.k.localeCompare(b.k));
const videos=JSON.parse(fs.readFileSync(path.join(ROOT,'youtube-videos.json'),'utf8')).filter(v=>v&&/^[\w-]{11}$/.test(v.id||'')&&v.title&&!Number.isNaN(Date.parse(v.publishedAt))).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt)).slice(0,100).map(v=>({id:v.id,t:latin(v.title),c:v.channelTitle||'',d:v.publishedAt,shown:fmtShown(v.publishedAt)}));
const write=(f,data)=>{const p=path.join(ROOT,f),str=typeof data==='string'?data:JSON.stringify(data);let old='';try{old=fs.readFileSync(p,'utf8')}catch(_){}if(str!==old)fs.writeFileSync(p,str)};
write('source-data.json',{v:1,names:SRC,sources});
/* প্রকাশনা-ব্রাউজার একবারে ৭ MB না এনে প্রতি উৎসের প্রথম ২৫০টি দিয়ে শুরু করে। */
const chunkSize=250,manifest={v:1,chunkSize,sources:{}};const kept=new Set();
for(const code in sources){const rows=sources[code],files=[];for(let i=0;i<rows.length;i+=chunkSize){const file='source-'+code+'-'+String(i/chunkSize).padStart(3,'0')+'.json';files.push(file);kept.add(file);write(file,rows.slice(i,i+chunkSize).map(([k,t])=>[k,t]))}manifest.sources[code]={name:SRC[code],count:rows.length,files}}
for(const file of fs.readdirSync(ROOT))if(/^source-[a-z]{2}-[0-9]{3}\.json$/.test(file)&&!kept.has(file))fs.unlinkSync(path.join(ROOT,file));
write('source-index.json',manifest);write('recent-data.json',{v:1,names:SRC,texts:recent.slice(0,100),videos});
const sourceSection=`<section id="sources" style="padding-top:0"><div class="wrap"><div class="title"><h1>প্রকাশনা অনুযায়ী লেখা</h1><p>মূল প্রকাশনা বেছে নিয়ে তার সংগ্রহ দেখুন।</p></div><div id="source-browser"><p>তালিকা লোড হচ্ছে…</p></div><noscript>তালিকা দেখতে JavaScript চালু করুন।</noscript></div></section>`;
const recentSection=`<section id="recent" style="padding-top:0"><div class="wrap"><div class="title"><h1>সাম্প্রতিক লেখা ও ভিডিও</h1><p>সূত্রে পাওয়া প্রকাশের তারিখ অনুযায়ী সাজানো। আমদানির তারিখ সব লেখার জন্য সংরক্ষিত নেই।</p></div><div id="recent-browser"><p>তালিকা লোড হচ্ছে…</p></div><noscript>তালিকা দেখতে JavaScript চালু করুন।</noscript></div></section>`;
for(const [id,section,title,desc] of [['sources',sourceSection,'প্রকাশনা অনুযায়ী লেখা','প্রকাশনার উৎস অনুযায়ী DAWAH X-এর লেখা খুঁজুন।'],['recent',recentSection,'সাম্প্রতিক লেখা ও ভিডিও','প্রকাশের তারিখ অনুযায়ী সাম্প্রতিক লেখা ও ভিডিও।']]){
 let h=fromQuestions({sectionId:id,section,title:title+' — DAWAH X',description:desc,url:SITE+id+'.html',pageId:id});
 /* discovery.js is the only file that fills #source-browser and #recent-browser.
    The template serves its scripts deferred, so the old needle
    («<script src="effects.js">») never matched: the replace was a silent no-op
    and both pages shipped without the script — every visitor read «তালিকা লোড
    হচ্ছে…» forever. Match the real tag, and assert the tag is there so a future
    template change fails loudly instead of dropping the script again. */
 const before=h;
 h=h.replace(/<script\s+defer\s+src="effects\.js"><\/script>/,'<script defer src="discovery.js"></script>\n<script defer src="effects.js"></script>');
 if(h===before&&!/discovery\.js/.test(h))throw new Error('build-discovery: effects.js tag not found — discovery.js was not injected into '+id+'.html');
 write(id+'.html',h);
}
console.log('discovery:',Object.keys(sources).length,'sources,',recent.length,'dated texts,',videos.length,'recent videos');
