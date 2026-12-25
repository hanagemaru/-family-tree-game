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

# Square storefront art: same title treatment and sex-colored card diagram.
tile=Image.new("RGB",(512,512),"#203e30")
draw=ImageDraw.Draw(tile)
draw.rectangle((16,16,496,496),outline="#c4a05b",width=3)
def center(value,y,f,fill):
    box=draw.textbbox((0,0),value,font=f)
    draw.text(((512-(box[2]-box[0]))/2-box[0],y-box[1]),value,font=f,fill=fill)
center("THOROUGHBRED",48,font("DejaVuSans-Bold",20),"#ffe2a0")
center("PEDIGREE",84,font("DejaVuSerif-Bold",45),"#fffaf0")
center("PUZZLE",141,font("DejaVuSerif-Bold",45),"#fffaf0")
draw.line((162,304,162,330,350,330,350,304),fill="#ffe2a0",width=5)
draw.line((256,330,256,360),fill="#ffe2a0",width=5)
for (x,y,c,label) in [(115,210,"#2769b9","M"),(303,210,"#bf3e70","F"),(209,358,"#138474","G")]:
    draw.rounded_rectangle((x,y,x+94,y+94),radius=8,fill=c)
    draw.rounded_rectangle((x+5,y+5,x+89,y+84),radius=5,fill="#fffaf0")
    draw.rectangle((x+61,y+8,x+86,y+34),fill=c)
    draw.text((x+66,y+10),label,font=font("DejaVuSans-Bold",16),fill="#ffffff")
    draw.rectangle((x+17,y+44,x+77,y+51),fill=c)
    draw.rectangle((x+24,y+60,x+70,y+67),fill=c)
tile.save(out.parents[2]/"tile.png")
