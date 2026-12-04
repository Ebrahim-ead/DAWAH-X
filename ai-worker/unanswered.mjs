// No IP, history, user ID, answer, sources, or exact timestamp is written.
// Text can still identify a person: masking is best effort, not anonymization.
export const RETENTION_SECONDS=30*24*60*60;
// The console reads the failed questions from one place so the list, the counts and
// the «দেখা হয়েছে» mark cannot disagree about what exists.
export const UNANSWERED_PREFIX='unanswered/';
const READ_LIMIT=100;
const PANEL_LIMIT=50;
function redact(question){
 return [...String(question).replace(/[\u0000-\u001f\u007f]/g,' ')
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[ইমেইল সরানো হয়েছে]')
  .replace(/(?:https?:\/\/|www\.)[^\s]+/gi,'[লিংক সরানো হয়েছে]')
  .replace(/\+?[0-9০-৯][0-9০-৯\s().-]{7,}[0-9০-৯]/g,m=>(m.match(/[0-9০-৯]/g)||[]).length>=9?'[নম্বর সরানো হয়েছে]':m)
  .replace(/\s+/g,' ').trim()].slice(0,1000).join('');
}
// Only called after a complete search (not an outage), never for a follow-up,
// normal chat, explicit number mismatch, verification failure, or model error.
export function queueUnanswered(env,ctx,question,reason,ip){
 if(!env?.UNANSWERED_QUESTIONS||typeof env.UNANSWERED_QUESTIONS.put!=='function'||typeof env.UNANSWERED_LIMITER?.limit!=='function'||typeof ctx?.waitUntil!=='function'||!ip)return;
 if(!['no_candidates','model_abstained'].includes(reason))return;
 const text=redact(question);if(!text)return;
 try{
  const day=new Date().toISOString().slice(0,10),key='unanswered/'+day+'/'+crypto.randomUUID();
  const record=JSON.stringify({version:1,day,reason,question:text,search:'bounded'});
  const task=Promise.resolve().then(async()=>{const decision=await env.UNANSWERED_LIMITER.limit({key:ip});if(decision?.success)await env.UNANSWERED_QUESTIONS.put(key,record,{expirationTtl:RETENTION_SECONDS})}).catch(()=>console.warn('unanswered-storage-failed')); 
  ctx.waitUntil(task);
 }catch(_){console.warn('unanswered-storage-failed')}
}

// The console's list: the questions the assistant could not answer, newest first, with
// the officer's own mark («দেখা হয়েছে») kept beside the day. Reading is bounded: one
// list call and at most fifty record reads, which is what one panel refresh costs.
//
// The mark is stored on the record itself, so the thirty-day expiry stays the same and
// no second database, table or migration is needed. A record without `seen` is a
// question nobody has looked at yet — never the other way round, or a KV write that
// failed would hide a question instead of repeating it.
export async function readFailed(env){
 const bucket=env?.UNANSWERED_QUESTIONS;
 const empty={rows:[],counts:{total:0,fresh:0,seen:0}};
 if(!bucket||typeof bucket.list!=='function'||typeof bucket.get!=='function')return empty;
 let listed=null;
 try{listed=await bucket.list({prefix:UNANSWERED_PREFIX,limit:READ_LIMIT})}catch(_){return empty}
 const keys=Array.isArray(listed?.keys)?listed.keys.slice(-READ_LIMIT).reverse():[];
 const rows=[];
 for(const entry of keys){
  if(rows.length>=PANEL_LIMIT)break;
  let record=null;
  try{record=await bucket.get(entry.name,'json')}catch(_){}
  if(!record||typeof record!=='object')continue;
  const question=String(record.question||'').trim();
  if(!question)continue;
  rows.push({
   key:String(entry.name||''),
   day:String(record.day||''),
   reason:String(record.reason||''),
   question,
   seen:record.seen===true,
  });
 }
 const counts={total:rows.length,fresh:rows.filter(r=>!r.seen).length,seen:rows.filter(r=>r.seen).length};
 // A stable order that puts the new ones first: the officer's next job is the top of
 // the list. Within a group the newest day wins, which is the order KV already gave.
 rows.sort((a,b)=>(a.seen===b.seen?0:a.seen?1:-1)||(a.day<b.day?1:-1));
 return {rows,counts};
}

// Mark one question, or every question, as read. Only the `seen` field changes; the
// question, the day and the reason are written back exactly as they were, and the
// record keeps the expiry it had (a rewrite with the same TTL would extend it, so a
// mark is the one write that must not touch retention).
export async function markFailed(env,key,all){
 const bucket=env?.UNANSWERED_QUESTIONS;
 if(!bucket||typeof bucket.put!=='function'||typeof bucket.get!=='function')return {error:'unavailable'};
 const {rows}=await readFailed(env);
 const wanted=all===true?rows:rows.filter(row=>row.key===String(key||''));
 if(!wanted.length)return {error:'invalid'};
 let marked=0;
 for(const row of wanted){
  if(row.seen)continue;
  let record=null;
  try{record=await bucket.get(row.key,'json')}catch(_){continue}
  if(!record||typeof record!=='object')continue;
  const next={...record,seen:true};
  try{
   // `expiration` keeps the original deadline; recomputing it from the day string
   // would drift by the hours between midnight UTC and now.
   const day=Date.parse(row.day+'T00:00:00Z');
   const left=Number.isFinite(day)?Math.round((day+RETENTION_SECONDS*1000-Date.now())/1000):RETENTION_SECONDS;
   await bucket.put(row.key,JSON.stringify(next),left>60?{expirationTtl:left}:{expirationTtl:60});
   marked++;
  }catch(_){}
 }
 return {ok:true,marked};
}
