"""Cuts Chiron GoRound TC and LXGW WenKai TC into woff2 slices: the characters of our own pages first (most used first), the rest in Google's order."""
import sys,os,re,json,io,collections,time
sys.path.insert(0,os.path.abspath('../fonttool'))
from fontTools.ttLib import TTFont
from fontTools import subset
import concurrent.futures as C
I18N='../type-wt/js/i18n/'
def groups(cmap,step):
    cnt=collections.Counter()
    for l,w in (('zh',3),('zh-Hans',2)):
        for ch,n in collections.Counter(io.open(I18N+l+'.js',encoding='utf8').read()).items(): cnt[ch]+=n*w
    han=lambda c:c>=0x2e80
    d=json.load(open('gf.json'))['css']
    def ranges(name):
        for b in d[name].split('@font-face')[1:]:
            r=re.search(r'unicode-range: *([^;]+)',b).group(1);s=[]
            for p in r.split(','):
                p=p.strip()[2:]
                a,z=(p.replace('?','0'),p.replace('?','F')) if '?' in p else (p.split('-')+[p])[:2]
                s+=range(int(a,16),int(z,16)+1)
            yield s
    out=[];used=set()
    ui=[ord(c) for c,_ in cnt.most_common() if han(ord(c)) and ord(c) in cmap]
    for i in range(0,len(ui),step): out.append(ui[i:i+step])
    used.update(ui)
    # Latin, Latin extended, Cyrillic, then the marks: apart, so a German page takes 1 file
    for a,b in ((0x20,0xff),(0x100,0x24f),(0x250,0x1eff),(0x2000,0x2e7f)):
        s=[c for c in cmap if a<=c<=b and c not in used]
        if s: out.append(s);used.update(s)
    for name in ('Noto Sans TC','Noto Sans SC'):
        rest=[]
        for s in reversed(list(ranges(name))):
            s=[c for c in s if han(c) and c in cmap and c not in used and not 0xac00<=c<=0xd7a3];used.update(s);rest+=s
        for i in range(0,len(rest),step): out.append(rest[i:i+step])
    return out
def cut(a):
    src,dst,jobs=a
    for i,chars in jobs:
        f=TTFont(src,lazy=True)
        o=subset.Options();o.flavor='woff2';o.layout_features=['kern','liga','locl','ccmp','mark','mkmk','palt'];o.hinting=False;o.name_IDs=[0,1,2,13,14];o.notdef_outline=True;o.drop_tables+=['vhea','vmtx','VORG','BASE'];o.ignore_missing_unicodes=True
        s=subset.Subsetter(o);s.populate(unicodes=chars);s.subset(f);f.flavor='woff2';f.save(f'{dst}/{i:03d}.woff2');f.close()
    return len(jobs)
if __name__=='__main__':
    src,dst,step,only=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
    os.makedirs(dst,exist_ok=True);f=TTFont(src,lazy=True);cm=set(f.getBestCmap());f.close()
    G=groups(cm,step);json.dump(G,open(dst+'.json','w'))
    J=[(i,g) for i,g in enumerate(G) if not os.path.exists(f'{dst}/{i:03d}.woff2')][:only or None]
    t=time.time();W=5
    with C.ProcessPoolExecutor(W) as p: print(sum(p.map(cut,[(src,dst,J[k::W]) for k in range(W)])),'of',len(G),round(time.time()-t),'s',round(sum(os.path.getsize(f'{dst}/{x}') for x in os.listdir(dst))/1e6,2),'MB')
