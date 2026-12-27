from base import *
def image(n,w,h,f): # f(xx,yy) -> rgb 0..1 (srgb)
    yy,xx=np.mgrid[0:h,0:w];a=np.ones((h,w,4),np.float32);a[...,:3]=f(xx/w,yy/h);i=bpy.data.images.new(n,w,h);i.pixels.foreach_set(a.ravel());i.update();return i
def lit(n,img,st): 
    k=N(n).set(Base_Color=(.01,.01,.01,1),Roughness=.12,Coat_Weight=1);t=k.n('TexImage');t.image=img;k.l(t.outputs[0],k.b.inputs['Emission Color']);k.b.inputs['Emission Strength'].default_value=st;return k.m
def quad(w,h,m,x,y,z,rx=0): # upright picture facing the viewer
    o=mesh('q',[(-w/2,0,-h/2),(w/2,0,-h/2),(w/2,0,h/2),(-w/2,0,h/2)],[(0,1,2,3)],m);u=o.data.uv_layers.new();[setattr(u.data[i],'uv',c) for i,c in enumerate(((0,0),(1,0),(1,1),(0,1)))];o.location=T3(x,y,z);o.rotation_euler=(rx,0,0);return o
def word(t,size,m,x,y,z,ex=.012,rx=0,align='CENTER'):
    c=bpy.data.curves.new('w','FONT');c.body=t;c.size=size;c.extrude=ex;c.bevel_depth=.004;c.align_x=align;c.align_y='CENTER';c.font=bpy.data.fonts.load('C:/Windows/Fonts/ariblk.ttf');c.materials.append(m);o=link(bpy.data.objects.new('w',c));o.location=T3(x,y,z);o.rotation_euler=(PI/2+rx,0,0);return o
def turn(objs,x,z,a): # everything made for one thing, turned and put in its place
    e=link(bpy.data.objects.new('e',None))
    for o in objs:
        if not o.parent: o.parent=e
    e.location=T3(x,0,z);e.rotation_euler=(0,0,a)
def new(f):
    b=set(bpy.data.objects);f();return [o for o in bpy.data.objects if o not in b]
def rug():
    n=170000;R=3.05;k=2.45/3.05;r=np.sqrt(np.random.random(n))*R;a=np.random.random(n)*2*PI;x=r*np.cos(a);y=r*np.sin(a)
    h=bpy.data.hair_curves.new('h');h.add_curves([5]*n);p=np.zeros((n,5,3),np.float32);L=.13*(.75+.5*np.random.random(n));dx,dy=np.random.normal(0,.05,n),np.random.normal(0,.05,n)
    clump=np.sin(x*9+np.sin(y*7))*.02,np.cos(y*8+np.sin(x*6))*.02
    for i in range(5):
        t=i/4;p[:,i,0]=x+(dx+clump[0])*t**1.6;p[:,i,1]=(y*k)+(dy+clump[1])*t**1.6;p[:,i,2]=.02+L*t*(1-.22*t)
    h.position_data.foreach_set('vector',p.ravel()) if hasattr(h,'position_data') else h.attributes['position'].data.foreach_set('vector',p.ravel())
    ra=h.attributes.get('radius') or h.attributes.new('radius','FLOAT','POINT');ra.data.foreach_set('value',np.tile(np.array([.0075,.0075,.007,.006,.003],np.float32),n))
    q=N('fur').set(Roughness=.75,Sheen_Weight=.5);g=q.n('NewGeometry');sp=q.n('SeparateXYZ');q.l(g.outputs['Position'],sp.inputs[0]);mx=q.n('Math',operation='ADD');mx.inputs[1].default_value=3.1;q.l(sp.outputs[0],mx.inputs[0]);my=q.n('Math',operation='ADD');my.inputs[1].default_value=1.2;q.l(sp.outputs[1],my.inputs[0]);mk=q.n('Math',operation='MULTIPLY');mk.inputs[1].default_value=1/k;q.l(my.outputs[0],mk.inputs[0]);cb=q.n('CombineXYZ');q.l(mx.outputs[0],cb.inputs[0]);q.l(mk.outputs[0],cb.inputs[1]);ln=q.n('VectorMath',operation='LENGTH');q.l(cb.outputs[0],ln.inputs[0]);dv=q.n('Math',operation='DIVIDE');dv.inputs[1].default_value=R;q.l(ln.outputs['Value'],dv.inputs[0])
    r_=q.n('ValToRGB');r_.color_ramp.interpolation='CONSTANT';e=r_.color_ramp.elements;cs=[(0,'#f7a9c4'),(.44,'#fff4f2'),(.56,'#f7a9c4'),(.8,'#fff4f2'),(.92,'#f28fb2')]
    while len(e)<len(cs): e.new(.5)
    for q0,(pp,c) in zip(e,cs): q0.position=pp;q0.color=srgb(c)
    q.l(dv.outputs[0],r_.inputs[0]);q.l(r_.outputs[0],q.b.inputs['Base Color']);h.materials.append(q.m);o=link(bpy.data.objects.new('rug',h));o.location=T3(-3.1,0,1.2)
    b=rev([(0,0),(R-.02,0),(R,.02),(0,.03)],fabric('base','#e58fae'),(-3.1,0,1.2),96);b.scale=(1,k,1)
def plant():
    def f():
        ks=N('bk').set(Roughness=.75);v=ks.coord();w=ks.n('TexBrick');w.inputs['Scale'].default_value=1;w.inputs['Color1'].default_value=srgb('#d9b27c');w.inputs['Color2'].default_value=srgb('#b98a52');w.inputs['Mortar'].default_value=srgb('#7a5630');w.inputs['Mortar Size'].default_value=.012;w.inputs['Brick Width'].default_value=.11;w.inputs['Row Height'].default_value=.045;ks.l(ks.coord('UV'),w.inputs['Vector']);ks.l(w.outputs['Color'],ks.b.inputs['Base Color']);ks.bump(w.outputs['Fac'],-.012,.9)
        p=[(0,0),(.36,0),(.45,.14),(.49,.4),(.45,.62),(.47,.68),(.44,.7),(.41,.6),(0,.56)];o=rev(p,ks.m,(0,0,0),72);u=o.data.uv_layers.new()
        for po in o.data.polygons:
            i0=min(q//72 for q in po.vertices)
            for li,vi in zip(po.loop_indices,po.vertices): j=vi%72;j=72 if j==0 and any(q%72==71 for q in po.vertices) else j;u.data[li].uv=(j/72*2.9,p[vi//72][1])
        rev([(0,.6),(.42,.6),(0,.63)],N('soil').set(Base_Color=srgb('#2d1c12'),Roughness=1).m,(0,0,0));g=leafmat('mon','#1f5a34','#4d9a4c');st=plastic('stem','#5f9a4a',.4,.2)
        for i in range(13):
            a=i*2.4+.3;up=.35+(i%5)*.17+i*.055;r=.12+.34*(1-i/16);x,z=math.cos(a)*r,math.sin(a)*r;top=(x*1.35,.65+up+.45,z*1.35);tube([(x*.15,.6,z*.15),(x*.5,.65+up*.5,z*.5),(x,.65+up,z),top],.016,st)
            leaf(g,.8-.014*i,.35,top,math.atan2(-z,x)-PI/2,.42+i*.045,1.5,.5)
    turn(new(f),-5.55,.3,.2)
def cabinet(x_=-5.5,z_=.2):
    def f():
        side=plastic('side','#5a34c8',.3,.7);dk=plastic('cdk','#15111c',.45,.3);pk=plastic('cpk','#ff4f9d',.25,.9);st=metal('cst','#cfd3da');P=[(-.55,.06),(.52,.06),(.52,.92),(.66,1.08),(.66,1.16),(.33,1.36),(.14,2.22),(.4,2.36),(.44,2.8),(.38,2.86),(-.55,2.86)]
        for x in(-.61,.55):
            v=[(x+d,-z,y) for d in(0,.06) for z,y in P];n=len(P);bev(mesh('sd',v,[tuple(range(n))[::-1],tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],side),.012)
            xx=x+.03;tube([(xx,y,z) for z,y in P]+[(xx,P[0][1],P[0][0])],.022,pk) if 0 else [tube([(xx,P[i][1],P[i][0]),(xx,P[(i+1)%n][1],P[(i+1)%n][0])],.034,pk) for i in range(n) if i not in(0,n-1,n-2)]
        # art on the side facing in
        box(1.1,.86,.9,dk,0,.5,.0,.02);box(1.1,1.5,.5,dk,0,2.05,-.25,.02);box(1.1,.08,.62,dk,0,1.07,.32,.02,rx=.36*-1)
        for y in(.2,.5): box(.44,.26,.03,plastic('dr%s'%y,'#2a2433',.4,.4),0,y+.04,.46,.02);box(.36,.18,.01,dk,0,y+.04,.477,.008)
        box(.07,.1,.02,st,-.08,.55,.485,.008);box(.07,.1,.02,st,.08,.55,.485,.008);rev([(0,.02),(.02,.02),(.024,0)],glow('co','#ff3b3b',5),(0,.66,.475),20,(PI/2,0,0))
        def scr(x,y):
            o=np.zeros(x.shape+(3,),np.float32);o[...]=(.03,.03,.1);o+=np.exp(-(((x-.3)**2+(y-.7)**2)/.09))[...,None]*np.array((.32,.06,.3));o+=np.exp(-(((x-.8)**2+(y-.25)**2)/.1))[...,None]*np.array((.04,.14,.4))
            for cx,cy,c,ap in((.3,.64,(1,.36,.62),1.35),(.56,.42,(.3,.68,1),1.8),(.76,.7,(1,.72,.25),2.3)):
                d=np.hypot((x-cx)*1.24,y-cy)*10;o=np.where((d<1)[...,None],np.array(c)*(1.05-.35*d[...,None]),o);o=np.where((abs(d-.95)<.1)[...,None],1,o);o=np.where((abs(d-ap)<.05)[...,None],np.array(c),o)
            o=np.where(((abs(x-.5)<.42)&(abs(y-.93)<.012))[...,None],np.array((.5,.95,.6)),o);o*=(.86+.14*np.sin(y*480))[...,None];return np.clip(o,0,1)
        quad(1.04,.86,lit('scr',image('scr',640,520,scr),3.2),0,1.8,.262,-.215);box(1.1,.05,.06,dk,0,2.26,.18,.01);area((0,1.7,.6),(0,1.0,1.2),.8,.6,5,'#8fb4ff')
        def mq(x,y): 
            o=np.ones(x.shape+(3,),np.float32)*np.array((1,.33,.62));o=o*(1-.35*y[...,None])+np.array((.5,.2,1))*.35*y[...,None];ang=np.arctan2(y-.5,(x-.5)*3)*9;return np.clip(o+(np.sin(ang)>.4)[...,None]*.09,0,1)
        quad(1.1,.42,lit('mq',image('mq',512,190,mq),1.7),0,2.58,.41,-.09);word('HANABI',.27,glow('wt','#ffffff',4),0,2.575,.43,.006,-.09)
        rev([(0,0),(.06,0),(.045,.02),(.014,.03),(.012,.2),(0,.2)],st,(-.3,1.14,.38),24,(.3,0,0));o=rev([(0,0)]+[(.062*math.sin(PI*i/12),.062-.062*math.cos(PI*i/12)) for i in range(1,12)]+[(0,.124)],pk,(-.3,1.31,.43),28)
        for i,c in enumerate(('#ff5fa8','#5aa9ff','#ffc928','#4fd88f','#ff6b5a','#a77bff')): rev([(0,.045),(.03,.045),(.04,.035),(.042,.018),(.056,.016),(.058,0)],plastic('bt%d'%i,c,.2,1),(-.02+(i%3)*.17,1.135+(.055 if i>2 else 0),.45-(.15 if i>2 else 0)),28,(.36,0,0))
        for x in(-.3,.3): [box(.018,.07,.01,dk,x+q*.035,2.3,.3,0) for q in range(-3,4)]
    turn(new(f),x_,z_,.24)
def drum():
    def f():
        body=wood('tb','#5a1510','#94281c','#c2492f','X',.8,.25,.8);dk=wood('ts','#1d110b','#3a2216','#5a3823','Z',1,.4,.3);sk=N('skin').set(Roughness=.55,Subsurface_Weight=.1);sk.l(sk.ramp(sk.noise(sk.coord(),2.5,9,.65),(.3,'#e2cba4'),(.7,'#f7ead0')),sk.b.inputs['Base Color']);sk.bump(sk.noise(sk.coord(),35,4),.004,.3);nail=metal('nail','#caa04a',.25);y0=1.22
        pf=[(.55,-.52),(.64,-.36),(.70,-.18),(.72,0),(.70,.18),(.64,.36),(.55,.52)];q=[]
        for i in range(25):
            t=-.52+i*1.04/24;q.append((.72-.17*(abs(t)/.52)**2.1,t))
        rot=(PI/2-.12,0,0);rev(q,body,(0,y0,0),96,rot);M=Euler(rot).to_matrix()
        def at(x,y,z): p=M@V((x,y,z));return(p.x,y0+p.z,-p.y)
        rev([(0,.545),(.3,.545),(.54,.54),(.572,.525),(.585,.5),(.6,.4),(.605,.395),(.59,.39)],sk.m,(0,y0,0),96,rot);rev([(.0,.552),(.19,.552),(.195,.546)],plastic('mk','#b3261e',.5,.2),(0,y0,0),64,rot)
        for rr,z in((.612,.47),(.622,.425)):
            for i in range(44):
                a=(i+(.5 if z<.45 else 0))/44*2*PI;o=rev([(0,.02),(.012,.017),(.019,.006),(.02,0)],nail,at(rr*math.cos(a)*.985,rr*math.sin(a)*.985,z),10);o.rotation_euler=(M@V((math.cos(a),math.sin(a),0))).to_track_quat('Z','Y').to_euler()
        for s_ in(-1,1):
            tube([at(s_*.7,0,.0),at(s_*.76,.0,.0)],.05,nail);o=tube([at(s_*.76+s_*.1*math.sin(a),-.1+.1*math.cos(a),0) for a in [i*PI/6 for i in range(12)]],.018,nail,True)
            box(.13,.62,.13,dk,s_*.5,.33,.32,.015);box(.13,.62,.13,dk,s_*.5,.33,-.32,.015);box(.15,.12,1.05,dk,s_*.5,.62,0,.02);box(.17,.12,1.2,dk,s_*.5,.06,0,.025)
        for z in(.32,-.32): box(1.2,.1,.09,dk,0,.3,z,.012)
        bc=wood('bachi','#b98a55','#dcb47e','#f0d3a2','Z',2,.45,.1)
        for s_ in(-1,1): o=rev([(0,0),(.03,.005),(.036,.03),(.034,.95),(.03,.985),(0,.99)],bc,(s_*.4,1.86,.12),20,(-.05,-s_*1.15,0))
    turn(new(f),-.72,.15,-.1)
def neon():
    x,y,z=-.72,4.25,-3.05;k=plastic('bdk','#2a2029',.3,.6);pts=[]
    for i in range(10): a=i/10*2*PI+PI/2;r=.78 if i%2==0 else .38;pts.append((x+math.cos(a)*r,y+math.sin(a)*r))
    def star(sc,c,r,s_,dz): 
        P=[(x+(a-x)*sc,y+(b-y)*sc,z+dz) for a,b in pts];Q=[]
        for i in range(10):
            a,b=V(P[i]),V(P[(i+1)%10]);Q+=[tuple(a.lerp(b,t)) for t in(.12,.5,.88)]
        tube(Q,r,glow('n'+c,c,s_),True)
        for i in range(0,10,2): box(.05,.05,.08,k,*(V(P[i])*.97+V((x,y,z+dz))*.03-V((0,0,.05))),.008)
    star(1,'#ff9a10',.03,3.2,.05);star(.62,'#ff2f86',.025,3.4,.05)
