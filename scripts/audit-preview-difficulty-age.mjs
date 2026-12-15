import {readFileSync} from 'node:fs';
import {generateRandomHorseSession} from '../src/random-horse-session.js';
import {CURRENT_HORSE_GENERATOR_VERSION} from '../src/random-horse-stage.js';
const load=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url),'utf8'));
const snapshot=load('horse-pedigree.v1.json'),fameSnapshot=load('horse-fame-2026-10.v1.json');
const median=a=>{const s=[...a].sort((x,y)=>x-y),i=Math.floor(s.length/2);return s.length?(s[i]+s[Math.floor((s.length-1)/2)])/2:null};
const summarize=years=>({known:years.length,median:median(years),before1980:years.filter(x=>x<1980).length,since2000:years.filter(x=>x>=2000).length});
for(const difficulty of ['easy','normal','hard']){
 const years=[],anchors=[],high=[],failures=[];
 for(let i=0;i<12;i++){
  try{const {stage,metrics}=generateRandomHorseSession(snapshot,'menu-age-audit-'+i,{version:CURRENT_HORSE_GENERATOR_VERSION,difficulty,fameSnapshot});years.push(...stage.people.map(p=>p.birthYear).filter(Number.isInteger));const a=stage.people.find(p=>p.id===stage.anchor);if(Number.isInteger(a?.birthYear))anchors.push(a.birthYear);high.push(metrics.highCount);}catch(e){failures.push(String(e.message));}
 }
 console.log('HORSE_AGE_AUDIT',JSON.stringify({difficulty,stages:12-failures.length,all:summarize(years),anchors:summarize(anchors),highMedian:median(high),failures}));
}