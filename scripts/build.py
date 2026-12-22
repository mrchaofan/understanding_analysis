"""Build a self-contained HTML edition from chapters/*.json using Python's standard library."""
from pathlib import Path
import html,base64,json,re,collections,sys,os,struct
os.chdir(Path(__file__).resolve().parents[1])
get=lambda f:Path(f).read_text()
read=lambda f:json.loads(get(f))
b64=lambda f:base64.b64encode(Path(f).read_bytes()).decode('ascii')
esc=lambda t:html.escape(str(t),quote=True)
def img(f):
 mime='jpeg' if str(f).endswith('jpg') else 'png'
 return f'data:image/{mime};base64,'+b64(f)
def embed(m):
 f=m[1];return 'src:url(data:font/woff2;base64,'+b64('assets/fonts/'+f)+') format("woff2")'
fonts=re.sub(r'src:url\(fonts/([^)]+\.woff2)\)[^}]*',embed,get('assets/katex.css'))
chapters=[read('chapters/%02d.json'%n) for n in range(11)]
maths=read('assets/formulas.json')
def formula(key):
 # Keep MathML + source TeX in the static page instead of duplicating the KaTeX DOM.
 m=re.search(r'<math\b.*?</math>',maths[key],re.S)
 if not m:raise ValueError(key)
 return '<span class="math-source">'+m[0]+'</span>'
def folio(page):
 if page<14:return ['','封面','丛书','丛书','书名页','版权页','v','vi','vii','viii','ix','x','xi','xii'][page]
 return str(page-next(x for st,x in [(313,8),(224,9),(179,10),(122,11),(51,12),(14,13)] if page>=st))
def code(num,pg):return f'PDF 第 {pg} 页' if pg<=5 else f'原书第 {num} 页'
nav=['<a class="major" href="#cover">书名与出版信息</a>','<a class="major" href="#preface">前言</a>','<a class="major" href="#contents">目录</a>']
for row in chapters[0]:
 if 'link' not in row:continue
 dest=row['link'];num=row['number']
 if not dest.startswith('#s') and nav[-1].startswith('<a class="minor"'):nav.append('</div></details>')
 if dest.startswith('#ch'):
  nav.append(f'<details><summary><a class="major" href="{dest}"><b>{num}</b>{row["title"]}</a><span aria-hidden="true">⌄</span></summary><div>')
 elif num:nav.append(f'<a class="minor" href="{dest}"><b>{num}</b>{row["title"]}</a>')
 else:nav.append(f'<a class="major" href="{dest}">{row["title"]}</a>')
side='\n'.join(nav)
pageIDs=set()
def pageflag(p):
 if p in pageIDs:return ''
 pageIDs.add(p)
 anchor='p'+folio(p) if p>=14 else 'pdf'+str(p)
 return f'<span id="{anchor}" class="page-mark"><span class="folio" aria-label="{code(folio(p),p)}">{folio(p)}</span></span>'
def inline(text):
 a=''.join(text)
 a=re.sub(r'\s+(?=<su[bp]>)','',a)
 a=re.sub(r'(?<=</sup>)\s+(?=\()','',a)
 a=re.sub(r'(\d)\. (\d)',r'\1.\2',a)
 a=a.replace('i.e.,','即').replace('i.e.','即').replace('∕','/').replace('∑ ','∑')
 if re.search(r'[一-龥]{3,}',a) and '<span' not in a:return a
 if a in ['即','公元前 500 年','G. H.']:return a
 if a.endswith('∫'):a+=' '
 a=re.sub(r'(lim|sup|inf|cos|sin|tan|log|exp)(?=<i>)',r'\1 ',a)
 a=re.sub(r'(∫|∑)(<sub>.+?</sub>)(<sup>.+?</sup>)',r'<span class="bigop">\1</span><span class="stack">\3\2</span>',a)
 if not a.strip():return ''
 return '<span class="im">'+a.strip()+'</span>'
def math(group):
 buf=[];out=''
 for val in group:
  if isinstance(val,str):
   if re.search('[一-龥]{3,}',val):
    out+=inline(buf)+val;buf=[]
   else:buf.append(val)
   continue
  if 'display' in val:
   out+=inline(buf);buf=[]
   body=formula("D"+val["display"])
   num='<span class="eqn">'+val['num']+'</span>' if val['num'] else ''
   out+=f'<span class="eq" id="{val["id"]}" role="group" aria-label="独立公式"><span class="eq-inner">{body}{num}</span></span>'
  else:buf.append(formula("I"+val["tex"]))
 return out+inline(buf)
def process(row):
 # Inline spacing comes from the text style, regardless of the editor's spaces.
 y=re.sub(r' *(【\d+】) *',r'\1',row['zh'])
 groups=row['math']
 matches=list(re.finditer('【([0-9]+)】',y))
 for field in ('en','zh'):
  assert sorted(map(int,re.findall(r'【(\d+)】',row[field])))==list(range(1,len(groups)+1)),(row['uid'],field)
 assert all(any(isinstance(x,dict) or x.strip() for x in g) for g in groups),row['uid']
 text='';last=0;after_display=False
 for part in matches:
  arr=groups[int(part[1])-1]
  t=y[last:part.start()]
  if after_display and t.startswith(('。','，','；','：')):
   t=t[1:]
  text+=esc(t)+math(arr);last=part.end()
  after_display=isinstance(arr[-1],dict) and 'display' in arr[-1]
 tail=y[last:]
 if after_display and tail.startswith(('。','，','；','：')):tail=tail[1:]
 text+=esc(tail)
 return text
def render(row,n,i):
 kind=row['kind'];page=row['page'];num=folio(page)
 # Search can link to individual paragraphs in the preface and index too.
 key=row.get('id') or ('r'+row['uid'] if 'uid'in row else f'unit{n}-row{i}')
 attr=f'data-p="{page}" id="{key}"'
 c=row.get('html',row.get('zh',''))
 if 'math'in row:c=process(row)
 if 'label'in row:c='<span class="label">'+esc(row['label'])+'</span>'+c
 if kind=='figure':
  f=row['figure'];src=img(f['src']);alt=f.get('alt') or re.sub('<.*?>','',f['html'])
  cap='<figcaption>'+f['html']+'</figcaption>' if f['html'] else ''
  w,h=struct.unpack('>II',Path(f['src']).read_bytes()[16:24])
  return f'<figure {attr}><button class="figzoom" aria-label="放大插图"><img alt="{esc(alt)}" loading="lazy" width="{w}" height="{h}" src="{src}" style="width:{f["width"]/10:.2f}em"></button>{cap}</figure>'
 if kind=='h1':
  if 1<=n<=8:c=f'<span class="chapno">第 {n} 章</span>'+c
  return f'<h1 {attr}>{c}</h1>'
 if kind=='h2':
  src=''
  if row.get('source_id'):
   src=f'<span class="alias" id="c{n}-{row["source_id"]}"></span>'
   c='<span class="secno">'+key[1:]+'</span>'+c
  return f'{src}<h2 {attr}>{c}</h2>'
 if kind=='h3':return f'<h3 {attr}>{c}</h3>'
 if kind=='head':
  sub='proof' if c.startswith('证明') else ('exercise' if c.startswith('习题') else ('example' if c.startswith('例') else 'statement'))
  return f'<h4 class="{sub}" {attr}>{c}</h4>'
 cls=kind+(' item' if 'label'in row else '')+(' toc' if 'link'in row else '')
 return f'<p {attr} class="{cls}">{c}</p>'
diagram=get('scripts/diagram.svg')
unit_ids=['cover']+[rows[0]['id'] for rows in chapters[1:]]
def chapter_link(n,step):
 k=n+step
 if k<0:return ''
 if k>=len(chapters):
  return '<a class="next" href="#cover"><small>全书完</small>返回书首 ↑</a>'
 row=chapters[k][0]
 title=esc(row.get('zh',row.get('html')))
 if k==0:title='前言与目录'
 if 1<=k<=8:title=f'第 {k} 章　{title}'
 cls,caption=('prev','← 上一章') if step<0 else ('next','下一章 →')
 if k in (0,9,10) or n in (9,10):
  caption='← 上一部分' if step<0 else '继续阅读 →'
 return f'<a class="{cls}" href="#{unit_ids[k]}"><small>{caption}</small>{title}</a>'
book=[]
for n,rows in enumerate(chapters):
 # The HTML parser keeps noscript content as raw text with JS enabled.
 # Only the requested unit is parsed into a live article by the reader.
 book.append(f'<noscript data-unit="{unit_ids[n]}">')
 book.append('<article class="unit u%d">'%n)
 if n==0:
  pageIDs.add(1)
  book.append(f'''<section class="hero" id="cover" data-p="1"><div><div class="kicker">{rows[0]['html']}</div><h1>理解分析</h1><div class="entitle" lang="en">Understanding Analysis</div><p class="author">{rows[2]['html']}</p><p class="publisher">{rows[3]['html']}</p><div class="hero-links"><a href="#ch1">开始阅读　→</a><a href="#contents">查看目录</a></div></div>{diagram}</section>''')
  rows=rows[4:]
  book.append('<details class="publication" open><summary>丛书、书名页与版权信息</summary><div>')
 for i,row in enumerate(rows):
  if row.get('id')=='preface':book.append('</div></details>')
  page=row['page'];pflag=pageflag(page)
  paragraph=render(row,n,i)
  if row.get('page_end'):
   # physical page 96 begins inside the last paragraph of chapter two
   pmark=pageflag(row['page_end'])
   at=paragraph.find('另一方面')
   if at<0:at=paragraph.find('<span class="eq"')
   assert at>0
   book.append(pflag+paragraph[:at]+pmark+paragraph[at:]);continue
  if n==10 and row['kind']=='h1':
   letters=''.join(f'<a href="#{t["id"]}">{t["html"]}</a>'for t in rows if t['kind']=='h2')
   book.append(pflag+paragraph+'<nav class="alpha" aria-label="索引首字母">'+letters+'</nav>')
  else:book.append(pflag+paragraph)
  if row.get('erratum'):
   book.append(f'<aside role="note" class="editorial" id="note-{row["uid"]}"><b>校注</b>{esc(row["erratum"])}</aside>')
 hint='<div class="turn-hint" aria-hidden="true">继续向下滚动，进入下一章</div>' if n<8 else ''
 if n in (8,9):hint='<div class="turn-hint" aria-hidden="true">继续向下滚动，阅读下一部分</div>'
 book.append(f'<footer><nav aria-label="章节切换">{chapter_link(n,-1)}{chapter_link(n,1)}</nav>{hint}</footer>')
 book.append('</article></noscript>')
body='\n'.join(book)
# The index also points to blank separator pages in the print edition only if present.
used=set(re.findall(r'href="#([^"]+)"',body+side));ids=re.findall(' id="([^"]+)"',body)
broken=sorted(used-set(ids))
dups=[i for i,j in collections.Counter(ids).items() if j>1]
print('pages',len(pageIDs),'anchors',len(ids),'missing',broken,'duplicate',dups,'missing pages',sorted(set(range(1,321))-pageIDs))
print('figures',body.count('class="figzoom"'),'equations',body.count('class="eq"'),'inline groups',body.count('class="im"'))
template=get('scripts/reader.html')
def put(k,v):
 global template
 assert '@@'+k+'@@' in template
 template=template.replace('@@'+k+'@@',v)
put('STYLE',fonts+'\n'+get('scripts/reader.css'))
put('NAV',side);put('SCRIPT',get('scripts/reader.js'))
put('KATEX','/*'+get('assets/KATEX-LICENSE')+'*/'+get('assets/katex.min.js'))
put('BODY',body)
if '--draft' not in sys.argv:
 assert sum(1 for rows in chapters for r in rows if r.get('kind')=='h2' and r.get('source_id'))==55
 assert sum(1 for rows in chapters for r in rows if r.get('kind')=='head' and r['en'].startswith('Exercise '))==467
 assert sum(1 for row in chapters[10] if row['kind']=='entry')==404
 assert sum(1 for row in chapters[9] if row.get('id','').startswith('ref'))==25
 assert sum(1 for rows in chapters for r in rows if 'math' in r)==2447
 assert all('�' not in json.dumps(rows,ensure_ascii=False) for rows in chapters)
 assert template.count('data:image/png;base64,')==61 and 'data:application/pdf' not in template
 assert '原页对照' not in template and 'id="plates"' not in template
 assert not broken and not dups and len(pageIDs)==320
 assert body.count('class="figzoom"')==61 and body.count('class="eq"')==830
 assert body.count('<noscript data-unit=')==body.count('</noscript>')==len(chapters)
 assert len(re.findall(r'<annotation encoding="application/x-tex">',body))==sum(isinstance(m,dict) for ch in chapters for r in ch for g in r.get('math',[]) for m in g)
 assert template.count('data:image/')==61
 assert body.count('class="editorial"')==sum(bool(r.get('erratum')) for ch in chapters for r in ch)
 assert body.count('class="entry"')==404 and sum(r.get('html','').count('href="#p') for r in chapters[10])==613
 assert not re.search(r'\bsrc="https?://',body)
 assert not re.search('【[0-9]+】|katex-error|�',body) and not re.search('@@[A-Z]+@@',template)
Path('index.html').write_text(template)
print('index.html',round(len(template.encode())/1024**2,1),'MiB')
