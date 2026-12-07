'use strict';
// The header bar: a wordmark, one line of eight section links, and two actions.
//
// Two things are pinned here because both were the owner's decision:
//   - the Facebook chip is gone from the header (it is still a real link in the
//     footer's social row, which is the place for it);
//   - the current page is a gold label with a short rule under it, not a
//     full-width 2px text underline, and not a lift-and-glow on hover.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=n=>fs.readFileSync(path.join(root,n),'utf8');
const css=read('style.css');
const pages=fs.readdirSync(root).filter(n=>n.endsWith('.html'));

for(const name of pages){
  const html=read(name);
  const nav=html.match(/<nav\b[^>]*\bid="menu"[^>]*>[\s\S]*?<\/nav>/);
  if(!nav)continue;
  // A share-landing page can carry the bar without the action cluster.
  if(html.indexOf('<div class="acts">')<0)continue;
  const acts=html.slice(html.indexOf('<div class="acts">'),html.indexOf('</header>'));
  assert(!/class="fbp"/.test(acts),`${name}: the Facebook chip is out of the bar`);
  assert(!/data-link="facebook"/.test(acts),`${name}: and so is its social link`);
  assert(/id="burger"/.test(acts),`${name}: the burger stays`);
  assert(/class="ask-cta"/.test(acts),`${name}: and the gold ask button`);
}
// The footer keeps it: the social row is where a follow link belongs.
assert(/<div class="follow">[\s\S]*?data-link="facebook"/.test(read('index.html')),
  'the footer still carries the Facebook link');

// No rules left for the removed chip, and the bar rules are the new ones.
assert(!/\.fbp\b/.test(css),'no .fbp rules survive the removal');
assert(/\.menu>a\.on\{color:var\(--gold2\);background:rgba\(246,196,83,\.1\)/.test(css),
  'the current page is a gold label');
assert(/@media\(min-width:1100px\)\{[\s\S]{0,90}\.menu>a::after\{/.test(css),
  'the short rule under it is the desktop mark');
// No lift, no glow, no full-width line: those were the old treatment.
const rowStart=css.indexOf('/* The desktop row: one quiet track');
const desk=css.slice(rowStart, css.indexOf('\nhtml[data-theme="light"] #menu', rowStart));
assert(desk.length>0,'the desktop row rule exists');
assert(/transform:none/.test(desk)&&/text-shadow:none/.test(desk),'hover does not lift or glow');
assert(!/width:calc\(100% - 18px\)/.test(css),'no rule spans the whole label');
// The track is one object, so it has the pill geometry the buttons use.
assert(/#menu\{[^}]*border-radius:var\(--r-pill\)/.test(css),'the link row is one rounded track');
// The phone bar: the labelled ask pill sits beside the theme switch and the
// burger, and the wordmark is what gives way — otherwise the burger is pushed off
// the screen (that was a real CI failure at 390px).
assert(/\.bar>a:first-child\{[^}]*flex:0 1 auto/.test(css),'the wordmark may shrink');
assert(/\.bar \.word\{[^}]*max-width:100%/.test(css),'and cannot overflow its box');
assert(!/@media\(max-width:360px\)\{[^}]*\.ask-cta\{width:/.test(css),'the pill is not a fixed width on a small phone');
console.log('header bar: no Facebook chip, one gold mark for the current page, one rounded track');
