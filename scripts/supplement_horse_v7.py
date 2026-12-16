#!/usr/bin/env python3
"""Incremental v7 enrichment, preserving the original snapshot on the branch.
Retry only previously unresolved race names; verify facts, then add profiles.
Never fabricate missing IDs. Photos use the existing free-license collector.
"""
import collections, concurrent.futures, datetime as dt, hashlib, json, pathlib, re, time
from urllib.parse import unquote, urlparse, quote
import collect_horse_v7 as v
import collect_horse_media as photos
from collect_horse_profiles import wiki_infobox_facts

def canonical_race(s):
    s=re.sub(r'\s*[（(](?:Jpn|G)[ⅠⅡⅢI123]+[）)]\s*$','',s).strip()
    return {'日本ダービー':'東京優駿','ジャパンC':'ジャパンカップ','ヴィクトリアM':'ヴィクトリアマイル','天皇賞(春)':'天皇賞（春）','天皇賞(秋)':'天皇賞（秋）'}.get(s,s)

def supplement():
    snap=v.read('data/horse-pedigree.v7.json');fame=v.read('data/horse-fame.v7.json');prof=v.read('data/horse-profiles.v7.json');audit=v.read('data/horse-v7-audit.json')
    if audit.get('supplementVersion')==2:
        print('V7_SUPPLEMENT_REUSE',snap['version'],flush=True)
        return
    cutoff=dt.date.fromisoformat(audit['cutoff']);old_rows={h['id']:h for h in fame['horses']}
    old_named={h['id'] for h in snap['horses'] if h.get('named')}
    unresolved=audit.get('unresolved',{})
    targets={v.norm(n) for n in unresolved}
    for n in unresolved:
        if '同着' in n:
            targets.update(v.norm(x) for x in re.split(r'\s+',re.sub(r'(?:※|注記[:：]?)\s*同着.*$','',n).strip()) if v.validname(x))
    ev=[x for x in v.races(cutoff) if v.norm(x['name']) in targets]
    byid,by_event,ents,wp=v.build_graph(snap,ev,cutoff)
    remaining=dict(v.AUDIT['unresolved'])
    for name,row in unresolved.items():
        if '同着' in name:
            split=[v.norm(x) for x in re.split(r'\s+',re.sub(r'(?:※|注記[:：]?)\s*同着.*$','',name).strip()) if v.validname(x)]
            if not split or any(not any(v.norm(x['name'])==n for x in ev) for n in split):
                remaining[name]=row
        elif not any(v.norm(x['name'])==v.norm(name) for x in ev):
            remaining[name]=row
    first=dt.date.fromisoformat(fame['period']['from']);end=dt.date.fromisoformat(fame['period']['through'])
    named=sorted((h for h in byid.values() if h.get('named')),key=lambda h:h['id'])
    def update(h):
        id=h['id'];old=old_rows.get(id)
        if old:r=dict(old)
        else:
            ent=ents.get(id,{});sl=ent.get('sitelinks',{});link=(None,None)
            if 'jawiki' in sl:link=('ja.wikipedia.org',sl['jawiki']['title'])
            elif id in wp:link=('ja.wikipedia.org',wp[id]['title'])
            elif 'enwiki' in sl:link=('en.wikipedia.org',sl['enwiki']['title'])
            a,b=v.fame_views(link,first,end)
            r={'id':id,'views12m':a,'views90d':b,'g1Wins':0,'g2g3Wins':0,'lastG1Year':None,'jraHall':h['name'] in v.JRA_HALL_NAMES,'articleUrl':('https://'+link[0]+'/wiki/'+quote(link[1].replace(' ','_'))) if all(link) else None}
        wins=[x for x in by_event[id] if x['position']==1];gi=[x for x in wins if x['grade']==1]
        # The only recovered wins are names omitted in the first pass, including a dead heat.
        if wins:
            p=prof['horses'].setdefault(id,{'name':h['name'],'majorWins':[],'raceRecord':None,'description':'','sources':[]})
            known={(canonical_race(x['race']),x.get('year')) for x in p.get('majorWins',[])}
            for x in sorted(wins,key=lambda x:(x['grade'],-x['year'])):
                race=canonical_race(x['race']);key=(race,x['year'])
                if key not in known:
                    r['g1Wins' if x['grade']==1 else 'g2g3Wins']+=1
                    p['majorWins'].append({'race':race,'year':x['year']});known.add(key)
                if x['source'] not in {s['url'] for s in p['sources']}:p['sources'].append({'label':x['provider']+'（競走結果）','url':x['source']})
            if gi:r['lastG1Year']=max([r['lastG1Year'] or 0]+[x['year'] for x in gi])
        return r
    # Preserve original pageview measurements and fetch only new QIDs.
    rows=[update(h) for h in named]
    idmap={h['id']:h for h in named};byf={x['id']:x for x in rows}
    # Read only identity-verified article infoboxes. No copied prose, no parent names in profiles.
    targets_by_site=collections.defaultdict(dict)
    for h in named:
        p=prof['horses'].get(h['id'],{})
        if p.get('raceRecord') and p.get('majorWins'):continue
        url=byf[h['id']].get('articleUrl') or h.get('wikiSource')
        if not url:continue
        u=urlparse(url)
        if u.hostname in ('ja.wikipedia.org','en.wikipedia.org') and u.path.startswith('/wiki/'):
            targets_by_site[u.hostname][unquote(u.path[6:]).replace('_',' ')]=h['id']
    stats=collections.Counter()
    for site,lookup in targets_by_site.items():
        for batch in v.chunks(sorted(lookup),25):
            try:
                query=v.api('https://'+site+'/w/api.php',{'action':'query','prop':'pageprops|revisions','ppprop':'wikibase_item','rvprop':'ids|content','rvslots':'main','titles':'|'.join(batch),'redirects':'1','format':'json','formatversion':'2'}).get('query',{})
                allowed={lookup[t] for t in batch}
                for page in query.get('pages',[]):
                    id=page.get('pageprops',{}).get('wikibase_item')
                    if id not in allowed or not page.get('revisions'):continue
                    raw=page['revisions'][0].get('slots',{}).get('main',{}).get('content','')
                    if not raw:continue
                    stats['checked']+=1
                    record,medals=wiki_infobox_facts(raw,site[:2])
                    if not record and not medals:continue
                    p=prof['horses'].setdefault(id,{'name':idmap[id]['name'],'majorWins':[],'raceRecord':None,'description':'','sources':[]})
                    if record and not p.get('raceRecord'):p['raceRecord']=record;stats['recordsAdded']+=1
                    known={(canonical_race(x['race']),x.get('year')) for x in p.get('majorWins',[])}
                    before=len(known)
                    for x in medals:
                        key=(canonical_race(x['race']),x.get('year'))
                        if key not in known and len(p['majorWins'])<8:p['majorWins'].append({'race':key[0],'year':key[1]});known.add(key)
                    if len(known)>before:stats['winsAdded']+=1
                    url='https://'+site+'/wiki/'+quote(page['title'].replace(' ','_'))
                    if url not in {s['url'] for s in p['sources']}:p['sources'].append({'label':'Wikipedia（QID照合済み競走馬情報欄）','url':url})
            except Exception as e:v.err('profile '+site,e)
            time.sleep(.3)
    for p in prof['horses'].values():
        dedup={}
        for x in p.get('majorWins',[]):
            k=(canonical_race(x['race']),x.get('year'))
            dedup.setdefault(k,{'race':k[0],'year':k[1]})
        p['majorWins']=list(dedup.values())
    # Preserve snapshot identity if the actual pedigree/fame did not change.
    horses=sorted(byid.values(),key=lambda x:x['id'])
    digest=hashlib.sha256(json.dumps([horses,rows],sort_keys=True,ensure_ascii=False).encode()).hexdigest()[:16]
    version='wikidata-pedigree-v7-'+digest
    snap['horses']=horses;snap['version']=version;fame['horses']=rows;fame['pedigreeVersion']=version
    prof['pedigreeVersion']=version
    prof['sourceMethod']='Existing source-linked facts + official race results + QID-verified Wikipedia infobox facts; no copied prose.'
    coverage={'named':len(named),'withProfileFacts':sum(bool((p:=prof['horses'].get(h['id'],{})).get('majorWins') or p.get('raceRecord') or p.get('description')) for h in named),'withRaceRecord':sum(bool(prof['horses'].get(h['id'],{}).get('raceRecord')) for h in named),'withWins':sum(bool(prof['horses'].get(h['id'],{}).get('majorWins')) for h in named)}
    prof['coverage']=coverage
    base=v.read('data/horse-pedigree.v1.json');base_ids={x['id'] for x in base['horses'] if x.get('named')}
    audit.update(version=version,named=len(named),newNamed=len(named)-len(base_ids),newRecent=sum(h['id'] not in base_ids and h['birthYear']>=cutoff.year-6 for h in named),newRecentG1Winners=sum(h['id'] not in base_ids and (byf[h['id']].get('lastG1Year') or 0)>=cutoff.year-2 for h in named),viewsMeasured=sum(r['views12m'] is not None for r in rows),unresolved=remaining,unresolvedCount=len(remaining),supplementVersion=2,profileCoverage=coverage,supplement={'previousUnresolved':len(unresolved),'remainingUnresolved':len(remaining),'addedNamed':len({h['id'] for h in named}-old_named),'profile':dict(stats),'errors':v.AUDIT['errors'],'conflicts':v.AUDIT['conflicts']})
    audit['birthCounts']={str(y):sum(h['birthYear']==y for h in named) for y in range(2015,cutoff.year+1)}
    for path,data in [('data/horse-pedigree.v7.json',snap),('data/horse-fame.v7.json',fame),('data/horse-profiles.v7.json',prof),('data/horse-v7-audit.json',audit)]:v.write(path,data)
    print('V7_SUPPLEMENT',json.dumps({'named':len(named),'unresolved':len(remaining),'profile':coverage,'supplement':audit['supplement']},ensure_ascii=False),flush=True)

def photo_pass():
    snap=v.read('data/horse-pedigree.v7.json');audit=v.read('data/horse-v7-audit.json');old=v.read('data/horse-media.v1.json')
    path=v.ROOT/'data/horse-media.v7.json'
    if path.exists() and audit.get('photoDatasetVersion')==snap['version']:
        print('V7_PHOTO_REUSE',snap['version'],flush=True);return
    photos.DATA=v.ROOT/'data/horse-pedigree.v7.json'
    photos.MEDIA=v.ROOT/'artifacts/horse-media-v7-candidates.json'
    photos.REPORT=v.ROOT/'artifacts/horse-media-v7-report.md'
    photos.MEDIA.parent.mkdir(exist_ok=True)
    photos.main()
    collected=json.loads(photos.MEDIA.read_text('utf8'))
    known={h['id'] for h in snap['horses'] if h.get('named')}
    approved={id:p for id,p in old['horses'].items() if id in known}
    used={p['filename']:id for id,p in approved.items()}
    for id,p in collected['horses'].items():
        if id not in approved and p['filename'] not in used:
            approved[id]=p;used[p['filename']]=id
    collected['horses']=approved
    collected['datasetVersion']=snap['version']
    v.write('data/horse-media.v7.json',collected)
    audit['photoDatasetVersion']=snap['version']
    audit['photoCoverage']={'approved':len(approved),'new':len(approved)-len(old['horses']),'named':audit['named']}
    v.write('data/horse-v7-audit.json',audit)
    print('V7_PHOTO_COMPLETE',json.dumps(audit['photoCoverage']),flush=True)
if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser();p.add_argument('--photos-only',action='store_true');p.add_argument('--facts-only',action='store_true');a=p.parse_args()
    if not a.photos_only:supplement()
    if not a.facts_only:photo_pass()
