'use strict';
/* Opening fatwa.html used to pull the entire 9 MB catalogue before the first
   page could settle: 25 part files, one of them 3.5 MB, every one of them
   fetched for «সব» even though the first page's rows already live in app.js.
   The reader saw «পৃষ্ঠা ১ / …» and «সূচি লোড হচ্ছে…» and waited.

   Two invariants keep that from coming back:
     1. no single part file is large enough to stall a first paint;
     2. every manifest entry's `count` matches the rows its file really holds,
        so the page-number arithmetic and the chips stay honest. */
const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.join(__dirname,'..');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');

const start=app.indexOf('const FATWA_PARTS=[');
assert(start>=0,'app.js carries the FATWA_PARTS manifest');
const end=app.indexOf('\n];',start)+3;
const manifest=vm.runInNewContext('('+app.slice(start+'const FATWA_PARTS='.length,end-1)+')');
assert(Array.isArray(manifest)&&manifest.length>0,'the manifest parses');

const CEILING=260*1024;                /* a 140 KB chunk plus headroom */
let rows=0;
for(const p of manifest){
  const file=path.join(root,p.src);
  assert(fs.existsSync(file),'manifest part exists: '+p.src);
  const size=fs.statSync(file).size;
  assert(size<=CEILING,`${p.src} is ${(size/1024).toFixed(0)} KB — over the ${CEILING/1024} KB ceiling; split it`);
  const ctx=vm.createContext({window:{}});
  vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
  const parts=ctx.window.DAWAH_FATWAS_PARTS||{};
  const got=Object.values(parts).reduce((n,v)=>n+(Array.isArray(v)?v.length:0),0);
  assert.equal(got,p.count,`${p.src} holds ${got} rows but the manifest says ${p.count}`);
  rows+=got;
}
assert(rows>20000,'the catalogue still holds its rows (got '+rows+')');

/* app.js must fetch a bounded number of parts for the untouched view; the
   budget is what makes the difference between 9 MB and a few hundred KB. */
assert(/defaultPartBudget/.test(app),'app.js bounds the default part fetch');
assert(/DEFAULT_PART_BUDGET/.test(app),'the budget has a named constant');
assert(/\.sort\(\(a,b\)=>\(a\.count\|\|0\)-\(b\.count\|\|0\)\)/.test(app),
 'parts are fetched smallest-first, so the first useful page is the fastest one');

/* The reader must not show «…» for a page count it already knows. */
assert(/const untouched=!ready&&!loading&&!hold&&!touched/.test(app),
 'a page count is shown as soon as it is knowable');
assert(/const totalPages=c=>Math\.max\(1,Math\.ceil\(countOf\(c\)\/PER\)/.test(app),
 'the pager denominator is the view\'s real size, so a bounded fetch cannot cap it at ২১');
assert(/const known=ready\|\|/.test(app) && /formatCount\(pages\):"…"/.test(app),
 'the pager prints a real denominator instead of «…» once rows exist');

console.log(`catalogue parts: ${manifest.length} files, ${rows} rows, none over ${CEILING/1024} KB; ` +
  'default fetch is bounded and smallest-first; the pager shows a real page count');
