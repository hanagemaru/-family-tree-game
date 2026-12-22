import {newGame,place,relations,formatTime,CARD_W,CARD_H} from './src/core.js';
import {layoutFamily,buildDiagram,diagramSvg} from './src/diagram.js';
import {horseScore,useHorseHint} from './src/horse-score.js';
const $=id=>document.getElementById(id);
const modes={NA:'North America',Europe:'Europe',Oceania:'Australia & New Zealand'};
const levels={easy:'Easy',normal:'Normal',hard:'Hard'};
let boards={},profiles={},level='easy',state=null,activeRegion=null,activeLevel=null,selected=null,anchor=null,surrendered=false,active=false,last=performance.now(),cycle={};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lookup=id=>state.stage.people.find(p=>p.id===id);
const candidates=()=>boards[$('region').value]?.[level]||[];
function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
function availability(){
 const available=candidates().length;
 $('start').disabled=!available;
 $('start').textContent=available?'Start game':'Not available';
 $('availability').textContent=available?available+' validated test board'+(available===1?'':'s')+' available.':'No validated board for this selection.';
}
let drag=null;
const promptHand='Drag a card onto a horse on the board, or tap a card to select it.';
function chooseAnchor(id){
 anchor=id;status(selected?'How is '+lookup(selected).name+' related to '+lookup(id).name+'?':lookup(id).name+' selected.');render(false);
}
function targetAt(x,y){
 const board=$('board'),r=board.getBoundingClientRect();
 if(x<r.left||x>r.right||y<r.top||y>r.bottom)return null;
 return document.elementFromPoint(x,y)?.closest('#world .horse')||null;
}
function updateDrag(){
 if(!drag?.moving)return;
 const {x,y,ghost}=drag;
 ghost.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
 const b=$('board'),r=b.getBoundingClientRect();
 // Scroll the board while hovering at an edge, without moving the whole page.
 const edge=36, speed=10;
 if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom){
  if(x<r.left+edge)b.scrollLeft-=speed;else if(x>r.right-edge)b.scrollLeft+=speed;
  if(y<r.top+edge)b.scrollTop-=speed;else if(y>r.bottom-edge)b.scrollTop+=speed;
 }else if(y<24)window.scrollBy(0,-speed);else if(y>innerHeight-24)window.scrollBy(0,speed);
 const target=targetAt(x,y);
 if(target!==drag.target){drag.target?.classList.remove('drop-target');target?.classList.add('drop-target');drag.target=target;}
 drag.raf=requestAnimationFrame(updateDrag);
}
function finishDrag(cancel=false){
 if(!drag)return;
 const d=drag;drag=null;
 cancelAnimationFrame(d.raf);d.target?.classList.remove('drop-target');d.ghost?.remove();d.source.classList.remove('drag-source');
 if(d.source.hasPointerCapture(d.pointer))d.source.releasePointerCapture(d.pointer);
 if(!d.moving||cancel||!state||state.complete)return;
 const target=targetAt(d.x,d.y);
 if(!target){status('Drop the card onto a horse on the board.');return;}
 selected=d.id;chooseAnchor(target.dataset.horseId);
 $('relation').scrollIntoView({block:'nearest',inline:'nearest'});
}
function enableDrag(b,id){
 let consumed=false;
 b.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||drag||!state||state.complete)return;
  consumed=false;
  drag={id,source:b,pointer:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,moving:false,target:null};
  b.setPointerCapture(e.pointerId);
 });
 b.addEventListener('pointermove',e=>{
  if(drag?.source!==b||drag.pointer!==e.pointerId)return;
  drag.x=e.clientX;drag.y=e.clientY;
  if(!drag.moving&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>=7){
   drag.moving=true;consumed=true;
   const r=b.getBoundingClientRect(),g=b.cloneNode(true);
   g.classList.add('drag-ghost');g.removeAttribute('aria-label');g.setAttribute('aria-hidden','true');g.tabIndex=-1;
   g.style.width=r.width+'px';g.style.height=r.height+'px';
   document.body.append(g);drag.ghost=g;b.classList.add('drag-source');updateDrag();
  }
 });
 b.addEventListener('pointerup',e=>{if(drag?.source===b&&drag.pointer===e.pointerId){drag.x=e.clientX;drag.y=e.clientY;finishDrag();}});
 b.addEventListener('pointercancel',e=>{if(drag?.source===b&&drag.pointer===e.pointerId)finishDrag(true);});
 b.addEventListener('lostpointercapture',()=>{if(drag?.source===b)finishDrag(true);});
 b.addEventListener('click',e=>{if(consumed&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation();consumed=false;}},true);
 b.addEventListener('contextmenu',e=>e.preventDefault());
}
function card(p,pressed,where){
 const b=document.createElement('button');b.className='horse';b.type='button';b.dataset.horseId=p.id;b.setAttribute('aria-pressed',String(pressed));b.setAttribute('aria-label',p.name+(p.birthYear?', born '+p.birthYear:''));
 const icon=document.createElement('span');icon.className='mark';icon.textContent='♞';icon.setAttribute('aria-hidden','true');
 const name=document.createElement('span');name.textContent=p.name;
 const year=document.createElement('span');year.className='year';year.textContent=p.birthYear||'';
 b.append(icon,name,year);
 if(where==='hand'){enableDrag(b,p.id);b.addEventListener('click',()=>{selected=selected===p.id?null:p.id;anchor=null;status(selected?'Choose a horse on the board.':promptHand);render(false);});}
 else b.addEventListener('click',()=>chooseAnchor(p.id));
 return b;
}
function render(center=true){
 if(!state)return;
 if(drag)finishDrag(true);
 if(center)state.positions=layoutFamily(state);
 const ps=Object.values(state.positions);
 const minX=Math.min(...ps.map(p=>p.x))-CARD_W/2-25,minY=Math.min(...ps.map(p=>p.y))-CARD_H/2-25;
 const width=Math.max(...ps.map(p=>p.x))+CARD_W/2+25-minX,height=Math.max(...ps.map(p=>p.y))+CARD_H/2+25-minY;
 const scale=Number($('zoom').value);
 const board=$('board'),world=$('world'),canvas=$('canvas');
 const left=Math.max(0,(board.clientWidth-width*scale)/2),top=Math.max(0,(board.clientHeight-height*scale)/2);
 canvas.style.width=Math.max(board.clientWidth,Math.ceil(width*scale))+'px';canvas.style.height=Math.max(board.clientHeight,Math.ceil(height*scale))+'px';
 world.style.width=width+'px';world.style.height=height+'px';world.style.left=left+'px';world.style.top=top+'px';world.style.transform='scale('+scale+')';
 world.innerHTML='<svg viewBox="'+[minX,minY,width,height].join(' ')+'" width="'+width+'" height="'+height+'" aria-hidden="true">'+diagramSvg(buildDiagram(state),{scale})+'</svg>';
 for(const id of state.placed){const pos=state.positions[id],b=card(lookup(id),anchor===id,'board');b.style.left=(pos.x-minX-CARD_W/2)+'px';b.style.top=(pos.y-minY-CARD_H/2)+'px';world.append(b);}
 if(center){board.scrollLeft=Math.max(0,(canvas.clientWidth-board.clientWidth)/2);board.scrollTop=Math.max(0,(canvas.clientHeight-board.clientHeight)/2);}
 const hand=$('hand');hand.replaceChildren(...state.hand.map(id=>card(lookup(id),selected===id,'hand')));
 $('bar').replaceChildren(...state.stage.people.map((_,i)=>{const el=document.createElement('i');if(i<state.placed.length)el.className='done';return el;}));
 $('progress').textContent=state.placed.length+'/'+state.stage.people.length;
 $('relation').hidden=!(selected&&anchor&&!state.complete);
 $('profileButton').hidden=!(anchor&&!selected);
 $('relationCaption').textContent=selected&&anchor?lookup(selected).name+' is the … of '+lookup(anchor).name:'';
 $('hint').disabled=!selected||state.complete||!!state.hints[selected];
 $('auto').disabled=state.complete||!selected;
 $('giveup').disabled=state.complete;
 updateClock();
 if(state.complete){active=false;$('complete').hidden=false;$('result').textContent=surrendered?'Answer revealed':'Puzzle complete!';$('resultScore').textContent=surrendered?'This run is not scored.':'Adjusted time '+formatTime(horseScore(state).totalMs);}
}
function step(){
 const now=performance.now();
 if(active&&!document.hidden&&!$('profile').open&&state&&!state.complete)state.elapsed+=Math.max(0,now-last);
 last=now;
}
function updateClock(){
 if(!state)return;
 const s=horseScore(state);$('time').textContent=formatTime(s.timeMs);$('penalty').textContent='+'+Math.floor(s.penaltyMs/1000)+'s';
}
setInterval(()=>{step();updateClock();},200);
document.addEventListener('visibilitychange',()=>{last=performance.now();});
const seedRandom=seed=>{let h=2166136261;for(const c of String(seed)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return()=>{h=(h+0x6D2B79F5)|0;let t=Math.imul(h^(h>>>15),1|h);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};};
function start(){
 const list=candidates();if(!list.length)return;
 activeRegion=$('region').value;activeLevel=level;
 const key=activeRegion+'/'+activeLevel,i=(cycle[key]||0)%list.length;cycle[key]=i+1;
 const sample=list[i];state=newGame(sample.stage,seedRandom('deck:'+sample.seed));
 selected=anchor=null;surrendered=false;active=true;last=performance.now();
 $('home').hidden=true;$('game').hidden=false;$('complete').hidden=true;$('mode').textContent=modes[activeRegion]+' · '+levels[activeLevel];status(promptHand);render();
}
function move(relation,auto=false){
 if(!selected||!anchor||!state)return;
 step();const result=place(state,selected,anchor,relation,{auto});
 if(!result.ok){status('That relationship is incorrect. +15 seconds.',true);render(false);return;}
 selected=anchor=null;status(state.complete?'All horses placed.':'Correct! Choose the next horse.');render();revealBoardCard(state.placed.at(-1));
}
function revealBoardCard(id){
 const card=[...$('world').querySelectorAll('.horse')].find(b=>b.dataset.horseId===id);
 if(!card)return;
 const b=$('board'),r=b.getBoundingClientRect(),c=card.getBoundingClientRect(),pad=8;
 if(c.left<r.left+pad)b.scrollLeft+=c.left-r.left-pad;
 else if(c.right>r.right-pad)b.scrollLeft+=c.right-r.right+pad;
 if(c.top<r.top+pad)b.scrollTop+=c.top-r.top-pad;
 else if(c.bottom>r.bottom-pad)b.scrollTop+=c.bottom-r.bottom+pad;
}
function resolveMove(id){
 for(const a of state.placed){const possible=relations(lookup(id),lookup(a));if(possible.length)return {id,anchor:a,relation:possible[0]};}
 return null;
}
$('home').addEventListener('click',e=>{const b=e.target.closest('[data-level]');if(!b)return;level=b.dataset.level;for(const el of document.querySelectorAll('[data-level]'))el.setAttribute('aria-pressed',String(el===b));availability();});
$('region').addEventListener('change',availability);$('start').onclick=start;$('again').onclick=start;
$('back').onclick=()=>{if(!state.complete&&!confirm('Leave this puzzle? Your current research run will not be saved.'))return;finishDrag(true);active=false;state=null;$('game').hidden=true;$('home').hidden=false;};
$('zoom').oninput=()=>{const b=$('board'),c=$('canvas'),x=(b.scrollLeft+b.clientWidth/2)/c.clientWidth,y=(b.scrollTop+b.clientHeight/2)/c.clientHeight;render(false);b.scrollLeft=x*c.clientWidth-b.clientWidth/2;b.scrollTop=y*c.clientHeight-b.clientHeight/2;if(anchor)revealBoardCard(anchor);};
$('relation').addEventListener('click',e=>{const b=e.target.closest('[data-relation]');if(b)move(b.dataset.relation);});
$('hint').onclick=()=>{if(!selected)return;const m=resolveMove(selected);if(!m){status('This horse cannot be placed yet. Choose another.');return;}if(useHorseHint(state,selected)){anchor=m.anchor;status('Hint: relate '+lookup(selected).name+' to '+lookup(anchor).name+'. +10 seconds');render(false);revealBoardCard(anchor);}};
$('auto').onclick=()=>{if(!selected)return;const m=resolveMove(selected);if(!m){status('This horse cannot be placed yet. Choose another.');return;}anchor=m.anchor;move(m.relation,true);};
$('giveup').onclick=()=>{if(!confirm('Reveal the completed pedigree? This run will not count.'))return;surrendered=true;active=false;let guard=0;while(!state.complete&&guard++<12){const m=state.hand.map(resolveMove).find(Boolean);if(!m)break;place(state,m.id,m.anchor,m.relation,{auto:true});}selected=anchor=null;status(state.complete?'Answer revealed.':'Some cards could not be placed.',!state.complete);render();};
$('profileButton').onclick=()=>{
 if(!anchor||selected)return;
 const horse=lookup(anchor),p=profiles[anchor]||{};
 const record=p.raceRecord;const wins=Array.isArray(p.majorWins)?p.majorWins.slice(0,5):[];
 const source=typeof p.articleSource==='string'&&p.articleSource.startsWith('https://en.wikipedia.org/wiki/')?p.articleSource:null;
 $('profileContent').innerHTML='<h2>'+esc(horse.name)+'</h2><p>'+esc(horse.birthYear||'')+'</p>'+(record?'<p><strong>Race record:</strong> '+esc(record.starts)+' starts, '+esc(record.wins)+' wins</p>':'')+(wins.length?'<p><strong>Selected wins</strong></p><ul>'+wins.map(w=>'<li>'+esc(w.race)+(w.year?' ('+esc(w.year)+')':'')+'</li>').join('')+'</ul>':'')+(source?'<p><a href="'+esc(source)+'" rel="noopener" target="_blank">Source article</a></p>':'')+'<p style="font-size:12px">Automatically extracted research data; not final verified profile.</p>';
 step();$('profile').showModal();last=performance.now();
};
$('closeProfile').onclick=()=>$('profile').close();$('profile').addEventListener('close',()=>{last=performance.now();});
window.addEventListener('resize',()=>{if(state)render(false);});
try{
 const r=await fetch('./boards.json',{cache:'no-store'});if(!r.ok)throw Error('Board data unavailable');const d=await r.json();boards=d.boards;profiles=d.profiles;availability();
}catch(e){$('start').textContent='Unavailable';$('availability').textContent='No validated research data could be loaded.';}

