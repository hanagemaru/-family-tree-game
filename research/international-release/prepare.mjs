import {readFile,writeFile,cp,rm,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const out='international-preview-dist',base='.release-base',release='research/international-release';
await mkdir(out+'/src/server',{recursive:true});
for(const name of ['gameplay-analytics.js','visitor-analytics.js','server/gameplay-analytics.js','server/ogp-png.js']){
 let s=await readFile(base+'/src/'+name,'utf8');
 if(name==='gameplay-analytics.js')s=s.replaceAll('/games/horse-pedigree/play/','/games/horse-pedigree-international/play/').replace("horse-pedigree:gameplay-session-v1","horse-pedigree-international:gameplay-session-v1").replace("location.search,'horse',","location.search,'horse-international',");
 if(name==='visitor-analytics.js')s=s.replace("'putt', 'sweeper', 'horse'","'putt', 'sweeper', 'horse', 'horse-international'");
 if(name==='server/gameplay-analytics.js')s=s.replace("p.visitor,'horse',","p.visitor,'horse-international',");
 await writeFile(out+'/src/'+name,s);
}
await cp(release+'/international-share.js',out+'/src/international-share.js');
await cp(release+'/render.js',out+'/src/server/intl-render.js');
await rm(out+'/_headers',{force:true});
const css=await readFile(out+'/international.css','utf8');
await writeFile(out+'/international.css',css+'\n.share-preview{display:block;width:100%;height:auto;border:1px solid #c4a05b;border-radius:8px}.share-preview-text{white-space:normal}.sheet-actions a.sheet-btn{text-decoration:none;display:grid;place-items:center}\n');
const {renderInternational}=await import('../../'+out+'/src/server/intl-render.js');
const png=await renderInternational();
const hash=createHash('sha256').update(png).digest('hex').slice(0,12),filename='ogp-'+hash+'.png';
await writeFile(out+'/ogp.png',png);await writeFile(out+'/'+filename,png);
await writeFile(out+'/ogp-manifest.json',JSON.stringify({image:filename,width:1200,height:630}));
const html=await readFile(out+'/index.html','utf8');
await writeFile(out+'/index.html',html.replaceAll('/play/ogp.png','/play/'+filename));
console.log('INTERNATIONAL_FIXED_OGP',filename);
