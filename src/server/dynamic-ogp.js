import {decodeCard,HUB_PLAY,SHARE_PATH,shareText} from '../dynamic-ogp.js';
import {renderCard} from './dynamic-ogp-png.js';
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex','Cache-Control':'public, max-age=60'};
export async function handleDynamicOgp(request,path,mode){
 const fail=(status=404)=>new Response(null,{status,headers:{'Cache-Control':'no-store',...(status===405?{Allow:'GET, HEAD'}:{})}});
 if(mode!=='preview'&&mode!=='production')return fail();
 if(request.method!=='GET'&&request.method!=='HEAD')return fail(405);
 const m=/^([a-z0-9-]{1,48})(\.png)?$/.exec(path.slice(SHARE_PATH.length));
 const card=m&&decodeCard(m[1]);if(!card)return fail();
 if(m[2])return new Response(request.method==='HEAD'?null:await renderCard(card),{headers:{...headers,'Content-Type':'image/png'}});
 const url=new URL(request.url),base=url.pathname.startsWith(HUB_PLAY)?HUB_PLAY:'/';
 const page=new URL(base.slice(0,-1)+SHARE_PATH+m[1],url.origin);
 const play=new URL(mode==='production'?HUB_PLAY:base,mode==='production'?'https://hanage.app':url.origin);
 play.search=new URLSearchParams({utm_source:'share',utm_medium:'share'}).toString();
 const [title,description]=shareText(card).split('\n');
 const meta=(name,value)=>'<meta '+(name.startsWith('twitter:')?'name':'property')+'="'+name+'" content="'+escape(value)+'">';
 const html='<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title>'
  +meta('og:type','website')+meta('og:url',page.href)+meta('og:title',title)+meta('og:description',description)
  +meta('og:image',page.href+'.png')+meta('og:image:type','image/png')+meta('og:image:width','1200')+meta('og:image:height','630')
  +meta('twitter:card','summary_large_image')+meta('twitter:title',title)+meta('twitter:description',description)+meta('twitter:image',page.href+'.png')
  +'</head><body><a id="play" href="'+escape(play.href)+'">ゲームを開く</a><script>location.replace(document.getElementById("play").href);</script></body></html>';
 return new Response(request.method==='HEAD'?null:html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'sha256-SX/sKNpKxbsQ25fsXsSFb+mbRNEDpX4r+79YNh7hoOs='; base-uri 'none'; frame-ancestors 'none'"}});
}
