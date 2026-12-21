// Native MathML is already readable offline. Enhance the layout with the bundled renderer.
if (window.katex) {
 const rendered = new Map();
 for (const entry of document.querySelectorAll('.math-source')) {
  const tex = entry.querySelector('annotation').textContent;
  const displayMode = entry.firstElementChild.getAttribute('display') === 'block';
  const key = (displayMode?'D':'I')+tex;
  if (!rendered.has(key)) rendered.set(key, katex.renderToString(tex, {displayMode,strict:'ignore',trust:false,throwOnError:true}));
  entry.outerHTML = rendered.get(key);
 }
}
const el=id=>document.getElementById(id), root=document.documentElement, book=el('book'), sidebar=el('nav'), modal=el('zoom'), publication=document.querySelector('.publication');
const navLinks=new Map([...sidebar.querySelectorAll('a')].map(a=>[a.hash.slice(1),a]));
const landmarks=[...navLinks.keys()].map(el).filter(Boolean);
const pages=[...book.querySelectorAll('[data-p]')];
let section='', pending=false;
const mobile=()=>innerWidth<=1050;
function setMode(n){root.classList.toggle('dark',n)}
function size(n){root.style.setProperty('--fs',Math.min(Math.max(n,14),26)+'px')}
function font(){return parseFloat(getComputedStyle(book).fontSize)}
function onScreen(){
 let i=0,j=pages.length;
 const line=parseFloat(getComputedStyle(root).getPropertyValue('--bar'))+50;
 while(i<j){let m=(i+j)>>1;if(pages[m].getBoundingClientRect().top<=line)i=m+1;else j=m}
 let node=pages[Math.max(0,i-1)];
 if(!publication.open&&publication.contains(node))node=el('cover');
 return node
}
function navigate(id){const a=el(id);if(!a)return;if(publication.contains(a))publication.open=true;
 if(location.hash!=='#'+id)location.hash=id;else a.scrollIntoView();hideMenu();}
function preserve(change){
 const node=onScreen(), y=node?.getBoundingClientRect().top;change();
 requestAnimationFrame(()=>{if(node&&y<145)scrollBy(0,node.getBoundingClientRect().top-y);update()})
}
function hideMenu(){root.classList.remove('navopen')}
function maintain(){
 let hash=decodeURIComponent(location.hash.slice(1)),node=el(hash);
 if(node&&publication.contains(node))publication.open=true;
}
function update(){
 pending=false;
 let id='cover';
 for(const a of landmarks){if(a.getBoundingClientRect().top<=119)id=a.id;else break}
 if(id!==section){
  navLinks.get(section)?.classList.remove('current');
  let a=navLinks.get(id);a?.classList.add('current');let group=a?.closest('details');if(group)group.open=true;
  if(a&&sidebar.clientHeight){const r=a.getBoundingClientRect();if(r.top<56||r.bottom>innerHeight)sidebar.scrollTop+=r.top-170}
  section=id;el('where').textContent=id==='cover'?'第二版':a?.textContent.trim().replace(/^(\d+(?:\.\d+)?)(?=[^\d.])/,'$1　')||el(id).textContent
 }
 const h=document.documentElement.scrollHeight-innerHeight;
 el('progress').style.width=Math.max(0,Math.min(100,100*scrollY/h))+'%';
}
function queue(){if(!pending){pending=true;requestAnimationFrame(update)}}
let lastLayout='';
function fitMath(){
 const key=[book.clientWidth,font(),publication.open].join('/');
 if(key===lastLayout)return;lastLayout=key;
 const eqs=[...book.querySelectorAll('.eq')];
 const positioned=eqs.map(e=>[e,e.clientWidth,e.firstChild.getBoundingClientRect().width/Number(e.firstChild.style.zoom||1)]);
 for(const [e,w,k] of positioned){
  if(!w)continue;
  const f=Math.min(1,Math.max(.8,(w-2)/k));
  if(k>w+1)e.firstChild.style.zoom=f;else e.firstChild.style.zoom='';
  const big=k*f>w+1;
  e.classList.toggle('wide',big);if(big)e.setAttribute('tabindex','0');else e.removeAttribute('tabindex');
 }

 const spans=[...book.querySelectorAll('.im')];
 spans.forEach(a=>a.classList.remove('long'));
 const broad=spans.filter(a=>a.scrollWidth>a.clientWidth+3&&a.clientWidth>book.clientWidth*.60);
 broad.forEach(a=>a.classList.add('long'))
}
function zoom(image){
 let pic=modal.querySelector('img');pic.src=image.src;pic.alt=image.alt;
 modal.classList.remove('large');modal.showModal()
}
el('menu').onclick=()=>mobile()?root.classList.toggle('navopen'):preserve(()=>root.classList.toggle('shut'));
el('scrim').onclick=hideMenu;
el('expand').onclick=()=>{let list=[...sidebar.querySelectorAll('details')],val=list.some(d=>!d.open);list.forEach(d=>d.open=val);el('expand').textContent=val?'全部收起':'全部展开'};
el('page').oninput=()=>el('page').setCustomValidity('');
el('go').onsubmit=e=>{e.preventDefault();let n=+el('page').value;let dest='p'+n;if(!el(dest)){const next=[...Array(312).keys()].map(i=>i+1).find(i=>i>n&&el('p'+i));el('page').setCustomValidity('原书此页为空白，请输入相邻页码'+(next?'，如 '+next:''));el('page').reportValidity();return}
 navigate(dest);el('page').blur()};
el('theme').onclick=()=>setMode(!root.classList.contains('dark'));
el('bigger').onclick=()=>preserve(()=>size(font()+1));
el('smaller').onclick=()=>preserve(()=>size(font()-1));
modal.onclick=e=>{if(e.target.tagName==='IMG')modal.classList.toggle('large');else modal.close()};
document.addEventListener('click',e=>{
 const fig=e.target.closest('.figzoom');if(fig)zoom(fig.querySelector('img'));
 const link=e.target.closest('a[href^="#"]');if(link&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){e.preventDefault();navigate(link.hash.slice(1))}
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!modal.open){if(root.classList.contains('navopen'))hideMenu();}
});
window.addEventListener('hashchange',maintain);
window.addEventListener('scroll',queue,{passive:true});window.addEventListener('resize',queue);
publication.open=false;maintain();
document.addEventListener('DOMContentLoaded',()=>{
 document.fonts.ready.then(()=>{
  fitMath();const id=decodeURIComponent(location.hash.slice(1));if(id)el(id)?.scrollIntoView();update()
 });
 new ResizeObserver(()=>{fitMath();queue()}).observe(book);
});
window.addEventListener('beforeprint',()=>publication.open=true);
