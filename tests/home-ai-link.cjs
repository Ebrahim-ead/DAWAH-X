'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8'),css=fs.readFileSync('style.css','utf8');
// The anchor may now carry rel/target before href (every external link opens a new
// tab so a reader does not lose the page), so the attributes are order-independent.
const link=html.match(/<div class="home-ai-link"><a\b([^>]*)>([\s\S]*?)<\/a><\/div>/);
assert(link,'homepage AI link exists without JavaScript');
const attrs=link[1];
assert.equal((attrs.match(/href="([^"]+)"/)||[])[1],'https://dawah-x.github.io/card/');
assert.match(attrs,/target="_blank"/,'it opens in a new tab, like every other external link');
assert.match(attrs,/rel="noopener noreferrer"/);
assert.match(link[2],/>DAWAH X AI<\/span>/);
assert(html.indexOf('<div class="home-ai-link">')<html.indexOf('</main><footer'));assert(html.indexOf('<div class="home-ai-link">')>html.indexOf('id="home-discover"'));
assert.match(css,/\.home-ai-link a\{[^}]*min-height:48px/);assert.match(css,/\.home-ai-link a:focus-visible/);
console.log('home AI link: destination, placement, accessible name and touch target pass');
