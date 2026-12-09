'use strict';
// Live probes use only public channel feeds and an opt-in dedicated test inbox.
// They never submit visitor data or log the address, request/response body.
const assert=require('node:assert/strict'),fs=require('fs');
async function request(url,options={}){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{return await fetch(url,{...options,signal:controller.signal,redirect:'error'})}finally{clearTimeout(timer)}}
(async()=>{
 if(process.argv[2]==='youtube'){
  const all=JSON.parse(fs.readFileSync('tools/video-channels.json','utf8')).channels;assert(Array.isArray(all)&&all.length);
  /* A channel added by its handle waits for the first update-videos.cjs run to
     learn its id; there is nothing to fetch until then, so it is named in the
     output instead of silently skipped. */
  const channels=all.filter(c=>/^UC[\w-]{22}$/.test(c.channelId));
  for(const channel of channels){const res=await request('https://www.youtube.com/feeds/videos.xml?channel_id='+channel.channelId);assert(res.ok,'YouTube feed HTTP '+res.status);const xml=await res.text();assert(xml.includes('<feed')&&xml.includes(channel.channelId),'unexpected public feed');}
  const pending=all.filter(c=>!/^UC[\w-]{22}$/.test(c.channelId)).map(c=>c.handle||c.title||'?');
  console.log('Live YouTube public channel feeds reachable:',channels.length,'(does not test playback or every video).'
    +(pending.length?' Waiting for their first sync (handle only): '+pending.join(', '):''));
 }else if(process.argv[2]==='form'){
  const email=process.env.FORM_TEST_INBOX||'';if(!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email))throw Error('Configure FORM_TEST_INBOX as a dedicated, activated FormSubmit test inbox.');
  const res=await request('https://formsubmit.co/ajax/'+encodeURIComponent(email),{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({name:'DAWAH X synthetic CI test',topic:'Synthetic test',question:'This is an automated test, not a user question.',_subject:'DAWAH X synthetic integration test',_captcha:'false',_template:'table'})});
  let data;try{data=await res.json()}catch(_){}if(!res.ok||!data||String(data.success)!=='true')throw Error('FormSubmit did not confirm acceptance; activate the test inbox and inspect provider status.');
  console.log('FormSubmit accepted synthetic test for the configured test inbox. Confirm mailbox delivery separately.');
 }else throw Error('Expected youtube or form');
})().catch(e=>{console.error('External integration probe failed:',e.name==='AbortError'?'timed out':e.message);process.exitCode=1});
