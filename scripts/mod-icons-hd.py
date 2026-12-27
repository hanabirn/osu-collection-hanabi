"""osu!stable's default mod icons three times as large (assets/osu-resources/mods-stable/hd, the replay's 自訂 HUD).
Smooth 4x upscale, edges sharpened between the local dark and light colours, the glow kept. Run: python scripts/mod-icons-hd.py"""
import glob,os
import numpy as np
from PIL import Image,ImageFilter
SRC='assets/osu-resources/mods-stable/';OUT=SRC+'hd/';os.makedirs(OUT,exist_ok=True)
K=4
def up(a,k=K):  # float array 2D -> smooth upscale, float
    return np.asarray(Image.fromarray(a.astype('float32'),'F').resize((a.shape[1]*k,a.shape[0]*k),Image.LANCZOS))
def gb(a,r):
    n=int(r*3)+1;k=np.exp(-np.arange(-n,n+1)**2/(2*r*r));k/=k.sum()
    p=np.pad(a,n,mode='edge');p=np.apply_along_axis(lambda m:np.convolve(m,k,'valid'),0,p);return np.apply_along_axis(lambda m:np.convolve(m,k,'valid'),1,p)
def hd(name):
    im=np.asarray(Image.open(SRC+name).convert('RGBA')).astype(float)
    U=np.stack([up(im[...,i]) for i in range(4)],-1)
    # local min / max: push each pixel to the nearer side where there is an edge (a smooth shock filter)
    L=U[...,:3].copy();lum=L@np.array([.3,.59,.11])
    w=9
    def ext(img,f): return np.asarray(Image.fromarray(np.clip(img,0,255).astype('uint8')).filter(f(w))).astype(float)
    out=np.zeros_like(L)
    llo=gb(ext(lum,ImageFilter.MinFilter),1.5);lhi=gb(ext(lum,ImageFilter.MaxFilter),1.5)
    rng=lhi-llo;t=np.clip((lum-llo)/np.maximum(rng,1),0,1)
    g=1.0/(1+np.exp(-(t-.5)*11));lo_,hi_=1/(1+np.exp(5.5)),1/(1+np.exp(-5.5));g=(g-lo_)/(hi_-lo_)
    m=np.clip((rng-24)/70,0,1)            # only real edges, the glow stays soft
    nl=lum*(1-m)+(llo+g*rng)*m
    # colour follows brightness between the local dark and light colours
    for i in range(3):
        lo=gb(ext(L[...,i],ImageFilter.MinFilter),1.5);hi=gb(ext(L[...,i],ImageFilter.MaxFilter),1.5)
        out[...,i]=L[...,i]*(1-m)+(lo+g*(hi-lo))*m
    k=np.clip((g-.12)/.38,0,1)[...,None]*.62+.38   # the dark side of an edge keeps most of the original's glow
    out=np.where((t<.5)[...,None],L*(1-k)+out*k,out)
    A=np.clip((gb(U[...,3],.8)-127)*3+127,0,255) if im[...,3].min()<255 else U[...,3]
    r=Image.fromarray(np.dstack([np.clip(out,0,255),A]).astype('uint8'),'RGBA')
    r.resize((204,198),Image.LANCZOS).save(OUT+name.replace('.png','.webp'),quality=92,method=6)
if __name__=='__main__':
    for p in sorted(glob.glob(SRC+'*.png')): hd(os.path.basename(p))
