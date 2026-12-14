"""Render HTML fragments to transparent 1080x1920 PNG overlays with headless Chrome.

    python3 overlay.py <dir>            renders every <dir>/*.html to <dir>/<name>.png
    python3 overlay.py <file.html> ...  renders just these

A fragment is only the body content, e.g. <div class="cap">Kaffee,</div>.
The house CSS below (fonts, caption style, round sticker, photo card, badges)
is put around it. Images next to the HTML file can be referenced by name.
"""
import os, subprocess, sys, glob

HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.join(HERE, '..', 'assets', 'fonts')
import shutil
CHROME = os.environ.get('CHROME_BIN') or next(
    (c for c in ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', shutil.which('google-chrome') or '',
                 shutil.which('chromium') or ''] if c and os.path.exists(c)), 'google-chrome')

def font(family, file, extra=''):
    return f"@font-face{{font-family:{family};src:url('file://{os.path.abspath(os.path.join(FONTS, file))}');{extra}}}"

CSS = ''.join([
    font('Mont', 'montserrat-latin.woff2', 'font-weight:100 900'),
    font('Mont', 'montserrat-latin-ext.woff2', 'font-weight:100 900'),
    font('Marcellus', 'marcellus-latin.woff2'), font('Marcellus', 'marcellus-latin-ext.woff2'),
    font('Jost', 'jost-latin.woff2', 'font-weight:100 900'), font('Jost', 'jost-latin-ext.woff2', 'font-weight:100 900'),
]) + '''
html,body{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}
/* CapCut auto-caption look: whole phrase, plain white, semi-bold, soft shadow, chest height */
.cap{position:absolute;left:70px;right:70px;top:1150px;text-align:center;font:600 56px/1.22 Mont;color:#fff;
 text-shadow:0 2px 3px rgba(0,0,0,.55),0 0 14px rgba(0,0,0,.35)}
/* white sticker edge for anything cut out (emoji, PNG objects) */
.edge{filter:drop-shadow(5px 0 0 #fff) drop-shadow(-5px 0 0 #fff) drop-shadow(0 5px 0 #fff) drop-shadow(0 -5px 0 #fff) drop-shadow(0 10px 18px rgba(0,0,0,.35))}
/* big emoji sticker, e.g. <div class="emo" style="left:90px;top:330px;transform:rotate(-8deg)">🤔</div> */
.emo{position:absolute;font:200px/1 'Noto Color Emoji','Apple Color Emoji',sans-serif;
 filter:drop-shadow(6px 0 0 #fff) drop-shadow(-6px 0 0 #fff) drop-shadow(0 6px 0 #fff) drop-shadow(0 -6px 0 #fff) drop-shadow(0 10px 18px rgba(0,0,0,.35))}
/* hand-made looking "??" / "!!" */
.qq{position:absolute;font:900 230px/1 Mont;color:#fff;-webkit-text-stroke:9px #1d1d1d;paint-order:stroke fill;letter-spacing:-12px;
 filter:drop-shadow(0 10px 16px rgba(0,0,0,.35))}
/* printed photo stuck on: thick white border, tilt it with style="transform:rotate(-7deg)" */
.photo{position:absolute;width:320px;height:400px;background:#fff;padding:14px 14px 46px;box-shadow:0 14px 30px rgba(0,0,0,.45)}
.photo img{width:100%;height:100%;object-fit:cover;display:block}
/* cut-out object (transparent PNG) with a white sticker edge */
.cut{position:absolute;width:320px;filter:drop-shadow(6px 0 0 #fff) drop-shadow(-6px 0 0 #fff) drop-shadow(0 6px 0 #fff) drop-shadow(0 -6px 0 #fff) drop-shadow(0 10px 18px rgba(0,0,0,.35))}
.cut img{width:100%;display:block}
/* round photo sticker with white ring */
.circ{position:absolute;width:300px;height:300px;border-radius:50%;overflow:hidden;border:9px solid #fff;box-shadow:0 10px 30px rgba(0,0,0,.4)}
.circ img{width:100%;height:100%;object-fit:cover}
/* tilted photo card */
.card{position:absolute;width:330px;height:430px;border:10px solid #fff;box-shadow:0 12px 34px rgba(0,0,0,.45);overflow:hidden}
.card img{width:100%;height:100%;object-fit:cover}
/* small round badge (check / cross) */
.badge{position:absolute;width:84px;height:84px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:5px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.35)}
.ok{background:#2FB24C}.no{background:#E0453A}
/* brand colours: green #2F4A3F, gold #C99A45, cream #F7E5C5 */
.price{position:absolute;width:300px;height:300px;border-radius:50%;background:#2F4A3F;border:8px solid #C99A45;box-shadow:0 10px 30px rgba(0,0,0,.4);
 display:flex;flex-direction:column;align-items:center;justify-content:center;color:#F7E5C5;font-family:Mont}
'''
CHECK = '<svg width="46" height="46" viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
CROSS = '<svg width="40" height="40" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round"/></svg>'

def render(path):
    body = open(path, encoding='utf-8').read()
    if '<html' not in body.lower():
        body = body.replace('{{CHECK}}', CHECK).replace('{{CROSS}}', CROSS)
        body = f'<!doctype html><html><head><meta charset="utf-8"><style>{CSS}</style></head><body>{body}</body></html>'
    full = path[:-5] + '.full.html'
    open(full, 'w', encoding='utf-8').write(body)
    png = path[:-5] + '.png'
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files',
                    '--default-background-color=00000000', '--window-size=1080,1920', f'--screenshot={png}',
                    'file://' + os.path.abspath(full)], capture_output=True, check=True)
    os.remove(full)
    return png

if __name__ == '__main__':
    targets = []
    for a in sys.argv[1:]:
        targets += sorted(p for p in glob.glob(os.path.join(a, '*.html')) if not p.endswith('.full.html')) if os.path.isdir(a) else [a]
    for t in targets:
        print(render(t))
