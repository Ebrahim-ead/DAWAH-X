'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('index.html','utf8'),js=fs.readFileSync('prayer-times.js','utf8'),policy=fs.readFileSync('policy.html','utf8');
const keys=['fajr','sunrise','dhuhr','asr','maghrib','isha'],api=['Fajr','Sunrise','Dhuhr','Asr','Maghrib','Isha'];
assert.equal((html.match(/class="prayer-icon" aria-hidden="true"/g)||[]).length,6);
assert(html.includes('https://aladhan.com/calendar/Dhaka/Bangladesh'));assert(html.includes('হানাফী আসর সাধারণত পরে'));assert(!html.includes('IslamicFinder'));assert(policy.includes('AlAdhan API'));
// Captured from the linked calendar and its Karachi/standard API, 22 November 2026.
const samples={22:['04:58','06:17','11:44','14:51','17:11','18:30']};
const clone=x=>JSON.parse(JSON.stringify(x));
function payload(year,month){
 const days=new Date(Date.UTC(year,month,0)).getUTCDate();return {code:200,data:Array.from({length:days},(_,i)=>{
  const day=i+1,values=year===2026&&month===11&&samples[day]||['05:10','06:25','11:50','15:00','17:20','18:40'];
  return {date:{gregorian:{date:String(day).padStart(2,'0')+'-'+String(month).padStart(2,'0')+'-'+year}},timings:Object.fromEntries(api.map((name,j)=>[name,values[j]+' (+06)'])),meta:{timezone:'Asia/Dhaka',latitude:23.7104,longitude:90.40744,method:{id:1,params:{Fajr:18,Isha:18}},school:'STANDARD',offset:Object.fromEntries(api.map(name=>[name,0]))}};
 })};
}
const node=()=>({textContent:'',dateTime:'',removeAttribute(){this.dateTime=''}});
function harness(start,handler,storage){
 let now=start,nextTimer=0;const events={},docEvents={},timers=new Map(),requests=[];
 const cards=keys.map(key=>{const time=node(),state=node(),classes=new Set();return {key,time,state,classes,querySelector:s=>s==='time'?time:state,classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name),remove:(...names)=>names.forEach(name=>classes.delete(name))}}});
 const retry=node();retry.hidden=true;retry.addEventListener=(key,fn)=>events['retry-'+key]=fn;const nodes={'prayer-date':node(),'prayer-next':node(),'prayer-retry':retry};
 class FakeDate extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return new Date(now).getTime()}}
 const document={hidden:false,getElementById:id=>nodes[id]||null,querySelector:s=>cards.find(c=>s.includes('"'+c.key+'"')),addEventListener:(key,fn)=>docEvents[key]=fn};
 const window={localStorage:storage,addEventListener:(key,fn)=>events[key]=fn,setInterval:(fn,ms)=>{assert.equal(ms,60000);events.tick=fn},setTimeout:(fn,ms)=>{const id=++nextTimer;timers.set(id,{fn,ms});return id},clearTimeout:id=>timers.delete(id)};
 const fetch=async(url,opts)=>{requests.push({url,opts});const u=new URL(url);assert.equal(u.origin,'https://api.aladhan.com');assert.equal(u.searchParams.get('latitude'),'23.7104');assert.equal(u.searchParams.get('longitude'),'90.40744');assert.equal(u.searchParams.get('method'),'1');assert.equal(u.searchParams.get('school'),'0');assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');
  const match=/\/calendar\/(\d{4})\/(\d+)$/.exec(u.pathname);assert(match);return handler(Number(match[1]),Number(match[2]),requests.length,opts);
 };
 const context=vm.createContext({window,document,Intl,Date:FakeDate,URL,fetch,AbortController,Promise});vm.runInContext(js,context);
 return {events,docEvents,nodes,cards,timers,requests,setNow:value=>{now=value},document};
}
const ok=x=>({ok:true,json:async()=>x});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
/* The clock and the date now print Bangla numerals like the rest of the site
   (৫:০৯ AM), so the parser folds them back to ASCII before reading the math. */
const bnToLatin=s=>s.replace(/[০-৯]/g,d=>String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
const minute=t=>{const m=bnToLatin(t).match(/(\d+):(\d+)\s*([AP]M)/);assert(m,t);return (+m[1]%12+(m[3]==='PM'?12:0))*60+(+m[2])};
(async()=>{
 let h=harness('2026-11-22T05:00:00Z',async(y,m)=>ok(payload(y,m)));await flush();
 assert.equal(h.requests.length,1);assert(h.nodes['prayer-date'].textContent.includes('২২'),'the date is in Bangla numerals');
 /* The browser suite drives a real Chromium and waits for the fajr card to read
    «০৫:১০». When the clock moved to Bangla numerals that assertion still asked
    for «05:10», so the check sat waiting until it timed out and the whole
    responsive job went red — while this unit test, which asserted Bangla
    numerals, stayed green. The two now read the same sample, so a future change
    to the numeral style breaks here first, next to the reason. */
 const browserCheck=fs.readFileSync('tools/check-responsive-browser.cjs','utf8');
 const fajrWaits=[...browserCheck.matchAll(/waitForFunction\(\(\)=>document\.querySelector\('\[data-prayer="fajr"\] time'\)\?\.textContent\.includes\('([^']+)'\)\)/g)].map(m=>m[1]);
 assert.equal(fajrWaits.length,2,'the browser suite waits for the fajr clock twice');
 for(const expected of fajrWaits){
  /* The browser script mocks Fajr as «05:10», not the 22 November sample, so the
     numeral style is what is being agreed here — the digits, not the minute. */
  assert.equal(expected.replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d)),
   '05:10'.replace(/[০-৯]/g,d=>'০১২৩৪৫৬৭৮৯'.indexOf(d)),
   'the browser suite waits for the same clock the mock feeds ('+expected+')');
  assert(!/\d/.test(expected),'and it is written in Bangla numerals, not Latin');
 }assert(!/\d/.test(h.nodes['prayer-date'].textContent),'and no Latin digit is left in it');
 h.cards.forEach((card,i)=>{const [hours,minutes]=samples[22][i].split(':').map(Number);assert.equal(minute(card.time.textContent),hours*60+minutes,card.key);assert(card.time.dateTime)});
 assert(h.cards[1].classes.has('is-current'));assert(h.cards[2].classes.has('is-next'));assert(h.nodes['prayer-next'].textContent.includes('যোহর'));
 h.setNow('2026-11-22T16:00:00Z');h.events.tick();await flush();assert(h.cards[5].classes.has('is-current'));assert(h.nodes['prayer-next'].textContent.includes('আগামীকাল ০৫:১০ AM'),'tomorrow reads in Bangla numerals too');assert.equal(h.requests.length,2,'expired data is refreshed; tomorrow in the same month is reused');
 h.setNow('2026-11-22T17:59:59Z');h.events.tick();await flush();const before=h.cards.map(c=>c.time.dateTime),midnight=[...h.timers.values()].find(t=>t.ms===1050);assert(midnight,'Dhaka midnight timer');
 h.setNow('2026-11-22T18:00:00.050Z');midnight.fn();await flush();assert(h.nodes['prayer-date'].textContent.includes('২৩'));assert(h.cards.every((c,i)=>c.time.dateTime!==before[i]));
 h.setNow('2026-11-25T04:00:00Z');h.events.focus();await flush();assert(h.nodes['prayer-date'].textContent.includes('২৫'));
 const count=h.requests.length;h.setNow('2026-11-25T10:01:00Z');h.events.tick();await flush();assert.equal(h.requests.length,count+1,'six-hour data is refreshed');
 h=harness('2026-12-31T16:00:00Z',async(y,m)=>ok(payload(y,m)));await flush();assert(h.nodes['prayer-next'].textContent.includes('আগামীকাল ০৫:১০ AM'),'tomorrow reads in Bangla numerals too');assert(h.requests.some(r=>r.url.includes('/2027/1?')),'next year is fetched after Isha on Dec 31');
 h=harness('2026-11-22T05:00:00Z',async()=>({ok:false,status:429}));await flush();assert(h.cards.every(c=>c.time.textContent==='—'));assert(h.nodes['prayer-next'].textContent.includes('অনুরোধের সীমা'));assert.equal(h.nodes['prayer-retry'].hidden,false);h.events.tick();await flush();assert.equal(h.requests.length,1,'outage is throttled');h.events['retry-click']();await flush();assert.equal(h.requests.length,2,'manual retry bypasses cooldown');
 h=harness('2026-11-22T05:00:00Z',async(y,m,n)=>n===1?{ok:false}:ok(payload(y,m)));await flush();h.setNow('2026-11-22T05:05:01Z');h.events.tick();await flush();assert.equal(h.requests.length,2);assert.notEqual(h.cards[0].time.textContent,'—','retry recovers');
 const values=new Map(),storage={get length(){return values.size},key:i=>[...values.keys()][i],getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 h=harness('2026-11-22T05:00:00Z',async(y,m)=>ok(payload(y,m)),storage);await flush();assert(values.has('dawahx-prayer-2026-11'),'validated schedule persisted');
 h=harness('2026-11-22T05:00:00Z',async()=>({ok:false}),storage);await flush();assert.notEqual(h.cards[0].time.textContent,'—');assert(h.nodes['prayer-next'].textContent.includes('সংরক্ষিত সময়সূচি'),'offline schedule labelled');
 const saved=JSON.parse(values.get('dawahx-prayer-2026-11'));saved.raw.data[0].meta.school='HANAFI';values.set('dawahx-prayer-2026-11',JSON.stringify(saved));h=harness('2026-11-22T05:00:00Z',async()=>({ok:false}),storage);await flush();assert(h.cards.every(c=>c.time.textContent==='—'),'tampered cache is revalidated');
 let abortSeen=false;h=harness('2026-11-22T05:00:00Z',async(y,m,n,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>{abortSeen=true;reject(Object.assign(Error('aborted'),{name:'AbortError'}))})));await flush();
 const timeout=[...h.timers.values()].find(t=>t.ms===12000);assert(timeout);timeout.fn();await flush();assert(abortSeen);assert(h.nodes['prayer-next'].textContent.includes('সময় শেষ হয়েছে'));
 h=harness('2026-11-22T05:00:00Z',async(y,m,n,opts)=>({ok:true,json:()=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Object.assign(Error('aborted while reading'),{name:'AbortError'}))))}));await flush();const bodyTimeout=[...h.timers.values()].find(t=>t.ms===12000);assert(bodyTimeout);bodyTimeout.fn();await flush();assert(h.nodes['prayer-next'].textContent.includes('সময় শেষ হয়েছে'),'body-read abort is a timeout, not invalid data');
 h=harness('2026-11-22T05:00:00Z',async(y,m,n)=>n===1?ok(payload(y,m)):new Promise(()=>{}));await flush();assert.notEqual(h.cards[0].time.textContent,'—');h.setNow('2026-11-22T11:00:01Z');h.events.focus();assert(h.cards.every(c=>c.time.textContent==='—'),'expired data disappears while refreshing');
 for(const mutate of [data=>data.data[0].meta.timezone='UTC',data=>data.data[0].meta.latitude=8.8888888,data=>data.data[0].meta.longitude=7.7777777,data=>data.data[0].meta.school='HANAFI',data=>data.data[0].meta.method.id=2,data=>data.data[0].meta.method.params.Fajr=15,data=>data.data[0].meta.offset.Fajr=1,data=>data.data[0].timings.Fajr='25:00 (+06)',data=>data.data[0].timings.Asr='01:00 (+06)',data=>data.data[0].date.gregorian.date='01-10-2026',data=>data.data.push(clone(data.data[0]))]){
  const data=payload(2026,11);mutate(data);h=harness('2026-11-22T05:00:00Z',async()=>ok(data));await flush();assert(h.cards.every(c=>c.time.textContent==='—'),'invalid source must never display');
 }
 // A slow previous month must not overwrite the new Dhaka day or stay visible.
 let resolveNovember;h=harness('2026-11-30T17:59:59Z',(y,m)=>m===11?new Promise(resolve=>{resolveNovember=()=>resolve(ok(payload(y,m)))}):Promise.resolve(ok(payload(y,m))));await flush();
 h.setNow('2026-11-30T18:00:00.050Z');h.events.focus();assert(h.cards.every(c=>c.time.textContent==='—'));await flush();assert(h.nodes['prayer-date'].textContent.includes('১'),'the first of the month is ১, not 1');const december=h.cards.map(c=>c.time.dateTime);resolveNovember();await flush();assert.deepEqual(h.cards.map(c=>c.time.dateTime),december,'old response must not overwrite current day');
 console.log('prayer cards: AlAdhan sample, Dhaka time, rollover, validation, errors, retry and races pass');
})().catch(error=>{console.error(error);process.exitCode=1});
