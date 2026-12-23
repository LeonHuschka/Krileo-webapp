"""Timed cards using only reviewed Pexels photographs or actual job footage."""
from pathlib import Path
import json, subprocess, math, io
import numpy as np
from PIL import Image, ImageOps, ImageDraw, ImageFilter

CATALOG = json.loads(Path(__file__).with_name("photos.json").read_text())


def photograph(root, takes, item, used):
    key = item["photo"]
    if key == "take":
        index = item["take"] - 1
        if not 0 <= index < len(takes):
            raise ValueError("Take")
        take = takes[index]
        path = root / "raw" / Path(take["file"]).name
        at = min(max(0, item["at"]), max(0, take["duration"] - .1))
        data = subprocess.check_output([
            "ffmpeg", "-v", "error", "-ss", str(at), "-i", str(path),
            "-frames:v", "1", "-vf", "scale=720:-2", "-f", "image2pipe", "-vcodec", "png", "-"
        ], timeout=20)
        return Image.open(io.BytesIO(data)).convert("RGB"), "Take " + str(index+1)

    for number in CATALOG.get(key, []):
        if number in used:
            continue
        path = root / f"photo-{number}.jpg"
        try:
            if not path.exists():
                subprocess.run([
                    "curl", "-fsS", "--proto", "=https", "--max-time", "12", "--retry", "1",
                    "--max-filesize", "5000000",
                    f"https://images.pexels.com/photos/{number}/pexels-photo-{number}.jpeg?w=600",
                    "-o", str(path)
                ], check=True, timeout=30)
            pic = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
            used.add(number)
            return pic, "Pexels " + str(number)
        except (OSError, ValueError, subprocess.SubprocessError):
            path.unlink(missing_ok=True)
    raise ValueError("Foto fehlt")


def card(pic, label, angle, face):
    pic = ImageOps.fit(pic, (338, 282), centering=(.5, .45), method=Image.Resampling.LANCZOS)
    r = Image.new("RGBA", (354, 379))
    draw = ImageDraw.Draw(r)
    draw.rounded_rectangle((0,0,353,378),22,fill="#142f27",outline="#e3c18a",width=3)
    mask = Image.new("L", pic.size)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,337,281),16,fill=255)
    r.paste(pic,(8,8),mask)
    size=49
    while size>18 and face(size,True).getlength(label)>292:
        size-=1
    draw.text((177,331),label,anchor="mm",font=face(size,True),fill="#fff0ce")
    r=r.rotate(angle,expand=True,resample=Image.Resampling.BICUBIC)
    page=Image.new("RGBA",(r.width+84,r.height+84))
    page.paste((0,0,0,165),(42,56,42+r.width,56+r.height),r.getchannel("A"))
    page=page.filter(ImageFilter.GaussianBlur(14))
    page.alpha_composite(r,(42,42))
    return page


def refine_onset(rms, start, stop):
    # Whisper sometimes assigns the preceding silent pause to the next noun.
    a, b = round(start*100), round(min(stop-.08, start+1.02)*100)
    if b-a < 12 or b > len(rms):
        return start
    active = rms[a:b] > max(70, np.percentile(rms[a:b],90)*.14)
    # A previous word can bleed into a long token. Look for an internal
    # pause and a sustained onset, keeping enough time for the word itself.
    if stop-start>1:
        for i in range(24,len(active)-4):
            if active[i-22:i].sum()<=4 and active[i:i+5].sum()>=4 and stop-start-i/100>.30:
                return start+i/100
    if active[:10].sum() > 2:
        return start
    for i in range(6,len(active)-4):
        if active[i:i+5].sum() >= 4:
            return start + i/100
    return start


def prepare(root, plan, takes, spans, end, face):
    groups, report = [], []
    if not plan.get("lists") or plan.get("textMode","normal")!="normal":
        return groups, report
    samples=subprocess.check_output(["ffmpeg","-v","error","-i",str(root/"base.mp4"),
        "-vn","-ac","1","-ar","8000","-f","s16le","-"])
    pcm=np.frombuffer(samples,dtype="<i2").astype(float)
    rms=np.sqrt(np.mean(pcm[:len(pcm)//80*80].reshape(-1,80)**2,axis=1))
    for group in plan["lists"][:8]:
        photos, used = [], set()
        for item in group["items"][:12]:
            a,b=item["first"],item["last"]
            if a not in spans or b not in spans or spans[a][0]>=spans[b][1]:
                continue
            label=" ".join(item["label"].split())[:25]
            try:
                pic, src = photograph(root, takes, item, used)
            except (OSError, ValueError, subprocess.SubprocessError):
                report.append("Foto fehlt: "+label)
                continue
            start=refine_onset(rms,spans[a][0],spans[b][1])
            # A label is the caption for its own word. Keep the subtitle clock
            # aligned even when Whisper included a long pause before it.
            if start>spans[a][0] and start<spans[a][1]:
                spans[a]=(start,spans[a][1])
            photos.append((max(0,start-.05),spans[b][1],label,pic))
            report.append(f"{label} {start:.1f}s ({src})")
        photos.sort(key=lambda row:row[0])
        # Each new fourth card replaces the preceding fan.
        while photos:
            batch, photos=photos[:3],photos[3:]
            lower=group["position"]=="below"
            stop=min(end, max(batch[-1][1]+.62,batch[-1][0]+1.05))
            if photos:
                stop=min(stop,photos[0][0])
            layer=[]
            for j,(start,_,label,pic) in enumerate(batch):
                offset=j-(len(batch)-1)/2
                art=card(pic,label,-5*offset,face)
                layer.append((abs(offset),start,540+317*offset,(1280 if lower else 340)+28*abs(offset),art))
            groups.append((batch[0][0],stop,sorted(layer,key=lambda r:-r[0])))
    return groups, report


def paint(im,t,groups):
    for first,stop,layer in groups:
        if not first<=t<stop:
            continue
        leave=max(0,1-(stop-t)/.22)
        for _,start,x,y,c in layer:
            q=max(0,min(1,(t-start)/.24))
            if not q:
                continue
            k=1-(1-q)**3
            scale=.87+.13*k+.022*math.sin(q*math.pi)
            art=c if q==1 else c.resize((round(c.width*scale),round(c.height*scale)),Image.Resampling.LANCZOS)
            alpha=min(1,q*2)*(1-leave*leave)
            im.paste(art,(round(x-art.width/2),round(y-art.height/2+45*(1-k)-32*leave**2)),
                     art.getchannel("A").point(lambda x:x*alpha))
        return True
    return False
