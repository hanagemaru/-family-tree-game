import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {chromium} from 'playwright';
const base='https://horse-pedigree-ogp-preview.jibunnha.workers.dev';
for(const token of ['easy-161-0-0-0','normal-215-1-2-3','hard-86399-5-999-6']){
 const url=base+'/api/share/v1/'+token;
 const h=await fetch(url,{headers:{'User-Agent':'Twitterbot/1.0'},redirect:'manual'});
 assert.equal(h.status,200);const html=await h.text();assert.ok(html.includes('summary_large_image')&&html.includes(url+'.png')&&html.includes('location.replace('));
 const r=await fetch(url+'.png');assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'image/png');
 const b=Buffer.from(await r.arrayBuffer());assert.deepEqual([...b.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(b.readUInt32BE(16),1200);assert.equal(b.readUInt32BE(20),630);
 let p=8;const idat=[];while(p<b.length){const n=b.readUInt32BE(p);if(b.toString('ascii',p+4,p+8)==='IDAT')idat.push(b.subarray(p+8,p+8+n));p+=n+12;}
 assert.equal(p,b.length);assert.equal(inflateSync(Buffer.concat(idat)).length,1201*630);
 console.log('HORSE_CARD_PASS',url+'.png',b.length);
}
assert.equal((await fetch(base+'/api/health')).status,503);
assert.equal((await fetch(base+'/api/share/v1/invalid')).status,404);
const browser=await chromium.launch();
try{
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 await context.addInitScript(()=>{window.open=(url)=>{window.__intent=String(url);return null;};});
 await context.route('https://**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 const page=await context.newPage();
 await page.goto(base+'/');await page.waitForFunction(()=>!document.querySelector('[data-random-start]')?.disabled);
 await page.locator('[data-random-start]').click();await page.waitForFunction(()=>document.body.classList.contains('playing'));
 await page.evaluate(async()=>{
  const {restoreRandomHorseSession}=await import('./src/random-horse-session.js');
  const {findPlayablePlacement}=await import('./src/game-assistance.js');
  const [pedigree,fameSnapshot]=await Promise.all([fetch('./data/horse-pedigree.v1.json').then(r=>r.json()),fetch('./data/horse-fame-2026-10.v1.json').then(r=>r.json())]);
  const store=()=>JSON.parse(localStorage.getItem('family-tree-game:v1'));const d=store().randomHorseByDifficulty.normal,stage=restoreRandomHorseSession(pedigree,d,{fameSnapshot}).stage;
  for(let i=0;i<12;i++){const s=store().sessions[d.stageId];if(s.complete)break;const m=findPlayablePlacement({...s,stage});if(!m)throw Error('no legal placement');document.querySelector('[data-card="'+m.cardId+'"]').click();document.querySelector('[data-node="'+m.anchorId+'"]').click();document.querySelector('[data-place-relation="'+m.relation+'"]').click();}
  if(!store().sessions[d.stageId].complete)throw Error('not complete');
 });
 await page.locator('#modal.result-sheet[open]').waitFor({timeout:10000});
 const button=page.locator('[data-action="share-x"]');await button.waitFor({state:'visible'});
 await page.screenshot({path:'horse-ogp-result.png'});
 assert.equal(await page.locator('.share-card-image img').count(),0);
 await button.click();
 const dialog=page.locator('.share-confirm-dialog');
 await dialog.waitFor({state:'visible'});
 assert.equal(await dialog.locator('h1,h2,h3').count(),0);
 assert.equal(await page.evaluate(()=>window.__intent),undefined);
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 assert.ok(await page.locator('#modal.result-sheet[open]').isVisible());
 assert.equal(await button.evaluate(el=>el===document.activeElement),true);
 await button.click();
 const image=dialog.locator('img');
 await page.waitForFunction(()=>{const i=document.querySelector('.share-card-image img');return i?.complete&&i.naturalWidth===1200&&i.naturalHeight===630;});
 const previewSrc=await image.getAttribute('src');
 const bounds=await dialog.boundingBox();assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=391&&bounds.y+bounds.height<=845);
 await page.screenshot({path:'horse-ogp-confirm.png'});
 await dialog.locator('.share-confirm-post').click();
 await dialog.waitFor({state:'hidden'});
 const intent=new URL(await page.evaluate(()=>window.__intent));
 assert.equal(intent.hostname,'twitter.com');assert.ok(intent.searchParams.get('text').includes('競走馬血統ならべ｜中級'));
 const card=intent.searchParams.get('url');assert.ok(card.startsWith(base+'/api/share/v1/normal-'));assert.equal(previewSrc,card+'.png');
 assert.ok(await page.locator('#modal.result-sheet[open]').isVisible());
 await page.goto(base+'/?sharePreview=1');await page.locator('.share-confirm-dialog[open]').waitFor();await page.locator('.share-confirm-back').click();
 await page.goto(base+'/?sharePreview=1');await page.locator('.share-confirm-dialog[open]').waitFor();await page.keyboard.press('Escape');
 await page.goto(base+'/api/share/v1/normal-215-1-2-3.png');await page.locator('img').waitFor();await page.screenshot({path:'horse-ogp-card.png'});
 await page.goto(card);await page.waitForURL(base+'/?utm_source=share&utm_medium=share');await page.locator('[data-random-start]').waitFor();
 assert.ok(await page.locator('#home-screen').isVisible());console.log('HORSE_BROWSER_PASS',card,page.url());
 await context.close();
 for(const [width,height] of [[320,480],[390,844]]){
  const ctx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  try{
   const p=await ctx.newPage();const sample=base+'/api/share/v1/normal-215-1-2-0.png';let blocked=0;
   await p.route(sample,route=>{blocked++;return route.abort();});
   await p.goto(base+'/?sharePreview=1');const d=p.locator('.share-confirm-dialog[open]');
   await d.locator('.share-card-status').filter({hasText:'画像を確認できませんでした'}).waitFor();
   assert.equal(blocked,1);assert.ok(await d.locator('.share-confirm-post').isEnabled());
   await d.locator('.share-confirm-back').click();await d.waitFor({state:'hidden'});
   await p.unroute(sample);await p.goto(base+'/?sharePreview=1');await p.waitForFunction(()=>document.querySelector('.share-card-image img')?.naturalWidth===1200);
   const b=await d.boundingBox();assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=width+1&&b.y+b.height<=height+1);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await p.screenshot({path:'horse-ogp-confirm-'+width+'.png'});
   await p.keyboard.press('Escape');await d.waitFor({state:'hidden'});
   console.log('HORSE_CONFIRM_PASS',width,height);
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
