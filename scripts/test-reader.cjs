'use strict';
// Install playwright-core, then run: node scripts/test-reader.cjs
// BROWSER_PATH selects a Chromium executable (default: Edge on macOS).
// ONLY filters test names by substring. TEST_TIMEOUT is in milliseconds.
// Open the packaged book offline and compare its DOM to the chapter sources.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..');
const url=pathToFileURL(path.join(base,'index.html')).href;
const timeout=Number(process.env.TEST_TIMEOUT||5500);
const executablePath=process.env.BROWSER_PATH||'/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge';
const units=['cover','ch1','ch2','ch3','ch4','ch5','ch6','ch7','ch8','bibliography','index'];
const expected=units.map((_,n)=>{
 const ch=JSON.parse(fs.readFileSync(path.join(base,'chapters',String(n).padStart(2,'0')+'.json'),'utf8'));
 // Follow the translation's placeholders. Some sentences reorder the formulas.
 const formulas=ch.flatMap(r=>[...(r.zh||'').matchAll(/【(\d+)】/g)]
  .flatMap(m=>r.math[Number(m[1])-1])).filter(x=>x&&typeof x==='object');
 const figures=ch.filter(r=>r.kind==='figure').map(r=>'data:image/png;base64,'+fs.readFileSync(path.join(base,r.figure.src)).toString('base64'));
 return {figures,tex:formulas.map(m=>m.tex||m.display).sort(),display:formulas.filter(m=>m.display).map(m=>m.id)};
});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const desktop={width:1366,height:860};
const narrow={width:375,height:812};
let browser,passed=0,failed=0;
async function settled(p){
 await p.evaluate(async()=>{
  await document.fonts.ready;
  for(let k=0;k<3;k++)await new Promise(requestAnimationFrame);
 });
}
async function state(p,id=''){
 return p.evaluate(id=>{
  const target=document.getElementById(id||decodeURIComponent(location.hash.slice(1)));
  const doc=document.documentElement;
  return {hash:location.hash,units:[...document.querySelectorAll('#book article.unit')].map(u=>u.className),
   y:scrollY,remain:doc.scrollHeight-innerHeight-scrollY,vw:innerWidth,vh:innerHeight,
   targetY:target?.getBoundingClientRect().top,bar:document.querySelector('header')?.getBoundingClientRect().bottom||0,
   overflow:doc.scrollWidth-doc.clientWidth,active:document.querySelector('#nav a.current')?.hash,
   heading:document.querySelector('#where')?.textContent,dark:doc.classList.contains('dark')};
 },id);
}
async function active(p,n,id='',position=true){
 await p.waitForFunction(({n,id})=>{
  const units=document.querySelectorAll('#book article.unit');
  return units.length===1&&units[0].classList.contains('u'+n)&&(!id||
    (location.hash==='#'+id&&units[0].contains(document.getElementById(id))));
 },{n,id},{timeout});
 await settled(p);
 const s=await state(p,id);
 assert.equal(s.units.length,1,'more than one active unit');
 assert(s.units[0].split(' ').includes('u'+n),'wrong unit '+JSON.stringify(s));
 if(id&&position){
  assert(s.targetY>=s.bar-5&&s.targetY<s.vh-3,'offscreen or obscured #'+id+' '+JSON.stringify(s));
 }
 assert(s.overflow<=2,'page horizontally overflows '+JSON.stringify(s));
 return s;
}
async function direct(p,n,id){
 await p.goto(url+(id?'#'+id:''),{waitUntil:'domcontentloaded'});
 return active(p,n,id);
}
async function nav(p,n){
 const id=units[n];
 if(!await p.locator('#nav').isVisible())await p.locator('#menu').click();
 await p.locator('#nav a[href="#'+id+'"]').first().click();
 const s=await active(p,n,id);
 if(s.vw<720)assert(!await p.locator('#nav').isVisible(),'navigation stayed open');
 return s;
}
async function audit(p,n){
 const ref=expected[n];
 const actual=await p.evaluate(async()=>{
  const root=document.querySelector('#book article.unit');
  const all=q=>Array.from(root.querySelectorAll(q));
  const imgs=all('figure img');
  // Decode clones so lazy-loading remains enabled and scroll position is unchanged.
  await Promise.all(imgs.map(async img=>{
   const clone=new Image();clone.src=img.getAttribute('src');await clone.decode();
   if(!clone.naturalWidth||!clone.naturalHeight)throw Error('empty image '+img.alt);
  }));
  return {display:all('.eq').map(el=>el.id),tex:all('annotation[encoding="application/x-tex"]').map(a=>a.textContent).sort(),
   figures:imgs.map(i=>i.getAttribute('src')),errors:all('.katex-error').length,
   damaged:all('.eq').filter(eq=>!eq.querySelector('.katex-html,math')||!eq.clientWidth||!eq.clientHeight).map(e=>e.id),
   clipped:all('.eq').filter(e=>e.scrollWidth>e.clientWidth+3&&!['scroll','auto'].includes(getComputedStyle(e).overflowX)).map(e=>e.id)};
 });
 assert.equal(actual.errors,0,'KaTeX error');
 assert.deepEqual(actual.damaged,[],'empty display equations');
 assert.deepEqual(actual.clipped,[],'unscrollable wide formulas');
 for(const key of ['display','tex','figures']){
  assert.equal(actual[key].length,ref[key].length,'u'+n+' '+key+' count');
  const wrong=actual[key].findIndex((v,i)=>v!==ref[key][i]);
  assert.equal(wrong,-1,'u'+n+' '+key+' first mismatch at '+wrong);
 }
 return [actual.display.length,actual.tex.length,actual.figures.length];
}
async function zoom(p){
 const pic=p.locator('#book .figzoom img').first();
 await pic.scrollIntoViewIfNeeded();
 await pic.evaluate(e=>e.decode());
 await pic.click();
 await p.locator('#zoom[open] img').evaluate(e=>e.decode());
 assert(await p.evaluate(()=>document.querySelector('#zoom img').src===document.querySelector('#book .figzoom img').src),'wrong image opened');
 await p.keyboard.press('Escape');
 await p.locator('#zoom').waitFor({state:'hidden'});
}
async function scrollToEdge(p,from,dir){
 await p.evaluate(dir=>scrollTo({top:dir>0?document.documentElement.scrollHeight:0,behavior:'instant'}),dir);
 await settled(p);
 const s=await active(p,from);
 assert((dir>0?s.remain:s.y)<3,'not at boundary before gesture '+JSON.stringify(s));
 return s;
}
// Wheel and trackpad input must stay native, including at chapter boundaries.
// Record cancelled events and brief previews that could disappear before idle.
async function checkWheel(p,n,dir,fromMiddle=true){
 const start=fromMiddle?await active(p,n):await scrollToEdge(p,n,dir);
 await p.mouse.move(start.vw*.62,start.vh*.59);
 const audit=await p.evaluateHandle(()=>{
  const cue=document.querySelector('#turn'),article=document.querySelector('#book article');
  const events=[];
  const record=e=>events.push(e);
  window.addEventListener('wheel',record,{capture:true,passive:true});
  let preview=!cue.hidden;
  const observer=new MutationObserver(changes=>{
   if(!cue.hidden||changes.some(change=>change.oldValue===null))preview=true;
  });
  observer.observe(cue,{attributeFilter:['hidden'],attributeOldValue:true});
  return ()=>{
   window.removeEventListener('wheel',record,true);
   observer.disconnect();
   return {preview,blocked:events.filter(e=>e.defaultPrevented).length,
    native:events.some(e=>e.isTrusted),sameArticle:article===document.querySelector('#book article')};
  };
 });
 if(fromMiddle){
  await p.evaluate(()=>scrollTo(0,(document.documentElement.scrollHeight-innerHeight)/2));
  await settled(p);
  const middle=await state(p);
  assert(Math.min(middle.y,middle.remain)>500,'expected a position within the chapter');
  await p.mouse.wheel(0,dir*300);
  await p.waitForFunction(({y,dir})=>(scrollY-y)*dir>25,{y:middle.y,dir});
  await p.mouse.wheel(0,dir*(Math.max(middle.y,middle.remain)+2000));
  for(const delta of [135,135,240,95,175])await p.mouse.wheel(0,dir*delta);
 }
 // Repeat after a pause at the boundary, including large individual notches.
 for(const steps of [[65,65,65,65],[10000],[110,12,77,7,360,15,170,4,210]]){
  await pause(250);
  const edge=await state(p);
  assert((dir>0?edge.remain:edge.y)<3,'wheel did not reach the edge '+JSON.stringify(edge));
  for(const delta of steps)await p.mouse.wheel(0,dir*delta);
 }
 // Also test cancelable trackpad samples and line/page wheel units, even on
 // browsers that deliver non-cancelable wheel events during native scrolling.
 await pause(250);
 await p.evaluate(async dir=>{
  const article=document.querySelector('#book article');
  for(const [deltaMode,steps] of [[0,[90,70,58,41,29,17,8,3,1,.5]],[1,[3,3,3]],[2,[1,2,1]]]){
   for(const step of steps){
    const e=new WheelEvent('wheel',{deltaMode,deltaY:dir*step,bubbles:true,cancelable:true});
    if(!article.dispatchEvent(e))throw Error('wheel default prevented in mode '+deltaMode);
    await new Promise(requestAnimationFrame);
   }
  }
 },dir);
 await pause(300);
 const end=await active(p,n);
 assert.equal(end.hash,start.hash,'wheel changed the current anchor');
 assert((dir>0?end.remain:end.y)<3,'wheel left the boundary');
 const report=await audit.evaluate(finish=>finish());
 await audit.dispose();
 assert.deepEqual(report,{preview:false,blocked:0,native:true,sameArticle:true});
}
async function desktopTurns(p){
 await direct(p,1,'ch1');
 await scrollToEdge(p,1,1);
 assert(!await p.locator('.turn-hint').isVisible(),'pull prompt shown on desktop');
 // Dragging the desktop footer never switches chapters.
 const b=await p.locator('footer').boundingBox();
 await p.mouse.move(b.x+b.width/2,b.y+5);
 await p.mouse.down();
 await p.mouse.move(b.x+b.width/2,b.y+b.height-5,{steps:6});
 await p.mouse.up();
 await active(p,1);
 assert(!await p.locator('#turn').isVisible());
 await p.locator('footer .next').click();
 await active(p,2,'ch2');
 await p.waitForTimeout(600);
 await p.goBack();
 assert((await active(p,1)).remain<3);
}
async function mobileTurns(p){
 await direct(p,1,'ch1');
 await scrollToEdge(p,1,1);
 const cue=p.locator('#turn'),hint=p.locator('.turn-hint');
 assert.equal(await hint.innerText(),'下拉进入下一章');
 assert(await hint.isVisible());
 const cdp=await p.context().newCDPSession(p);
 const finger=(type,y)=>cdp.send('Input.dispatchTouchEvent',{
  type,touchPoints:y===undefined?[]:[{x:181,y}]
 });
 async function drag(start,delta){
  await finger('touchStart',start);
  for(let i=1;i<=5;i++)await finger('touchMove',start+delta*i/5);
 }
 async function cancelled(){
  await cue.waitFor({state:'hidden'});
  await p.waitForFunction(()=>!document.querySelector('#book').getAnimations().length);
  assert((await active(p,1)).remain<3);
  assert.equal(await p.locator('#book').evaluate(e=>getComputedStyle(e).transform),'none');
 }
 // Pull anywhere in the reading area, without looking for a control.
 await drag(480,-43);
 assert(await cue.isVisible());
 assert.equal(await p.locator('#turn.ready').count(),0);
 assert.notEqual(await p.locator('#book').evaluate(e=>getComputedStyle(e).transform),'none');
 await finger('touchEnd');await cancelled();
 await drag(480,-125);
 await p.locator('#turn.ready').waitFor({state:'visible'});
 await finger('touchMove',460);
 await p.locator('#turn.ready').waitFor({state:'hidden'});
 await finger('touchEnd');await cancelled();
 await drag(480,-125);
 await p.locator('#turn.ready').waitFor({state:'visible'});
 await finger('touchCancel');await cancelled();
 await drag(480,-125);await pause(420);
 assert.match(await cue.innerText(),/松开进入.*数列与级数/);
 await active(p,1);
 await finger('touchEnd');await active(p,2);await pause(650);
 assert((await active(p,2)).y<3,'release missed the start of the next chapter');
 await drag(570,-200);await finger('touchEnd');
 await p.waitForFunction(()=>scrollY>50);
 await active(p,2);
 assert(!await cue.isVisible(),'ordinary in-chapter scrolling showed a cue');
 await pause(600);
 await scrollToEdge(p,2,1);
 const b=await hint.boundingBox();
 assert(b.y+110<p.viewportSize().height);
 await drag(b.y+10,95);
 await p.locator('#turn.ready').waitFor({state:'visible'});
 await active(p,2);
 await finger('touchEnd');await active(p,3);await pause(600);
 await p.locator('#menu').tap();
 await p.locator('#nav a[href="#ch2"]').tap();
 await active(p,2,'ch2');
}
async function searchBook(p){
 await direct(p,1,'ch1');
 const term='狄利克雷核';
 const input=p.locator('#bookQuery');
 await input.fill(term);
 await input.press('Enter');
 const first=p.locator('#searchHits a').first();
 await first.waitFor({state:'visible'});
 assert.equal(await first.locator('mark').textContent(),term,'result highlighted the wrong term');
 const target=(await first.getAttribute('href')).slice(1);
 await active(p,1,'ch1');
 await first.click();
 await active(p,8,target);
 assert(!await p.locator('#searchPanel').isVisible(),'results still open after following link');
 const text=await p.evaluate(id=>document.getElementById(id).textContent,target);
 assert(text.includes(term),'result opened an unrelated paragraph');
 await p.goBack();
 await active(p,1,'ch1');
}
async function reducedMotion(p){
 await direct(p,4,'note-4-0244');
 await scrollToEdge(p,4,1);
 await p.keyboard.press('PageDown');
 await active(p,5);
 const motion=await p.locator('#book').evaluate(e=>({
  animations:e.getAnimations().length,transform:getComputedStyle(e).transform
 }));
 assert.deepEqual(motion,{animations:0,transform:'none'},'reduced motion still animated the chapter');
 assert((await state(p)).y<3,'keyboard turn missed chapter start');
}
async function test(name,fn,options={}){
 if(process.env.ONLY&&!name.includes(process.env.ONLY))return;
 const ctx=await browser.newContext({viewport:desktop,...options,offline:true,serviceWorkers:'block'});
 const p=await ctx.newPage(),errors=[];
 p.setDefaultTimeout(timeout);
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('external request '+r.url().slice(0,150))});
 let failure;
 try{await fn(p)}catch(e){failure=e}
 if(failure||errors.length){
  ++failed;
  console.error('FAIL',name,failure?.stack?.slice(0,1600)||'',errors.slice(0,5),await state(p).catch(()=>null));
 }else{++passed;console.log('PASS',name)}
 await ctx.close();
}
(async()=>{
 browser=await chromium.launch({executablePath,headless:true});
 try{
  await test('chapter audit',async p=>{
   await direct(p,0);
   let sums=[0,0,0];
   for(let n=0;n<=10;n++){
    if(n)await nav(p,n);
    assert.equal(await p.locator('#nav details[open]').count(),n>=1&&n<=8?1:0);
    const count=await audit(p,n);
    sums=sums.map((v,i)=>v+count[i]);
   }
   assert.equal(sums[0],830);assert.equal(sums[2],61);
   console.log('Offline DOM totals (display equations, TeX annotations, images)',sums);
  });
  await test('section menu and chapter footer',async p=>{
   await direct(p,1,'ch1');
   await p.locator('#expand').click();
   await p.locator('#nav a[href="#s3.3"]').click();
   await active(p,3,'s3.3');
   assert.equal(await p.locator('#nav details[open]').count(),8);
   await p.locator('footer .next').click();
   await active(p,4,'ch4');
   await p.locator('footer .prev').click();
   await active(p,3,'ch3');
  });
  await test('direct page with scripting disabled',async p=>{
   await p.goto(url+'#p212');
   assert.equal(await p.locator('article.unit:visible').count(),1);
   assert(await p.locator('article.u6 #p212 .folio').isVisible());
   await p.locator('#nav a[href="#ch3"]').click();
   await p.locator('article.u3 h1').waitFor({state:'visible'});
   assert.equal(await p.locator('article.unit:visible').count(),1);
  },{javaScriptEnabled:false});
  await test('cold section and history',async p=>{
   const s=await direct(p,3,'s3.3');
   await nav(p,1);
   await p.goBack();
   const back=await active(p,3,'s3.3');
   assert(Math.abs(back.targetY-s.targetY)<85,'history lost the selected section');
   await p.goForward();await active(p,1,'ch1');
   await p.locator('#book a[href="#c8-Sec35"]').first().click();
   await active(p,8,'c8-Sec35');
   await p.goBack();await active(p,1,'ch1',false);
  });
  await test('cold page and page form',async p=>{
   await direct(p,6,'p212');
   await p.locator('#page').fill('14');await p.locator('#go button').click();
   await active(p,1,'p14');
   await p.goBack();await active(p,6,'p212');
  });
  await test('wheel and trackpad stay in the chapter',async p=>{
   await direct(p,2,'ch2');
   await checkWheel(p,2,1);
   await checkWheel(p,2,-1);
  });
  await test('book endpoints',async p=>{
   await direct(p,0);
   await checkWheel(p,0,-1,false);
   await nav(p,9);
   await checkWheel(p,9,1,false);
   await nav(p,10);
   await checkWheel(p,10,1,false);
  });
  await test('index to page',async p=>{
   await direct(p,10,'index');
   assert.equal(await p.locator('#book .entry').count(),404);
   assert.equal(await p.locator('#book .entry a[href^="#p"]').count(),613);
   await p.locator('#book .entry a[href="#p212"]').first().click();
   await active(p,6,'p212');
   await p.goBack();await active(p,10,'index',false);
  });
  await test('narrow theme images and formulas',async p=>{
   await direct(p,0);
   await p.locator('#theme').click();assert((await state(p)).dark,'night mode not applied');
   await nav(p,1);await zoom(p);
   const fs=()=>p.locator('#book').evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
   const orig=await fs();await p.locator('#bigger').click();await settled(p);
   assert((await fs())>orig,'font size did not change');
   const s=await nav(p,8);
   assert(s.dark,'theme lost when changing units');assert((await fs())>orig,'font size lost');
   await audit(p,8);
   await zoom(p);
   await p.locator('#smaller').click();await p.locator('#theme').click();
   assert(!(await state(p)).dark,'night mode did not turn off');
   await active(p,8);
  },{viewport:narrow});
  await test('desktop click without pull prompts',desktopTurns);
  await test('mobile touch and rebound',mobileTurns,{
   viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1,reducedMotion:'no-preference'
  });
  await test('full book search',searchBook);
  await test('reduced motion',reducedMotion,{reducedMotion:'reduce'});
  console.log('Reader regression:',passed,'passed,',failed,'failed');
  if(failed||!passed)process.exitCode=1;
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
