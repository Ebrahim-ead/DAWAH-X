'use strict';
const assert=require('node:assert/strict'),{checkOne,checkDrive,inventory}=require('../tools/check-books-source-health.cjs');
const url='https://book.tauhiderdak.com/wp-content/uploads/test.pdf';
function response(status=206,signature='%PDF-',headers={'content-range':'bytes 0-4/100','access-control-allow-origin':'*'}){return new Response(signature,{status,headers});}
(async()=>{
 await checkOne(url,async(u,options)=>{assert.equal(u,url);assert.equal(options.headers.Range,'bytes=0-4');assert.equal(options.redirect,'manual');return response();});
 await assert.rejects(checkOne('https://example.com/a.pdf',async()=>response()));
 await assert.rejects(checkOne(url,async()=>response(200)));await assert.rejects(checkOne(url,async()=>response(206,'hello')));await assert.rejects(checkOne(url,async()=>response(206,'%PDF-',{'content-range':'bytes 0-4/100'})));
 const id='17_1HkMNKsbw50-MBVDKytCCHGUGIys8P';
 await checkDrive(id,async(u,options)=>{assert.equal(u,'https://drive.google.com/file/d/'+id+'/view');assert.equal(options.method,'GET');assert.equal(options.redirect,'manual');return response(200);});
 await assert.rejects(checkDrive(id,async()=>response(404)),/Drive HTTP 404/,'মুছে ফেলা বা প্রাইভেট ফাইল ধরা পড়ে');
 await assert.rejects(checkDrive(id,async()=>response(500)));
 await assert.rejects(checkDrive('short',async()=>response(200)),/invalid Drive id/,'আইডি ছাড়া ড্রাইভ ঠিকানা চলবে না');
 const all=inventory();
 assert.equal(all.filter(x=>x.kind==='pdf').length,390,'তাওহীদ ১০২ + ইসলামহাউস ৪৬+২৪২ (উৎসের ফাইল-সারি) = ৩৯০ PDF');
 assert.equal(all.filter(x=>x.kind==='drive').length,753,'ইসলামিক বই সমাহারের ৭৫৩টি Drive সারি (ব্লগ লিংক বাদ)');
 assert.equal(all.length,1143,'১১৫০টির মধ্যে ১০টি ব্লগ-লিংক + ৩টি ইসলামহাউসের নকল-শিরোনাম সারি বাদে ১১৪৩');
 /* islamhouse-এর PDF ঠিকানাও একই বাইট-রেঞ্জ পরীক্ষার আওতায় আসে */
 await checkOne('https://d1.islamhouse.com/data/bn/ih_books/single2/test.pdf',async(u,options)=>{assert.equal(options.headers.Range,'bytes=0-4');return response();});
 await assert.rejects(checkOne('https://d1.islamhouse.com/data/x/test.txt',async()=>response()),/unexpected source URL/);
 assert(all.filter(x=>x.kind==='drive').every(x=>x.url.includes('/file/d/'+x.id+'/view')));
 console.log('PDF source health: restricted host, byte range, signature, CORS, Drive page status and both-source inventory verified.');
})().catch(e=>{console.error(e);process.exitCode=1});
