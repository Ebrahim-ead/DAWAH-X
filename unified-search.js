(function(){
 'use strict';
 var form=document.getElementById('unified-form');if(!form)return;
 var input=document.getElementById('unified-query'),status=document.getElementById('unified-status'),articleType=document.getElementById('unified-article-type'),hadithBook=document.getElementById('unified-hadith-book'),sequence=0,cache=new Map(),debounce;
 function norm(x){return String(x||'').normalize('NFC').toLowerCase().replace(/[০-৯]/g,function(d){return String('০১২৩৪৫৬৭৮৯'.indexOf(d));}).replace(/[\u200b-\u200d\ufeff\u00ad]/g,'');}
 var aliases=[['namaz','namaj','salat','salah','নামাজ','নামায','সালাত','সালাতের'],['roja','roza','siyam','রোজা','রোযা','সিয়াম','সিয়াম'],['allah','আল্লাহ'],['tawhid','tawheed','তাওহিদ','তাওহীদ'],['hadith','hadis','হাদিস','হাদীস'],['quran','কুরআন','কোরআন'],['dua','doa','দোয়া','দোয়া'],['oju','wudu','অজু','ওজু'],['usmani','উসমানী','উসমানি']].map(function(a){return [...new Set(a.map(norm))];});
 function terms(q){return [...new Set((norm(q).match(/[\p{L}\p{M}\p{N}]+/gu)||[]).filter(function(w){return [...w].length>=2&&[...w].length<=60;}))].slice(0,8).map(function(w){return aliases.find(function(a){return a.includes(w);})||[w];});}
 function matches(text,words){var s=norm(text);return words.every(function(group){return group.some(function(w){return s.includes(w);});});}
 // Quran orthography contains Uthmani vowel marks. Normalize only for Quran
 // matching; the hadith posting index must use its original normalization.
 function quranFold(x){return norm(x).replace(/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/g,'').replace(/[\u0622\u0623\u0625\u0671]/g,'ا').replace(/\u0649/g,'ي');}
 function quranMatches(text,words){var s=quranFold(text);return words.every(function(group){return group.some(function(w){var folded=quranFold(w);return folded.length>0&&s.includes(folded);});});}
 function getJSON(url){if(!cache.has(url)){var p=Promise.race([fetch(url).then(function(r){if(!r.ok)throw Error('network');return r.json();}),new Promise(function(_,rej){setTimeout(function(){rej(Error('timeout'));},8000);})]).catch(function(e){cache.delete(url);throw e;});cache.set(url,p);}return cache.get(url);}
 function box(id){return document.getElementById('unified-'+id);}
 function message(el,text){el.replaceChildren();var p=document.createElement('p');p.textContent=text;el.appendChild(p);}
 function row(el,title,detail,href){var a=document.createElement('a'),strong=document.createElement('strong'),span=document.createElement('span');a.className='unified-item';a.href=href;strong.textContent=title;span.textContent=detail;a.append(strong,span);el.appendChild(a);}
 function hash(s){var h=0x811c9dc5;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193);}return (h>>>0)%32;}
 function decode(s,max){if(typeof s!=='string'||s.length>1500000||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))throw Error('invalid index');var b=atob(s),out=[],n=0,shift=0,prev=0;for(var i=0;i<b.length;i++){var c=b.charCodeAt(i);n+=(c&127)*2**shift;if(c&128){shift+=7;if(shift>28)throw Error('invalid index');}else{var id=prev+n;if(!Number.isSafeInteger(id)||id<0||id>=max||(out.length&&id<=prev))throw Error('invalid index');out.push(id);prev=id;n=0;shift=0;}}if(shift)throw Error('invalid index');return out;}
 /* Quran search: a 114-entry manifest (a few KB) says which surahs exist, then
    the verses themselves arrive a batch at a time. A common word stops after
    the first batch, so the reader no longer waits for 3.5 MB to be parsed for
    one word. The matching rule is the same one either way. */
 async function quran(q,words){
  var meta=await getJSON('unified-search/quran-meta.json');
  if(!meta||meta.version!==1||!Array.isArray(meta.surahs)||meta.surahs.length!==114)throw Error('invalid Quran index');
  var result=[],order=meta.surahs.map(function(s){return s.n;}),BATCH=12,failed=0,deadline=Date.now()+9000;
  for(var start=0;start<order.length;start+=BATCH){
   if(Date.now()>deadline){result.timedOut=true;break;} /* শূন্য ফলেও সীমা ছাড়া পুরো ১১৪ সূরা ঘোরা যায় না */
   var batch=order.slice(start,start+BATCH);
   var parts=await Promise.all(batch.map(function(n){return getJSON('unified-search/quran/'+n+'.json').then(function(v){return v;},function(){failed++;return null;});}));
   for(var b=0;b<batch.length&&result.length<8;b++){
    var verses=parts[b];if(!Array.isArray(verses))continue;
    var name=(meta.surahs[start+b]||{}).name||String(batch[b]);
    for(var i=0;i<verses.length;i++){var v=verses[i];if(Array.isArray(v)&&quranMatches(v.join(' '),words)){
     result.push({title:'সূরা '+name+' · '+batch[b]+':'+(i+1),detail:String(v[0]||'').slice(0,210),href:'quran.html#/s/'+batch[b]+'/a/'+(i+1)});
     if(result.length===8){if(failed)result.short=false;return result;}}
   }
  }
  }
  /* A missing surah file is disclosed, never shown as «কোনো মিল নেই» */
  if(failed&&!result.length)throw Error('quran shard');
  if(failed)result.partial=failed; /* some surahs are missing — the caller says so */
  return result;
 }
 async function shardRows(id,section){var url='scripture-hadith-'+id+'-'+section+'.json.gz',r=await Promise.race([fetch(url),new Promise(function(_,rej){setTimeout(function(){rej(Error('timeout'));},8000);})]);if(!r.ok)throw Error('hadith shard');var raw=new Uint8Array(await r.arrayBuffer());if(raw.length>8*1024*1024||!window.fflate)throw Error('hadith size');var bytes=raw[0]===31&&raw[1]===139?window.fflate.gunzipSync(raw):raw;if(bytes.length>8*1024*1024)throw Error('hadith size');var rows=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(!Array.isArray(rows))throw Error('hadith rows');return rows;}
 function populateBooks(meta){if(!meta||meta.version!==1||meta.shards!==32||!Array.isArray(meta.books))throw Error('hadith metadata');if(hadithBook.options.length!==1)return;meta.books.forEach(function(b){if(!b||!/^[a-z]+$/.test(b.id)||typeof b.name!=='string'||typeof b.edition!=='string')return;var opt=document.createElement('option');opt.value=b.id;opt.textContent=b.name+' · '+b.edition;hadithBook.appendChild(opt);});}
 async function hadith(q,words,bookFilter){
  var keyGroups=words.map(function(g){return [...new Set(g.filter(function(w){return [...w].length>=4;}).map(function(w){return [...w].slice(0,4).join('');}))];}).filter(function(g){return g.length;});if(!keyGroups.length)return {rows:[],limited:true,failed:false,short:true};
  var keys=[...new Set(keyGroups.flat())],meta=await getJSON('unified-search/hadith-meta.json');
  if(!meta||meta.version!==1||meta.shards!==32||!Array.isArray(meta.docs)||!Array.isArray(meta.books)||meta.docs.length>100000)throw Error('hadith metadata');
  populateBooks(meta);
  var ids=[...new Set(keys.map(hash))],parts=await Promise.all(ids.map(function(id){return getJSON('unified-search/hadith-'+String(id).padStart(2,'0')+'.json');}));
  var by=new Map(ids.map(function(id,i){return [id,parts[i]];}));var sets=keyGroups.map(function(group){var union=new Set();group.forEach(function(k){var data=by.get(hash(k));if(!data||typeof data!=='object')throw Error('invalid index');if(Object.hasOwn(data,k))decode(data[k],meta.docs.length).forEach(function(id){union.add(id);});});return [...union];}).sort(function(a,b){return a.length-b.length;});
  if(!sets.length||!sets[0].length)return {rows:[],limited:false,failed:false};
  var other=sets.slice(1).map(function(a){return new Set(a);}),candidates=sets[0].filter(function(id){return other.every(function(s){return s.has(id);});});
  var groups=new Map();for(var n of candidates){var d=meta.docs[n],b=Array.isArray(d)&&meta.books[d[0]];if(!b||!/^[a-z]+$/.test(b.id)||!Number.isInteger(d[1])||d[1]<0||!Number.isInteger(d[2])||d[2]<1)throw Error('invalid reference');if(bookFilter!=='all'&&b.id!==bookFilter)continue;var k=b.id+':'+d[1];if(!groups.has(k))groups.set(k,{book:b,section:d[1],indices:[]});groups.get(k).indices.push(d[2]);}
  // Group across editions, round-robin, and bound network traffic. An omitted
  // group or failed shard is explicitly disclosed, never shown as exhaustive.
  var lists=new Map();groups.forEach(function(g){var list=lists.get(g.book.id)||[];list.push(g);lists.set(g.book.id,list);});var chosen=[],round=0;while(chosen.length<24&&[...lists.values()].some(function(a){return round<a.length;})){for(var a of lists.values()){if(a[round])chosen.push(a[round]);if(chosen.length===24)break;}round++;}
  var limited=chosen.length<groups.size,failed=false,result=[];for(var start=0;start<chosen.length;start+=4){var batch=chosen.slice(start,start+4),loaded=await Promise.allSettled(batch.map(function(g){return shardRows(g.book.id,g.section);}));
   for(var i=0;i<batch.length;i++){if(loaded[i].status!=='fulfilled'){failed=true;continue;}var g=batch[i],wanted=new Set(g.indices);for(var r of loaded[i].value){if(!Array.isArray(r)||r.length!==11||!wanted.has(r[0]))continue;var text=[r[3],r[4],r[6],r[8]].join(' ');if(!matches(text,words))continue;result.push({title:g.book.name+' · উৎসের নম্বর '+r[1],detail:String(r[3]||r[4]||'').replace(/\s+/g,' ').slice(0,200)+' · '+g.book.edition,href:'hadith.html#/hadith2/'+g.book.id+'/'+r[0]});if(result.length>=8)return {rows:result,limited:true,failed:failed};}}
  }return {rows:result,limited:limited,failed:failed};
 }
 function books(words){var out=[];(window.ISLAMIC_BOOKS||[]).forEach(function(g){g.items.forEach(function(item){if(matches(g.name+' '+(item.writer||'')+' '+item.name,words))out.push({title:item.name,detail:g.name+' · '+(item.writer||(g.reader==='pdf'?'উৎসে তালিকাভুক্ত PDF':'Google Drive')),href:'islamic-book-read.html?book='+encodeURIComponent(item.id)});});});return out.slice(0,8);}
 async function articles(q,type){if(typeof window.dawahxAssistantSearch!=='function')throw Error('site search unavailable');var found=await window.dawahxAssistantSearch(q);if(!found||!Array.isArray(found.texts))throw Error('site search unavailable');return found.texts.filter(function(x){return type==='all'||x.side===type;}).map(function(x){return {title:x.title,detail:'ইসলামিক প্রশ্নোত্তর',href:'read.html?k='+encodeURIComponent(x.k)};});}
 async function videos(words){var data=await getJSON('youtube-videos.json');if(!Array.isArray(data))throw Error('invalid videos');var rows=[];for(var v of data){if(!v||!/^[-\w]{11}$/.test(v.id||'')||typeof v.title!=='string'||typeof v.channelTitle!=='string')continue;if(matches(v.title+' '+v.channelTitle,words)){rows.push({title:v.title,detail:v.channelTitle+' · ভিডিওর শিরোনাম',href:'videos.html?v='+encodeURIComponent(v.id)});if(rows.length===8)break;}}return rows;}
 function display(id,items,extra){var el=box(id);el.replaceChildren();if(!items.length)message(el,'এই সীমিত অনুসন্ধানে কোনো মিল পাওয়া যায়নি।');else items.forEach(function(x){row(el,x.title,x.detail,x.href);});if(extra){var p=document.createElement('p');p.textContent=extra;el.appendChild(p);}}
 async function search(q){
  var ticket=++sequence,words=terms(q),ids=['quran','hadith','articles','books','videos'],selected=[...form.querySelectorAll('fieldset input:checked')].map(function(x){return x.value;});
  if(!words.length||!selected.length){status.textContent=!words.length?'কমপক্ষে দুই অক্ষরের শব্দ লিখুন।':'অন্তত একটি বিভাগ নির্বাচন করুন।';ids.forEach(function(id){message(box(id),'অনুসন্ধানের জন্য শব্দ ও বিভাগ বেছে নিন।');});return;}
  var url=new URL(location.href);url.searchParams.set('q',q);history.replaceState(null,'',url.pathname+url.search);
  status.textContent='অনুসন্ধান চলছে…';ids.forEach(function(id){message(box(id),selected.includes(id)?'খোঁজা হচ্ছে…':'এই বিভাগ নির্বাচন করা হয়নি।');});
  document.getElementById('unified-questions-more').href='fatwa.html?s='+encodeURIComponent(q);document.getElementById('unified-fatwa-more').href='fatwa.html?s='+encodeURIComponent(q);
  document.getElementById('unified-quran-more').href='quran.html#/search?q='+encodeURIComponent(q);document.getElementById('unified-hadith-more').href='hadith.html#/hadith2/search?q='+encodeURIComponent(q);
  var tasks={quran:function(){return quran(q,words);},hadith:function(){return hadith(q,words,hadithBook.value);},articles:function(){return articles(q,articleType.value);},books:function(){return Promise.resolve(books(words));},videos:function(){return videos(words);}};
  var failures=[],pending=selected.length;
  // Render each section as soon as it completes. A newer edit invalidates all
  // older results, including errors, even while the debounce timer is pending.
  await Promise.all(selected.map(async function(id){
   try{var value=await tasks[id]();if(ticket!==sequence)return;
    if(id==='hadith'){if(value.failed)failures.push(id);display(id,value.rows,value.short?'হাদিসে খুঁজতে অন্তত চার অক্ষরের একটি শব্দ ব্যবহার করুন।':value.failed?'কিছু হাদিস ফাইল পাওয়া যায়নি; অনুসন্ধান অসম্পূর্ণ।':value.limited?'শুধু কিছু মিল দেখানো হয়েছে। আরও ফলের জন্য হাদিসে খুঁজুন।':'');}
    else display(id,value,id==='articles'?'লেখার অনুসন্ধান সীমিত; সম্পূর্ণ ফলের জন্য সংশ্লিষ্ট প্রশ্নোত্তর বিভাগে খুঁজুন।':value.timedOut?'সময় সীমায় সব সূরা পরীক্ষা করা যায়নি; ফল অসম্পূর্ণ।':value.partial?'কিছু সূরা ফাইল পাওয়া যায়নি; অনুসন্ধান অসম্পূর্ণ।':value.length===8?'প্রথম ৮টি মিল দেখানো হয়েছে।':'');
   }catch(_){if(ticket!==sequence)return;failures.push(id);message(box(id),'এই বিভাগে অনুসন্ধান সম্পূর্ণ হয়নি। সংযোগ পরীক্ষা করে আবার খুঁজুন।');}
   finally{if(ticket===sequence&&!--pending)status.textContent=failures.length?'কিছু বিভাগে অনুসন্ধান অসম্পূর্ণ। আবার চেষ্টা করুন।':'অনুসন্ধান সম্পন্ন। ফলাফল যাচাইয়ের জন্য মূল পাঠ খুলুন।';}
  }));
 }
 function schedule(){clearTimeout(debounce);++sequence;var q=input.value.trim();if(!q){var url=new URL(location.href);url.searchParams.delete('q');history.replaceState(null,'',url.pathname+url.search+url.hash);status.textContent='অনুসন্ধানের শব্দ লিখুন।';['quran','hadith','articles','books','videos'].forEach(function(id){message(box(id),'অনুসন্ধান করলে এখানে ফল দেখাবে।');});[['unified-questions-more','fatwa.html'],['unified-fatwa-more','fatwa.html'],['unified-quran-more','quran.html'],['unified-hadith-more','hadith.html']].forEach(function(x){document.getElementById(x[0]).href=x[1];});return;}debounce=setTimeout(function(){search(q);},350);}
 input.addEventListener('input',schedule);
 form.addEventListener('change',function(e){if(e.target.matches('fieldset input,select'))schedule();});
 form.addEventListener('submit',function(e){e.preventDefault();clearTimeout(debounce);var q=input.value.trim();if(q)search(q);});
 var initial=new URLSearchParams(location.search).get('q');if(initial){input.value=initial;search(initial);}

}());
