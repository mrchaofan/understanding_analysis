'use strict';
const el=id=>document.getElementById(id);
const root=document.documentElement, book=el('book'), sidebar=el('nav'), modal=el('zoom');
const navLinks=new Map([...sidebar.querySelectorAll('a')].map(a=>[a.hash.slice(1),a]));
const groups=[...sidebar.querySelectorAll('details')];
const expanded=()=>groups.every(group=>group.open);
function updateExpandLabel(){
 el('expand').textContent=expanded()?'全部收起':'全部展开';
}
const compact=matchMedia('(max-width:1050px)');
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const font=()=>parseFloat(getComputedStyle(book).fontSize);
const barHeight=()=>document.querySelector('header').offsetHeight;
const maxScroll=()=>Math.max(0,root.scrollHeight-innerHeight);
const atEdge=dir=>dir>0?maxScroll()-scrollY<=2:scrollY<=2;

// All chapters travel with the offline file. Keep inactive ones as text, with
// an anchor directory so even a deep link into an unopened chapter works.
const units=[], sources=[], owner=new Map();
for(const node of book.querySelectorAll('noscript[data-unit]')){
 const html=node.textContent;
 for(const id of html.matchAll(/ id="([^"]+)"/g))owner.set(id[1],units.length);
 units.push(node.dataset.unit);
 sources.push(html);
}
function title(n){
 const link=navLinks.get(units[n]);
 if(n===0)return '前言与目录';
 if(!link)return '';
 return link.querySelector('b')?'第 '+n+' 章　'+link.lastChild.textContent:link.textContent;
}
let active=-1, publication, landmarks=[], pages=[], section, pending=false;
let lastLayout='', serial=0, animation, mark;
const baseTitle=document.title;
history.scrollRestoration='manual';

function enhanceMath(article){
 if(!window.katex)return;
 const cache=new Map();
 for(const entry of article.querySelectorAll('.math-source')){
  const tex=entry.querySelector('annotation').textContent;
  const displayMode=entry.firstElementChild.getAttribute('display')==='block';
  const key=(displayMode?'D':'I')+tex;
  if(!cache.has(key))cache.set(key,katex.renderToString(tex,{displayMode,strict:'ignore',trust:false,throwOnError:true}));
  entry.outerHTML=cache.get(key);
 }
}
function mount(n){
 const template=document.createElement('template');
 template.innerHTML=sources[n];
 const article=template.content.querySelector('article');
 enhanceMath(article);
 publication=article.querySelector('.publication');
 if(publication)publication.open=false;
 book.replaceChildren(article);
 active=n;
 if(!expanded()){
  const current=navLinks.get(units[n])?.closest('details');
  groups.forEach(group=>group.open=group===current);
 }
 document.title=n?title(n)+' · 理解分析':baseTitle;
 landmarks=[...navLinks.keys()].map(el).filter(Boolean);
 pages=[...article.querySelectorAll('[data-p]')].filter(p=>!publication?.contains(p));
 lastLayout='';
 section=null;
 el('announce').textContent=title(n);
}
function fitMath(){
 const key=[book.clientWidth,font(),publication?.open].join('/');
 if(key===lastLayout)return;
 lastLayout=key;
 const positioned=[...book.querySelectorAll('.eq')].map(e=>[
  e,e.clientWidth,e.firstChild.getBoundingClientRect().width/Number(e.firstChild.style.zoom||1)
 ]);
 for(const [e,w,k] of positioned){
  if(!w)continue;
  const f=Math.min(1,Math.max(.8,(w-2)/k));
  e.firstChild.style.zoom=k>w+1?f:'';
  const wide=k*f>w+1;
  e.classList.toggle('wide',wide);
  if(wide)e.setAttribute('tabindex','0');else e.removeAttribute('tabindex');
 }
 const spans=[...book.querySelectorAll('.im')];
 spans.forEach(a=>a.classList.remove('long'));
 const width=book.clientWidth;
 const broad=spans.filter(a=>a.scrollWidth>a.clientWidth+3&&a.clientWidth>width*.60);
 broad.forEach(a=>a.classList.add('long'));
}
function showCurrentLink(){
 const a=navLinks.get(section);
 if(!a||!sidebar.clientHeight)return;
 const r=a.getBoundingClientRect();
 if(r.top<barHeight()+10||r.bottom>innerHeight-8)sidebar.scrollTop+=r.top-160;
}
function update(){
 pending=false;
 let id=units[active];
 const cutoff=barHeight()+64;
 for(const a of landmarks){
  if(a.getBoundingClientRect().top>cutoff)break;
  id=a.id;
 }
 if(id!==section){
  const prev=sidebar.querySelector('a.current');
  prev?.classList.remove('current');
  prev?.removeAttribute('aria-current');
  const a=navLinks.get(id);
  a?.classList.add('current');
  a?.setAttribute('aria-current','location');
  const group=a?.closest('details');
  if(group)group.open=true;
  section=id;
  el('where').textContent=id==='cover'?'第二版':id===units[active]?title(active):
   a?.textContent.trim().replace(/^(\d+(?:\.\d+)?)(?=[^\d.])/,'$1　');
  showCurrentLink();
 }
 el('progress').style.width=Math.max(0,Math.min(100,100*scrollY/Math.max(1,maxScroll())))+'%';
}
function queue(){if(!pending){pending=true;requestAnimationFrame(update)}}
function onScreen(){
 let i=0,j=pages.length;
 const line=barHeight()+50;
 while(i<j){
  const m=(i+j)>>1;
  if(pages[m].getBoundingClientRect().top<=line)i=m+1;else j=m;
 }
 return pages[Math.max(0,i-1)];
}
function preserve(change){
 const node=onScreen(),y=node?.getBoundingClientRect().top;
 change();
 fitMath();
 if(node?.isConnected&&y<145)scrollBy(0,node.getBoundingClientRect().top-y);
 queue();
}
function hideMenu(){root.classList.remove('navopen')}
compact.addEventListener('change',hideMenu);
function anchor(){
 try{return decodeURIComponent(location.hash.slice(1))||'cover'}catch{return 'cover'}
}
function position(id,end,saved){
 if(saved){
  const a=saved.near&&el(saved.near);
  const y=a?scrollY+a.getBoundingClientRect().top-saved.offset:saved.y;
  scrollTo(0,saved.end?maxScroll():y);
 }else if(end)scrollTo(0,maxScroll());
 else if(id===units[active])scrollTo(0,0);
 else el(id)?.scrollIntoView({block:'start',behavior:'instant'});
}
function show(id,{end=false,saved=null,turn=0}={}){
 const n=owner.get(id);
 if(n===undefined)return;
 const token=++serial;
 cancelPull();
 animation?.cancel();
 animation=null;
 hideMenu();
 if(modal.open)modal.close();
 const changed=active!==n;
 if(changed)mount(n);
 if(publication&&(publication.contains(el(id))||saved?.open))publication.open=true;
 mark?.classList.remove('target');
 mark=el(id);
 mark?.classList.add('target');
 fitMath();
 position(id,end,saved);
 update();
 // A new chapter can introduce fonts not used by the last one. Only adjust
 // for their final metrics if the reader has not scrolled or navigated away.
 const y=scrollY;
 if(document.fonts.status==='loading')document.fonts.ready.then(()=>{
  if(serial!==token)return;
  const still=Math.abs(scrollY-y)<3;
  lastLayout='';
  fitMath();
  if(still&&!animation)position(id,end,saved);
  queue();
 });
 if(changed&&turn&&!motion.matches)land(turn);
 if(changed&&document.activeElement!==el('page')){
  const article=book.firstElementChild;
  article.tabIndex=-1;
  article.focus({preventScroll:true});
 }
}
function navigate(id,options={}){
 if(!owner.has(id))return;
 const node=onScreen();
 const saved={y:scrollY,near:node?.id,offset:node?.getBoundingClientRect().top,
              end:atEdge(1),open:publication?.open};
 if(anchor()!==id){
  history.replaceState({saved},'',location.href);
  history.pushState({end:!!options.end},'','#'+id);
 }else history.replaceState({end:!!options.end},'','#'+id);
 show(id,options);
}
function restore(){
 const id=anchor();
 show(owner.has(id)?id:'cover',history.state||{});
}
// Traversing history emits popstate then hashchange. A manually edited
// fragment can emit just hashchange, so handle both without a second render.
let traversed='';
window.addEventListener('popstate',()=>{traversed=location.href;restore()});
window.addEventListener('hashchange',()=>{
 if(traversed!==location.href)restore();
 traversed='';
});

function size(n){root.style.setProperty('--fs',Math.min(Math.max(n,14),26)+'px')}
el('menu').onclick=()=>{
 if(compact.matches)root.classList.toggle('navopen');
 else preserve(()=>root.classList.toggle('shut'));
 showCurrentLink();
};
el('scrim').onclick=hideMenu;
sidebar.addEventListener('toggle',updateExpandLabel,true);
el('expand').onclick=()=>{
 const open=!expanded();
 groups.forEach(group=>group.open=open);
};
el('page').oninput=()=>el('page').setCustomValidity('');
el('go').onsubmit=e=>{
 e.preventDefault();
 const field=el('page'),n=+field.value;
 if(!owner.has('p'+n)){
  let next=n+1;
  while(next<=312&&!owner.has('p'+next))next++;
  field.setCustomValidity('原书此页为空白，请输入相邻页码'+(next<=312?'，如 '+next:''));
  field.reportValidity();
  return;
 }
 field.blur();
 navigate('p'+n);
};
el('theme').onclick=()=>root.classList.toggle('dark');
el('bigger').onclick=()=>preserve(()=>size(font()+1));
el('smaller').onclick=()=>preserve(()=>size(font()-1));
modal.onclick=e=>{if(e.target.tagName==='IMG')modal.classList.toggle('large');else modal.close()};
modal.onclose=()=>modal.querySelector('img').removeAttribute('src');
document.addEventListener('click',e=>{
 const fig=e.target.closest('.figzoom');
 if(fig){
  const image=fig.querySelector('img'),pic=modal.querySelector('img');
  pic.src=image.src;pic.alt=image.alt;
  modal.classList.remove('large');modal.showModal();
 }
 const link=e.target.closest('a[href^="#"]');
 if(link&&!e.defaultPrevented&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){
  e.preventDefault();
  const id=link.hash.slice(1);
  const turn=link.closest('footer')&&id!=='cover'?Math.sign(owner.get(id)-active):0;
  navigate(id,{turn});
 }
});
window.addEventListener('scroll',queue,{passive:true});
window.addEventListener('resize',queue);
new ResizeObserver(()=>{fitMath();queue()}).observe(book);
let reopen=false;
window.addEventListener('beforeprint',()=>{if(publication){reopen=publication.open;publication.open=true}});
window.addEventListener('afterprint',()=>{if(publication)publication.open=reopen});

// Keep native scrolling inside the chapter. Only an extra outward gesture
// at an edge engages the spring. Wheel input commits at the threshold,
// touch input commits on release and can still be pulled back to cancel.
const cue=el('turn');
let pull=0,direction=0,resetTimer,lockUntil=0,touch=null;
const wheelLimit=96,touchLimit=72;
function enabled(dir){
 return units[active+dir]&&!root.classList.contains('navopen')&&!modal.open&&atEdge(dir);
}
function spring(from,ms){
 animation?.cancel();
 animation=null;
 if(motion.matches||!from)return;
 // Displacement of an underdamped spring, released from rest.
 const frames=Array.from({length:31},(_,i)=>{
  const t=i/30;
  const dy=i===30?0:from*Math.exp(-7*t)*(Math.cos(11*t)+7/11*Math.sin(11*t));
  return {transform:'translateY('+dy+'px)'};
 });
 const run=book.animate(frames,{duration:ms});
 animation=run;
 run.onfinish=()=>{if(animation===run){animation=null;update()}};
}
function land(dir){spring(dir*54,500)}
function cancelPull(bounce=false){
 clearTimeout(resetTimer);
 const y=direction*pull;
 pull=0;direction=0;
 cue.hidden=true;
 book.style.transform='';
 if(bounce&&y)spring(-y,370);
}
function drawPull(dir,amount,limit){
 if(animation){animation.cancel();animation=null}
 const ratio=Math.min(1.6,amount/limit);
 direction=dir;
 pull=44*(1-Math.exp(-ratio*1.65));
 if(!motion.matches)book.style.transform='translateY('+(-dir*pull)+'px)';
 cue.hidden=false;
 cue.classList.toggle('back',dir<0);
 cue.classList.toggle('ready',ratio>=1);
 cue.style.setProperty('--fill',Math.min(1,ratio)+'turn');
 el('turn-title').textContent=(ratio>=1?'松开进入　':'')+title(active+dir);
}
function turnPage(dir){
 if(!enabled(dir)){cancelPull(true);return}
 navigate(units[active+dir],{end:dir<0,turn:dir});
 lockUntil=performance.now()+400;
}
function ignore(e){
 return e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||modal.open||
  root.classList.contains('navopen')||e.target.closest?.('#nav,header,dialog,input,textarea,select,[contenteditable=true]');
}
let wheelSum=0,lastWheel=-Infinity,lastDelta=0;
window.addEventListener('wheel',e=>{
 if(ignore(e)||!e.deltaY||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
 const dir=Math.sign(e.deltaY),now=performance.now();
 const dy=Math.abs(e.deltaY)*(e.deltaMode===1?18:e.deltaMode===2?innerHeight:1);
 if(now<lockUntil){if(e.cancelable)e.preventDefault();return}
 const gap=now-lastWheel,previous=dir*lastDelta;
 lastWheel=now;
 lastDelta=dir*dy;
 if(!enabled(dir)){
  if(direction)cancelPull(true);
  wheelSum=0;
  return;
 }
 if(e.cancelable)e.preventDefault();
 // Ignore the decaying tail of a trackpad flick that reached the boundary.
 // Another push, an ordinary wheel notch or a new gesture can start a turn.
 if(!direction&&gap<90&&previous>0&&dy<previous)return;
 if(direction!==dir||gap>230)wheelSum=0;
 wheelSum+=dy;
 if(wheelSum>=wheelLimit){
  wheelSum=0;turnPage(dir);return;
 }
 drawPull(dir,wheelSum,wheelLimit);
 clearTimeout(resetTimer);
 resetTimer=setTimeout(()=>cancelPull(true),240);
},{passive:false});

window.addEventListener('touchstart',e=>{
 touch=null;
 if(ignore(e)||e.touches.length!==1||performance.now()<lockUntil)return;
 if(!enabled(1)&&!enabled(-1))return;
 const p=e.touches[0];
 touch={x:p.clientX,y:p.clientY,amount:0,dir:0};
},{passive:true});
window.addEventListener('touchmove',e=>{
 if(!touch)return;
 const p=e.touches[0],dy=touch.y-p.clientY;
 if(e.touches.length!==1||(!touch.dir&&Math.abs(p.clientX-touch.x)>Math.abs(dy))){
  touch=null;cancelPull(true);return;
 }
 const dir=touch.dir||Math.sign(dy);
 if(!dir||!enabled(dir)){touch=null;cancelPull(true);return}
 if(e.cancelable)e.preventDefault();
 touch.dir=dir;
 touch.amount=Math.max(0,dir*dy);
 drawPull(dir,touch.amount,touchLimit);
},{passive:false});
window.addEventListener('touchend',()=>{
 if(touch?.amount>=touchLimit)turnPage(touch.dir);
 else cancelPull(true);
 touch=null;
},{passive:true});
window.addEventListener('touchcancel',()=>{touch=null;cancelPull(true)},{passive:true});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!modal.open)hideMenu();
 if(ignore(e)||e.defaultPrevented||e.target.closest?.('button,a,summary'))return;
 const dir=({PageDown:1,ArrowDown:1,' ':1,PageUp:-1,ArrowUp:-1})[e.key];
 if(dir&&enabled(dir)&&!e.repeat&&performance.now()>=lockUntil){
  e.preventDefault();
  turnPage(dir);
 }
});
restore();

function initSearch(sources) {
 const box=el('bookSearch'), input=el('bookQuery'), panel=el('searchPanel'), list=el('searchHits');
 const prev=el('searchPrev'), next=el('searchNext'), size=5;
 const key=s=>s.toLowerCase().replace(/\s/g,'');
 let rows, query, hits, start;
 // Extract text once, without loading inactive chapters into the document.
 function index(){
  const result=[];
  sources.forEach((source,n)=>{
   const unit=n===0?'书前':n===9?'参考文献':n===10?'索引':'第 '+n+' 章';
   const pages=new Map();
   let page='cover';
   for(const [,marker,tag,attrs,html] of source.matchAll(/<span id="(p(?:df)?\d+)" class="page-mark">|<(h[1-4]|p|figure|aside|section)\b([^>]*)>([\s\S]*?)<\/\2>/g)){
    if(marker){page=marker;continue}
    if(attrs.includes(' toc"'))continue;
    const pdf=attrs.match(/data-p="(\d+)"/)?.[1];
    if(pdf&&!pages.has(pdf))pages.set(pdf,page);
    const folio=pages.get(pdf)||page;
    const id=attrs.match(/\bid="([^"]+)"/)?.[1]||folio;
    const text=html.replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>|<[^>]+>/g,'')
     .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#x27;/g,"'").replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
    if(text)result.push({id,text,key:key(text),label:unit+(/^p\d+$/.test(folio)?' · 第 '+folio.slice(1)+' 页':'')});
   }
  });
  return result;
 }
 function show(offset){
  start=offset;
  const end=Math.min(hits.length,start+size);
  list.replaceChildren();
  el('searchCount').textContent=hits.length?(start+1)+'–'+end+' / '+hits.length+' 条':'未找到相关内容';
  prev.hidden=next.hidden=hits.length<=size;
  prev.disabled=!start; next.disabled=end===hits.length;
  for(const row of hits.slice(start,end)){
   const i=row.key.indexOf(query), chars=[...row.text.matchAll(/\S/g)];
   const a=chars[i].index, b=chars[i+query.length-1].index+1;
   const link=document.createElement('a'), label=document.createElement('small'), mark=document.createElement('mark');
   link.href='#'+row.id;
   label.textContent=row.label;
   mark.textContent=row.text.slice(a,b);
   link.append(label,(a>12?'…':'')+row.text.slice(Math.max(0,a-12),a),mark,row.text.slice(b,b+21)+(row.text.length>b+21?'…':''));
   list.append(link);
  }
  panel.hidden=false;
 }
 function close(){panel.hidden=true}
 box.querySelector('form').onsubmit=e=>{
  e.preventDefault();
  query=key(input.value);
  if(!query)return close();
  if(!rows)rows=index();
  hits=rows.filter(row=>row.key.includes(query));
  show(0); input.blur();
 };
 prev.onclick=()=>show(start-size);
 next.onclick=()=>show(start+size);
 input.oninput=el('searchClose').onclick=close;
 list.onclick=e=>{if(e.target.closest('a'))close()};
 box.onkeydown=e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();e.stopPropagation();close();input.focus()}};
 box.hidden=false;
}

initSearch(sources);
