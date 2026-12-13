(function(){
  'use strict';
  // দুই ধরনের সংগ্রহ:
  //   reader:'pdf'   — তাওহীদ লাইব্রেরীর PDF, সাইটের নিজের পাঠকে (PDF.js) পড়া যায়
  //   reader:'drive' — ইসলামিক বই সমাহারের Google Drive ফাইল; ব্রাউজার থেকে সরাসরি PDF আনা যায় না,
  //                    তাই Drive-এর নিজের প্রিভিউ (iframe) দেখানো হয়, পাশে ডাউনলোড ও মূল ফাইলের লিংক।
  //   host:'islamhouse' — একই PDF পাঠক, কিন্তু ফাইল islamhouse-এর সার্ভারে (CORS ও Range আছে)।
  //                    ভূমিকা (লেখা/অনুবাদ/সম্পাদনা) আলাদা দেখানো হয় — সবই «তাঁর লেখা» নয়।
  var groups=window.ISLAMIC_BOOKS||[], root=document.querySelector('[data-books-page]');
  if(!root)return;
  var $=function(id){return document.getElementById(id);}, entries=new Map(), byGroup=new Map(), storageKey='dawahx-books-progress-v1';
  groups.forEach(function(group){byGroup.set(group.id,group);group.items.forEach(function(item,i){entries.set(item.id,{item:item,group:group,index:i});});});
  function normalize(value){return String(value||'').toLowerCase().replace(/[০-৯]/g,function(d){return String('০১২৩৪৫৬৭৮৯'.indexOf(d));}).replace(/\s+/g,' ').trim();}
  /* বাংলা সংখ্যা: সাইটের বাকি সব জায়গা (২৬টি সংগ্রহ, ১১৪টি সূরা) বাংলা অঙ্কে
     লেখে, শুধু এই পাতাটি ল্যাটিন অঙ্কে লিখত — একই পর্দায় উপরের ব্যানারে «২৬টি
     সংগ্রহ» আর পাশের গুনতিতে «26টি সংগ্রহ»। এখন সব এক। */
  var BN_FMT;
  function bnNum(n){
    if(n===null||n===undefined||n==='')return '';
    if(!BN_FMT){try{BN_FMT=new Intl.NumberFormat('bn-BD')}catch(e){BN_FMT=null}}
    var v=typeof n==='number'?n:Number(String(n).replace(/[^0-9.-]/g,''));
    if(!isFinite(v))return String(n);
    return BN_FMT?BN_FMT.format(v):String(v).replace(/[0-9]/g,function(d){return '০১২৩৪৫৬৭৮৯'.charAt(+d)});
  }
  function bookURL(item,n){return 'islamic-book-read.html?book='+encodeURIComponent(item.id)+(n?'&page='+n:'');}
  function groupURL(group){return 'islamic-book-collection.html?collection='+encodeURIComponent(group.id);}
  // উৎস পাতা: Drive-এ থাকলে Drive, ব্লগ-লিংক হলে সেটি, নইলে তাওহীদ লাইব্রেরীর ফ্লিপবুক পাতা
  function whereURL(entry){var item=entry.item;if(item.link)return item.link;if(item.drive)return 'https://drive.google.com/file/d/'+item.drive+'/view';return item.page||item.pdf;}
  function downloadURL(entry){var item=entry.item;return item.download||(item.drive?'https://drive.google.com/uc?export=download&id='+item.drive:(item.pdf||item.link||whereURL(entry)));}
  // মূল ফাইল: নথির নিজের PDF, নইলে Drive প্রিভিউ; Drive আইডি না থাকলে (ব্লগ-লিংক সারি) উৎসের পাতা
  function mainURL(entry){var item=entry.item;if(entry.group.reader==='pdf')return item.pdf;if(item.drive)return 'https://drive.google.com/file/d/'+item.drive+'/preview';return item.link||entry.group.source;}
  function imprint(entry){return entry.item.imprint||(entry.item.writer&&entry.item.writer!==entry.group.name?entry.item.writer:'');}
  function subtitle(entry){var bits=[entry.item.writer,entry.item.imprint].filter(Boolean);return bits.length?bits.join(' · '):entry.group.name;}
  // ইসলামহাউসের বইয়ে ভূমিকা আগে: «লেখা · লেখকেরা» / «অনুবাদ · লেখকেরা» / «সম্পাদনা · লেখকেরা»
  function roleText(entry){var item=entry.item;if(!item.roleLabel)return subtitle(entry);return item.roleLabel+(item.writer?' · '+item.writer:'');}
  function saved(){try{var data=JSON.parse(localStorage.getItem(storageKey)||'{}');return data&&typeof data==='object'&&!Array.isArray(data)?data:{};}catch(_){return {};}}
  function savedPage(data,id){var n=data.pages&&Number(data.pages[id]);return Number.isSafeInteger(n)&&n>0&&n<=100000?n:0;}
  function savePage(id,n){try{var data=saved();if(!data.pages||typeof data.pages!=='object'||Array.isArray(data.pages))data.pages={};data.pages[id]=n;data.last=id;localStorage.setItem(storageKey,JSON.stringify(data));}catch(_){} }
  var bookmarkKey='dawahx-books-bookmarks-v1',scaleKey='dawahx-books-scale-v1';
  function bookmarks(){try{var a=JSON.parse(localStorage.getItem(bookmarkKey)||'[]');return Array.isArray(a)?a.filter(function(x){return x&&entries.has(x.id)&&Number.isSafeInteger(x.page)&&x.page>0&&x.page<=100000;}).slice(0,102):[];}catch(_){return [];}}
  function setBookmarks(a){try{localStorage.setItem(bookmarkKey,JSON.stringify(a));return true;}catch(_){return false;}}
  function savedScale(){try{var n=Number(localStorage.getItem(scaleKey));return [1,1.25,1.5].includes(n)?n:1;}catch(_){return 1;}}
  function element(tag,className,text){var el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
  function aLink(text,url,className){var a=element('a',className,text);a.href=url;return a;}
  var type=root.dataset.booksPage;
  if(type==='catalog'){
    // Redirect links created by the original in-page reader without dropping their page number.
    var old=new URLSearchParams(location.hash.slice(1)), legacy=entries.get(old.get('book'));
    if(legacy){var oldPage=Number(old.get('page'));location.replace(bookURL(legacy.item,Number.isSafeInteger(oldPage)&&oldPage>0?oldPage:1));return;}
    var data=saved(),last=entries.get(data.last),lp=last?savedPage(data,last.item.id):0;
    if(last&&lp&&last.group.reader==='pdf'){$('books-resume').hidden=false;$('books-resume-title').textContent=last.item.name;$('books-resume-page').textContent='পৃষ্ঠা '+bnNum(lp);$('books-resume-link').href=bookURL(last.item,lp);}
    var marks=bookmarks();if(marks.length){$('books-saved').hidden=false;marks.forEach(function(mark){var found=entries.get(mark.id),a=aLink(found.item.name+' · পৃষ্ঠা '+mark.page,bookURL(found.item,mark.page),'books-match-link');$('books-saved-list').appendChild(a);});}
    var input=$('books-search'), filter='all';
    // A link from the assistant (or a shared search) can name the book it means;
    // the list then opens already filtered on that name instead of unfiltered.
    var wantedName=(new URLSearchParams(location.search).get('q')||'').trim().slice(0,60);
    if(wantedName)input.value=wantedName;
    function searchCatalog(){
      var q=normalize(input.value),visible=0,matchedItems=0;
      document.querySelectorAll('.books-card').forEach(function(card){
        var group=byGroup.get(card.dataset.group),matches=group.items.filter(function(item){return !q||normalize(group.name+' '+(item.writer||'')+' '+(item.imprint||'')+' '+item.name).indexOf(q)!==-1;}), matchesGroup=q&&normalize(group.name).indexOf(q)!==-1;
        var show=(filter==='all'||group.kind===filter)&&(!q||matchesGroup||matches.length>0),box=card.querySelector('.books-match-list');card.hidden=!show;box.hidden=true;box.textContent='';
        if(!show)return;visible++;matchedItems+=q&&!matchesGroup?matches.length:group.items.length;
        if(q&&!matchesGroup&&matches.length){box.hidden=false;matches.slice(0,3).forEach(function(item){box.appendChild(aLink(item.name,bookURL(item),'books-match-link'));});if(matches.length>3)box.appendChild(element('p','books-match-more','আরও '+(matches.length-3)+'টি মিল এই সংগ্রহে'));}
      });
      $('books-count').textContent=bnNum(visible)+'টি সংগ্রহ · '+bnNum(matchedItems)+'টি বই / খণ্ড';$('books-empty').hidden=visible>0;
    }
    input.addEventListener('input',searchCatalog);
    document.querySelectorAll('.books-filter').forEach(function(button){button.addEventListener('click',function(){filter=button.dataset.filter;document.querySelectorAll('.books-filter').forEach(function(b){var active=b===button;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});searchCatalog();});});
    searchCatalog();return;
  }
  var params=new URLSearchParams(location.search);
  // আগে islamhouse-এর বই আলাদা সংগ্রহে ছিল; এখন সেই সংগ্রহ লেখকের এক সংগ্রেহেই মেশানো —
  // পুরোনো সংরক্ষিত লিংক/বুকমার্ক ভাঙে না, সোজা নতুন ঠিকানায় পাঠানো হয়।
  var mergedInto={ihzakaria:'ibzakaria',ihuthaimin:'ibuthaimin',ihbinbaz:'ibbinbaz',ihfaizi:'ibfaizi',ihfawzan:'ibfawzan',ihalbani:'ibalbani',ihjahangir:'ibjahangir'};
  if(type==='collection'&&mergedInto[params.get('collection')]&&byGroup.has(mergedInto[params.get('collection')])){location.replace(groupURL(byGroup.get(mergedInto[params.get('collection')])));return;}
  if(type==='collection'){
    var group=byGroup.get(params.get('collection'));
    if(!group){$('collection-content').hidden=true;$('collection-error').hidden=false;return;}
    document.title=group.name+' — DAWAH X';$('collection-crumb').textContent=group.name;$('collection-kind').textContent=group.kind+' · বইয়ের সংগ্রহ';$('collection-title').textContent=group.name;
    $('collection-description').textContent=group.host==='islamhouse'
      ?'ইসলামহাউসে এই লেখকের পাতায় থাকা সব বই — কিছু তাঁর লেখা, কিছু তাঁর অনুবাদ ও সম্পাদনা; প্রতিটি বইয়ের পাশে ভূমিকা লেখা আছে। বই সাইটের নিজের পাঠকে ইসলামহাউসের PDF থেকে খোলে, তাই ইন্টারনেট সংযোগ লাগবে।'
      :group.mixed
      ?'এই লেখকের সব বই এক জায়গায় — ইসলামিক বই সমাহারের Google Drive ফাইল এবং ইসলামহাউসের PDF। Drive-এর বই নিচের প্রিভিউতে, ইসলামহাউসের বই সাইটের নিজের পাঠকে খোলে; ইন্টারনেট সংযোগ লাগবে।'
      :group.reader==='pdf'?'উৎসে পাওয়া খণ্ডগুলো থেকে একটি বেছে নিন। প্রতিটি খণ্ড সাইটের নিজের পাঠকে খুলবে।':'প্রতিটি বইয়ের পাশে ডাউনলোড বা উৎসের পাতার লিংক আছে। বই খুললে Google Drive-এর প্রিভিউ দেখা যাবে; ড্রাইভে ফাইল না থাকলে উৎসের নিজের পাতা খুলবে।';
    $('collection-count').textContent=group.items.length+'টি বই / খণ্ড';$('collection-reader-mode').textContent=group.mixed?'Google Drive প্রিভিউ + অনলাইন PDF পাঠক':(group.reader==='pdf'?'অনলাইন PDF পাঠক':'Google Drive প্রিভিউ');
    var list=$('volume-list'),s=saved();group.items.forEach(function(item,i){
      var entry={item:item,group:group,index:i};
      var row=element('div','books-volume-row'),a=aLink('',bookURL(item),'books-volume'),icon=element('span','volume-number',String(i+1).padStart(2,'0')),copy=element('span','volume-copy'),name=element('strong','',item.name),progress=savedPage(s,item.id);
      // মিশ্র সংগ্রহ: PDF-বই ও Drive-বই পাশাপাশি — কোনটা কীভাবে খুলবে সেটি নোটেই লেখা থাকে
      var detail=roleText(entry),isPdf=!!item.pdf,note=isPdf?(progress?'পৃষ্ঠা '+bnNum(progress)+' থেকে পড়া চালিয়ে যান':(item.role||group.host==='islamhouse'?'ইসলামহাউস PDF · '+detail:'অনলাইন PDF · খণ্ড খুলুন')):(detail||'Google Drive · অনলাইনে পড়ুন');
      copy.append(name,element('small','',note));a.append(icon,copy,element('span','volume-arrow','→'));a.dataset.search=normalize(item.name+' '+(item.writer||'')+' '+(item.imprint||''));
      row.appendChild(a);
      // Drive আইডি নেই = ব্লগ-পৃষ্ঠার লিংক; তখন ডাউনলোডের দাবি নয়, «উৎসের পাতা» খোলে
      var grab=aLink(item.drive||item.pdf?'ডাউনলোড':'উৎসের পাতা','','books-volume-download');grab.href=downloadURL(entry);
      if(item.drive||item.pdf){grab.setAttribute('download','');grab.title=item.name+' ডাউনলোড';}
      else{grab.classList.add('books-volume-link');grab.title=item.name+' — উৎসের পাতায় পড়ুন';}
      grab.target='_blank';grab.rel='noopener noreferrer';row.appendChild(grab);
      list.appendChild(row);
    });
    function filterVolumes(){var q=normalize($('volume-search').value),n=0;list.querySelectorAll('.books-volume-row').forEach(function(row){row.hidden=!!q&&row.dataset.search.indexOf(q)===-1;if(!row.hidden)n++;});$('volume-count').textContent=n+'টি বই / খণ্ড';$('volume-empty').hidden=n>0;}
    list.querySelectorAll('.books-volume-row').forEach(function(row){row.dataset.search=row.querySelector('.books-volume').dataset.search;});
    $('volume-search').addEventListener('input',filterVolumes);filterVolumes();return;
  }
  if(type!=='reader')return;
  var entry=entries.get(params.get('book'));
  if(!entry){$('books-reader').hidden=true;$('books-error').hidden=false;return;}
  var item=entry.item,mode=entry.group.reader,doc=null,loading=null,renderTask=null,version=0,drawId=0,resizeTimer=0,canvas=$('books-canvas'),scale=savedScale();
  var requestedPage=Number(params.get('page')),progress=savedPage(saved(),item.id);
  var page=params.has('page')?(Number.isSafeInteger(requestedPage)&&requestedPage>0?requestedPage:1):(progress||1);
  document.title=item.name+' — DAWAH X';$('books-reader-title').textContent=item.name;
  $('books-reader-subtitle').textContent=mode==='pdf'?(entry.group.name+' · '+roleText(entry)):(item.pdf?(item.role?'ইসলামহাউস · '+roleText(entry):entry.group.name+' · '+roleText(entry)):subtitle(entry));
  $('books-back').textContent=entry.group.name;$('books-back').href=groupURL(entry.group);$('books-all-volumes').href=groupURL(entry.group);
  $('books-source').href=whereURL(entry);$('books-original').href=mainURL(entry);
  $('books-download').href=downloadURL(entry);$('books-download').setAttribute('download','');
  $('books-download').setAttribute('aria-label',item.name+' ডাউনলোড');
  if(entry.index>0){$('books-previous-volume').hidden=false;$('books-previous-volume').href=bookURL(entry.group.items[entry.index-1]);}
  if(entry.index+1<entry.group.items.length){$('books-next-volume').hidden=false;$('books-next-volume').href=bookURL(entry.group.items[entry.index+1]);}
  function message(text){$('books-status').textContent=text;}
  // ইসলামহাউসের বই: ফাইল অন্য সার্ভারে — পাঠকের নোটে সেটি স্পষ্ট রাখা হয়
  if(entry.group.host==='islamhouse'||/^https:\/\/d1\.islamhouse\.com\//.test(item.pdf||'')){$('books-reader-note').textContent='ইসলামহাউস (islamhouse.com) থেকে লোড হয় · ইন্টারনেট সংযোগ প্রয়োজন';}

  if(mode==='drive'&&!item.pdf){
    // Drive প্রিভিউ: নিজের রিডার নয় — Drive-এর ভেতরের পর্দা। নিয়ন্ত্রণ ও পৃষ্ঠা شمار Drive-এর।
    $('books-pdf-block').hidden=true;$('books-drive-block').hidden=false;
    $('books-reader-note').textContent='Google Drive থেকে লোড হয়';
    var frame=$('books-drive-frame');
    frame.src='https://drive.google.com/file/d/'+item.drive+'/preview';
    frame.title=item.name+' — Google Drive প্রিভিউ';
    $('books-drive-open').href='https://drive.google.com/file/d/'+item.drive+'/view';
    $('books-bookmark').hidden=true;
    if(!item.drive){
      $('books-drive-block').hidden=true;$('books-pdf-block').hidden=true;
      $('books-status').textContent='এই বইয়ের ফাইল Drive-এ নেই; উৎসের নিজের পাতায় পড়তে হবে।';
      message('এই বইয়ের ফাইল Drive-এ নেই; উৎসের নিজের পাতায় পড়তে হবে।');
    }else message('বইটি Google Drive প্রিভিউতে খোলা হচ্ছে। না খুললে নিচের লিংক ব্যবহার করুন।');
    $('books-share').addEventListener('click',async function(){try{await navigator.clipboard.writeText(location.href.split('#')[0]);message('এই বইয়ের লিংক কপি হয়েছে।');}catch(_){message('লিংক কপি করা যায়নি। ব্রাউজারের ঠিকানা থেকে কপি করুন।');}});
    return;
  }

  $('books-scale').value=String(scale);
  function updateBookmark(){var marked=bookmarks().some(function(x){return x.id===item.id&&x.page===page;});$('books-bookmark').setAttribute('aria-pressed',String(marked));$('books-bookmark').textContent=marked?'★ এই পৃষ্ঠা সরান':'☆ এই পৃষ্ঠা রাখুন';}
  $('books-bookmark').addEventListener('click',function(){if(!doc){message('পৃষ্ঠা লোড হওয়ার পর সংরক্ষণ করুন।');return;}var a=bookmarks(),exists=a.some(function(x){return x.id===item.id&&x.page===page;});a=a.filter(function(x){return !(x.id===item.id&&x.page===page);});if(!exists){if(a.length>=102){message('১০২টি বুকমার্কের সীমা পূর্ণ। আগে একটি সরান।');return;}a.unshift({id:item.id,page:page});}if(!setBookmarks(a)){message('ব্রাউজারে বুকমার্ক সংরক্ষণ করা যায়নি।');return;}updateBookmark();message(exists?'বুকমার্ক সরানো হয়েছে।':'এই পৃষ্ঠা এই ব্রাউজারে সংরক্ষিত হয়েছে।');});
  function controls(){updateBookmark();var ready=!!doc;['books-prev','books-bottom-prev'].forEach(function(id){$(id).disabled=!ready||page<=1;});['books-next','books-bottom-next'].forEach(function(id){$(id).disabled=!ready||page>=doc.numPages;});$('books-page').value=String(page);$('books-page-total').textContent='/ '+(ready?bnNum(doc.numPages):'—');$('books-bottom-page').textContent=ready?'পৃষ্ঠা '+bnNum(page)+' / '+bnNum(doc.numPages):'—';$('books-progress-fill').style.width=ready?(page/doc.numPages*100)+'%':'0%';}
  function syncURL(){var url=new URL(location.href);url.searchParams.set('book',item.id);url.searchParams.set('page',String(page));url.hash='';history.replaceState(null,'',url.pathname+url.search);}
  function ensurePdf(){return window.pdfjsLib?Promise.resolve(window.pdfjsLib):import('./books-pdf.min.mjs');}
  async function draw(ticket){
    if(!doc)return;var drawing=++drawId,previous=renderTask;renderTask=null;
    if(previous){try{previous.cancel();await previous.promise.catch(function(){});}catch(_){}}
    var thisDoc=doc,thisPage=page;controls();message('পৃষ্ঠা '+bnNum(page)+' লোড হচ্ছে…');$('books-retry').hidden=true;canvas.hidden=true;$('books-canvas-placeholder').hidden=false;$('books-canvas-placeholder').textContent='পৃষ্ঠা লোড হচ্ছে…';
    try{
      var p=await thisDoc.getPage(thisPage);if(ticket!==version||drawing!==drawId||thisDoc!==doc||thisPage!==page)return;
      var initial=p.getViewport({scale:1}),space=Math.max(220,canvas.parentElement.clientWidth-8),desired=Math.min(2.5,space/initial.width)*scale;
      var viewport=p.getViewport({scale:desired}),dpr=Math.min(window.devicePixelRatio||1,2),maxPixels=12000000;
      dpr=Math.min(dpr,Math.sqrt(maxPixels/(viewport.width*viewport.height)));
      canvas.width=Math.max(1,Math.floor(viewport.width*dpr));canvas.height=Math.max(1,Math.floor(viewport.height*dpr));canvas.style.width=Math.floor(viewport.width)+'px';canvas.style.height=Math.floor(viewport.height)+'px';
      var task=p.render({canvasContext:canvas.getContext('2d'),viewport:viewport,transform:[dpr,0,0,dpr,0,0]});renderTask=task;await task.promise;
      if(ticket!==version||drawing!==drawId||thisDoc!==doc||thisPage!==page)return;renderTask=null;canvas.hidden=false;$('books-canvas-placeholder').hidden=true;canvas.setAttribute('aria-label',item.name+' · পৃষ্ঠা '+bnNum(page));message('পৃষ্ঠা '+bnNum(page)+' / '+bnNum(doc.numPages));syncURL();savePage(item.id,page);
    }catch(e){if(e&&e.name==='RenderingCancelledException')return;if(ticket===version&&drawing===drawId){message('এই পৃষ্ঠাটি দেখানো যায়নি। আবার চেষ্টা করুন অথবা উৎস পাতা খুলুন।');$('books-canvas-placeholder').textContent='পৃষ্ঠা লোড করা যায়নি';$('books-retry').hidden=false;}}
  }
  async function load(){
    var ticket=++version;doc=null;if(renderTask){try{renderTask.cancel();}catch(_){}renderTask=null;}
    if(loading){try{Promise.resolve(loading.destroy()).catch(function(){});}catch(_){}loading=null;}
    canvas.hidden=true;$('books-canvas-placeholder').hidden=false;$('books-canvas-placeholder').textContent='বই লোড হচ্ছে…';$('books-retry').hidden=true;controls();message('বই লোড হচ্ছে, বড় ফাইলের জন্য কিছু সময় লাগতে পারে…');
    try{
      var lib=await ensurePdf();if(ticket!==version)return;lib.GlobalWorkerOptions.workerSrc='books-pdf.worker.min.mjs';
      var task=lib.getDocument({url:item.pdf,isEvalSupported:false});loading=task;var loaded=await task.promise;if(ticket!==version){loaded.destroy();return;}
      doc=loaded;page=Math.max(1,Math.min(page,doc.numPages));controls();draw(ticket);
    }catch(e){if(ticket===version){doc=null;controls();message('বইটি লোড করা যায়নি। ইন্টারনেট ও উৎসের সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।');$('books-canvas-placeholder').textContent='বই লোড করা যায়নি';$('books-retry').hidden=false;}}
  }
  function jump(n,scroll){if(!doc)return;var target=Math.min(doc.numPages,Math.max(1,n));if(target===page){controls();return;}page=target;draw(version);if(scroll)$('books-page-view').scrollIntoView({behavior:'smooth',block:'start'});}
  ['books-prev','books-bottom-prev'].forEach(function(id){$(id).addEventListener('click',function(){jump(page-1,id==='books-bottom-prev');});});
  ['books-next','books-bottom-next'].forEach(function(id){$(id).addEventListener('click',function(){jump(page+1,id==='books-bottom-next');});});
  $('books-jump').addEventListener('submit',function(e){e.preventDefault();var n=Number(normalize($('books-page').value));if(Number.isSafeInteger(n)&&n>0)jump(n,false);else message('একটি সঠিক পৃষ্ঠা নম্বর লিখুন।');});
  $('books-scale').addEventListener('change',function(e){scale=Number(e.target.value)||1;try{localStorage.setItem(scaleKey,String(scale));}catch(_){}draw(version);});$('books-retry').addEventListener('click',function(){if(doc)draw(version);else load();});
  $('books-share').addEventListener('click',async function(){try{var url=new URL(location.href);url.searchParams.set('book',item.id);url.searchParams.set('page',String(page));url.hash='';await navigator.clipboard.writeText(url.href);message('এই পৃষ্ঠার লিংক কপি হয়েছে।');}catch(_){message('লিংক কপি করা যায়নি। ব্রাউজারের ঠিকানা থেকে কপি করুন।');}});
  window.addEventListener('resize',function(){clearTimeout(resizeTimer);resizeTimer=setTimeout(function(){if(doc)draw(version);},180);});
  window.addEventListener('keydown',function(e){if(/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target.tagName)||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==='ArrowLeft'){e.preventDefault();jump(page-1,false);}else if(e.key==='ArrowRight'){e.preventDefault();jump(page+1,false);}});
  load();
}());
