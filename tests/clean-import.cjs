'use strict';
/* tools/clean-import.cjs — সাফাইয়ের নিয়ম যাচাই।
   মূল কথা: সূচিতে (fatwa-catalog-part-NN.js) যে ঠিকানায় লেখার সারি আছে, সেই ঠিকানায়
   লেখাটির রেকর্ড থাকতেই হবে — নইলে কার্ডে চাপ দিলে পাঠক সাইটের পাঠ না পেয়ে উৎস সাইটে
   চলে যান। একবার ঠিক এভাবেই ১,৯৩০টি কার্ড উৎস সাইটে যাচ্ছিল, আর আগের সাফাই-সংস্করণ
   একই সময়ে সরাতে-লিখতে গিয়ে কিছু রেকর্ড হারিয়েছিল; দুটিই এখানে ধরা পড়ে। */
const fs=require('fs'),path=require('path'),os=require('os'),cp=require('child_process');
const assert=require('assert');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'tools','clean-import.cjs'),'utf8');
const keyOf=u=>{try{u=decodeURI(u)}catch(e){}let h1=0xdeadbeef,h2=0x41c6ce57;for(let i=0;i<u.length;i++){const c=u.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}
 h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
 return (4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0')};

/* ছোট নকল সাইট: একটি সূচি-ফাইল, একটি texts/ ফোল্ডার */
function site({catalog,records}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'clean-'));
 fs.mkdirSync(path.join(dir,'tools'));
 fs.mkdirSync(path.join(dir,'texts'));
 fs.writeFileSync(path.join(dir,'fatwa-catalog-part-99.js'),
  'window.DAWAH_FATWAS_PARTS={"পরীক্ষা":['
  +catalog.map(([t,u])=>JSON.stringify(['পরীক্ষা',t,u])).join(',')+']};\n');
 const buckets={};
 for(const r of records){(buckets[keyOf(r.u).slice(-3)]=buckets[keyOf(r.u).slice(-3)]||{})[keyOf(r.u)]=r}
 for(const b in buckets)fs.writeFileSync(path.join(dir,'texts',b+'.json'),JSON.stringify(buckets[b]));
 fs.writeFileSync(path.join(dir,'tools','clean-import.cjs'),src);
 return dir;
}
const run=dir=>JSON.parse(cp.execFileSync(process.execPath,[path.join(dir,'tools','clean-import.cjs')],{encoding:'utf8'}).trim());
const read=dir=>{const out=new Map();for(const f of fs.readdirSync(path.join(dir,'texts'))){if(!/^[0-9a-f]{3}\.json$/.test(f))continue;
 const o=JSON.parse(fs.readFileSync(path.join(dir,'texts',f),'utf8'));for(const k in o)out.set(k,o[k])}return out};

const body=n=>'<p>'+'লেখা '.repeat(n)+'</p>';

/* ---- ১) সূচি /view_question_answer/N দেখায়, রেকর্ড আছে /article_details/N-এ ---- */
{
 const dir=site({catalog:[['প্রশ্ন (৪৭): ইসলামের ১৩০ ফরয','https://al-itisam.com/view_question_answer/7418']],
  records:[{u:'https://al-itisam.com/article_details/7418',s:'ai',t:'প্রশ্ন (৪৭): ইসলামের ১৩০ ফরয',h:body(50)}]});
 const rep=run(dir);
 assert.strictEqual(rep.renamed,1,'সূচির ঠিকানায় সরানো হয়নি: '+JSON.stringify(rep));
 const now=read(dir);
 assert(now.get(keyOf('https://al-itisam.com/view_question_answer/7418')),'সূচির ঠিকানায় রেকর্ড নেই — কার্ড উৎস সাইটে যাবে');
 assert(!now.get(keyOf('https://al-itisam.com/article_details/7418')),'পুরোনো ঠিকানার কপি রয়ে গেছে');
 assert.strictEqual(now.size,1,'রেকর্ড হারিয়েছে বা বেড়েছে: '+now.size);
 assert.strictEqual([...now.values()][0].u,'https://al-itisam.com/view_question_answer/7418','রেকর্ডের ঠিকানা বদলায়নি');
}

/* ---- ২) সূচিতে দুই ঠিকানারই সারি আছে — দুটিই থাকতে হবে ---- */
{
 const dir=site({catalog:[['একই লেখা','https://al-itisam.com/view_question_answer/7417'],
                         ['একই লেখা','https://al-itisam.com/article_details/7417']],
  records:[{u:'https://al-itisam.com/view_question_answer/7417',s:'ai',t:'একই লেখা',h:body(30)},
           {u:'https://al-itisam.com/article_details/7417',s:'ai',t:'একই লেখা',h:body(30)}]});
 const rep=run(dir);
 assert.strictEqual(rep.removed,0,'সূচির দুই সারির একটি করে গেছে: '+JSON.stringify(rep));
 assert.strictEqual(read(dir).size,2,'সূচির দুই ঠিকানার লেখা থাকতে হবে');
}

/* ---- ৩) সূচিতে একটিই ঠিকানা, দুই কপি — বাড়তি কপি বাদ, কোনোটিই হারায় না ---- */
{
 const dir=site({catalog:[['প্রশ্ন ১','https://al-itisam.com/view_question_answer/6392']],
  records:[{u:'https://al-itisam.com/view_question_answer/6392',s:'ai',t:'প্রশ্ন ১',h:body(40)},
           {u:'https://al-itisam.com/article_details/6392',s:'ai',t:'প্রশ্ন ১',h:body(40)},
           {u:'https://at-tahreek.com/article_details/6392',s:'at',t:'প্রশ্ন ১',h:body(40)}]});
 const rep=run(dir);
 const now=read(dir);
 assert(now.get(keyOf('https://al-itisam.com/view_question_answer/6392')),'সূচির ঠিকানার কপি বাদ পড়েছে');
 assert(!now.get(keyOf('https://al-itisam.com/article_details/6392')),'একই লেখার বাড়তি কপি রয়ে গেছে');
 assert(now.get(keyOf('https://at-tahreek.com/article_details/6392')),'অন্য উৎসের একই সংখ্যার লেখা বাদ পড়েছে');
 assert.strictEqual(now.size,2,'রেকর্ড সংখ্যা ভুল: '+now.size);
}

/* ---- ৪) শিরোনাম না মিললে (একই সংখ্যা, আলাদা লেখা) হাত দেওয়া হয় না ---- */
{
 const dir=site({catalog:[['আলাদা লেখা','https://al-itisam.com/view_question_answer/500']],
  records:[{u:'https://al-itisam.com/view_question_answer/500',s:'ai',t:'আলাদা লেখা',h:body(20)},
           {u:'https://al-itisam.com/article_details/500',s:'ai',t:'সম্পূর্ণ ভিন্ন শিরোনাম',h:body(20)}]});
 const rep=run(dir);
 assert.strictEqual(rep.removed,0,'ভিন্ন শিরোনামের লেখা মিলিয়ে ফেলা হয়েছে');
 assert.strictEqual(rep.renamed,0,'ভিন্ন শিরোনামের লেখা সরানো হয়েছে');
 assert.strictEqual(read(dir).size,2,'ভিন্ন লেখা হারিয়েছে');
}

/* ---- ৫) সরানোর সময় লেখার বিষয়বস্তু অটুট থাকে, মোট রেকর্ডও কমে না ---- */
{
 const dir=site({catalog:[['লেখা ক','https://al-itisam.com/view_question_answer/77']],
  records:[{u:'https://al-itisam.com/article_details/77',s:'ai',t:'লেখা ক',h:body(60),d:'জানুয়ারী ২০২৫',a:'লেখক'}]});
 run(dir);
 const now=read(dir);
 assert.strictEqual(now.size,1,'রেকর্ড হারিয়েছে বা বেড়েছে: '+now.size);
 const r=now.get(keyOf('https://al-itisam.com/view_question_answer/77'));
 assert(r,'সূচির ঠিকানায় রেকর্ড নেই');
 assert.strictEqual(r.t,'লেখা ক','শিরোনাম বদলে গেছে');
 assert.strictEqual(r.d,'জানুয়ারী ২০২৫','তারিখ হারিয়েছে');
 assert.strictEqual(r.a,'লেখক','লেখকের নাম হারিয়েছে');
 assert(r.h===body(60),'লেখার পাঠ বদলে গেছে');
}

console.log('clean-import: সূচির ঠিকানা ধরে রাখা, বাড়তি কপি বাদ ও কিছুরই ক্ষতি না হওয়া যাচাই হলো');
