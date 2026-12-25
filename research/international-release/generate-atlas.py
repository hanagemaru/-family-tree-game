"""Generate English OGP glyph masks from open-system DejaVu fonts, no external images."""
import json, pathlib
from PIL import Image, ImageDraw, ImageFont
out = pathlib.Path("international-preview-dist/src/server/intl-atlas.js")
out.parent.mkdir(parents=True, exist_ok=True)
fonts = "/usr/share/fonts/truetype/dejavu/"
def font(name,size): return ImageFont.truetype(fonts+name+".ttf",size)
serif=font("DejaVuSerif-Bold",28)
sans=font("DejaVuSans-Bold",12)
small=font("DejaVuSans",11)
number=font("DejaVuSans-Bold",45)
count=font("DejaVuSans-Bold",26)
atlas={}
def add(key,value,f):
    box=f.getbbox(value)
    w=max(1,round(f.getlength(value))); h=box[3]-box[1]
    img=Image.new("L",(w+3,max(1,h)),0); ImageDraw.Draw(img).text((0,-box[1]),value,font=f,fill=255)
    rects=[]
    for y in range(img.height):
        x=0
        while x<img.width:
            if img.getpixel((x,y))<128:x+=1;continue
            start=x
            while x<img.width and img.getpixel((x,y))>=128:x+=1
            rects.append([start,y,x-start,1])
    atlas[key]={"w":img.width,"h":img.height,"rects":rects}
for key,value,f in [
 ("top","THOROUGHBRED",sans),("main1","PEDIGREE",serif),("main2","PUZZLE",serif),("brand","hanage.app",sans),
 ("NA","NORTH AMERICA",sans),("Europe","EUROPE",sans),("Oceania","AUSTRALIA & NEW ZEALAND",sans),
 ("easy","EASY",sans),("normal","NORMAL",sans),("hard","HARD",sans),("clear","PEDIGREE COMPLETE",sans),
 ("hints","HINTS",sans),("mistakes","MISTAKES",sans),("subtitle","Connect famous racehorses",small),
 ("sire","SIRE",small),("dam","DAM",small),("horse","HORSE",small),("regions","3 regions · 3 levels",sans),("play","FREE BROWSER GAME",sans)
]:add(key,value,f)
for ch in "0123456789:":
    add("num:"+ch,ch,number);add("count:"+ch,ch,count)
out.write_text("export const ATLAS="+json.dumps(atlas,separators=(",",":"))+";\n")
