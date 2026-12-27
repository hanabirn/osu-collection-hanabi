from things import *
X=7.7;WZ=-3.2;H=6.9
def herring(fl):
    v=[];f=[];col=[];gr=[];a,b=1.5,.3;i0=0
    for i in range(-52,53):
        for j in range(-12,13):
            for k in(0,1):
                ox,oy=(i*b+j*a,i*b-j*a) if k==0 else (i*b+j*a+0,i*b-j*a+0)
                # classic herringbone in the turned frame
                if k==0: x0,y0,w,h=i*b+j*2*a if 0 else i*b, i*b+j*2*a,a,b
                else: x0,y0,w,h=i*b,i*b+b+j*2*a,b,a
                g=.006;q=[(x0+g,y0+g),(x0+w-g,y0+g),(x0+w-g,y0+h-g),(x0+g,y0+h-g)];c=math.cos(PI/4);cx,cy=x0+w/2,y0+h/2;rx,ry=(cx-cy)*c,(cx+cy)*c
                if abs(rx)>X+1.2 or not -14<ry-1<9.5: continue
                z=random.uniform(-.004,.004);r=(random.random(),random.random(),random.random(),1);n=len(v);t=.006
                for e,zz in((0,-.05),(0,z-t),(t,z)):
                    for (px,py),(sx,sy) in zip(q,((1,1),(-1,1),(-1,-1),(1,-1))): v.append((px+sx*e,py+sy*e,zz));gr.append((px-x0,py-y0,0,1) if k==0 else (py-y0,px-x0,0,1))
                for l in(0,4):
                    for m in range(4): f.append((n+l+m,n+l+(m+1)%4,n+l+4+(m+1)%4,n+l+4+m))
                f.append((n+8,n+9,n+10,n+11));col+=[r]*12
    o=mesh('floor',v,f,fl);at=o.data.color_attributes.new('rnd','FLOAT_COLOR','POINT');at.data.foreach_set('color',[q for c in col for q in c]);at=o.data.color_attributes.new('gr','FLOAT_COLOR','POINT');at.data.foreach_set('color',[q for c in gr for q in c]);o.rotation_euler=(0,0,PI/4);o.location=(0,-1,0)


    box(20,.1,20,N('gap').set(Base_Color=srgb('#1a0f09')).m,0,-.07,4,0)
def machine(shelf=('#4a2c1a','#7a4d2e','#a8734a'),shelfback=('#3a2216','#5d3922','#7d5233'),ledc='#ffd2ad',leds=14,mat=None,backmat=None):
    shell=plastic('shell','#f4eef0',.24,.8);pk=plastic('pink','#f0438f',.22,.9);foot=plastic('foot','#cfc5cc',.4,.3);yl=plastic('yel','#ffc928',.25,.8);st=metal('steel','#d5d8de',.2);dk=plastic('dark','#17111a',.4,.4);trim=plastic('trim','#e3d9df',.3,.6)
    wal=mat or wood('walnut',*shelf,'X',1,.36,.35);walz=mat or wood('walnutz',*shelf,'Z',1,.36,.35);back=backmat or wood('back',*shelfback,'Z',.8,.5,.1);led=glow('led',ledc,leds)
    def mats(i,d):
        c=d['c']
        if d['t']=='S': return led if d['basic'] else back if c=='2c1922' else walz if i in(54,55) else wal
        return {'d9d2d8':foot,'f7f3f5':shell,'ff4b9b':pk,'ddd4db':trim,'ffd23f':yl,'cfd3da':st,'1a1018':dk,'e4dce2':trim,'3b2f3a':dk}.get(c,shell)
    page_parts(mats)
    mx=-3.1;Z=1.2
    def screw(x,y,z=Z+.005): rev([(.0,.02),(.03,.018),(.042,.006),(.045,0)],st,(x,y,z),24,(PI/2,0,0));box(.055,.009,.01,dk,x,y,z+.02,0,rz=0)
    for x in(-1.36,1.36): 
        for y in(.42,2.68): screw(mx+x,y)
    rev([(.605,0),(.605,.05),(.625,.065),(.645,.05),(.645,0)],st,(mx+.014+.086,2.0,Z+.0),96,(PI/2,0,0)) # chrome ring round the dial
    for k in range(6): box(.5,.022,.02,dk,mx+.93,1.04+k*.055,Z+.003,.004)
    for y in(2.86,): box(2.66,.012,.006,trim,mx,y,Z+.002,0) # seam

