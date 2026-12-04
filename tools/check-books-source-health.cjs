#!/usr/bin/env node
'use strict';
// Weekly rotating, read-only source check. Only a bounded byte range is read;
// no PDFs are copied. Respect the source's published 10-second crawl delay.
const fs=require('node:fs'),path=require('node:path');
const source=require('./islamic-books-source.json');
const origin='https://book.tauhiderdak.com';
// দুই PDF-উৎস: তাওহীদ লাইব্রেরী ও ইসলামহাউস — দুটোই বাইট-রেঞ্জ + CORS দেয়, তাই একই পরীক্ষা
const PDF_HOSTS={
 'https://book.tauhiderdak.com':target=>target.pathname.startsWith('/wp-content/uploads/')&&target.pathname.endsWith('.pdf'),
 'https://d1.islamhouse.com':target=>target.pathname.startsWith('/data/')&&/\.pdf$/i.test(target.pathname),
};
async function checkOne(url,request=fetch){
 const target=new URL(url);const allowed=PDF_HOSTS[target.origin];
 if(!allowed||!allowed(target))throw Error('unexpected source URL');
 const response=await request(target.href,{headers:{Range:'bytes=0-4',Origin:'https://ebrahim-ead.github.io'},redirect:'manual',signal:AbortSignal.timeout(20000)});
 if(response.status!==206){await response.body?.cancel();throw Error('expected byte-range HTTP 206, got '+response.status);}
 if(!/^bytes 0-4\/\d+$/.test(response.headers.get('content-range')||'')){await response.body?.cancel();throw Error('invalid content range');}
 const cors=response.headers.get('access-control-allow-origin');if(cors!=='*'&&cors!=='https://ebrahim-ead.github.io'){await response.body?.cancel();throw Error('CORS header missing');}
 const reader=response.body.getReader();let bytes=[],count=0;try{while(count<5){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>64)throw Error('range exceeded');bytes.push(...value);} }finally{await reader.cancel();}
 if(Buffer.from(bytes).subarray(0,5).toString('ascii')!=='%PDF-')throw Error('invalid PDF signature');
}
// দুই উৎস: তাওহীদ লাইব্রেরীর নিজের PDF (বাইট-রেঞ্জ + CORS) আর ইসলামিক বই সমাহারের Drive ফাইল।
// Drive-এ PDF-ওয়েব ঠিকানা নেই, তাই শুধু ফাইল-পাতার HTTP অবস্থা দেখা হয় — ফাইল বদলালে ধরার উপায় নেই।
const DRIVE_ID=/^[A-Za-z0-9_-]{20,}$/;
async function checkDrive(id,request=fetch){
 if(!DRIVE_ID.test(id))throw Error('invalid Drive id');
 const response=await request('https://drive.google.com/file/d/'+id+'/view',{method:'GET',redirect:'manual',signal:AbortSignal.timeout(20000)});
 await response.body?.cancel();
 // পাবলিক ফাইলে ২০০; সরানো/প্রাইভেট হলে ৪০৪; লগইন-পাতায় পাঠালে ৩০২
 if(response.status!==200&&response.status!==302)throw Error('unexpected Drive HTTP '+response.status);
 return response.status;
}
function inventory(){
 const tauhid=source.categories.flatMap(x=>x.items.map(item=>({name:item.name,url:item.pdf,kind:'pdf'})));
 // islamhouse: উৎসের TSV থেকে সরাসরি PDF (কিছু কপি করা হয় না)
 const ihDir=path.join(__dirname,'..','books-source/islamhouse');
 const islamhouse=[];
 const ihFiles=[];
 if(fs.existsSync(ihDir))for(const file of fs.readdirSync(ihDir).filter(f=>f.endsWith('.tsv')))ihFiles.push(path.join(ihDir,file));
 const ihCatDir=path.join(ihDir,'catalog');
 if(fs.existsSync(ihCatDir))for(const file of fs.readdirSync(ihCatDir).filter(f=>f.endsWith('.tsv')))ihFiles.push(path.join(ihCatDir,file));
 for(const filePath of ihFiles){
  const rows=fs.readFileSync(filePath,'utf8').split('\n').filter(l=>l.trim());
  rows.forEach((row,i)=>{const cells=row.split('\t');const pdf=(cells[4]||'').trim();if(/^https:\/\/d1\.islamhouse\.com\/data\/.+\.pdf$/i.test(pdf))islamhouse.push({name:path.basename(filePath)+' #'+(i+1)+' '+cells[1],url:pdf,kind:'pdf'});});
 }
 const dir=path.join(__dirname,'..','books-source/islamicboisomahar');
 const drive=[];
 if(fs.existsSync(dir))for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.tsv'))){
  const rows=fs.readFileSync(path.join(dir,file),'utf8').split('\n').filter(l=>l.trim());
  rows.forEach((row,i)=>{const cells=row.split('\t');const target=(cells[3]||'').trim();if(DRIVE_ID.test(target))drive.push({name:file+' #'+(i+1)+' '+cells[1],url:'https://drive.google.com/file/d/'+target+'/view',kind:'drive',id:target});});
 }
 return tauhid.concat(islamhouse,drive);
}
async function main(){
 const all=inventory();
 if(all.filter(x=>x.kind==='pdf').length!==102)throw Error('unexpected Tauhid source inventory');
 if(!all.some(x=>x.kind==='drive'))throw Error('unexpected Drive source inventory');
 const week=Math.floor(Date.now()/(7*24*60*60*1000)),bucket=week%8,selected=all.filter((_,i)=>i%8===bucket);let failures=0;
 const selectedDrive=selected.filter(x=>x.kind==='drive').length;
 console.log(`Checking rotating batch ${bucket+1}/8 (${selected.length} of ${all.length} entries: ${selected.length-selectedDrive} PDFs, ${selectedDrive} Drive files); full cycle takes eight weeks.`);
 for(const [i,item] of selected.entries()){if(i)await new Promise(r=>setTimeout(r,11000));try{if(item.kind==='drive'){await checkDrive(item.id);console.log('OK drive',item.name);}else{await checkOne(item.url);console.log('OK',item.name);}}catch(e){failures++;console.error('FAIL',item.name,item.url,e.message);}}
 if(failures)throw Error(`${failures} source checks failed; outage, access restrictions and changed files require manual review`);
}
module.exports={checkOne,checkDrive,inventory};if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
