import {ATLAS} from './intl-atlas.js';
import {WIDTH,HEIGHT,renderPng} from './ogp-png.js';
import {format} from '../international-share.js';
const colors=['#203e30','#fffaf0','#ffe2a0','#b8d8bf','#397852','#2769b9','#bf3e70','#138474','#d8ecff','#fbe0ec'];
export async function renderInternational(card=null){
 const raw=new Uint8Array((WIDTH+1)*HEIGHT);
 const rect=(x,y,w,h,c)=>{if(x<0||y<0||x+w>600||y+h>315)throw Error('OGP geometry');for(let row=y*2;row<(y+h)*2;row++)raw.fill(c,row*(WIDTH+1)+1+x*2,row*(WIDTH+1)+1+(x+w)*2);};
 const label=(key,x,y,c,center=true)=>{const a=ATLAS[key];if(!a)throw Error('Unknown label '+key);const left=center?x-Math.floor(a.w/2):x;for(const [gx,gy,w,h] of a.rects)rect(left+gx,y+gy,w,h,c);};
 const num=(value,key,x,y,c)=>{const chars=[...String(value)],width=chars.reduce((sum,ch)=>sum+ATLAS[key+ch].w,0);let left=x-Math.floor(width/2);for(const ch of chars){label(key+ch,left,y,c,false);left+=ATLAS[key+ch].w;}};
 rect(17,17,566,1,2);rect(17,297,566,1,2);rect(17,17,1,281,2);rect(582,17,1,281,2);
 label('top',150,63,2);label('main1',150,99,1);label('main2',150,136,1);label('subtitle',150,199,3);label('brand',150,260,2);
 rect(299,37,1,241,4);
 if(card){
  label(card.region,450,39,3);label(card.difficulty,450,60,2);label('clear',450,84,1);
  num(format(card.seconds),'num:',450,109,1);
  rect(323,183,254,1,4);label('hints',385,206,3);label('mistakes',515,206,3);
  num(card.hints,'count:',385,231,2);num(card.errors,'count:',515,231,2);
 }else{
  rect(360,99,180,155,4);rect(449,134,2,106,2);rect(392,184,118,2,2);rect(392,165,2,19,2);rect(508,165,2,19,2);
  for(const [x,y,c,key] of [[361,102,5,'sire'],[477,102,6,'dam'],[418,191,7,'horse']]){
   rect(x,y,64,62,c);rect(x+3,y+3,58,54,1);label(key,x+32,y+22,c);
  }
  label('play',450,46,2);label('regions',450,274,3);
 }
 return renderPng(raw,colors);
}
