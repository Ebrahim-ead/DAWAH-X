'use strict';
// Server-side corpus search over the real search index, with the real worker.
// Scripture sources and the model are mocked, so this proves retrieval and
// citation plumbing, never the religious accuracy of an answer.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'..');
 const {siteSearch,typoDistance}=await import('../ai-worker/site-search.mjs');
 const {localizeWords}=await import('../ai-worker/query-words.mjs');
 const {default:worker}=await import('../ai-worker/worker.mjs');
 // The site's own files stand in for the published origin.
 const siteFetch=async u=>{
  u=String(u).replace('https://ebrahim-ead.github.io/DAWAH-X/','');
  const file=path.join(root,u);
  if(!file.startsWith(root)||!fs.existsSync(file))return new Response('',{status:404});
  return new Response(fs.readFileSync(file));
 };
 const search=async(q,extra)=>siteSearch(localizeWords(q),new Set(),{limit:4,...extra});

 const old=global.fetch;
 try{
  global.fetch=siteFetch;
  // A Banglish question is mapped onto the spelling the site publishes, then
  // answered from an article that really discusses the subject.
  assert.equal(localizeWords('namaz er somoy ki').includes('নামাজ'),true,'Banglish words must reach the index');
  const namaz=await search('namaz er somoy ki');
  assert.equal(namaz.failed,false);
  assert(namaz.items.length>0,'a Banglish question must find real articles');
  assert(namaz.items.some(x=>x.title&&x.title.includes('নামাজ')||x.title.includes('ছালাত')||x.title.includes('ওয়াক্ত')),'Banglish answer must be the related article');

  // Bengali orthography the sources disagree about (নামায/নামাজ, সূদ/সুদ) is
  // not a misspelling and must be answered rather than "corrected".
  const sud=await search('সুদ কেন হারাম');
  assert.equal(sud.failed,false);assert.equal(sud.correction,undefined,'a spelling variant is not a correction');
  assert(sud.items.length>0,'orthography variants must still find the article');

  // A misspelling is found through the title vocabulary, and disclosed.
  const typo=await search('মসজিত কতটি');
  assert.equal(typo.failed,false);
  assert.equal(typo.correction&&typo.correction.from,'মসজিত');
  assert.equal(typo.correction.to,'মসজিদ');
  assert(typo.items.length>0,'the corrected spelling must be searched too');
  assert.equal(typoDistance('মসজিত','মসজিদ'),1);
  assert.equal(typoDistance('তাহাজুদ','তাহাজ্জুদ'),0,'a doubled consonant is not a misspelling');
  assert.equal(typoDistance('সুদ','সুদের'),Infinity,'a word ending is not a misspelling');

  // Foreign script and language questions are still routed to the same articles.
  for(const q of ['نماز کا وقت','नमाज़ का समय','what is the time of prayer']){
   const found=await search(q);
   assert.equal(found.failed,false,q);
  }
  // Unknown wording finds nothing and claims nothing: no invented correction.
  const nonsense=await search('কোয়ান্টামফটোনিক্স জিবরিশ');
  assert.equal(nonsense.failed,false);
  assert.equal(nonsense.items.length,0);assert.equal(nonsense.correction,undefined,'nothing may be invented');
  // An index that cannot be read degrades instead of failing the whole answer.
  // A fresh process is used because this one has already cached the index.
  const probe=require('node:child_process').spawnSync(process.execPath,['--input-type=module','-e',
   "globalThis.fetch=async()=>new Response('',{status:503});"+
   "const m=await import('file://"+path.join(root,'ai-worker/site-search.mjs')+"');"+
   "process.stdout.write(JSON.stringify(await m.siteSearch('নামাজ',new Set(),{limit:4})))"],
   {cwd:root,encoding:'utf8'});
  const offline=JSON.parse(probe.stdout.trim());
  assert.deepEqual({items:offline.items.length,failed:offline.failed,unavailable:offline.unavailable},{items:0,failed:false,unavailable:true});

  // The worker itself: with no page or scripture evidence it must still answer
  // from the corpus, cite the real article and expose the spelling it used.
  global.fetch=siteFetch;
  const env={ALLOWED_ORIGINS:'https://ebrahim-ead.github.io',RATE_LIMITER:{limit:async()=>({success:true})},AI:{run:async(_,args)=>({response:'উৎসের বক্তব্য অনুযায়ী উত্তর '+args.messages[1].content.match(/\[(\d+)\]/g).join(' ')})}};
  let prompt='';
  env.AI.run=async(_,args)=>{prompt=args.messages[1].content;return {response:'উৎসের বক্তব্য অনুযায়ী উত্তর [1]'}};
  const ask=async message=>{
   const r=await worker.fetch(new Request('https://worker.test/',{method:'POST',headers:{Origin:'https://ebrahim-ead.github.io','CF-Connecting-IP':'192.0.2.7','Content-Type':'application/json'},body:JSON.stringify({message,ids:[],pages:[],history:[],lookupComplete:true,allSources:true,scriptureSearch:true})}),env);
   assert.equal(r.status,200);return r.json();
  };
  const answer=await ask('namaz er somoy ki');
  assert.equal(answer.grounded,true,'the corpus alone must ground an answer');
  assert(answer.sources.length>0,'a corpus answer must cite its article');
  assert(prompt.includes('Latest question: namaz er somoy ki'),'the visitor’s own wording reaches the model');

  const corrected=await ask('মসজিত কতটি');
  assert.equal(corrected.grounded,true);
  assert(corrected.searchCorrection&&corrected.searchCorrection.to==='মসজিদ','the spelling used must be disclosed');

  // The client shows the disclosure instead of hiding it.
  assert(fs.readFileSync(path.join(root,'assistant.js'),'utf8').includes('data.searchCorrection'));
 }finally{global.fetch=old}
 console.log('assistant corpus search: whole-site retrieval, Banglish, foreign scripts, typo correction and worker grounding pass');
})().catch(e=>{console.error(e);process.exitCode=1});
