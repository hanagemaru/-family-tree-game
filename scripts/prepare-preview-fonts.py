"""Build real font specimens for the isolated preview; never publish Kaiso font data."""
import hashlib, html, io, json, re, zipfile
from pathlib import Path
from urllib.parse import urljoin, urlparse, unquote
from urllib.request import Request, urlopen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

OUT=Path("dist/preview-fonts")
OUT.mkdir(parents=True,exist_ok=True)
TITLE="競走馬血統ならべ"
UI="はじめからつづきから初級中級上級自己ベストランキング遊び方完成図を見る"
MODI="https://modi.jpn.org/font_senobi.php"
KAISO="https://moji-waku.com/download/kaiso_up.zip"
status={}
cards=[]
css=[]
def fetch(url, referer=None):
    req=Request(url,headers={"User-Agent":"Mozilla/5.0 (compatible; HorsePedigreeFontReview/1.0)",**({"Referer":referer} if referer else {})})
    with urlopen(req,timeout=18) as f:
        data=f.read(24_000_001)
        if len(data)>24_000_000: raise ValueError("download too large")
        return data
def names(f):
    return " ".join(f["name"].getDebugName(n) or "" for n in [1,2,4,6,16,17])
def font_files(data):
    if zipfile.is_zipfile(io.BytesIO(data)):
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            return [(p,z.read(p)) for p in z.namelist() if p.lower().endswith((".ttf",".otf",".woff",".woff2")) and not p.startswith("__MACOSX") and z.getinfo(p).file_size<24_000_000], [(p,z.read(p)) for p in z.namelist() if p.lower().endswith(".txt") and z.getinfo(p).file_size<100000 and not p.startswith("__MACOSX")]
    return [("font",data)],[]
def validate(raw, family, glyphs):
    f=TTFont(io.BytesIO(raw))
    if not re.search(family,names(f),re.I): raise ValueError("unexpected font family: "+names(f))
    missing=[c for c in dict.fromkeys(glyphs) if ord(c) not in f.getBestCmap()]
    if missing: raise ValueError("missing glyphs: "+"".join(missing))
    return f
def modi_sources():
    # The download button on the official page may be an href, form action or
    # inline JS. Also accept its own webfont sample files if present.
    urls=[]
    page=fetch(MODI).decode("utf-8",errors="replace")
    for x in re.findall(r"""['"]([^'"\s<>]*(?:senobi|Senobi)[^'"\s<>]*\.(?:zip|ttf|woff2?)(?:\?[^'"\s<>]*)?)['"]""",page,re.I):
        u=urljoin(MODI,html.unescape(x))
        if urlparse(u).hostname in ("modi.jpn.org","www.modi.jpn.org"): urls.append(u)
    for x in re.findall(r"""(?:href|action|src)\s*=\s*['"]([^'"]+)['"]""",page,re.I):
        if re.search(r"senobi|download|\.zip",x,re.I):
            u=urljoin(MODI,html.unescape(x))
            if urlparse(u).hostname in ("modi.jpn.org","www.modi.jpn.org") and u!=MODI and not re.search(r"\.(?:png|jpg|gif|php)$",u,re.I):urls.append(u)
    # Known archive filename from the official download page; discover host path.
    filename="MODI_Senobi-Gothic_2017_0702.zip"
    for folder in ["","font/","fonts/","download/","dl/","zip/","data/"]:
        urls.append(urljoin(MODI,folder+filename))
    return list(dict.fromkeys(urls))
def senobi_card(key,label,weight,source):
    return f'<article class="native" style="--face:\'{label}\';--weight:{weight}"><h2>せのびゴシック { {"700":"Bold","500":"Medium","400":"Regular"}[str(weight)] } <small>元から70%の狭幅設計</small></h2><div class="logo"><div class="top"><span>競走馬</span></div><div class="main">血統ならべ</div></div><div class="ui" style="font-weight:{weight}">はじめから　つづきから<br>初級　中級　上級</div><nav><a href="./?font={key}">タイトルのみ</a><a href="./?font={key}&amp;ui=1">UIも同じ書体</a></nav><small>収録文字確認済み・実ファイル使用</small></article>'
try:
    found={}
    notices=[]
    try: urls=modi_sources()
    except Exception as e:
        print("Official Senobi page:",str(e))
        urls=[]
    # Verified archive mirror manifest identifies this exact Regular file.
    mirror="https://cn.windfonts.com/fonts-packages/snbgjp/source/Regular.ttf"
    for url in urls+[mirror]:
        if 700 in found and 500 in found and 400 in found:break
        try:
            raw=fetch(url,MODI)
            if url==mirror and hashlib.sha256(raw).hexdigest()!="5221c54f92cd49654828d41fed8800c4ef48b887b7ea0bab6a672ad49d457e2a":
                raise ValueError("mirror digest mismatch")
            files,txts=font_files(raw)
            for filename,data in files:
                try:
                    f=validate(data,r"senobi",TITLE+UI)
                    name=names(f)
                    weight=700 if re.search(r"bold",name+" "+filename,re.I) else 500 if re.search(r"medium",name+" "+filename,re.I) else int(f["OS/2"].usWeightClass)
                    if weight not in (400,500,700) or weight in found:continue
                    found[weight]=(f,url,hashlib.sha256(data).hexdigest(),name)
                    notices.extend(txts)
                except Exception as e: print("Skip file",filename,str(e))
            print("Senobi",url,"weights",list(found))
        except Exception as e:print("Senobi source unavailable",url,str(e))
    for weight,(f,source,digest,name) in sorted(found.items(),reverse=True):
        label,key={700:("Senobi Preview Bold","senobi"),500:("Senobi Preview Medium","senobi500"),400:("Senobi Preview Regular","senobi400")}[weight]
        f.flavor="woff2";file=f"senobi-{weight}.woff2";f.save(OUT/file)
        css.append(f'@font-face{{font-family:"{label}";src:url("./{file}") format("woff2");font-weight:100 900;font-display:swap;}}')
        cards.append(senobi_card(key,label,weight,source))
        status[key]={"available":True,"source":source,"font":name,"sha256_original":digest,"glyphs_checked":TITLE+UI}
    for n,data in dict(notices).items():
        safe=re.sub(r"[^A-Za-z0-9_.-]","_",Path(n).name)
        if safe:(OUT/("upstream-"+safe)).write_bytes(data)
    if not found:raise ValueError("No verified Senobi face downloaded")
    if 700 not in found:
        cards.append('<article><h2>せのびゴシック Bold</h2><p>Boldの原ファイル未取得。別ウェイトをBoldとして表示しません。</p></article>')
        status["senobi"]={"available":False,"reason":"Bold source not obtained"}
except Exception as e:
    print("Senobi failed:",str(e));status["senobi"]={"available":False,"reason":str(e)}
    cards.append('<article><h2>せのびゴシック</h2><p>実フォントを取得できなかったため、この版では未表示。</p><a href="https://modi.jpn.org/font_senobi.php">公式配布元</a></article>')
(OUT/"senobi.css").write_text("\n".join(css),encoding="utf-8")
(OUT/"senobi-license.txt").write_text("Senobi Gothic: MODI工場 / M+ FONTS derivative.\nOfficial source: "+MODI+"\nTerms: https://modi.jpn.org/licence.php\nCommercial/non-commercial use, web embedding, conversion and redistribution permitted by author. See upstream license documents included when available. Converted to WOFF2 for website rendering; original font names retained.\n",encoding="utf-8")

def render_fixed(font_data,dest):
    # Render a single precomposed logo. No individual glyph assets, font files,
    # or runtime typeface selection for Kaiso are provided to visitors.
    f=TTFont(io.BytesIO(font_data));f.flavor=None
    buf=io.BytesIO();f.save(buf);data=buf.getvalue()
    canvas=Image.new("RGBA",(900,320),(0,0,0,0))
    draw=ImageDraw.Draw(canvas)
    ink=(247,247,239,255);line=(201,199,165,255)
    def row(text,size,y,width):
        face=ImageFont.truetype(io.BytesIO(data),size)
        box=face.getbbox(text)
        im=Image.new("RGBA",(box[2]-box[0]+4,box[3]-box[1]+4),(0,0,0,0))
        ImageDraw.Draw(im).text((2-box[0],2-box[1]),text,font=face,fill=ink)
        # Match the C2 reference's slight oblique; preserve native width.
        k=.1584;pad=round(im.height*k)
        im=im.transform((im.width+pad,im.height),Image.Transform.AFFINE,(1,k,-pad,0,1,0),resample=Image.Resampling.BICUBIC)
        if im.width>width:
            im=im.resize((width,round(im.height*width/im.width)),Image.Resampling.LANCZOS)
        canvas.alpha_composite(im,((900-im.width)//2,y))
        return im.width,im.height
    w,h=row("競走馬",110,20,360)
    y=20+h//2;left=(900-w)//2;right=(900+w)//2
    draw.line((left-154,y,left-34,y),fill=line,width=5)
    draw.line((right+34,y,right+154,y),fill=line,width=5)
    row("血統ならべ",185,135,790)
    canvas.save(dest)
try:
    archive=fetch(KAISO,"https://moji-waku.com/kaiso/")
    files,_=font_files(archive)
    match=None
    for filename,data in files:
        try:
            f=validate(data,r"kaiso|廻想",TITLE)
            if not re.search(r"up|next|廻想",names(f)+" "+filename,re.I):continue
            match=(data,names(f),filename);break
        except Exception as e:print("Kaiso skip",filename,str(e))
    if not match:raise ValueError("No matching Kaiso font containing all title glyphs")
    data,name,filename=match
    render_fixed(data,OUT/"kaiso-fixed-logo.png")
    status["kaiso"]={"available":True,"source":KAISO,"font":name,"file":filename,"sha256_original":hashlib.sha256(data).hexdigest(),"glyphs_checked":TITLE,"output":"fixed logo PNG only"}
    cards.append('<article class="native"><h2>廻想体 ネクスト UP B<small>実フォントによる固定ロゴ・字幅そのまま</small></h2><img class="fixed-logo" src="./preview-fonts/kaiso-fixed-logo.png" alt="競走馬 血統ならべ"><p class="native-info">書体の選択機能ではなく、固定ロゴ画像として比較。<br>フォントデータは配信していません。</p></article>')
except Exception as e:
    status["kaiso"]={"available":False,"reason":str(e)}
    cards.append('<article><h2>廻想体 ネクスト UP B</h2><p>実フォントを取得できなかったため、この版では未表示。</p><a href="https://moji-waku.com/kaiso/">公式配布元</a></article>')
    print("Kaiso failed:",str(e))
page=Path("docs/samples/title-font-review.html").read_text(encoding="utf-8")
page=page.replace("<!-- EXTRA_FONT_CANDIDATES -->","\n".join(cards))
# Check real browser font availability separately; don't count absent variants as loaded.
extra_checks=[[{700:"Senobi Preview Bold",500:"Senobi Preview Medium",400:"Senobi Preview Regular"}[w],str(w)] for w in (700,500,400) if status.get({700:"senobi",500:"senobi500",400:"senobi400"}[w],{}).get("available")]
if extra_checks:
    page=page.replace("Promise.all([[","Promise.all("+json.dumps(extra_checks,ensure_ascii=False)[:-1]+",[",1)
# The status message includes only the actual font loading checks.
Path("dist/title-font-review.html").write_text(page,encoding="utf-8")
(OUT/"status.json").write_text(json.dumps(status,ensure_ascii=False,indent=2),encoding="utf-8")
print(json.dumps(status,ensure_ascii=False))
