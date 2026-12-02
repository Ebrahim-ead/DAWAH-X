'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
// «আমাদের সম্পর্কে» and «যোগাযোগ» were removed from the top navigation on the
// owner's request; both pages stay in the footer quick links.
const expected=['index.html','quran.html','hadith.html','islamic-books.html','questions.html','topics.html','fatwa.html','videos.html','ask.html','answers.html'];
let pages=0;
for(const name of fs.readdirSync(root).filter(f=>f.endsWith('.html'))){
 const html=fs.readFileSync(path.join(root,name),'utf8'),nav=html.match(/<nav\b[^>]*\bid="menu"[^>]*>([\s\S]*?)<\/nav>/);
 // admin.html and cms.html are the owner's two console pages: they deliberately
// have no site menu and are excluded from search engines, so a reader never
// lands on them by accident.
 if(!nav){assert(['404.html','__forms.html','googleb9626bdb2e3f9082.html','admin.html','cms.html'].includes(name),`${name}: expected shared navigation`);continue}
 const links=[...nav[1].matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g)];
 assert.deepEqual(links.map(m=>m[1]),expected,`${name}: menu order`);
 const footer=html.match(/<footer\b[\s\S]*?<\/footer>/);assert(footer&&/<a\b[^>]*href="services\.html"[^>]*>সেবা সমূহ<\/a>/.test(footer[0]),`${name}: services remains in footer`);
 // The two removed pages must remain reachable from the footer.
 assert(footer&&/href="about\.html"[^>]*>আমাদের সম্পর্কে<\/a>/.test(footer[0]),`${name}: about stays in the footer`);
 assert(footer&&/href="contact\.html"[^>]*>যোগাযোগ<\/a>/.test(footer[0]),`${name}: contact stays in the footer`);
 if(expected.includes(name)){
  const active=links.filter(([tag])=>tag.includes('aria-current="page"'));assert.equal(active.length,1,`${name}: active link`);assert.equal(active[0][1],name,`${name}: active page`);
 }else{
  // about.html and contact.html are no longer in the menu, so nothing there may
  // claim to be the current page.
  assert.equal(links.filter(([tag])=>tag.includes('aria-current="page"')).length,0,`${name}: no current-page marker is possible`);
 }
 // Neither page may come back into the header by accident.
 assert(!nav[1].includes('href="about.html"')&&!nav[1].includes('href="contact.html"'),`${name}: about/contact stay out of the header`);
 pages++;
}
assert(pages>200,'generated pages included');console.log(`menu order: ${pages} shared headers match; current-page markers preserved`);
