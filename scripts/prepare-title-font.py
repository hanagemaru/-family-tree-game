"""Prepare the licensed, pinned title-only font for the build directory.
The source file is not committed. A tiny WOFF2 subset preserves the chosen glyphs.
"""
import hashlib, io, re, zipfile, sys
from pathlib import Path
from urllib.request import Request, urlopen
from fontTools import subset
from fontTools.ttLib import TTFont
SOURCE="https://modi.jpn.org/download/MODI_Senobi-Gothic_2017_0702.zip"
DIGEST="6e4315d9c0421a7043fff4ef4d93050da982ed39e747876659e2d6a73764fb8b"
TITLE="競走馬血統ならべ"
out=Path(sys.argv[1] if len(sys.argv)>1 else "dist")/"assets/title"
out.mkdir(parents=True,exist_ok=True)
req=Request(SOURCE,headers={"User-Agent":"Mozilla/5.0 HorsePedigreeTitleFont/1.0"})
with urlopen(req,timeout=45) as response:
    archive=response.read(24_000_001)
if len(archive)>24_000_000:raise RuntimeError("archive too large")
with zipfile.ZipFile(io.BytesIO(archive)) as z:
    match=None
    for item in z.infolist():
        if item.filename.lower().endswith((".ttf",".otf",".woff",".woff2")) and item.file_size<24_000_000:
            data=z.read(item)
            if hashlib.sha256(data).hexdigest()==DIGEST:match=data;break
    if match is None:raise RuntimeError("Pinned Senobi Bold file missing; review upstream change")
    font=TTFont(io.BytesIO(match))
    assert all(ord(c) in font.getBestCmap() for c in TITLE),"missing title glyph"
    opts=subset.Options()
    opts.name_IDs=["*"];opts.name_legacy=True;opts.name_languages=["*"]
    sub=subset.Subsetter(options=opts);sub.populate(text=TITLE);sub.subset(font)
    font.flavor="woff2"
    dest=out/"senobi-title.woff2";font.save(dest)
    check=TTFont(dest)
    assert all(ord(c) in check.getBestCmap() for c in TITLE)
    for item in z.infolist():
        if item.filename.lower().endswith(".txt") and not item.filename.startswith("__MACOSX") and item.file_size<100000:
            safe=re.sub(r"[^a-zA-Z0-9_.-]","_",Path(item.filename).name)
            (out/("upstream-"+safe)).write_bytes(z.read(item))
    (out/"license.txt").write_text("Senobi Gothic Bold / MODI工場 / M+ FONTS derivative.\nSource: "+SOURCE+"\nTerms: https://modi.jpn.org/licence.php\nOriginal SHA-256: "+DIGEST+"\nSubset and WOFF2 conversion for fixed game title. Original name metadata and upstream license notices retained.\n",encoding="utf-8")
print("TITLE_FONT_OK",dest,dest.stat().st_size, TITLE)
