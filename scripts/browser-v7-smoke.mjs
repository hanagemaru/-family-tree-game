import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {resolve,extname,sep} from 'node:path';import {chromium} from 'playwright';
const root=resolve('dist');const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');const p=resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));if(!p.startsWith(root+sep))throw Error();res.setHeader('Content-Type',({'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml'})[extname(p)]||'application/octet-stream');res.end(await readFile(p));}catch{res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(5199,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch();
 for(const difficulty of ['easy','normal','hard']){
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));await page.route('https://**/*',r=>r.abort());
  await page.goto('http://127.0.0.1:5199/?v7=1');await page.waitForFunction(()=>!document.querySelector('[data-random-start]')?.disabled);
  await page.locator('[data-random-level="'+difficulty+'"]').click();await page.locator('[data-random-start]').click();
  assert.ok(await page.locator('#give-up-button').isVisible());assert.equal(await page.locator('#progress-segments .progress-segment').count(),12);
  const get=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('family-tree-game:preview-v7:v1')));
  const initial=await get(),d=initial.randomHorseByDifficulty[difficulty];assert.equal(d.generatorVersion,'horse-stage-v7');assert.equal(d.cardIds.length,12);
  await page.locator('#menu-button').click();await page.locator('#modal-content [data-action="home"]').click();
  await page.reload();await page.waitForFunction(()=>!document.querySelector('[data-resume-start]')?.disabled);
  await page.locator('[data-resume-start]').click();assert.deepEqual((await get()).randomHorseByDifficulty[difficulty],d);
  await page.locator('#give-up-button').click();await page.locator('#modal-content [data-action="give-up"]').click();
  assert.equal(await page.locator('#progress-segments .filled').count(),12);
  assert.deepEqual(Object.keys((await get()).best),[]);assert.deepEqual(errors,[]);
  console.log('V7_BROWSER_PASS',difficulty,d.stageId);await page.close();
 }
}finally{await browser?.close();server.close();}
