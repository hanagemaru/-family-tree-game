#!/usr/bin/env python3
"""Read-only coverage audit. Does not publish game data or download photos."""
import collections, csv, datetime, json, re, time, urllib.parse, urllib.request
from pathlib import Path
from bs4 import BeautifulSoup

BASE=Path(__file__).resolve().parents[1]
OUT=BASE/"research"/"international-horse-audit-output"
OUT.mkdir(parents=True,exist_ok=True)
SEEDS=json.loads((BASE/"research"/"international-horse-seeds-20261216.json").read_text())
UA="HanagePedigreeCoverageAudit/1.0 (https://hanage.app/; research)"
WP="https://en.wikipedia.org/w/api.php"
CM="https://commons.wikimedia.org/w/api.php"
def api(url, **params):
    params.update(format="json",formatversion=2,maxlag=5)
    for attempt in range(4):
        try:
            req=urllib.request.Request(url+"?"+urllib.parse.urlencode(params),headers={"User-Agent":UA})
            with urllib.request.urlopen(req,timeout=40) as f:
                result=json.load(f)
            if "error" in result: raise RuntimeError(str(result["error"]))
            time.sleep(.25)
            return result
        except Exception:
            if attempt==3: raise
            time.sleep(2**(attempt+1))
def batches(xs,n):
    for i in range(0,len(xs),n): yield xs[i:i+n]
def norm(s): return re.sub(r"\s+"," ",s.replace("_"," ")).strip().casefold()
def wikilink(title): return "https://en.wikipedia.org/wiki/"+urllib.parse.quote(title.replace(" ","_"))
def plain(tag):
    if tag is None:return ""
    for x in tag.select("sup.reference,style,script"): x.decompose()
    return " ".join(tag.stripped_strings)
def fields(soup):
    box=soup.select_one("table.infobox")
    ret={}
    if box:
        for row in box.select("tr"):
            key=row.find("th",recursive=False); val=row.find("td",recursive=False)
            if key and val: ret[norm(plain(key))]=plain(val)
    return ret
def pedigree(soup):
    # Rendered pedigree tables normally have eight rows for the first
    # three ancestral generations, with rowspan 4/2/1 respectively.
    # This is a candidate check, not verification of ancestor identities.
    for table in soup.find_all("table"):
        cap=table.find("caption",recursive=False)
        rows=table.find_all("tr",recursive=False)
        if not rows:
            body=table.find("tbody",recursive=False)
            rows=body.find_all("tr",recursive=False) if body else []
        top=plain(cap) if cap else (plain(rows[0]) if rows else "")
        if not re.search(r"\bpedigree\b",top,re.I): continue
        cells=[]
        for row in rows:
            cs=row.find_all(["td","th"],recursive=False)
            if cs and any(c.name=="td" for c in cs) and not (len(cs)==1 and cs[0].get("colspan")):
                cells.append(cs)
        # Count slots by the span pattern rather than counting unique names
        # (inbreeding can repeat ancestors). Accept 3- or 4-ancestor columns.
        counts=collections.Counter()
        for row in cells:
            for cell in row:
                span=int(cell.get("rowspan",1))
                if plain(cell) and plain(cell) not in {"—","?","Unknown"}:
                    counts[span]+=1
        full3=(len(cells)==8 and counts[4]>=2 and counts[2]>=4 and counts[1]>=8) or (len(cells)==16 and counts[8]>=2 and counts[4]>=4 and counts[2]>=8)
        return True,full3
    return False,False
def is_horse(page):
    wt=page.get("revisions",[{}])[0].get("slots",{}).get("main",{}).get("content","")
    return bool(re.search(r"\{\{\s*infobox\s+(?:racehorse|horse)\b",wt,re.I)) or bool(re.search(r"(?im)^\s*\|\s*sire\s*=",wt) and re.search(r"(?im)^\s*\|\s*dam\s*=",wt))
def lookup(names):
    result={}
    for group in batches(names,15):
        titles=[n+s for n in group for s in [""," (horse)"]]
        q=api(WP,action="query",titles="|".join(titles),redirects=1,
              prop="revisions|pageprops|pageimages|info",rvprop="content|ids",rvslots="main",piprop="name",inprop="url")
        data=q["query"]
        pages={norm(p["title"]):p for p in data["pages"] if not p.get("missing") and is_horse(p)}
        links={norm(x["from"]):norm(x["to"]) for x in data.get("normalized",[])+data.get("redirects",[])}
        for name in group:
            for title in [name+" (horse)",name]:
                k=norm(title)
                for _ in range(5):
                    if k not in links or links[k]==k: break
                    k=links[k]
                if k in pages:
                    result[name]=pages[k];break
    return result
def images(files):
    ret={}
    for group in batches(sorted(files),35):
        q=api(CM,action="query",titles="|".join("File:"+x for x in group),redirects=1,
              prop="imageinfo",iiprop="url|extmetadata|sha1",iiextmetadatafilter="LicenseShortName|LicenseUrl|Artist|Credit|ImageDescription|Restrictions|AttributionRequired")
        d=q["query"]
        aliases={norm(x["from"]):norm(x["to"]) for x in d.get("normalized",[])+d.get("redirects",[])}
        for p in d["pages"]:
            if not p.get("imageinfo"):continue
            i=p["imageinfo"][0];m=i.get("extmetadata",{})
            def val(key):return BeautifulSoup(m.get(key,{}).get("value",""),"html.parser").get_text(" ",strip=True)
            license=val("LicenseShortName")
            allowed=bool(re.fullmatch(r"CC BY(?:-SA)? (?:2\.0|2\.5|3\.0|4\.0)|CC0(?: 1\.0)?|Public domain",license,re.I))
            item={"file":p["title"],"license":license,"license_url":val("LicenseUrl"),"artist":val("Artist"),
                  "source":i.get("descriptionurl",""),"sha1":i.get("sha1",""),"restrictions":val("Restrictions"),
                  "license_candidate":allowed and bool(val("Artist") or license.lower() in {"public domain","cc0","cc0 1.0"}) and not val("Restrictions")}
            for n in group:
                key=norm("File:"+n)
                for _ in range(5):
                    if key not in aliases or aliases[key]==key:break
                    key=aliases[key]
                if key==norm(p["title"]):ret[n]=item
    return ret
rows=[]
for region,names in SEEDS.items():
    assert len(names)==100 and len(set(names))==100
    try: pages=lookup(names)
    except Exception as e:
        print("LOOKUP FAILURE",region,repr(e),flush=True);pages={}
    for name in names:
        row={"region":region,"candidate":name,"article":False,"birth":False,"parents":False,"pedigree_table":False,"three_gen_candidate":False,"record":False,"major_wins":False,"profile_facts_candidate":False,"photo_license_candidate":False}
        p=pages.get(name)
        if not p:
            row["status"]="unresolved_title_or_api_error";rows.append(row);continue
        row.update(article=True,title=p["title"],qid=p.get("pageprops",{}).get("wikibase_item",""),source=wikilink(p["title"]),image_file=p.get("pageimage",""),revision=p.get("revisions",[{}])[0].get("revid"))
        try:
            html=api(WP,action="parse",pageid=p["pageid"],prop="text")["parse"]["text"]
            soup=BeautifulSoup(html,"html.parser");f=fields(soup)
            foaled=f.get("foaled",f.get("born",""))
            sire=f.get("sire","");dam=f.get("dam","")
            rec=f.get("record","")
            wins=f.get("major wins",f.get("major victories",""))
            has_table,three=pedigree(soup)
            row.update(birth=bool(re.search(r"\b(?:17|18|19|20)\d{2}\b",foaled)),parents=bool(sire and dam),pedigree_table=has_table,three_gen_candidate=three,
                       record=bool(re.search(r"\d",rec)),major_wins=bool(wins),sire=sire,dam=dam,foaled=foaled,record_raw=rec,
                       status="checked")
            row["profile_facts_candidate"]=row["birth"] and row["parents"] and (row["record"] or row["major_wins"])
        except Exception as e:row["status"]="parse_error";row["error"]=str(e)
        rows.append(row)
        print(region,name,row["status"],flush=True)
    (OUT/"rows-intermediate.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2))
try: media=images({r["image_file"] for r in rows if r.get("image_file")})
except Exception as e: print("PHOTO API FAILURE",repr(e));media={}
byfile=collections.defaultdict(set)
for r in rows:
    i=media.get(r.get("image_file"))
    if i and i["sha1"]: byfile[i["sha1"]].add(r.get("qid") or r.get("title"))
for r in rows:
    i=media.get(r.get("image_file"))
    if i:
        r["photo"]=i
        # exclude generic placeholders and images assigned to different horses
        r["photo_license_candidate"]=bool(i["license_candidate"] and i["sha1"] and len(byfile[i["sha1"]])==1 and not re.search(r"requestpicture|placeholder|no.image|silhouette",i["file"],re.I))
keys=["article","birth","parents","pedigree_table","three_gen_candidate","record","major_wins","profile_facts_candidate","photo_license_candidate"]
summary={region:{"sample":100,"checked":sum(r["status"]=="checked" for r in rows if r["region"]==region),**{k:sum(bool(r[k]) for r in rows if r["region"]==region) for k in keys}} for region in SEEDS}
(OUT/"rows.json").write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(OUT/"summary.json").write_text(json.dumps(summary,indent=2))
lines=["# International horse coverage audit","",datetime.datetime.now(datetime.timezone.utc).isoformat(),"","| Metric | NA | Europe | Oceania |","|---|---:|---:|---:|"]
for k in ["sample","checked"]+keys:lines.append("| "+k+" | "+" | ".join(str(summary[r][k]) for r in SEEDS)+" |")
lines+=["","Counts are out of the fixed 100 candidates per region. Unresolved titles and API failures are not proof of missing data. Pedigree and photo checks are heuristic candidates; no visual identification, factual conflict review, ancestor identity matching or puzzle-generation test has been performed. Photos are not approved for production until manually reviewed. No restricted racing databases used."]
(OUT/"summary.md").write_text("\n".join(lines)+"\n")
print("\n".join(lines))
