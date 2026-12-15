#!/usr/bin/env python3
"""Build a dated v7 preview from public race-result facts and Wikimedia IDs.
No guessed pedigree links, no copying race descriptions or images. Frozen v6 untouched.
"""
import argparse, calendar, collections, concurrent.futures, datetime as dt, hashlib, json, pathlib, re, threading, time, unicodedata
from urllib.parse import quote, urlencode, urljoin
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from bs4 import BeautifulSoup
from harvest_wikipedia_dams import clean_mother
from collect_horse_fame import JRA_HALL_NAMES

ROOT=pathlib.Path(__file__).resolve().parents[1]
UA='HanageHorsePedigree/1.0 (https://hanage.app; github.com/hanagemaru/-family-tree-game)'
WIKI='https://ja.wikipedia.org/w/api.php'
WD='https://www.wikidata.org/w/api.php'
VIEWS='https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article'
JRA='https://www.jra.go.jp'
NAR='https://www.keiba.go.jp'
QID=re.compile(r'^Q[1-9]\d*$')
AUDIT={'pages':{},'unresolved':{},'conflicts':[],'errors':[]}
lock=threading.Lock()
def read(p):return json.loads((ROOT/p).read_text(encoding='utf8'))
def write(p,x):
    p=ROOT/p;p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n',encoding='utf8')
def err(label,e):
    with lock:AUDIT['errors'].append({'source':label,'reason':str(e)[:250]})
def fetch(url,params=None,attempts=3):
    if params:url+='?'+urlencode(params)
    for k in range(attempts):
        try:
            req=Request(url,headers={'User-Agent':UA,'Accept':'*/*'})
            with urlopen(req,timeout=25) as f:return f.read()
        except HTTPError as e:
            if e.code==404:raise
            if e.code not in (429,500,502,503,504) or k+1==attempts:raise
            time.sleep(min(60,max(3*2**k,int(e.headers.get('Retry-After','0')) if e.headers.get('Retry-After','').isdigit() else 0)))
        except (URLError,TimeoutError):
            if k+1==attempts:raise
            time.sleep(2**k)
def api(url,params):return json.loads(fetch(url,params))
def norm(s):return re.sub(r'\s+','',unicodedata.normalize('NFKC',str(s or '')).strip())
def nm(s):return re.sub(r'[\s　]*[（(]競走馬(?:[^）)]*)[）)]$','',unicodedata.normalize('NFKC',s)).strip()
def chunks(xs,n):return [xs[i:i+n] for i in range(0,len(xs),n)]
def validname(s):return bool(2<=len(s)<=80 and re.search(r'[ァ-ヺぁ-ん一-龯A-Za-z]',s) and not re.search(r'[<>|{}]|(?:優勝馬|馬名|未定|中止|着順|レース結果|^[-―ー]+$)',s))
def grade(s):
    s=norm(s).upper().replace('JPN','G').replace('Ｇ','G')
    m=re.search(r'G(?:III|II|I|[123])(?![A-Z0-9])',s)
    return {'GI':1,'G1':1,'GII':2,'G2':2,'GIII':3,'G3':3}.get(m.group()) if m else None
def date_of(s,y):
    m=re.search(r'(\d{1,2})\s*(?:月|/)\s*(\d{1,2})',unicodedata.normalize('NFKC',s))
    if not m:return None
    try:return dt.date(y,*map(int,m.groups()))
    except ValueError:return None
def txt(c):return ' '.join(c.stripped_strings)
def cell_grade(c):return grade(txt(c)+' '+ ' '.join(i.get('alt','') for i in c.find_all('img')))
def soup(url):return BeautifulSoup(fetch(url),'html.parser')
def parse_table(url,y,mode,cutoff):
    doc=soup(url);rows=[];links=[];last_date=None
    for tr in doc.find_all('tr'):
        cells=tr.find_all(['td','th'],recursive=False)
        if not cells:continue
        c=[txt(x) for x in cells];d=date_of(c[0],y)
        if d:last_date=d
        if mode in ('jra1','jra23'):
            if not d or d>cutoff or len(c)<6:continue
            course=next((i for i in range(2,min(len(c)-1,6)) if re.search(r'(?:芝|ダート|ダ|障)\s*[\d,，]',unicodedata.normalize('NFKC',c[i]))),None)
            if course is None:continue
            g=1 if mode=='jra1' else cell_grade(cells[1])
            if not g or mode=='jra23' and g==1:continue
            race=c[1];horse=nm(c[course+1])
            if not validname(horse):continue
            # A tied first place is two official winners, not one horse name.
            winners=re.split(r'\s+',re.sub(r'(?:※|注記[:：]?)\s*同着.*$','',horse).strip()) if '同着' in horse else [horse]
            for winner in winners:
                if validname(winner):rows.append({'name':winner,'race':race,'grade':g,'year':y,'date':str(d),'position':1,'source':url,'provider':'JRA'})
            if mode=='jra1' and y>=cutoff.year-2:
                for a in tr.find_all('a',href=True):
                    h=urljoin(url,a['href'])
                    if h.startswith(JRA+'/datafile/seiseki/g1/') and '/result/' in h and h.endswith('.html'):
                        links.append((h,d,race));break
        elif mode=='nar':
            if not d or d>cutoff or len(c)<5:continue
            g=grade(c[3])
            if not g or g!=1 and y<cutoff.year-4:continue
            for i in range(4,min(len(c),7 if g==1 and y>=cutoff.year-2 else 5)):
                horse=nm(re.sub(r'\s*\d{2,3}\s*$','',c[i]))
                if validname(horse):rows.append({'name':horse,'race':c[2],'grade':g,'year':y,'date':str(d),'position':i-3,'source':url,'provider':'NAR'})
        elif mode=='overseas':
            if not last_date or last_date>cutoff or len(c)<7:continue
            horse=nm(c[-7]);race=c[-4];g=grade(race);m=re.fullmatch(r'(\d+)着',norm(c[-1]))
            if not m or not validname(horse) or g!=1:continue
            pos=int(m.group(1))
            if pos!=1 and not (y>=cutoff.year-2 and pos<=3):continue
            rows.append({'name':horse,'race':race,'grade':g,'year':y,'date':str(last_date),'position':pos,'source':url,'provider':'JRA海外'})
    return rows,links
def parse_top3(item):
    url,d,race=item;out=[];name_i=None;pos_i=None
    for tr in soup(url).find_all('tr'):
        cells=tr.find_all(['td','th'],recursive=False);c=[txt(x) for x in cells]
        if '馬名' in c and '着順' in c:name_i=c.index('馬名');pos_i=c.index('着順');continue
        if name_i is None or len(c)<=max(name_i,pos_i):continue
        m=re.fullmatch(r'[23]',norm(c[pos_i]));horse=nm(c[name_i])
        if m and validname(horse):out.append({'name':horse,'race':race,'grade':1,'year':d.year,'date':str(d),'position':int(m.group()),'source':url,'provider':'JRA'})
    return out
def races(cutoff):
    jobs=[]
    for y in range(2002,cutoff.year+1):
        jobs.append((f'{JRA}/datafile/seiseki/replay/{y}/g1.html',y,'jra1',cutoff))
        jobs.append((f'{JRA}/keiba/overseas/historia/{y}.html',y,'overseas',cutoff))
        if y>=cutoff.year-4:jobs.append((f'{JRA}/datafile/seiseki/replay/{y}/jyusyo.html',y,'jra23',cutoff))
        if y>=2020:jobs.append((f'{NAR}/dirtgraderace/{y}/rating/dirtgraderacerating/index.html',y,'nar',cutoff))
    rows=[];links=[]
    def load(job):
        try:return job,parse_table(*job),None
        except Exception as e:return job,([],[]),str(e)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for job,(rs,ls),e in ex.map(load,jobs):
            url,y,mode,_=job;AUDIT['pages'][url]={'mode':mode,'rows':len(rs),'error':e}
            if e:err(url,e)
            rows.extend(rs);links.extend(ls)
    # Only static linked results are accessed; unparseable or missing results are logged.
    def load_top(item):
        try:return parse_top3(item)
        except Exception as e:err(item[0],e);return []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
        for rs in ex.map(load_top,list(dict.fromkeys(links))):rows.extend(rs)
    # Avoid duplicate overseas/date rows and repeated entries from multiple tables.
    dedup={(norm(x['name']),x['provider'],x['date'],norm(x['race']),x['position']):x for x in rows}
    out=list(dedup.values())
    AUDIT['raceFactsByProvider']=dict(collections.Counter(x['provider'] for x in out))
    AUDIT['jraG1Years']=sorted({x['year'] for x in out if x['provider']=='JRA' and x['grade']==1 and x['position']==1})
    AUDIT['jraG1Latest']=max((x['date'] for x in out if x['provider']=='JRA' and x['grade']==1 and x['position']==1),default=None)
    if len([x for x in out if x['provider']=='JRA' and x['year']==cutoff.year and x['grade']==1 and x['position']==1])<10:
        raise RuntimeError('Current-year JRA result list is incomplete; refuse release')
    print('V7_RACES',json.dumps({'total':len(out),'sources':AUDIT['raceFactsByProvider'],'latest':AUDIT['jraG1Latest']},ensure_ascii=False),flush=True)
    return out
def claim_ids(ent,p):
    vals=[]
    for x in ent.get('claims',{}).get(p,[]):
        if x.get('rank')=='deprecated':continue
        v=x.get('mainsnak',{}).get('datavalue',{}).get('value',{})
        if isinstance(v,dict) and QID.fullmatch(v.get('id','')):vals.append(v['id'])
    return list(dict.fromkeys(vals))
def year_of(ent):
    ys=set()
    for x in ent.get('claims',{}).get('P569',[]):
        if x.get('rank')=='deprecated':continue
        v=x.get('mainsnak',{}).get('datavalue',{}).get('value',{})
        m=re.match(r'^\+?(\d{4})-',v.get('time','')) if isinstance(v,dict) else None
        if m and v.get('precision',9)>=9:ys.add(int(m.group(1)))
    return next(iter(ys)) if len(ys)==1 else None
def wiki_pages(titles):
    """Resolve exact Wikipedia titles/redirects to QIDs and literal infobox facts."""
    result={};requested=list(dict.fromkeys(titles))
    for batch in chunks(requested,30):
        try:data=api(WIKI,{'action':'query','prop':'pageprops|revisions','ppprop':'wikibase_item','rvprop':'ids|content','rvslots':'main','titles':'|'.join(batch),'redirects':'1','format':'json','formatversion':'2'}).get('query',{})
        except Exception as e:err('jawiki titles',e);continue
        aliases={x['from']:x['to'] for x in data.get('normalized',[])+data.get('redirects',[])}
        pages={p['title']:p for p in data.get('pages',[]) if 'missing' not in p}
        for title in batch:
            target=title
            for _ in range(5):
                if target not in aliases:break
                target=aliases[target]
            p=pages.get(target)
            if not p:continue
            id=p.get('pageprops',{}).get('wikibase_item','')
            if not QID.fullmatch(id):continue
            rev=(p.get('revisions') or [{}])[0]
            lead=re.split(r'(?m)^==[^=]',rev.get('slots',{}).get('main',{}).get('content',''),maxsplit=1)[0][:26000]
            fields={}
            for key,pattern in [('sire',r'父|父馬|sire'),('dam',r'母|母馬|dam|mother')]:
                vals=[]
                for m in re.finditer(r'(?im)^\s*\|\s*(?:'+pattern+r')\s*=\s*(.*?)\s*$',lead):
                    val=clean_mother(m.group(1))
                    if val:
                        link=re.search(r'\[\[([^\]|#]+)(?:\|[^\]]+)?\]\]',m.group(1))
                        vals.append((val,link.group(1).strip() if link else val))
                if len(set(vals))==1:fields[key]=vals[0]
            y=None
            for m in re.finditer(r'(?im)^\s*\|\s*(?:生年月日|誕生日|birth_date|生年)\s*=\s*(.*?)\s*$',lead):
                v=re.search(r'\b(18\d\d|19\d\d|20\d\d)\b',m.group(1))
                if v:y=int(v.group(1));break
            if not fields and not re.search(r'競走馬|サラブレッド',lead[:2000]):continue
            result[title]={'id':id,'title':p['title'],'year':y,'fields':fields,'url':'https://ja.wikipedia.org/wiki/'+quote(p['title'].replace(' ','_')),'rev':rev.get('revid')}
        time.sleep(.3)
    return result
def get_entities(ids):
    out={}
    for batch in chunks(sorted(set(ids)),40):
        try:out.update(api(WD,{'action':'wbgetentities','ids':'|'.join(batch),'props':'labels|claims|sitelinks','languages':'ja|en','format':'json'}).get('entities',{}))
        except Exception as e:err('wikidata IDs',e)
        time.sleep(.2)
    return out
def label(ent):return ent.get('labels',{}).get('ja',{}).get('value')
def compatible(h,events):
    return h and isinstance(h.get('birthYear'),int) and all(2<=x['year']-h['birthYear']<=16 for x in events)
def build_graph(base,events,cutoff):
    byid={h['id']:dict(h) for h in base['horses']};byname=collections.defaultdict(list)
    for h in byid.values():
        if h.get('named'):byname[norm(h['name'])].append(h)
    facts=collections.defaultdict(list)
    for x in events:facts[norm(x['name'])].append(x)
    resolved={};unmatched=[]
    for name,ev in sorted(facts.items()):
        matches=[h for h in byname[name] if compatible(h,ev)]
        if len(matches)==1:resolved[name]=matches[0]['id']
        else:unmatched.append(ev[0]['name'])
    # Prioritize recent GI winners, but collect all eligible names. Exact article title or disambiguated title.
    titles=[t for name in unmatched for t in (name,name+' (競走馬)')]
    wp=wiki_pages(titles)
    # Second pass for a horse with no Wikipedia article: exact Wikidata label,
    # plausible age, and an actual parent claim; never invent a QID or pedigree.
    fallback={}
    for raw in unmatched:
        if raw in wp or raw+' (競走馬)' in wp:continue
        try:
            data=api(WD,{'action':'wbsearchentities','search':raw,'language':'ja','uselang':'ja','type':'item','limit':8,'format':'json'})
            fallback[raw]=[x['id'] for x in data.get('search',[]) if QID.fullmatch(x.get('id','')) and norm(nm(x.get('label','')))==norm(raw)]
        except Exception as e:err('Wikidata exact search '+raw,e)
        time.sleep(.15)
    ents=get_entities([p['id'] for p in wp.values()]+[qid for ids in fallback.values() for qid in ids])
    wiki_byid={p['id']:p for p in wp.values()}
    def add_row(id,ent=None,p=None,expected=None):
        existing=byid.get(id);ent=ent or {};p=p or {}
        if existing and existing.get('named'):return existing
        name=nm(label(ent) or (p.get('title') or '') or expected or '')
        y=year_of(ent) or p.get('year')
        # Named nodes must have a plausible year and a real Japanese display name.
        if not validname(name) or not isinstance(y,int) or not 1700<=y<=cutoff.year:
            if existing:return existing
            byid[id]={'id':id,'name':id,'named':False,'birthYear':None,'sire':None,'dam':None,'lineages':[],'source':'https://www.wikidata.org/wiki/'+id}
            return byid[id]
        h={'id':id,'name':name,'birthYear':y,'named':True,'sire':None,'dam':None,'lineages':[],'source':'https://www.wikidata.org/wiki/'+id}
        sx=claim_ids(ent,'P21')
        if sx==['Q6581097'] or sx==['Q44148']:h['sex']='male'
        if sx==['Q6581072'] or sx==['Q43445']:h['sex']='female'
        if p.get('url'):h['wikiSource']=p['url'];h['wikiRevision']=p.get('rev')
        byid[id]=h;return h
    # Check identity using event-age, exact name, QID and infobox or parent claim.
    for raw in unmatched:
        name=norm(raw);ev=facts[name]
        options={p['id']:p for t in (raw,raw+' (競走馬)') if (p:=wp.get(t))}
        candidates=[]
        for id,p in options.items():
            e=ents.get(id,{})
            if norm(nm(label(e) or p['title']))!=name and norm(nm(p['title']))!=name:continue
            y=year_of(e) or p.get('year')
            if not compatible({'birthYear':y},ev) or not (p['fields'] or claim_ids(e,'P22') or claim_ids(e,'P25')):continue
            candidates.append((id,p,e))
        if not candidates:
            for id in fallback.get(raw,[]):
                e=ents.get(id,{})
                if norm(nm(label(e) or ''))==name and compatible({'birthYear':year_of(e)},ev) and (claim_ids(e,'P22') or claim_ids(e,'P25')):
                    candidates.append((id,{},e))
        if len(candidates)==1:
            id,p,e=candidates[0];h=add_row(id,e,p,raw)
            if h.get('named'):resolved[name]=id
        if name not in resolved:AUDIT['unresolved'][raw]={'events':len(ev),'latest':max(x['date'] for x in ev),'g1Winner':any(x['grade']==1 and x['position']==1 for x in ev)}
    # Expand two parent generations, never overwrite a conflicting existing relationship.
    frontier=set(resolved.values())-set(h['id'] for h in base['horses'] if h.get('named') and h.get('sire') and h.get('dam'))
    # For newly resolved horses, resolve literal parent titles from the QID-matched infobox.
    for depth in range(3):
        if not frontier:break
        ents.update(get_entities(frontier-set(ents)))
        # Fetch QID-matched infoboxes of new parents only when missing named labels or claims.
        need=[]
        for id in sorted(frontier):
            e=ents.get(id,{})
            if id not in wiki_byid:
                title=e.get('sitelinks',{}).get('jawiki',{}).get('title')
                if title and (not year_of(e) or not claim_ids(e,'P22') or not claim_ids(e,'P25')):need.append(title)
        more=wiki_pages(need)
        wiki_byid.update({p['id']:p for p in more.values()})
        parent_titles=[]
        for id in sorted(frontier):
            p=wiki_byid.get(id,{})
            for key,prop in [('sire','P22'),('dam','P25')]:
                if not claim_ids(ents.get(id,{}),prop) and key in p.get('fields',{}):
                    parent_titles.append(p['fields'][key][1])
        parents_wp=wiki_pages(list(dict.fromkeys(parent_titles)))
        wiki_byid.update({p['id']:p for p in parents_wp.values()})
        parent_ids=set()
        choices={}
        for id in sorted(frontier):
            e=ents.get(id,{});p=wiki_byid.get(id,{})
            child=add_row(id,e,p)
            if not child.get('named'):continue
            for key,prop in [('sire','P22'),('dam','P25')]:
                vals=claim_ids(e,prop)
                if len(vals)>1:
                    AUDIT['conflicts'].append({'id':id,'field':key,'values':vals});continue
                chosen=vals[0] if vals else None;src='https://www.wikidata.org/wiki/'+id
                if not chosen and key in p.get('fields',{}):
                    raw,title=p['fields'][key];matched=parents_wp.get(title)
                    if matched and norm(nm(matched['title']))==norm(raw):
                        chosen=matched['id'];src=p['url']
                    else:
                        exact=[x for x in byid.values() if x.get('named') and norm(x['name'])==norm(raw) and isinstance(x.get('birthYear'),int) and 3<=child['birthYear']-x['birthYear']<=40]
                        if len(exact)==1:chosen=exact[0]['id'];src=p['url']
                if not chosen or chosen==id:continue
                if child.get(key) and child[key]!=chosen:
                    AUDIT['conflicts'].append({'id':id,'field':key,'existing':child[key],'observed':chosen});continue
                choices[id,key]=(chosen,src);parent_ids.add(chosen)
        ents.update(get_entities(parent_ids-set(ents)))
        for parent in sorted(parent_ids):add_row(parent,ents.get(parent),wiki_byid.get(parent))
        next_frontier=set()
        for (id,key),(parent,src) in choices.items():
            child=byid[id];p=byid[parent]
            if p.get('named') and not 3<=child['birthYear']-p['birthYear']<=40:
                AUDIT['conflicts'].append({'id':id,'field':key,'parent':parent,'reason':'age'});continue
            if child.get('dam' if key=='sire' else 'sire')==parent:continue
            if not child.get(key):child[key]=parent;child.setdefault('parentSources',{})[key]=src
            if depth<2 and p.get('named') and (not p.get('sire') or not p.get('dam')):next_frontier.add(parent)
        frontier=next_frontier
    # Existing parents remain unchanged; new named IDs without a known path are retained but generator excludes them.
    by_event=collections.defaultdict(list)
    for name,id in resolved.items():by_event[id].extend(facts[name])
    AUDIT['resolvedRaceNames']=len(resolved);AUDIT['raceNames']=len(facts)
    return byid,by_event,ents,wiki_byid
def fame_views(link,first,last):
    project,title=link
    if not project or not title:return None,None
    url=f'{VIEWS}/{quote(project,safe="")}/all-access/user/{quote(title.replace(" ","_"),safe="")}/monthly/{first:%Y%m%d}00/{last:%Y%m%d}00'
    try:
        items=json.loads(fetch(url,attempts=2)).get('items',[])
        vals=[x['views'] for x in sorted(items,key=lambda x:x['timestamp']) if isinstance(x.get('views'),int)]
        return (sum(vals),sum(vals[-3:])) if vals else (None,None)
    except HTTPError as e:
        if e.code!=404:err('Wikimedia pageviews '+title,e)
        return None,None
    except Exception as e:err('Wikimedia pageviews '+title,e);return None,None
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--cutoff',default='2026-12-15');args=ap.parse_args()
    cutoff=dt.date.fromisoformat(args.cutoff)
    base=read('data/horse-pedigree.v1.json');old=read('data/horse-fame-2026-10.v1.json');old_fame={x['id']:x for x in old['horses']}
    profiles=read('data/horse-profiles.v1.json');events=races(cutoff)
    byid,by_event,ents,wp=build_graph(base,events,cutoff)
    named=[h for h in byid.values() if h.get('named')]
    recent_new=[h for h in named if h['id'] not in old_fame and h['birthYear']>=cutoff.year-6]
    latest_winners=[h for h in named if h['id'] not in old_fame and any(x['grade']==1 and x['position']==1 and x['year']>=cutoff.year-2 for x in by_event[h['id']])]
    AUDIT['named']=len(named);AUDIT['newNamed']=sum(h['id'] not in old_fame for h in named)
    AUDIT['newRecent']=len(recent_new);AUDIT['newRecentG1Winners']=len(latest_winners)
    AUDIT['addedRecentG1Names']=sorted(h['name'] for h in latest_winners)
    print('V7_GRAPH',json.dumps({k:AUDIT[k] for k in ['named','newNamed','newRecent','newRecentG1Winners','addedRecentG1Names']},ensure_ascii=False),flush=True)
    if len(recent_new)<10 or len(latest_winners)<5:raise RuntimeError('Too few verified recent horses; refuse to publish unchanged data')
    end=cutoff.replace(day=1)-dt.timedelta(days=1);first=dt.date(end.year-1+(end.month==12),end.month%12+1,1)
    def article(h):
        id=h['id'];e=ents.get(id,{});sl=e.get('sitelinks',{})
        if 'jawiki' in sl:return ('ja.wikipedia.org',sl['jawiki']['title'])
        if id in wp:return ('ja.wikipedia.org',wp[id]['title'])
        oldrow=old_fame.get(id,{})
        if oldrow.get('article') and oldrow.get('project'):return (oldrow['project'],oldrow['article'])
        if 'enwiki' in sl:return ('en.wikipedia.org',sl['enwiki']['title'])
        return (None,None)
    # One monthly-series call yields both last 12 full months and last 3 full months.
    # Limit concurrency and respect Retry-After. Missing metrics are null, never false zero.
    def measure(h):
        id=h['id'];link=article(h);v12,v3=fame_views(link,first,end)
        time.sleep(.15)
        facts=by_event[id];wins=[x for x in facts if x['position']==1];g1=[x for x in wins if x['grade']==1]
        return {'id':id,'views12m':v12,'views90d':v3,'g1Wins':len(g1),'g2g3Wins':len(wins)-len(g1),'lastG1Year':max((x['year'] for x in g1),default=None),'jraHall':h['name'] in JRA_HALL_NAMES or bool(old_fame.get(id,{}).get('jraHall')),'articleUrl':('https://'+link[0]+'/wiki/'+quote(link[1].replace(' ','_'))) if all(link) else None}
    rows=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        for i,x in enumerate(ex.map(measure,sorted(named,key=lambda h:h['id'])),1):
            rows.append(x)
            if i%100==0:print('V7_VIEWS',i,'/',len(named),flush=True)
    measured=sum(x['views12m'] is not None for x in rows)
    AUDIT['viewsMeasured']=measured;AUDIT['viewPeriod']={'from':str(first),'through':str(end),'recent':'last three complete calendar months'}
    if measured<len(rows)*.45:raise RuntimeError('Insufficient verified pageview coverage for v7')
    # Preserve known profile content, fill new wins using source-linked factual race names only.
    for h in named:
        id=h['id'];events=by_event[id];wins=[x for x in events if x['position']==1]
        if not wins:continue
        entry=profiles['horses'].setdefault(id,{'name':h['name'],'majorWins':[],'raceRecord':None,'description':'','sources':[]})
        existing={(norm(x['race']),x.get('year')) for x in entry.get('majorWins',[])}
        for x in sorted(wins,key=lambda x:(x['grade'],-x['year'],x['race'])):
            race=re.sub(r'^(?:J[・.]?)?G[ⅠⅡⅢI123]+\s*','',x['race']).strip()
            key=(norm(race),x['year'])
            if key not in existing:entry.setdefault('majorWins',[]).append({'race':race,'year':x['year']});existing.add(key)
        sources={x['url'] for x in entry.get('sources',[])}
        for x in wins:
            if x['source'] not in sources:entry.setdefault('sources',[]).append({'label':x['provider']+'（競走結果）','url':x['source']});sources.add(x['source'])
    horses=sorted(byid.values(),key=lambda h:h['id'])
    # Content-addressed data version includes score inputs, preserving reproducible seeds.
    digest=hashlib.sha256(json.dumps([horses,rows],sort_keys=True,ensure_ascii=False).encode()).hexdigest()[:16]
    version='wikidata-pedigree-v7-'+digest
    snapshot={**base,'version':version,'horses':horses,'sources':{**base.get('sources',{}),'v7':'Wikidata QID / verified Wikipedia infobox facts; race facts sourced to JRA and NAR','cutoff':str(cutoff)}}
    fame={'version':'horse-fame-v2','pedigreeVersion':version,'period':{'from':str(first),'through':str(end)},'raceThrough':str(cutoff),'horses':rows}
    AUDIT['version']=version;AUDIT['cutoff']=str(cutoff);AUDIT['unresolvedCount']=len(AUDIT['unresolved'])
    AUDIT['birthCounts']={str(y):sum(h['birthYear']==y for h in named) for y in range(2015,cutoff.year+1)}
    write('data/horse-pedigree.v7.json',snapshot);write('data/horse-fame.v7.json',fame);write('data/horse-profiles.v7.json',profiles);write('data/horse-v7-audit.json',AUDIT)
    print('V7_COLLECTION_COMPLETE',json.dumps({k:AUDIT[k] for k in ['version','named','newNamed','newRecent','newRecentG1Winners','viewsMeasured','unresolvedCount','jraG1Latest','birthCounts']},ensure_ascii=False),flush=True)
if __name__=='__main__':main()
,'',horse).strip()) if '同着' in horse else [horse]
            for winner in winners:
                if validname(winner):rows.append({'name':winner,'race':race,'grade':g,'year':y,'date':str(d),'position':1,'source':url,'provider':'JRA'})
            if mode=='jra1' and y>=cutoff.year-2:
                for a in tr.find_all('a',href=True):
                    h=urljoin(url,a['href'])
                    if h.startswith(JRA+'/datafile/seiseki/g1/') and '/result/' in h and h.endswith('.html'):
                        links.append((h,d,race));break
        elif mode=='nar':
            if not d or d>cutoff or len(c)<5:continue
            g=grade(c[3])
            if not g or g!=1 and y<cutoff.year-4:continue
            for i in range(4,min(len(c),7 if g==1 and y>=cutoff.year-2 else 5)):
                horse=nm(re.sub(r'\s*\d{2,3}\s*$','',c[i]))
                if validname(horse):rows.append({'name':horse,'race':c[2],'grade':g,'year':y,'date':str(d),'position':i-3,'source':url,'provider':'NAR'})
        elif mode=='overseas':
            if not last_date or last_date>cutoff or len(c)<7:continue
            horse=nm(c[-7]);race=c[-4];g=grade(race);m=re.fullmatch(r'(\d+)着',norm(c[-1]))
            if not m or not validname(horse) or g!=1:continue
            pos=int(m.group(1))
            if pos!=1 and not (y>=cutoff.year-2 and pos<=3):continue
            rows.append({'name':horse,'race':race,'grade':g,'year':y,'date':str(last_date),'position':pos,'source':url,'provider':'JRA海外'})
    return rows,links
def parse_top3(item):
    url,d,race=item;out=[];name_i=None;pos_i=None
    for tr in soup(url).find_all('tr'):
        cells=tr.find_all(['td','th'],recursive=False);c=[txt(x) for x in cells]
        if '馬名' in c and '着順' in c:name_i=c.index('馬名');pos_i=c.index('着順');continue
        if name_i is None or len(c)<=max(name_i,pos_i):continue
        m=re.fullmatch(r'[23]',norm(c[pos_i]));horse=nm(c[name_i])
        if m and validname(horse):out.append({'name':horse,'race':race,'grade':1,'year':d.year,'date':str(d),'position':int(m.group()),'source':url,'provider':'JRA'})
    return out
def races(cutoff):
    jobs=[]
    for y in range(2002,cutoff.year+1):
        jobs.append((f'{JRA}/datafile/seiseki/replay/{y}/g1.html',y,'jra1',cutoff))
        jobs.append((f'{JRA}/keiba/overseas/historia/{y}.html',y,'overseas',cutoff))
        if y>=cutoff.year-4:jobs.append((f'{JRA}/datafile/seiseki/replay/{y}/jyusyo.html',y,'jra23',cutoff))
        if y>=2020:jobs.append((f'{NAR}/dirtgraderace/{y}/rating/dirtgraderacerating/index.html',y,'nar',cutoff))
    rows=[];links=[]
    def load(job):
        try:return job,parse_table(*job),None
        except Exception as e:return job,([],[]),str(e)
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:
        for job,(rs,ls),e in ex.map(load,jobs):
            url,y,mode,_=job;AUDIT['pages'][url]={'mode':mode,'rows':len(rs),'error':e}
            if e:err(url,e)
            rows.extend(rs);links.extend(ls)
    # Only static linked results are accessed; unparseable or missing results are logged.
    def load_top(item):
        try:return parse_top3(item)
        except Exception as e:err(item[0],e);return []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as ex:
        for rs in ex.map(load_top,list(dict.fromkeys(links))):rows.extend(rs)
    # Avoid duplicate overseas/date rows and repeated entries from multiple tables.
    dedup={(norm(x['name']),x['provider'],x['date'],norm(x['race']),x['position']):x for x in rows}
    out=list(dedup.values())
    AUDIT['raceFactsByProvider']=dict(collections.Counter(x['provider'] for x in out))
    AUDIT['jraG1Years']=sorted({x['year'] for x in out if x['provider']=='JRA' and x['grade']==1 and x['position']==1})
    AUDIT['jraG1Latest']=max((x['date'] for x in out if x['provider']=='JRA' and x['grade']==1 and x['position']==1),default=None)
    if len([x for x in out if x['provider']=='JRA' and x['year']==cutoff.year and x['grade']==1 and x['position']==1])<10:
        raise RuntimeError('Current-year JRA result list is incomplete; refuse release')
    print('V7_RACES',json.dumps({'total':len(out),'sources':AUDIT['raceFactsByProvider'],'latest':AUDIT['jraG1Latest']},ensure_ascii=False),flush=True)
    return out
def claim_ids(ent,p):
    vals=[]
    for x in ent.get('claims',{}).get(p,[]):
        if x.get('rank')=='deprecated':continue
        v=x.get('mainsnak',{}).get('datavalue',{}).get('value',{})
        if isinstance(v,dict) and QID.fullmatch(v.get('id','')):vals.append(v['id'])
    return list(dict.fromkeys(vals))
def year_of(ent):
    ys=set()
    for x in ent.get('claims',{}).get('P569',[]):
        if x.get('rank')=='deprecated':continue
        v=x.get('mainsnak',{}).get('datavalue',{}).get('value',{})
        m=re.match(r'^\+?(\d{4})-',v.get('time','')) if isinstance(v,dict) else None
        if m and v.get('precision',9)>=9:ys.add(int(m.group(1)))
    return next(iter(ys)) if len(ys)==1 else None
def wiki_pages(titles):
    """Resolve exact Wikipedia titles/redirects to QIDs and literal infobox facts."""
    result={};requested=list(dict.fromkeys(titles))
    for batch in chunks(requested,30):
        try:data=api(WIKI,{'action':'query','prop':'pageprops|revisions','ppprop':'wikibase_item','rvprop':'ids|content','rvslots':'main','titles':'|'.join(batch),'redirects':'1','format':'json','formatversion':'2'}).get('query',{})
        except Exception as e:err('jawiki titles',e);continue
        aliases={x['from']:x['to'] for x in data.get('normalized',[])+data.get('redirects',[])}
        pages={p['title']:p for p in data.get('pages',[]) if 'missing' not in p}
        for title in batch:
            target=title
            for _ in range(5):
                if target not in aliases:break
                target=aliases[target]
            p=pages.get(target)
            if not p:continue
            id=p.get('pageprops',{}).get('wikibase_item','')
            if not QID.fullmatch(id):continue
            rev=(p.get('revisions') or [{}])[0]
            lead=re.split(r'(?m)^==[^=]',rev.get('slots',{}).get('main',{}).get('content',''),maxsplit=1)[0][:26000]
            fields={}
            for key,pattern in [('sire',r'父|父馬|sire'),('dam',r'母|母馬|dam|mother')]:
                vals=[]
                for m in re.finditer(r'(?im)^\s*\|\s*(?:'+pattern+r')\s*=\s*(.*?)\s*$',lead):
                    val=clean_mother(m.group(1))
                    if val:
                        link=re.search(r'\[\[([^\]|#]+)(?:\|[^\]]+)?\]\]',m.group(1))
                        vals.append((val,link.group(1).strip() if link else val))
                if len(set(vals))==1:fields[key]=vals[0]
            y=None
            for m in re.finditer(r'(?im)^\s*\|\s*(?:生年月日|誕生日|birth_date|生年)\s*=\s*(.*?)\s*$',lead):
                v=re.search(r'\b(18\d\d|19\d\d|20\d\d)\b',m.group(1))
                if v:y=int(v.group(1));break
            if not fields and not re.search(r'競走馬|サラブレッド',lead[:2000]):continue
            result[title]={'id':id,'title':p['title'],'year':y,'fields':fields,'url':'https://ja.wikipedia.org/wiki/'+quote(p['title'].replace(' ','_')),'rev':rev.get('revid')}
        time.sleep(.3)
    return result
def get_entities(ids):
    out={}
    for batch in chunks(sorted(set(ids)),40):
        try:out.update(api(WD,{'action':'wbgetentities','ids':'|'.join(batch),'props':'labels|claims|sitelinks','languages':'ja|en','format':'json'}).get('entities',{}))
        except Exception as e:err('wikidata IDs',e)
        time.sleep(.2)
    return out
def label(ent):return ent.get('labels',{}).get('ja',{}).get('value')
def compatible(h,events):
    return h and isinstance(h.get('birthYear'),int) and all(2<=x['year']-h['birthYear']<=16 for x in events)
def build_graph(base,events,cutoff):
    byid={h['id']:dict(h) for h in base['horses']};byname=collections.defaultdict(list)
    for h in byid.values():
        if h.get('named'):byname[norm(h['name'])].append(h)
    facts=collections.defaultdict(list)
    for x in events:facts[norm(x['name'])].append(x)
    resolved={};unmatched=[]
    for name,ev in sorted(facts.items()):
        matches=[h for h in byname[name] if compatible(h,ev)]
        if len(matches)==1:resolved[name]=matches[0]['id']
        else:unmatched.append(ev[0]['name'])
    # Prioritize recent GI winners, but collect all eligible names. Exact article title or disambiguated title.
    titles=[t for name in unmatched for t in (name,name+' (競走馬)')]
    wp=wiki_pages(titles)
    ents=get_entities([p['id'] for p in wp.values()])
    wiki_byid={p['id']:p for p in wp.values()}
    def add_row(id,ent=None,p=None,expected=None):
        existing=byid.get(id);ent=ent or {};p=p or {}
        if existing and existing.get('named'):return existing
        name=nm(label(ent) or (p.get('title') or '') or expected or '')
        y=year_of(ent) or p.get('year')
        # Named nodes must have a plausible year and a real Japanese display name.
        if not validname(name) or not isinstance(y,int) or not 1700<=y<=cutoff.year:
            if existing:return existing
            byid[id]={'id':id,'name':id,'named':False,'birthYear':None,'sire':None,'dam':None,'lineages':[],'source':'https://www.wikidata.org/wiki/'+id}
            return byid[id]
        h={'id':id,'name':name,'birthYear':y,'named':True,'sire':None,'dam':None,'lineages':[],'source':'https://www.wikidata.org/wiki/'+id}
        sx=claim_ids(ent,'P21')
        if sx==['Q6581097'] or sx==['Q44148']:h['sex']='male'
        if sx==['Q6581072'] or sx==['Q43445']:h['sex']='female'
        if p.get('url'):h['wikiSource']=p['url'];h['wikiRevision']=p.get('rev')
        byid[id]=h;return h
    # Check identity using event-age, exact name, QID and infobox or parent claim.
    for raw in unmatched:
        name=norm(raw);ev=facts[name]
        options={p['id']:p for t in (raw,raw+' (競走馬)') if (p:=wp.get(t))}
        candidates=[]
        for id,p in options.items():
            e=ents.get(id,{})
            if norm(nm(label(e) or p['title']))!=name and norm(nm(p['title']))!=name:continue
            y=year_of(e) or p.get('year')
            if not compatible({'birthYear':y},ev) or not (p['fields'] or claim_ids(e,'P22') or claim_ids(e,'P25')):continue
            candidates.append((id,p,e))
        if len(candidates)==1:
            id,p,e=candidates[0];h=add_row(id,e,p,raw)
            if h.get('named'):resolved[name]=id
        if name not in resolved:AUDIT['unresolved'][raw]={'events':len(ev),'latest':max(x['date'] for x in ev),'g1Winner':any(x['grade']==1 and x['position']==1 for x in ev)}
    # Expand two parent generations, never overwrite a conflicting existing relationship.
    frontier=set(resolved.values())-set(h['id'] for h in base['horses'] if h.get('named') and h.get('sire') and h.get('dam'))
    # For newly resolved horses, resolve literal parent titles from the QID-matched infobox.
    for depth in range(3):
        if not frontier:break
        ents.update(get_entities(frontier-set(ents)))
        # Fetch QID-matched infoboxes of new parents only when missing named labels or claims.
        need=[]
        for id in sorted(frontier):
            e=ents.get(id,{})
            if id not in wiki_byid:
                title=e.get('sitelinks',{}).get('jawiki',{}).get('title')
                if title and (not year_of(e) or not claim_ids(e,'P22') or not claim_ids(e,'P25')):need.append(title)
        more=wiki_pages(need)
        wiki_byid.update({p['id']:p for p in more.values()})
        parent_titles=[]
        for id in sorted(frontier):
            p=wiki_byid.get(id,{})
            for key,prop in [('sire','P22'),('dam','P25')]:
                if not claim_ids(ents.get(id,{}),prop) and key in p.get('fields',{}):
                    parent_titles.append(p['fields'][key][1])
        parents_wp=wiki_pages(list(dict.fromkeys(parent_titles)))
        wiki_byid.update({p['id']:p for p in parents_wp.values()})
        parent_ids=set()
        choices={}
        for id in sorted(frontier):
            e=ents.get(id,{});p=wiki_byid.get(id,{})
            child=add_row(id,e,p)
            if not child.get('named'):continue
            for key,prop in [('sire','P22'),('dam','P25')]:
                vals=claim_ids(e,prop)
                if len(vals)>1:
                    AUDIT['conflicts'].append({'id':id,'field':key,'values':vals});continue
                chosen=vals[0] if vals else None;src='https://www.wikidata.org/wiki/'+id
                if not chosen and key in p.get('fields',{}):
                    raw,title=p['fields'][key];matched=parents_wp.get(title)
                    if matched and norm(nm(matched['title']))==norm(raw):
                        chosen=matched['id'];src=p['url']
                    else:
                        exact=[x for x in byid.values() if x.get('named') and norm(x['name'])==norm(raw) and isinstance(x.get('birthYear'),int) and 3<=child['birthYear']-x['birthYear']<=40]
                        if len(exact)==1:chosen=exact[0]['id'];src=p['url']
                if not chosen or chosen==id:continue
                if child.get(key) and child[key]!=chosen:
                    AUDIT['conflicts'].append({'id':id,'field':key,'existing':child[key],'observed':chosen});continue
                choices[id,key]=(chosen,src);parent_ids.add(chosen)
        ents.update(get_entities(parent_ids-set(ents)))
        for parent in sorted(parent_ids):add_row(parent,ents.get(parent),wiki_byid.get(parent))
        next_frontier=set()
        for (id,key),(parent,src) in choices.items():
            child=byid[id];p=byid[parent]
            if p.get('named') and not 3<=child['birthYear']-p['birthYear']<=40:
                AUDIT['conflicts'].append({'id':id,'field':key,'parent':parent,'reason':'age'});continue
            if child.get('dam' if key=='sire' else 'sire')==parent:continue
            if not child.get(key):child[key]=parent;child.setdefault('parentSources',{})[key]=src
            if depth<2 and p.get('named') and (not p.get('sire') or not p.get('dam')):next_frontier.add(parent)
        frontier=next_frontier
    # Existing parents remain unchanged; new named IDs without a known path are retained but generator excludes them.
    by_event=collections.defaultdict(list)
    for name,id in resolved.items():by_event[id].extend(facts[name])
    AUDIT['resolvedRaceNames']=len(resolved);AUDIT['raceNames']=len(facts)
    return byid,by_event,ents,wiki_byid
def fame_views(link,first,last):
    project,title=link
    if not project or not title:return None,None
    url=f'{VIEWS}/{quote(project,safe="")}/all-access/user/{quote(title.replace(" ","_"),safe="")}/monthly/{first:%Y%m%d}00/{last:%Y%m%d}00'
    try:
        items=json.loads(fetch(url,attempts=2)).get('items',[])
        vals=[x['views'] for x in sorted(items,key=lambda x:x['timestamp']) if isinstance(x.get('views'),int)]
        return (sum(vals),sum(vals[-3:])) if vals else (None,None)
    except HTTPError as e:
        if e.code!=404:err('Wikimedia pageviews '+title,e)
        return None,None
    except Exception as e:err('Wikimedia pageviews '+title,e);return None,None
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--cutoff',default='2026-12-15');args=ap.parse_args()
    cutoff=dt.date.fromisoformat(args.cutoff)
    base=read('data/horse-pedigree.v1.json');old=read('data/horse-fame-2026-10.v1.json');old_fame={x['id']:x for x in old['horses']}
    profiles=read('data/horse-profiles.v1.json');events=races(cutoff)
    byid,by_event,ents,wp=build_graph(base,events,cutoff)
    named=[h for h in byid.values() if h.get('named')]
    recent_new=[h for h in named if h['id'] not in old_fame and h['birthYear']>=cutoff.year-6]
    latest_winners=[h for h in named if h['id'] not in old_fame and any(x['grade']==1 and x['position']==1 and x['year']>=cutoff.year-2 for x in by_event[h['id']])]
    AUDIT['named']=len(named);AUDIT['newNamed']=sum(h['id'] not in old_fame for h in named)
    AUDIT['newRecent']=len(recent_new);AUDIT['newRecentG1Winners']=len(latest_winners)
    AUDIT['addedRecentG1Names']=sorted(h['name'] for h in latest_winners)
    print('V7_GRAPH',json.dumps({k:AUDIT[k] for k in ['named','newNamed','newRecent','newRecentG1Winners','addedRecentG1Names']},ensure_ascii=False),flush=True)
    if len(recent_new)<10 or len(latest_winners)<5:raise RuntimeError('Too few verified recent horses; refuse to publish unchanged data')
    end=cutoff.replace(day=1)-dt.timedelta(days=1);first=dt.date(end.year-1+(end.month==12),end.month%12+1,1)
    def article(h):
        id=h['id'];e=ents.get(id,{});sl=e.get('sitelinks',{})
        if 'jawiki' in sl:return ('ja.wikipedia.org',sl['jawiki']['title'])
        if id in wp:return ('ja.wikipedia.org',wp[id]['title'])
        oldrow=old_fame.get(id,{})
        if oldrow.get('article') and oldrow.get('project'):return (oldrow['project'],oldrow['article'])
        if 'enwiki' in sl:return ('en.wikipedia.org',sl['enwiki']['title'])
        return (None,None)
    # One monthly-series call yields both last 12 full months and last 3 full months.
    # Limit concurrency and respect Retry-After. Missing metrics are null, never false zero.
    def measure(h):
        id=h['id'];link=article(h);v12,v3=fame_views(link,first,end)
        time.sleep(.15)
        facts=by_event[id];wins=[x for x in facts if x['position']==1];g1=[x for x in wins if x['grade']==1]
        return {'id':id,'views12m':v12,'views90d':v3,'g1Wins':len(g1),'g2g3Wins':len(wins)-len(g1),'lastG1Year':max((x['year'] for x in g1),default=None),'jraHall':h['name'] in JRA_HALL_NAMES or bool(old_fame.get(id,{}).get('jraHall')),'articleUrl':('https://'+link[0]+'/wiki/'+quote(link[1].replace(' ','_'))) if all(link) else None}
    rows=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
        for i,x in enumerate(ex.map(measure,sorted(named,key=lambda h:h['id'])),1):
            rows.append(x)
            if i%100==0:print('V7_VIEWS',i,'/',len(named),flush=True)
    measured=sum(x['views12m'] is not None for x in rows)
    AUDIT['viewsMeasured']=measured;AUDIT['viewPeriod']={'from':str(first),'through':str(end),'recent':'last three complete calendar months'}
    if measured<len(rows)*.45:raise RuntimeError('Insufficient verified pageview coverage for v7')
    # Preserve known profile content, fill new wins using source-linked factual race names only.
    for h in named:
        id=h['id'];events=by_event[id];wins=[x for x in events if x['position']==1]
        if not wins:continue
        entry=profiles['horses'].setdefault(id,{'name':h['name'],'majorWins':[],'raceRecord':None,'description':'','sources':[]})
        existing={(norm(x['race']),x.get('year')) for x in entry.get('majorWins',[])}
        for x in sorted(wins,key=lambda x:(x['grade'],-x['year'],x['race'])):
            race=re.sub(r'^(?:J[・.]?)?G[ⅠⅡⅢI123]+\s*','',x['race']).strip()
            key=(norm(race),x['year'])
            if key not in existing:entry.setdefault('majorWins',[]).append({'race':race,'year':x['year']});existing.add(key)
        sources={x['url'] for x in entry.get('sources',[])}
        for x in wins:
            if x['source'] not in sources:entry.setdefault('sources',[]).append({'label':x['provider']+'（競走結果）','url':x['source']});sources.add(x['source'])
    horses=sorted(byid.values(),key=lambda h:h['id'])
    # Content-addressed data version includes score inputs, preserving reproducible seeds.
    digest=hashlib.sha256(json.dumps([horses,rows],sort_keys=True,ensure_ascii=False).encode()).hexdigest()[:16]
    version='wikidata-pedigree-v7-'+digest
    snapshot={**base,'version':version,'horses':horses,'sources':{**base.get('sources',{}),'v7':'Wikidata QID / verified Wikipedia infobox facts; race facts sourced to JRA and NAR','cutoff':str(cutoff)}}
    fame={'version':'horse-fame-v2','pedigreeVersion':version,'period':{'from':str(first),'through':str(end)},'raceThrough':str(cutoff),'horses':rows}
    AUDIT['version']=version;AUDIT['cutoff']=str(cutoff);AUDIT['unresolvedCount']=len(AUDIT['unresolved'])
    AUDIT['birthCounts']={str(y):sum(h['birthYear']==y for h in named) for y in range(2015,cutoff.year+1)}
    write('data/horse-pedigree.v7.json',snapshot);write('data/horse-fame.v7.json',fame);write('data/horse-profiles.v7.json',profiles);write('data/horse-v7-audit.json',AUDIT)
    print('V7_COLLECTION_COMPLETE',json.dumps({k:AUDIT[k] for k in ['version','named','newNamed','newRecent','newRecentG1Winners','viewsMeasured','unresolvedCount','jraG1Latest','birthCounts']},ensure_ascii=False),flush=True)
if __name__=='__main__':main()
