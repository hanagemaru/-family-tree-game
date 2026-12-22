import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
import http from 'node:http';
import {createReadStream} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {newGame,place,relations} from '../src/core.js';
import {seededRandom} from '../src/random-horse-stage.js';
const root=fileURLToPath(new URL('../international-preview-dist/',import.meta.url)),data=JSON.parse(await readFile(path.join(root,'boards.json'),'utf8'));
const server=http.createServer((req,res)=>{
 const name=req.url.split('?')[0]==='/'?'index.html':req.url.split('?')[0].slice(1);
 const filename=path.join(root,name);if(!filename.startsWith(root)){res.writeHead(403).end();return;}
 const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json'}[path.extname(filename)]||'text/plain';
 res.setHeader('Content-Type',mime);const s=createReadStream(filename);s.on('error',()=>res.writeHead(404).end());s.pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true});
const assert=(test,msg)=>{if(!test)throw Error(msg);};
const text=(page,id)=>page.locator('#'+id).textContent();
const card=(page,where,id)=>page.locator('#'+where+' .horse').and(page.locator('[data-horse-id='+JSON.stringify(id)+']'));
async function points(page,source,target){
 // Scroll the specific board card into view, not the whole document.
 await target.evaluate(el=>{
  const b=document.getElementById('board'),r=b.getBoundingClientRect(),c=el.getBoundingClientRect();
  b.scrollLeft+=(c.left+c.width/2)-(r.left+r.width/2);
  b.scrollTop+=(c.top+c.height/2)-(r.top+r.height/2);
 });
 await source.scrollIntoViewIfNeeded();
 const a=await source.boundingBox(),b=await target.boundingBox();
 const from={x:a.x+a.width/2,y:a.y+a.height/2},to={x:b.x+b.width/2,y:b.y+b.height/2};
 assert(await target.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),to),'Drop target not visible');
 return {from,to};
}
async function drag(page,cdp,from,to,cancel=false){
 if(cdp){
  const touch=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,id:1}]:[]});
  await touch('touchStart',from);
  for(let i=1;i<=8;i++)await touch('touchMove',{x:from.x+(to.x-from.x)*i/8,y:from.y+(to.y-from.y)*i/8});
  await touch(cancel?'touchCancel':'touchEnd');
 }else{
  await page.mouse.move(from.x,from.y);await page.mouse.down();
  await page.mouse.move(to.x,to.y,{steps:8});await page.mouse.up();
 }
}
function nextMove(state){
 const p=id=>state.stage.people.find(p=>p.id===id);
 for(const id of state.hand)for(const a of state.placed){const rs=relations(p(id),p(a));if(rs.length)return {id,a,r:rs[0]};}
 throw Error('Unplayable board');
}
try{
 let total=0;
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const mobile=viewport.width===390;
  const page=await browser.newPage({viewport,hasTouch:mobile,isMobile:mobile});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const cdp=mobile?await page.context().newCDPSession(page):null;
  for(const [region,levels] of Object.entries(data.boards))for(const [difficulty,arr] of Object.entries(levels)){
   if(!arr.length)continue;
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.locator('#region').selectOption(region);await page.locator('[data-level="'+difficulty+'"]').click();
   await page.locator('#start').click();
   for(let index=0;index<arr.length;index++){
    const sample=arr[index],state=newGame(sample.stage,seededRandom('deck:'+sample.seed));
    assert(await text(page,'progress')==='1/12','Puzzle reset failed');
    assert(await text(page,'penalty')==='+0s','Penalty reset failed');
    if(index===0){
     await card(page,'world',state.placed[0]).click();
     await page.locator('#profileButton').click();assert(await page.locator('#profile').isVisible(),'Profile not visible');await page.locator('#closeProfile').click();
     const m=nextMove(state),source=card(page,'hand',m.id),target=card(page,'world',m.a);
     const {from,to}=await points(page,source,target);
     if(mobile)await drag(page,cdp,from,to,true);else await drag(page,null,from,{x:5,y:5});
     assert(await page.locator('.drag-ghost').count()===0,'Drag ghost leaked');
     assert(await text(page,'progress')==='1/12'&&await text(page,'penalty')==='+0s','Cancelled drag changed score');
     assert(!(await page.locator('#relation').isVisible()),'Cancelled drag opened relationship choices');
    }
    let steps=0;
    while(!state.complete&&steps++<12){
     const m=nextMove(state),source=card(page,'hand',m.id),target=card(page,'world',m.a);
     if(steps===2){await source.click();await target.click();} // retain the tap/click fallback
     else{const {from,to}=await points(page,source,target);await drag(page,cdp,from,to);}
     assert(await page.locator('#relation').isVisible(),'Drop did not open relation '+region+' '+difficulty+' '+steps);
     assert(await source.getAttribute('aria-pressed')==='true'&&await target.getAttribute('aria-pressed')==='true','Incorrect selection');
     assert(await page.locator('.drag-ghost').count()===0,'Drag ghost leaked');
     await page.locator('[data-relation="'+m.r+'"]').click();
     assert(place(state,m.id,m.a,m.r).ok,'Native replay failed');
     assert(await text(page,'progress')===state.placed.length+'/12','Placement progress mismatch');
    }
    assert(state.complete&&await page.locator('#complete').isVisible(),'UI failed to complete');
    assert(await text(page,'penalty')==='+0s','Unexpected penalty');
    assert(!(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)),'Horizontal page overflow');
    assert(!errors.length,errors.join('; '));
    total++;console.log('PREVIEW_DRAG_PASSED',mobile?'touch':'mouse',region,difficulty,index+1);
    if(index+1<arr.length)await page.locator('#again').click();
   }
   // Next puzzle, score penalties, hint one-use, automatic placement,
   // zoom, cancel home, answer reveal, return home.
   await page.locator('#again').click();
   const state=newGame(arr[0].stage,seededRandom('deck:'+arr[0].seed)),m=nextMove(state);
   await card(page,'hand',m.id).click();await card(page,'world',m.a).click();
   const p=id=>state.stage.people.find(p=>p.id===id);
   const wrong=['parent','child','sibling'].find(r=>!relations(p(m.id),p(m.a)).includes(r));
   await page.locator('[data-relation="'+wrong+'"]').click();assert(await text(page,'penalty')==='+15s','Mistake penalty failed');
   await page.locator('#hint').click();assert(await text(page,'penalty')==='+25s'&&await page.locator('#hint').isDisabled(),'Hint penalty failed');
   await page.locator('#zoom').focus();await page.locator('#zoom').press('Home');assert(await page.locator('#zoom').inputValue()==='0.43','Zoom min failed');await page.locator('#zoom').press('End');assert(await page.locator('#zoom').inputValue()==='1','Zoom max failed');
   await page.locator('#auto').click();assert(await text(page,'progress')==='2/12'&&await text(page,'penalty')==='+60s','Auto placement penalty failed');
   page.once('dialog',d=>d.dismiss());await page.locator('#back').click();assert(await page.locator('#game').isVisible(),'Cancel home failed');
   page.once('dialog',d=>d.accept());await page.locator('#giveup').click();
   assert(await text(page,'progress')==='12/12'&&await text(page,'result')==='Answer revealed','Reveal failed');
   assert(await page.locator('#giveup').isDisabled(),'Completion controls not disabled');
   await page.locator('#back').click();assert(await page.locator('#home').isVisible(),'Home failed');
   assert(!errors.length,errors.join('; '));
   console.log('PREVIEW_CONTROLS_PASSED',mobile?'touch':'mouse',region,difficulty);
  }
  await page.close();
 }
 assert(total>0,'No preview boards tested');
 console.log('PREVIEW_FULL_GAME_COUNT',total);
}finally{await browser.close();server.close();}
