'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const {excerptSource}=require('../tools/article-excerpt.cjs');
const nav='<div class="subjects"> <span>প্রসঙ্গসমূহ »: </span> <a href="https://ikhlasbd.com/subject_archive/100">প্রশ্নোত্তর</a> </div>';
const original='<p>মূল লেখা</p><!-- <script>bad()</script> --><!--</ul>--> '+nav;
assert.equal(excerptSource(original,'ik').trim(),'<p>মূল লেখা</p>');
assert(excerptSource(original,'ai').includes(nav),'other sources retain their subject block');
assert(excerptSource(original+'<p>পরবর্তী লেখা</p>','ik').includes(nav),'nonterminal content is retained');
assert(excerptSource('<p>প্রসঙ্গসমূহ একটি আলোচনার অংশ</p>','ik').includes('প্রসঙ্গসমূহ'));
let scanned=0;
for(const f of fs.readdirSync(path.join(root,'s'))){
 if(!/^[0-9a-f]{14}\.html$/.test(f))continue;
 const html=read('s/'+f),body=html.match(/<div class="article-body">([\s\S]*?)<\/div>/);
 /* দুই রকম শেয়ার-পাতা: বড় অংশ শুধু রিডাইরেক্ট-স্টাব (লেখা নেই, body নেই), নবীনতম
    SHARE_MAX-টি হাতে-লেখা প্রথম অংশসহ। স্টাবে body না থাকাটাই ঠিক — তাই সেটি বাদ যায়,
    আর যেগুলোতে body আছে সেগুলোতেই লিক পরীক্ষা চলে। */
 if(!body)continue;
 assert(!/(?:--&gt;\s*){2}|প্রসঙ্গসমূহ »:/.test(body[1]),`${f}: source navigation or comment leaked`);scanned++;
}
assert(scanned>2000,'বড় শেয়ার-পাতাগুলো আছে এবং সেগুলোতেই লিক পরীক্ষা চলে');
const faq=read('faq.html'),items=[...faq.matchAll(/<article class="faq-item">([\s\S]*?)<\/article>/g)];
assert.equal(items.length,30);for(const [,item] of items)assert(!/(?:--&gt;\s*){2}|প্রসঙ্গসমূহ »:/.test(item));
const faqSchema=JSON.parse(faq.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
assert.equal(faqSchema.mainEntity.length,30);for(const q of faqSchema.mainEntity)assert(!/(?:-->\s*){2}|প্রসঙ্গসমূহ »:/.test(q.acceptedAnswer.text));
const videos=read('videos.html'),channels=JSON.parse(read('tools/video-channels.json')).channels;
for(const c of channels){const id=c.handle||'channel/'+c.channelId;assert(videos.includes('youtube.com/'+id),`missing fallback channel ${id}`)}
assert(!videos.includes('চারটি YouTube চ্যানেলের'));
/* Backfill once stamped 84 rows with the moment the lookup service created its own
   record (same minute, millisecond precision) instead of the upload time. The
   clustering guard must catch that shape and leave honest dates alone. */
const {clusteredDates}=require('../tools/backfill-videos.cjs');
const stamp='2026-12-04T07:02:';
const rows=[0,1,2,3].map(i=>({id:'vidstamp00'+i,channelTitle:'As Salafi',publishedAt:stamp+'2'+i+'.437Z'}))
 .concat([{id:'honest00001',channelTitle:'As Salafi',publishedAt:'2026-11-28T08:50:28.000Z'},
          {id:'honest00002',channelTitle:'As Salafi',publishedAt:'2026-11-28T09:10:11.500Z'},
          {id:'otherchan01',channelTitle:'Attahreek TV',publishedAt:stamp+'22.437Z'}]);
assert.equal(clusteredDates(rows).length,4,'four dates in one minute is a lookup artifact, not four uploads');
assert(clusteredDates(rows).every(r=>r.id.startsWith('vidstamp')),'a lone row in another channel at the same minute is left alone');
assert.equal(clusteredDates([{id:'a0000000001',channelTitle:'x',publishedAt:'2026-01-01T00:00:00.000Z'},{id:'a0000000002',channelTitle:'x',publishedAt:'2026-01-01T00:00:00.000Z'},{id:'a0000000003',channelTitle:'x',publishedAt:'2026-01-01T00:00:00.000Z'}]).length,0,'whole-second dates are never treated as artifacts');
const videoRows=JSON.parse(read('youtube-videos.json'));
const clumped=new Map();
for(const v of videoRows){if(!v.publishedAt||!/\.(?!000)\d{3}Z$/.test(v.publishedAt))continue;const k=v.channelTitle+'|'+v.publishedAt.slice(0,16);clumped.set(k,(clumped.get(k)||0)+1);}
const worst=[...clumped.values()].sort((a,b)=>b-a)[0]||0;
assert(worst<3,`the catalogue itself holds no clump of fake dates (worst: ${worst} in one minute)`);
assert(!videoRows.some(v=>v.publishedAt&&Date.parse(v.publishedAt)>Date.now()+86400000),'no catalogue date is in the future');
/* The catalogue's own rule: newest first, and every dateless row after every dated
   one. Clearing fake dates must re-sort, or the first card carries no date at all
   and the browser check has nothing to read. */
let previous=Infinity,outOfOrder=-1;
videoRows.forEach((v,i)=>{const t=v.publishedAt?Date.parse(v.publishedAt):0;if(t>previous&&outOfOrder<0)outOfOrder=i;previous=t;});
assert.equal(outOfOrder,-1,`the catalogue stays newest-first after a date cleanup (row ${outOfOrder} breaks it)`);
assert(videoRows[0].publishedAt,'the first card always carries a real published date');
const gallery=read('youtube-gallery.js');const formatter=gallery.match(/const dateFormat=(new Intl\.DateTimeFormat\([^;]+\));/);assert(formatter);
const dateFormat=vm.runInNewContext(formatter[1],{Intl});assert.match(dateFormat.format(new Date('2026-11-19T20:00:00Z')),/20 নভেম্বর, 2026/);
const app=read('app.js');const step=app.match(/const step=now=>\{const t=(.+?),eased=1-Math\.pow\(1-t,3\);/);assert(step);
const progress=vm.runInNewContext(`(now,t0,dur)=>${step[1]}`);assert.equal(progress(90,100,1000),0);assert.equal(progress(600,100,1000),0.5);assert.equal(progress(1200,100,1000),1);
assert(read('.github/workflows/build-data.yml').includes("'tools/article-excerpt.cjs'"));
console.log(`audit fixes: ${scanned} article pages, FAQ, source navigation, channel links, fake-date guard, dates and counter bounds passed`);
