'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
 const src=fs.readFileSync('app.js','utf8'),start=src.indexOf('/* ===== প্রশ্ন পাঠানো ====='),end=src.indexOf('/* ---- পড়ার জায়গা মনে রাখা',start);assert(start>=0&&end>start);
 function element(id,value=''){return {id,value,style:{},dataset:{},children:[],events:{},textContent:'',disabled:false,addEventListener(type,fn){this.events[type]=fn},append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items;this.textContent=''},setAttribute(){},removeAttribute(){},focus(){},select(){},setSelectionRange(){},remove(){}}}
 const nodes=Object.fromEntries(['askbtn','aq','askm','an','ac','ar','at','ab','abot','ask-form'].map(id=>[id,element(id)]));
 Object.assign(nodes.an,{value:'পরীক্ষা'});Object.assign(nodes.ac,{value:'test@example.com'});Object.assign(nodes.ar,{value:'ইসলাম'});Object.assign(nodes.at,{value:'পরীক্ষা'});Object.assign(nodes.aq,{value:'পরীক্ষামূলক প্রশ্ন?'});
 let requests=0,dbCalls=0,clipboard=0,failSend=false,failCopy=true,failDb=false;
 const context={$:id=>nodes[id]||null,ASK_ACTION:'https://formsubmit.co/ajax/test',LINKS:{whatsapp:'https://wa.me/1'},MESSENGER:'https://m.me/test',location:{hostname:'example.test'},
 navigator:{clipboard:{writeText:async()=>{clipboard++;if(failCopy)throw Error('denied')}}},document:{body:{appendChild(){}},createElement:()=>element('created'),execCommand:()=>false},
 sessionStorage:{getItem:()=>null,setItem(){}},window:{open(){}},fetch:async(url)=>{
  // Two delivery paths now run together: the Worker's database and the e-mail.
  if(String(url).includes('/questions')){dbCalls++;if(failDb)throw Error('offline');return {ok:true,json:async()=>({saved:true,pending:true})}}
  requests++;if(failSend)throw Error('offline');return {ok:true,json:async()=>({success:'true'})}},AbortController,URLSearchParams,Promise,setTimeout,clearTimeout,Date};
 vm.runInNewContext(src.slice(start,end),context);
 /* app.js calls window.fetch so a test (or an embedder) can swap delivery */
 context.window.fetch=(...a)=>context.fetch(...a);
 // The fields live in a real <form> now, so the ONE handler is its submit event:
 // pressing the button, or Enter in a field, both come through here.
 const submit=async()=>{const event={preventDefault(){this.prevented=true}};const done=nodes['ask-form'].events.submit(event);assert.equal(event.prevented,true,'the form never navigates away');await done;
  // send() is async by design (two delivery paths); the test waits for it to settle
  await new Promise(r=>setImmediate(r));}
 await submit();assert.equal(requests,1,'a quick valid submission must be sent');assert.equal(dbCalls,1,'the same question is also stored for the owner to answer');assert.match(nodes.askm.textContent,/অনুমোদন করা হলে/);assert.equal(nodes.aq.value,'');

 // The database alone is enough: the reader is told the question was stored even
 // when the e-mail copy fails, because the owner can still answer it.
 requests=0;dbCalls=0;failSend=true;nodes.aq.value='ইমেইল ছাড়াও জমা হবে?';
 await submit();assert.equal(dbCalls,1);assert.match(nodes.askm.textContent,/প্রশ্নটি জমা হয়েছে/);
 requests=0;dbCalls=0;failSend=false;

 // Only when BOTH paths fail is the question reported as undelivered.
 failDb=true;requests=0;dbCalls=0;failSend=true;nodes.aq.value='দুটি পথই ব্যর্থ?';
 await submit();assert.equal(dbCalls,1);assert.equal(requests,1);
 assert.match(nodes.askm.children[0].textContent,/নিশ্চিত করা যায়নি/,'a double failure must offer the chat paths');
 assert.equal(nodes.aq.value,'দুটি পথই ব্যর্থ?','a question that may be lost stays in the box');
 failDb=false;failSend=false;requests=0;dbCalls=0;nodes.aq.value='';
 await submit();assert.equal(requests,0,'an empty question is never sent');
 nodes.aq.value='আবার একটি প্রশ্ন?';failSend=true;failDb=true;dbCalls=0;await submit();assert.equal(requests,1);assert.equal(dbCalls,1,'the database is tried for every question');assert.equal(clipboard,0,'do not copy personal data without a click');assert.match(nodes.askm.children[0].textContent,/দুবার/);
 const copy=nodes.askm.children[1].children.find(e=>e.className==='ask-copy');assert(copy);await copy.events.click();assert.equal(copy.textContent,'কপি করা যায়নি');failCopy=false;await copy.events.click();assert.equal(copy.textContent,'কপি হয়েছে ✓');
 nodes.ab.value='spam';await submit();assert.equal(requests,1,'honeypot should still block automated messages');assert.equal(dbCalls,1);assert.match(nodes.askm.textContent,/পাঠানো হয়নি/);nodes.ab.value='';nodes.abot.value='spam';await submit();assert.equal(requests,1);assert.equal(dbCalls,1);assert.match(nodes.askm.textContent,/পাঠানো হয়নি/);
 /* FormSubmit says «needs activation»: the question is stored, so the reader is told
  it is pending, and the e-mail path is explained rather than looking broken. */
 nodes.abot.value=''; /* the honeypot was filled by the previous check */
 failSend=false;failDb=false;dbCalls=0;requests=0;
 const realFetch=context.fetch;
 context.fetch=async(url)=>{
  if(String(url).includes('/questions')){dbCalls++;return {ok:true,json:async()=>({saved:true,pending:true})}}
  requests++;return {ok:false,json:async()=>({success:'false',message:'Please activate your form: check your inbox'})}};
 nodes.aq.value='ইমেইল সক্রিয় নয়?';
 await submit();
 assert.equal(dbCalls,1,'the database still takes the question');
 assert.match(nodes.askm.textContent,/প্রশ্নটি জমা হয়েছে/,'a stored question is reported as stored');
 assert.match(nodes.askm.textContent,/অনুমতি \(Activation\)/,'and the pending activation is named');
 /* Nothing stored + not activated: the reader is told it did not arrive, with the chat paths. */
 context.fetch=async(url)=>{
  if(String(url).includes('/questions')){dbCalls++;throw Error('offline')}
  requests++;return {ok:false,json:async()=>({success:'false',message:'Form needs activation'})}};
 dbCalls=0;requests=0;nodes.aq.value='কোথাও জমা হয়নি?';
 await submit();
 assert.equal(dbCalls,1);assert.equal(requests,1);
 assert.match(nodes.askm.children[0].textContent,/অনুমতি \(Activation\) পায়নি/,'the failure names activation, not a vague network error');
 assert.equal(nodes.aq.value,'কোথাও জমা হয়নি?');
 context.fetch=realFetch;
 /* FormSubmit answering 500 (its own outage, not our form): a question that reached the
  database must say so — the reader must not think the question was lost. */
 context.fetch=async(url)=>{
  if(String(url).includes('/questions')){dbCalls++;return {ok:true,json:async()=>({saved:true,pending:true})}}
  requests++;return {ok:false,status:500,json:async()=>{throw Error('html error page')}}};
 dbCalls=0;requests=0;nodes.aq.value='ইমেইল সার্ভার ভাঙা?';
 await submit();
 assert.equal(dbCalls,1);assert.equal(requests,1);
 assert.match(nodes.askm.textContent,/জমা হয়েছে/, 'a stored question is never reported as lost');
 assert.match(nodes.askm.textContent,/৫০০/, 'the provider outage is named');
 assert.match(nodes.askm.textContent,/অ্যাডমিন প্যানেল/, 'and the console is offered as the way it gets answered');
 assert.equal(nodes.aq.value,'', 'a stored question clears the box');
 /* The same outage with nothing stored: the chat paths are the only way left. */
 context.fetch=async(url)=>{
  if(String(url).includes('/questions')){dbCalls++;throw Error('offline')}
  requests++;return {ok:false,status:500,json:async()=>{throw Error('html error page')}}};
 dbCalls=0;requests=0;nodes.aq.value='কোথাও জমা হয়নি (৫০০)';
 await submit();
 assert.match(nodes.askm.children[0].textContent,/৫০০/,'the double failure names the outage');
 assert.equal(nodes.aq.value,'কোথাও জমা হয়নি (৫০০)','and keeps the question');
 context.fetch=realFetch;
 console.log('question form: quick delivery, uncertain failure, explicit copy and honeypot pass; activation and a dead provider are explained');
})().catch(e=>{console.error(e);process.exitCode=1});
