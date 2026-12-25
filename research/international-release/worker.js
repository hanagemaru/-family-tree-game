import {receiveGameplay} from '../../international-preview-dist/src/server/gameplay-analytics.js';
import {renderInternational} from '../../international-preview-dist/src/server/intl-render.js';
import {decodeCard,shareText,PLAY,SHARE} from '../../international-preview-dist/src/international-share.js';
const prefix=PLAY.slice(0,-1),origin='https://hanage.app';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const empty=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
export async function handle(request,env){
 const url=new URL(request.url);
 if(url.hostname!=='hanage.app')return empty(404);
 if(url.pathname===prefix)return Response.redirect(origin+PLAY+url.search,308);
 if(!url.pathname.startsWith(PLAY))return empty(404);
 const path=url.pathname.slice(prefix.length);
 if(path==='/api/gameplay-events')return request.method==='POST'?receiveGameplay(request,env):empty(405);
 if(path.startsWith(SHARE)){
  if(!['GET','HEAD'].includes(request.method))return empty(405);
  const m=/^([a-z0-9-]{1,48})(\.png)?$/.exec(path.slice(SHARE.length)),card=m&&decodeCard(m[1]);if(!card)return empty(404);
  const headers={'Cache-Control':'public,max-age=60','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex','Referrer-Policy':'no-referrer'};
  if(m[2])return new Response(request.method==='HEAD'?null:await renderInternational(card),{headers:{...headers,'Content-Type':'image/png'}});
  const page=origin+prefix+SHARE+m[1],play=origin+PLAY+'?utm_source=x&utm_medium=share',[title,description]=shareText(m[1]).split('\n');
  const meta=(k,v)=>'<meta '+(k.startsWith('twitter:')?'name':'property')+'="'+k+'" content="'+escape(v)+'">';
  const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title>'+meta('og:type','website')+meta('og:url',page)+meta('og:title',title)+meta('og:description',description)+meta('og:image',page+'.png')+meta('og:image:width','1200')+meta('og:image:height','630')+meta('twitter:card','summary_large_image')+meta('twitter:title',title)+meta('twitter:description',description)+meta('twitter:image',page+'.png')+'</head><body><a id="play" href="'+escape(play)+'">Play Thoroughbred Pedigree Puzzle</a><script>location.replace(document.getElementById("play").href);</script></body></html>';
  return new Response(request.method==='HEAD'?null:html,{headers:{...headers,'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'sha256-SX/sKNpKxbsQ25fsXsSFb+mbRNEDpX4r+79YNh7hoOs='; base-uri 'none'; frame-ancestors 'none'"}});
 }
 if(path.startsWith('/api/')||!['GET','HEAD'].includes(request.method))return empty(404);
 const asset=new URL(request.url);asset.pathname=path;
 return env.ASSETS.fetch(new Request(asset,request));
}
export default {fetch:handle};
