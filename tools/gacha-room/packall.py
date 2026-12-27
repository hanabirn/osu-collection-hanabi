# packall.py <site folder> : Blender's pictures → assets/gacha/*.webp, small shop pictures, js/gacha-art.js (where each picture lies in the view)
import json,sys,os,random
import numpy as np
from concurrent.futures import ProcessPoolExecutor as P
from PIL import Image,ImageFilter
import re
Q=sys.argv[1] if len(sys.argv)>1 else '.';O=Q+'/assets/gacha'
KIND={};s=open('items.py',encoding='utf8').read();exec(s[s.index("for k,l in dict(prop="):s.index("PLACE=dict")],{'KIND':KIND})
KIND={n:k for n,k in KIND.items() if os.path.exists(f'it/{n}.json')}
ROOMS='plain arcade washitsu city space sakura candy cabin aquarium'.split()
TW,TH=300,240
def thumb(a,n,pad=10):
    k=min((TW-pad*2)/a.width,(TH-pad*2)/a.height);a=a.resize((max(1,round(a.width*k)),max(1,round(a.height*k))),Image.LANCZOS);o=Image.new('RGBA',(TW,TH));o.alpha_composite(a,((TW-a.width)//2,(TH-a.height)//2));o.save(f'{O}/t/{n}.webp',quality=84,method=6)
def room(n):
    a=Image.open(n+'-plate-f.png').convert('RGB');a.save(f'{O}/room-{n}.webp',quality=84,method=6);b=Image.open(n+'-f.png').convert('RGB');b.save(f'{O}/set-{n}.webp',quality=88,method=6)
    a.paste(b,(round(.26*a.width),round(.2*a.height)));w=round(a.height*.76*TW/TH);c=a.crop((a.width//2-w//2,round(a.height*.12),a.width//2+w//2,round(a.height*.88)));c.resize((TW,TH),Image.LANCZOS).save(f'{O}/t/{n}.webp',quality=82,method=6);return n,None
def item(n):
    k=KIND[n];a=Image.open(f'it/{n}.png').convert('RGBA');r=json.load(open(f'it/{n}.json'));W,H=a.size;x=np.asarray(a).copy();A=x[...,3].astype(np.float32)
    solid=(A>150)&(x[...,:3].max(2)>14);thing=np.asarray(Image.fromarray((solid*255).astype(np.uint8)).filter(ImageFilter.MedianFilter(3)))>0;near=np.asarray(Image.fromarray((thing*255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)))>0
    if k in('prop','wall','rug') and n!='equalizer_on': # the shadow by itself: soft, without noise, fading out before the picture ends
        f={'prop':10,'wall':6,'rug':5}[k];bl=lambda q,f=f:np.asarray(Image.fromarray((np.clip(q,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(f))).astype(np.float32)/255
        w=(~near).astype(np.float32);soft=bl(np.where(near,0,A)/255)/np.maximum(bl(w),.05);yy,xx=np.mgrid[0:H,0:W];e=np.minimum(np.minimum(xx,W-1-xx),np.minimum(yy,H-1-yy))/(.035*2400*.5);soft=np.clip(soft*1.06-.05,0,1)*np.clip(e,0,1)*(.8 if k=='prop' else .85)
        if k=='wall': soft=soft*.85
        x[...,3]=np.where(near,A,soft*255).astype(np.uint8);x[~near,:3]=(26,14,16)
    else: x[A<6]=0
    if k=='rug' or k=='prop': pass
    im=Image.fromarray(x);b=im.getchannel('A').point(lambda v:255 if v>2 else 0).getbbox();b=(max(0,b[0]-3),max(0,b[1]-3),min(W,b[2]+3),min(H,b[3]+3));o=im.crop(b);o.save(f'{O}/{n}.webp',quality=86,method=6,alpha_quality=88)
    R=[r[0]+(r[2]-r[0])*b[0]/W,r[3]-(r[3]-r[1])*b[3]/H,r[0]+(r[2]-r[0])*b[2]/W,r[3]-(r[3]-r[1])*b[1]/H]
    q=Image.fromarray((near*255).astype(np.uint8)).getbbox();t=im.crop(q)
    if k=='top' and n!='disco': w=min(t.width,int(t.height*2.3));m=int(t.width*.5);t=t.crop((m-w//2,0,m+w//2,t.height))
    if n=='equalizer': pass
    elif k!='bit' and n!='equalizer_on': thumb(t,n)
    if n in('petal','flake'):
        rs=random.Random(5);c=Image.new('RGBA',(TW*2,TH*2))
        for i in range(17): z=rs.randint(60,120);u=t.resize((z,round(z*t.height/t.width)),Image.LANCZOS).rotate(rs.random()*360,Image.BICUBIC,expand=True);c.alpha_composite(u,(20+(i*137)%(TW*2-170),10+(i%4)*(TH*2-130)//4+rs.randint(0,30)))
        thumb(c,{'petal':'petals','flake':'snow'}[n],2)
    return n,[round(v,5) for v in R]
if __name__=='__main__':
    os.makedirs(O+'/t',exist_ok=True)
    with P(6) as p: rs=list(p.map(room,ROOMS));it=dict(p.map(item,KIND))
    if 'equalizer_on' in KIND and 'equalizer' in KIND:
     a,b=[json.load(open(f'it/{n}.json')) for n in('equalizer','equalizer_on')];A,B=Image.open('it/equalizer.png').convert('RGBA'),Image.open('it/equalizer_on.png').convert('RGBA');w=2400*2;x=round((b[0]-a[0])*w);y=round((a[3]-b[3])*w/2);h=B.height;d=ImageOps=None
     for i in range(9): c=B.crop((B.width*i//9,int(h*(1-[.5,.83,.66,1,.75,.42,.66,.33,.25][i])),B.width*(i+1)//9,h));A.alpha_composite(c,(max(0,x)+B.width*i//9,max(0,y)+h-c.height))
     thumb(A,'equalizer')
    v=random.SystemRandom().randrange(16**6);v='%06x'%v
    [os.remove(f'{O}/fish{i}.webp') for i in range(4) if os.path.exists(f'{O}/fish{i}.webp')]
    F=Image.new('RGBA',(1560,1080)) # the four fish in one picture, two by two
    for i,k in enumerate(('clown','yellow','blue','pink')): F.paste(Image.open(f'alive/{k}.png').convert('RGBA').resize((780,540),Image.LANCZOS),(i%2*780,i//2*540))
    F.save(O+'/fish.webp',quality=88,method=6);open(O+'/alive.json','w').write(open('alive/alive.json').read())
    import hashlib;hs=hashlib.sha1();[hs.update(open(f'{O}/{f}','rb').read()) for f in sorted(os.listdir(O)) if f.endswith(('.webp','.json'))];v=hs.hexdigest()[:7]
    open(Q+'/js/gacha-art.js','w',encoding='utf8',newline='').write("/* Made by tools/gacha-room/packall.py: where each picture of assets/gacha lies in Blender's view (left, bottom, right, top; 0..1). */\nexport const V = '%s', SET = [.26, .22, .8, .8];\nexport const RECT = {\n%s\n};\n"%(v,'\n'.join(f"    {k}: [{', '.join(str(q) for q in r)}]," for k,r in it.items() if not k.startswith('fish') or k=='fishtank')))
    z=[(os.path.getsize(O+'/'+f)//1024,f) for f in os.listdir(O) if f.endswith('.webp')];print(sorted(z)[::-1],sum(q for q,_ in z),'KB; thumbs',sum(os.path.getsize(O+'/t/'+f) for f in os.listdir(O+'/t'))//1024)
