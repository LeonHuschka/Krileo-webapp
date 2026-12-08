import subprocess, json, os, sys, glob
W = sys.argv[1]; S = os.path.dirname(W); O = os.path.join(W, 'ov')
C2 = glob.glob(os.path.join(W, 'raw', '*2492d5f4*'))[0]; C1 = glob.glob(os.path.join(W, 'raw', '*0586a66d*'))[0]
XM = os.path.join(S, 'broll2', 'v6518055.mp4'); END = os.path.join(S, 'reel1', 'ov', 'endcard.png'); BOWL = os.path.join(S, 'reel1', 'ov', 'bowl.wav')
T1, T2, T3, TE = 92/30, 152/30, 390/30, 435/30
WARM = 'colortemperature=temperature=5800:mix=0.4'
def enc(args, out): subprocess.run(['ffmpeg', '-v', 'error', '-y', *args, '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p', out], check=True)
seg = os.path.join(W, 'seg'); os.makedirs(seg, exist_ok=True)
enc(['-i', C2, '-t', f'{T1:.4f}', '-an', '-vf', f'fps=30,scale=1080:1920:flags=lanczos,{WARM},setsar=1'], f'{seg}/a.mp4')
enc(['-ss', '2.0', '-i', XM, '-t', f'{T2-T1:.4f}', '-an', '-vf', 'fps=30,scale=1080:1920:flags=lanczos,setsar=1'], f'{seg}/b.mp4')
enc(['-i', C1, '-t', f'{T3-T2:.4f}', '-an', '-vf', f'fps=30,scale=1080:1920:flags=lanczos,{WARM},setsar=1'], f'{seg}/c.mp4')
enc(['-loop', '1', '-r', '30', '-i', END, '-t', '1.5', '-vf', 'scale=1080:1920,fade=t=in:d=0.2,setsar=1'], f'{seg}/d.mp4')
open(f'{seg}/list.txt', 'w').write(''.join(f"file '{seg}/{n}.mp4'\n" for n in 'abcd'))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', f'{seg}/list.txt', '-c', 'copy', f'{W}/base.mp4'], check=True)
stickers = [('st_kaffee', 0.0, T1), ('st_gluehwein', 0.94, T1), ('st_rotwein', 2.26, T1), ('st_bleaching', T2, 9.85), ('st_preis', 6.63, 9.85), ('st_kaffee2', 11.25, T3), ('st_wasser', 12.13, T3)]
caps = json.load(open(os.path.join(W, 'capstates.json')))
ins = ['-i', f'{W}/base.mp4', '-i', C2, '-i', C1, '-i', BOWL]; fc = []; last = '0:v'; n = 4
for name, a, b in stickers:
    ins += ['-loop', '1', '-r', '30', '-t', f'{b-a:.3f}', '-i', os.path.join(O, name + '.png')]
    fc.append(f"[{n}:v]format=rgba,scale=w='trunc(1080*(0.9+0.1*min(1,t/0.14))/2)*2':h=-2:eval=frame,fade=t=in:d=0.1:alpha=1,setpts=PTS+{a:.3f}/TB[p{n}]")
    fc.append(f"[{last}][p{n}]overlay=x='(W-w)/2':y='(H-h)/2':eof_action=pass[o{n}]"); last = f'o{n}'; n += 1
for c in caps:
    ins += ['-i', os.path.join(O, c['f'] + '.png')]
    fc.append(f"[{last}][{n}:v]overlay=enable='between(t,{c['a']:.3f},{c['b']-0.001:.3f})'[o{n}]"); last = f'o{n}'; n += 1
fc.append(f"[1:a]atrim=0:{T2:.4f},asetpts=PTS-STARTPTS,afade=t=out:st={T2-0.05:.3f}:d=0.05[x1]")
fc.append(f"[2:a]atrim=0:{T3-T2:.4f},asetpts=PTS-STARTPTS,afade=t=in:d=0.03,afade=t=out:st={T3-T2-0.08:.3f}:d=0.08[x2]")
fc.append(f"[x1][x2]concat=n=2:v=0:a=1,afftdn=nf=-35,highpass=f=80,loudnorm=I=-14:TP=-1.5:LRA=8,aresample=48000,apad=whole_dur={TE:.4f}[sp]")
fc.append(f"[3:a]volume=0.7,adelay={int(T3*1000)}|{int(T3*1000)},apad=whole_dur={TE:.4f}[bw];[sp][bw]amix=inputs=2:normalize=0:duration=first[aout]")
out = os.path.join(W, 'reel2_v1.mp4')
subprocess.run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', ';'.join(fc), '-map', f'[{last}]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', f'{TE:.4f}', out], check=True)
print(out)
