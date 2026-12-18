import {readFile,writeFile} from 'node:fs/promises';
import {generateRandomHorseStage,prepareHorseGraph,V7_HORSE_GENERATOR_VERSION,replayHorseStage} from '../src/random-horse-stage.js';
const file=(n)=>new URL('./international-v2-output/'+n,import.meta.url);
const json=async n=>JSON.parse(await readFile(file(n),'utf8'));
const summary={},samples={};
const count=20;
for(const region of ['NA','Europe','Oceania']){
 const snapshot=await json(region+'-snapshot.json');
 const research=await json(region+'-fame-research.json');
 const graph=prepareHorseGraph(snapshot);
 const scopes=new Map(research.horses.map(h=>[h.id,h]));
 // This adapts measured 60-day views into v7's short-window input for a
 // structural research test ONLY. No invented annual views or G1 grades.
 const fameSnapshot={version:'horse-fame-v2',pedigreeVersion:snapshot.version,period:{through:'2026-12-18'},
 horses:[...graph.named.keys()].map(id=>({id,views12m:null,views90d:scopes.get(id)?.views60d??null,g1Wins:0,g2g3Wins:0}))};
 summary[region]={graphNodes:graph.named.size,largestComponent:Math.max(0,...graph.sizes.values()),difficulty:{}};
 samples[region]={};
 for(const difficulty of ['easy','normal','hard']){
  const report={requested:count,generated:0,replayPassed:0,targetMet:0,ageTargetMet:0,unique:0,regionalRootCardsTotal:0,regionalRootAnchors:0,errors:{}};
  const unique=new Set();
  samples[region][difficulty]=[];
  for(let i=0;i<count;i++){
   const seed='international-v2:'+region+':'+difficulty+':'+i;
   try{
    const {stage,metrics}=generateRandomHorseStage(snapshot,{seed,version:V7_HORSE_GENERATOR_VERSION,fameSnapshot,difficulty,count:12,attempts:64});
    report.generated++;
    const replay=replayHorseStage(stage,seed);
    if(replay.ok&&!replay.rowOverlap&&replay.dottedSiblingLinks===0&&stage.people.length===12&&metrics.generations<=4&&metrics.generations>=3) report.replayPassed++;
    if(metrics.difficultyTargetMet)report.targetMet++;
    if(metrics.ageTargetMet)report.ageTargetMet++;
    if(scopes.get(stage.anchor)?.regionalRoot)report.regionalRootAnchors++;
    report.regionalRootCardsTotal+=stage.people.filter(p=>scopes.get(p.id)?.regionalRoot).length;
    const key=stage.people.map(p=>p.id).sort().join(',');
    unique.add(key);
    if(replay.ok&&samples[region][difficulty].length<3) samples[region][difficulty].push({stage,metrics,seed});
   }catch(e){report.errors[e.message]=(report.errors[e.message]||0)+1;}
  }
  report.unique=unique.size;
  summary[region].difficulty[difficulty]=report;
  console.log('GENERATOR_RESULT',region,difficulty,JSON.stringify(report));
 }
}
await writeFile(file('generator-summary.json'),JSON.stringify(summary,null,2)+'\n');
await writeFile(file('sample-boards.json'),JSON.stringify(samples,null,2)+'\n');
console.log('GENERATOR_SUMMARY',JSON.stringify(summary));
