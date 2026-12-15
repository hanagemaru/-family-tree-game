/** V7-only familiarity; v1 score and historical generator stay frozen. */
export const V7_TARGETS=Object.freeze({easy:{highMin:10,highMax:12,lowMin:0,lowMax:0},normal:{highMin:6,highMax:8,lowMin:0,lowMax:3},hard:{highMin:3,highMax:5,lowMin:4,lowMax:7}});
export const V7_THEMES=Object.freeze({recent:{min:3,max:5},mixed:{min:1,max:3},classic:{min:0,max:1}});
const cache=new WeakMap();
const ranker=values=>{const v=values.filter(Number.isFinite).sort((a,b)=>a-b);return x=>{if(!Number.isFinite(x)||!v.length)return .5;let a=0,b=v.length;while(a<b){const m=(a+b)>>1;if(v[m]<x)a=m+1;else b=m;}const first=a;b=v.length;while(a<b){const m=(a+b)>>1;if(v[m]<=x)a=m+1;else b=m;}return (first+a)/(2*v.length);};};
export function prepareHorseFameV7(snapshot,source,graph){
 if(!source||source.version!=='horse-fame-v2'||source.pedigreeVersion!==snapshot.version||!Array.isArray(source.horses)||!/^20\d\d-\d\d-\d\d$/.test(source.period?.through||''))throw Error('Incompatible v7 data');
 const cached=cache.get(source);if(cached?.snapshot===snapshot)return cached.result;
 const input=new Map(source.horses.map(x=>[x.id,x]));
 if(input.size!==source.horses.length||input.size!==graph.named.size||[...graph.named.keys()].some(id=>!input.has(id)))throw Error('Incomplete v7 fame rows');
 const year=Number(source.period.through.slice(0,4)),recentBirth=year-11;
 const q12=ranker(source.horses.map(x=>x.views12m)),q3=ranker(source.horses.map(x=>x.views90d));
 const rows=[...graph.named.values()].map(h=>{
  const x=input.get(h.id);for(const k of ['views12m','views90d'])if(x[k]!==null&&(!Number.isInteger(x[k])||x[k]<0))throw Error('Bad v7 views');
  const gi=x.g1Wins||0,other=x.g2g3Wins||0,kids=(graph.children.get(h.id)||[]).filter(id=>graph.named.has(id)).length;
  const racing=gi?Math.min(30,18+4*(gi-1)):Math.min(12,4*other);
  const recentWinner=gi>0&&Number.isInteger(x.lastG1Year)&&x.lastG1Year>=year-2;
  const score=30*q12(x.views12m)+25*q3(x.views90d)+racing+(x.jraHall?10:0)+Math.min(5,5*Math.log1p(kids)/Math.log1p(20));
  return {id:h.id,score:Math.round(score*100)/100,birthYear:h.birthYear,views12m:x.views12m,views90d:x.views90d,viewsObserved:x.views12m!==null,recentWinner,recent:h.birthYear>=recentBirth,latest:h.birthYear>=year-6,g1Wins:gi};
 }).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
 const byId=new Map(rows.map((x,i)=>[x.id,{...x,rank:i+1,tier:x.recentWinner||i<Math.ceil(rows.length*.35)?'high':i<Math.ceil(rows.length*.70)?'medium':'low'}]));
 const result={byId,period:source.period,version:source.version,year,recentBirth};cache.set(source,{snapshot,result});return result;
}
export function v7Theme(random){const v=random();return v<.60?'recent':v<.85?'mixed':'classic';}
export function v7Metrics(graph,selected,fame,difficulty,theme){
 const rows=selected.map(id=>fame.byId.get(id)),s=V7_TARGETS[difficulty],a=V7_THEMES[theme];
 const high=rows.filter(x=>x.tier==='high').length,low=rows.filter(x=>x.tier==='low').length,recent=rows.filter(x=>x.recent).length,latest=rows.filter(x=>x.latest).length;
 const recentG1=rows.filter(x=>x.recentWinner&&x.recent).length,old=rows.filter(x=>x.birthYear<2000).length;
 const dist=(n,min,max)=>Math.max(0,min-n,n-max);
 const quota=dist(high,s.highMin,s.highMax)+dist(low,s.lowMin,s.lowMax);
 const era=dist(recent,a.min,a.max)+(theme==='classic'?Math.max(0,6-old):0);
 const anchor=rows[0],anchorFit=theme==='recent'?(anchor.recent?8:-8):theme==='classic'?(anchor.birthYear<2000?8:-8):0;
 const bonus=theme==='recent'?Math.min(3,recentG1)*9+Math.min(3,latest)*4:0;
 return {highCount:high,mediumCount:rows.length-high-low,lowCount:low,recentCount:recent,latestCount:latest,recentG1Count:recentG1,oldCount:old,theme,ageTargetMet:era===0,difficultyTargetMet:quota===0,difficultyFit:120-24*quota-20*era+anchorFit+bonus+(difficulty==='easy'?rows.reduce((n,x)=>n+x.score,0)/120:0)};
}
export function v7Weight(id,selected,fame,difficulty,theme){
 const row=fame.byId.get(id),s=V7_TARGETS[difficulty],a=V7_THEMES[theme],prior=selected.map(x=>fame.byId.get(x)),high=prior.filter(x=>x.tier==='high').length,low=prior.filter(x=>x.tier==='low').length,recent=prior.filter(x=>x.recent).length;
 let w=row.tier==='high'?(high<s.highMin?3.8:high>=s.highMax?.12:.9):row.tier==='low'?(low<s.lowMin?3.1:low>=s.lowMax?.10:.9):1.3;
 if(row.recent)w*=recent<a.min?4.0:recent>=a.max?.10:1.3;
 else if(theme==='classic'&&row.birthYear<2000)w*=1.9;
 if(theme==='recent'&&row.recentWinner&&row.recent&&recent<a.max)w*=2.4;
 return w;
}
