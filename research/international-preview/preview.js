// Native Japanese gameplay adapter; source main 270cbcbcd48bbe7c37febc72fe91783e0cba64f0.
import {newGame,place,pack,restore,formatTime,fitCamera} from './src/core.js';
import {layoutFamily,buildDiagram,diagramSvg} from './src/diagram.js';
import {dragHotspot,screenNodes,pickDropCard,exactDropTarget,ambiguousNearbyDrop} from './src/interaction.js';
import {findCorrectPlacement,futureHorseConnection,completedAnswer} from './src/game-assistance.js';
import {horseScore,useHorseHint} from './src/horse-score.js';
import {pinchCamera} from './src/pinch-camera.js';
import {createTracker} from './src/gameplay-analytics.js';
import {encodeCard,shareText,shareUrl,xIntent} from './src/international-share.js';
const tracker=createTracker();
const consentKey='horse-pedigree-international:analytics-consent:v1';
let consent=null;
try{consent=localStorage.getItem(consentKey);}catch{}
const analyticsControl=new URLSearchParams(location.search).get('analytics');
if(analyticsControl==='off'||analyticsControl==='on'){
 consent=analyticsControl==='on'?'allow':'decline';
 try{localStorage.setItem(consentKey,consent);}catch{}
 tracker.visit(); // existing shared opt-out/opt-in handling; off sends nothing
}
const analytics={visit(){if(consent==='allow')tracker.visit();},play(...args){if(consent==='allow')tracker.play(...args);},complete(...args){if(consent==='allow')tracker.complete(...args);}};
analytics.visit();
const $=id=>document.getElementById(id);
const modes={NA:'North America',Europe:'Europe',Oceania:'Australia & New Zealand'},levels={easy:'Easy',normal:'Normal',hard:'Hard'};
const placementLabels={parent:{arrow:'↑',label:'Parent',detail:'Sire or dam'},child:{arrow:'↓',label:'Offspring',detail:'Son or daughter'},sibling:{arrow:'↔',label:'Sibling',detail:'Shared parent'}};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storageKey='family-tree-game:international-native-preview:v1';
let records={sessions:{},best:{},next:{},current:{},region:'NA',difficulty:'easy'};
try{const r=JSON.parse(localStorage.getItem(storageKey));if(r&&typeof r==='object')records={...records,...r};}catch{}
let region=modes[records.region]?records.region:'NA',selectedDifficulty=levels[records.difficulty]?records.difficulty:'easy';
let boards={},horseProfiles={},horsePhotos={},ready=false,loadError=false,storageWarned=false;
let state=null,selected=null,camera={x:0,y:0,scale:1},targetAnchor=null,hoverAnchor=null,drag=null,pan=null,frame=null,lastTick=performance.now(),lastSaved=0,diagram=null,lineFocus=null,lastLineDiagram=null,lastLineScale=null,lastLineFocus=null,dialogKind='info',pinch=null,pinchFrame=0,clearReveal=null;
const board=$('board'),modal=$('modal'),pointers=new Map();
const person=id=>state.stage.people.find(p=>p.id===id);
const isHorseStage=()=>true,isRandomHorseStage=()=>true,rankedHorseStage=()=>true,directGiveUp=true;
const horseSex=()=>null,horseSexLabel=sex=>({male:'M',female:'F',gelding:'G'}[sex]||'?'),horseSexFull=sex=>({male:'Male',female:'Female',gelding:'Gelding'}[sex]||'Unknown');
const sexTone=id=>({male:'sex-male',female:'sex-female',gelding:'sex-gelding'}[person(id).sex]||'sex-unknown'),coatTone=()=>'';
const hintCount=()=>Object.values(state.hints).filter(n=>n>=1).length;
const key=()=>region+'/'+selectedDifficulty,available=()=>boards[region]?.[selectedDifficulty]||[];
const bestKeyForStage=()=>key(),randomDescriptorForStage=()=>({difficulty:selectedDifficulty});
const seedRandom=seed=>{let h=2166136261;for(const c of String(seed)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return()=>{h=(h+0x6D2B79F5)|0;let t=Math.imul(h^(h>>>15),1|h);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};};
const newStageGame=stage=>newGame(stage,seedRandom('deck:'+stage.seed));
function persist(){try{if(state)records.sessions[state.stage.id]=pack(state);records.region=region;records.difficulty=selectedDifficulty;localStorage.setItem(storageKey,JSON.stringify(records));}catch{if(!storageWarned&&state){storageWarned=true;say('Progress cannot be saved on this browser.',true);}}}
function savedGame(stage){try{return restore(records.sessions[stage.id],stage);}catch{return null;}}
function say(message,error=false){const box=$('status');box.textContent=message;box.classList.toggle('error',error);box.classList.remove('flash');void box.offsetWidth;if(message)box.classList.add('flash');}
function renderHome(){
 const best=records.best[key()],current=available().find(x=>x.stage.id===records.current[key()]),saved=current&&savedGame(current.stage),resume=saved&&!saved.complete;
 $('stage-list').innerHTML='<div class="home-start-panel"><label class="home-picker-label" for="region">Racing region</label><select id="region" class="regional-picker">'+Object.entries(modes).map(([id,label])=>'<option value="'+id+'" '+(region===id?'selected':'')+'>'+label+'</option>').join('')+'</select><div class="difficulty-picker" role="group" aria-label="Difficulty">'+Object.entries(levels).map(([id,label])=>'<button type="button" class="difficulty-option '+(selectedDifficulty===id?'active':'')+'" data-random-level="'+id+'" aria-pressed="'+(selectedDifficulty===id)+'">'+label+'</button>').join('')+'</div><div class="home-best-row"><span>Personal best</span><strong>'+(best?formatTime(best.totalMs):'')+'</strong></div><div class="home-play-actions"><button class="home-primary-button" data-random-start '+(ready&&available().length?'':'disabled')+'>New game</button><button class="home-resume-button" data-resume-start '+(resume?'':'disabled')+'>Continue</button></div><p class="international-note">'+(loadError?'Could not load data. Reload to retry.':ready?available().length+' puzzles · 12 horses each · Beta':'Loading puzzles…')+'</p><button class="text-button international-help" data-home-help>How to play</button></div>';
}
function startRandomHorse(){
 const list=available();if(!list.length)return;
 const previous=records.current[key()];if(previous)delete records.sessions[previous];
 const index=(records.next[key()]||0)%list.length;records.next[key()]=index+1;
 const stage=list[index].stage;records.current[key()]=stage.id;
 // Avoid re-saving a discarded run when start persists the previous state.
 state=null;start(stage,true);
}
function help(){openDialog('<h2>How to play</h2><ol><li>Drag a horse onto a related horse, or tap both cards.</li><li>Choose Parent, Offspring or Sibling.</li><li>Swipe to pan; pinch or use +/− to zoom. Fit shows all horses.</li><li>Card colors: M (male, blue), F (female, pink), G (gelding, teal).</li></ol><p>Hint +10s. Mistake +15s. Give up shows the answer without saving a score.</p>');}
function showSources(){
 const entries=(state?.placed||[]).map(id=>{const url=horseProfiles[id]?.articleSource;return typeof url==='string'&&url.startsWith('https://en.wikipedia.org/wiki/')?'<li><a href="'+escape(url)+'" target="_blank" rel="noopener">'+escape(person(id).name)+'</a></li>':'';}).join('');
 openDialog('<h2>Sources</h2><p>Research data from Wikidata (CC0) and English Wikipedia. Photos are not included; illustrations are not individual portraits. Names, pedigrees and racing facts are research data.</p><ul><li><a href="https://www.wikidata.org/" target="_blank" rel="noopener">Wikidata</a></li><li><a href="https://en.wikipedia.org/" target="_blank" rel="noopener">English Wikipedia</a></li></ul>'+(entries?'<h3>Placed horses</h3><ul>'+entries+'</ul>':''));
}
$('help-button').onclick=help;$('sources-button').onclick=showSources;
$('home-menu-button').onclick=()=>openDialog('<h2>Menu</h2><div class="menu-list">'+sheetBtn('help','How to play','secondary')+sheetBtn('sources','Sources','secondary')+'</div>');
$('stage-list').addEventListener('change',e=>{if(e.target.id==='region'){region=e.target.value;persist();renderHome();}});
$('stage-list').addEventListener('click',e=>{
 if(e.target.closest('[data-home-help]'))return help();
 const l=e.target.closest('[data-random-level]');if(l){selectedDifficulty=l.dataset.randomLevel;persist();renderHome();return;}
 const current=available().find(x=>x.stage.id===records.current[key()]),saved=current&&savedGame(current.stage);
 if(e.target.closest('[data-resume-start]')&&saved&&!saved.complete)start(current.stage);
 if(e.target.closest('[data-random-start]')){if(saved&&!saved.complete)confirmSheet('Start a new puzzle?','Current progress will be replaced.','new','New game');else startRandomHorse();}
});
function confirmAnswer(){if(state&&!state.complete)confirmSheet('Give up?','Show the completed pedigree. This run will not count.','give-up','Give up','danger');}
$('give-up-button').onclick=()=>{if(!drag?.active)confirmAnswer();};
function menu(){if(!state)return goHome();const row=(action,label)=>'<button type="button" class="menu-row" data-action="'+action+'"><span>'+label+'</span></button>';openDialog('<h2 class="visually-hidden">Menu</h2><div class="unified-menu game-menu"><div class="menu-list">'+(state.complete&&!state.gaveUp?row('result','Results'):'')+row('home',state.complete?'Home':'Save & return home')+row('random-retry-confirm',state.complete?'Next puzzle':'Different puzzle')+row('help','How to play')+row('sources','Sources')+'</div></div>','Back to game','menu-sheet');}
$('menu-button').onclick=menu;$('home-button').onclick=()=>state?menu():goHome();
function handleAction(action){
 if(action==='close')closeDialog();if(action==='home')goHome();if(action==='share-result')shareResult();
 if(action==='new'){closeDialog();startRandomHorse();}
 if(action==='random-retry-confirm'){if(state.complete){closeDialog();startRandomHorse();}else confirmSheet('Start a different puzzle?','This puzzle will end.','new','New game');}
 if(action==='give-up')showAnswer();if(action==='result')results();if(action==='help')help();if(action==='sources')showSources();
}
modal.addEventListener('click',e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action)handleAction(action);});
$('hand').addEventListener('click',e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action)handleAction(action);});
function showPlacedHorseProfile(id){
 if(!state?.placed.includes(id)||selected)return;
 const horse=person(id),p=horseProfiles[id]||{},r=p.raceRecord;
 const wins=Array.isArray(p.majorWins)?p.majorWins.filter(w=>typeof w?.race==='string').slice(0,5):[];
 const valid=r&&Number.isInteger(r.starts)&&Number.isInteger(r.wins)&&r.starts>=r.wins&&r.wins>=0;
 const source=typeof p.articleSource==='string'&&p.articleSource.startsWith('https://en.wikipedia.org/wiki/')?'<p><a href="'+escape(p.articleSource)+'" target="_blank" rel="noopener">Source article</a></p>':'';
 openDialog('<section class="horse-profile"><div class="horse-profile-heading"><h2>'+escape(horse.name)+'</h2><p class="horse-profile-meta">'+escape([horse.birthYear,horseSexFull(horse.sex)].filter(Boolean).join(' · '))+'</p></div>'+(valid?'<p class="horse-profile-record">Race record <strong>'+r.starts+' starts · '+r.wins+' wins</strong></p>':'')+(wins.length?'<section class="horse-profile-achievements"><h3>Selected wins</h3><ul>'+wins.map(w=>'<li>'+escape(w.race)+(w.year?' ('+escape(w.year)+')':'')+'</li>').join('')+'</ul></section>':'')+source+'<p class="horse-profile-empty">Research data; individual records may be incomplete.</p></section>','Close','horse-profile');
}
function horsePlacementHint(state,id){const m=findCorrectPlacement(state,id);if(m)return 'Connects to '+person(m.anchorId).name+' on the board.';const p=futureHorseConnection(state,id);return p?'Not directly placeable yet. Look for '+person(p.first.id).name+' (not placed).':'No hint available.';}
function results(){
 cancelClearReveal();fit();if(state.gaveUp)return;const s=horseScore(state),best=records.best[key()];
 openDialog('<h2 class="visually-hidden">Pedigree complete</h2><div class="result-hero"><span class="result-clear">CLEAR</span><span class="result-label">'+escape(modes[region]+' · '+levels[selectedDifficulty])+'</span><b class="result-time">'+formatTime(s.totalMs)+'</b><div class="result-best-row"><span>Personal best</span><b>'+formatTime(best?.totalMs??s.totalMs)+'</b></div><div class="result-counts"><span>Hints '+s.hints+'</span><span>Mistakes '+s.errors+'</span></div></div><div class="sheet-actions result-actions">'+sheetBtn('random-retry-confirm','Next puzzle')+sheetBtn('share-result','Share on X','secondary')+sheetBtn('close','View pedigree','secondary')+'</div><div class="sheet-links"><button data-action="home">Home</button></div>','','result');
}
$('game-screen').classList.add('direct-give-up-mode');
function shareResult(){
 if(!state?.complete||state.gaveUp)return;
 const token=encodeCard(region,selectedDifficulty,horseScore(state));if(!token)return;
 const url=shareUrl(token),intent=xIntent(shareText(token),url);
 openDialog('<h2>Share your result</h2><img class="share-preview" src="'+escape(url+'.png')+'" alt="Result card" width="1200" height="630"><p class="share-preview-text">'+escape(shareText(token)).replace(/\n/g,'<br>')+'</p><div class="sheet-actions"><a class="sheet-btn primary" href="'+escape(intent)+'" target="_blank" rel="noopener noreferrer">Post on X</a>'+sheetBtn('result','Back to result','secondary')+'</div>','Close','menu-sheet');
}
function cancelClearReveal(){clearReveal=null;$('game-screen').classList.remove('clear-celebrating');$('clear-banner').hidden=true;$('clear-glow').hidden=true;}
function openDialog(html,closeLabel='Close',kind='info'){cancelClearReveal();dialogKind=kind;modal.classList.toggle('placement-dialog',kind==='relation'||kind==='anchor');modal.classList.toggle('horse-profile-dialog',kind==='horse-profile');modal.classList.toggle('menu-sheet',!['relation','anchor','horse-profile'].includes(kind));modal.classList.toggle('confirm-sheet',kind==='confirm');modal.classList.toggle('result-sheet',kind==='result');$('modal-content').innerHTML=html;const heading=$('modal-content').querySelector('h2');if(heading)heading.id='dialog-title';$('modal-close').textContent=closeLabel;if(!modal.open)modal.showModal();const first=$('modal-content').querySelector('button'),sheet=!['relation','anchor','horse-profile'].includes(kind);if(first&&!sheet)first.focus({preventScroll:true});else modal.focus({preventScroll:true});lastTick=performance.now();}
function closeDialog(){if(modal.open)modal.close();lastTick=performance.now();}
const sheetBtn=(action,label,kind='primary')=>`<button type="button" class="sheet-btn ${kind}" data-action="${action}">${label}</button>`;
function confirmSheet(title,body,action,label,kind='primary'){openDialog(`<h2>${title}</h2>${body?`<p>${body}</p>`:''}<div class="sheet-actions">${sheetBtn('close','Cancel','secondary')}${sheetBtn(action,label,kind)}</div>`,'','confirm');}
const friendlyError=error=>{const m=String(error?.message||'');return /fetch|network|load failed|abort/i.test(m)||!m?'Could not connect. Try again.':m;};
modal.addEventListener('close',()=>{modal.classList.remove('horse-profile-dialog');lastTick=performance.now();if(state)renderCaption();});
$('modal-close').addEventListener('click',closeDialog);
// The horse profile is read-only: tapping anywhere, including its contents, closes it.
// Other dialogs retain their own controls; only the relation picker closes on the backdrop.
modal.addEventListener('click',event=>{
 if(!modal.open)return;
 if(dialogKind==='horse-profile'&&!event.target.closest('a')){closeDialog();return;}
 if(event.target!==modal)return;
 const bounds=modal.getBoundingClientRect();
 const outside=event.clientX<bounds.left||event.clientX>bounds.right||
  event.clientY<bounds.top||event.clientY>bounds.bottom;
 if(outside)closeDialog();
});

function start(stage,fresh=false,view=false){
 cancelClearReveal();persist();const loaded=!fresh&&savedGame(stage);state=loaded||newStageGame(stage);if(state.complete&&!fresh&&!view)state=newStageGame(stage);
 records.playingStageId=stage.id;try{if(globalThis.history?.pushState&&(!history.state?.play||pendingBack))history.pushState({play:1},'');}catch{}
 selected=null;targetAnchor=null;lineFocus=null;state.positions=layoutFamily(state,{minimizeCrossings:true});
 $('game-screen').classList.remove('inspect-mode');board.classList.remove('expanded');$('board-expand').textContent='Expand';$('board-expand').setAttribute('aria-pressed','false');$('home-screen').hidden=true;$('game-screen').hidden=false;document.body.classList.add('playing');$('stage-category').textContent=stage.category;$('stage-title').textContent=stage.title;hoverAnchor=null;
 document.body.dataset.stage=stage.id;render();fit(false);previousWidth=board.clientWidth;previousHeight=board.clientHeight;lastTick=performance.now();say('');persist();window.scrollTo({top:0,behavior:'instant'});
 if(!state.complete)analytics.play(selectedDifficulty,{resumed:!!loaded});
 if(view&&state.complete)results();
}
let pendingBack=false;
function goHome(fromPop=false){cancelClearReveal();$('give-up-button').hidden=true;delete records.playingStageId;if(!fromPop)try{if(globalThis.history?.state?.play){pendingBack=true;history.back();}}catch{}persist();cancelDrag();finishPinch();pointers.clear();pan=null;state=null;selected=null;clearTargets();$('game-screen').hidden=true;$('home-screen').hidden=false;document.body.classList.remove('playing');renderHome();closeDialog();}

function render(){renderBoard();renderHand();renderStats();renderHint();}
function renderStats(){
 $('give-up-button').hidden=!directGiveUp||state.complete;
 $('placed-count').textContent=state.placed.length;$('total-count').textContent=` / ${state.stage.people.length}`;
 const placed=state.placed.length,total=state.stage.people.length,segments=$('progress-segments');
 if(segments.dataset.total!==String(total)){
  segments.innerHTML=Array.from({length:total},()=>'<span class="progress-segment"></span>').join('');
  segments.setAttribute('data-total',String(total));
 }
 for(const [i,segment] of [...segments.children].entries())segment.classList.toggle('filled',i<placed);
 $('game-progress').setAttribute('aria-valuenow',String(placed));$('game-progress').setAttribute('aria-valuemax',String(total));
 const score=horseScore(state);
 $('timer').textContent=formatTime(state.elapsed);
 $('score-timer').textContent=formatTime(score.totalMs);
 $('penalty-count').textContent=`+${score.penaltyMs/1000}s`;$('penalty-count').parentElement.hidden=!score.penaltyMs;
 $('mistake-count').textContent=state.mistakes;$('hint-count').textContent=hintCount();
 renderCaption();
 renderSelection();
}
function positionHintButton(){
 const button=$('hint-button'),section=$('hand-section');
 if(!selected||button.hidden)return;
 const card=[...$('hand').querySelectorAll('[data-card]')].find(node=>node.dataset.card===selected);
 if(!card)return;
 const surface=section.getBoundingClientRect(),rect=card.getBoundingClientRect();
 // Position it near the selected card, but never clip the 90px touch target
 // against the left or right edge of a narrow viewport.
 if(surface.width&&rect.width){
  const buttonWidth=Math.ceil(button.offsetWidth)||116;
  const x=Math.max(5,Math.min(surface.width-buttonWidth-5,rect.right-surface.left-buttonWidth*.53));
  const y=rect.top-surface.top-31;
  button.style.left=`${Math.round(x)}px`;
  button.style.top=`${Math.round(y)}px`;
  const clue=$('hint-box'),width=Math.min(surface.width-28,320);
  const center=rect.left+rect.width/2-surface.left;
  clue.style.left=`${Math.round(Math.max(14,Math.min(surface.width-width-14,center-width/2)))}px`;
 }
}
function renderSelection(){
 const hint=$('hint-button');
 const level=selected?(state.hints[selected]||0):0;
 const isRanked=rankedHorseStage(state.stage);
 hint.hidden=!selected||state.complete||level>=(isRanked?1:2)||!!drag?.active;
 hint.querySelector('span').textContent=isRanked?'Hint +10s':level===1?'Hint 2':'Hint';
 positionHintButton();
}
function renderBoard(newId){
 $('nodes').innerHTML=state.placed.map(id=>{const p=person(id),position=state.positions[id];return `<button class="person-node table-card ${isHorseStage(state.stage)?'horse':''} ${sexTone(id)} ${coatTone(id)} ${id===state.stage.anchor?'anchor':''} ${id===newId?'new-card':''}" data-node="${id}" aria-pressed="false" style="left:${position.x}px;top:${position.y}px" aria-label="${escape(p.name)}${id===state.stage.anchor?', starting card':''}">${cardFace(id)}</button>`;}).join('');
 diagram=buildDiagram(state);renderLines();
 updateTransform();
}
function renderLines(){if(!diagram||(diagram===lastLineDiagram&&camera.scale===lastLineScale&&lineFocus===lastLineFocus))return;$('edges').innerHTML=diagramSvg(diagram,{scale:camera.scale,focus:lineFocus});lastLineDiagram=diagram;lastLineScale=camera.scale;lastLineFocus=lineFocus;}
function focusLines(id){lineFocus=lineFocus===id?null:id;renderLines();for(const node of $('nodes').querySelectorAll('[data-node]')){node.classList.toggle('line-focused',node.dataset.node===lineFocus);node.setAttribute('aria-pressed',String(node.dataset.node===lineFocus));}say(lineFocus?`Highlighted relationships to ${person(lineFocus).name}.`:'Highlight cleared.');}
function cardFace(id){
 const p=person(id),horse=isHorseStage(state.stage);
 const sex=horse?horseSexLabel(p.sex||horseSex(id)):null;
 const sexMarkup=horse?`<span class="card-sex" aria-label="Sex: ${horseSexFull(p.sex)}" title="${horseSexFull(p.sex)}">${sex}</span>`:'';
 const art=horse?'<path d="M34 115C34 91 45 70 61 57L47 50L55 21L67 32L83 19L85 43C103 50 115 68 103 81L86 71L72 85L82 115Z"/><path d="M39 109C22 86 31 62 43 51L48 65L43 90Z" opacity=".5"/>':'<path d="M38 65L22 45L37 49L42 31L54 38L65 22L76 38L88 31L93 49L108 45L92 65Z"/><path d="M47 66H84L79 91L66 102L52 91Z"/><path d="M26 121L35 100L50 94L65 108L81 94L99 101L108 121Z"/><path d="M59 42L65 34L71 42L65 53Z" fill="#f0d69a"/>';
 const photo=horse&&horsePhotos[id];
 const image=/^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(photo?.photoUrl||'')?`<img class="horse-photo" loading="lazy" decoding="async" src="${escape(photo.photoUrl)}" alt="">`:'';
 const birthYear=horse&&Number.isInteger(p.birthYear)?`<span class="card-birth-year" aria-label="${p.birthYear} born">${p.birthYear}</span>`:'';
 return `${sexMarkup}<span class="card-art" aria-hidden="true"><span class="card-track-lines"></span><svg viewBox="0 0 130 135">${art}</svg>${image}${birthYear}</span><span class="card-name">${escape(p.name)}</span>`;
}
function renderHand(){
 $('hand').innerHTML=state.hand.map((id,index)=>`<button class="hand-card ${isHorseStage(state.stage)?'horse':''} ${sexTone(id)} ${coatTone(id)} ${id===selected?'selected':''}" style="--slot:${index};--tint:${(state.stage.people.findIndex(p=>p.id===id)*19)%70}deg" data-card="${id}" aria-pressed="${id===selected}" aria-label="${escape(person(id).name)}. Drag, or select then tap a placed card">${cardFace(id)}</button>`).join('');
 if(state.complete)$('hand').innerHTML=`<div class="complete-actions">${state.gaveUp?'<span class="complete-label">Answer</span>':`<span class="complete-label">${formatTime(horseScore(state).totalMs)}</span>`}${state.gaveUp?sheetBtn('home','Home','secondary'):sheetBtn('result','Results','secondary')}${sheetBtn('random-retry-confirm','Next puzzle','primary')}</div>`;
 positionHintButton();
}
function animateDraw(beforeHand){
 const dealt=state.hand.find(id=>!beforeHand.includes(id));if(!dealt)return;
 const card=$('hand').querySelector(`[data-card="${dealt}"]`),pile=$('placed-count');
 if(!card||typeof card.animate!=='function'||!pile?.getBoundingClientRect)return;
 const start=pile.getBoundingClientRect(),end=card.getBoundingClientRect();
 const dx=start.left+start.width/2-end.left-end.width/2,dy=start.top+start.height/2-end.top-end.height/2;
 const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
 if(!reduce)card.animate([{transform:`translate(${dx}px,${dy}px) scale(.6) rotate(-12deg)`,opacity:.15},{transform:'translate(0,0) scale(1) rotate(0deg)',opacity:1}],{duration:420,easing:'cubic-bezier(.16,.8,.22,1)'});
}
function selectCard(id){
 selected=id;lineFocus=null;renderLines();
 for(const node of $('nodes').querySelectorAll('[data-node]')){
  node.classList.remove('line-focused');node.setAttribute('aria-pressed','false');
 }
 clearTargets();
 for(const button of $('hand').querySelectorAll('[data-card]')){
  const active=button.dataset.card===id;
  button.classList.toggle('selected',active);
  button.setAttribute('aria-pressed',String(active));
 }
 renderHint();renderStats();say('');
}
function clearSelection(){
 if(!selected)return;
 selected=null;lineFocus=null;clearTargets();
 renderLines();
 for(const node of $('nodes').querySelectorAll('[data-node]')){
  node.classList.remove('line-focused');node.setAttribute('aria-pressed','false');
 }
 for(const button of $('hand').querySelectorAll('[data-card]')){
  button.classList.remove('selected');
  button.setAttribute('aria-pressed','false');
 }
 renderHint();renderStats();say('');
}
function renderHint(){
 const box=$('hint-box');box.hidden=true;if(!selected)return;
 const level=state.hints[selected]||0;if(!level)return;
 const generated=isRandomHorseStage(state.stage);
 const clue=generated?horsePlacementHint(state,selected,level):person(selected).clues[level-1];
 box.hidden=!!drag?.active;
 box.innerHTML=`<strong>${escape(person(selected).name)}</strong> <small>Hint ${level} / ${rankedHorseStage(state.stage)?1:2}</small><br>${escape(clue)}`;
}
function revealHint(){
 if(!selected){say('Select a card for a hint.');return;}

 if(rankedHorseStage(state.stage)){if(!useHorseHint(state,selected))return;}
 else state.hints[selected]=Math.min(2,(state.hints[selected]||0)+1);
 renderHint();renderStats();persist();
}
$('hint-button').addEventListener('click',revealHint);
function completeGame(){
 analytics.complete('clear');
 const score=horseScore(state);
 const difficulty=randomDescriptorForStage(state.stage)?.difficulty;
 const key=bestKeyForStage(state.stage,difficulty);
 const existing=records.best[key],previous=existing?.totalMs??existing?.elapsed;
 state.newPersonalBest=Number.isFinite(previous)&&score.totalMs<previous;
 if(!Number.isFinite(previous)||score.totalMs<previous)records.best[key]={...score,elapsed:state.elapsed,difficulty};
 persist();fit(true);
 $('game-screen').classList.add('clear-celebrating');$('clear-banner').hidden=false;$('clear-glow').hidden=false;
 clearReveal={state,at:performance.now()+2000};
}
// No voluntary hand exchange: playable cards are guaranteed by core.deal/ensurePlayable.
function updateTransform(animate=false,refreshLines=true){board.classList.toggle('overview',camera.scale<.68);$('world').classList.toggle('following',animate);$('world').style.transform=`translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;if(refreshLines)renderLines();}
function fit(animate=true){if(!state||board.clientWidth<=0||board.clientHeight<=0)return;camera=fitCamera(state.positions,board.clientWidth,board.clientHeight);updateTransform(animate);}
$('fit-button').addEventListener('click',fit);
function toggleBoardExpand(){const expanded=board.classList.toggle('expanded');$('game-screen').classList.toggle('inspect-mode',expanded);$('board-expand').textContent=expanded?'Restore':'Expand';$('board-expand').setAttribute('aria-pressed',String(expanded));previousWidth=board.clientWidth;previousHeight=board.clientHeight;fit();}
$('board-expand').addEventListener('click',toggleBoardExpand);
function zoomAt(factor,x=board.clientWidth/2,y=board.clientHeight/2){const next=Math.max(.18,Math.min(1.8,camera.scale*factor)),ratio=next/camera.scale;camera={x:x-(x-camera.x)*ratio,y:y-(y-camera.y)*ratio,scale:next};updateTransform();}
$('zoom-in').addEventListener('click',()=>zoomAt(1.2));$('zoom-out').addEventListener('click',()=>zoomAt(1/1.2));
board.addEventListener('wheel',e=>{e.preventDefault();const rect=board.getBoundingClientRect();zoomAt(Math.exp(-e.deltaY*.002),e.clientX-rect.left,e.clientY-rect.top);},{passive:false});
board.addEventListener('keydown',e=>{if(e.target!==board)return;const delta={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[e.key];if(delta){e.preventDefault();camera.x+=delta[0];camera.y+=delta[1];updateTransform();}if(e.key==='+'||e.key==='=')zoomAt(1.2);if(e.key==='-')zoomAt(1/1.2);if(e.key==='0')fit();});
function paintTarget(){for(const node of $('nodes').querySelectorAll('[data-node]'))node.classList.toggle('targeted',node.dataset.node===(hoverAnchor||targetAnchor));$('drag-ghost').classList.toggle('over-card',!!hoverAnchor);}
function clearTargets(){targetAnchor=null;hoverAnchor=null;paintTarget();if(state)renderCaption();}
function renderCaption(){
 $('board-caption').textContent=hoverAnchor?`Drop on ${person(hoverAnchor).name} → choose relationship`:state.complete?(state.gaveUp?'Answer · pan and zoom to explore':'Completed pedigree · pan and zoom to explore'):selected?`Tap a related horse or drag ${person(selected).name} onto it`:'Select or drag a card';
}
function availableRelations(){return ['parent','child','sibling'];}
function relationName(type){return placementLabels[type]?.label||type;}

function chooseRelations(id){
 if(!selected||!state.hand.includes(selected)||!state.placed.includes(id))return;
 targetAnchor=id;hoverAnchor=null;paintTarget();
 const choices=availableRelations().map(type=>{
  const spec=placementLabels[type];
  return `<button class="relation-choice" data-place-relation="${type}"><span class="relation-arrow" aria-hidden="true">${spec.arrow}</span><span class="relation-text">${spec.label}</span><small>${escape(spec.detail)}</small></button>`;
 }).join('');
 openDialog(`<h2 class="compact-relation-title">${escape(person(selected).name)}<span> is the … of </span>${escape(person(id).name)}</h2><div class="relation-choices ${isHorseStage(state.stage)?'three-choice':''}">${choices}</div><p id="placement-error" class="placement-error" role="alert"></p>`,'Cancel','relation');
}
function chooseAnchor(){
 if(!selected)return;say(`Choose a horse related to ${person(selected).name}.`);
 openDialog(`<h2>Choose a horse related to ${escape(person(selected).name)}</h2><div class="anchor-choices">${state.placed.map(id=>`<button class="anchor-choice" data-pick-anchor="${id}">${escape(person(id).name)}</button>`).join('')}</div>`,'Back (keep selection)','anchor');
}
modal.addEventListener('click',e=>{
 const choice=e.target.closest('[data-place-relation]');if(choice&&!choice.disabled){attempt(choice.dataset.placeRelation);return;}
 const anchor=e.target.closest('[data-pick-anchor]');if(anchor){chooseRelations(anchor.dataset.pickAnchor);return;}
});
function pointOnBoard(clientX,clientY){const r=board.getBoundingClientRect();return {x:clientX-r.left,y:clientY-r.top,inside:clientX>=r.left&&clientX<=r.right&&clientY>=r.top&&clientY<=r.bottom};}
function hoverAt(clientX,clientY){
 const point=pointOnBoard(clientX,clientY);
 hoverAnchor=pickDropCard(point,screenNodes(state.positions,camera),hoverAnchor);$('drag-ghost').classList.toggle('in-board',point.inside);paintTarget();renderCaption();
}
function attempt(relation){
 if(!selected||!targetAnchor)return;const id=selected,anchor=targetAnchor,p=person(id),a=person(anchor),beforeHand=[...state.hand],outcome=place(state,id,anchor,relation);
 if(!outcome.ok){if(outcome.reason==='relation'){if(!modal.open)chooseRelations(anchor);const message=`${p.name} is not a ${relationName(relation)} of ${a.name}. +15s`;say(message,true);if($('placement-error'))$('placement-error').textContent=message;const button=$('modal-content').querySelector(`[data-place-relation="${relation}"]`);if(button)button.disabled=true;}renderStats();persist();return;}
 const oldAnchor=state.positions[anchor];state.positions=layoutFamily(state,{minimizeCrossings:true});camera.x+=(oldAnchor.x-state.positions[anchor].x)*camera.scale;camera.y+=(oldAnchor.y-state.positions[anchor].y)*camera.scale;lineFocus=null;
 selected=null;closeDialog();clearTargets();renderBoard(id);renderHand();animateDraw(beforeHand);renderStats();renderHint();if(state.complete)completeGame();else{fit(true);persist();}
}
function showAnswer(){
 if(!state||state.complete)return;
 const answer=completedAnswer(state);
 if(!answer){say('Could not reveal the answer. Progress unchanged.',true);closeDialog();return;}
 try{answer.positions=layoutFamily(answer,{minimizeCrossings:true});}catch{say('Could not create the pedigree. Progress unchanged.',true);closeDialog();return;}
 analytics.complete('gaveup');state=answer;selected=null;lineFocus=null;closeDialog();clearTargets();render();fit(false);persist();
}


// Pointer events unify mouse, pen and touch. No HTML Drag and Drop dependency on iOS.
$('hand').addEventListener('pointerdown',e=>{
 const button=e.target.closest('[data-card]');if(!button||e.button!==0||drag)return;
 e.preventDefault();updateTransform();
 const id=button.dataset.card,wasSelected=id===selected;
 if(!wasSelected)selectCard(id);
 drag={pointerId:e.pointerId,id,startX:e.clientX,startY:e.clientY,
  x:e.clientX,y:e.clientY,active:false,wasSelected};
 $('app').setPointerCapture(e.pointerId);
});
$('hand').addEventListener('click',e=>{
 if(e.detail!==0)return;
 const button=e.target.closest('[data-card]');
 if(button){if(selected===button.dataset.card)clearSelection();else selectCard(button.dataset.card);}
});
// Anchor two-finger movement to one starting snapshot, without per-event drift.
function beginPinch(){
 if(pointers.size!==2){pinch=null;return;}
 pinch={camera:{...camera},fingers:new Map([...pointers].map(([id,p])=>[id,{...p}])),rect:board.getBoundingClientRect()};
 if(pan)pan.moved=true;
}
function drawPinch(){
 if(pointers.size!==2||!pinch)return;
 const ids=[...pinch.fingers.keys()];
 const a=pinch.fingers.get(ids[0]),b=pinch.fingers.get(ids[1]);
 const currentA=pointers.get(ids[0]),currentB=pointers.get(ids[1]);
 if(!currentA||!currentB)return;
 const r=pinch.rect,local=p=>({x:p.x-r.left,y:p.y-r.top});
 camera=pinchCamera(pinch.camera,local(a),local(b),local(currentA),local(currentB));
 // Do not rebuild the (potentially expensive) SVG network every pointer event.
 updateTransform(false,false);
}
function schedulePinch(){
 if(pinchFrame)return;
 pinchFrame=requestAnimationFrame(()=>{pinchFrame=0;drawPinch();});
}
function finishPinch(){
 if(pinchFrame){cancelAnimationFrame(pinchFrame);pinchFrame=0;drawPinch();}
 pinch=null;
 if(state)updateTransform();
}
board.addEventListener('pointerdown',e=>{
 if(drag||modal.open||e.button!==0||e.target.closest('.board-tools'))return;
 e.preventDefault();board.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.size===1){
  pan={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,node:e.target.closest('[data-node]')?.dataset.node,moved:false};
 }else if(pointers.size===2)beginPinch();
 else finishPinch();
});
window.addEventListener('pointermove',e=>{
 if(drag&&e.pointerId===drag.pointerId){drag.x=e.clientX;drag.y=e.clientY;if(!drag.active&&Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)>6){drag.active=true;$('drag-ghost').innerHTML=cardFace(drag.id);$('drag-ghost').classList.toggle('horse',isHorseStage(state.stage));for(const cls of ['sex-male','sex-female','sex-gelding','sex-unknown'])$('drag-ghost').classList.toggle(cls,sexTone(drag.id)===cls);for(const cls of ['coat-bay','coat-dark-bay','coat-blue-bay','coat-black','coat-chestnut','coat-dark-chestnut','coat-grey','coat-white'])$('drag-ghost').classList.toggle(cls,coatTone(drag.id)===cls);$('drag-ghost').hidden=false;document.body.classList.add('drag-active');$('hand').querySelector(`[data-card="${drag.id}"]`)?.classList.add('dragging');frame=requestAnimationFrame(autoPan);}
 if(drag.active){$('hint-button').hidden=true;$('hint-box').hidden=true;const point=dragHotspot(e.clientX,e.clientY);$('drag-ghost').style.left=`${point.x}px`;$('drag-ghost').style.top=`${point.y}px`;hoverAt(point.x,point.y);}return;}
 if(!pointers.has(e.pointerId))return;
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.size===2){schedulePinch();
 }else if(pointers.size===1&&pan&&pan.id===e.pointerId){
  if(Math.hypot(e.clientX-pan.startX,e.clientY-pan.startY)>5)pan.moved=true;
  if(pan.moved){camera.x+=e.clientX-pan.x;camera.y+=e.clientY-pan.y;clearTargets();updateTransform();}
  pan.x=e.clientX;pan.y=e.clientY;
 }
});
function autoPan(){if(!drag?.active)return;const hotspot=dragHotspot(drag.x,drag.y),p=pointOnBoard(hotspot.x,hotspot.y);if(p.inside){{const dx=p.x<28?3:p.x>board.clientWidth-28?-3:0,dy=p.y<34?3:p.y>board.clientHeight-34?-3:0;if(dx||dy){camera.x+=dx;camera.y+=dy;updateTransform();}}hoverAt(hotspot.x,hotspot.y);}frame=requestAnimationFrame(autoPan);}
function cancelDrag(){if(frame)cancelAnimationFrame(frame);frame=null;if(drag){try{if($('app').hasPointerCapture(drag.pointerId))$('app').releasePointerCapture(drag.pointerId);}catch{}}drag=null;hoverAnchor=null;$('drag-ghost').hidden=true;$('drag-ghost').classList.remove('in-board');document.body.classList.remove('drag-active');$('hand').querySelectorAll('.dragging').forEach(b=>b.classList.remove('dragging'));paintTarget();if(state){renderCaption();renderSelection();renderHint();}}
window.addEventListener('pointerup',e=>{
 if(drag&&e.pointerId===drag.pointerId){const active=drag.active,wasSelected=drag.wasSelected,hotspot=dragHotspot(e.clientX,e.clientY),
 point=pointOnBoard(hotspot.x,hotspot.y);
 if(active)hoverAt(hotspot.x,hotspot.y);
 const nodes=active?screenNodes(state.positions,camera):[];
 const exact=exactDropTarget(point,nodes);
 const crowded=ambiguousNearbyDrop(point,nodes);
 const near=hoverAnchor;
 cancelDrag();
 if(!active){if(wasSelected)clearSelection();return;}
 if(!point.inside)return;
 if(exact.kind==='card'){chooseRelations(exact.id);return;}
 if(exact.kind==='ambiguous'||crowded){chooseAnchor();return;}
 if(near&&camera.scale>=.55){chooseRelations(near);return;}
 say('Drop onto a placed card to choose its relationship.');
 return;}
 if(!pointers.has(e.pointerId))return;
 const wasPinching=!!pinch;
 if(wasPinching){pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});finishPinch();}
 pointers.delete(e.pointerId);
 if(!wasPinching&&pan&&pan.id===e.pointerId&&!pan.moved){
  if(selected){const point=pointOnBoard(e.clientX,e.clientY),id=pan.node||pickDropCard(point,screenNodes(state.positions,camera));if(id)chooseRelations(id);else clearSelection();}
  else if(pan.node)showPlacedHorseProfile(pan.node);
 }
 if(pointers.size===2){beginPinch();pan=null;}
 else if(pointers.size===1){const [id,p]=[...pointers.entries()][0];pan={id,x:p.x,y:p.y,startX:p.x,startY:p.y,moved:true};}
 else pan=null;
});
window.addEventListener('pointercancel',e=>{
 if(drag?.pointerId===e.pointerId){cancelDrag();clearTargets();}
 if(pinch)finishPinch();
 pointers.delete(e.pointerId);pan=null;
 if(pointers.size===2)beginPinch();
});
window.addEventListener('popstate',()=>{if(pendingBack){pendingBack=false;return;}if(state)goHome(true);});
window.addEventListener('blur',()=>{cancelDrag();finishPinch();pointers.clear();pan=null;if(!(modal.open&&dialogKind==='relation'))clearTargets();persist();lastTick=performance.now();});
$('nodes').addEventListener('click',e=>{if(e.detail!==0)return;const node=e.target.closest('[data-node]');if(node){if(selected)chooseRelations(node.dataset.node);else showPlacedHorseProfile(node.dataset.node);}});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.open&&state){cancelDrag();clearSelection();}});
let previousWidth=0,previousHeight=0;
new ResizeObserver(()=>{if(!state||!board.clientWidth||!board.clientHeight)return;if(!previousWidth||!previousHeight||camera.scale<=0){previousWidth=board.clientWidth;previousHeight=board.clientHeight;fit(false);return;}camera.x+=(board.clientWidth-previousWidth)/2;camera.y+=(board.clientHeight-previousHeight)/2;previousWidth=board.clientWidth;previousHeight=board.clientHeight;updateTransform();positionHintButton();}).observe(board);
setInterval(()=>{const now=performance.now();if(clearReveal&&now>=clearReveal.at&&!document.hidden){const reveal=clearReveal;clearReveal=null;if(state===reveal.state&&state.complete&&!state.gaveUp&&!modal.open)results();}const playingSheet=dialogKind==='relation'||dialogKind==='anchor'||dialogKind==='horse-profile';if(state&&!state.complete&&!document.hidden&&(!modal.open||playingSheet)){state.elapsed+=Math.max(0,Math.min(now-lastTick,1500));$('timer').textContent=formatTime(state.elapsed);$('score-timer').textContent=formatTime(horseScore(state).totalMs);if(now-lastSaved>10000){persist();lastSaved=now;}}lastTick=now;},500);
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelDrag();finishPinch();pointers.clear();pan=null;persist();}lastTick=performance.now();});window.addEventListener('pagehide',persist);
document.addEventListener('error',event=>{
 if(event.target?.matches?.('img.horse-photo'))event.target.hidden=true;
},true);

function renderConsent(force=false){
 const panel=$('analytics-consent');if(!panel)return;
 panel.hidden=location.hostname!=='hanage.app'||!(force||consent===null);
}
$('analytics-settings').onclick=()=>renderConsent(true);
$('analytics-consent').addEventListener('click',e=>{
 const value=e.target.closest('[data-consent]')?.dataset.consent;
 if(!['allow','decline'].includes(value))return;
 consent=value;
 try{
  localStorage.setItem(consentKey,consent);
  if(value==='decline')localStorage.removeItem('hanage:gameplay-visitor:v1:horse-international');
 }catch{}
 if(value==='allow')analytics.visit();
 renderConsent();
});
renderConsent();
renderHome();
try{
 const response=await fetch('./boards.json',{cache:'no-store'});if(!response.ok)throw Error('Data unavailable');
 const data=await response.json();boards=data.boards;horseProfiles=data.profiles||{};
 for(const [region,byLevel] of Object.entries(boards))for(const [level,list] of Object.entries(byLevel))for(const [i,sample] of list.entries()){
  sample.stage={...sample.stage,id:'international:'+region+':'+level+':'+i+':'+sample.stage.id,seed:sample.seed,title:modes[region]+' · '+levels[level],category:'Thoroughbred'};
 }
 ready=true;renderHome();
 const current=available().find(x=>x.stage.id===records.current[key()]),saved=current&&savedGame(current.stage);
 if(current&&saved&&!saved.complete&&records.playingStageId===current.stage.id)start(current.stage);
}catch(error){console.error(error);loadError=true;renderHome();}

