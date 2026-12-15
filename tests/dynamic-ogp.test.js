import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeCard,encodeCard,shareText,shareUrl,shareEnabled,PREVIEW_HOST} from '../src/dynamic-ogp.js';
import {handleRequest} from '../src/server/worker.js';
import {ATLAS} from '../src/server/ogp-font.generated.js';
test('horse OGP only encodes bounded public scores, with no horse IDs or ranking credentials',()=>{
 const token=encodeCard('normal',{totalMs:161345,hints:0,errors:0,autoCount:0});
 assert.equal(token,'normal-161-0-0-0');
 assert.deepEqual(decodeCard(token),{difficulty:'normal',seconds:161,hints:0,errors:0,auto:0});
 assert.equal(shareText(decodeCard(token)),'競走馬血統ならべ｜中級\n血統図完成 2:41（ヒントなし・ミスなし）');
 for(const s of ['other-0-0-0-0','easy-000-0-0-0','normal-1-1-0-0','normal-900-10-0-2','hard-86400-0-0-0','hard-0-0-0-0<script>'])assert.equal(decodeCard(s),null);
 assert.equal(shareEnabled({hostname:PREVIEW_HOST}),true);
 assert.equal(shareEnabled({hostname:'hanage.app'}),false);
 assert.equal(shareEnabled({hostname:'hanage.app',pathname:'/games/horse-pedigree/play/'}),true);
 assert.equal(shareEnabled({hostname:'hanage.app',pathname:'/games/horse-pedigree/'}),false);
 assert.equal(shareUrl({hostname:'hanage.app',origin:'https://hanage.app',pathname:'/games/horse-pedigree/play/'},token),'https://hanage.app/games/horse-pedigree/play/api/share/v1/'+token);
 assert.equal(shareUrl({hostname:PREVIEW_HOST,origin:'https://'+PREVIEW_HOST},token),'https://'+PREVIEW_HOST+'/api/share/v1/'+token);
});
test('share HTML is crawler readable and opens the game without a result landing page',async()=>{
 const path='https://'+PREVIEW_HOST+'/api/share/v1/normal-161-0-0-0';
 const response=await handleRequest(new Request(path),{DYNAMIC_OGP_MODE:'preview'});
 assert.equal(response.status,200);
 const html=await response.text();
 assert.ok(html.includes('summary_large_image')&&html.includes(path+'.png'));
 assert.ok(html.includes('2:41'));
 assert.ok(html.includes('utm_source=share&amp;utm_medium=share'));
 assert.ok(html.includes('location.replace('));
 assert.ok(!html.includes('<img '));
 assert.equal((await handleRequest(new Request(path),{})).status,404);
 assert.equal((await handleRequest(new Request(path,{method:'POST'}),{DYNAMIC_OGP_MODE:'preview'})).status,405);
 const prod=await handleRequest(new Request('https://hanage.app/games/horse-pedigree/play/api/share/v1/normal-161-0-0-0'),{DYNAMIC_OGP_MODE:'production'});
 assert.equal(prod.status,200);
 assert.ok((await prod.text()).includes('https://hanage.app/games/horse-pedigree/play/?utm_source=share&amp;utm_medium=share'));
});
test('render actual font PNG including longest time and penalty counts',{skip:!ATLAS.titleMain},async()=>{
 for(const token of ['normal-161-0-0-0','hard-86399-5-999-6','easy-215-1-2-3']){
  const r=await handleRequest(new Request('https://'+PREVIEW_HOST+'/api/share/v1/'+token+'.png'),{DYNAMIC_OGP_MODE:'preview'});
  assert.equal(r.status,200);
  const b=Buffer.from(await r.arrayBuffer());assert.equal(b.readUInt32BE(16),1200);assert.equal(b.readUInt32BE(20),630);
 }
});
