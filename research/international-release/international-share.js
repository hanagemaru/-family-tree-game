export const PLAY='/games/horse-pedigree-international/play/';
export const SHARE='/api/share/v1/';
export const REGIONS={NA:'North America',Europe:'Europe',Oceania:'Australia & New Zealand'};
export const LEVELS={easy:'Easy',normal:'Normal',hard:'Hard'};
const keys={NA:'na',Europe:'eu',Oceania:'oc'};
const labels={na:'NA',eu:'Europe',oc:'Oceania'};
export function decodeCard(token){
 const m=typeof token==='string'&&/^(na|eu|oc)-(easy|normal|hard)-(0|[1-9]\d{0,4})-(0|[1-9]\d?)-(0|[1-9]\d{0,2})$/.exec(token);
 if(!m)return null;
 const [seconds,hints,errors]=m.slice(3).map(Number);
 if(seconds>86399||hints>11||seconds<hints*10+errors*15)return null;
 return {region:labels[m[1]],difficulty:m[2],seconds,hints,errors};
}
export function encodeCard(region,difficulty,score){
 const token=[keys[region],difficulty,Math.floor(score.totalMs/1000),score.hints,score.errors].join('-');
 return decodeCard(token)?token:null;
}
export function format(seconds){return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
export function shareText(token){const c=decodeCard(token);if(!c)return '';
 return 'Thoroughbred Pedigree Puzzle · '+REGIONS[c.region]+' · '+LEVELS[c.difficulty]+'\nPedigree complete in '+format(c.seconds)+' · '+c.hints+' hints · '+c.errors+' mistakes';
}
export function shareUrl(token){return 'https://hanage.app'+PLAY+'api/share/v1/'+token;}
export function xIntent(text,url){return 'https://twitter.com/intent/tweet?'+new URLSearchParams({text,url});}
