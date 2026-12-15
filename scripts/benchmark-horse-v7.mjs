/** Measure actual completed boards against v6, not just candidate-pool size. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {generateRandomHorseStage,prepareHorseGraph,V7_HORSE_GENERATOR_VERSION,CURRENT_HORSE_GENERATOR_VERSION} from '../src/random-horse-stage.js';
import {generateRandomHorseSession,restoreRandomHorseSession} from '../src/random-horse-session.js';
import {prepareHorseFameV7} from '../src/horse-fame-v7.js';
import assert from 'node:assert/strict';
const read=p=>JSON.parse(readFileSync('data/'+p,'utf8'));
const pedigree=read('horse-pedigree.v7.json'),fameSnapshot=read('horse-fame.v7.json'),audit=read('horse-v7-audit.json');
const old=read('horse-pedigree.v1.json'),oldFame=read('horse-fame-2026-10.v1.json');
const fame=prepareHorseFameV7(pedigree,fameSnapshot,prepareHorseGraph(pedigree));
const n=Number(process.argv[2]||100),levels=process.argv[3]?[process.argv[3]]:['easy','normal','hard'];
assert.ok(Number.isInteger(n)&&n>=1&&n<=1000);
const median=xs=>{const s=[...xs].sort((a,b)=>a-b);return s.length?(s[Math.floor(s.length/2)]+s[Math.floor((s.length-1)/2)])/2:null};
function report(rows,errors){
 const years=rows.flatMap(r=>r.stage.people.map(p=>p.birthYear).filter(Number.isInteger)),frequency={};
 for(const r of rows)for(const h of r.stage.people)frequency[h.name]=(frequency[h.name]||0)+1;
 return {count:rows.length,failures:errors.length,errors:errors.slice(0,5),valid:rows.filter(r=>r.metrics.ok&&!r.metrics.rowOverlap&&!r.metrics.dottedSiblingLinks&&r.metrics.parentEdges>=11&&r.stage.people.length===12).length,medianBirth:median(years),before1980:years.filter(y=>y<1980).length,since2015:years.filter(y=>y>=2015).length,since2020:years.filter(y=>y>=2020).length,known:years.length,meanHigh:rows.length?rows.reduce((s,r)=>s+r.metrics.highCount,0)/rows.length:null,quotaMatches:rows.filter(r=>r.metrics.difficultyTargetMet).length,ageMatches:rows.filter(r=>r.metrics.ageTargetMet).length,lowFree:rows.filter(r=>r.metrics.lowCount===0).length,modernG1Questions:rows.filter(r=>r.stage.people.some(p=>fame.byId.get(p.id)?.recentWinner&&p.birthYear>=2020)).length,unique:new Set(rows.map(r=>r.stage.people.map(p=>p.id).sort().join(','))).size,themes:Object.fromEntries(['recent','mixed','classic'].map(t=>[t,rows.filter(r=>r.metrics.theme===t).length])),frequent:Object.entries(frequency).sort((a,b)=>b[1]-a[1]).slice(0,20)};
}
const result={version:pedigree.version,n,audit:{named:audit.named,newNamed:audit.newNamed,newRecent:audit.newRecent,newRecentG1Winners:audit.newRecentG1Winners,viewsMeasured:audit.viewsMeasured,jraG1Latest:audit.jraG1Latest},difficulties:{}};
for(const difficulty of levels){
 const rows=[],errors=[],v6=[],oldErrors=[];
 for(let i=0;i<n;i++){
  const seed='v7-benchmark-'+i;
  try{rows.push(generateRandomHorseStage(pedigree,{seed,version:V7_HORSE_GENERATOR_VERSION,difficulty,fameSnapshot,attempts:96}));}catch(e){errors.push({seed,error:String(e),diagnostics:e.diagnostics});}
  if(i<Math.min(n,100))try{v6.push(generateRandomHorseStage(old,{seed,version:CURRENT_HORSE_GENERATOR_VERSION,difficulty,fameSnapshot:oldFame,attempts:96}));}catch(e){oldErrors.push({seed,error:String(e)});}
 }
 const m=report(rows,errors);result.difficulties[difficulty]={v7:m,v6:report(v6,oldErrors)};
 console.log('V7_BENCHMARK',difficulty,JSON.stringify(result.difficulties[difficulty]));
 assert.equal(m.valid,m.count,'every generated board must be valid');
 assert.ok(m.count>=Math.ceil(n*.99),'at least 99% generated');
 assert.ok(m.quotaMatches>=Math.ceil(m.count*.95),'at least 95% difficulty quota matches');
 assert.ok(m.unique>=Math.ceil(m.count*.95),'at most 5% repeated sets');
 if(difficulty==='easy'){assert.equal(m.lowFree,m.count,'no low-fame horse in beginner');assert.ok(m.modernG1Questions>=Math.ceil(m.count*.2),'recent G1 horses actually appear');}
 const generated=generateRandomHorseSession(pedigree,'restore-v7-'+difficulty,{version:V7_HORSE_GENERATOR_VERSION,difficulty,fameSnapshot});
 assert.deepEqual(restoreRandomHorseSession(pedigree,generated.descriptor,{fameSnapshot})?.descriptor,generated.descriptor);
}
mkdirSync('artifacts',{recursive:true});writeFileSync('artifacts/v7-benchmark'+(process.argv[3]?'-'+process.argv[3]:'')+'.json',JSON.stringify(result,null,2)+'\n');
