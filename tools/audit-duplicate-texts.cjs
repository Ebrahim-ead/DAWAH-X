#!/usr/bin/env node
'use strict';
// Read-only candidates, not a decision to merge: compare exact stored HTML
// within the same source, retaining each key and original URL for review.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..','texts'));
const groups=new Map();let records=0;
for(const file of fs.readdirSync(dir).filter(f=>/^[a-f0-9]{3}\.json$/.test(f)).sort()){
 const data=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
 for(const [key,row] of Object.entries(data)){
  if(!row||typeof row.h!=='string'||!row.h.trim()||typeof row.s!=='string'||!row.s)continue;
  records++;const digest=crypto.createHash('sha256').update(row.h).digest('hex'),id=JSON.stringify([row.s,digest]);
  if(!groups.has(id))groups.set(id,{source:row.s,sha256:digest,items:[]});
  groups.get(id).items.push({key,title:row.t||'',date:row.d||'',url:row.u||''});
 }
}
const duplicates=[...groups.values()].filter(g=>g.items.length>1).sort((a,b)=>a.source.localeCompare(b.source)||a.sha256.localeCompare(b.sha256));
console.log(JSON.stringify({method:'sha256 of exact stored HTML, grouped within source; candidates only',records,groups:duplicates.length,duplicateRecords:duplicates.reduce((n,g)=>n+g.items.length,0),duplicates},null,2));
