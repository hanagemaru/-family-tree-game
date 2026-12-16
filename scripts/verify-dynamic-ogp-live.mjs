import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base='https://hanage.app/games/horse-pedigree/play/';
for(const token of ['easy-161-0-0-0','normal-215-1-2-0','hard-86399-5-999-6']){
 const url=base+'api/share/v1/'+token;
 const h=await fetch(url,{headers:{'User-Agent':'Twitterbot/1.0'},redirect:'manual'});
 assert.equal(h.status,200,url);
 const html=await h.text();
 assert.ok(html.includes('summary_large_image')&&html.includes(url+'.png')&&html.includes('location.replace('));
 assert.ok(html.includes(base+'?utm_source=share&amp;utm_medium=share'));
 const p=await fetch(url+'.png');assert.equal(p.status,200);assert.equal(p.headers.get('content-type'),'image/png');
 const b=Buffer.from(await p.arrayBuffer());assert.deepEqual([...b.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(b.readUInt32BE(16),1200);assert.equal(b.readUInt32BE(20),630);
 console.log('LIVE_CARD_PASS',url+'.png');
}
assert.equal((await fetch(base+'api/share/v1/invalid')).status,404);
const browser=await chromium.launch();
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 // Never send game analytics, run creation, identity or score writes to production.
 await ctx.route('**/*',r=>['GET','HEAD'].includes(r.request().method())?r.continue():r.fulfill({status:503,contentType:'application/json',body:'{"error":"QA write blocked"}'}));
 await ctx.addInitScript(()=>{window.open=url=>{window.__intent=String(url);return null;};});
 const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(base+'?sharePreview=1');
 await page.waitForFunction(()=>!document.querySelector('[data-random-start]')?.disabled);
 assert.equal(await page.locator('.share-confirm-dialog[open]').count(),0,'preview fixture must be disabled in production');
 await page.locator('[data-random-start]').click();await page.waitForFunction(()=>document.body.classList.contains('playing'));
 await page.evaluate(async()=>{
  const {restoreRandomHorseSession}=await import('./src/random-horse-session.js');
  const {findPlayablePlacement}=await import('./src/game-assistance.js');
  const [pedigree,fameSnapshot]=await Promise.all([fetch('./data/horse-pedigree.v7.json').then(r=>r.json()),fetch('./data/horse-fame.v7.json').then(r=>r.json())]);
  const store=()=>JSON.parse(localStorage.getItem('family-tree-game:v1'));const d=store().randomHorseByDifficulty.normal;if(d.generatorVersion!=='horse-stage-v7'||pedigree.horses.filter(h=>h.named).length!==1822)throw Error('v7 release missing');const stage=restoreRandomHorseSession(pedigree,d,{fameSnapshot}).stage;
  for(let i=0;i<12;i++){const s=store().sessions[d.stageId];if(s.complete)break;const m=findPlayablePlacement({...s,stage});if(!m)throw Error('no legal placement');document.querySelector('[data-card="'+m.cardId+'"]').click();document.querySelector('[data-node="'+m.anchorId+'"]').click();document.querySelector('[data-place-relation="'+m.relation+'"]').click();}
  if(!store().sessions[d.stageId].complete)throw Error('not complete');
 });
 const result=page.locator('#modal.result-sheet[open]');await result.waitFor({timeout:15000});
 const trigger=result.locator('[data-action="share-x"]');
 const buttons=result.locator('.result-actions > .sheet-btn');
 assert.equal(await buttons.count(),3);
 for(const [width,height] of [[320,480],[390,844]]){
  await page.setViewportSize({width,height});
  const rects=await buttons.evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}));
  for(const r of rects){assert.equal(r.height,rects[0].height,'all result buttons use the same height');assert.equal(r.width,rects[0].width);assert.equal(r.x,rects[0].x);}
  assert.ok(Math.abs((rects[1].y-rects[0].y-rects[0].height)-(rects[2].y-rects[1].y-rects[1].height))<1,'result button gaps match');
  console.log('LIVE_RESULT_BUTTON_LAYOUT_PASS',width,height,JSON.stringify(rects));
 }
 await trigger.click();
 const dialog=page.locator('.share-confirm-dialog[open]');await dialog.waitFor();
 await page.waitForFunction(()=>{const i=document.querySelector('.share-card-image img');return i?.complete&&i.naturalWidth===1200&&i.naturalHeight===630;});
 const image=await dialog.locator('img').getAttribute('src');await dialog.locator('.share-confirm-post').click();await dialog.waitFor({state:'hidden'});
 const intent=new URL(await page.evaluate(()=>window.__intent));const card=intent.searchParams.get('url');
 assert.ok(card.startsWith(base+'api/share/v1/normal-'));assert.equal(image,card+'.png');
 assert.ok(intent.searchParams.get('text').includes(await result.locator('.result-time').innerText()));
 await page.goto(card);await page.waitForURL(base+'?utm_source=share&utm_medium=share');await page.locator('[data-random-start]').waitFor();
 assert.ok(await page.locator('#home-screen').isVisible());assert.deepEqual(errors,[]);
 console.log('LIVE_X_SHARE_PASS',card,page.url());
}finally{await browser.close();}
