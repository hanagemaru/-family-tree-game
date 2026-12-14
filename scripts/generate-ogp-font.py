"""Render the existing game title and UI typefaces into bounded bitmap rectangles.
Build-time only. No font loading or network requests in the Worker.
"""
from pathlib import Path
from urllib.request import Request,urlopen
from urllib.parse import quote
from fontTools.ttLib import TTFont
from PIL import Image,ImageFont,ImageDraw
import io,re,json
def get(url):
    with urlopen(Request(url,headers={'User-Agent':'Mozilla/5.0 Chrome/120.0 Safari/537.36'}),timeout=40) as r:
        return r.read(4_000_001)
def unpack(data):
    font=TTFont(io.BytesIO(data));font.flavor=None
    out=io.BytesIO();font.save(out);return out.getvalue(),font.getBestCmap()
def google(family,text):
    css=get('https://fonts.googleapis.com/css2?family='+family+'&text='+quote(text)+'&display=swap').decode()
    links=re.findall(r'url\((https://[^)]+)\)',css)
    if len(links)!=1:raise RuntimeError('Expected a single font subset for '+family)
    data,cmap=unpack(get(links[0]))
    assert all(ord(c) in cmap for c in text)
    return data
title,_=unpack(Path('dist/assets/title/senobi-title.woff2').read_bytes())
ui=google('Noto+Sans+JP:wght@700','初級中級上級クリアタイムヒントミス自動配置hanage.app')
num=google('Jost:wght@800','0123456789:')
atlas={}
def render(key,text,data,size,monospace=False):
    font=ImageFont.truetype(io.BytesIO(data),size)
    left,top,right,bottom=font.getbbox(text)
    w=max(1,round(font.getlength(text)),right)-min(0,left)
    if monospace:
        boxes=[font.getbbox(c) for c in '0123456789:']
        top=min(b[1] for b in boxes);bottom=max(b[3] for b in boxes)
        widths=[max(round(font.getlength(c)),font.getbbox(c)[2]) for c in '0123456789']
        w=max(w,max(widths)) if text!=':' else w
    h=max(1,bottom-top)
    mask=Image.new('L',(w,h))
    ImageDraw.Draw(mask).text(((w-round(font.getlength(text)))//2 if monospace else -left,-top),text,font=font,fill=255)
    rects=[];active={}
    for y in range(h):
        spans=[];x=0
        while x<w:
            if mask.getpixel((x,y))<128:x+=1;continue
            start=x
            while x<w and mask.getpixel((x,y))>=128:x+=1
            spans.append((start,x-start))
        now={}
        for x,width in spans:
            k=(x,width)
            if k in active:active[k][3]+=1;now[k]=active[k]
            else:
                r=[x,y,width,1];rects.append(r);now[k]=r
        active=now
    assert rects,key
    atlas[key]={'w':w,'h':h,'rects':rects}
for key,text,size in [('titleTop','競走馬',34),('titleMain','血統ならべ',46)]:
    render(key,text,title,size)
for key,text,size in [('easy','初級',25),('normal','中級',25),('hard','上級',25),('clear','クリアタイム',19),('hint','ヒント',17),('miss','ミス',17),('auto','自動配置',17),('brand','hanage.app',17)]:
    render(key,text,ui,size)
for key,size in [('large:',70),('medium:',45),('count:',32)]:
    for char in '0123456789:':render(key+char,char,num,size,True)
assert atlas['titleMain']['w']<=260, atlas['titleMain']['w']
assert max(atlas['medium:'+c]['w'] for c in '0123456789')*6+atlas['medium::']['w']<=248
assert max(atlas['large:'+c]['w'] for c in '0123456789')*4+atlas['large::']['w']<=248
source='// Generated from game title Senobi, Noto Sans JP and Jost. See scripts/generate-ogp-font.py.\nexport const ATLAS='+json.dumps(atlas,separators=(',',':'),ensure_ascii=False)+';\n'
Path('src/server/ogp-font.generated.js').write_text(source,encoding='utf-8')
print('HORSE_OGP_FONT_SOURCE '+json.dumps(source,ensure_ascii=False))
