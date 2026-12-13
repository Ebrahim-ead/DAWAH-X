#!/usr/bin/env node
'use strict';
// Run every standalone regression test, including new *.cjs files added later.
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const tests=fs.readdirSync(path.join(root,'tests')).filter(name=>name.endsWith('.cjs')).sort();
if(!tests.length){console.error('No regression tests found');process.exit(1)}
/* Some tests drive a real DOM (jsdom) or the actual Worker (miniflare). Neither is a
   project dependency, and when one is missing those tests print a line and check only
   their static half — honest, but easy to mistake for a pass. On 2026-12-12 a local
   run reported «All 184 passed» with jsdom absent and thirteen DOM halves never ran.
   The suite now names the optional dependencies it can see, and REQUIRE_TEST_DEPS=1
   (set in CI) turns a missing one into a failure instead of a quiet skip. */
const optional=[['jsdom','DOM tests'],['miniflare','Worker tests']];
const have={};
for(const [dep] of optional){ try{require.resolve(dep);have[dep]=true;}catch(_){have[dep]=false;} }
const missing=optional.filter(([dep])=>!have[dep]).map(([dep,what])=>`${dep} (${what})`);
if(missing.length){
 if(process.env.REQUIRE_TEST_DEPS==='1'){
  console.error(`Missing optional test dependencies: ${missing.join(', ')}.`);process.exit(1);
 }
 console.log(`Note: ${missing.join(', ')} not installed — those tests check only their static half.`);
}
for(const test of tests){
 console.log(`\n--- ${test} ---`);
 const result=spawnSync(process.execPath,[path.join(root,'tests',test)],{cwd:root,stdio:'inherit'});
 if(result.error||result.status!==0){console.error(`Failed: ${test}`,result.error||`(exit ${result.status})`);process.exit(1)}
}
console.log(`\nAll ${tests.length} regression tests passed.`);
