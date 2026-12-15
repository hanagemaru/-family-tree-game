import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadApp} from './dom-harness.js';

test('home is a minimal start menu without decorative horse cards or duplicated copy',async t=>{
 const app=await loadApp();t.after(()=>app.restore());
 assert.equal(app.$('home-screen').querySelector('.home-preview-board'),null);
 assert.equal(app.$('home-screen').querySelectorAll('.home-preview-card').length,0);
 assert.ok(app.$('home-screen').querySelector('.home-launch'));
 assert.equal(app.$('home-screen').querySelectorAll('[data-random-start]').length,1);
 const header=app.$('app').querySelector('.app-header');
 assert.equal([...header.querySelectorAll('button')].filter(button=>!button.hidden).length,2,'home brand and one menu control');
 assert.doesNotMatch(app.$('home-screen').textContent,/12頭の血統を完成させよう/,'no tagline under the title');
 assert.doesNotMatch(app.$('home-screen').textContent,/名馬の血統を、つなぐ。/);
 assert.ok(app.$('home-screen').querySelector('.home-primary-button'));
 assert.match(app.$('home-screen').querySelector('.home-best-row').textContent,/--:--/,'reserved best-score widget');
 assert.ok(app.$('home-screen').querySelector('.home-wordmark'));
 assert.equal(app.$('stage-list').querySelectorAll('[data-random-level]').length,3);
 assert.equal(app.$('home-menu-button').getAttribute('aria-haspopup'),'dialog');
 assert.equal(app.$('help-button').hidden,true,'help is available directly on home, not duplicated in header');
 assert.equal(app.$('home-screen').querySelector('.help-nav'),null);
 assert.equal(app.$('home-screen').querySelectorAll('.home-preview-card').length,0);
 const markup=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.ok(markup.includes('href="./home-screen.css"'));
 const built=readFileSync(new URL('../scripts/build.mjs',import.meta.url),'utf8');
 assert.ok(built.includes("'home-screen.css'"));
 const css=readFileSync(new URL('../home-screen.css',import.meta.url),'utf8');
 assert.match(css,/body:not\(\.playing\)/);
 assert.match(css,/#F2C14E/);
});
test('difficulty selection updates compact text, remains accessible, and starts v6 unchanged',async t=>{
 const app=await loadApp();t.after(()=>app.restore());
 for(const level of ['easy','normal','hard']){
  const control=app.$('stage-list').querySelector('[data-random-level="'+level+'"]');
  control.click();
  assert.equal(control.getAttribute('aria-pressed'),"false", 'rendered control has been replaced');
  const current=app.$('stage-list').querySelector('[data-random-level="'+level+'"]');
  assert.equal(current.getAttribute('aria-pressed'),'true');
  assert.equal(app.$('stage-list').querySelector('.difficulty-description'),null,'no description under the buttons');
  assert.match(app.$('stage-list').querySelector('[data-random-start]').textContent,/^はじめから/);
 }
 app.$('stage-list').querySelector('[data-random-start]').click();
 const saved=app.storage();
 assert.equal(saved.randomHorseByDifficulty.hard.generatorVersion,'horse-stage-v6');
 assert.equal(saved.randomHorseByDifficulty.hard.cardIds.length,12);
 assert.equal(app.$('game-screen').hidden,false);
});
test('in-progress game offers resume and a confirmed new puzzle without wiping best score',async t=>{
 const app=await loadApp();t.after(()=>app.restore());
 app.$('stage-list').querySelector('[data-random-level="easy"]').click();
 app.$('stage-list').querySelector('[data-random-start]').click();
 const first=app.storage().randomHorseByDifficulty.easy;
 app.$('menu-button').click();
 app.$('modal-content').querySelector('[data-action="home"]').click();
 assert.match(app.$('stage-list').querySelector('[data-resume-start]').textContent,/つづきから/);
 assert.equal(app.$('stage-list').querySelector('[data-resume-start]').disabled,false);
 app.$('stage-list').querySelector('[data-random-start]').click();
 assert.equal(app.$('modal').open,true);
 assert.match(app.$('modal-content').textContent,/再開できなくなります/);
 app.$('modal-close').click();
 assert.equal(app.storage().randomHorseByDifficulty.easy.stageId,first.stageId);
 app.$('stage-list').querySelector('[data-random-start]').click();
 app.$('modal-content').querySelector('[data-action="new-random-home-confirm"]').click();
 assert.equal(app.$('modal').open,false);
 assert.notEqual(app.storage().randomHorseByDifficulty.easy.stageId,first.stageId);
 assert.equal(app.storage().sessions[first.stageId].placed.length,1);
});
test('home menu keeps site return link and attribution, help remains available',async t=>{
 const app=await loadApp();t.after(()=>app.restore());
 app.$('home-menu-button').click();
 assert.equal(app.$('modal').open,true);
 assert.equal(app.$('modal-content').querySelector('[data-action="help"]'),null,'home menu has no duplicate help');
 app.$('modal-close').click();
 app.$('stage-list').querySelector('[data-home-help]').click();
 assert.match(app.$('modal-content').textContent,/遊び方/);
 app.$('modal-close').click();
 app.$('home-menu-button').click();
 assert.equal(app.$('modal-content').querySelector('a').getAttribute('href'),'https://hanage.app/games/horse-pedigree/');
 app.$('modal-content').querySelector('[data-action="sources"]').click();
 assert.match(app.$('modal-content').textContent,/題材・出典/);
 app.$('modal-close').click();
 app.$('help-button').click();
 assert.match(app.$('modal-content').textContent,/遊び方/);
});

test('start and resume are always present, no prior result or difficulty heading',async t=>{const app=await loadApp();t.after(()=>app.restore());for(const level of ['easy','normal','hard']){app.$('stage-list').querySelector('[data-random-level="'+level+'"]').click();assert.equal(app.$('stage-list').querySelector('[data-random-start]').disabled,false);assert.equal(app.$('stage-list').querySelector('[data-resume-start]').disabled,true);assert.equal(app.$('stage-list').querySelector('[data-last-result]'),null);assert.equal(app.$('stage-list').querySelector('.home-picker-label'),null);}});

test('in-game menu retains contextual help while home has a direct help action',async t=>{const app=await loadApp();t.after(()=>app.restore());app.$('stage-list').querySelector('[data-random-start]').click();app.$('menu-button').click();assert.ok(app.$('modal-content').querySelector('[data-action="help"]'));});

test('help explains the current goal, placement, controls and scoring in both menu variants',async t=>{
 for(const giveup of ['menu','direct']){
  const app=await loadApp(undefined,{giveup});
  try{
   app.$('stage-list').querySelector('[data-home-help]').click();
   const content=app.$('modal-content'),copy=content.textContent;
   for(const expected of ['12頭','最短タイム','父・母／産駒／きょうだい','ドラッグ','全体','ヒント＋10秒','ミス＋15秒','記録対象外',giveup==='direct'?'ギブアップ':'答えを見る'])assert.ok(copy.includes(expected),expected);
   assert.equal(content.querySelectorAll('li').length,2);
   app.$('modal-close').click();
   app.$('stage-list').querySelector('[data-random-start]').click();
   app.$('menu-button').click();app.$('modal-content').querySelector('[data-action="help"]').click();
   assert.equal(app.$('modal-content').textContent,copy);
  }finally{app.restore();}
 }
});
