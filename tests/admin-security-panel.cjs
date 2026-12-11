'use strict';
// «লগইন লগ» as the owner sees it: the real admin.html and the real admin.js, run
// in jsdom against a stubbed Worker, driven through the section itself.
//
// The unit tests prove what reaches the database (tests/admin-security-log.cjs).
// This one proves what reaches the screen: the rows, the address table, the
// summary chips, the rail badge, and the filter that a table row sets.
//
// Only failures are painted. A row with `outcome: 'ok'` — which an earlier build
// could have written — is filtered out rather than trusted, and that is asserted
// here too.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
// The search/DOM tests in this suite follow one rule: jsdom is optional, because
// `tools/run-tests.cjs` does not install it. Without it the behavioural half is
// skipped and the source half still runs; the console-page CI job installs jsdom
// and runs this file whole.
let JSDOM = null;
try { ({ JSDOM } = require('jsdom')); } catch (_) {}

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'admin.html'), 'utf8');
const adminJs = fs.readFileSync(path.join(root, 'admin.js'), 'utf8');
const rows=[
  {id:1,at:Math.floor(Date.now()/1000)-60,ip:'203.0.113.77',country:'BD',city:'Dhaka',org:'BTCL',asn:'24389',browser:'Chrome',browser_version:'120',system:'Android',system_version:'13',kind:'মোবাইল',device:'mobile',screen:'412×915',client_tz:'Asia/Dhaka',lang:'bn',path:'/owner/dashboard',attempts:2,outcome:'fail',ip_hashed:0},
  {id:2,at:Math.floor(Date.now()/1000)-30,ip:'203.0.113.77',country:'BD',city:'Dhaka',org:'BTCL',asn:'24389',browser:'Chrome',browser_version:'120',system:'Android',system_version:'13',kind:'মোবাইল',device:'mobile',screen:'412×915',client_tz:'Asia/Dhaka',lang:'bn',path:'/owner/dashboard',attempts:3,outcome:'fail',ip_hashed:0},
  {id:3,at:Math.floor(Date.now()/1000)-10,ip:'198.51.100.9',country:'US',city:'Ashburn',org:'M247',asn:'9009',browser:'Firefox',browser_version:'121',system:'Linux',system_version:'',kind:'কম্পিউটার',device:'desktop',screen:'1920×1080',client_tz:'UTC',lang:'en',path:'/owner/dashboard',attempts:1,outcome:'fail',ip_hashed:0},
];
// A row written by an earlier build, when successes were still recorded. It must
// never reach the screen — the owner asked for wrong passwords only.
const legacyOk={id:9,at:Math.floor(Date.now()/1000)-5,ip:'192.0.2.201',country:'BD',city:'Chattogram',org:'Grameenphone',asn:'24389',browser:'Safari',browser_version:'17',system:'iOS',system_version:'17',kind:'মোবাইল',device:'mobile',screen:'390×844',client_tz:'Asia/Dhaka',lang:'bn',path:'/owner/dashboard',attempts:0,outcome:'ok',ip_hashed:0};
const answerRows=[...rows,legacyOk];
const summary={total:3,fails:3,fails_24h:3,fails_1h:3,ips_24h:2,ips_total:2,
  last_fail:rows[2],first_fail:rows[0],
  worst:[{ip:'203.0.113.77',country:'BD',city:'Dhaka',org:'BTCL',fails:2,last:rows[1].at},
         {ip:'198.51.100.9',country:'US',city:'Ashburn',org:'M247',fails:1,last:rows[2].at}],
  retention_days:30,window_minutes:10};

if (!JSDOM) {
  // No DOM here: the panel is proved in the console-page job. What can still be
  // checked is the code the panel is built from — the painter filters successes
  // out, the table ranks by count, and the filter is wired to the table.
  assert(/const failures = SECURITY\.rows\.filter\(\(r\) => r\.outcome !== 'ok'\)/.test(adminJs),
    'the painter drops anything that is not a failure');
  assert(/summary\.worst \|\| \[\]/.test(adminJs), 'the address table is drawn from the summary');
  assert(/SECURITY\.chosenIp = SECURITY\.chosenIp === entry\.ip \? '' : entry\.ip/.test(adminJs),
    'a table row sets the address filter');
  console.log('login log panel: DOM half skipped here (no jsdom); the painter and the filter wiring still pass');
  process.exit(0);
}

const dom=new JSDOM(html,{url:'https://dawahx.example/admin.html',pretendToBeVisual:true,runScripts:'outside-only'});
const {window}=dom;
window.matchMedia=window.matchMedia||(()=>({matches:false,addEventListener(){},removeEventListener(){}}));
window.fetch=async(url,opts)=>{
  const body=JSON.parse(opts.body||'{}');
  if(url.includes('/admin/security')){
    if(body.password!=='ok') return {ok:false,status:401,json:async()=>({error:'incorrect'}),headers:{get:()=>null}};
    return {ok:true,status:200,json:async()=>({log:answerRows,summary,now:Math.floor(Date.now()/1000)}),headers:{get:()=>null}};
  }
  return {ok:true,status:200,json:async()=>({comments:[],questions:[],submissions:[],counts:{},suggestions:[],suggestion_counts:{}}),headers:{get:()=>null}};
};
window.DawahxQueue={send:async(url,init)=>{const r=await window.fetch(url,init);return r;}};
window.eval(fs.readFileSync(path.join(root, 'admin.js'), 'utf8'));

(async()=>{
  const doc=window.document;
  // unlock the page the way the gate does
  doc.documentElement.setAttribute('data-admin-auth','in');
  // admin-cms.js (the panel router) is not loaded in this harness, so the section
  // is reached the way signIn() reaches it: the password is set, then the section
  // is opened. goToSection would call show() and stop there.
  await window.DawahxConsole.signIn('ok');
  // signIn() unlocks; opening the section is what reads the log (goToSection would
  // route through admin-cms.js's show(), which this harness does not load).
  await window.DawahxConsole.security.read();
  await new Promise(r=>setTimeout(r,200));

  const list=doc.querySelector('[data-admin-security-list]');
  const worst=doc.querySelector('[data-admin-security-worst]');
  const chips=[...doc.querySelectorAll('[data-admin-security-chip]')].map(n=>n.textContent.trim());

  // press the busiest address; the list should narrow to it
  worst.children[0].dispatchEvent(new window.MouseEvent('click',{bubbles:true}));
  await new Promise(r=>setTimeout(r,30));
  // clear it
  doc.querySelector('[data-admin-security-clear]').dispatchEvent(new window.MouseEvent('click',{bubbles:true}));
  await new Promise(r=>setTimeout(r,30));

  // --- the assertions ---------------------------------------------------------
  assert.equal(list.children.length, 3, 'three failures, three rows');
  assert.equal(worst.children.length, 2, 'two addresses, two table rows — not one per attempt');
  assert.equal(worst.children[0].children[0].textContent, '203.0.113.77',
    'the busiest address is first');
  assert.equal(worst.children[0].children[3].textContent, '২', 'with its count, in Bengali digits');
  assert.equal(doc.querySelector('[data-admin-security-badge]').textContent, '৩',
    'the rail badge shows how many tried in the last hour');
  assert.ok(chips[0].includes('৩') && chips[1].includes('২'), 'the chips carry the counts');
  assert.ok(chips[2].startsWith('শেষ চেষ্টা'), 'and the last attempt, not a last sign-in');

  // A row says what the owner needs at a glance: when, from where, with what.
  const first = list.children[0].textContent;
  for (const part of ['203.0.113.77', 'Dhaka', 'BD', 'BTCL', 'Chrome', 'Android', 'মোবাইল', 'ভুল পাসওয়ার্ড']) {
    assert.ok(first.includes(part), 'the first row shows ' + part);
  }

  // Pressing an address narrows the list to it — the point of the table.
  worst.children[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(doc.querySelector('[data-admin-security-list]').children.length, 2,
    'the chosen address shows its own two attempts');
  assert.equal(doc.querySelector('[data-admin-security-ip-filter]').hidden, false,
    'and the filter bar says so');
  assert.equal(doc.querySelector('[data-admin-security-ip-text]').textContent, '203.0.113.77',
    'naming the address');

  // Clearing puts everything back.
  doc.querySelector('[data-admin-security-clear]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(doc.querySelector('[data-admin-security-list]').children.length, 3,
    'clearing the filter restores every row');


  // The legacy success row was in the answer and is on neither the list nor the
  // table: the filter is in the painter, not only in the writer.
  const everything = doc.querySelector('[data-admin-security-list]').textContent
    + doc.querySelector('[data-admin-security-worst]').textContent;
  assert.ok(!everything.includes('192.0.2.201'), 'a stored success entry is never shown');
  assert.ok(!everything.includes('Chattogram'), 'nor any part of its row');

  console.log('✓ «লগইন লগ» paints every wrong password with its details, ranks the addresses, and filters');
})().catch((error) => { console.error(error); process.exit(1); });
