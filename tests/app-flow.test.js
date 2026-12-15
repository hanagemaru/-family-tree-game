import test from 'node:test';
import assert from 'node:assert/strict';
import {loadApp} from './dom-harness.js';
import {restoreRandomHorseSession} from '../src/random-horse-session.js';
import {newGame,pack,relations} from '../src/core.js';
import {findPlayablePlacement} from '../src/game-assistance.js';
import {horseScore} from '../src/horse-score.js';
import {readFileSync} from 'node:fs';
const pedigree=JSON.parse(readFileSync(new URL('../data/horse-pedigree.v1.json',import.meta.url),'utf8'));
const fameSnapshot=JSON.parse(readFileSync(new URL('../data/horse-fame-2026-10.v1.json',import.meta.url),'utf8'));
const descriptor=app=>{const s=app.storage();return s.randomHorseByDifficulty[s.randomDifficulty||'normal'];};
const session=app=>app.storage().sessions[descriptor(app).stageId];
const stage=app=>restoreRandomHorseSession(pedigree,descriptor(app),{fameSnapshot}).stage;
async function setup(t){
 const app=await loadApp();t.after(()=>app.restore());
 app.$('stage-list').querySelector('[data-random-start]').click();
 assert.ok(descriptor(app));
 return app;
}
function select(app,id){const card=app.$('hand').querySelector('[data-card="'+id+'"]');assert.ok(card);card.click({detail:0});}
function move(app){const saved={...session(app),stage:stage(app)};const m=findPlayablePlacement(saved);assert.ok(m);return m;}
function tryMove(app,m,relation=m.relation){
 select(app,m.cardId);const node=app.$('nodes').querySelector('[data-node="'+m.anchorId+'"]');assert.ok(node);node.click({detail:0});
 const button=app.$('modal-content').querySelector('[data-place-relation="'+relation+'"]');assert.ok(button);button.click();
}
test('single horse game entrance has no Tokugawa/fixed stages and loads 3 difficulties',async t=>{
 const app=await loadApp();t.after(()=>app.restore());
 assert.equal(app.$('stage-list').querySelectorAll('[data-random-level]').length,3);
 assert.equal(app.$('stage-list').querySelector('[data-start]'),null);
 assert.doesNotMatch(app.$('home-screen').textContent,/徳川|将軍|歴史と名馬/);
 assert.ok(app.$('stage-list').querySelector('[data-random-start]'));
});
test('a correct placement grows a real 12-horse game and leaves score at zero penalty',async t=>{
 const app=await setup(t),m=move(app);tryMove(app,m);
 assert.equal(app.$('placed-count').textContent,'2');
 assert.equal(app.$('mistake-count').textContent,'0');
 assert.equal(app.$('penalty-count').textContent,'+0秒');
 assert.ok(app.$('nodes').querySelector('[data-node="'+m.cardId+'"]'));
});
test('wrong relation costs 15 seconds; one hint costs 10 once; then correct answer works',async t=>{
 const app=await setup(t),m=move(app);select(app,m.cardId);
 app.$('hint-button').click();
 assert.equal(app.$('penalty-count').textContent,'+10秒');
 assert.ok(app.$('hint-button').hidden);
 const node=app.$('nodes').querySelector('[data-node="'+m.anchorId+'"]');node.click({detail:0});
 const wrong=['parent','child','sibling'].find(r=>r!==m.relation);
 app.$('modal-content').querySelector('[data-place-relation="'+wrong+'"]').click();
 assert.equal(app.$('penalty-count').textContent,'+25秒');
 assert.equal(app.$('mistake-count').textContent,'1');
 app.$('modal-content').querySelector('[data-place-relation="'+m.relation+'"]').click();
 assert.equal(app.$('placed-count').textContent,'2');
 assert.equal(horseScore({...session(app),stage:stage(app)}).penaltyMs,25_000);
});
test('outside tap dismisses only the relation picker, with selection and score unchanged',async t=>{
 const app=await setup(t),m=move(app);select(app,m.cardId);
 const node=app.$('nodes').querySelector('[data-node="'+m.anchorId+'"]');
 node.click({detail:0});
 const modal=app.$('modal');
 assert.equal(modal.open,true);
 assert.ok(app.$('modal-content').querySelector('[data-place-relation]'));
 const initial=structuredClone(session(app));
 // Dialog interior is 0–44 in the integration shim; clicking its padding
 // or any descendant is not a backdrop click.
 modal.fire('click',{clientX:20,clientY:20});
 assert.equal(modal.open,true,'dialog interior must not close the picker');
 app.$('modal-content').querySelector('h2').click();
 assert.equal(modal.open,true,'inside content must not close the picker');
 modal.fire('click',{clientX:80,clientY:80});
 assert.equal(modal.open,false,'clicking outside its rectangle dismisses the picker');
 assert.equal(app.$('hand').querySelector('[data-card="'+m.cardId+'"]').classList.contains('selected'),true);
 assert.deepEqual(session(app),initial,'dismissal cannot place cards or add score penalties');
 assert.equal(app.$('penalty-count').textContent,'+0秒');
 assert.equal(app.$('placed-count').textContent,'1');
 // The player can choose the same target again after dismissing.
 node.click({detail:0});
 assert.equal(modal.open,true);
 app.$('modal-close').click();
 assert.equal(modal.open,false,'existing Cancel action still works');
 app.$('menu-button').click();
 assert.equal(modal.open,true);
 modal.fire('click',{clientX:80,clientY:80});
 assert.equal(modal.open,false,'backdrop tap dismisses sheets');
});
test('timer pauses in menu and accrues while choosing a relation',async t=>{
 const app=await setup(t),m=move(app);select(app,m.cardId);
 app.$('nodes').querySelector('[data-node="'+m.anchorId+'"]').click({detail:0});
 app.advance(1000);assert.equal(app.$('timer').textContent,'0:01');
 app.$('modal-close').click();app.$('menu-button').click();app.advance(1000);
 assert.equal(app.$('timer').textContent,'0:01');
});
test('all 12 horses can be completed via the real game UI and a score breakdown appears',async t=>{
 const app=await setup(t);let turns=0;
 while(!session(app).complete&&turns++<15)tryMove(app,move(app));
 assert.equal(session(app).complete,true);
 assert.equal(app.$('nodes').querySelectorAll('[data-node]').length,12);
 assert.equal(app.$('modal').open,false,'completed board visible before result');
 assert.equal(app.$('clear-banner').hidden,false);assert.equal(app.$('clear-glow').hidden,false);assert.ok(app.$('game-screen').classList.contains('clear-celebrating'));
 const elapsed=session(app).elapsed;app.advance(1500);assert.equal(app.$('modal').open,false);assert.equal(app.$('clear-banner').hidden,false);app.advance(500);assert.equal(app.$('modal').open,true);assert.equal(session(app).elapsed,elapsed);assert.equal(app.$('clear-banner').hidden,true);assert.equal(app.$('clear-glow').hidden,true);assert.equal(app.$('game-screen').classList.contains('clear-celebrating'),false);
 assert.match(app.$('modal-content').textContent,/タイム/);
 assert.ok(app.$('modal-content').querySelector('.result-time'),'result sheet shows the time');
 assert.equal(app.$('modal-content').querySelector('[data-action="ranking-submit"]'),null,'no registration where online ranking is unavailable');
 assert.equal(app.$('penalty-count').textContent,'+0秒');
 const best=app.storage().best['v6:normal'];assert.ok(best);assert.equal(best.totalMs,horseScore(session(app)).totalMs);
});
test('full surrender never grants ranked win or a personal best',async t=>{
 const app=await setup(t),d=descriptor(app);
 app.$('menu-button').click();
 app.$('modal-content').querySelector('[data-action="give-up-confirm"]').click();
 app.$('modal-content').querySelector('[data-action="give-up"]').click();
 assert.equal(session(app).gaveUp,true);
 assert.equal(app.$('clear-banner').hidden,true);assert.equal(app.$('clear-glow').hidden,true);app.advance(2500);assert.equal(app.$('modal').open,false);
 assert.equal(app.storage().best['v6:normal'],undefined);
 assert.equal(app.$('modal-content').querySelector('[data-action="ranking-submit"]'),null);
 assert.equal(app.$('nodes').querySelectorAll('[data-node]').length,12);
});
test('reloading resumes the original seed and cards; next puzzle uses a different seed',async t=>{
 const initial=await loadApp();let saved;
 try{initial.$('stage-list').querySelector('[data-random-start]').click();saved=structuredClone(initial.storage());}
 finally{initial.restore();}
 const app=await loadApp(saved);t.after(()=>app.restore());
 const before=descriptor(app);app.$('stage-list').querySelector('[data-resume-start]').click();
 assert.deepEqual(session(app),saved.sessions[before.stageId]);
 app.$('menu-button').click();app.$('modal-content').querySelector('[data-action="random-retry-confirm"]').click();app.$('modal-content').querySelector('[data-action="random-retry"]').click();
 assert.notEqual(descriptor(app).seed,before.seed);
});
test('leaderboard in direct static preview is transparent about being unavailable',async t=>{
 const app=await loadApp();t.after(()=>app.restore());
 assert.equal(app.$('stage-list').querySelector('[data-rank-view]'),null,'no ranking button where it cannot work');
});

for(const [label,previous,expected] of [['first',undefined,false],['improved',5000,true],['tie',0,false]]){
 test('best marker only for strict improvement: '+label,async t=>{
 const app=await loadApp({sessions:{},best:previous===undefined?{}:{'v6:normal':{totalMs:previous}}});t.after(()=>app.restore());
 app.$('stage-list').querySelector('[data-random-start]').click();let turns=0;
 while(!session(app).complete&&turns++<15)tryMove(app,move(app));
 app.advance(2000);assert.equal(!!app.$('modal-content').querySelector('.result-badge'),expected);assert.ok(app.$('modal-content').querySelector('.result-best-row'));
 });
}

test('leaving the completed board during the celebration never opens a stale result',async t=>{const app=await setup(t);let turns=0;while(!session(app).complete&&turns++<15)tryMove(app,move(app));assert.equal(app.$('clear-banner').hidden,false);app.$('menu-button').click();app.$('modal-content').querySelector('[data-action="home"]').click();app.advance(2500);assert.equal(app.$('home-screen').hidden,false);assert.equal(app.$('clear-banner').hidden,true);assert.equal(app.$('modal').open,false);});

test('active game menu prioritizes answer and contains only play and contextual support actions',async t=>{
 const app=await setup(t);const original=structuredClone(session(app));
 app.$('menu-button').click();
 const actions=[...app.$('modal-content').querySelectorAll('[data-action]')].map(el=>el.dataset.action);
 assert.deepEqual(actions,['give-up-confirm','home','random-retry-confirm','help']);
 assert.match(app.$('modal-content').querySelector('.menu-answer').textContent,/ランキング・自己ベスト対象外/);
 assert.match(app.$('modal-content').querySelector('[data-action="home"]').textContent,/進行状況を保存/);
 assert.equal(app.$('modal-close').textContent,'ゲームに戻る');
 app.$('modal-content').querySelector('[data-action="give-up-confirm"]').click();
 assert.match(app.$('modal-content').textContent,/ランキングと自己ベスト/);
 app.$('modal-content').querySelector('[data-action="close"]').click();
 assert.deepEqual(session(app),original);
 app.$('menu-button').click();app.$('modal-content').querySelector('[data-action="home"]').click();
 assert.equal(app.$('stage-list').querySelector('[data-resume-start]').disabled,false);
 app.$('stage-list').querySelector('[data-resume-start]').click();
 assert.deepEqual(session(app),original);
});
test('completed game menu offers results but no answer or same-puzzle restart',async t=>{
 const app=await setup(t);let turns=0;while(!session(app).complete&&turns++<15)tryMove(app,move(app));
 app.advance(2000);app.$('modal-content').querySelector('[data-action="close"]').click();
 app.$('menu-button').click();assert.deepEqual([...app.$('modal-content').querySelectorAll('[data-action]')].map(el=>el.dataset.action),['result','random-retry-confirm','home','help']);
 assert.match(app.$('modal-content').querySelector('[data-action="random-retry-confirm"]').textContent,/もう1問/);
});

test('A menu and B direct give-up are exclusive; B confirm/cancel, no score and no clear animation',async t=>{
 const app=await loadApp(undefined,{giveup:'direct'});t.after(()=>app.restore());
 const button=app.$('give-up-button');assert.equal(button.hidden,true);
 app.$('stage-list').querySelector('[data-random-start]').click();assert.equal(button.hidden,false);
 assert.ok(app.storageKeys().includes('family-tree-game:preview-giveup-direct:v1'));assert.equal(app.storageKeys().includes('family-tree-game:v1'),false);
 tryMove(app,move(app));const before=structuredClone(session(app));
 app.$('menu-button').click();assert.deepEqual([...app.$('modal-content').querySelectorAll('[data-action]')].map(el=>el.dataset.action),['home','random-retry-confirm','help']);
 app.$('modal-close').click();
 button.click();assert.match(app.$('modal-content').textContent,/ギブアップしますか/);assert.match(app.$('modal-content').textContent,/答えを表示/);
 assert.equal(app.$('modal-content').querySelector('[data-action="give-up"]').textContent,'ギブアップ');
 app.advance(1000);app.$('modal-content').querySelector('[data-action="close"]').click();assert.deepEqual(session(app),before);
 button.click();app.$('modal-content').querySelector('[data-action="give-up"]').click();
 assert.equal(session(app).gaveUp,true);assert.equal(session(app).placed.length,12);assert.equal(button.hidden,true);
 assert.equal(app.storage().best['v6:normal'],undefined);assert.equal(app.$('clear-banner').hidden,true);
 app.advance(2500);assert.equal(app.$('modal').open,false);
 app.$('menu-button').click();assert.deepEqual([...app.$('modal-content').querySelectorAll('[data-action]')].map(el=>el.dataset.action),['random-retry-confirm','home','help']);
 app.$('modal-content').querySelector('[data-action="random-retry-confirm"]').click();
 assert.equal(button.hidden,false);assert.equal(session(app).complete,false);
 app.$('menu-button').click();app.$('modal-content').querySelector('[data-action="home"]').click();assert.equal(button.hidden,true);
 app.$('stage-list').querySelector('[data-resume-start]').click();assert.equal(button.hidden,false);
});
test('B normal clear hides surrender and retains score and normal clear transition',async t=>{
 const app=await loadApp(undefined,{giveup:'direct'});t.after(()=>app.restore());
 app.$('stage-list').querySelector('[data-random-start]').click();let turns=0;
 while(!session(app).complete&&turns++<15)tryMove(app,move(app));
 assert.ok(!session(app).gaveUp);assert.equal(app.$('give-up-button').hidden,true);
 assert.equal(app.$('clear-banner').hidden,false);app.advance(2000);
 assert.ok(app.$('modal-content').querySelector('.result-time'));assert.ok(app.storage().best['v6:normal']);
});
test('production uses approved direct surrender with existing save key; other hosts ignore preview query',async t=>{
 for(const [hostname,giveup,expected] of [['hanage.app','menu',true],['hanage.app','direct',true],['example.com','direct',false]]){
  const app=await loadApp(undefined,{giveup,hostname});try{
   app.$('stage-list').querySelector('[data-random-start]').click();assert.equal(app.$('give-up-button').hidden,!expected);
   app.$('menu-button').click();assert.equal(!!app.$('modal-content').querySelector('[data-action="give-up-confirm"]'),!expected);
   assert.ok(app.storageKeys().includes('family-tree-game:v1'));assert.ok(!app.storageKeys().includes('family-tree-game:preview-giveup-direct:v1'));
  }finally{app.restore();}
 }
});

test('segmented progress follows the real number of placed horses and resets on new play',async t=>{
 const app=await setup(t),bar=app.$('game-progress'),track=app.$('progress-segments');
 const check=(placed,total=12)=>{
  assert.equal(track.children.length,total);
  assert.equal(track.querySelectorAll('.filled').length,placed);
  assert.equal(bar.getAttribute('aria-valuenow'),String(placed));
  assert.equal(bar.getAttribute('aria-valuemax'),String(total));
  assert.ok([...track.children].every((el,i)=>el.classList.contains('filled')===(i<placed)));
 };
 check(1);tryMove(app,move(app));check(2);
 const m=move(app);select(app,m.cardId);app.$('hint-button').click();check(2);
 app.$('menu-button').click();app.$('modal-content').querySelector('[data-action="home"]').click();
 app.$('stage-list').querySelector('[data-resume-start]').click();check(2);
 let turns=0;while(!session(app).complete&&turns++<15)tryMove(app,move(app));check(12);
 app.advance(2000);app.$('modal-content').querySelector('[data-action="close"]').click();
 app.$('menu-button').click();app.$('modal-content').querySelector('[data-action="random-retry-confirm"]').click();check(1);
});

test('home owns information links and play retains only gameplay actions',async t=>{
 const app=await loadApp();t.after(()=>app.restore());
 app.$('home-menu-button').click();assert.ok(app.$('modal-content').querySelector('.unified-menu'));assert.equal(app.$('modal-content').querySelectorAll('.menu-row').length,4);assert.ok(app.$('modal-content').querySelector('[href="https://hanage.app/games/horse-pedigree/"]'));app.$('modal-close').click();
 app.$('stage-list').querySelector('[data-random-start]').click();app.$('menu-button').click();assert.equal(app.$('modal-content').querySelector('[data-action="sources"]'),null);assert.equal(app.$('modal-content').querySelector('a'),null);
 assert.match(app.$('modal-content').querySelector('[data-action="home"]').textContent,/進行状況を保存/);
 assert.match(app.$('modal-content').querySelector('[data-action="random-retry-confirm"]').textContent,/今の問題を終了/);
});
