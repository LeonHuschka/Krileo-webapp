"""Balance Oase portrait master. All filenames and filters are generated locally."""
import json, sys, subprocess as sp, io, math, functools
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps
from fontTools.ttLib import TTFont
import cairosvg

root, out = map(Path,sys.argv[1:3])
assets = Path(__file__).resolve().parents[1]/'assets'
data = json.loads((root/'input.json').read_text())
plan = json.loads((root/'plan.json').read_text())
words, takes = data['words'],data['takes']
W,H,F=1080,1920,30
gold, cream = '#e6bf78','#faebcc'
clamp=lambda x,a,b:max(a,min(x,b))
def run(*args):
    sp.run(['ffmpeg','-nostdin','-v','error','-y',*map(str,args)],check=True)
def source(i):
    return root/'raw'/Path(takes[i-1]['file']).name
def group(a,b):
    if not 0<=a<=b<len(words): raise ValueError('Ungültiger Wortbereich')
    return range(a,b+1)
# Build a frame-aligned edit decision list. Only remove verified long silent gaps.
segments=[]
spans={}
offset=0
for seg in plan['segments'][:50]:
    a,b=seg['first'],seg['last']
    group(a,b)
    for i in range(a,b+1):
        if i<b and words[i+1]['take']==words[i]['take'] and words[i+1]['at']-words[i]['end']<.92: continue
        take=words[i]['take']
        dur=takes[take-1]['duration']
        start=max(0,words[a]['at']-.16)
        stop=min(dur,words[i]['end']+.28)
        if a and words[a-1]['take']==take: start=max(start,min(words[a]['at'],words[a-1]['end']))
        if i+1<len(words) and words[i+1]['take']==take: stop=min(stop,max(words[i]['end'],words[i+1]['at']))
        frames=round((stop-start)*F)
        if frames<2: raise ValueError('Zu kurzer Take')
        for k in range(a,i+1):
            if k in spans: raise ValueError('Überlappende Takes')
            spans[k]=(offset/F+max(0,words[k]['at']-start),offset/F+min(frames/F,words[k]['end']-start))
        segments.append((take,start,frames,clamp(seg['zoom'],1,1.22)))
        offset+=frames
        a=i+1
if not 2*F<offset<=180*F: raise ValueError('Schnittlänge außerhalb 2–180 Sekunden')
end=offset/F
clips=[]
for j,(take,start,n,z) in enumerate(segments):
    f=root/f'part{j}.mp4'
    vf=f'fps=30,scale={2*round(540*z)}:{2*round(960*z)}:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,eq=saturation=0.96:contrast=1.025,tpad=stop_mode=clone:stop_duration=0.15'
    af=f'aresample=48000,apad,atrim=duration={n/F},afade=t=in:d=0.012,afade=t=out:st={max(0,n/F-.035)}:d=0.035'
    run('-ss',start,'-i',source(take),'-t',n/F,'-vf',vf,'-af',af,'-ac',2,'-c:v','libx264','-preset','veryfast','-crf',15,'-pix_fmt','yuv420p','-c:a','aac','-b:a','224k',f)
    clips.append("file '"+f.name+"'\nduration "+str(n/F))
(root/'parts.txt').write_text('\n'.join(clips)+'\n')
run('-f','concat','-safe',1,'-i',root/'parts.txt','-c','copy',root/'base.mp4')
for typ in ['marcellus','jost']:
    font=TTFont(assets/'fonts'/f'{typ}-latin.woff2')
    font.flavor=None
    font.save(root/f'{typ}.ttf')
@functools.lru_cache(None)
def face(size,serif=False):
    return ImageFont.truetype(str(root/('marcellus.ttf' if serif else 'jost.ttf')),size)
def line(img,text,y,size,accent='',serif=False,x=540,width=945,color=cream,align='center'):
    text=' '.join(text.split())[:68]
    d=ImageDraw.Draw(img)
    while size>24 and d.textlength(text,font=face(size,serif))>width: size-=1
    f=face(size,serif)
    if align=='center': x-=d.textlength(text,font=f)/2
    pos=text.lower().find(accent.lower()) if accent else -1
    parts=[(text,color)] if pos<0 else [(text[:pos],color),(text[pos:pos+len(accent)],gold),(text[pos+len(accent):],color)]
    for s,c in parts:
        d.text((x+1,y+3),s,font=f,anchor='lm',fill=(0,0,0,145))
        d.text((x,y),s,font=f,anchor='lm',fill=c)
        x+=d.textlength(s,font=f)
def layer(): return Image.new('RGBA',(W,H))
def overlay(im,lay,alpha):
    if alpha<=0:return
    alpha=min(1,alpha)
    if alpha<1:
        lay=lay.copy()
        lay.putalpha(lay.getchannel('A').point(lambda p:int(alpha*p)))
    im.paste(lay,(0,0),lay)
def smallcaps(img,text,y,x=540,width=860,size=31,align='center'):
    line(img,'\u200a'.join(text.upper()[:25]),y,size,x=x,width=width,color=gold,align=align)

intro=layer()
smallcaps(intro,plan['series'],613)
line(intro,plan['title'],686,73,serif=True)
label=layer()
x=696 if plan['nameSide']=='right' else 88
ImageDraw.Draw(label).line((x,956,x,1065),fill=gold,width=3)
line(label,plan['member'],991,64,serif=True,x=x+22,width=315,align='left')
smallcaps(label,plan['subject'],1048,x+22,310,25,'left')
# Logo and topic animate independently on a soft, deep green vignette.
yy,xx=np.ogrid[-1:1:H*1j,-1:1:W*1j]
light=np.clip(1-np.sqrt(xx*xx+yy*yy),0,1)
bg=Image.fromarray(np.uint8(np.array([20,38,30])+light[:,:,None]*[24,35,27]))
mark=layer()
logo=Image.open(io.BytesIO(cairosvg.svg2png(url=str(assets/'logo-gold.svg'),output_width=470,output_height=470))).convert('RGBA')
mark.paste(logo,(305,420))
topic=layer()
smallcaps(topic,plan['subject'],978,size=44)
line(topic,'in Metzingen',1074,70,serif=True)

phrases=[]
used=set()
for ph in plan['phrases']:
    a,b=ph['first'],ph['last']
    if a in spans and b in spans and a<=b and not used.intersection(range(a,b+1)):
        used.update(range(a,b+1))
        phrases.append((spans[a][0],spans[b][1],ph['text'],ph['gold']))
for k,(s,e) in spans.items():
    if k not in used: phrases.append((s,e,words[k]['word'],''))
phrases.sort()
details=[]
for obj in plan['details'][:6]:
    a,b=obj['first'],obj['last']
    if a not in spans or b not in spans: continue
    s,e=spans[a][0],min(spans[b][1]+.12,end-.5)
    if e-s<.32 or s<1.6: continue
    x,y=clamp(obj['x'],.05,.95),clamp(obj['y'],.05,.95)
    w,h=clamp(obj['width'],.09,.98),clamp(obj['height'],.05,.94)
    mode=obj['style']
    art=layer()
    if mode=='ring':
        box=(int((x-w/2)*W),int((y-h/2)*H),int((x+w/2)*W),int((y+h/2)*H))
        ImageDraw.Draw(art).ellipse(box,outline='#654f2e',width=10)
        ImageDraw.Draw(art).ellipse((box[0]+2,box[1]+2,box[2]-2,box[3]-2),outline=gold,width=5)
    else:
        take=clamp(obj['take'],1,len(takes))
        at=clamp(obj['at'],0,max(0,takes[take-1]['duration']-.12))
        run('-ss',at,'-i',source(take),'-frames:v',1,'-vf','scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920',root/'detail.png')
        base=Image.open(root/'detail.png').convert('RGB')
        if mode=='card':
            side=int(clamp(max(w*W,h*H)*1.12,420,W))
            left=int(clamp(x*W-side/2,0,W-side)); top=int(clamp(y*H-side/2,0,H-side))
            img=base.crop((left,top,left+side,top+side)).resize((680,680),Image.Resampling.LANCZOS)
            mask=Image.new('L',img.size)
            ImageDraw.Draw(mask).rounded_rectangle((0,0,679,679),35,fill=255)
            art.paste(img,(200,752),mask)
            ImageDraw.Draw(art).rounded_rectangle((200,752,879,1431),35,outline=gold,width=2)
        else:
            art=ImageOps.fit(base,(W,H),bleed=.11,centering=(x,y)).convert('RGBA')
    details.append((s,e,mode,art))

read=sp.Popen(['ffmpeg','-v','error','-i',str(root/'base.mp4'),'-an','-vf','fps=30','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=sp.PIPE)
af=f'[1:a]highpass=f=75,loudnorm=I=-15:TP=-1.5:LRA=9,aresample=48000,apad,atrim=duration={end+1.6}[a];[2:a]volume=0.62,adelay={round(end*1000)}:all=1[b];[a][b]amix=inputs=2:duration=first:normalize=0,afade=out:st={end+1.31}:d=.28[m]'.replace('d=.28','d=0.28')
enc=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-s','1080x1920','-pix_fmt','rgb24','-r','30','-i','-','-i',str(root/'base.mp4'),'-i',str(assets/'bowl.wav'),'-filter_complex',af,'-map','0:v','-map','[m]','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-crf','18','-c:a','aac','-b:a','192k','-movflags','+faststart',str(out)],stdin=sp.PIPE)
title_end=min(2.35,end*.26)
last=None
for n in range(offset+48):
    t=n/F
    if n>=offset:
        im=bg.copy()
        overlay(im,mark,(t-end)*3.2)
        overlay(im,topic,(t-end-.25)*3)
    else:
        buf=read.stdout.read(W*H*3)
        if len(buf)==W*H*3: last=Image.frombytes('RGB',(W,H),buf)
        elif n<offset-4: raise ValueError("Unvollständige Videospur")
        im=last.copy()
        visible=False
        for s,e,mode,art in details:
            if s<=t<e:
                visible=mode
                alpha=min(1,(t-s)*7,(e-t)*7)
                if mode=='card':
                    soft=im.resize((90,160)).filter(ImageFilter.GaussianBlur(1.2)).resize((W,H))
                    im=Image.blend(im,Image.blend(soft,Image.new('RGB',(W,H)),.29),alpha)
                overlay(im,art,alpha)
        if t<title_end:
            overlay(im,intro,(title_end-t)*7)
        else:
            if not visible and plan['nameSide']!='off':
                overlay(im,label,min(t-title_end,title_end+3.4-t)*5)
            for i,(s,e,text,accent) in enumerate(phrases):
                stop=min(e+.25,phrases[i+1][0]) if i+1<len(phrases) else end
                if s<=t<stop:
                    closing=i==len(phrases)-1
                    cap=Image.new('RGBA',(W,150))
                    line(cap,text,75,round((66 if closing else 61)*clamp(plan['captionScale'],.8,1.3)),accent,closing)
                    im.paste(cap,(0,380 if visible and visible!='card' else 582),cap)
                    break
    enc.stdin.write(im.tobytes())
read.stdout.close()
read.wait()
enc.stdin.close()
if enc.wait(): raise ValueError('Render fehlgeschlagen')
