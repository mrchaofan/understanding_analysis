"""Check the offline HTML against source records. Optionally compare PDF index destinations."""
import base64, collections, html, json, os, re, sys
from pathlib import Path

os.chdir(Path(__file__).resolve().parents[1])
read = lambda p: json.loads(Path(p).read_text())
parts = [read(f'chapters/{n:02d}.json') for n in range(11)]
rows = sum(parts, [])
text = Path('index.html').read_text()
book = text.split('<main id="book">')[1].split('</main>')[0]
units = re.findall(r'<noscript data-unit="([^"]+)">\s*<article class="unit u(\d+)">(.*?)</article></noscript>',book,re.S)
assert len(units) == len(parts) == book.count('<article ')
chapter_ids = ['cover'] + [rows[0]['id'] for rows in parts[1:]]
for n,(anchor,number,contents) in enumerate(units):
    assert int(number)==n and anchor==chapter_ids[n] and f' id="{anchor}"' in contents
    links = re.findall(r'href="#([^"]+)"',contents.split('<footer>')[1])
    assert links == ([chapter_ids[n-1]] if n else []) + [chapter_ids[(n+1)%len(parts)]]
    assert contents.count('class="figzoom"')==sum('figure' in r for r in parts[n])
    assert contents.count('class="eq"')==sum('display' in m for r in parts[n] for g in r.get('math',[]) for m in g if isinstance(m,dict))
ids = re.findall(r' id="([^"]+)"',text)
assert len(set(ids)) == len(ids)
targets = re.findall(r'href="#([^"]+)"',text)
assert not set(targets)-set(ids)
dest = {r['id']:r for r in rows if 'id'in r}
for r in rows:
    if r.get('source_id'):
        dest['c'+r['uid'][0]+'-'+r['source_id']]=r
    for g in r.get('math',[]):
        for x in g:
            if isinstance(x,dict) and 'display' in x:
                dest[x['id']]=x

def folio(p):
    return p-next(k for first,k in [(313,8),(224,9),(179,10),(122,11),(51,12),(14,13)] if p>=first)
for r in parts[0]:
    if 'link' in r:
        to=dest[r['link'][1:]]
        assert r['title']==to.get('zh',to.get('html')) and r['folio']==folio(to['page']),r['title']
maths = []
refs = 0
png = []
for r in rows:
    if 'figure' in r:
        filename = Path(r['figure']['src'])
        assert filename.parent==Path('assets/figures')
        png.append(filename.read_bytes())
    if 'math' not in r:
        continue
    for field in ['en','zh']:
        order=[int(m)-1 for m in re.findall('【(\\d+)】',r[field])]
        assert sorted(order)==list(range(len(r['math']))),r['uid']
    for k in order:
        group=r['math'][k]
        assert group and any(isinstance(x,dict) or x.strip() for x in group),r['uid']
        for x in group:
            if type(x)==dict:
                maths.append(x.get('tex') or x['display'])
                continue
            for a,label in re.findall(r'<a href="#([^"]+)">(.+?)</a>',x):
                refs+=1
                obj=dest.get(a,{})
                if re.fullmatch(r'\d+(?:\.\d+){1,2}',label):
                    assert label in obj.get('en',''),(r['uid'],label,a)
                if label.isdigit() and obj.get('num'):
                    assert '('+label+')'==obj['num'],(r['uid'],label,a)
assert maths==[html.unescape(v) for v in re.findall(r'<annotation encoding="application/x-tex">(.*?)</annotation>',book,re.S)]
assert len(png)==61 and len(set(png))==61
assert png==[base64.b64decode(x) for x in re.findall(r'data:image/png;base64,([^"]+)',text)]
assert text.count('data:image/')==61 and 'data:application/pdf' not in text and 'assets/pages/' not in text
assert book.count('class="eq"')==830
assert sum('math'in r for r in rows)==2447
assert book.count('class="editorial"')==sum('erratum'in r for r in rows)
assert book.count('class="entry"')==404
index=parts[10]
def pages(p):
    return [int(x) for r in index if r['page']==p for x in re.findall(r'href="#p(\d+)"',r.get('html',''))]
assert sum(len(pages(p)) for p in range(315,321))==613
if len(sys.argv)>1:
    import fitz
    pdf=fitz.open(sys.argv[1])
    assert len(pdf)==320
    for p in range(315,321):
        links=[folio(x['page']+1) for x in pdf[p-1].get_links() if x.get('page',-1)>=0]
        assert collections.Counter(pages(p))==collections.Counter(links),p
    print('已与 PDF 核对索引中的 613 个跳转页码。')
print(f'已核对 {len(maths)} 处 TeX、{len(png)} 幅原图、{refs} 处数学对象内的引用、{len(targets)} 个站内链接。')
