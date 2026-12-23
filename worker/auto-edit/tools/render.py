"""Balance Oase portrait master. All filenames and filters are generated locally."""
import json, sys, subprocess as sp, io, math, functools
from pathlib import Path
import numpy as np
import photos
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps
from fontTools.ttLib import TTFont
from motion import camera, make_inserts, Broll, logo_parts, fly, paste, opening, speak

root, out = map(Path,sys.argv[1:3])
assets = Path(__file__).resolve().parents[1]/'assets'
data = json.loads((root/'input.json').read_text())
plan = json.loads((root/'plan.json').read_text())
words, takes = data['words'],data['takes']
montage=data.get("montage",False)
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
        if i<b and words[i+1]['take']==words[i]['take'] and (plan.get('keepPauses') or words[i+1]['at']-words[i]['end']<.68): continue
        take=words[i]['take']
        dur=takes[take-1]['duration']
        start=max(0,words[a]['at']-.16)
        stop=min(dur,words[i]['end']+(.48 if i==len(words)-1 else .21))
        if a and words[a-1]['take']==take: start=max(start,min(words[a]['at'],words[a-1]['end']))
        if i+1<len(words) and words[i+1]['take']==take: stop=min(stop,max(words[i]['end'],words[i+1]['at']))
        if montage: start,stop=words[a]['at'],words[i]['end']
        frames=round((stop-start)*F)
        if frames<2: raise ValueError('Zu kurzer Take')
        for k in range(a,i+1):
            if k in spans: raise ValueError('Überlappende Takes')
            spans[k]=(offset/F+max(0,words[k]['at']-start),offset/F+min(frames/F,words[k]['end']-start))
        segments.append((take,start,frames,1 if plan.get('shots') else clamp(seg['zoom'],1,1.22)))
        offset+=frames
        a=i+1
if not 2*F<offset<=180*F: raise ValueError('Schnittlänge außerhalb 2–180 Sekunden')
end=offset/F
clips=[]
for j,(take,start,n,z) in enumerate(segments):
    f=root/f'part{j}.mp4'
    vf=f'fps=30,scale={2*round(540*z)}:{2*round(960*z)}:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,eq=saturation=0.96:contrast=1.025,tpad=stop_mode=clone:stop_duration=0.15'
    af=f'aresample=48000,apad,atrim=duration={n/F},afade=t=in:d=0.012,afade=t=out:st={max(0,n/F-.035)}:d=0.035'
    extra=[] if takes[take-1].get("audio",True) else ["-f","lavfi","-i","anullsrc=r=48000:cl=stereo"]
    if montage: af+=f',afade=t=in:d=0.12,afade=t=out:st={max(0,n/F-.14)}:d=0.14'
    run('-ss',start,'-i',source(take),*extra,'-t',n/F,'-vf',vf,'-af',af,'-ac',2,'-c:v','libx264','-preset','veryfast','-crf',15,'-pix_fmt','yuv420p','-c:a','aac','-b:a','224k',f)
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

# Anchor editorial overlays to the final timeline, including reordered takes.
cards=[]
for card in plan.get('cards',[])[:3]:
    a,b=card['first'],card['last']
    if a not in spans or b not in spans or spans[b][1]<spans[a][0]:continue
    start=max(0,spans[a][0]-.2)
    stop=min(end,max(start+1.9,spans[b][1]+.28))
    if stop-start<1 or any(start<e and s<stop for s,e,_ in cards):continue
    title,body,source_text=(' '.join(card[k].split()) for k in ('title','body','source'))
    if not title or max(map(len,(title,body,source_text)))>60:continue
    art=layer()
    draw=ImageDraw.Draw(art)
    height=146+int(bool(body))*70+int(bool(source_text))*53
    top=610-height
    draw.rounded_rectangle((62,top,1018,610),26,fill='#16372e',outline=gold,width=3)
    line(art,title,top+70,58,serif=True,width=878)
    if body:line(art,body,top+148,46,width=878,color=gold)
    if source_text:line(art,source_text,559,31,width=878)
    cards.append((start,stop,art))

mode_text=plan.get("textMode","normal")
photo_groups,photo_log=photos.prepare(root,plan,takes,spans,end,face)
intro=plan.get("intro",{})
first=next(iter(spans))
last_intro=intro.get("last",first)
title_end=min(end*.32,2.4,max(.85,spans.get(last_intro,spans[first])[1]+.06))
heading=(intro.get("small","")[:18],intro.get("large","")[:20])
if not heading[1]:heading=("",words[first]["word"])
shots=[(0,1,0,"low")]
for sh in sorted(plan.get("shots",[]),key=lambda obj:spans.get(obj["first"],(end,))[0]):
    if sh["first"] not in spans: continue
    a=spans[sh['first']][0]
    spec=(clamp(sh['zoom'],1,1.19),clamp(sh['drift'],-.07,.07),sh['position'])
    if a<.35: shots[0]=(0,1,spec[1],spec[2])
    elif a-shots[-1][0]>.64:shots.append((a,*spec))
if len(shots)==1:
    for i in range(1,math.ceil(end/2.5)):shots.append((i*2.5,1.13 if i%2 else 1,.04,'low'))
roll=Broll(make_inserts(root,plan,takes,spans,end))
label=layer()
x=696 if plan['nameSide']=='right' else 88
ImageDraw.Draw(label).line((x,956,x,1065),fill=gold,width=3)
line(label,plan['member'],991,64,serif=True,x=x+22,width=315,align='left')
smallcaps(label,plan['subject'],1048,x+22,310,25,'left')
# Logo and topic animate independently on a soft, deep green vignette.
yy,xx=np.ogrid[-1:1:H*1j,-1:1:W*1j]
light=np.clip(1-np.sqrt(xx*xx+yy*yy),0,1)
bg=Image.fromarray(np.uint8(np.array([20,38,30])+light[:,:,None]*[24,35,27]))
ring,butter=logo_parts(assets/'logo-gold.svg')
topic=layer()
smallcaps(topic,plan['subject'],978,size=44)
line(topic,'in Metzingen',1074,70,serif=True)

phrases=[]
used=set()
for ph in plan['phrases']:
    a,b=ph['first'],ph['last']
    if a in spans and b in spans and a<=b and not used.intersection(range(a,b+1)):
        used.update(range(a,b+1))
        phrases.append((spans[a][0],spans[b][1],ph['text'],ph['gold'],[spans[k][0] for k in range(a,b+1) if k in spans]))
for k,(s,e) in spans.items():
    if not montage and k not in used: phrases.append((s,e,words[k]['word'],'',[s]))
if montage:
    phrases=[(s,e,text,accent,[s+min(.9,(e-s)*.48)*k/max(1,len(text.split())-1) for k in range(len(text.split()))]) for s,e,text,accent,_ in phrases if text.strip()]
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

if montage: (root/'render.txt').write_text(f'Bildmontage · {len(segments)} Einstellungen')
if photo_log:
    with (root/'render.txt').open('a') as report:
        report.write(' · '+', '.join(photo_log))
read=sp.Popen(['ffmpeg','-v','error','-i',str(root/'base.mp4'),'-an','-vf','fps=30','-frames:v',str(offset),'-f','rawvideo','-pix_fmt','rgb24','-'],stdout=sp.PIPE)
af=f'[1:a]highpass=f=75,loudnorm=I=-15:TP=-1.5:LRA=9,aresample=48000,apad,atrim=duration={end+2.0}[a];[2:a]volume=0.62,adelay={round((end+.35)*1000)}:all=1[b];[a][b]amix=inputs=2:duration=first:normalize=0,afade=out:st={end+1.71}:d=.28[m]'.replace('d=.28','d=0.28')
enc=sp.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-s','1080x1920','-pix_fmt','rgb24','-r','30','-i','-','-i',str(root/'base.mp4'),'-i',str(assets/'bowl.wav'),'-filter_complex',af,'-map','0:v','-map','[m]','-c:v','libx264','-pix_fmt','yuv420p','-preset','veryfast','-crf','18','-c:a','aac','-b:a','192k','-movflags','+faststart',str(out)],stdin=sp.PIPE)

last=None
for n in range(offset+60):
    t=n/F
    if n>=offset:
        im=bg.copy()
        u=t-end
        paste(im,ring,305,420,min(1,u*3.2))
        fly(im,butter,u,True)
        if mode_text=="normal":overlay(im,topic,(u-.57)*4.5)
    else:
        buf=read.stdout.read(W*H*3)
        if len(buf)==W*H*3: last=Image.frombytes('RGB',(W,H),buf)
        elif n<offset-4: raise ValueError("Unvollständige Videospur")
        im,position=camera(last,t,shots)
        if im is last:im=last.copy()
        insert,blend=roll.get(t)
        fan=any(a<=t<b for a,b,_ in photo_groups)
        if fan:insert=None
        if insert is not None: im=Image.blend(im,insert,blend)
        visible=False
        for s,e,mode,art in details:
            if s<=t<e and insert is None and not fan:
                visible=mode
                alpha=min(1,(t-s)*7,(e-t)*7)
                if mode=='card':
                    soft=im.resize((90,160)).filter(ImageFilter.GaussianBlur(1.2)).resize((W,H))
                    im=Image.blend(im,Image.blend(soft,Image.new('RGB',(W,H)),.29),alpha)
                overlay(im,art,alpha)
        card_active=False
        for start,stop,art in cards:
            if start<=t<stop and not fan and mode_text=="normal":
                overlay(im,art,min((t-start+.05)*10,(stop-t)*10))
                card_active=True
        if fan:
            photos.paint(im,t,photo_groups)
        elif t<title_end and insert is None and mode_text!="none":
            opening(im,t,heading,title_end,face,butter)
        elif mode_text=="normal":
            if insert is None and not visible and plan['nameSide']!='off':
                overlay(im,label,min(t-title_end-.2,title_end+2.95-t)*5)
            if insert is not None:position="low"
            if visible:position="high"
            if card_active:position="below"
            for i,(s,e,text,accent,times) in enumerate(phrases):
                stop=min(e+.31,phrases[i+1][0]-.04) if i+1<len(phrases) else end-.1
                if s-.04<=t<stop and e>title_end-.05:
                    speak(im,t,(times,text,accent),position,face,clamp(plan['captionScale'],.8,1.25),i==len(phrases)-1)
                    break
    enc.stdin.write(im.tobytes())
roll.close()
read.stdout.close()
read.wait()
enc.stdin.close()
if enc.wait(): raise ValueError('Render fehlgeschlagen')
