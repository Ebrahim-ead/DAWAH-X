'use strict';
// islamicboisomahar.in-এর চাংক পার্সার: ৪ কলামের TSV, Drive আইডি বনাম ব্লগ লিংক, ভাঙা লাইন
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {parseChunk,targetOf,strip}=require('../tools/parse-islamicboisomahar.cjs');
const DRIVE='17_1HkMNKsbw50-MBVDKytCCHGUGIys8P';
const BLOG='https://www.islamicboisomahar.blogspot.com/p/blog-page_18.html?m=1';
const chunk=`### তাফসীর পাবলিকেশন কমিটি কর্তৃক প্রকাশিত
১। [তাফসীরে উসমানী ১ম খণ্ড](https://drive.google.com/file/d/${DRIVE}/view?usp=drivesdk) — শফী উসমানী
২। [জিজ্ঞাসা ও জবাব](${BLOG})
৩। [পৃষ্ঠার লিংক](https://www.islamicboisomahar.in/abdur-razzak-bin-yousuf-books/)
৪। [বাইরের সাইট](https://example.com/book.pdf)
৫। [একই বই আবার](https://drive.google.com/file/d/${DRIVE}/view?usp=drivesdk) — শফী উসমানী
`;
const parsed=parseChunk(chunk,0);
assert.equal(parsed.length,4,'বাইরের সাইটের লিংক বাদ, বাকি ৪টি সারি');
assert.equal(parsed[0].group,'তাফসীর পাবলিকেশন কমিটি কর্তৃক প্রকাশিত','### শিরোনামের চিহ্ন বাদ যায়');
assert.equal(parsed[0].title,'তাফসীরে উসমানী ১ম খণ্ড');
assert.equal(parsed[0].author,'শফী উসমানী');
assert.equal(parsed[0].target,DRIVE,'Drive লিংক থেকে শুধু আইডি রাখা হয়');
assert.equal(parsed[1].author,'');
assert.equal(parsed[1].target,BLOG,'ব্লগ পৃষ্ঠার লিংক অপরিবর্তিত থাকে');
assert.equal(parsed[2].target,'https://www.islamicboisomahar.in/abdur-razzak-bin-yousuf-books/');
assert.equal(targetOf('https://drive.google.com/file/d/short/view'),'https://drive.google.com/file/d/short/view','ছোট/ভুল আইডি Drive আইডি হিসেবে ধরা হয় না');
assert.equal(strip('১২। বই'),'বই','বাংলা সংখ্যা ও দাঁড়ি বাদ যায়');
assert.equal(parseChunk('কোনো লিংক নেই\nশুধু লেখা',0).length,0);

// একই চাংক দুবার দিলে সারি জমা হয় না; নতুন চাংকের সারি যোগ হয়
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ib-'));
const file=path.join(dir,'chunk0.txt'),file2=path.join(dir,'chunk1.txt');
fs.writeFileSync(file,chunk);
fs.writeFileSync(file2,`১। [নতুন বই](https://drive.google.com/file/d/${'A'.repeat(30)}/view)\n`);
const {main}=require('../tools/parse-islamicboisomahar.cjs');
const out=path.join(__dirname,'..','books-source/islamicboisomahar');
assert(!fs.existsSync(path.join(out,'parser-selftest.tsv')),'পরীক্ষার ফাইল আগে থেকে থাকা চলবে না');
let result;
try{
 result=main(['parser-selftest',file,file]);
 assert.equal(result.entries,4,'একই চাংক দুবার = এখনও ৪টি সারি');
 main(['parser-selftest',file2]);
 const rows=fs.readFileSync(path.join(out,'parser-selftest.tsv'),'utf8').trim().split('\n');
 assert.equal(rows.length,5);
 for(const row of rows){const cells=row.split('\t');assert.equal(cells.length,4,'প্রতিটি সারিতে ঠিক ৪ কলাম');if(cells[3].includes('drive'))assert.match(cells[3],/^[A-Za-z0-9_-]{20,}$/,'ড্রাইভ কলামে শুধু আইডি');}
 assert.match(rows[0],/^তাফসীর পাবলিকেশন কমিটি কর্তৃক প্রকাশিত\tতাফসীরে উসমানী ১ম খণ্ড\tশফী উসমানী\t/);
 assert.equal(rows.filter(r=>r.includes(BLOG)).length,1,'ব্লগ লিংক রাখা হয়');
}finally{
 for(const name of ['parser-selftest.tsv'])fs.rmSync(path.join(out,name),{force:true});
 fs.rmSync(dir,{recursive:true,force:true});
}
console.log('ইসলামিক বই সমাহার পার্সার: ৪ কলামের TSV, Drive আইডি, ব্লগ লিংক, বাইরের লিংক বাদ, একই চাংক দুবার নিরাপদ');
