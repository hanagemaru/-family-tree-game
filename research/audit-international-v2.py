#!/usr/bin/env python3
"""Regional audit v2: factual fields, QID graph, and Commons license candidates.
Research only. No production data, image binaries, or restricted databases.
"""
import collections, datetime, html, json, pathlib, random, re, sys, time, urllib.parse, urllib.request
import mwparserfromhell as mw
ROOT=pathlib.Path(__file__).resolve().parents[1]
OUT=ROOT/"research/international-v2-output"
OUT.mkdir(parents=True,exist_ok=True)
SEEDS=json.loads((ROOT/"research/international-horse-seeds-20261216.json").read_text())
WP="https://en.wikipedia.org/w/api.php"
WD="https://www.wikidata.org/w/api.php"
CM="https://commons.wikimedia.org/w/api.php"
UA="HanagePedigreeResearch/2.0 (https://github.com/hanagemaru/-family-tree-game)"
TARGET=500
REGIONS={"NA":["the United States","Canada"],"Europe":["the United Kingdom","Ireland","France","Germany","Italy"],"Oceania":["Australia","New Zealand"]}
errors=[]
def api(url,**kw):
    kw.update(format="json",formatversion=2,maxlag=5)
    for retry in range(4):
        try:
            req=urllib.request.Request(url,data=urllib.parse.urlencode(kw).encode(),headers={"User-Agent":UA})
            # POST read-only query: avoids URL limits on batched titles
            with urllib.request.urlopen(req,timeout=45) as res: result=json.load(res)
            if "error" in result: raise RuntimeError(str(result["error"]))
            time.sleep(.25)
            return result
        except Exception as e:
            if retry==3: raise
            time.sleep(2**(retry+1))
def chunks(items,n=35):
    items=list(items)
    for i in range(0,len(items),n): yield items[i:i+n]
def dump(name,data):
    (OUT/name).write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
def norm(x):
    return re.sub(r"\s+"," ",str(x).replace("_"," ").replace("’","'")).strip().casefold()
def url(title):
    return "https://en.wikipedia.org/wiki/"+urllib.parse.quote(title.replace(" ","_"))
def clean(value):
    return re.sub(r"\s+"," ",mw.parse(str(value)).strip_code(normalize=True,collapse=True)).strip()
def infobox(code):
    for t in mw.parse(code).filter_templates(recursive=True):
        if norm(t.name) in {"infobox racehorse","infobox horse"}:
            return {norm(p.name):str(p.value).strip() for p in t.params}
    return {}
def parse_record(raw):
    s=clean(raw).replace("–","-").replace("—","-").strip()
    # Typical formats 14:14-0-0, 14 starts: 14 wins, 14 (14-0-0)
    m=re.match(r"^(\d+)\s*[:(]\s*(\d+)\b",s) or re.search(r"\b(\d+)\s+(?:starts|races)\s*[,;:]?\s*(\d+)\s+wins",s,re.I)
    if m:
        a,b=map(int,m.groups())
        if 0<=b<=a<=300:return {"starts":a,"wins":b}
    return None
def parse_wins(raw):
    rows=[]
    # Each race is a factual name + optional year. Don't retain narrative.
    raw=re.sub(r"<ref\b[^>]*>.*?</ref>|<ref\b[^>]*/>","",str(raw),flags=re.I|re.S)
    for part in re.split(r"<br\s*/?\s*>|\n\s*[*#]+\s*|\n",raw,flags=re.I):
        s=clean(part).strip("*; ")
        if not s or len(s)>110 or not re.search(r"[A-Za-z]",s):continue
        if re.search(r"\b(?:award|honou?r|champion|hall of fame|record|group \d|grade \d)\b",s,re.I) and not re.search(r"\b(?:stakes|cup|derby|oaks|guineas|plate|prize|pr[ií]x)\b",s,re.I):continue
        m=re.match(r"^(.*?)\s*\(((?:18|19|20)\d{2})(?:[^)]*)\)$",s)
        race=m.group(1).strip() if m else s
        if not 2<=len(race)<=85 or not re.search(r"\b(?:stakes?|cup|derby|oaks|guineas|plate|prize|prix|handicap|classic|mile|futurity|trial|preakness|championship|chase|trophy|purse|crown|pokal|rennen|prestige|arc|invitational|futurity|victoria|golden slipper|belmont|melbourne|freedom)\b",race,re.I):continue
        val={"race":race}
        if m:val["year"]=int(m.group(2))
        if val not in rows:rows.append(val)
    return rows[:15]
def parent_title(raw):
    links=mw.parse(raw).filter_wikilinks()
    return str(links[0].title).strip() if len(links)==1 and not str(links[0].title).startswith(("#","File:","Category:")) else None
def category_members(name):
    seen=[]; cont={}
    while True:
        d=api(WP,action="query",list="categorymembers",cmtitle="Category:"+name,cmnamespace=0,cmlimit=500,**cont)
        seen.extend(x["title"] for x in d["query"]["categorymembers"])
        cont=d.get("continue")
        if not cont:return seen
def fetch_pages(titles,with_views=True):
    pages={}; aliases={}
    for batch in chunks(dict.fromkeys(titles),25):
        try:
            props="revisions|pageprops|pageimages"+("|pageviews" if with_views else "")
            q=api(WP,action="query",titles="|".join(batch),redirects=1,prop=props,rvprop="content|ids",rvslots="main",piprop="name",**({"pvipdays":60} if with_views else {}))
            d=q["query"]
            for x in d.get("normalized",[])+d.get("redirects",[]):aliases[norm(x["from"])]=norm(x["to"])
            for p in d["pages"]:
                if p.get("missing") or not p.get("pageprops",{}).get("wikibase_item"):continue
                code=p.get("revisions",[{}])[0].get("slots",{}).get("main",{}).get("content","")
                f=infobox(code)
                if not (f.get("sire") and f.get("dam")):continue
                qid=p["pageprops"]["wikibase_item"]
                if not re.fullmatch(r"Q[1-9]\d*",qid):continue
                views=[v for v in p.get("pageviews",{}).values() if isinstance(v,int)]
                birth=re.search(r"\b(?:17|18|19|20)\d{2}\b",clean(f.get("foaled",f.get("born",""))))
                wins=[]
                for k in ("race","races","major wins","majorwins","major victories","wins"):
                    if f.get(k):wins+=parse_wins(f[k])
                pages[norm(p["title"])]={
                    "id":qid,"name":clean(f.get("horsename",f.get("name",""))) or re.sub(r" \([^)]*\)$","",p["title"]),
                    "article":p["title"],"revision":p.get("revisions",[{}])[0].get("revid"),
                    "source":url(p["title"]),"birthYear":int(birth.group()) if birth else None,
                    "parentTitles":{k:parent_title(f[k]) for k in ("sire","dam")},
                    "parentNames":{k:clean(f[k]) for k in ("sire","dam")},
                    "sexRaw":clean(f.get("sex","")),"raceRecord":parse_record(f.get("record","")),
                    "majorWins":wins,"viewCount60d":sum(views) if len(views)>=45 else None,
                    "viewDays":len(views),"image":p.get("pageimage","")}
        except Exception as e:
            # If pageviews isn't available, retry the batch without it, never treat unknown as 0.
            if with_views:
                try:
                    p2,a2=fetch_pages(batch,False);pages.update(p2);aliases.update(a2);continue
                except Exception as e2:errors.append(str(e2))
            errors.append("pages "+str(batch[:2])+" "+str(e))
    return pages,aliases
def resolve(title,pages,aliases):
    k=norm(title)
    for _ in range(8):
        if k not in aliases or aliases[k]==k:break
        k=aliases[k]
    return pages.get(k)
def choose_roots():
    out={}; sources={}; allpages={}; allaliases={}
    for region,names in SEEDS.items():
        pages,aliases=fetch_pages([n+s for n in names for s in (""," (horse)")])
        allpages.update(pages);allaliases.update(aliases)
        chosen={p["id"]:p for n in names if (p:=resolve(n+" (horse)",pages,aliases) or resolve(n,pages,aliases))}
        sources[region]={"seedResolved":len(chosen),"seedCount":len(names),"categories":{}}
        pools=[]
        for country in REGIONS[region]:
            cat="Racehorses trained in "+country
            try:
                li=category_members(cat);sources[region]["categories"][cat]=len(li)
                random.Random("regional-audit-v2:"+cat).shuffle(li);pools.append(li)
            except Exception as e:errors.append(cat+" "+str(e))
        # Weighted interleaving by category size, with every country represented;
        # deterministic sample, not a popularity ranking.
        pending=[]
        seen=set()
        while any(pools):
            for pool in pools:
                # Cap small countries' contribution naturally, avoid alphabetical bias.
                for _ in range(1 if len(pool)<140 else 3):
                    if pool:
                        t=pool.pop()
                        if t not in seen:seen.add(t);pending.append(t)
        i=0
        while len(chosen)<TARGET and i<len(pending):
            batch=pending[i:i+min(150,TARGET-len(chosen)+45)];i+=len(batch)
            p,a=fetch_pages(batch);allpages.update(p);allaliases.update(a)
            for t in batch:
                if (row:=resolve(t,p,a)):
                    chosen.setdefault(row["id"],row)
                    if len(chosen)==TARGET:break
        out[region]=list(chosen)
        print("ROOTS",region,len(chosen),flush=True)
    return out,sources,allpages,allaliases
def claims(e,prop):
    cs=[x for x in e.get("claims",{}).get(prop,[]) if x.get("rank")!="deprecated"]
    if any(x.get("rank")=="preferred" for x in cs):cs=[x for x in cs if x.get("rank")=="preferred"]
    return [x.get("mainsnak",{}).get("datavalue",{}).get("value") for x in cs]
def parent_claim(e,prop):
    values={v["id"] for v in claims(e,prop) if isinstance(v,dict) and re.fullmatch(r"Q[1-9]\d*",v.get("id",""))}
    return next(iter(values)) if len(values)==1 else None
def year_claim(e):
    ys={int(m.group(1)) for v in claims(e,"P569") if isinstance(v,dict) and v.get("precision",0)>=9 and (m:=re.match(r"\+((?:17|18|19|20)\d{2})-",v.get("time","")))}
    return next(iter(ys)) if len(ys)==1 else None
def entity_fetch(ids,entities):
    for batch in chunks(sorted(set(ids)-entities.keys()),40):
        try:
            d=api(WD,action="wbgetentities",ids="|".join(batch),props="labels|claims|sitelinks",languages="en",sitefilter="enwiki")
            entities.update({k:v for k,v in d.get("entities",{}).items() if not v.get("missing") and k==v.get("id")})
        except Exception as e:errors.append("Wikidata "+str(batch[:2])+" "+str(e))
def photo_metadata(files):
    ret={}
    for batch in chunks(sorted(set(files)-{""}),35):
        try:
            d=api(CM,action="query",titles="|".join("File:"+x for x in batch),redirects=1,prop="imageinfo",iiprop="url|sha1|extmetadata",iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|Restrictions|ImageDescription|Credit")
            aliases={norm(x["from"]):norm(x["to"]) for x in d["query"].get("normalized",[])+d["query"].get("redirects",[])}
            pages={norm(p["title"]):p for p in d["query"]["pages"]}
            for file in batch:
                k=norm("File:"+file)
                for _ in range(6):
                    if k not in aliases or aliases[k]==k:break
                    k=aliases[k]
                p=pages.get(k,{})
                if not p.get("imageinfo"):continue
                i=p["imageinfo"][0];m=i.get("extmetadata",{})
                def v(key):return html.unescape(re.sub(r"<[^>]*>","",m.get(key,{}).get("value",""))).strip()
                lic=v("LicenseShortName")
                if not re.fullmatch(r"CC BY(?:-SA)? (?:2\.0|2\.5|3\.0|4\.0)|CC0(?: 1\.0)?|Public domain",lic,re.I):continue
                if v("Restrictions") or not i.get("sha1") or re.search(r"request.?picture|placeholder|no.?image|silhouette",file,re.I):continue
                if lic.lower().startswith("cc by") and (not v("Artist") or not v("LicenseUrl")):continue
                if not re.search(r"\.(?:jpe?g|png|webp)$",file,re.I):continue
                ret[file]={"file":p["title"],"license":lic,"licenseUrl":v("LicenseUrl"),"artist":v("Artist"),"source":i.get("descriptionurl"),"sha1":i["sha1"],"photoUrl":i.get("url"),"review":"identity_and_file_license_need_manual_review"}
        except Exception as e:errors.append("Commons "+str(batch[:2])+" "+str(e))
    return ret
def run():
    roots,discovery,pages,aliases=choose_roots()
    dump("roots.json",{"regions":roots,"discovery":discovery})
    entities={}; rows={p["id"]:p for p in pages.values()}
    initial=set().union(*map(set,roots.values()))
    # Add real Wikidata parent QIDs for up to three ancestral generations.
    frontier=initial.copy(); edges={}; conflicts=[]
    for depth in range(3):
        entity_fetch(frontier,entities)
        # Supplement missing claims from unambiguous linked Wikipedia parent articles.
        titles=[r["parentTitles"][k] for q in frontier if (r:=rows.get(q)) for k in ("sire","dam") if r["parentTitles"].get(k) and not resolve(r["parentTitles"][k],pages,aliases)]
        p,a=fetch_pages(titles);pages.update(p);aliases.update(a);rows.update({v["id"]:v for v in p.values()})
        nxt=set()
        for q in frontier:
            e=entities.get(q,{})
            relation={}
            for k,prop in (("sire","P22"),("dam","P25")):
                wd=parent_claim(e,prop); row=rows.get(q,{})
                t=row.get("parentTitles",{}).get(k)
                wiki=resolve(t,pages,aliases) if t else None
                linked=wiki["id"] if wiki else None
                # Any conflicting claim is excluded, even when multiple Wikidata values exist.
                raw={x.get("id") for x in claims(e,prop) if isinstance(x,dict) and x.get("id")}
                if len(raw)>1 or (wd and linked and wd!=linked):
                    conflicts.append({"child":q,"role":k,"wikidata":sorted(raw),"wiki":linked});continue
                parent=wd or linked
                if parent and parent!=q:
                    relation[k]={"id":parent,"source":"https://www.wikidata.org/wiki/"+q if wd else row["source"],"method":"wikidata" if wd else "wikipedia_link"}
                    if parent not in edges:nxt.add(parent)
            edges[q]=relation
        frontier=nxt
        print("ANCESTORS",depth+1,"edges",len(edges),"frontier",len(frontier),flush=True)
    entity_fetch(frontier,entities)
    allids=initial|set(edges)|{v["id"] for e in edges.values() for v in e.values()}
    # Resolve missing profiles for ancestors with English sitelinks.
    p,a=fetch_pages([e["sitelinks"]["enwiki"]["title"] for q in allids if q not in rows and (e:=entities.get(q,{})).get("sitelinks",{}).get("enwiki")])
    rows.update({v["id"]:v for v in p.values()})
    horses={}
    for q in sorted(allids):
        e=entities.get(q,{});r=rows.get(q,{})
        name=r.get("name") or e.get("labels",{}).get("en",{}).get("value")
        wyear=year_claim(e); pyear=r.get("birthYear")
        if wyear and pyear and wyear!=pyear:
            conflicts.append({"child":q,"role":"birthYear","wikidata":wyear,"wiki":pyear});birth=None
        else:birth=wyear or pyear
        sex=norm(r.get("sexRaw",""))
        sex="male" if sex in {"stallion","colt","horse","gelding","rig"} else "female" if sex in {"filly","mare"} else None
        wdimages=[x for x in claims(e,"P18") if isinstance(x,str)]
        horses[q]={"id":q,"name":name or q,"named":bool(name and name!=q and birth),"birthYear":birth,"sex":sex,"source":"https://www.wikidata.org/wiki/"+q,
                   "article":r.get("article"),"articleSource":r.get("source"),"revision":r.get("revision"),
                   "raceRecord":r.get("raceRecord"),"majorWins":r.get("majorWins",[]),"viewCount60d":r.get("viewCount60d"),
                   "images":list(dict.fromkeys([r.get("image","")]+wdimages)),"sire":edges.get(q,{}).get("sire",{}).get("id"),"dam":edges.get(q,{}).get("dam",{}).get("id"),
                   "parentEvidence":edges.get(q,{})}
    # Remove contradictory or implausible parent ages, never merge by spelling.
    for q,h in horses.items():
        for k in ("sire","dam"):
            p=horses.get(h[k])
            if p and h["birthYear"] and p["birthYear"] and not 2<=h["birthYear"]-p["birthYear"]<=40:
                conflicts.append({"child":q,"role":k,"parent":p["id"],"reason":"parent age"});h[k]=None;h["parentEvidence"].pop(k,None)
        if h["sire"] and h["sire"]==h["dam"]:
            conflicts.append({"child":q,"reason":"same parent in both roles"});h["sire"]=h["dam"]=None;h["parentEvidence"]={}
    dump("horses.json",horses);dump("conflicts.json",conflicts)
    media=photo_metadata([f for h in horses.values() for f in h["images"]])
    owners=collections.defaultdict(set)
    for q,h in horses.items():
        for f in h["images"]:
            if f in media:owners[media[f]["sha1"]].add(q)
    photos={}
    for q,h in horses.items():
        for f in h["images"]:
            if f in media and len(owners[media[f]["sha1"]])==1:photos[q]=media[f];break
    dump("photo-candidates.json",photos)
    def ancestors(q,depth):
        if depth==0:return True
        h=horses.get(q,{})
        return all(h.get(k) and ancestors(h[k],depth-1) for k in ("sire","dam"))
    summary={}
    for region,ids in roots.items():
        scope=set(ids)
        for _ in range(3):
            scope|={horses[q][k] for q in scope if q in horses for k in ("sire","dam") if horses[q][k]}
        rows=[horses[q] for q in ids]
        version="international-research-v2-"+region
        snapshot={"version":version,"roots":{},"horses":[{k:h[k] for k in ("id","name","named","birthYear","sire","dam","sex","source")} for q in sorted(scope) if (h:=horses.get(q))]}
        # Parent IDs outside scope are not imported, rather than inventing placeholders.
        for h in snapshot["horses"]:
            for k in ("sire","dam"):
                if h[k] not in scope:h[k]=None
        dump(region+"-snapshot.json",snapshot)
        dump(region+"-fame-research.json",{"version":"international-research-fame-v1","period":"60-day English Wikipedia views, NOT local popularity","horses":[{"id":q,"views60d":horses[q]["viewCount60d"],"regionalRoot":q in ids} for q in sorted(scope) if q in horses and horses[q]["named"]]})
        summary[region]={"roots":len(ids),"birth":sum(bool(r["birthYear"]) for r in rows),"both_parents":sum(bool(r["sire"] and r["dam"]) for r in rows),"complete_three_gen_ids":sum(ancestors(q,3) for q in ids),"raceRecord":sum(bool(r["raceRecord"]) for r in rows),"majorWins":sum(bool(r["majorWins"]) for r in rows),"photo_candidates":sum(q in photos for q in ids),"named_graph_nodes":sum(h["named"] for h in snapshot["horses"]),"pageviews60d":sum(r["viewCount60d"] is not None for r in rows)}
    dump("summary.json",summary);dump("errors.json",errors)
    print("AUDIT_V2_SUMMARY",json.dumps(summary),flush=True)
    print("AUDIT_V2_CONFLICTS",len(conflicts),"ERRORS",len(errors),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:
        assert parse_record("14: 14–0–0")=={"starts":14,"wins":14}
        assert parse_record("14: 15–0–0") is None
        assert parse_wins("[[Epsom Derby]] (2010)<br>[[2000 Guineas Stakes]] (2011)")==[{"race":"Epsom Derby","year":2010},{"race":"2000 Guineas Stakes","year":2011}]
        assert parent_title("[[Galileo (horse)|Galileo]]")=="Galileo (horse)"
        assert infobox("{{Infobox racehorse|sire=Galileo|dam=Kind}}")["sire"]=="Galileo"
        print("Self-tests passed")
    else:run()
