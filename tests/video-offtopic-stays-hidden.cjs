'use strict';
/* A scheduled backfill once put 41 hand-reviewed clips back into the catalogue
   and the video page's first page filled with party politics again. The list is
   worthless unless every writer honours it, so this pins the contract:
   `hidden()` is what the updater seeds `known` from, and no blocked id may be
   present in the published catalogue. */
const assert=require('assert'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const {hidden,offTopic,manualBlocked}=require(path.join(root,'tools','video-blocklist.cjs'));

const data=JSON.parse(fs.readFileSync(path.join(root,'tools','video-blocklist.json'),'utf8'));
assert.equal(data.v,1,'blocklist has a known shape');
assert(Array.isArray(data.offTopic)&&data.offTopic.length>0,'the reviewed off-topic list survives');
assert(offTopic().size===data.offTopic.length,'loader and file agree on the off-topic list');
assert(manualBlocked().size===data.ids.length,'loader and file agree on the unavailable list');
for(const id of data.offTopic)assert(!data.ids.includes(id),'an id is never in both lists: '+id);
assert.equal(hidden().size,data.ids.length+data.offTopic.length,'hidden() is the union of both lists');

/* The updater must consult the whole list, not just the unavailable half. */
const updater=fs.readFileSync(path.join(root,'tools','update-videos.cjs'),'utf8');
assert(/const \{hidden\}=require\('\.\/video-blocklist\.cjs'\)/.test(updater),
 'the updater loads hidden()');
assert(/\.\.\.hidden\(\)/.test(updater),'the updater seeds its known set from hidden()');
assert(!/\.\.\.manualBlocked\(\)/.test(updater),
 'and no writer still seeds from the unavailable half alone');

/* Nothing blocked may be published. */
const catalogue=JSON.parse(fs.readFileSync(path.join(root,'youtube-videos.json'),'utf8'));
const list=Array.isArray(catalogue)?catalogue:(catalogue.videos||catalogue.items);
const blocked=hidden();
const leaked=list.filter(v=>blocked.has(v.id)).map(v=>v.id);
assert.deepEqual(leaked,[],'the published catalogue holds no blocked video');

/* The packed file the page actually reads agrees. */
const min=JSON.parse(fs.readFileSync(path.join(root,'youtube-videos.min.json'),'utf8'));
assert.deepEqual(min.id.filter(id=>blocked.has(id)),[],'the packed catalogue holds no blocked video');
assert.equal(min.id.length,list.length,'packed and full catalogues have the same length');

/* stats.json and the home fallback quote the same number the reader sees. */
const stats=JSON.parse(fs.readFileSync(path.join(root,'stats.json'),'utf8'));
assert.equal(stats.videos,list.length,'stats.json counts the published catalogue');
const bn=n=>new Intl.NumberFormat('bn-BD').format(n);
const home=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert(home.includes('<b data-stat="videos">'+bn(stats.videos)+'</b>'),
 'the home fallback shows the same count in Bengali numerals');

console.log('video off-topic: reviewed list is honoured by every writer and nothing blocked is published');
