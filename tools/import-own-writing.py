#!/usr/bin/env python3
"""Import a reviewed EAD checkout without publishing future-dated article bodies.
Usage: python3 tools/import-own-writing.py /path/to/ead COMMIT YYYY-MM-DDTHH:MM:SSZ
The explicit cutoff avoids relying on the runner clock and should not be moved
past the current date. Future bodies are fetched only after their release.
"""
import json, re, sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
if len(sys.argv)!=4: raise SystemExit(__doc__)
root=Path(sys.argv[1]);commit=sys.argv[2];cutoff=datetime.fromisoformat(sys.argv[3].replace('Z','+00:00'))
if not re.fullmatch(r'[a-f0-9]{40}',commit) or cutoff.tzinfo is None: raise SystemExit('Invalid commit or cutoff')
class Cards(HTMLParser):
 def __init__(self): super().__init__(); self.result=[];self.card=None;self.capture=None
 def handle_starttag(self,tag,attrs):
  a=dict(attrs);cls=a.get('class','').split()
  if tag=='article' and 'article-card' in cls:
   if self.card is not None: raise ValueError('Nested card')
   self.card={'publishAt':a.get('data-publish-at')}
  if self.card is None:return
  if tag=='a' and 'article-card-link' in cls:self.card['href']=a.get('href')
  if tag=='h3':self.capture='title';self.card['title']=''
  if 'article-card-kicker' in cls:self.capture='kind';self.card['kind']=''
  if 'article-card-excerpt' in cls:self.capture='excerpt';self.card['excerpt']=''
 def handle_data(self,data):
  if self.capture and self.card is not None:self.card[self.capture]+=data
 def handle_endtag(self,tag):
  if tag in ('h3','span','p'):self.capture=None
  if tag=='article' and self.card is not None:self.result.append(self.card);self.card=None
parser=Cards();parser.feed((root/'atheism.html').read_text(encoding='utf-8'))
if not parser.result: raise SystemExit('No cards found')
seen=set()
for card in parser.result:
 href=card.get('href','')
 if not re.fullmatch(r'[a-z0-9-]+\.html',href) or href in seen or not card.get('title'):raise SystemExit(f'Invalid or duplicate card: {card}')
 seen.add(href);card['id']=href[:-5]
 publish=card['publishAt']
 if publish and datetime.fromisoformat(publish)>cutoff:card['html']=None;continue
 raw=(root/href).read_text(encoding='utf-8')
 found=re.findall(r'<article\s+class="prose article-body[^>]*>(.*?)</article>',raw,re.S)
 if len(found)!=1 or len(found[0])<500:raise SystemExit(f'Missing or ambiguous article: {href}')
 card['html']=found[0]
out='// Generated from EAD '+commit+'; import cutoff '+sys.argv[3]+'. Future bodies excluded.\nexport const OWN_WRITING_DATA='+json.dumps(parser.result,ensure_ascii=False,separators=(',',':'))+';\n'
Path('ai-worker/own-writing-data.mjs').write_text(out,encoding='utf-8')
print('Imported',len(parser.result),'entries;',sum(c['html'] is not None for c in parser.result),'local bodies; future bodies excluded')
