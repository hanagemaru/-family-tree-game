import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createTracker,gameplayAnalyticsEnabled} from '../../international-preview-dist/src/gameplay-analytics.js';
import {decodeCard,encodeCard,PLAY} from '../../international-preview-dist/src/international-share.js';
import {renderInternational} from '../../international-preview-dist/src/server/intl-render.js';
import {handle} from './worker.js';
const origin='https://hanage.app',location=new URL(origin+PLAY);
assert(gameplayAnalyticsEnabled(location));assert(!gameplayAnalyticsEnabled(new URL(origin+'/games/horse-pedigree/play/')));
const calls=[],map=new Map(),storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
const tracker=createTracker({location,storage,visitorStorage:storage,fetchImpl:async(url,opts)=>{calls.push(JSON.parse(opts.body));return {ok:true}}});
tracker.visit();tracker.play('easy');tracker.complete('clear');tracker.complete('clear');
assert.deepEqual(calls.map(c=>c.event),['visit','start','complete']);
assert(calls.every(c=>c.visitor===calls[0].visitor));assert(map.has('hanage:gameplay-visitor:v1:horse-international'));
const resume=createTracker({location,storage,visitorStorage:storage,fetchImpl:async(url,opts)=>{calls.push(JSON.parse(opts.body));return {ok:true}}});
resume.play('easy',{resumed:true});resume.complete('gaveup');assert.equal(calls.filter(c=>c.event==='start').length,1);
const before=calls.length;
const off=createTracker({location:new URL(origin+PLAY+'?analytics=off'),storage,visitorStorage:storage,fetchImpl:async()=>{throw Error('must not send')}});
off.visit();assert.equal(calls.length,before);assert(!map.has('hanage:gameplay-visitor:v1:horse-international'));
const token=encodeCard('Europe','easy',{totalMs:65000,hints:1,errors:1});
assert.equal(token,'eu-easy-65-1-1');assert(!decodeCard('eu-easy-1-1-1'));
for(const token of ['na-easy-0-0-0','oc-hard-86399-11-999','eu-normal-65-1-1']){
 const card=decodeCard(token); // highest permitted error count still needs time
 assert(card);const png=await renderInternational(card);
 assert.equal(new DataView(png.buffer).getUint32(16),1200);assert.equal(new DataView(png.buffer).getUint32(20),630);
 const res=await handle(new Request(origin+PLAY+'api/share/v1/'+token),{});
 assert.equal(res.status,200);assert((await res.text()).includes(origin+PLAY+'api/share/v1/'+token+'.png'));
}
assert.equal((await handle(new Request(origin+PLAY+'api/share/v1/invalid'),{})).status,404);
assert.equal((await handle(new Request(origin+PLAY.slice(0,-1)),{})).status,308);
const manifest=JSON.parse(await readFile('international-preview-dist/ogp-manifest.json','utf8'));
const html=await readFile('international-preview-dist/index.html','utf8');
assert(html.includes('/play/'+manifest.image));assert(!html.includes('noindex,nofollow'));
console.log('INTERNATIONAL_RELEASE_ANALYTICS_OGP_PASS');
