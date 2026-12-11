// The owner's older EAD collection (নিজের লেখা), kept as a public archive so the
// sixteen long articles written before the editor existed stay readable.
//
// This module no longer guards anything: the section is open, the bodies are
// served without a password, and new articles are written in admin.html into the
// OWN_WRITING database (see own-articles.mjs). What remains here is the fixed
// snapshot, the allowlisted fetch for the two late-dated cards, and the old POST
// route kept only so an already-deployed client does not break. No passwords,
// request bodies, or IP addresses are logged or stored.
import {OWN_WRITING_DATA} from './own-writing-data.mjs';
import {recordAttempt} from './admin-log.mjs';
const SOURCE='https://ebrahim-ead.github.io/ead/atheism.html';
const BASE='https://ebrahim-ead.github.io/ead/';
// Future-dated articles are not bundled. Only fetch their fixed, allowlisted
// original page after the publication instant, never a URL supplied by a user.
async function publishedBody(card,fetcher){
 const url=BASE+card.href,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{
  const res=await fetcher(url,{redirect:'manual',signal:controller.signal});if(!res.ok||res.redirected)throw Error('unavailable');
  const reader=res.body?.getReader();if(!reader)throw Error('empty');const chunks=[];let total=0;
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>2*1024*1024){await reader.cancel();throw Error('large')}chunks.push(value)}
  const all=new Uint8Array(total);let p=0;for(const chunk of chunks){all.set(chunk,p);p+=chunk.length}
  const html=new TextDecoder().decode(all),matches=[...html.matchAll(/<article\s+class="prose article-body[^>]*>([\s\S]*?)<\/article>/g)];
  if(matches.length!==1||matches[0][1].length<500)throw Error('invalid');return matches[0][1];
 }finally{clearTimeout(timer)}
}
export async function ownWritingContent(now=Date.now(),fetcher=fetch){
 return Promise.all(OWN_WRITING_DATA.map(async card=>{
  const release=card.publishAt?Date.parse(card.publishAt):null;
  const meta={id:card.id,title:card.title,kind:card.kind,excerpt:card.excerpt,publishAt:card.publishAt,source:BASE+card.href};
  if(card.publishAt&&(!Number.isFinite(release)||now<release))return {...meta,locked:true};
  if(card.html!==null)return {...meta,html:card.html};
  try{return {...meta,html:await publishedBody(card,fetcher)}}catch(_){return {...meta,unavailable:true}}
 }));
}
// The archive as every reader sees it: past-dated cards with their body, future
// cards withheld entirely (no titles, no dates), and a card whose body cannot be
// fetched reporting itself as unavailable rather than failing the whole list.
export async function ownWritingArchive(now=Date.now(),fetcher=fetch){
 const cards=await ownWritingContent(now,fetcher);
 return cards.filter(card=>!card.locked).map(({locked,...rest})=>rest);
}
const json=(data,status,origin)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin',...(origin?{'Access-Control-Allow-Origin':origin}:{})}});
export async function ownWriting(request,env,origin){
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Vary':'Origin'}});
 if(request.method!=='POST')return json({error:'method'},405,origin);
 if(typeof env.OWN_WRITING_PASSWORD!=='string'||!env.OWN_WRITING_PASSWORD||typeof env.OWN_WRITING_LIMITER?.limit!=='function')return json({error:'unavailable'},503,origin);
 const ip=request.headers.get('CF-Connecting-IP');if(!ip)return json({error:'unavailable'},403,origin);
 try{if(!(await env.OWN_WRITING_LIMITER.limit({key:ip})).success)return json({error:'rate_limit'},429,origin)}catch(_){return json({error:'unavailable'},503,origin)}
 if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))return json({error:'invalid'},415,origin);
 let input;
 try{
  const reader=request.body?.getReader();if(!reader)throw Error('missing');let size=0;const chunks=[];
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1024){await reader.cancel();return json({error:'invalid'},413,origin)}chunks.push(value)}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length}input=JSON.parse(new TextDecoder().decode(bytes));
 }catch(_){return json({error:'invalid'},400,origin)}
 if(!input||typeof input.password!=='string'||!input.password||input.password.length>128)return json({error:'invalid'},400,origin);
 // Compare fixed-length hashes without an early exit. Password is a Worker
 // secret; never include it or a reusable verifier in browser assets.
 const encoder=new TextEncoder();
 const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',encoder.encode(input.password)),crypto.subtle.digest('SHA-256',encoder.encode(env.OWN_WRITING_PASSWORD))]);
 let diff=0;const x=new Uint8Array(a),y=new Uint8Array(b);for(let i=0;i<x.length;i++)diff|=x[i]^y[i];
 if(diff){await recordAttempt(env,request,'fail',{hit:input.hit});return json({error:'incorrect'},401,origin);}
 // The URL keeps older deployed clients working during a staggered rollout.
 // New clients render the copied articles directly rather than embedding EAD.
 return json({url:SOURCE,articles:await ownWritingContent()},200,origin);
}
