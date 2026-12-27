import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
SX,SY=3.15,.75+4.02+.06 # on top of the shelf
def shell_(back,side,ceil,h=H,holes=None): # back wall, side walls, ceiling
    if back: box(2*X+.4,h,.2,back,0,h/2,WZ-.1,0)
    if side: [box(.2,h,13,side,sg*(X+.1),h/2,WZ+6.4,0) for sg in(-1,1)]
    if ceil: box(17,.2,14,ceil,0,h+.1,WZ+6,0)
def tiles(n,mats,gap=.012,b=.012,h=.05,xs=9,z1=10): # square floor tiles, mats(i,j)
    k=int(xs/n)+1
    for i in range(-k,k+1):
        for j in range(int((z1-WZ)/n)+1): box(n-gap,h,n-gap,mats(i,j),i*n,-h/2,WZ+n*(j+.5),b)
def img_wall(im,st,w,h,x,y,z): 
    k=N('sky').set(Base_Color=(0,0,0,1));t=k.n('TexImage');t.image=im;k.l(t.outputs[0],k.b.inputs['Emission Color']);k.b.inputs['Emission Strength'].default_value=st;k.b.inputs['Specular IOR Level'].default_value=0;return quad(w,h,k.m,x,y,z)
def C(h): return np.array([int(h[i:i+2],16)/255 for i in(1,3,5)])
def grad(y,*st): 
    o=np.zeros(y.shape+(3,),np.float32);ps=[p for p,_ in st]
    for q in range(3): o[...,q]=np.interp(y,ps,[C(c)[q] for _,c in st])
    return o
def books(x=-2.35,cols=('#c8465a','#f1e4cf','#33547c','#e8b04a','#4c7f6b','#7a4a86')):
    x+=SX;pg=plastic('page','#f2e8da',.7,0,False)
    for i,c in enumerate(cols): w,h=(.16,.12,.2,.13,.17,.14)[i%6],(.98,.86,1.04,.9,1.0,.84)[i%6];m=fabric('b%d'%i,c,120,.7,.1);box(w,h,.7,m,x+w/2,SY+h/2,-.35,.018);[box(w+.004,.03,.01,GB(),x+w/2,SY+q*h,.001,0) for q in(.16,.84)];x+=w+.012
def GB(): return bpy.data.materials.get('gband') or metal('gband','#d9b46a')
def pot(x=-.25,c='#f3e7df'):
    lf=leafmat('lf','#2f6b3c','#5fa054');px=SX+x;rev([(0,0),(.24,0),(.3,.12),(.33,.42),(.31,.44),(.28,.4),(0,.38)],plastic('pot',c,.5,.2),(px,SY,-.3))
    for i in range(22): leaf(lf,.55+random.random()*.35,.05,(px,SY+.38,-.3),i*2.4,1.35-random.random()*.75,1.5)
def scatter(name,m,pts,size,shape='petal',col=None): # thousands of small faces: petals, leaves, grass
    n=len(pts);P=np.asarray(pts,np.float32);a=np.random.random((n,3))*2*PI;q=np.array([(-.5,-.5),(.5,-.5),(.6,.35),(0,.55),(-.6,.35)] if shape=='petal' else [(-.06,0),(.06,0),(.035,.6),(0,1),(-.035,.6)],np.float32);k=len(q)
    if shape=='petal':
        u=np.random.normal(size=(n,3));u/=np.linalg.norm(u,axis=1)[:,None];w=np.cross(u,np.random.normal(size=(n,3)));w/=np.linalg.norm(w,axis=1)[:,None]
    else:
        an=a[:,0];u=np.stack([np.cos(an),np.sin(an),0*an],1);w=np.stack([np.random.normal(0,.3,n),np.random.normal(0,.3,n),np.ones(n)],1)
    sz=(size*(.7+.6*np.random.random(n)))[:,None,None];v=P[:,None,:]+sz*(u[:,None,:]*q[None,:,0:1]+w[:,None,:]*q[None,:,1:2]);v=v.reshape(-1,3)
    me=bpy.data.meshes.new(name);me.vertices.add(n*k);me.vertices.foreach_set('co',v.ravel().astype(np.float32));me.loops.add(n*k);me.loops.foreach_set('vertex_index',np.arange(n*k,dtype=np.int32));me.polygons.add(n);me.polygons.foreach_set('loop_start',np.arange(0,n*k,k,dtype=np.int32));me.update();me.materials.append(m)
    at=me.color_attributes.new('rnd','FLOAT_COLOR','POINT');at.data.foreach_set('color',np.repeat(np.concatenate([np.random.random((n,3)),np.ones((n,1))],1),k,0).ravel().astype(np.float32));return link(bpy.data.objects.new(name,me))
def rndmat(name,*cs,r=.7,sss=.0,em=0): # a colour picked per petal/leaf
    k=N(name).set(Roughness=r);a=k.n('Attribute',attribute_name='rnd');sp=k.n('SeparateColor');k.l(a.outputs['Color'],sp.inputs[0]);c=k.ramp(sp.outputs[0],*[(i/max(1,len(cs)-1),q) for i,q in enumerate(cs)]);tr=k.n('BsdfTranslucent');k.l(c,tr.inputs['Color']);k.l(c,k.b.inputs['Base Color']);mx=k.n('MixShader');mx.inputs[0].default_value=.35;o=next(n for n in k.t.nodes if n.type=='OUTPUT_MATERIAL');k.l(k.b.outputs[0],mx.inputs[1]);k.l(tr.outputs[0],mx.inputs[2]);k.l(mx.outputs[0],o.inputs['Surface'])
    if em: k.l(c,k.b.inputs['Emission Color']);k.b.inputs['Emission Strength'].default_value=em
    return k.m

def plain(s):
    fl=wood('floor','#6e4226','#a06a40','#c99463','X',1.1,.3,.45,rnd=True)
    herring(fl)
    # ---- walls: paper above, panels below
    px=512;im=np.ones((px,px,4),np.float32);yy,xx=np.mgrid[0:px,0:px]/px;A=np.array(srgb('#e9aebf')[:3]);B=np.array(srgb('#e3a2b5')[:3]);im[...,:3]=np.where(((xx*4)%1<.5)[...,None],A,B);G=np.array(srgb('#fff0f3')[:3])
    for cx,cy,r in((.0625,.25,.026),(.5625,.25,.026),(.3125,.75,.026),(.8125,.75,.026)):
        d=np.hypot(xx-cx,yy-cy);im[(abs(d-r)<.0055)|(d<.008)]=[*G,1]
    for cx,cy in((.1875,.0),(.1875,1),(.6875,.5),(.4375,.0),(.4375,1),(.9375,.5)):
        d=np.hypot(xx-cx,yy-cy);im[d<.009]=[*G,1]
    I=bpy.data.images.new('paper',px,px,float_buffer=True);I.colorspace_settings.name='Linear Rec.709';I.pixels.foreach_set(im.ravel());I.update();k=N('paper').set(Roughness=.8,Sheen_Weight=.25);t=k.n('TexImage');t.image=I
    gx=k.n('NewGeometry');sp=k.n('SeparateXYZ');cb=k.n('CombineXYZ');ad=k.n('Math',operation='ADD');k.l(gx.outputs['Position'],sp.inputs[0]);k.l(sp.outputs[0],ad.inputs[0]);k.l(sp.outputs[1],ad.inputs[1]);k.l(ad.outputs[0],cb.inputs[0]);k.l(sp.outputs[2],cb.inputs[1]);mp=k.n('VectorMath',operation='SCALE');mp.inputs['Scale'].default_value=.42;k.l(cb.outputs[0],mp.inputs[0]);k.l(mp.outputs[0],t.inputs[0]);k.l(t.outputs[0],k.b.inputs['Base Color']);k.bump(k.noise(k.coord('Object'),40,4),.006,.35);paper=k.m
    cream=plastic('cream','#f2e4dc',.42,.15);PH=1.9
    box(2*X,H,.2,paper,0,H/2,WZ-.1,0);box(.2,H,12,paper,X+.1,H/2,WZ+6,0)
    wz0,wz1,wy0,wy1=-1.9,1.5,2.25,5.7 # window in the left wall
    for y0,y1,z0,z1 in((0,wy0,WZ,9),(wy1,H,WZ,9),(wy0,wy1,WZ,wz0),(wy0,wy1,wz1,9)): box(.2,y1-y0,z1-z0,paper,-X-.1,(y0+y1)/2,(z0+z1)/2,0)
    box(17,.2,14,cream,0,H+.1,WZ+6,0)
    def panels(n,L,put): # one stretch of panelling, L long, centred
        w=L/n
        put(L,PH,.05,0,PH/2,.025,.0);put(L,.34,.07,0,.17,.075,.02);put(L,.05,.11,0,.36,.075,.018);put(L,.1,.09,0,PH-.02,.07,.02);put(L,.045,.17,0,PH+.045,.09,.02)
        for i in range(n):
            c=-L/2+w*(i+.5);pw,ph,cy=w-.26,PH-.86,.43+(PH-.6)/2
            for sx in(-1,1): put(.05,ph+.05,.045,c+sx*pw/2,cy+.03,.06,.016)
            for sy in(-1,1): put(pw+.05,.05,.045,c,cy+.03+sy*ph/2,.06,.016)
            put(pw-.16,ph-.16,.03,c,cy+.03,.055,.02)
    panels(12,2*X,lambda w,h,d,x,y,z,b:box(w,h,d,cream,x,y,WZ+z,b))
    for sg in(-1,1): panels(9,12,lambda w,h,d,x,y,z,b,sg=sg:box(d,h,w,cream,sg*(X-z),y,WZ+6+x,b))
    for h,d,y in((.12,.3,H-.06),(.1,.2,H-.16),(.08,.12,H-.25)): # crown
        box(2*X,h,d,cream,0,y,WZ+d/2,.03);[box(d,h,12,cream,sg*(X-d/2),y,WZ+6,.03) for sg in(-1,1)]
    # window frame, sill, curtains
    wh=plastic('frame','#fbf6f2',.35,.3);zc,yc,zw,yh=(wz0+wz1)/2,(wy0+wy1)/2,wz1-wz0,wy1-wy0
    for z in(wz0,wz1,zc): box(.16,yh+.2,.14 if z!=zc else .09,wh,-X-.02,yc,z,.02)
    for y in(wy0,wy1,wy0+yh*.36,wy0+yh*.68): box(.16,.14 if y in(wy0,wy1) else .06,zw+.14,wh,-X-.02,y,zc,.02)
    box(.42,.08,zw+.5,wh,-X+.12,wy0-.08,zc,.025)
    cu=fabric('curtain','#f6d3dc',70,.9,.8)
    def curtain(z0,z1,out):
        v=[];f=[];n,m=120,30
        for j in range(m+1):
            t=j/m;y=6.25-t*5.35;pin=1-.35*math.exp(-((t-.55)/.18)**2)
            for i in range(n+1):
                u=i/n;zz=(z0 if out<0 else z1)+out*0+((u if out<0 else u-1)*(z1-z0))*pin;v.append(T3(-X+.28+.07*math.sin(u*46+t*1.5)*(.6+.4*t)+.03*math.sin(u*17),y,zz))
        for j in range(m):
            for i in range(n): f.append((j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i))
        o=mesh('cur',v,f,cu,True);o.modifiers.new('s','SOLIDIFY').thickness=.012
    curtain(wz0-.75,wz0+.35,-1);curtain(wz1-.35,wz1+.75,1);br=metal('brass','#d9a85a',.22);tube([(-X+.28,6.3,wz0-1),(-X+.28,6.3,wz1+1)],.035,br)
    machine();books();pot();br=GB();lf=bpy.data.materials['lf']
    # corner tree
    tx,tz=6.85,-2.1;rev([(0,0),(.42,0),(.52,.2),(.55,.85),(.5,.9),(.47,.82),(0,.8)],fabric('bask','#c79a62',30,.9,.1),(tx,0,tz));tr=wood('trunk','#4a3423','#6b4d33','#8a6a4a','Z')
    for q in range(3): tube([(tx+q*.06-.06,.8,tz),(tx+q*.1-.1,2,tz+.1*q),(tx+q*.25-.3,3.2,tz+.1),(tx+q*.4-.45,4.2,tz)],.035,tr)
    for i in range(70):
        q=i%3;t=random.random();y=2+t*2.6;leaf(lf,.62+random.random()*.25,.17,(tx+q*.33-.4+random.uniform(-.1,.1),y,tz+random.uniform(-.1,.15)),random.random()*6.28,random.uniform(-.1,1),1.3)
    # ---- light
    world('#efeaff',.8);s.view_settings.exposure=.62;sun((-13,8.6,3.4),(0,1.2,-1.4),7.5,'#ffdcb0',1.0);area((-X-1.2,4.2,zc),(0,3,-1),3.6,3.6,260,'#dfeaff');area((-1,6.9,14),(0,2,-1),9,5,1900,'#fff2ea');area((5,6.6,3.5),(4,0,-1),3,3,90,'#ffd9b8')
    
def arcade(s):
    k=N('carpet').set(Roughness=.95,Sheen_Weight=.4)
    def cp(x,y):
        o=np.ones(x.shape+(3,),np.float32)*C('#191236');rs=np.random.RandomState(3)
        for i in range(46):
            cx,cy,r,c=rs.rand(),rs.rand(),.03+.05*rs.rand(),C(('#ff4fa8','#38d6ff','#ffd23f','#7d4dff')[i%4]);dx=(x-cx+.5)%1-.5;dy=(y-cy+.5)%1-.5;a=rs.rand()*6.28;u,w=dx*np.cos(a)+dy*np.sin(a),-dx*np.sin(a)+dy*np.cos(a)
            m=(abs(np.hypot(dx,dy)-r)<.007) if i%3==0 else ((abs(w)<.006)&(abs(u)<r*1.3)) if i%3==1 else ((abs(w-.018*np.sign(np.sin(u*130)))<.007)&(abs(u)<r*1.4));o=np.where(m[...,None],c*.85,o)
        return o
    im=image('cp',1024,1024,cp);t=k.n('TexImage');t.image=im;k.l(k.coord('Object',(.28,.28,.28)),t.inputs[0]);k.l(t.outputs[0],k.b.inputs['Base Color']);k.bump(k.noise(k.coord(),120,2),.01,.6)
    mesh('fl',[T3(-9,0,WZ),T3(9,0,WZ),T3(9,0,10),T3(-9,0,10)],[(3,2,1,0)],k.m)
    wl=plastic('wl','#221a52',.35,.3);dk=plastic('dkk','#120d2a',.4,.3);shell_(dk,dk,dk)
    for i in range(-7,8):
        for j in range(5): box(1.03,1.1,.1,wl,i*1.09,1.2+j*1.16,WZ+.03,.05)
    box(2*X,.5,.16,dk,0,.25,WZ+.08,.02)
    for c,y,r in(('#ff2f9a',6.35,.05),('#19c8ff',6.12,.05),('#ffb81f',.58,.03)): tube([(-X,y,WZ+.2),(X,y,WZ+.2)],r,glow('n'+c,c,16))
    for sg,c in((-1,'#ff2f9a'),(1,'#19c8ff')): tube([(sg*(X-.12),0,WZ+.18),(sg*(X-.12),6.8,WZ+.18)],.045,glow('v'+c,c,14))
    import things
    for i,(x,z,a) in enumerate(((-6.75,-2.35,.5),(6.95,-1.9,-.6))):
        b=set(bpy.data.objects);things.cabinet(0,0);nw=[o for o in bpy.data.objects if o not in b and not o.parent]
        for e in nw: e.location=T3(x,0,z);e.rotation_euler=(0,0,a);e.scale=(1.12,)*3
    machine(ledc='#ff4fb4',leds=16,mat=plastic('sm','#2b2160',.25,.8),backmat=plastic('sb','#1a1338',.4,.4))
    for i,c in enumerate(('#ff4fa8','#38d6ff','#ffd23f')): box(.62,.62,.5,plastic('cu%d'%i,c,.25,.8),SX-1.9+i*.72,SY+.31,-.3,.07)
    world('#5a4dff',.16);area((0,6.6,4),(0,1,0),9,5,420,'#c9b8ff');area((-6,5.5,3),(-3,1,-1),2,3,240,'#ff5fb4');area((7,5.5,3),(3,1,-1),2,3,240,'#4fc8ff');area((-1,6.7,14),(0,2,-1),7,4,900,'#ece4ff');s.view_settings.exposure=.75
def washitsu(s):
    k=N('tat').set(Roughness=.8,Sheen_Weight=.3);w=k.n('TexWave');w.wave_type='BANDS';w.bands_direction='Y';w.inputs['Scale'].default_value=14;w.inputs['Distortion'].default_value=.4;k.l(k.coord(),w.inputs['Vector']);k.l(k.ramp(k.noise(k.coord('Object',(.6,14,1)),3,8),(.3,'#a3a566'),(.7,'#c9c78a')),k.b.inputs['Base Color']);k.bump(w.outputs['Fac'],.008,.6);hem=fabric('hem','#26372a',90,.8,.2)
    for i in range(-4,5):
        for j in range(7): 
            x,z=(i+.5*(j%2))*3.6,WZ+1.5+j*1.84+.9*0;box(3.58,.08,1.82,k.m,x,-.04,z,.012);[box(3.58,.012,.13,hem,x,.003,z+sg*.845,.003) for sg in(-1,1)]
    wd=wood('hin','#5a3a22','#8a5e3a','#b98a5a','X',.8,.45,.15);wz=wood('hinz','#5a3a22','#8a5e3a','#b98a5a','Z',.8,.45,.15);pl=plastic('plas','#d9c7a3',.9,0);pl=N('plas2').set(Roughness=.95);pl.l(pl.ramp(pl.noise(pl.coord(),2,9),(.3,'#cdb78f'),(.7,'#e0cfae')),pl.b.inputs['Base Color']);pl.bump(pl.noise(pl.coord(),60,5),.01,.5);pl=pl.m
    shell_(pl,pl,None);paper=N('shoji').set(Base_Color=srgb('#fff3da'),Roughness=.9,Emission_Color=srgb('#ffdca6'),Emission_Strength=.95);paper.bump(paper.noise(paper.coord(),30,6),.004,.4)
    for i in range(-3,4): # paper doors
        x=i*2.2;box(2.1,4.6,.02,paper.m,x,2.55,WZ+.06,0)
        for sg in(-1,1): box(.11,4.75,.09,wz,x+sg*1.04,2.5,WZ+.1+.03*(i%2),.01);box(2.1,.13,.09,wd,x,2.5+sg*2.32,WZ+.1+.03*(i%2),.01)
        box(2.1,.75,.06,wd,x,.62,WZ+.1,.01)
        for q in range(1,4): box(.03,3.7,.04,wz,x-1.04+q*.52,2.9,WZ+.09,.004)
        for q in range(6): box(2.0,.03,.04,wd,x,1.35+q*.6,WZ+.095,.004)
    box(2*X,.2,.3,wd,0,5.0,WZ+.15,.02);box(2*X,.14,.24,wd,0,.07,WZ+.12,.02);[box(.24,H,.24,wz,sg*(X-.12),H/2,WZ+.12,.02) for sg in(-1,1)]
    for i in range(-4,4): box(.05,1.2,.05,wz,i*1.9+.95,5.75,WZ+.08,.004)
    box(2*X,.05,.05,wd,0,5.75,WZ+.09,.004);box(17,.1,14,wd,0,H+.1,WZ+6,0)
    for i in range(8): box(17,.14,.12,wd,0,H-.02,WZ+.5+i*1.1,.01)
    bam=leafmat('bam','#6f9440','#a3bd62');lf=rndmat('blf','#4d7d35','#7fae4e');vz=plastic('vase','#33404f',.25,.8);tx,tz=-6.7,-2.4
    rev([(0,0),(.3,0),(.42,.3),(.4,.8),(.24,1.05),(.27,1.15),(.22,1.15),(.2,1.0)],vz,(tx,0,tz));L=[]
    for q in range(4):
        a=(q-1.5)*.1;h=3.9+.35*(q%3);tube([(tx+a*.6,.7,tz),(tx+a*2,2.4,tz),(tx+a*4.2,h,tz+.1)],.035,bam)
        for i in range(40): t=.35+.65*random.random();L.append(T3(tx+a*4.2*t+random.gauss(0,.22),.7+t*(h-.6)+random.gauss(0,.12),tz+random.gauss(.05,.2)))
    for p in L: leaf(leafmat('b1','#4d7d35','#86b455') if 'b1' not in bpy.data.materials else bpy.data.materials['b1'],.42,.045,(p.x,p.z,-p.y),random.random()*6.28,random.uniform(-.9,.2),.6)
    for x,h in((6.95,1.5),):
        rp=N('andon').set(Base_Color=srgb('#ffe9c0'),Emission_Color=srgb('#ffbf6b'),Emission_Strength=5).m;box(.7,1.05,.7,rp,x,.95,-1.9,.01);[box(.07,1.6,.07,wz,x+a*.37,.8,-1.9+b*.37,.006) for a in(-1,1) for b in(-1,1)];[box(.8,.06,.8,wd,x,y,-1.9,.01) for y in(.38,1.5)]
    machine(shelf=('#5a3a22','#8a5e3a','#b98a5a'),shelfback=('#4a2f1c','#6d482b','#8f6640'),ledc='#ffcf94');books(cols=('#7a2f36','#e8dcc0','#2f4a5e','#b58a3c','#4a6650','#e8dcc0'))
    rev([(0,0),(.2,0),(.3,.2),(.28,.4),(.12,.6),(.14,.75),(.11,.75)],plastic('v2','#3d6d8a',.2,.9),(SX-.2,SY,-.3));tw=wood('twig','#3a2418','#5a3a28','#7a5540','Z');fw=glow('fw','#ffb3cb',.9)
    for q in range(3): tube([(SX-.2,SY+.6,-.3),(SX-.1+q*.18,SY+1.1,-.3),(SX-.2+q*.4,SY+1.5+.1*q,-.25)],.014,tw);[rev([(0,.05),(.05,.03),(.06,0)],fw,(SX-.17+q*.13*t+q*.02,SY+.85+t*.24,-.24),8,(1.2,0,t)) for t in range(4)]
    world('#ffe9cf',.55);sun((-9,9,12),(0,1,-1),1.6,'#ffe2b8',4);area((-1,6.7,14),(0,2,-1),9,5,1500,'#fff0dc');area((0,6.4,0),(0,0,0),8,3,160,'#ffd9a4');s.view_settings.exposure=.5
def sky_city(x,y): 
    o=grad(y,(0,'#c9608a'),(.25,'#7d3f8a'),(.55,'#2a2466'),(1,'#090c2c'));rs=np.random.RandomState(5)
    for _ in range(420): i,j=int(rs.rand()*x.shape[1]),int((.45+.55*rs.rand())*x.shape[0])-1;o[j,i]=1
    return o
def city(s):
    fl=wood('floor','#1c1712','#33291f','#4d4032','X',1.1,.16,.9,rnd=True);herring(fl);cn=N('conc').set(Roughness=.7);cn.l(cn.ramp(cn.noise(cn.coord(),1.5,9),(.3,'#2c2b38'),(.7,'#45434f')),cn.b.inputs['Base Color']);cn.bump(cn.noise(cn.coord(),30,6),.01,.3);cn=cn.m;shell_(None,cn,plastic('ceil','#262433',.6,.1))
    img_wall(image('sky',1600,800,sky_city),1.0,120,60,0,20,-60)
    rs=random.Random(8);wins=[]
    def fac(name,lit_,c1,seed): # a facade with lit windows
        rr=np.random.RandomState(seed);g=rr.rand(40,16);w=rr.rand(40,16)
        def f(x,y):
            i,j=(x*16).astype(int)%16,(y*40).astype(int)%40;u,v=(x*16)%1,(y*40)%1;on=(g[j,i]<lit_)&(u>.18)&(u<.82)&(v>.25)&(v<.8);c=np.where((w[j,i]<.7)[...,None],C('#ffce7a'),C('#9fd4ff'))*(.35+.65*w[j,i])[...,None];return np.where(on[...,None],c,C(c1)*.35)
        k=N(name).set(Roughness=.4);t=k.n('TexImage');t.interpolation='Closest';t.image=image(name,512,1280,f);k.l(k.coord('Generated'),t.inputs[0]);sp=k.n('SeparateXYZ');cb=k.n('CombineXYZ');k.l(k.coord('Generated'),sp.inputs[0]);k.l(sp.outputs[0],cb.inputs[0]);k.l(sp.outputs[2],cb.inputs[1]);k.l(cb.outputs[0],t.inputs[0]);k.l(t.outputs[0],k.b.inputs['Emission Color']);k.l(t.outputs[0],k.b.inputs['Base Color']);k.b.inputs['Emission Strength'].default_value=1.5;return k.m
    F=[fac('f%d'%i,.3+.07*i,('#232048','#2e2550','#1c2348')[i%3],i) for i in range(5)]
    for d,n,hh in((-44,34,(5,15)),(-30,20,(3,10)),(-20,14,(1,6.2))):
        for i in range(n): w=rs.uniform(2,4.2);h=rs.uniform(*hh);box(w,h+14,2,rs.choice(F),(i-(n-1)/2)*(-d*2.1/n)+rs.uniform(-.6,.6),h/2-7+(-d*.02),d+rs.uniform(-2,2),0)
    fr=metal('fr','#3c3a48',.35)
    for i in range(-3,4): box(.12,H,.2,fr,i*2.6+.6,H/2,WZ,.02)
    for y,h in((.2,.4),(5.9,.1),(H-.1,.3)): box(2*X+.4,h,.26,fr,0,y,WZ,.02)
    tube([(-X,H-.08,WZ+.5),(X,H-.08,WZ+.5)],.04,glow('cove','#ffb06a',14))
    lf=leafmat('lf2','#234d38','#3f7a50');tx,tz=6.85,-2.1;rev([(0,0),(.42,0),(.5,.85),(.46,.88),(0,.8)],plastic('tp','#e6e2ea',.35,.4),(tx,0,tz))
    for i in range(26): leaf(lf,1.5+random.random()*.9,.13,(tx,.8,tz),i*2.4,1.45-random.random()*.55,.9)
    machine(shelf=('#1d1613','#332720','#4d3c31'),shelfback=('#17110e','#261d18','#3a2c24'),ledc='#ffb877');books(cols=('#ff5f8a','#e8e4f0','#4f7dff','#ffb13b','#2f2a45','#8b5cff'))
    rev([(0,0),(.18,0),(.2,.03),(.03,.06),(.03,.55),(0,.55)],metal('ls','#c9a05a'),(SX-.2,SY,-.3));rev([(.16,.9),(.34,.5),(.33,.5),(.15,.9)],N('lsh').set(Base_Color=srgb('#ffe2b8'),Emission_Color=srgb('#ffb45e'),Emission_Strength=5).m,(SX-.2,SY,-.3))
    world('#6a5cc0',.22);area((-1,6.7,14),(0,2,-1),9,5,900,'#ffe6d4');area((0,6.6,1.5),(0,0,0),9,2,150,'#ffc48a');area((0,4,-3.6),(0,1.5,3),12,5,70,'#8f7dff');s.view_settings.exposure=.7
def space(s):
    st=metal('hull','#aab3cc',.38);dk=metal('hd','#4a5470',.45);wp=plastic('wp','#d9deea',.35,.3);cy=glow('cy','#35c8ff',14);tiles(1.5,lambda i,j:dk if (i+j)%2 else metal('ht','#6b7694',.4) if 'ht' not in bpy.data.materials else bpy.data.materials['ht'],.03,.03)
    for i in range(-5,6): box(.04,.012,13,cy if i in(-3,3) else dk,i*1.5+.75,-.012,WZ+6.5,0)
    shell_(None,wp,st)
    def sp(x,y):
        rs=np.random.RandomState(2);o=np.zeros(x.shape+(3,),np.float32)+C('#04051a')
        for cx,cy_,r,c in((.25,.7,.3,'#5b2a9f'),(.75,.35,.33,'#1d5ab5'),(.52,.6,.22,'#a33a7a'),(.9,.8,.2,'#2a7a9a')):
            n=1+.35*np.sin(x*23+np.sin(y*31)*2)+.25*np.sin(y*41+x*17);o+=np.exp(-(((x-cx)*1.9)**2+(y-cy_)**2)/(r*r)*1.6)[...,None]*C(c)*.55*n[...,None]
        for q in range(2600): i,j=int(rs.rand()*x.shape[1]),int(rs.rand()*x.shape[0]);b=rs.rand()**3*2;o[j,i]+=b; 
        for q in range(40): i,j=int(rs.rand()*(x.shape[1]-3))+1,int(rs.rand()*(x.shape[0]-3))+1;o[j-1:j+2,i]+=.8;o[j,i-1:i+2]+=.8
        return np.clip(o,0,1)
    img_wall(image('spc',2400,1200,sp),1.5,110,55,0,4,-50)
    # back wall: hull with three wide windows
    for x,w in((-6.6,1.9),(-.72,1.75),(6.95,1.4)): pass
    k=wp;ys=(1.55,5.75)
    box(2*X+.4,ys[0],.4,k,0,ys[0]/2,WZ-.1,.03);box(2*X+.4,H-ys[1],.4,k,0,(H+ys[1])/2,WZ-.1,.03)
    for i in range(-3,4): x=i*2.6+.55;o=box(.5,ys[1]-ys[0]+.1,.5,st,x,(ys[0]+ys[1])/2,WZ-.05,.09);box(.06,3.4,.04,cy,x,3.65,WZ+.21,.01)
    for y in ys: tube([(-X,y,WZ+.12),(X,y,WZ+.12)],.09,st);tube([(-X,y+(.17 if y>3 else -.17),WZ+.12),(X,y+(.17 if y>3 else -.17),WZ+.12)],.025,cy)
    for i in range(-5,6): box(1.32,.95,.08,st if i%2 else k,i*1.42,.72,WZ+.12,.05);[rev([(0,.02),(.03,.015),(.035,0)],dk,(i*1.42+a*.58,.72+b*.4,WZ+.165),12,(PI/2,0,0)) for a in(-1,1) for b in(-1,1)]
    for i in range(-5,6): box(1.32,.8,.08,k if i%2 else st,i*1.42,6.35,WZ+.12,.05)
    for sg in(-1,1):
        for j in range(6): box(.14,6.6,1.7,k,sg*X,3.3,WZ+1+j*1.85,.08);tube([(sg*(X-.12),.2,WZ+1.93+j*1.85),(sg*(X-.12),6.6,WZ+1.93+j*1.85)],.03,cy)
    pm=N('planet').set(Roughness=.8);v=pm.coord('Object',(.25,.25,1.6));pm.l(pm.ramp(pm.noise(v,1.1,10,.55,1.2),(.25,'#7a3f5a'),(.45,'#d9825f'),(.6,'#f5c08a'),(.8,'#fbe3c0')),pm.b.inputs['Base Color']);p=rev([(3.6*math.sin(PI*i/48),-3.6*math.cos(PI*i/48)) for i in range(49)],pm.m,(-1.6,7.6,-26),96,(.35,.2,0))
    rg=N('ring').set(Roughness=.9);v=rg.coord('Object');ln=rg.n('VectorMath',operation='LENGTH');rg.l(v,ln.inputs[0]);nz=rg.n('TexNoise',noise_dimensions='1D');nz.inputs['Scale'].default_value=5;rg.l(ln.outputs['Value'],nz.inputs['W']);rg.l(rg.ramp(nz.outputs[0],(.3,'#8a6a5a'),(.7,'#ffe0b8')),rg.b.inputs['Base Color']);rg.l(rg.ramp(nz.outputs[0],(.36,(.1,.1,.1,1)),(.55,(.85,.85,.85,1))),rg.b.inputs['Alpha']);rev([(4.6,0),(7.4,0)],rg.m,(-1.6,7.6,-26),128,(.35,.2,0))
    l=area((14,16,-8),(-2.4,8,-26),6,6,9000,'#fff0dc')
    machine(ledc='#5fdcff',leds=16,mat=plastic('sm','#b9c2d6',.3,.6),backmat=plastic('sb','#2a3350',.4,.3))
    r_=plastic('rw','#f4f4f8',.25,.8);o=rev([(0,0),(.3,0),(.36,.1),(.36,.62),(.2,.8),(0,.82)],r_,(SX-1.8,SY,-.3));rev([(.2,.0),(.24,.03),(.2,.06)],glow('eye','#35c8ff',9),(SX-1.8,SY+.5,.06),32,(PI/2,0,0));gb=plastic('gl','#4f9be0',.3,.8);rev([(.4*math.sin(PI*i/24),.5-.4*math.cos(PI*i/24)) for i in range(25)],gb,(SX-.4,SY+.08,-.3),48);rev([(0,0),(.26,0),(.24,.05),(.03,.08),(.03,.14)],st,(SX-.4,SY,-.3))
    world('#8fa8ff',.3);area((-1,6.7,14),(0,2,-1),9,5,900,'#f0f4ff');area((0,6.6,2),(0,0,0),9,2,280,'#cfe4ff');s.view_settings.exposure=.45
def tree(x,z,h,sp,n,rs,bk,flo,r0=.17):
    tips=[]
    def grow(p,d,L,r,lv):
        q=[p]
        for i in range(3): d=(d+V((rs.gauss(0,.16),rs.gauss(0,.12),rs.gauss(.03,.08)))).normalized();q.append(q[-1]+d*L/3)
        c=tube([(a.x,a.z,-a.y) for a in q],r,bk);c.data.splines[0].use_endpoint_u=True
        for i,pt in enumerate(c.data.splines[0].points): pt.radius=1-.4*i/3
        if q[-1].y<1.35: bpy.data.objects.remove(c);return
        if lv==0: tips.append(q[-1]);tips.append(q[-2]);return
        for i in range(3 if lv>1 else 4): a=rs.uniform(0,6.28);k=(d+V((math.cos(a),math.sin(a)*.6,rs.uniform(-.1,.35)))*sp).normalized();grow(q[-1] if i else q[-2],k,L*rs.uniform(.62,.82),r*.58,lv-1)
    grow(T3(x,0,z),V((rs.gauss(0,.08),0,1)),h,r0,3);pts=[]
    for p in tips:
        m=n//len(tips);g=np.random.normal(0,1,(m,3));pts.append(np.array(p)+g*(.27,.24,.19))
    P=np.concatenate(pts);return scatter('fl%d'%int(x*10),flo,P[P[:,1]>1.35],.05) # none inside the shelf
def sakura(s):
    rs=random.Random(6)
    def sk(x,y):
        o=grad(y,(0,'#fbe3e6'),(.35,'#f9cfe0'),(.6,'#b9d3f2'),(1,'#5f9fe6'));c=0
        for f,a in((3,.5),(7,.28),(15,.14),(31,.07)): c=c+a*np.sin(x*f*2.1+np.sin(y*f*1.7+f)*1.4)*np.sin(y*f*3.3+np.cos(x*f)*1.2+f)
        m=np.clip((c-.12)*3,0,1)*np.clip((y-.42)*5,0,1)*.8;o=o*(1-m[...,None])+m[...,None]
        d=np.sqrt((x-.485)**2+.00012);h=np.minimum(.27+.35*np.exp(-d*8.5),.545+.0025*np.sin(x*300));mt=y<h;sn=y>(.455+.012*np.sin(x*170)+.007*np.sin(x*390+1)+.25*d);sh=(np.clip((x-.45)/.09,0,1)[...,None]**2)*.07
        o=np.where(mt[...,None],np.where(sn[...,None],C('#fdfcff')-sh,C('#7f97cc')-sh)*.85+C('#fbdbe8')*.15*(1.6-y*1.6)[...,None],o)
        h2=.30+.035*np.sin(x*9+1)+.018*np.sin(x*23);o=np.where((y<h2)[...,None],C('#c5a6cc')*.7+C('#fbd5e2')*.3,o);return np.clip(o,0,1)
    img_wall(image('sk',4000,2000,sk),1.05,110,55,0,14,-60)
    g=N('soil').set(Roughness=1);g.l(g.ramp(g.noise(g.coord(),1.5,8),(.3,'#4d7a36'),(.7,'#7da552')),g.b.inputs['Base Color']);n=90;v=[];f=[]
    for j in range(61):
        for i in range(n+1): x=-24+48*i/n;z=10-46*j/60;v.append(T3(x,-.03+(.03*math.sin(x*1.3)*math.sin(z*1.7) if z<-1 else 0)+max(0,-z-8)*.03,z))
    f=[(j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i) for j in range(60) for i in range(n)];mesh('gr',v,f,g.m,True)
    N_=420000;px=np.random.uniform(-16,16,N_);pz=np.random.uniform(-9,9,N_);path=(abs(px+.3*np.sin(pz))>99);P=np.stack([px,-pz,0*px-.03],1);scatter('grass',rndmat('grs','#3f7a2c','#6fa544','#98c45c',r=.6),P,.17,'blade')
    stn=N('stone').set(Roughness=.8);stn.l(stn.ramp(stn.noise(stn.coord(),3,8),(.3,'#8f8a86'),(.7,'#c4bcb4')),stn.b.inputs['Base Color']);stn.bump(stn.noise(stn.coord(),12,8),.03,.5)
    for x,z,a,b in((-3.1,.2,2.35,1.95),(3.15,-.25,3.7,1.35)): box(a*2-.1,.1,b*2,stn.m,x,.0,z,.05)
    for i in range(9): q=rev([(0,.06),(.5,.055),(.58,.02),(.6,-.02)],stn.m,(-.2+math.sin(i*1.3)*.5,.02,2.4+i*.95),24);q.scale=(1.1,.75,1)
    bk=N('bark').set(Roughness=.9);bk.l(bk.ramp(bk.noise(bk.coord('Object',(3,3,.6)),4,8),(.3,'#3a2622'),(.7,'#6b4a42')),bk.b.inputs['Base Color']);bk.bump(bk.noise(bk.coord('Object',(6,6,1)),5,8),.03,.7);flo=rndmat('flo','#f793bb','#fdc4d9','#fff0f5',r=.6,em=.12)
    tree(-7.4,-3.2,2.5,.95,95000,rs,bk.m,flo);tree(7.7,-3.6,2.6,.95,95000,rs,bk.m,flo);tree(-1.6,-9,2.7,1,75000,rs,bk.m,flo,.2);tree(3.6,-12,2.9,1,75000,rs,bk.m,flo,.2)
    for x,z,q in((-14,-22,3),(-6,-25,3.1),(3,-26,3),(11,-22,3.2)): tree(x,z,q,1,36000,rs,bk.m,flo,.25)
    rd=plastic('ver','#c23a2c',.35,.4)
    for i in range(-11,12): box(.18,1.35,.18,rd,i*1.7+.5,.65,-4.4,.02);rev([(0,.2),(.05,.14),(.1,.08),(.12,0)],metal('gb','#d9a441') if 'gb' not in bpy.data.materials else bpy.data.materials['gb'],(i*1.7+.5,1.32,-4.4),20)
    for y in(.55,1.1): box(40,.12,.1,rd,0,y,-4.4,.015)
    pp=np.stack([np.random.uniform(-9,9,2600),np.random.uniform(-8,4,2600),np.full(2600,.09)],1);scatter('fallen',flo,pp,.06)
    machine(shelf=('#6a4128','#9a6540','#c89464'),shelfback=('#573420','#7d5033','#a06c48'),ledc='#ffd9b8',leds=9);books(cols=('#f0a5bf','#fff3ea','#8fb2dd','#f2c46a','#8fbf90','#d98fb0'));pot(c='#f7d9e3')
    world('#cfe2ff',.9);sun((-9,11,9),(0,0,-1),4.2,'#fff0d8',1.5);area((-1,6.7,14),(0,2,-1),10,5,700,'#fff4f0');s.view_settings.exposure=.25
def candy(s):
    wf=N('waffle').set(Roughness=.6,Subsurface_Weight=.05);wf.l(wf.ramp(wf.noise(wf.coord(),3,8),(.3,'#c07c3c'),(.7,'#e2a660')),wf.b.inputs['Base Color']);wf.bump(wf.noise(wf.coord(),40,5),.008,.5);wf=wf.m
    box(20,.1,20,wf,0,-.17,4,0)
    for a in(PI/4,-PI/4): 
        for i in range(-16,17): c=i*.78;o=box(26,.14,.17,wf,c*math.sin(a),-.07,3+c*math.cos(a),.05,a)
    def st(x,y): u=(x*8)%1;return np.where((u<.5)[...,None],C('#ffd3e5'),C('#c4efe4'))*(1-.05*np.sin(u*2*PI*2)[...,None]**2)
    k=N('strp').set(Roughness=.5,Coat_Weight=.3);t=k.n('TexImage');t.image=image('strp',1024,8,st);sp=k.n('SeparateXYZ');cb=k.n('CombineXYZ');k.l(k.coord('Object',(.115,.115,.115)),sp.inputs[0]);ad=k.n('Math',operation='ADD');k.l(sp.outputs[0],ad.inputs[0]);k.l(sp.outputs[1],ad.inputs[1]);k.l(ad.outputs[0],cb.inputs[0]);k.l(cb.outputs[0],t.inputs[0]);k.l(t.outputs[0],k.b.inputs['Base Color']);cr=plastic('icing','#ffa3ca',.2,1);wh=plastic('cream','#fffaf4',.35,.5);shell_(k.m,k.m,wh)
    def ices(m,y,z,n,r,L,seed): # icing that runs down
        q=random.Random(seed);box(2*X+.2,.55,.34,m,0,y+.25,z,.12)
        for i in range(n): x=-X+2*X*(i+.5)/n;l=L*q.uniform(.25,1);p=[(0,-l)]+[(r*math.sin(PI/2*t/8),-l+r*(1-math.cos(PI/2*t/8))) for t in range(1,9)]+[(r*1.02,0),(r*1.25,.12),(0,.12)];o=rev(p,m,(x,y+.02,z),28);o.scale=(1,.75,1)
    ices(cr,6.3,WZ+.18,22,.33,1.05,3);sc=[plastic('sp%d'%i,c,.3,.6) for i,c in enumerate(('#ffe45a','#6fd0ff','#ffffff','#8f7dff','#7fe0a0'))]
    for i in range(150): x=random.uniform(-X,X);o=rev([(0,-.09),(.022,-.075),(.022,.075),(0,.09)],random.choice(sc),(x,random.uniform(6.32,6.78),WZ+.36),10,(0,random.uniform(0,3.1),0))
    box(2*X,.62,.18,plastic('choc','#5a2f1c',.25,.9),0,.31,WZ+.09,.05);[box(.62,.36,.08,bpy.data.materials['choc'],i*.77,.32,WZ+.2,.06) for i in range(-10,11)]
    def cane(x,z,h,r,c):
        k=N('cane'+c).set(Roughness=.18,Coat_Weight=1);sp=k.n('SeparateXYZ');k.l(k.coord('UV'),sp.inputs[0]);w=k.n('Math',operation='MULTIPLY_ADD');w.inputs[1].default_value=9;k.l(sp.outputs[0],w.inputs[0]);k.l(sp.outputs[1],w.inputs[2]);fr=k.n('Math',operation='FRACT');k.l(w.outputs[0],fr.inputs[0]);k.l(k.ramp(fr.outputs[0],(.0,c),(.48,c),(.52,'#ffffff'),(1,'#ffffff')),k.b.inputs['Base Color']);o=tube([(x,0,z),(x,h*.5,z),(x,h,z)]+[(x+.42-.42*math.cos(a),h+.42*math.sin(a),z) for a in(.5,1,1.6,2.2,2.8,3.3)],r,k.m);return o
    cane(-7.2,-2.5,3.4,.17,'#ff4b6e');cane(6.75,-2.6,3.6,.17,'#ff4b6e')
    def lolly(x,y,z,r,c1,c2):
        def f(u,v): dx,dy=u-.5,v-.5;d=np.hypot(dx,dy);a=np.arctan2(dy,dx);q=((a/(2*PI))*3+d*5)%1;return np.where((q<.5)[...,None],C(c1),C(c2))
        k=N('lol'+c1).set(Roughness=.12,Coat_Weight=1);t=k.n('TexImage');t.image=image('l'+c1,512,512,f);k.l(k.coord('Object',(.5/r,.5/r,.5/r)),(mp:=k.n('VectorMath',operation='ADD')).inputs[0]);mp.inputs[1].default_value=(.5,.5,0);k.l(mp.outputs[0],t.inputs[0]);k.l(t.outputs[0],k.b.inputs['Base Color']);rev([(0,.09),(r*.8,.085),(r*.97,.05),(r,0),(r*.97,-.05),(r*.8,-.085),(0,-.09)],k.m,(x,y,z),64,(PI/2,0,0));tube([(x,0,z-.02),(x,y-r*.8,z-.02)],.045,wh)
    lolly(-6.2,2.7,-2.2,.7,'#ff5f9e','#fff4fa');lolly(-5.75,1.5,-1.2,.48,'#5fc8ff','#fff8e8');lolly(7.0,1.9,-1.6,.55,'#8f6bff','#fff2c8')
    for i,(x,z,c) in enumerate(((-6.9,-1.2,'#ff6b7d'),(-6.35,-.75,'#ffc93f'),(-7.1,-.4,'#6fdc9a'),(6.75,-.7,'#ff8a3b'),(7.2,-.2,'#6fb8ff'))): m=N('gum%d'%i).set(Base_Color=srgb(c),Roughness=.45,Transmission_Weight=.35,Subsurface_Weight=.3);m.bump(m.noise(m.coord(),90,2),.02,.9);rev([(0,0),(.27,0),(.3,.08),(.24,.32),(.14,.45),(0,.49)],m.m,(x,0,z),32)
    machine(mat=plastic('sm','#fff2f6',.25,.8),backmat=plastic('sb','#ffc2da',.4,.3),ledc='#fff0c9',leds=7)
    for i,c in enumerate(('#ff9cc6','#fff0b8','#a7e8d4')): # macarons and a cupcake on the shelf
        for q in(0,1): rev([(0,0),(.3,0),(.33,.06),(.31,.14),(.2,.2),(0,.21)] if q else [(0,0),(.2,.01),(.31,.07),(.33,.15),(.3,.2),(0,.2)],plastic('mc%d%d'%(i,q),c,.5,.2),(SX-1.8,SY+.02+i*.5+(0 if q==0 else .26),-.3),40)
        rev([(0,.19),(.28,.19),(.3,.23),(.28,.27),(0,.27)],wh,(SX-1.8,SY+.02+i*.5,-.3),40)
    rev([(0,0),(.26,0),(.36,.36),(0,.36)],plastic('cup','#ff8dbb',.5,.2),(SX-.5,SY,-.3),14);[rev([(0,0),(.4-.1*i,.0),(.43-.1*i,.08),(.3-.08*i,.2),(0,.22)],wh,(SX-.5,SY+.34+i*.17,-.3),40) for i in range(4)];rev([(.11*math.sin(PI*i/12),.11-.11*math.cos(PI*i/12)) for i in range(13)],plastic('chr','#e0183c',.1,1),(SX-.5,SY+1.04,-.3),24)
    world('#fff0f6',.75);sun((-10,10,10),(0,1,-1),2.6,'#fff0dc',2);area((-1,6.7,14),(0,2,-1),10,5,1300,'#fff6fa');s.view_settings.exposure=.62
def cabin(s):
    fl=wood('floor','#4a2e1a','#7d5230','#a87647','X',1,.4,.3,rnd=True);v=[];f=[];col=[];gr=[];z=WZ
    while z<10: # broad boards
        x=-9-random.random()*3;w=.42
        while x<9: L=random.uniform(2.5,4.5);n=len(v);r=[random.random() for _ in range(3)]+[1];g=.008;h=random.uniform(-.004,.004);q=[(x+g,z+g),(x+L-g,z+g),(x+L-g,z+w-g),(x+g,z+w-g)];v+=[T3(a,-.05,b) for a,b in q]+[T3(a,h,b) for a,b in q];gr+=[(a-x,b-z,0,1) for a,b in q]*2;col+=[r]*8;f+=[(n+4,n+7,n+6,n+5)]+[(n+i,n+4+i,n+4+(i+1)%4,n+(i+1)%4) for i in range(4)];x+=L
        z+=w
    o=mesh('floor',v,f,fl);
    for nm,d in(('rnd',col),('gr',gr)): at=o.data.color_attributes.new(nm,'FLOAT_COLOR','POINT');at.data.foreach_set('color',[q for c in d for q in c])
    box(20,.1,20,N('gap').set(Base_Color=srgb('#150b06')).m,0,-.1,4,0)
    lg=wood('log','#5a3822','#8f6038','#bd8a54','X',.7,.6,.12);ly=wood('logy','#5a3822','#8f6038','#bd8a54','Y',.7,.6,.12);R=.29;wx0,wx1,wy0,wy1=-7.3,-5.05,2.35,4.95
    for i in range(13):
        y=R*.95+i*R*1.86
        for a,b in(((-X,wx0),(wx1,X)) if wy0-.1<y<wy1+.1 else ((-X,X),)):
            o=rev([(0,0),(R,0),(R,b-a),(0,b-a)],lg,(a,y,WZ),28,(0,PI/2,0));o.rotation_euler=(0,PI/2,0)
        for sg in(-1,1): rev([(0,0),(R,0),(R,13),(0,13)],ly,(sg*(X+.12),y,WZ),28,(PI/2,0,0))
    # logs turned on their side need the grain along their own axis
    for m in(lg,ly):
        for n in m.node_tree.nodes:
            if n.type=='MAPPING': n.inputs['Scale'].default_value=(3.5,3.5,.25)
    wd=wood('beam','#3d2413','#66412a','#8a5c3c','X',.8,.5,.2);wz=wood('beamz','#3d2413','#66412a','#8a5c3c','Z',.8,.5,.2);box(17,.2,14,wd,0,H+.1,WZ+6,0)
    for i in range(-3,4): box(.36,.36,14,wood('bm%d'%i,'#3d2413','#66412a','#8a5c3c','Y',.8,.5,.2),i*2.4,H-.12,WZ+6,.03)
    cx,cy,w,h=(wx0+wx1)/2,(wy0+wy1)/2,wx1-wx0,wy1-wy0
    for x in(wx0,cx,wx1): box(.16 if x!=cx else .07,h+.2,.34 if x!=cx else .1,wz,x,cy,WZ+.12,.02)
    for y in(wy0,cy,wy1): box(w+.2,.16 if y!=cy else .07,.34 if y!=cy else .1,wd,cx,y,WZ+.12,.02)
    box(w+.5,.1,.6,wd,cx,wy0-.1,WZ+.3,.02);sn=N('snow').set(Emission_Color=srgb('#8fb0ee'),Emission_Strength=.55,Base_Color=srgb('#f2f7ff'),Roughness=.85,Subsurface_Weight=.2);sn.bump(sn.noise(sn.coord(),8,6),.05,.5);sn=sn.m
    def nt(x,y): 
        o=grad(y,(0,'#7f9bd0'),(.4,'#3d5596'),(1,'#0f1a44'));rs=np.random.RandomState(4)
        for q in range(300): o[int((.45+.55*rs.rand())*y.shape[0])-1,int(rs.rand()*x.shape[1])]=1
        return o
    img_wall(image('nt',1200,800,nt),1.3,60,40,-14,10,-40);box(80,.2,50,sn,-10,1.2,-30,0);tg=rndmat('pine','#12392c','#1f5a3f','#2f7a52',r=.8,em=.35)
    for x,z,hh in((-10.4,-14,3.2),(-8.0,-20,3.6),(-14.5,-22,4.4),(-12.2,-24,4.2),(-9.9,-27,4.6)):
        pts=[];
        for i in range(9000): t=random.random()**.8;rr=(1-t)*hh*.26*(.75+.25*((t*7)%1))*math.sqrt(random.random());a=random.random()*6.28;pts.append((x+rr*math.cos(a),-z+rr*math.sin(a),1.2+.4+t*hh-rr*.35))
        scatter('pine',tg,pts,.13);sp=[p for i,p in enumerate(pts) if i%4==0];scatter('ps',sn,[(a,b,c+.06) for a,b,c in sp],.12)
    o=box(w-.1,.12,.3,sn,cx,wy0+.1,WZ-.05,.05)
    # iron stove on the right, firewood beside it
    ir=N('iron').set(Base_Color=srgb('#25232a'),Metallic=.6,Roughness=.5);ir.bump(ir.noise(ir.coord(),40,4),.006,.4);ir=ir.m;sx,sz=7.0,.75;box(1.15,1.35,.95,ir,sx,1.05,sz,.05);box(1.35,.1,1.1,ir,sx,1.78,sz,.03);[box(.12,.4,.12,ir,sx+a*.45,.2,sz+b*.35,.02) for a in(-1,1) for b in(-1,1)];box(.74,.7,.03,N('fire').set(Emission_Color=srgb('#ff5a0c'),Emission_Strength=2.6,Base_Color=(0,0,0,1)).m,sx,1.05,sz+.48,.02);[box(.03,.72,.05,ir,sx-.27+i*.18,1.05,sz+.5,.005) for i in range(4)];[box(.84,.07,.06,ir,sx,1.05+a*.37,sz+.5,.01) for a in(-1,1)];tube([(sx+.1,1.8,sz-.15),(sx+.1,6.9,sz-.15)],.15,ir)
    en=wood('end','#9a6a3c','#c99a62','#e6c493','Z',2,.7,0)
    for i,(a,b) in enumerate(((0,0),(.3,0),(.6,0),(.15,.26),(.45,.26),(.3,.52))): rev([(0,0),(.145,0),(.145,.8),(0,.8)],bpy.data.materials['log'],(-6.9+a,.15+b,-1.6),18,(PI/2,0,0));rev([(0,.0),(.12,.0),(.12,.01)],en,(-6.9+a,.15+b,-1.59),18,(PI/2,0,0))
    machine(ledc='#ffb872',leds=16);books(cols=('#8c2f35','#efe0c4','#2f4d3a','#c98a3a','#3a4a6b','#efe0c4'));gl=plastic('mug','#c43d3d',.3,.7);rev([(0,0),(.17,0),(.2,.05),(.2,.4),(.18,.4),(.17,.06),(0,.06)],gl,(SX+.5,SY,-.3),40);tube([(SX+.69,SY+.32,-.3),(SX+.84,SY+.3,-.3),(SX+.84,SY+.14,-.3),(SX+.69,SY+.1,-.3)],.025,gl)
    for x in(-1.0,): # lantern
        rev([(0,0),(.22,0),(.22,.06),(.17,.1)],ir,(SX+x,SY,-.3));rev([(.0,.1),(.15,.1),(.17,.3),(.13,.52),(0,.52)],glow('lan','#ffa848',9),(SX+x,SY,-.3));rev([(.2,.52),(.12,.64),(.04,.7),(0,.7)],ir,(SX+x,SY,-.3))
    world('#7d8fd0',.22);area((sx-.3,1.1,sz+.7),(3,.6,4),.8,.8,120,'#ff8a32');area((-1,6.7,14),(0,2,-1),9,5,1050,'#ffdcb4');area((0,6.4,2),(0,0,0),7,3,190,'#ffbe7a');area((cx,cy,WZ+.3),(-3,1,3),2,2.4,60,'#8fb0ff');s.view_settings.exposure=.75
def aquarium(s):
    d=[plastic('ft%d'%i,c,.12,1) for i,c in enumerate(('#173a5c','#1c4468','#143352'))];tiles(1.2,lambda i,j:d[(i*7+j*5)%3],.02,.015);fr=metal('fr','#3d5f7d',.35);sd=plastic('sd','#1b3f5f',.4,.4);shell_(None,sd,plastic('cl','#12304a',.5,.2))
    def wt(x,y): 
        o=grad(y,(0,'#0a3a78'),(.45,'#1277bd'),(.8,'#36b4e6'),(1,'#a5ecff'))
        for i in range(12): c=.04+i*.085+.02*np.sin(i*5);u=x-c+(1-y)*.16;o+=(np.exp(-(u/(.008+.012*(i%3)))**2)*np.clip(y*1.2-.15,0,1)*.13)[...,None]
        return np.clip(o,0,1)
    img_wall(image('wt',1600,800,wt),1.25,60,30,0,6,-22)
    sa=N('sand').set(Roughness=.95);sa.l(sa.ramp(sa.noise(sa.coord(),3,8),(.3,'#b79a72'),(.7,'#e9d3a2')),sa.b.inputs['Base Color']);wv=sa.n('TexWave');wv.inputs['Scale'].default_value=1.3;wv.inputs['Distortion'].default_value=5;sa.l(sa.coord(),wv.inputs['Vector']);sa.bump(wv.outputs['Fac'],.08,.7);n=60;v=[T3(-20+40*i/n,.5+.25*math.sin(i*.45+j*.3)*math.sin(j*.4)+j*.035,WZ-.35-j*.3) for j in range(61) for i in range(n+1)];mesh('sand',v,[(j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i) for j in range(60) for i in range(n)],sa.m,True)
    rk=N('rock').set(Roughness=.9);rk.l(rk.ramp(rk.noise(rk.coord(),2,9),(.3,'#33475c'),(.7,'#6f8695')),rk.b.inputs['Base Color']);rs=random.Random(3)
    def blob(x,y,z,r,m,sq=.7,rough=.25):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4,radius=r,location=T3(x,y,z));o=bpy.context.object;t=bpy.data.textures.new('n','CLOUDS');t.noise_scale=r*.7;dm=o.modifiers.new('d','DISPLACE');dm.texture=t;dm.strength=r*rough*2;dm.texture_coords='GLOBAL';o.scale=(1,1,sq);o.data.materials.append(m);o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons));return o
    cor=[];
    for i,c in enumerate(('#ff6f91','#ff9a4f','#c77bff','#ffd05a','#4fd8c0')): m=N('cor%d'%i).set(Base_Color=srgb(c),Roughness=.6,Subsurface_Weight=.2);m.bump(m.noise(m.coord(),18,4),.04,.8);cor.append(m.m)
    def branch(p,dr,L,r,lv,m):
        q=[p]
        for i in range(3): dr=(dr+V((rs.gauss(0,.2),rs.gauss(0,.2),.12))).normalized();q.append(q[-1]+dr*L/3)
        c=tube([(a.x,a.z,-a.y) for a in q],r,m)
        if lv: [branch(q[rs.choice((2,3))],(dr+V((rs.gauss(0,.6),rs.gauss(0,.4),.2))).normalized(),L*.75,r*.8,lv-1,m) for _ in range(3)]
        else: e=q[-1];rev([(r*1.05*math.sin(PI*i/8),-r*1.05*math.cos(PI*i/8)) for i in range(9)],m,(e.x,e.z,-e.y),12)
    for x,z,k in((-7,-5.2,0),(-5.4,-4.6,1),(-1.3,-5.4,2),(-.2,-4.7,3),(.4,-6.5,0),(6.9,-4.9,4),(7.8,-6,0),(-8.6,-6.2,3)):
        blob(x,.75,z-.3,.85,rk.m);[branch(T3(x+rs.uniform(-.5,.5),1.1,z),V((rs.gauss(0,.25),0,1)),.55,.075,2,cor[(k+q)%5]) for q in range(2)];blob(x+rs.uniform(.6,.9),.85,z+.5,.32,cor[(k+2)%5],.8,.12)
    kp=leafmat('kelp','#1c6b4a','#3aa06a')
    for i in range(46): x=rs.uniform(-9,9);z=rs.uniform(-9,-5);h=rs.uniform(1.6,4.6);leaf(kp,h,.13,(x,.7,z),rs.random()*6.28,1.5,rs.uniform(-.25,.35))
    for x in range(-2,3): box(.26,H,.4,fr,x*4.5+.95+.0,H/2,WZ+.02,.05)
    box(2*X+.4,.8,.5,fr,0,.4,WZ+.1,.05);box(2*X+.4,.6,.5,fr,0,H-.2,WZ+.1,.05);tube([(-X,.85,WZ+.32),(X,.85,WZ+.32)],.03,glow('aq','#7fe8ff',10))
    machine(ledc='#9fefff',leds=12,mat=wood('ws','#8a9aa5','#b5c3cb','#dfe9ec','X',1,.45,.2),backmat=wood('wb','#4f6b80','#6f8da3','#93aebf','Z',1,.5,.1))
    sh=plastic('shl','#ffd9c4',.35,.6);[rev([(0,0)]+[(.4*math.sin(PI*i/14)*(1-.45*i/14)*(1+.06*(i%2)),.75*i/14) for i in range(1,15)],sh,(SX-1.9,SY,-.3),40)]
    st=N('strf').set(Base_Color=srgb('#ff8a4f'),Roughness=.7);st.bump(st.noise(st.coord(),40,3),.02,.8);p=[(math.cos(i*PI/5+PI/2)*(.45 if i%2==0 else .17),math.sin(i*PI/5+PI/2)*(.45 if i%2==0 else .17)) for i in range(10)];o=mesh('star',[(a,0,b) for a,b in p]+[(a,.16,b) for a,b in p],[tuple(range(10)),tuple(range(19,9,-1))]+[(i,(i+1)%10,10+(i+1)%10,10+i) for i in range(10)],st.m);o.location=T3(SX-.5,SY+.42,-.3);o.rotation_euler=(-.15,.1,0);bev(o,.06,4)
    world('#5fb8f0',.4);area((0,8,-9),(0,0,-6),18,8,2600,'#c9f4ff');area((-1,6.7,14),(0,2,-1),9,5,1150,'#e4f6ff');area((0,5,-3.0),(0,1,4),12,3,170,'#5fd0ff');s.view_settings.exposure=.45
if __name__=='__main__':
    W,SA,OUT,WHAT=int(sys.argv[-4]),int(sys.argv[-3]),sys.argv[-2],sys.argv[-1]
    random.seed(4);np.random.seed(4);s=reset();cam(s,W,W//2,SA,OUT);w_,_,pl=WHAT.partition(':');mk=[]
    m0=machine
    def machine(*a,**k):
        b=set(bpy.data.objects);m0(*a,**k);mk.extend(o for o in bpy.data.objects if o not in b)
    globals()[w_](s)
    if not pl and os.environ.get('CROP'): s.render.use_border=s.render.use_crop_to_border=True;s.render.border_min_x,s.render.border_max_x,s.render.border_min_y,s.render.border_max_y=.26,.80,.22,.80
    if pl:
        for o in mk: o.visible_camera=False
    bpy.ops.render.render(write_still=True)
