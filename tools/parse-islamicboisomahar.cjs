#!/usr/bin/env node
'use strict';
// islamicboisomahar.in-এর ক্যাটাগরি পৃষ্ঠার fetch_page চাংক থেকে বইয়ের তালিকা বের করে
// books-source/islamicboisomahar/<slug>.tsv-এ জমা করে — ঠিক যে ৪ কলামের ফরম্যাট
// tools/build-islamic-books.cjs পড়ে: group ⇥ title ⇥ author ⇥ Drive-ID-বা-ব্লগ-লিংক
// নেটওয়ার্ক লাগে না — শুধু চাংক ফাইল পড়ে।
// ব্যবহার: node tools/parse-islamicboisomahar.cjs <slug> <chunk0.txt> [chunk1.txt ...]
//
// চাংক ফাইলের প্রতিটি লাইন সাধারণত এমন:
//   ১। [বুখারী শরীফ ১ম খণ্ড](https://drive.google.com/file/d/17_1Hk…/view?usp=drivesdk) — লেখকের নাম
// মাঝে মাঝে লিংক থাকে ইসলামিক বই সমাহারের নিজের পাতা বা blogspot পৃষ্ঠায়। দুটোই রাখা হয়।
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..');
const OUT=path.join(ROOT,'books-source/islamicboisomahar');
const LINK=/\[([^\]]+)\]\((https:\/\/(?:drive\.google\.com\/file\/d\/|(?:www\.)?islamicboisomahar\.(?:in|blogspot\.com)\/)[^)\s]+)\)/g;
const AUTHOR=/^\s*[—–-]\s*(.+?)\s*$/;
const DRIVE=/\/d\/([A-Za-z0-9_-]{20,})/;
const DRIVE_ID=/^[A-Za-z0-9_-]{20,}$/;
const HEADING=/(প্রকাশিত|প্রকাশনী|লাইব্রেরী|লাইব্রেরি|একাডেমী|একাডেমি|সেন্টার|কমিটি|ফাউন্ডেশন)/;
// সংখ্যা, শিরোনাম ও লেখকের ভেতরের ট্যাব/নিউলাইন সরানো হয় — নাহলে TSV কলাম ভেঙে যায়
const clean=t=>String(t).replace(/[\t\r\n]+/g,' ').replace(/\s+/g,' ').trim();
const strip=t=>clean(t).replace(/^[\d০-৯]+[.)।]\s*/,'').trim();
const heading=t=>clean(t).replace(/^#{1,6}\s*/,'').trim();

function targetOf(url){
  const direct=DRIVE.exec(url);
  if(direct)return direct[1];
  return url;
}

function parseChunk(text,chunk){
  const out=[];
  let group='';
  for(const raw of String(text).split('\n')){
    const line=raw.trim();
    if(!line)continue;
    if(!line.includes('](')){
      // সম্ভাব্য গ্রুপ শিরোনাম: "…কর্তৃক প্রকাশিত" বা "আধুনিক প্রকাশনী হইতে প্রকাশিত"
      if(line.length<=90&&HEADING.test(line)&&!/।$/.test(line))group=heading(line);
      continue;
    }
    if(!line.includes('drive.google.com')&&!/islamicboisomahar\.(?:in|blogspot\.com)\//.test(line))continue;
    LINK.lastIndex=0;
    let m;
    while((m=LINK.exec(line))){
      const title=strip(m[1]);
      const target=targetOf(m[2]);
      if(!title||!target)continue;
      const am=AUTHOR.exec(line.slice(m.index+m[0].length));
      out.push({group,title,author:am?clean(am[1]):'',target,chunk});
    }
  }
  return out;
}

function main(argv){
  const slug=argv[0];
  if(!slug||!/^[a-z0-9-]+$/.test(slug))throw Error('slug দিন (যেমন bangla-hadith-books)');
  const files=argv.slice(1);
  if(!files.length)throw Error('অন্তত একটি চাংক ফাইল দিন');
  const target=path.join(OUT,slug+'.tsv');
  fs.mkdirSync(OUT,{recursive:true});

  // আগের TSV থাকলে সেটাই ভিত্তি — ব্লগ-লিংক বা একই Drive আইডি ইচ্ছাকৃতভাবে বারবার থাকতে পারে,
  // তাই শুধু হুবহু একই (গ্রুপ, নাম, লেখক, লিংক) সারি বাদ যায়
  const rows=[];
  if(fs.existsSync(target)){
    for(const line of fs.readFileSync(target,'utf8').split('\n').filter(l=>l.trim())){
      const [group='',title='',author='',tail='']=line.split('\t');
      if(!title||!tail)throw Error('পুরোনো ফাইলের সারি ঠিক নেই: '+line);
      rows.push({group:clean(group),title:clean(title),author:clean(author),target:tail.trim()});
    }
  }
  const sameRow=r=>rows.some(x=>x.group===r.group&&x.title===r.title&&x.author===r.author&&x.target===r.target);
  for(const file of files){
    const chunk=Number(String(file).replace(/^.*?(\d+)\D*$/,'$1'))||0;
    const parsed=parseChunk(fs.readFileSync(file,'utf8'),chunk);
    let added=0;
    for(const entry of parsed){
      if(sameRow(entry))continue;      // একই চাংক আবার দিলেও সারি জমা হয় না
      rows.push(entry);added++;
    }
    console.log('chunk',chunk,'→ +'+added+' নতুন (পাওয়া '+parsed.length+'টি)');
  }
  fs.writeFileSync(target,rows.map(e=>[e.group,e.title,e.author,e.target].map(clean).join('\t')).join('\n')+'\n');
  const drive=rows.filter(e=>DRIVE_ID.test(e.target));
  console.log(slug+' → '+rows.length+'টি সারি ('+drive.length+'টি Drive ফাইল, '+new Set(drive.map(e=>e.target)).size+'টি আলাদা আইডি, '+(rows.length-drive.length)+'টি ব্লগ লিংক), '+path.relative(ROOT,target));
  return {slug,entries:rows.length,drive:drive.length,blog:rows.length-drive.length};
}

module.exports={parseChunk,targetOf,strip,main};
if(require.main===module)main(process.argv.slice(2));
