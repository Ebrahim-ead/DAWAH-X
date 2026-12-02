'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync}=require('node:child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dawah-duplicates-'));
try{
 const rows={a:{s:'one',h:'<p>same</p>',u:'https://example.test/a'},b:{s:'one',h:'<p>same</p>',u:'https://example.test/b'},c:{s:'two',h:'<p>same</p>'},d:{s:'one',h:'<p>different</p>'},e:{s:'one',h:''}};
 fs.writeFileSync(path.join(dir,'000.json'),JSON.stringify(rows));
 const out=JSON.parse(execFileSync(process.execPath,['tools/audit-duplicate-texts.cjs',dir],{encoding:'utf8'}));
 assert.equal(out.records,4);assert.equal(out.groups,1);assert.deepEqual(out.duplicates[0].items.map(x=>x.key),['a','b']);assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'000.json'))).b.u,rows.b.u,'original is unchanged');
 console.log('duplicate audit: exact body and same source candidates, no edits');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
