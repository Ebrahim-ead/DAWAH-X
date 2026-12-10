/* Shared HTML shell for generated root-level pages. Keep page-specific copy in Bengali. */
'use strict';
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..');
const SITE=JSON.parse(fs.readFileSync(path.join(__dirname,'site.json'),'utf8')).url.replace(/\/*$/,'/');
const esc=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const setMeta=(html,attr,key,value)=>html.replace(/<meta\b[^>]*>/gi,tag=>{
 if(!tag.includes(attr+'="'+key+'"'))return tag;
 return tag.replace(/\bcontent="[^"]*"/i,'content="'+esc(value)+'"');
});
function fromQuestions({sectionId,section,title,description,url,pageId,structuredData}){
 let html=fs.readFileSync(path.join(ROOT,'questions.html'),'utf8');
 const a=html.indexOf('<section id="qa"'),b=html.indexOf('</main>',a);
 if(a<0||b<0)throw new Error('questions.html-এর পৃষ্ঠা-কাঠামো পাওয়া যায়নি');
 html=html.slice(0,a)+section+'\n'+html.slice(b);
 html=setMeta(html,'name','description',description);
 html=setMeta(html,'property','og:title',title);html=setMeta(html,'property','og:description',description);
 html=setMeta(html,'property','og:url',url);html=setMeta(html,'name','twitter:title',title);html=setMeta(html,'name','twitter:description',description);
 html=html.replace(/<link\b[^>]*\brel="canonical"[^>]*>/i,tag=>tag.replace(/\bhref="[^"]*"/i,'href="'+esc(url)+'"'));
 html=html.replaceAll(SITE+'questions.html',url);
 html=html.replace('<body data-page="qa">','<body data-page="'+esc(pageId||sectionId)+'">');
 /* questions.html is only the *frame* these pages are cut from — it is a stub
    that forwards to the library, and it is noindex with its canonical pointing
    at fatwa.html. Those three facts belong to that stub alone. Copying the frame
    wholesale carried them onto every generated section page (recent, sources,
    series, faq, the book pages, search-all): each of those stopped being
    indexed, and each told search engines its canonical was fatwa.html.
    So the frame's stub-only marks are removed here, and every generated page
    names itself again. */
 /* Remove the tag and the newline it sits on, and nothing more: the frame has a
    blank line after it, and eating that too changed every generated page's
    whitespace on the first rebuild. */
 html=html.replace(/<meta\b[^>]*\bname="robots"[^>]*>[ \t]*\r?\n/i,'');
 html=html.replace(/<title>[^<]*<\/title>/i,'<title>'+esc(title)+'</title>');
 // The generated page is a *section* page (s/*.html), not questions.html itself:
 // it must not light any bar entry. The bar is seven plain links now (the
 // «প্রশ্নোত্তর» dropdown is gone), and the shell carries no marker of its own to
 // strip; this guard stays so a marked shell can never leak a false current page.
 html=html.replace(/<a\b([^>]*\bhref="[^"]*"[^>]*) aria-current="page"/g,'<a$1');
 if(structuredData){
  const json=JSON.stringify(structuredData).replace(/</g,'\\u003c');
  const script='<script type="application/ld+json">'+json+'</script>';
  if(/<script type="application\/ld\+json">[\s\S]*?<\/script>/i.test(html))html=html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/i,script);
  else html=html.replace('</head>',script+'\n</head>');
 }
 return html;
}
module.exports={ROOT,SITE,esc,fromQuestions};
