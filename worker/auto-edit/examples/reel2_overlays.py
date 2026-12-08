import sys, os, subprocess, json
W = sys.argv[1]; ov = os.path.join(W, 'ov')
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
HEAD = '''<!doctype html><html><head><style>
@font-face{font-family:Mont;src:url(../fonts/montserrat-latin.woff2);font-weight:100 900}@font-face{font-family:Mont;src:url(../fonts/montserrat-latin-ext.woff2);font-weight:100 900}
html,body{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}
.cap{position:absolute;left:60px;right:60px;top:TOPpx;text-align:center;font:700 62px/1.18 Mont;color:#fff;
 -webkit-text-stroke:3px rgba(0,0,0,.55);paint-order:stroke fill;text-shadow:0 3px 10px rgba(0,0,0,.45)}
.circ{position:absolute;width:300px;height:300px;border-radius:50%;overflow:hidden;border:9px solid #fff;box-shadow:0 10px 30px rgba(0,0,0,.4)}
.circ img{width:100%;height:100%;object-fit:cover}
.card{position:absolute;width:330px;height:430px;border:10px solid #fff;box-shadow:0 12px 34px rgba(0,0,0,.45);overflow:hidden}
.card img{width:100%;height:100%;object-fit:cover}
.badge{position:absolute;width:56px;height:56px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:5px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.35)}
</style></head><body>'''
def render(name, body, top=1130):
    p = os.path.join(ov, name + '.html'); open(p, 'w').write(HEAD.replace('TOP', str(top)) + body + '</body></html>')
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
        '--window-size=1080,1920', f'--screenshot={os.path.join(ov, name + ".png")}', 'file://' + p], capture_output=True)
circ = lambda img, x, y, extra='': f'<div class="circ" style="left:{x}px;top:{y}px">{f"<img src={img}>"}</div>{extra}'
check = lambda x, y: f'<div class="badge" style="left:{x}px;top:{y}px;width:84px;height:84px;background:#2FB24C"><svg width="46" height="46" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>'
render('st_kaffee', circ('kaffee.jpg', 60, 330))
render('st_gluehwein', circ('gluehwein.jpg', 720, 330))
render('st_rotwein', circ('rotwein.jpg', 60, 680))
render('st_bleaching', '<div class="card" style="left:50px;top:300px;transform:rotate(-8deg)"><img src="bleaching.jpg" style="object-position:62% 50%"></div>')
render('st_preis', '''<div style="position:absolute;left:730px;top:360px;width:300px;height:300px;border-radius:50%;background:#2F4A3F;border:8px solid #C99A45;
box-shadow:0 10px 30px rgba(0,0,0,.4);transform:rotate(9deg);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#F7E5C5;font-family:Mont">
<div style="font:600 40px/1 Mont">ab</div><div style="font:800 92px/1 Mont">129&nbsp;€</div></div>''')
render('st_kaffee2', circ('kaffee.jpg', 60, 380))
render('st_wasser', circ('wasser.jpg', 720, 380) + check(940, 370))
# word-by-word captions: each state shows the words spoken so far within the phrase
phrases = json.load(open(os.path.join(W, 'phrases.json')))
k = 0; states = []
for ph in phrases:
    words = ph['w']; br = ph.get('br', 99)
    for i in range(len(words)):
        shown = [w['t'] for w in words[:i+1]]
        txt = ' '.join(shown[:br]) + ('<br>' + ' '.join(shown[br:]) if len(shown) > br else '')
        a = words[i]['a']; b = words[i+1]['a'] if i+1 < len(words) else ph['end']
        render(f'cap{k:02d}', f'<div class="cap">{txt}</div>', ph.get('top', 1130)); states.append({'f': f'cap{k:02d}', 'a': a, 'b': b}); k += 1
json.dump(states, open(os.path.join(W, 'capstates.json'), 'w'), indent=1)
print('ok', k)
