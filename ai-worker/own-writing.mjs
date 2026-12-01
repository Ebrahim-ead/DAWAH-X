// Password gate for the DAWAH X entry point, NOT for the public EAD source.
// No passwords, request bodies, or IP addresses are logged or stored.
const SOURCE='https://ebrahim-ead.github.io/ead/atheism.html';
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
 if(diff)return json({error:'incorrect'},401,origin);
 return json({url:SOURCE},200,origin);
}
