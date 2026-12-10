'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
async function run(fail){const listeners={},calls=[],stored=[];let active=0,max=0,skipped=false,deleted=false;
 const ctx={self:{addEventListener:(type,cb)=>listeners[type]=cb,skipWaiting:()=>{skipped=true},registration:{scope:'https://example.test/'}},
 caches:{open:async()=>({put:async(u)=>stored.push(u)}),delete:async()=>{deleted=true}},Request:class{constructor(url){this.url=url}},fetch:async req=>{active++;max=Math.max(max,active);calls.push(req.url);await new Promise(r=>setTimeout(r,1));active--;if(req.url===fail)throw Error('offline');return{ok:true}},setTimeout,Promise,Set,URL};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8'),ctx);let work;listeners.install({waitUntil(p){work=p}});
 if(fail==='style.css')await assert.rejects(work,/Critical offline shell unavailable/);else await work;
 assert(max<=3&&max>1,'precache concurrency bounded');assert(calls.length>20);
 /* The first visit must not download the readers' 3 MB of Quran text and hadith
    index; those pages are cached at run time on their own first visit instead. */
 assert(!calls.includes('quran.html')&&!calls.includes('hadith.html'),'the first visit leaves the readers to their own first open');
 assert(!calls.some(u=>/^scripture\d?-?\w*\.js$/.test(u)),'no scripture bundle is pulled in on spec');
 assert(!calls.some(u=>/^scripture-(hadith|tafsir)-/.test(u)),'no hadith or tafsir shard is pulled in on spec');
 /* The owner console is NOT installed with the shell: 13 files and 622 KB raw
    (161 KB gzipped, 15% of the first visit) that only the owner can open. It is
    fetched on its own first open and served from the run-time cache after that,
    the same arrangement the readers use. */
 assert(!calls.includes('admin.html')&&!calls.includes('admin-find.js'),'the first visit leaves the owner console to its own first open');
 assert(calls.includes('admin.webmanifest'),'its manifest still rides along, so it installs offline');
 if(fail){assert(!stored.includes(fail));assert.equal(stored.length,calls.length-1)}else assert.equal(stored.length,calls.length);
 if(fail==='style.css'){assert(!skipped,'critical failure preserves previous worker');assert(deleted,'failed new cache is removed')}else {assert(skipped,'complete critical shell can activate');assert(!deleted)}
}
(async()=>{await run(null);await run('about.html');await run('style.css');console.log('service worker: bounded concurrency, optional failures and critical shell fail-closed pass')})().catch(e=>{console.error(e);process.exitCode=1});
