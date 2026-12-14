import {ATLAS} from './ogp-font.generated.js';
import {WIDTH,HEIGHT,renderPng} from './ogp-png.js';
const PALETTE=['#1d2f27','#f6f7f1','#dcc58a','#b8cdb9','#294637','#42644d'];
export async function renderCard(card){
 const raw=new Uint8Array((WIDTH+1)*HEIGHT);
 const rect=(x,y,w,h,c)=>{
  if(x<0||y<0||x+w>600||y+h>315)throw Error('Card layout out of range');
  for(let row=y*2;row<(y+h)*2;row++)raw.fill(c,row*(WIDTH+1)+1+x*2,row*(WIDTH+1)+1+(x+w)*2);
 };
 const label=(key,x,y,c,center=false)=>{
  const a=ATLAS[key];if(!a)throw Error('Missing glyph '+key);
  const left=center?x-Math.floor(a.w/2):x;
  for(const [gx,gy,w,h] of a.rects)rect(left+gx,y+gy,w,h,c);
 };
 const num=(s,key,x,y,c)=>{
  const chars=[...String(s)],width=chars.reduce((sum,ch)=>sum+ATLAS[key+ch].w,0);
  let left=x-Math.floor(width/2);
  for(const ch of chars){label(key+ch,left,y,c);left+=ATLAS[key+ch].w;}
 };
 const time=Math.floor(card.seconds/60)+':'+String(card.seconds%60).padStart(2,'0');
 // Two-line, restrained title mark in the selected game title face.
 label('titleTop',150,72,1,true);rect(35,83,42,1,2);rect(223,83,42,1,2);
 label('titleMain',150,111,1,true);
 label('brand',150,268,3,true);
 rect(299,30,1,255,5);
 label(card.difficulty,450,27,2,true);
 label('clear',450,57,3,true);
 num(time,time.length<=5?'large:':'medium:',450,96,1);
 rect(326,180,248,1,5);
 const keys=card.auto?['hint','miss','auto']:['hint','miss'];
 const values=card.auto?[card.hints,card.errors,card.auto]:[card.hints,card.errors];
 for(let i=0;i<keys.length;i++){
  const x=326+Math.floor((i+.5)*248/keys.length);
  label(keys[i],x,201,3,true);num(values[i],'count:',x,230,1);
 }
 return renderPng(raw,PALETTE);
}
