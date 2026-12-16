import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadApp} from './dom-harness.js';
import {generateRandomHorseSession,generateUniqueRandomHorseSession,horseCombinationKey} from '../src/random-horse-session.js';
import {V7_HORSE_GENERATOR_VERSION,CURRENT_HORSE_GENERATOR_VERSION,seededRandom} from '../src/random-horse-stage.js';
import {newGame,pack,place} from '../src/core.js';
import {findPlayablePlacement} from '../src/game-assistance.js';
import {horseScore,HORSE_SCORE_VERSION_V7} from '../src/horse-score.js';
import {verifyHorseStage,verifyHorseActions} from '../src/server/ranking-verification.js';
const read=name=>JSON.parse(readFileSync(new URL('../data/'+name,import.meta.url),'utf8'));
const pedigree=read('horse-pedigree.v7.json'),fameSnapshot=read('horse-fame.v7.json');
const old=read('horse-pedigree.v1.json'),oldFame=read('horse-fame-2026-10.v1.json');
const options={version:V7_HORSE_GENERATOR_VERSION,fameSnapshot};
test('v7 frozen release: all difficulties accept real server replay, separate score season',()=>{
 assert.equal(pedigree.horses.filter(h=>h.named).length,1822);
 for(const difficulty of ['easy','normal','hard']){
  const g=generateRandomHorseSession(pedigree,'release-v7-'+difficulty,{...options,difficulty});
  const checked=verifyHorseStage({...g.descriptor,horseIds:g.descriptor.cardIds});
  assert.ok(checked.valid,JSON.stringify(checked));
  const state=newGame(g.stage,seededRandom('deck:'+g.descriptor.seed));
  while(!state.complete){const m=findPlayablePlacement(state);assert.ok(m);state.elapsed+=1500;assert.ok(place(state,m.cardId,m.anchorId,m.relation).ok);}
  state.elapsed=22000;const score=horseScore(state);assert.equal(score.version,HORSE_SCORE_VERSION_V7);
  const proof=verifyHorseActions(checked.stage,g.descriptor.seed,state.actions,score.timeMs,score.totalMs);
  assert.ok(proof.valid,JSON.stringify(proof));assert.equal(proof.score.version,HORSE_SCORE_VERSION_V7);
  assert.equal(verifyHorseStage({...g.descriptor,horseIds:g.descriptor.cardIds,generatorVersion:CURRENT_HORSE_GENERATOR_VERSION}).valid,false);
 }
});
test('v7 repeats are skipped without losing seed reproducibility',()=>{
 const opts={...options,difficulty:'hard'};
 const first=generateRandomHorseSession(pedigree,'repeat-v7',opts);
 let n=0;
 const g=generateUniqueRandomHorseSession(pedigree,{...opts,history:[horseCombinationKey(first.descriptor.cardIds)],seedSource:()=>n++===0?'repeat-v7':'different-v7-'+n});
 assert.ok(n>=2);assert.notEqual(horseCombinationKey(g.descriptor.cardIds),horseCombinationKey(first.descriptor.cardIds));
 assert.deepEqual(generateRandomHorseSession(pedigree,g.descriptor.seed,opts).descriptor,g.descriptor);
});
test('production v7 keeps a v6 unfinished game and old best, then saves v7 independently',async t=>{
 const g=generateRandomHorseSession(old,'release-v6-save',{version:CURRENT_HORSE_GENERATOR_VERSION,difficulty:'normal',fameSnapshot:oldFame});
 const save=pack(newGame(g.stage,seededRandom('deck:'+g.descriptor.seed)));
 const app=await loadApp({sessions:{[g.stage.id]:save},best:{'v6:normal':{totalMs:87000}},randomHorseByDifficulty:{normal:g.descriptor},randomDifficulty:'normal'},{hostname:'hanage.app',pathname:'/games/horse-pedigree/play/'});
 t.after(()=>app.restore());
 assert.ok(app.$('stage-list').querySelector('[data-old-v6-start]'));
 app.$('stage-list').querySelector('[data-random-start]').click();
 const stored=app.storage();assert.equal(stored.randomHorseByDifficulty.normal.generatorVersion,V7_HORSE_GENERATOR_VERSION);
 assert.deepEqual(stored.randomHorseLegacyV6ByDifficulty.normal,g.descriptor);
 assert.deepEqual(stored.sessions[g.stage.id],save);assert.equal(stored.best['v6:normal'].totalMs,87000);
 assert.equal(stored.v7Combinations.normal.length,1);
});
