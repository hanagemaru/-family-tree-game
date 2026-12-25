import {chromium} from 'playwright';
import {readFile,writeFile} from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
const root=path.resolve('international-preview-dist');
const server=http.createServer(async(req,res)=>{try{const p=path.resolve(root,req.url.split('?')[0].slice(1)||'index.html');if(!p.startsWith(root+'/'))throw Error();const ext=path.extname(p);res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html'})[ext]||'application/octet-stream');res.end(await readFile(p));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:420,height:840},deviceScaleFactor:1,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.locator('[data-random-start]:not([disabled])').waitFor();
 await page.screenshot({path:root+'/home.jpg',type:'jpeg',quality:92});
 await page.locator('[data-random-start]').click();
 const first=await page.locator('#nodes [data-node]').getAttribute('data-node');
 const data=JSON.parse(await readFile(root+'/boards.json','utf8'));
 const stage=data.boards.NA.easy[0].stage;
 const {relations}=await import('../../.native-ui-base/src/core.js');
 // Use valid moves rather than synthetic overlays for the showcase.
 for(let i=0;i<5;i++){
  const placed=await page.locator('#nodes [data-node]').evaluateAll(els=>els.map(e=>e.dataset.node));
  const hand=await page.locator('#hand [data-card]').evaluateAll(els=>els.map(e=>e.dataset.card));
  const person=id=>stage.people.find(p=>p.id===id);
  let move;
  for(const id of hand)for(const a of placed){const rs=relations(person(id),person(a));if(rs.length&&!move)move={id,a,r:rs[0]};}
  if(!move)throw Error('No capture move');
  await page.locator('[data-card="'+move.id+'"]').click();await page.locator('[data-node="'+move.a+'"]').click();await page.locator('[data-place-relation="'+move.r+'"]').click();
  await page.waitForTimeout(500);
 }
 await page.locator('#fit-button').click();await page.waitForTimeout(600);
 await page.screenshot({path:root+'/board.jpg',type:'jpeg',quality:92});
 await page.locator('#give-up-button').click();await page.locator('[data-action=give-up]').click();await page.waitForTimeout(600);
 await page.screenshot({path:root+'/answer.jpg',type:'jpeg',quality:92});
 console.log('INTERNATIONAL_REAL_SCREENSHOTS_CAPTURED',first);
}finally{await browser.close();server.close();}
