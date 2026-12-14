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
  await page.locator('#home-menu-button').click();assert.equal(await page.locator('#modal [data-action="help"]').count(),0);await page.locator('#modal-close').click();
  await page.locator('[data-home-help]').click();assert.match(await page.locator('#modal-content').textContent(),/遊び方/);await page.locator('#modal-close').click();
  if(width===390){
   await page.locator('[data-random-start]').click();
   await page.waitForFunction(()=>document.body.classList.contains('playing'));
   await page.locator('#menu-button').click();
   const menu=await page.locator('#modal-content [data-action]').evaluateAll(els=>els.map(e=>e.dataset.action));
   assert.deepEqual(menu,['give-up-confirm','random-retry-confirm','home','help','sources']);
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
   assert.deepEqual(solved,{complete:true,visible:true,modal:false,nodes:12});
   const celebration=await page.evaluate(()=>{const s=document.querySelector('.clear-stamp'),b=document.querySelector('#board').getBoundingClientRect(),r=s.getBoundingClientRect();return {label:s.textContent,animation:getComputedStyle(s).animationName,sparks:document.querySelectorAll('.clear-sparks i').length,within:r.width<=b.width+1};});assert.match(celebration.label,/CLEAR!/);assert.equal(celebration.animation,'clear-v2-stamp');assert.equal(celebration.sparks,12);assert.equal(celebration.within,true);
   await page.locator('#modal.result-sheet[open]').waitFor({timeout:5000});assert.equal(await page.locator('#clear-banner').isHidden(),true);await page.locator('[data-action="close"]').click();
   await page.locator('#menu-button').click();await page.locator('[data-action="home"]').click();
   assert.equal(await page.locator('[data-resume-start]').isDisabled(),true);
  }
  assert.deepEqual(errors,[]);console.log('NATIVE_UI_BROWSER_PASS',width,JSON.stringify(font));await page.close();
 }
}finally{await browser?.close();server.close();}
