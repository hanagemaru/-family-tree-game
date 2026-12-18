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
try{
 let total=0;
 for(const viewport of [{width:390,height:844},{width:1280,height:800}]){
  const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  for(const [region,levels] of Object.entries(data.boards))for(const [difficulty,arr] of Object.entries(levels)){
   if(!arr.length)continue;
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.locator('#region').selectOption(region);
   await page.locator('[data-level="'+difficulty+'"]').click();
   await page.locator('#start').click();
   const sample=arr[0],state=newGame(sample.stage,seededRandom('deck:'+sample.seed));
   const person=id=>sample.stage.people.find(p=>p.id===id);
   const label=id=>person(id).name+(person(id).birthYear?', born '+person(id).birthYear:'');
   await page.locator('#world').getByRole('button',{name:label(state.placed[0]),exact:true}).click();
   await page.locator('#profileButton').click();
   await page.locator('#closeProfile').click();
   let steps=0;
   while(!state.complete&&steps++<12){
    let move;
    for(const id of state.hand){for(const a of state.placed){const rs=relations(person(id),person(a));if(rs.length){move={id,a,r:rs[0]};break;}}if(move)break;}
    if(!move)throw Error('Unplayable '+region+' '+difficulty);
    await page.locator('#hand').getByRole('button',{name:label(move.id),exact:true}).click();
    await page.locator('#world').getByRole('button',{name:label(move.a),exact:true}).click();
    await page.locator('[data-relation="'+move.r+'"]').click();
    if(!place(state,move.id,move.a,move.r).ok)throw Error('Native replay failed');
   }
   if(!state.complete||!(await page.locator('#complete').isVisible())||await page.locator('#progress').textContent()!=='12/12')throw Error('UI failed to complete '+region+' '+difficulty);
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))throw Error('Horizontal page overflow');
   if(errors.length)throw Error(errors.join('; '));
   total++;
   console.log('PREVIEW_SMOKE_PASSED',viewport.width,region,difficulty);
  }
  await page.close();
 }
 if(!total)throw Error('No preview boards tested');
}finally{await browser.close();server.close();}
