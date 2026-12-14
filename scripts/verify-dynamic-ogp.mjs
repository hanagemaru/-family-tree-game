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
 const button=page.locator('[data-action="post-on-x"]');await button.waitFor({state:'visible'});
 await page.screenshot({path:'horse-ogp-result.png'});
 await button.click();const intent=new URL(await page.evaluate(()=>window.__intent));
 assert.equal(intent.hostname,'twitter.com');assert.ok(intent.searchParams.get('text').includes('競走馬血統ならべ｜中級'));
 const card=intent.searchParams.get('url');assert.ok(card.startsWith(base+'/api/share/v1/normal-'));
 await page.goto(base+'/api/share/v1/normal-215-1-2-3.png');await page.locator('img').waitFor();await page.screenshot({path:'horse-ogp-card.png'});
 await page.goto(card);await page.waitForURL(base+'/?utm_source=share&utm_medium=share');await page.locator('[data-random-start]').waitFor();
 assert.ok(await page.locator('#home-screen').isVisible());console.log('HORSE_BROWSER_PASS',card,page.url());
 await context.close();
}finally{await browser.close();}
