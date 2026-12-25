import {readFile,writeFile,cp,mkdir,rm} from 'node:fs/promises';
import {replayHorseStage} from '../src/random-horse-stage.js';
const base=new URL('./international-v2-output/',import.meta.url),out=new URL('../international-preview-dist/',import.meta.url);
const read=async n=>JSON.parse(await readFile(new URL(n,base),'utf8'));
const samples=await read('sample-boards.json'), horses=await read('horses.json');
const boards={},profiles={};let valid=0;
const eastAsian=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
function displayName(name,h){
 const raw=String(name||'').trim();
 if(raw&&!eastAsian.test(raw))return raw;
 const title=String(h?.article||'').replace(/\s+\([^)]*\)$/,'').trim();
 if(title&&!eastAsian.test(title)&&/\p{Letter}/u.test(title))return title;
 throw Error('No verified Latin-script name for '+h?.id);
}
if(displayName('Deep Impact (ディープインパクト)',{article:'Deep Impact (horse)'})!=='Deep Impact'||
   displayName('Northern Dancer',{article:'Northern Dancer'})!=='Northern Dancer')throw Error('Display name regression');
for(const [region,difficulties] of Object.entries(samples)){
 boards[region]={};
 for(const [difficulty,arr] of Object.entries(difficulties)){
  boards[region][difficulty]=[];
  for(const sample of arr){
   const {stage,seed,metrics}=sample;
   if(stage.people.length!==12||metrics.generations<3||metrics.generations>4)continue;
   const replay=replayHorseStage(stage,seed);
   if(!replay.ok||replay.rowOverlap||replay.dottedSiblingLinks!==0)continue;
   // Keep only gameplay fields and facts relevant to visible profiles.
   const people=stage.people.map(({id,name,birthYear,generation,parents,spouses})=>({id,name:displayName(name,horses[id]),birthYear,generation,parents,spouses,sex:horses[id]?.sex||null}));
   for(const p of people){
    const h=horses[p.id];if(!h||!h.named)throw Error('Unknown sample horse '+p.id);
    profiles[p.id]={raceRecord:h.raceRecord,majorWins:h.majorWins,articleSource:h.articleSource};
   }
   boards[region][difficulty].push({seed,stage:{id:stage.id,anchor:stage.anchor,people}});
   valid++;
  }
 }
}
if(!valid)throw Error('No replay-validated samples, refusing preview build');
await rm(out,{recursive:true,force:true});await mkdir(new URL('src/',out),{recursive:true});
for(const f of ['index.html','preview.js','international.css'])await cp(new URL('./international-preview/'+f,import.meta.url),new URL(f,out));
// Exact Japanese production UI and gameplay modules, pinned by the workflow.
const native=new URL('../.native-ui-base/',import.meta.url);
for(const f of ['style.css','sports-card.css','home-screen.css','horse-profile.css','favicon.svg'])await cp(new URL(f,native),new URL(f,out));
for(const f of ['core.js','diagram.js','horse-score.js','interaction.js','pinch-camera.js','game-assistance.js'])await cp(new URL('src/'+f,native),new URL('src/'+f,out));
await writeFile(new URL('boards.json',out),JSON.stringify({boards,profiles},null,2));
await writeFile(new URL('_headers',out),'/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n');
console.log('PREVIEW_VALID_BOARD_COUNT',valid);

