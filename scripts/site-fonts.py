"""Builds assets/fonts/ui/v1/ (the fonts of the 🎨 menu, js/site-font.js) from the downloaded fonts.
    python scripts/site-fonts.py <download dir> <slices dir> <fonttools dir>
<download dir>: gf/<font>/NNN.woff2 (Google Fonts' own slices, unchanged), pixel/<lang>.woff2, ofl/*.txt.
<slices dir>: man.json (unicode ranges of gf/), ch|wk400|wk700/ + .json (Chiron GoRound TC and LXGW WenKai TC cut by
scripts/site-fonts-cut.py: Google's slices of those two make a Simplified page fetch 7-13 MB).
Every style uses the same family names (only one style is loaded at a time):
  "Hf l" Latin and Cyrillic, "Hf p" only the marks whose width differs in Chinese (‘’“”…), "Hf t|s|j|k" 繁 简 日 韓."""
import sys, os, re, json, shutil, gzip
DL, CUT, FT = map(os.path.abspath, sys.argv[1:4]); sys.path.insert(0, FT)
from fontTools.ttLib import TTFont
from fontTools import subset
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../assets/fonts/ui/v1'))
if os.path.exists(OUT): shutil.rmtree(OUT)
os.makedirs(OUT)
MARKS = set(range(0x2018, 0x2020)) | {0x2026}
man = json.load(open(CUT + '/man.json'))
def parse(r):
    s = set()
    for p in r.split(','):
        p = p.strip()[2:]
        a, z = (p.replace('?', '0'), p.replace('?', 'F')) if '?' in p else (p.split('-') + [p])[:2]
        s |= set(range(int(a, 16), int(z, 16) + 1))
    return s
def rng(s):
    s = sorted(s); o = []; i = 0
    while i < len(s):
        j = i
        while j + 1 < len(s) and s[j + 1] == s[j] + 1: j += 1
        o.append('U+%X' % s[i] if i == j else 'U+%X-%X' % (s[i], s[j])); i = j + 1
    return ','.join(o)
def face(fam, f, w, r, extra=''):
    return '@font-face{font-family:"Hf %s";src:url(%s) format("woff2");font-weight:%s;font-display:swap;%sunicode-range:%s}' % (fam, f, w, extra, rng(r))
copied = set()
def put(src, rel):
    if rel not in copied:
        os.makedirs(os.path.dirname(OUT + '/' + rel), exist_ok=True); shutil.copyfile(src, OUT + '/' + rel); copied.add(rel)
def google(key, name, wmap={}, extra=''):
    d, fs = man[name]; css = []
    for f, w, r in fs:
        r = parse(r); w = wmap.get(w, w); src = f'{DL}/gf/{d}/{f}'; rel = f'{d}/{f}'
        if key == 'l':
            put(src, rel)
            if r & MARKS: css.append(face('p', rel, w, r & MARKS, extra)); r -= MARKS
            css.append(face('l', rel, w, r, extra)); continue
        # the Latin / Cyrillic / Vietnamese slices of a Chinese, Japanese or Korean font: "Hf l" has those
        if min(r) < 0x1000 and max(c for c in r if c < 0xfe00) < 0x2e80 and len([c for c in r if c < 0x250]) + len([c for c in r if 0x400 <= c < 0x530]) + len([c for c in r if 0x1ea0 <= c < 0x1f00]) > 20: r &= MARKS
        if r: put(src, rel); css.append(face(key, rel, w, r, extra))
    return css
def cut(keys, parts):
    css = {k: [] for k in keys}
    for d, w in parts:
        for i, chars in enumerate(json.load(open(f'{CUT}/{d}.json'))):
            f = f'{i:03d}.woff2'; r = set(chars); src = f'{CUT}/{d}/{f}'; rel = f'{d}/{f}'; latin = min(r) < 0x2000
            if latin:
                if 'l' in keys: put(src, rel); css['l'].append(face('l', rel, w, r))
                continue
            put(src, rel)
            for k in keys:
                if k != 'l': css[k].append(face(k, rel, w, r))
                elif min(r) < 0x2e80:
                    css[k].append(face('p', rel, w, r & MARKS)); css[k].append(face('l', rel, w, r - MARKS))
    return css
S = {}
S['sans'] = {k: google(k, n) for k, n in dict(l='Noto Sans', t='Noto Sans TC', s='Noto Sans SC', j='Noto Sans JP', k='Noto Sans KR').items()}
S['serif'] = {k: google(k, n) for k, n in dict(l='Noto Serif', t='Noto Serif TC', s='Noto Serif SC', j='Noto Serif JP', k='Noto Serif KR').items()}
c = cut(['t'], [('ch', '400 700')])
S['round'] = dict(l=google('l', 'Nunito'), t=c['t'], j=google('j', 'M PLUS Rounded 1c'), k=google('k', 'Gowun Dodum', {'400': '400 800'}))
c = cut(['l', 't'], [('wk400', '400'), ('wk700', '700')])
S['hand'] = dict(l=c['l'], t=c['t'], j=google('j', 'Klee One'), k=google('k', 'Gaegu', extra='size-adjust:128%;'))
# pixel: each file has every script, in that language's own shapes; cut in two so that a German page fetches the small part
S['pixel'] = {}
for k, f in dict(l='latin', t='zh_tw', s='zh_hans', j='ja', k='ko').items():
    src = f'{DL}/pixel/{f}.woff2'; ft = TTFont(src); cm = set(ft.getBestCmap()); ft.close(); css = []
    for part, r in (('a', {c for c in cm if c < 0x2e80}), ('b', {c for c in cm if c >= 0x2e80})):
        o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['*']; o.name_IDs = ['*']; o.notdef_outline = True; o.ignore_missing_unicodes = True
        ft = TTFont(src); s = subset.Subsetter(o); s.populate(unicodes=r); s.subset(ft); ft.flavor = 'woff2'
        rel = f'pixel/{f}-{part}.woff2'; os.makedirs(OUT + '/pixel', exist_ok=True); ft.save(OUT + '/' + rel)
        # whole blocks, not the exact characters (17 KB of ranges); emoji stay out, or one would fetch the big part
        css.append(re.sub(r'unicode-range:[^}]+', 'unicode-range:' + ('U+0-2E7F' if part == 'a' else 'U+2E80-9FFF,U+A960-A97F,U+AC00-D7FF,U+F900-FAFF,U+FE30-FE4F,U+FF00-FFEF,U+20000-323AF'), face(k, rel, '400 800', r)))
    S['pixel'][k] = css
for st, parts in S.items():
    for k, css in parts.items():
        b = '\n'.join(css); open(f'{OUT}/{st}-{k}.css', 'w', newline='\n').write(b + '\n'); print(st, k, len(css), 'faces', round(len(gzip.compress(b.encode())) / 1024), 'KB gz')
os.makedirs(OUT + '/../licences', exist_ok=True)
for f in os.listdir(DL + '/ofl'): shutil.copyfile(f'{DL}/ofl/{f}', f'{OUT}/../licences/{f}')
n = [os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(OUT) for f in fs]; print(len(n), 'files', round(sum(n) / 1e6, 1), 'MB')
