import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('dist');
const server=createServer(async(req,res)=>{try{const p=resolve(root,'.'+(new URL(req.url,'http://localhost').pathname==='/'?'/index.html':new URL(req.url,'http://localhost').pathname));if(!p.startsWith(root+sep))throw Error();res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'})[extname(p)]||'application/octet-stream');res.end(await readFile(p));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(5198,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch();
 for(const width of [320,390,430]){
  const page=await browser.newPage({viewport:{width,height:width===320?667:844},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('https://**/*',r=>r.abort()); // No external dependencies in this layout audit; selected font is self-hosted.
  await page.goto('http://127.0.0.1:5198/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!document.querySelector('[data-random-start]')?.disabled);
  const font=await page.evaluate(async()=>{const faces=await document.fonts.load('700 50px "Senobi Title"','競走馬血統ならべ');await document.fonts.ready;return {loaded:faces.some(f=>f.status==='loaded'),family:getComputedStyle(document.querySelector('.home-wordmark')).fontFamily,ui:getComputedStyle(document.querySelector('[data-random-start]')).fontFamily};});
  assert.equal(font.loaded,true);assert.match(font.family,/Senobi Title/);assert.doesNotMatch(font.ui,/Senobi/);
  const measure=()=>page.evaluate(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height,r.bottom]};return {start:rect('[data-random-start]'),resume:rect('[data-resume-start]'),word:rect('.wordmark-main'),scroll:document.documentElement.scrollWidth,window:innerWidth,height:innerHeight}});
  await page.locator('.home-launch').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{}))));
  const before=await measure();assert.ok(before.scroll<=width+1);assert.ok(before.start[2]<=300&&before.start[3]>=44&&before.start[3]<=50);assert.ok(before.resume[3]>=44&&before.resume[3]<=46);assert.ok(before.start[4]<=before.height);assert.ok(before.resume[4]<=before.height);assert.ok(before.word[0]>=-1&&before.word[0]+before.word[2]<=width+1);
  assert.equal(await page.locator('[data-resume-start]').isDisabled(),true);
  for(const level of ['easy','hard','normal']){await page.locator('[data-random-level="'+level+'"]').click();const after=await measure();assert.deepEqual(after.start,before.start);assert.deepEqual(after.resume,before.resume);}
  const checkMenuCenter=async(p,selector)=>{const d=await p.locator(selector).evaluate(el=>{const a=el.getBoundingClientRect(),b=el.querySelector('svg').getBoundingClientRect();return {dx:(a.left+a.right-b.left-b.right)/2,dy:(a.top+a.bottom-b.top-b.bottom)/2,w:a.width,h:a.height};});assert.ok(Math.abs(d.dx)<=.5&&Math.abs(d.dy)<=.5,JSON.stringify(d));assert.ok(d.w>=44&&d.h>=44);};
  await checkMenuCenter(page,'#home-menu-button');
  const checkMenuColumn=async p=>{const rows=await p.locator('.unified-menu .menu-list .menu-row').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom};}));assert.ok(rows.length>=3);for(const [i,r] of rows.entries()){assert.ok(r.h>=44);assert.equal(r.x,rows[0].x);assert.equal(r.w,rows[0].w);if(i)assert.ok(r.y>=rows[i-1].bottom-.5);}};
  await page.locator('#home-menu-button').click();assert.equal(await page.locator('#modal [data-action="help"]').count(),0);await checkMenuColumn(page);assert.equal(await page.locator('.unified-menu .menu-row').count(),4);await page.locator('#modal-close').click();
  await page.locator('[data-home-help]').click();assert.match(await page.locator('#modal-content').textContent(),/遊び方/);await page.locator('#modal-close').click();
  if(width===390){
   await page.locator('[data-random-start]').click();assert.equal(await page.locator('#give-up-button').isHidden(),true);
   await page.waitForFunction(()=>document.body.classList.contains('playing'));
   await page.locator('#menu-button').click();
   const menu=await page.locator('#modal-content [data-action]').evaluateAll(els=>els.map(e=>e.dataset.action));
   assert.deepEqual(menu,['give-up-confirm','home','random-retry-confirm','help']);
   const answer=page.locator('.menu-answer');assert.ok(await answer.isVisible());assert.match(await answer.textContent(),/ランキング・自己ベスト対象外/);
   assert.ok((await answer.boundingBox()).height>=70);
   await answer.click();assert.match(await page.locator('#modal-content').textContent(),/ランキングと自己ベスト/);
   await page.locator('#modal-content [data-action="close"]').click();
   await page.locator('#menu-button').click();assert.equal(await page.locator('#modal-close').textContent(),'ゲームに戻る');await page.locator('#modal-close').click();
   const solved=await page.evaluate(async()=>{
    const {restoreRandomHorseSession}=await import('./src/random-horse-session.js');
    const {findPlayablePlacement}=await import('./src/game-assistance.js');
    const [pedigree,fameSnapshot]=await Promise.all([fetch('./data/horse-pedigree.v1.json').then(r=>r.json()),fetch('./data/horse-fame-2026-10.v1.json').then(r=>r.json())]);
    const store=()=>JSON.parse(localStorage.getItem('family-tree-game:v1'));const d=store().randomHorseByDifficulty.normal,stage=restoreRandomHorseSession(pedigree,d,{fameSnapshot}).stage;
    for(let i=0;i<12;i++){const state=store().sessions[d.stageId];if(state.complete)break;const m=findPlayablePlacement({...state,stage});if(!m)throw Error('no legal placement');document.querySelector('[data-card="'+m.cardId+'"]').click();document.querySelector('[data-node="'+m.anchorId+'"]').click();document.querySelector('[data-place-relation="'+m.relation+'"]').click();}
    return {complete:store().sessions[d.stageId].complete,visible:!document.getElementById('clear-banner').hidden,modal:document.getElementById('modal').open,nodes:document.querySelectorAll('[data-node]').length};
   });
   assert.deepEqual(solved,{complete:true,visible:true,modal:false,nodes:12});assert.equal(await page.locator('#progress-segments .filled').count(),12);
   const celebration=await page.evaluate(()=>{const s=document.querySelector('.clear-stamp'),b=document.querySelector('#board').getBoundingClientRect(),r=s.getBoundingClientRect();return {label:s.textContent,animation:getComputedStyle(s).animationName,sparks:document.querySelectorAll('.clear-sparks i').length,within:r.width<=b.width+1};});assert.match(celebration.label,/CLEAR!/);assert.equal(celebration.animation,'clear-v2-stamp');assert.equal(celebration.sparks,12);assert.equal(celebration.within,true);
   await page.locator('#modal.result-sheet[open]').waitFor({timeout:5000});assert.equal(await page.locator('#clear-banner').isHidden(),true);await page.locator('[data-action="close"]').click();
   await page.locator('#menu-button').click();await page.locator('[data-action="home"]').click();
   assert.equal(await page.locator('[data-resume-start]').isDisabled(),true);
  }
  assert.deepEqual(errors,[]);console.log('NATIVE_UI_BROWSER_PASS',width,JSON.stringify(font));await page.close();
  const bpage=await browser.newPage({viewport:{width,height:width===320?667:844},isMobile:true,hasTouch:true});
  const berr=[];bpage.on('pageerror',e=>berr.push(String(e)));await bpage.route('https://**/*',r=>r.abort());
  await bpage.goto('http://127.0.0.1:5198/?giveup=direct',{waitUntil:'domcontentloaded'});
  await bpage.waitForFunction(()=>!document.querySelector('[data-random-start]')?.disabled);
  assert.equal(await bpage.locator('#give-up-button').isHidden(),true);
  await bpage.locator('[data-random-start]').click();
  await checkMenuCenter(bpage,'#menu-button');
  const segments=await bpage.locator('#progress-segments').evaluate(el=>{const items=[...el.children],a=items[0].getBoundingClientRect(),b=items[1].getBoundingClientRect();return {count:items.length,filled:items.filter(x=>x.classList.contains('filled')).length,height:a.height,gap:b.left-a.right,radius:parseFloat(getComputedStyle(items[0]).borderTopLeftRadius),widths:items.map(x=>x.getBoundingClientRect().width)};});
  assert.equal(segments.count,12);assert.equal(segments.filled,1);assert.equal(segments.height,4);assert.ok(segments.gap>=2&&segments.radius>=2);assert.ok(Math.max(...segments.widths)-Math.min(...segments.widths)<=1);
  const giveup=bpage.locator('#give-up-button');assert.ok(await giveup.isVisible());
  const layout=await bpage.evaluate(()=>{
   const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
   const measure=()=>({score:rect('#score-timer'),progress:rect('.hud-progress-value'),label1:rect('.score-main small'),label2:rect('.hud-progress-label'),penalty:rect('.hud-penalty'),give:rect('#give-up-button'),menu:rect('#menu-button'),board:rect('#board'),width:innerWidth});
   const before=measure(),time=document.querySelector('#score-timer'),pen=document.querySelector('#penalty-count'),old=time.textContent,oldP=pen.textContent,hidden=pen.parentElement.hidden;
   time.textContent='99:59';pen.textContent='+999秒';pen.parentElement.hidden=false;
   const stress=measure();time.textContent=old;pen.textContent=oldP;pen.parentElement.hidden=hidden;
   return {before,stress};
  });
  assert.equal(layout.before.board.top,layout.stress.board.top,'penalty does not move the board');
  assert.deepEqual(layout.before.give,layout.stress.give,'penalty does not move controls');
  for(const q of Object.values(layout)){
   assert.equal(q.label1.top,q.label2.top,'metric labels align');assert.equal(q.score.top,q.progress.top,'metric values align');assert.equal(q.give.top,q.menu.top,'buttons align');
   if(q.penalty.width)assert.ok(q.penalty.right<=q.give.left&&q.penalty.top>=q.score.bottom-1);
   assert.ok(q.give.width>=44&&q.give.height>=44);assert.ok(q.score.right<=q.progress.left+1);assert.ok(q.progress.right<=q.give.left+1);assert.ok(q.give.right<=q.menu.left+1);assert.ok(q.menu.right<=q.width);assert.ok(q.give.bottom<=q.board.top+1);
  }
  const hintColors=await bpage.locator('#hint-button').evaluate(el=>[getComputedStyle(el).backgroundColor,getComputedStyle(el,'::after').backgroundColor]);assert.equal(hintColors[0],hintColors[1]);
  await bpage.locator('#menu-button').click();await checkMenuColumn(bpage);assert.equal(await bpage.locator('.unified-menu a').count(),0);assert.equal(await bpage.locator('.unified-menu [data-action="sources"]').count(),0);
  assert.deepEqual(await bpage.locator('#modal-content [data-action]').evaluateAll(els=>els.map(e=>e.dataset.action)),['home','random-retry-confirm','help']);
  await bpage.locator('#modal-close').click();await giveup.click();assert.match(await bpage.locator('#modal-content').textContent(),/ギブアップしますか/);
  await bpage.locator('#modal-content [data-action="close"]').click();assert.ok(await giveup.isVisible());
  // The legacy expansion button is intentionally hidden in the current UI.
  for(const id of ['zoom-in','fit-button']){const control=bpage.locator('#'+id);if(await control.isVisible()){await control.click();assert.ok(await giveup.isVisible());}}
  const expand=bpage.locator('#board-expand');if(await expand.isVisible()){await expand.click();assert.ok(await giveup.isVisible());await expand.click();}
  await giveup.click();await bpage.locator('#modal-content [data-action="give-up"]').click();
  assert.equal(await giveup.isHidden(),true);assert.equal(await bpage.locator('#progress-segments .filled').count(),12);assert.equal(await bpage.locator('#nodes [data-node]').count(),12);assert.equal(await bpage.locator('#clear-banner').isHidden(),true);
  const saved=await bpage.evaluate(()=>{const s=JSON.parse(localStorage.getItem('family-tree-game:preview-giveup-direct:v1'));return {gaveUp:s.sessions[s.randomHorseByDifficulty.normal.stageId].gaveUp,best:Object.keys(s.best),old:localStorage.getItem('family-tree-game:v1')};});
  assert.deepEqual(saved,{gaveUp:true,best:[],old:null});assert.deepEqual(berr,[]);
  console.log('DIRECT_GIVEUP_BROWSER_PASS',width,JSON.stringify(layout));await bpage.close();
 }
}finally{await browser?.close();server.close();}
