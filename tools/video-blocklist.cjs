/* Two independent, hand-curated lists:
   - `ids`       videos YouTube itself no longer serves (confirmed unavailable).
   - `offTopic`  videos that *do* play but are news bulletins or party-politics
                 polemics. The gallery is a dawah library, so these do not
                 belong on it even though the channel is otherwise Islamic.

   Both are kept by hand on purpose. An automatic title filter was tried and
   rejected: «জামাত» also means congregational prayer, «সরকারবাড়ী» is a mosque,
   «সরকারি চাকরি» is a fiqh topic, and «ইরান» appears in dozens of sound aqeedah
   talks — a regex over these titles condemned roughly 700 innocent videos while
   still missing «Obstruction by Jamaat-e-Islami». Reviewing the handful by eye is
   both safer and more accurate.                                                       */
'use strict';
const fs=require('fs'),path=require('path');
const ID=/^[\w-]{11}$/;
function load(){
 const data=JSON.parse(fs.readFileSync(path.join(__dirname,'video-blocklist.json'),'utf8'));
 const clean=(list,name)=>{
  if(list===undefined)return [];
  if(!Array.isArray(list)||list.some(id=>typeof id!=='string'||!ID.test(id)))throw new Error('video-blocklist.json: '+name+' অবৈধ');
  if(new Set(list).size!==list.length)throw new Error('video-blocklist.json: '+name+' পুনরাবৃত্ত আইডি');
  return list;
 };
 if(data.v!==1)throw new Error('video-blocklist.json অবৈধ');
 const ids=clean(data.ids,'ids');
 const offTopic=clean(data.offTopic,'offTopic');
 /* An id cannot be in both: unavailable already hides it. */
 for(const id of offTopic)if(ids.includes(id))throw new Error('video-blocklist.json: '+id+' দুই তালিকায় আছে');
 return {ids,offTopic};
}
function manualBlocked(){return new Set(load().ids)}
function offTopic(){return new Set(load().offTopic)}
/* Everything that must never reach the gallery. */
function hidden(){const {ids,offTopic}=load();return new Set([...ids,...offTopic])}
module.exports={manualBlocked,offTopic,hidden};
