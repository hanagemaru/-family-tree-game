import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import http from 'node:http';
import {createReadStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {newGame,place,relations} from '../.native-ui-base/src/core.js';
import {seededRandom} from '../src/random-horse-stage.js';
const root=fileURLToPath(new URL('../international-preview-dist/',import.meta.url)),data=JSON.parse(await readFile(path.join(root,'boards.json'),'utf8'));
const server=http.createServer((req,res)=>{
 const name=req.url.split('?')[0]==='/'?'index.html':req.url.split('?')[0].slice(1),filename=path.join(root,name);
 if(!filename.startsWith(root)){res.writeHead(403).end();return;}
 res.setHeader('Content-Type',{'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml'}[path.extname(filename)]||'text/plain');
 const s=createReadStream(filename);s.on('error',()=>res.writeHead(404).end());s.pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
const assert=(test,msg)=>{if(!test)throw Error(msg);};
const allPeople=Object.values(data.boards).flatMap(levels=>Object.values(levels).flatMap(samples=>samples.flatMap(s=>s.stage.people)));
assert(allPeople.every(p=>!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(p.name)),'Non-English horse name in preview data');
console.log('PREVIEW_ENGLISH_NAMES_VERIFIED',allPeople.length);
async function verifyCardColors(page){
 const cards=await page.locator('#nodes .table-card,#hand .hand-card').evaluateAll(els=>els.map(el=>({sex:['male','female','gelding','unknown'].find(v=>el.classList.contains('sex-'+v)),border:getComputedStyle(el).borderTopColor,badge:getComputedStyle(el.querySelector('.card-sex')).backgroundColor,marker:el.querySelector('.card-sex').textContent,name:el.querySelector('.card-name').textContent})));
 const colors={male:['rgb(39, 105, 185)','M'],female:['rgb(191, 62, 112)','F'],gelding:['rgb(19, 132, 116)','G'],unknown:['rgb(101, 113, 124)','?']};
 for(const c of cards)assert(colors[c.sex]&&c.border===colors[c.sex][0]&&c.badge===colors[c.sex][0]&&c.marker===colors[c.sex][1]&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c.name),'Card identity style mismatch: '+JSON.stringify(c));
}
const text=(page,id)=>page.locator('#'+id).textContent();
const card=(page,where,id)=>page.locator('['+(where==='hand'?'data-card':'data-node')+'='+JSON.stringify(id)+']');
const nextMove=state=>{const p=id=>state.stage.people.find(p=>p.id===id);for(const id of state.hand)for(const a of state.placed){const rs=relations(p(id),p(a));if(rs.length)return {id,a,r:rs[0]};}throw Error('Unplayable');};
async function settle(page){await page.evaluate(async()=>{const w=document.getElementById('world'),h=document.getElementById('hand');const animations=[...w.getAnimations({subtree:true}),...h.getAnimations({subtree:true})].filter(a=>Number.isFinite(a.effect.getTiming().iterations));await Promise.race([Promise.allSettled(animations.map(a=>a.finished)),new Promise(r=>setTimeout(r,550))]);});}
async function drag(page,cdp,source,target){
 await settle(page);const a=await source.boundingBox(),b=await target.boundingBox();
 const from={x:a.x+a.width/2,y:a.y+a.height/2},to={x:b.x+b.width/2,y:b.y+b.height/2+36};
 if(cdp){
  const touch=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,id:1}]:[]});
  await touch('touchStart',from);for(let i=1;i<=5;i++)await touch('touchMove',{x:from.x+(to.x-from.x)*i/5,y:from.y+(to.y-from.y)*i/5});await touch('touchEnd');
 }else{await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:5});await page.mouse.up();}
}
async function checkPanPinch(page,cdp){
 await settle(page);const b=await page.locator('#board').boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
 const transform=()=>page.locator('#world').evaluate(el=>el.style.transform);
 const initial=await transform();
 if(cdp){
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x-40,y,id:1},{x:x+40,y,id:2}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-75,y:y+8,id:1},{x:x+75,y:y+8,id:2}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }else{await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+40,y+20,{steps:5});await page.mouse.up();}
 assert(await transform()!==initial,'Native pan/pinch did not change camera');
 await page.locator('#fit-button').click();await settle(page);
 const fitted=await transform();await page.locator('#zoom-out').click();assert(await transform()!==fitted,'Zoom out failed');await page.locator('#zoom-in').click();await page.locator('#fit-button').click();await settle(page);
}
try{
 let count=0;
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const mobile=viewport.width===390,page=await browser.newPage({viewport,hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  const cdp=mobile?await page.context().newCDPSession(page):null;
  for(const [region,levels] of Object.entries(data.boards))for(const [difficulty,arr] of Object.entries(levels)){
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.locator('#region').selectOption(region);await page.locator('[data-random-level="'+difficulty+'"]').click();
   await page.locator('[data-random-start]').click();
   for(let i=0;i<arr.length;i++){
    const sample=arr[i],state=newGame(sample.stage,seededRandom('deck:'+sample.seed));
    assert(await text(page,'placed-count')==='1','Reset failed');
    if(i===0){
     const palette=await page.evaluate(()=>{
      const style=s=>getComputedStyle(document.querySelector(s));
      return {field:style('.play-layout').backgroundColor,card:style('#nodes .table-card').backgroundColor,nameFont:style('#nodes .card-name').fontFamily,hand:style('#hand .hand-card').backgroundColor,hud:style('.stats').backgroundColor};
     });
     assert(palette.field==='rgb(57, 120, 82)'&&palette.card==='rgb(255, 250, 240)'&&palette.hand===palette.card&&palette.nameFont.includes('Georgia')&&palette.hud==='rgb(32, 62, 48)','Heritage theme missing: '+JSON.stringify(palette));
     await verifyCardColors(page);
     await card(page,'nodes',state.placed[0]).click();assert(await page.locator('.horse-profile').isVisible(),'Profile failed');await page.locator('.horse-profile').click();
     await checkPanPinch(page,cdp);
    }
    let steps=0;
    while(!state.complete&&steps++<12){
     const m=nextMove(state),source=card(page,'hand',m.id),target=card(page,'nodes',m.a);
     if(steps%3===2){await source.click();await target.click();}else await drag(page,cdp,source,target);
     await page.locator('[data-place-relation="'+m.r+'"]').waitFor({timeout:5000});
     await page.locator('[data-place-relation="'+m.r+'"]').click();
     assert(place(state,m.id,m.a,m.r).ok,'Replay failed');
     assert(await text(page,'placed-count')===String(state.placed.length),'Count mismatch');
     if(i===0&&steps===1){
      await page.locator('#menu-button').click();await page.locator('#modal [data-action=home]').click();
      await page.locator('[data-resume-start]').click();
      assert(await text(page,'placed-count')==='2','Continue did not restore progress');
     }
    }
    assert(state.complete&&await text(page,'penalty-count')==='+0s','Completion or penalty failed');
    await verifyCardColors(page);
    await page.locator('.result-hero').waitFor({timeout:6000});
    assert(!(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)),'Page overflow');
    assert(!errors.length,errors.join('; '));
    count++;console.log('NATIVE_GAME_PASS',mobile?'touch':'mouse',region,difficulty,i+1);
    await page.locator('#modal [data-action=random-retry-confirm]').click();
   }
   const state=newGame(arr[0].stage,seededRandom('deck:'+arr[0].seed)),m=nextMove(state),p=id=>state.stage.people.find(p=>p.id===id);
   await card(page,'hand',m.id).click();await page.locator('#hint-button').click();assert(await text(page,'penalty-count')==='+10s','Hint failed');
   await card(page,'nodes',m.a).click();
   const wrong=['parent','child','sibling'].find(r=>!relations(p(m.id),p(m.a)).includes(r));
   await page.locator('[data-place-relation="'+wrong+'"]').click();assert(await text(page,'penalty-count')==='+25s','Wrong relation failed');
   await page.locator('#modal-close').click();
   await page.locator('#give-up-button').click();await page.locator('#modal [data-action=give-up]').click();
   assert(await text(page,'placed-count')==='12','Give up failed');
   await page.locator('#menu-button').click();await page.locator('#modal [data-action=home]').click();
   assert(await page.locator('#home-screen').isVisible(),'Home failed');
   assert(!errors.length,errors.join('; '));
   console.log('NATIVE_CONTROLS_PASS',mobile?'touch':'mouse',region,difficulty);
  }
  await page.close();
 }
 assert(count===54,'Expected 54 board completions, got '+count);
 console.log('NATIVE_FULL_GAME_COUNT',count);
}finally{await browser.close();server.close();}
