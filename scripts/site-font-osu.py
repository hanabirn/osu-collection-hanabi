"""Adds the "osu!" font (🎨 menu, js/site-font.js) to assets/fonts/ui/v1/: run after site-fonts.py, which empties that folder.
    python scripts/site-font-osu.py <dir>
<dir>: exo.css (Google Fonts css2, Exo 2 wght 400..800), 000.woff2 … in its order, OFL.txt.
osu! itself uses Torus, a paid font that must not be hosted here: a visitor who has it installed sees their own copy
(local()), everyone else Exo 2. Characters Exo 2 lacks come from Noto Sans (sans-l.css); 繁 简 日 韓 are the "sans" files."""
import os, re, sys, shutil
D = sys.argv[1]; UI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets/fonts/ui'); OUT = UI + '/v1'
MARKS = 'U+2018-201F,U+2026' # narrower in Latin than in Chinese: "Hf p", as in site-fonts.py
os.makedirs(OUT + '/exo2', exist_ok=True); css = [] # a later face wins
# the same three weight ranges for both fonts: browsers only mix faces whose weight range is exactly the same
for w in ('400 599', '600 699', '700 800'): css.append(open(OUT + '/sans-l.css').read().rstrip().replace('font-weight:400 800', 'font-weight:' + w))
for i, (name, r) in enumerate(re.findall(r'/\* ([\w-]+) \*/.*?unicode-range: ([^;]+);', open(D + '/exo.css').read(), re.S)):
    f = f'exo2/{i:03d}.woff2'; shutil.copyfile(f'{D}/{i:03d}.woff2', f'{OUT}/{f}'); r = r.replace(' ', '').replace('U+0', 'U+').replace('U+0', 'U+')
    for w, own in (('400 599', 'Regular'), ('600 699', 'SemiBold'), ('700 800', 'Bold')):
        src = f'url({f}) format("woff2")'
        if name.startswith('latin'): src = ','.join(f'local("{x}")' for x in (f'Torus {own}', f'Torus-{own}', f'Torus Pro {own}', f'TorusPro-{own}')) + ',' + src
        for fam, rr in ([('p', MARKS), ('l', r.replace('U+2000-206F', 'U+2000-2017,U+2020-2025,U+2027-206F'))] if name == 'latin' else [('l', r)]):
            css.append(f'@font-face{{font-family:"Hf {fam}";src:{src};font-weight:{w};font-display:swap;unicode-range:{rr}}}')
open(OUT + '/osu-l.css', 'w', newline='\n').write('\n'.join(css) + '\n'); shutil.copyfile(D + '/OFL.txt', UI + '/licences/exo2.txt')
