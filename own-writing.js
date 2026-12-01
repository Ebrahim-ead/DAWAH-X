/* The source is public; only this DAWAH X entry point requires a password. */
(()=>{
 'use strict';
 const form=document.getElementById('own-gate'),password=document.getElementById('own-password'),button=document.getElementById('own-submit'),status=document.getElementById('own-status'),content=document.getElementById('own-content'),frame=document.getElementById('own-frame'),lock=document.getElementById('own-lock');
 const endpoint='https://dawahx-assistant.www-mdrazu55555.workers.dev/own-writing';
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(button.disabled||!password.value)return;
  button.disabled=true;status.textContent='যাচাই করা হচ্ছে…';
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:password.value}),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(15000)});
   password.value='';
   if(!response.ok){status.textContent=response.status===401?'পাসওয়ার্ড সঠিক নয়।':response.status===429?'অনেকবার চেষ্টা করা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।':'বিভাগটি এখন চালু নেই বা সংযোগে সমস্যা হয়েছে। পরে আবার চেষ্টা করুন।';return}
   const data=await response.json();
   // Never allow an upstream or network error to create an arbitrary iframe URL.
   if(data.url!=='https://ebrahim-ead.github.io/ead/atheism.html')throw Error('Invalid source');
   frame.src=data.url;content.hidden=false;form.hidden=true;status.textContent='';lock.focus();
  }catch(_){password.value='';status.textContent='সংযোগ পাওয়া যায়নি। ইন্টারনেট পরীক্ষা করে আবার চেষ্টা করুন।'}finally{button.disabled=false}
 });
 lock.addEventListener('click',()=>{frame.removeAttribute('src');content.hidden=true;form.hidden=false;status.textContent='';password.value='';password.focus()});
})();
