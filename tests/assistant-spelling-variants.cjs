'use strict';
// Real browser index, real site articles and real search tables. The remote
// scripture data and the AI model are mocked, so a citation here proves the
// retrieval path, not theological accuracy.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
(async()=>{
 const root=path.resolve(__dirname,'..'),app=fs.readFileSync(path.join(root,'app.js'),'utf8');
 const {default:worker,queryTerms}=await import('../ai-worker/worker.mjs');
 const {topics,score,fold,articleCandidate}=await import('../ai-worker/topic-search.mjs');
 const start=app.indexOf('const FOLD_MAP='),end=app.indexOf('/* ===== /মিলে-যাওয়া লেখা ও ভিডিও ===== */',start);assert(start>=0&&end>start);
 const browser={atob,Float32Array,Uint8Array,Promise,Set,Map,fetch:async u=>new Response(fs.readFileSync(path.join(root,String(u))))};
 vm.runInNewContext('const toLatinDigits=s=>String(s).replace(/[০-৯]/g,d=>String("০১২৩৪৫৬৭৮৯".indexOf(d)));\n'+app.slice(start,end)+'\nglobalThis.search=assistantSearch;globalThis.suggest=SUGGEST;',browser);browser.suggest.videos=async()=>null;

 // Sources spell the same word several ways; each pair must reach one word.
 const same=[['তিলাওয়াতের','তেলাওয়াতের'],['ওমরাহ','উমরাহ'],['রাক‘আত','রাকআত'],['জুম‘আর','জুম্মার'],['ফরয','ফরজ'],['সাহারী','সেহরি'],['হজ্জ','হজ'],['আক্বীক্বা','আকিকা'],['বন্টন','বণ্টন'],['রোযা','রোজা']];
 for(const [a,b] of same)assert.equal(fold(a),fold(b),'one searched spelling for '+a+' / '+b);
 // The ্য conjunct is a different sound; it must not be folded into জ.
 assert.equal(fold('অবাধ্য'),'অবাধ্য');assert.notEqual(fold('অবাধ্য'),fold('অবাদ্য'));

 // Topics keep the surface word (it is the spelling in the source) and add the
 // case stem as an alternative, without inventing extra required topics.
 for(const [q,word] of [['পর্দার গুরুত্ব কী?','পর্দার'],['জুমার নামাজ কয় রাকাত','জুমার'],['তাহাজ্জুদ কত রাকাত','তাহাজ্জুদ']])
  assert(topics(queryTerms(q)).some(g=>g.some(x=>x.startsWith(word.slice(0,4)))),'surface word stays a topic: '+q);
 assert.equal(topics(queryTerms('জুমার নামাজ কয় রাকাত')).length,3,'count question adds no required topic');
 assert.equal(topics(queryTerms('তাহাজ্জুদ কত রাকাত')).length,2);
 assert(topics(queryTerms('বাবা-মায়ের অবাধ্য হওয়া কি গুনাহ')).length===3,'বাবা-মা is one topic, conditions stay');
 assert(score('তাহাজ্জুদের ছালাত সর্বনিম্ন কত রাক‘আত',topics(queryTerms('তাহাজ্জুদ কত রাকাত')))===2,'source spelling of the same word matches');
 assert(!articleCandidate('ছালাতে পায়ে পানি। '+('অন্য ঘটনা '.repeat(55))+'পরে নামাজ মিলানো',queryTerms('নামাজে পায়ের সাথে পা মিলানোর গুরুত্ব')),'distant words still do not suffice');
 // Spelled differently, the same source must remain a candidate.
 assert(articleCandidate('গর্ভবতী মহিলাদের ছিয়াম ও ফিদইয়ার বিধান আলোচনা করা হয়েছে।',queryTerms('গর্ভবতীর রোজা')));

 const old=global.fetch,origin='https://ebrahim-ead.github.io';let prompt='';
 global.fetch=async u=>{u=String(u);
  if(u.endsWith('/assets/search-ayahs.js'))return new Response('window.SITE_AYAHS=[[1,1,"পরীক্ষার তথ্য"]];');
  if(u.endsWith('/assets/hadith/data/index.json'))return Response.json({books:[]});
  if(u.endsWith('/hadith-search/meta.json'))return Response.json(JSON.parse(fs.readFileSync(path.join(root,'hadith-search/meta.json'))));
  if(/\/hadith-search\/\d\d\.json$/.test(u))return new Response(fs.readFileSync(path.join(root,u.split('/DAWAH-X/')[1])));
  const m=u.match(/^https:\/\/ebrahim-ead\.github\.io\/DAWAH-X\/(texts\/[a-f0-9]{3}\.json)$/);
  if(m)return new Response(fs.readFileSync(path.join(root,m[1])));
  throw Error('unexpected upstream '+u)};
 const env={ALLOWED_ORIGINS:origin,RATE_LIMITER:{limit:async()=>({success:true})},AI:{run:async(_model,args)=>{prompt=args.messages[1]?.content||'';const n=(prompt.match(/^\[\d+\]/gm)||[]).length;return {response:n?'উৎসের প্রাসঙ্গিক তথ্য [1]':'NOT_ENOUGH_INFORMATION'}}}};
 const ask=async(message,ids)=>{const request=new Request('https://worker.test/',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify({message,ids,pages:[],history:[],lookupComplete:true,allSources:true,scriptureSearch:true,siteSearchLimited:true})});return (await worker.fetch(request,env)).json()};
 try{
  // Real questions whose wording differs from the article's spelling must still
  // reach a grounded answer from a real article; none of these may abstain.
  for(const q of ['জোহরের নামাজ কখন পড়বো','বাবা-মায়ের অবাধ্য হওয়া কি গুনাহ','তাহাজ্জুদ কত রাকাত','আকিকায় কয়টি ছাগল','জুমার নামাজ কয় রাকাত']){
   const found=await browser.search(q);const ids=found.texts.map(x=>x.k);
   const data=await ask(q,ids);
   assert.equal(data.grounded,true,'real article must reach the model: '+q+' '+JSON.stringify({ids}));
   assert(data.sources.length>0,q);assert(prompt.includes('Latest question: '+q),'original question is retained: '+q);
  }
  // A misspelt source word does not turn an unrelated article into evidence.
  const data=await ask('সুদ খেলে রোজা হবে কি',['0ef127f864a7f3']);
  assert.equal(data.grounded,false,'an unrelated article must not be cited for a different question');
 }finally{global.fetch=old}
 console.log('spelling variants: folded spellings, surface topics and real-article retrieval pass');
})().catch(e=>{console.error(e);process.exitCode=1});
