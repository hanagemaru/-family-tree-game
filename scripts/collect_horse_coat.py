#!/usr/bin/env python3
"""Freeze horse coat colors (毛色) from the infobox of Japanese Wikipedia articles.

Wikidata sitelinks give the jawiki title for each horse QID; the article wikitext
is parsed for the infobox field `色` (older articles: `毛色`). Only the eight standard Japanese coat names
are kept. Anything else stays unknown and the card falls back to its sex color.
Facts only are stored (not article text): QID, coat, article title, revision id.
"""
import argparse, datetime, json, pathlib, re, time, urllib.error, urllib.parse, urllib.request

ROOT=pathlib.Path(__file__).resolve().parents[1]
UA={'User-Agent':'FamilyTreeGame/0.1 (+https://github.com/hanagemaru/-family-tree-game; non-commercial data audit)','Accept':'application/json'}
# Longer names first so 青鹿毛 is not read as 鹿毛 and 栃栗毛 not as 栗毛.
COATS=[('青鹿毛','blue-bay'),('黒鹿毛','dark-bay'),('栃栗毛','dark-chestnut'),('鹿毛','bay'),('青毛','black'),('栗毛','chestnut'),('芦毛','grey'),('白毛','white')]

def get(url,params):
    url=url+'?'+urllib.parse.urlencode(params)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers=UA),timeout=60) as r:
                return json.load(r)
        except (urllib.error.URLError,TimeoutError,ValueError) as exc:
            print(f'request failed (attempt {attempt+1}): {exc}',flush=True)
            if attempt==4: raise
            time.sleep(2**attempt)

def parse_coat(text):
    m=re.search(r'\|\s*毛?色\s*=\s*([^\n]*)',text)
    if not m: return None
    field=re.sub(r'<ref[^>]*>.*?</ref>|<ref[^>]*/>|<[^>]+>|\{\{.*?\}\}|\[\[([^\]|]*\|)?([^\]]*)\]\]',lambda x:x.group(2) or '',m.group(1))
    found=[key for name,key in COATS if name in field]
    # A field naming several coats is ambiguous; keep it unknown.
    names=[name for name,_ in COATS if name in field]
    if len(names)>1:
        # e.g. 黒鹿毛 contains 鹿毛: keep only if the shorter name is a substring of a longer match.
        longest=max(names,key=len)
        if any(n not in longest for n in names): return None
        return dict(COATS)[longest]
    return found[0] if found else None

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--snapshot',type=pathlib.Path,default=ROOT/'data/horse-pedigree.v1.json')
    ap.add_argument('--output-source',type=pathlib.Path,default=ROOT/'data/source/wikipedia-coat-2026-12-01.json')
    ap.add_argument('--output-module',type=pathlib.Path,default=ROOT/'src/horse-coat-data.js')
    args=ap.parse_args()
    horses=json.loads(args.snapshot.read_text(encoding='utf-8'))['horses']
    ids=sorted({h['id'] for h in horses})
    titles={}
    for i in range(0,len(ids),50):
        chunk=ids[i:i+50]
        data=get('https://www.wikidata.org/w/api.php',{'action':'wbgetentities','ids':'|'.join(chunk),'props':'sitelinks','sitefilter':'jawiki','format':'json'})
        for qid,ent in data.get('entities',{}).items():
            t=ent.get('sitelinks',{}).get('jawiki',{}).get('title')
            if t: titles[qid]=t
        time.sleep(.3)
    print(f'jawiki articles for {len(titles)}/{len(ids)} horses',flush=True)
    by_title={t:q for q,t in titles.items()}
    coats={}
    debug_left=[6]
    items=list(by_title)
    for i in range(0,len(items),20):
        chunk=items[i:i+20]
        data=get('https://ja.wikipedia.org/w/api.php',{'action':'query','prop':'revisions','rvprop':'content|ids','rvslots':'main','titles':'|'.join(chunk),'format':'json','formatversion':'2','redirects':'1'})
        q=data.get('query',{})
        redirect={r['to']:r['from'] for r in q.get('redirects',[])}
        norm={n['to']:n['from'] for n in q.get('normalized',[])}
        for page in q.get('pages',[]):
            rev=(page.get('revisions') or [None])[0]
            if not rev: continue
            title=page['title']
            origin=norm.get(redirect.get(title,title),redirect.get(title,title))
            qid=by_title.get(origin) or by_title.get(title)
            if not qid: continue
            text=rev['slots']['main']['content']
            coat=parse_coat(text)
            if debug_left[0]>0 and not coat:
                debug_left[0]-=1
                print('DEBUG',title,[l[:90] for l in text.split('\n') if '毛' in l][:4],text[:120].replace('\n','/'),flush=True)
            if coat: coats[qid]={'coat':coat,'title':title,'revid':rev['revid']}
        print(f'Checked {min(i+20,len(items))}/{len(items)}, coats {len(coats)}',flush=True)
        time.sleep(.3)
    name_year={}
    seen={}
    for h in horses:
        k=f"{h['name']}|{h.get('birthYear')}"
        seen[k]=seen.get(k,0)+1
        if h['id'] in coats: name_year[k]=coats[h['id']]['coat']
    name_year={k:v for k,v in name_year.items() if seen[k]==1}
    args.output_source.parent.mkdir(parents=True,exist_ok=True)
    source={'retrievedUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'method':'Wikidata sitelinks (jawiki) + infobox field 毛色 in the article wikitext',
            'license':'Facts extracted from Japanese Wikipedia (CC BY-SA 4.0); no article text stored',
            'coats':dict(sorted(coats.items())),'unresolvedQids':[q for q in ids if q not in coats]}
    args.output_source.write_text(json.dumps(source,sort_keys=True,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    args.output_module.write_text('// Frozen from '+args.output_source.name+' (Japanese Wikipedia infobox, CC BY-SA 4.0; facts only).\n'
      +'export const coatByQid = Object.freeze('+json.dumps({q:c['coat'] for q,c in sorted(coats.items())},ensure_ascii=False,separators=(',',':'))+');\n'
      +'export const coatByNameYear = Object.freeze('+json.dumps(dict(sorted(name_year.items())),ensure_ascii=False,separators=(',',':'))+');\n',encoding='utf-8')
    print(f'COAT_AUDIT {len(coats)}/{len(ids)} coats; unknown {len(ids)-len(coats)}',flush=True)

if __name__=='__main__':
    main()
