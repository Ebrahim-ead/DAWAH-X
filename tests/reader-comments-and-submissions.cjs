'use strict';
// Reader comments and submitted articles, exercised against the real Worker
// code with an in-memory stand-in for both D1 databases. Nothing here proves a
// Cloudflare deployment works; it pins the contract the deployment must keep:
// comments stay hidden until approved and are stored as plain text, submissions
// are never published by the API, and no reader text can become markup.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'..');
 const {default:worker}=await import('../ai-worker/worker.mjs');
 const origin='https://ebrahim-ead.github.io';

 // A tiny D1 double: it understands exactly the statements the Worker sends and
 // records them, so a wrong column list or missing status filter fails here.
 function d1(rows){
  const db={rows,wal:[]};
  db.prepare=sql=>{
   const statement={sql,args:[],bind(...args){this.args=args;return this},async run(){
    db.wal.push({sql,args:this.args});
    if(/^INSERT INTO comments/i.test(sql)){
     const [article,name,body,created_at,ip_hash,salt]=this.args;
     rows.comments.push({id:rows.comments.length+1,article,name,body,created_at,status:'pending',ip_hash,salt});
     return {success:true};
    }
    if(/^INSERT INTO submissions/i.test(sql)){
     const [name,email,title,section,body,created_at,ip_hash,salt]=this.args;
     rows.submissions.push({id:rows.submissions.length+1,name,email,title,section,body,created_at,status:'pending',note:'',ip_hash,salt});
     return {success:true};
    }
    if(/^UPDATE comments SET status = \? WHERE id = \?/i.test(sql)){
     const [status,id]=this.args;const row=rows.comments.find(x=>x.id===id);if(row)row.status=status;return {success:true};
    }
    if(/^UPDATE submissions SET status = \?, note = \? WHERE id = \?/i.test(sql)){
     const [status,note,id]=this.args;const row=rows.submissions.find(x=>x.id===id);if(row){row.status=status;row.note=note}return {success:true};
    }
    if(/^DELETE FROM comments WHERE id = \?/i.test(sql)){
     const [id]=this.args;rows.comments=rows.comments.filter(x=>x.id!==id);return {success:true};
    }
    throw Error('unexpected statement: '+sql);
   },async all(){
    db.wal.push({sql,args:this.args});
    if(/FROM comments\s+WHERE article = \? AND status = 'approved'/i.test(sql)){
     const [article,limit]=this.args;return {results:rows.comments.filter(x=>x.article===article&&x.status==='approved').slice(0,limit)};
    }
    if(/SELECT id FROM comments WHERE ip_hash/i.test(sql)){
     const [hash,article,body,since]=this.args;
     return {results:rows.comments.filter(x=>x.ip_hash===hash&&x.article===article&&x.body===body&&x.created_at>since).slice(0,1)};
    }
    if(/FROM comments\s+WHERE status = \?/i.test(sql)){
     const [status]=this.args;return {results:rows.comments.filter(x=>x.status===status)};
    }
    if(/SELECT id FROM submissions WHERE ip_hash/i.test(sql)){
     const [hash,since]=this.args;return {results:rows.submissions.filter(x=>x.ip_hash===hash&&x.created_at>since).slice(0,1)};
    }
    if(/FROM submissions WHERE status = \?/i.test(sql)){
     const [status]=this.args;return {results:rows.submissions.filter(x=>x.status===status)};
    }
    throw Error('unexpected query: '+sql);
   }};
   return statement;
  };
  return db;
 }

 const rows={comments:[],submissions:[]};
 let limited=false;
 const env=()=>({
  ALLOWED_ORIGINS:origin,
  ADMIN_PASSWORD:'সঠিক-পাসওয়ার্ড-১২৩',
  COMMENTS:d1(rows),WRITINGS:d1(rows),
  COMMENT_LIMITER:{limit:async()=>({success:!limited})},
  SUBMIT_WRITING_LIMITER:{limit:async()=>({success:!limited})},
  ADMIN_LIMITER:{limit:async()=>({success:!limited})},
 });

 const request=(path,method,body,ip='192.0.2.7')=>new Request('https://worker.test'+path,{
  method,
  headers:{Origin:origin,'Content-Type':'application/json',...(ip?{'CF-Connecting-IP':ip}:{})},
  ...(body?{body:JSON.stringify(body)}:{body:method==='POST'?'':undefined}),
 });
 const post=(path,body,e,ip)=>worker.fetch(request(path,'POST',body,ip),e||env()).then(async r=>({status:r.status,data:await r.json()}));
 const get=(path,e,ip)=>worker.fetch(request(path,'GET',null,ip),e||env()).then(async r=>({status:r.status,data:await r.json()}));

 // The database modules are only reachable through the Worker routes.
 const key='0000150b28862a';

 // 1. A comment is stored as pending and never returned publicly.
 let out=await post('/comments',{article:key,name:'পাঠক',body:'লেখাটি উপকারী হয়েছে।'});
 assert.equal(out.status,200);assert.equal(out.data.saved,true);assert.equal(out.data.pending,true);
 assert.equal(rows.comments.length,1);assert.equal(rows.comments[0].status,'pending','a new comment waits for approval');
 out=await get('/comments?article='+key);
 assert.deepEqual(out.data.comments,[],'pending comments are not public');
 assert(out.data.article===key);

 // 2. Nothing a reader writes is stored as markup, and long/blank text fails.
 out=await post('/comments',{article:key,name:'<b>নাম</b>',body:'<img src=x onerror=alert(1)> লেখা'});
 assert.equal(out.status,200);
 const stored=rows.comments[1];
 assert.equal(stored.body,'<img src=x onerror=alert(1)> লেখা','the text is stored verbatim as text, not interpreted');
 assert.equal(stored.name,'<b>নাম</b>');
 out=await post('/comments',{article:key,body:'ক'});
 assert.equal(out.status,400);assert.equal(out.data.error,'too_short');
 out=await post('/comments',{article:'../etc',body:'ঠিক আছে'});
 assert.equal(out.status,400);assert.equal(out.data.error,'invalid_article');
 out=await post('/comments',{article:key,body:'ক'.repeat(1300)});
 assert.equal(out.data.error!==undefined,true,'an over-long comment is refused');

 // 3. Honeypot and duplicates never create rows.
 const before=rows.comments.length;
 out=await post('/comments',{article:key,body:'দেখতে ভালো',website:'http://spam'});
 assert.equal(out.data.saved,true);assert.equal(rows.comments.length,before,'a bot filling the hidden field stores nothing');
 out=await post('/comments',{article:key,name:'পাঠক',body:'লেখাটি উপকারী হয়েছে।'});
 assert.equal(out.data.duplicate,true);assert.equal(rows.comments.length,before,'a repeated submit does not create a second row');
 out=await post('/comments',{article:key,body:'http://a.example http://b.example http://c.example লিংক'});
 assert.equal(out.data.error,'rejected_text','link spam is refused');

 // 4. Rate limit and a missing database both fail closed, with no row written.
 limited=true;
 out=await post('/comments',{article:key,body:'আরেকটি মন্তব্য'});
 assert.equal(out.status,429);limited=false;
 const noDb=env();delete noDb.COMMENTS;
 out=await post('/comments',{article:key,body:'আরেকটি মন্তব্য'},noDb);
 assert.equal(out.status,503);assert.equal(rows.comments.length,before);

 // 5. Approval is the only way into the public list, and it needs the password.
 out=await post('/admin/comments',{action:'list',status:'pending',password:'ভুল'});
 assert.equal(out.status,401,'a wrong password cannot list or approve');
 out=await post('/admin/comments',{action:'list',status:'pending',password:'সঠিক-পাসওয়ার্ড-১২৩'});
 assert.equal(out.data.comments.length,2,'the owner sees pending comments');
 out=await post('/admin/comments',{action:'set',id:1,status:'approved',password:'সঠিক-পাসওয়ার্ড-১২৩'});
 assert.equal(out.status,200);
 out=await get('/comments?article='+key);
 assert.equal(out.data.comments.length,1);assert.equal(out.data.comments[0].id,1);
 assert.equal(out.data.comments[0].body,'লেখাটি উপকারী হয়েছে।');
 // Rejection removes it from the public view again.
 await post('/admin/comments',{action:'set',id:1,status:'rejected',password:'সঠিক-পাসওয়ার্ড-১২৩'});
 out=await get('/comments?article='+key);
 assert.deepEqual(out.data.comments,[]);
 // A reader cannot moderate by pretending to be the admin.
 out=await post('/admin/comments',{action:'list',password:''});
 assert.equal(out.status,400);
 const noAdmin=env();delete noAdmin.ADMIN_PASSWORD;
 out=await post('/admin/comments',{action:'list',password:'x'},noAdmin);
 assert.equal(out.status,503,'without a configured password the review API is closed');

 // 6. A submitted article is private: no route returns it without the password.
 const articleText='ইসলাম ও দাওয়াহ নিয়ে আমার নিজের অভিজ্ঞতা থেকে লেখা এই প্রবন্ধে কুরআন ও সুন্নাহর আলোকে কয়েকটি বিষয় আলোচনা করেছি। রাসূলুল্লাহ (ছাঃ) বলেছেন, দ্বীনের সহজ পথ গ্রহণ করা উচিত। '.repeat(6);
 out=await post('/submit-writing',{name:'লেখক',email:'reader@example.com',title:'আমার লেখা',section:'ইসলামিক',body:articleText,own:true});
 assert.equal(out.status,200);assert.equal(out.data.saved,true);
 assert.equal(rows.submissions.length,1);assert.equal(rows.submissions[0].status,'pending');

 // 6b. ত্রুটি যা ২০২৬-১২-০২-এ পাওয়া গেল: বাংলা অক্ষর UTF-8-এ ৩ বাইট, তাই ১৭,৭১২ অক্ষরের
 // লেখা ৫৩,০০০+ বাইট — ৪০,০০০-বাইট সীমায় সার্ভারে পৌঁছানোর আগেই ৪১৩ হয়ে ঝরে যেত।
 const longArticle='আল্লাহ তাআলা বলেন, নিশ্চয়ই আল্লাহ ধৈর্যশীলদের সাথে আছেন। '.repeat(600).slice(0,17712);
 assert.equal([...longArticle].length,17712);
 assert.ok(Buffer.byteLength(JSON.stringify({body:longArticle}))>40000,'পুরোনো সীমা এর চেয়ে ছোট ছিল');
 out=await post('/submit-writing',{name:'লেখক',email:'reader@example.com',title:'লম্বা লেখা',section:'ইসলামিক',body:longArticle,own:true},undefined,'192.0.2.77');
 assert.equal(out.status,200,'১৭,৭১২ অক্ষরের বাংলা লেখা জমা নিতে হবে: '+JSON.stringify(out.data));
 assert.equal(rows.submissions[1].body.length,17712,'পুরো লেখাই সংরক্ষিত হবে, কাটা নয়');
 // সীমার বেশি হলে চুপচাপ কাটা নয় — স্পষ্ট body_too_long, সাথে কত অক্ষর
 const tooLong='ক'.repeat(20001);
 out=await post('/submit-writing',{name:'লেখক',email:'reader@example.com',title:'বেশি লম্বা',section:'ইসলামিক',body:tooLong,own:true},undefined,'192.0.2.78');
 assert.equal(out.status,400);assert.equal(out.data.error,'body_too_long');assert.equal(out.data.max,20000);
 assert.equal(out.data.length,20001,'কত অক্ষর ছিল তা-ও জানায়');
 assert.equal(rows.submissions.length,2,'সীমার বেশি কিছুই সংরক্ষিত হয় না');
 out=await get('/comments?article='+key);
 assert(!JSON.stringify(out.data).includes('reader@example.com'),'a submission never appears on the comment endpoint');
 out=await post('/submit-writing',{name:'লেখক',email:'bad@@example',title:'আরেক লেখা',body:articleText,own:true});
 assert.equal(out.data.error,'invalid_email');
 out=await post('/submit-writing',{name:'লেখক',title:'আরেক লেখা',body:articleText,own:false});
 assert.equal(out.data.error,'consent_required','the reader must confirm the text is their own');
 out=await post('/submit-writing',{name:'লেখক',title:'আরেক লেখা',body:'খুব ছোট লেখা',own:true});
 assert.equal(out.data.error,'body_too_short');
 out=await post('/submit-writing',{name:'লেখক',email:'a@b.example',title:'আরেক লেখা',body:articleText,own:true});
 assert.equal(out.status,429,'one submission per reader per ten minutes');
 out=await post('/submit-writing',{name:'লেখক',email:'a@b.example',title:'আরেক লেখা',body:articleText,own:true},null,'192.0.2.99');
 assert.equal(rows.submissions.length,3,'৬b-এর লম্বা লেখাটিও সংরক্ষিত, সাথে এই নতুনটি');

 // 7. The review list is owner-only and is the only place the email comes back.
 out=await post('/admin/writings',{action:'list',status:'pending',password:'ভুল'});
 assert.equal(out.status,401);
 out=await post('/admin/writings',{action:'list',status:'pending',password:'সঠিক-পাসওয়ার্ড-১২৩'});
 assert.equal(out.data.submissions.length,3);assert.equal(out.data.submissions[0].email,'reader@example.com');
 out=await post('/admin/writings',{action:'set',id:1,status:'accepted',note:'ভালো লেখা',password:'সঠিক-পাসওয়ার্ড-১২৩'});
 assert.equal(out.status,200);assert.equal(rows.submissions[0].status,'accepted');
 out=await post('/admin/writings',{action:'set',id:2,status:'published',password:'সঠিক-পাসওয়ার্ড-১২৩'});
 assert.equal(out.status,400,'there is no state that would publish directly from the API');

 // 8. Server-side review pages and the comment UI exist and stay safe.
 const commentsJs=fs.readFileSync(path.join(root,'comments.js'),'utf8');
 assert(/textContent = item\.body/.test(commentsJs),'a comment is always inserted as text');
 assert(!/innerHTML/.test(commentsJs),'comments.js must not build markup from reader text');
 const adminJs=fs.readFileSync(path.join(root,'admin.js'),'utf8');
 assert(!/localStorage|sessionStorage/.test(adminJs),'the owner password is never stored in the browser');
 assert(/textContent = text/.test(adminJs));
 const submitHtml=fs.readFileSync(path.join(root,'submit-writing.html'),'utf8');
 assert(/id="submit-form"/.test(submitHtml)&&/name="own"/.test(submitHtml)&&/name="website"/.test(submitHtml));
 const reader=fs.readFileSync(path.join(root,'read.html'),'utf8');
 assert(/id="comments"/.test(reader)&&/comments\.js/.test(reader),'the reader page shows a comment section');
 /* Two shapes of share page: the newest SHARE_MAX get the full landing page (with
    the comment block), every older text is a redirect stub with no body — the
    comment section then lives on the reader page it redirects to. Find one of
    each rather than pinning one key. */
 const shareDir=path.join(root,'s');
 const shareFiles=fs.readdirSync(shareDir).filter(f=>/^[0-9a-f]{14}\.html$/.test(f));
 const fullShare=shareFiles.map(f=>[f,fs.readFileSync(path.join(shareDir,f),'utf8')]).find(([,h])=>h.includes('data-article='));
 assert(fullShare,'at least one landing page carries the comment block');
 const shareKey=fullShare[0].replace(/\.html$/,'');
 assert(new RegExp('id="comments"[^>]*data-article="'+shareKey+'"').test(fullShare[1]),'each article page carries its own key');
 assert(/comments\.js/.test(fullShare[1]));
 /* The importer may leave only landing pages in s/ (SHARE_MAX default 0 = every
    text gets a full page), so a redirect stub is optional; when one exists it
    must stay a bare redirect with no comment block of its own. */
 const stubShare=shareFiles.map(f=>fs.readFileSync(path.join(shareDir,f),'utf8')).find(h=>h.includes('location.replace'));
 if(stubShare)assert(/noindex/.test(stubShare)&&!stubShare.includes('data-article='),'a redirect stub keeps no comment block of its own');
 for(const page of ['index.html','read.html','fatwa.html','quran.html','hadith.html']){
  const html=fs.readFileSync(path.join(root,page),'utf8');
  assert(/href="submit-writing.html"/.test(html),'the footer links the submission page on '+page);
 }
 const wrangler=fs.readFileSync(path.join(root,'wrangler.toml'),'utf8');
 assert(/database_name = "dawahx_comments"/.test(wrangler)&&/database_name = "dawahx_writings"/.test(wrangler));
 assert(!/\[\[previews\.d1_databases\]\]/.test(wrangler),'a preview must not write into production tables');
 const schema=fs.readFileSync(path.join(root,'ai-worker/comments-schema.sql'),'utf8');
 assert(/DEFAULT 'pending'/.test(schema),'a new row defaults to pending');
 assert(/CHECK \(status IN \('pending','approved','rejected'\)\)/.test(schema),'only the three review states exist');
 assert(!/ip TEXT|ip_address/i.test(schema),'no raw IP column exists');

 console.log('reader comments and submissions: pending moderation, plain-text storage, owner-only review and footer/ article wiring pass');
})().catch(e=>{console.error(e);process.exitCode=1});
