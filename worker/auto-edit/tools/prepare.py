"""Collect numbered transcript tokens and small, timestamped editorial previews."""
import re, base64, json, subprocess, sys
from pathlib import Path

root = Path(sys.argv[1])
takes = json.loads((root/'words.json').read_text())
words, frames = [], []
montage = not any(t["words"] for t in takes.values())
for i, take in enumerate(takes.values(), 1):
    path = root/'raw'/take['file']
    dur = float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(path)]))
    take['duration'] = dur
    # Whisper often stretches the first word over the entire camera preroll.
    trace = subprocess.run(['ffmpeg','-hide_banner','-t','4','-i',str(path),'-vn','-af','silencedetect=n=-36dB:d=0.4','-f','null','-'],capture_output=True,text=True).stderr
    gap = re.search(r'silence_start: ([0-9.]+).*?silence_end: ([0-9.]+)',trace,re.S)
    if montage:
        take["audio"] = bool(subprocess.check_output(["ffprobe","-v","error","-select_streams","a","-show_entries","stream=index","-of","csv=p=0",str(path)]).strip())
    if gap and float(gap[1])<.08 and take['words']:
        first = take['words'][0]
        first['s']=max(first['s'],min(float(gap[2])-.08,first['e']-.32))
    for word in take['words']:
        if word['w'].strip():
            words.append(dict(word=word['w'].strip(), take=i, at=word['s'], end=word['e']))
    count = min(max(1,18//len(takes)), max(1,round(dur/1.5)),18-len(frames))
    for j in range(count):
        at = round((j+.5)*dur/count,2)
        pic = subprocess.check_output(['ffmpeg','-loglevel','error','-ss',str(at),'-i',str(path),'-frames:v','1','-vf','scale=320:320:force_original_aspect_ratio=decrease','-q:v','5','-f','mjpeg','-'])
        if pic and len(pic)<88000:
            frames.append(dict(take=i,at=at,jpg=base64.b64encode(pic).decode()))
            if montage:
                start=max(0,min(at-.92,dur-1.84))
                words.append(dict(word="[Bild]",take=i,at=start,end=min(dur,start+1.84)))
if not words:
    raise ValueError("Keine Sprache erkannt")
# The previous cut is reference material only, never another camera take.
reference=[]
old=root/'reference.mp4'
if old.is_file():
    length=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',str(old)]))
    count=max(1,min(16,round(length)))
    for k in range(count):
        at=round((k+.5)*length/count,2)
        pic=subprocess.check_output(['ffmpeg','-loglevel','error','-ss',str(at),'-i',str(old),'-frames:v','1','-vf','scale=216:384:force_original_aspect_ratio=decrease','-q:v','5','-f','mjpeg','-'])
        if pic and len(pic)<70000:
            reference.append(dict(at=at,jpg=base64.b64encode(pic).decode()))
(root/'input.json').write_text(json.dumps(dict(reference=reference,montage=montage,words=words,frames=frames,takes=list(takes.values()))))
