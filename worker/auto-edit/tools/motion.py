"""Motion language of the Oase voucher reel. Coordinates refer to the 1080 master."""
from pathlib import Path
import math, io, subprocess, xml.etree.ElementTree as ET
import cairosvg
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

W,H=1080,1920
GOLD,WHITE='#edc371','#fff1d2'
def limit(v,lo=0,hi=1):return min(hi,max(lo,v))
def ease(t):
    x=limit(t)
    return 1-(1-x)**3

# Only reviewed, public Pexels assets. Model output cannot select arbitrary URLs.
# Source and creator via https://www.pexels.com/video/<id>/
STOCK={
    'massage':('7575402','uhd_3840_2160_24fps',1.22),
    'snow':('19492585','uhd_3840_2160_30fps',.4),
    'tattoo':('4343481','hd_1920_1080_24fps',.6),
    'facial':('4264878','uhd_3840_2160_30fps',.45),
    'tea':('3568312','hd_1280_720_24fps',.3),
    'gift':('5974733','uhd_2160_4096_30fps',.7),
}
def insert_source(obj,root,takes):
    kind=obj['asset']
    if kind=='take':
        i=obj['take']
        if not 1<=i<=len(takes):raise ValueError('Take')
        take=takes[i-1]
        return root/'raw'/Path(take['file']).name,limit(obj['at'],0,max(0,take['duration']-2.6))
    ident,fmt,at=STOCK[kind]
    f=root/('stock-'+ident+'.mp4')
    if not f.exists():
        url=f'https://videos.pexels.com/video-files/{ident}/{ident}-{fmt}.mp4'
        temp=f.with_suffix('.partial')
        subprocess.run(['curl','-fsS','--proto','=https','--max-time','55','--max-filesize','95000000','--retry','1',url,'-o',str(temp)],check=True)
        temp.replace(f)
    return f,at

def make_inserts(root,plan,takes,spans,end):
    inserts=[]
    report=[]
    for obj in plan.get('inserts',[])[:3]:
        a,b=obj['first'],obj['last']
        if a not in spans or b not in spans or b<a:continue
        s=max(.12,spans[a][0]-.06)
        e=min(end-.42,s+2.55,max(s+1.12,spans[b][1]+.09))
        if e-s<.55 or any(s<y and e>x for x,y,_ in inserts):continue
        try:
            src,at=insert_source(obj,root,takes)
            dst=root/f'insert{len(inserts)}.mp4'
            # Keep both hands visible in landscape footage using a portrait cutaway on a soft bleed.
            vf=('fps=30,split=2[wide][in];[wide]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=12:2,eq=brightness=-0.16,scale=1080:1920[bg];'
                '[in]scale=1080:1350:force_original_aspect_ratio=increase,crop=1080:1350,setsar=1[fg];[bg][fg]overlay=0:285,setsar=1')
            if obj['asset']!='massage':
                vf='fps=30,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1'
            subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-ss',str(at),'-i',str(src),'-t',str(e-s+.09),'-an','-vf',vf,'-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','16',str(dst)],check=True)
            if dst.stat().st_size<2048: raise ValueError('leerer Clip')
            inserts.append((s,e,dst))
            report.append('Pexels '+STOCK[obj['asset']][0] if obj['asset'] in STOCK else 'Detailtake')
        except (OSError,ValueError,KeyError,subprocess.CalledProcessError):
            report.append('Einspieler fehlt ('+obj['asset']+')')
    (root/'render.txt').write_text(', '.join(report) or 'Originalmaterial')
    return inserts

class Broll:
    def __init__(self,clips):
        self.clips=clips
        self.reader=None
        self.path=None
    def close(self):
        if self.reader:
            self.reader.stdout.close()
            self.reader.wait()
            self.reader=None
    def get(self,t):
        for s,e,path in self.clips:
            if s<=t<e:
                if path!=self.path:
                    self.close()
                    self.path=path
                    self.reader=subprocess.Popen(['ffmpeg','-v','quiet','-i',str(path),'-an','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE)
                raw=self.reader.stdout.read(W*H*3)
                if len(raw)==W*H*3:
                    return Image.frombytes('RGB',(W,H),raw),limit(min(t-s,e-t)*16)
        self.close()
        return None,0

def logo_parts(path):
    def render(ids):
        root=ET.parse(path).getroot()
        for i,p in enumerate(list(root)):
            if i not in ids:root.remove(p)
            else:
                for key in ['fill','stroke']:
                    if p.get(key,'').startswith('#'):p.set(key,'#e5b967')
        return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=ET.tostring(root),output_width=470,output_height=470))).convert('RGBA')
    return render([0,2,3]),render([1]).crop((90,98,380,311))

def paste(im,art,x,y,alpha=1):
    if alpha<=0:return
    mask=art.getchannel('A')
    if alpha<1:mask=mask.point(lambda p:int(alpha*p))
    im.paste(art,(round(x),round(y)),mask)

def fly(im,butter,t,outro=False):
    if outro:
        q=limit((t-.05)/.78)
        p=q*q*(3-2*q)
        x=-115+655*p
        y=950-325*p-130*math.sin(math.pi*p)+37*math.sin(2*math.pi*p)
        z=.53+.47*p
        angle=(-34*math.sin(math.pi*p)+18*math.sin(2*math.pi*p))
        alpha=1
    else:
        p=limit(t)
        x=1010-250*ease(p)+45*math.sin(6*p)
        y=820+280*p-65*math.sin(math.pi*p)
        angle=-25+45*math.sin(5*p)
        z=.54
        alpha=limit(min(p,1-p)*6)
    wing=1-(.66*math.sin(14*p)**2 if not outro or p<.85 else .66*math.sin(14*p)**2*(1-p)/.15)
    if outro and p==1:wing=1
    b=butter.resize((round(290*z*wing),round(213*z)),Image.Resampling.LANCZOS)
    if abs(angle)>.2:b=b.rotate(angle,Image.Resampling.BICUBIC,expand=True)
    paste(im,b,x-b.width/2,y-b.height/2,alpha)

def camera(im,t,shots):
    k=max(i for i,row in enumerate(shots) if row[0]<=t)
    a,z,d,position=shots[k]
    r=limit((t-a)/max(.4,(shots[k+1][0] if k+1<len(shots) else a+2.1)-a))
    mult=limit(z+d*(.5-.5*math.cos(math.pi*r)),1,1.235)
    if k==0:mult=limit(mult+.084*ease(t/.68),1,1.22)
    if mult<1.002:return im,position
    dw=W-W/mult;dh=H-H/mult
    left=dw*.49;top=dh*.385
    return im.resize((W,H),Image.Resampling.BICUBIC,box=(left,top,W-dw+left,H-dh+top)),position

def glyph(im,txt,font,x,y,color,alpha=1):
    if not txt or alpha<=0:return
    l,top,r,b=font.getbbox(txt,anchor='lm')
    w,h=r-l+26,b-top+26
    m=Image.new('L',(w,h))
    ImageDraw.Draw(m).text((13-l,13-top),txt,font=font,anchor='lm',fill=255)
    pos=(int(x+l-13),int(y+top-13))
    shadow=m.filter(ImageFilter.GaussianBlur(4)).point(lambda c:int(c*.68*limit(alpha)))
    im.paste((18,20,13),(pos[0]+1,pos[1]+4,pos[0]+1+w,pos[1]+4+h),shadow)
    im.paste(color,pos+(pos[0]+w,pos[1]+h),m.point(lambda c:int(c*limit(alpha))))

def opening(im,t,intro,dur,face,butter):
    small,large=intro
    scale=min(1,dur/1.05)
    t0=t/scale
    opacity=limit((dur-t)*8)
    glyph(im,small,face(105,True),68,1118+34*(1-ease(t0/.2)),WHITE,opacity)
    q=ease((t0-.115)/.32)
    size=178
    while size>78 and face(size,True).getlength(large)>864:size-=3
    glyph(im,large,face(size,True),63-40*(1-q),1280+72*(1-q),GOLD,q*opacity)
    fly(im,butter,limit((t-.08)/max(.25,dur-.12)))

def speak(im,t,phrase,position,face,scale,closing=False):
    # Reserve the final line width, then move each word up into its own slot.
    times,txt,highlight=phrase
    tokens=txt.split()
    if not tokens:return
    y=423 if position=='high' else (1380 if position=='below' else 1232)
    size=round((78 if closing else 68)*scale)
    serif=closing or len(tokens)==1
    while face(size,serif).getlength(txt)>935 and size>36:size-=2
    f=face(size,serif)
    x=(W-f.getlength(txt))/2
    for i,word in enumerate(tokens):
        at=times[min(len(times)-1,int(i*len(times)/len(tokens)))]
        q=ease((t-at+.055)/.145)
        key=word.lower().strip('.,!?„“')
        bright=bool(key and key in highlight.lower().strip('.,!?„“').split())
        glyph(im,word,f,x,y+22*(1-q),GOLD if bright else WHITE,q)
        x+=f.getlength(word+' ')
