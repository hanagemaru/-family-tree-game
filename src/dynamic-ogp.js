import {formatTime} from './core.js';
export const HUB_PLAY='/games/horse-pedigree/play/';
export const SHARE_PATH='/api/share/v1/';
export const PREVIEW_HOST='horse-pedigree-ogp-preview.jibunnha.workers.dev';
const LABELS=Object.freeze({easy:'初級',normal:'中級',hard:'上級'});
export function decodeCard(token){
 if(typeof token!=='string'||token.length>48)return null;
 const m=/^(easy|normal|hard)-(0|[1-9][0-9]{0,4})-(0|[1-9][0-9]?)-(0|[1-9][0-9]{0,2})-(0|[1-9][0-9]?)$/.exec(token);
 if(!m)return null;
 const [seconds,hints,errors,auto]=m.slice(2).map(Number);
 if(seconds>86399||hints+auto>11||seconds<hints*10+errors*15+auto*45)return null;
 return {difficulty:m[1],seconds,hints,errors,auto};
}
export function encodeCard(difficulty,score){
 if(!Number.isFinite(score.totalMs)||score.totalMs<0)return null;
 const token=[difficulty,Math.floor(score.totalMs/1000),score.hints,score.errors,score.autoCount].join('-');
 return decodeCard(token)?token:null;
}
export function shareText(card){
 const counts=[card.hints?'ヒント'+card.hints+'回':'ヒントなし',card.errors?'ミス'+card.errors+'回':'ミスなし'];
 if(card.auto)counts.push('自動配置'+card.auto+'頭');
 return '競走馬血統ならべ｜'+LABELS[card.difficulty]+'\n血統図完成 '+formatTime(card.seconds*1000)+'（'+counts.join('・')+'）';
}
export function shareUrl(location,token){
 const base=location.hostname===PREVIEW_HOST?new URL('/',location.origin):new URL(HUB_PLAY,'https://hanage.app');
 return new URL('api/share/v1/'+token,base).href;
}
export function xIntent(text,url){return 'https://twitter.com/intent/tweet?'+new URLSearchParams({text,url});}
export function shareEnabled(location){return location?.hostname===PREVIEW_HOST||(location?.hostname==='hanage.app'&&location.pathname?.startsWith(HUB_PLAY)===true);}
