import sys,os,time;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import things
from things import *
from rooms import C,grad,scatter,rndmat
from bpy_extras.object_utils import world_to_camera_view as w2c
PX,PZ=-.75,.1
POP=['#ff5fa8','#5aa9ff','#4fd88f','#ffb13b','#a77bff','#ff6b5a']
R9=(PI/2,0,0) # an upright axis turned to the viewer
def ball(r,m,x,y,z,sy=1,n=32,sx=1,sz=1): o=rev([(r*math.sin(PI*i/n),-r*math.cos(PI*i/n)) for i in range(n+1)],m,(x,y,z),n*2);o.scale=(sx,sz,sy);return o
def rod(a,b,h,m,x,y,z,rot=(0,0,0),e=.012,n=48): return rev([(0,-h/2),(b-e,-h/2),(b,-h/2+e),(a,h/2-e),(a-e,h/2),(0,h/2)],m,(x,y,z),n,rot) # top radius, foot radius
def ring(R,r,m,x,y,z,rot=(0,0,0),n=64): return rev([(R+r*math.cos(2*PI*i/20),r*math.sin(2*PI*i/20)) for i in range(21)],m,(x,y,z),n,rot)
def glassy(name='glassy',f=.1,c='#ffffff'):
    k=N(name);t=k.n('BsdfTransparent');t.inputs[0].default_value=srgb(c);g=k.n('BsdfGlossy');g.inputs['Roughness'].default_value=.03;mx=k.n('MixShader');fr=k.n('LayerWeight');fr.inputs[0].default_value=.25;mr=k.n('MapRange');mr.inputs['To Min'].default_value=f*.4;mr.inputs['To Max'].default_value=f*4;k.l(fr.outputs['Fresnel'],mr.inputs[0]);k.l(mr.outputs[0],mx.inputs[0]);k.l(t.outputs[0],mx.inputs[1]);k.l(g.outputs[0],mx.inputs[2]);o=next(n for n in k.t.nodes if n.type=='OUTPUT_MATERIAL');k.l(mx.outputs[0],o.inputs['Surface']);return k.m
def prism(P,d,m,x,y,z,b=.02,rz=0): # a flat outline (x,y) made d thick
    n=len(P);A=sum(P[i][0]*P[(i+1)%n][1]-P[(i+1)%n][0]*P[i][1] for i in range(n));P=P if A>0 else P[::-1]
    o=mesh('pr',[(a,-d/2,c) for a,c in P]+[(a,d/2,c) for a,c in P],[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,n+i,n+(i+1)%n,(i+1)%n) for i in range(n)],m);o.location=T3(x,y,z);o.rotation_euler=(0,-rz,0);return bev(o,b,3) if b else o
def star(R,k=.48,n=5): return [(math.cos(i*PI/n+PI/2)*(R if i%2==0 else R*k),math.sin(i*PI/n+PI/2)*(R if i%2==0 else R*k)) for i in range(n*2)]
def pic(name,f,w,h,x,y,z,em=0,rough=.5,px=512,rx=0): # a printed or glowing picture
    im=image(name,px,int(px*h/w),f)
    if em: return quad(w,h,lit(name,im,em),x,y,z,rx)
    k=N(name).set(Roughness=rough);t=k.n('TexImage');t.image=im;k.l(t.outputs[0],k.b.inputs['Base Color']);return quad(w,h,k.m,x,y,z,rx)
# ---- props: stand on the floor around (0,0,0)
def cactus():
    g=N('cac').set(Roughness=.55,Subsurface_Weight=.08);g.l(g.ramp(g.noise(g.coord(),4,6),(.3,'#2c7a48'),(.7,'#57ab63')),g.b.inputs['Base Color']);sp=plastic('spine','#fff4d6',.5,0,False);tc=N('terra').set(Roughness=.8);tc.l(tc.ramp(tc.noise(tc.coord(),3,8),(.3,'#b8623a'),(.7,'#d98a58')),tc.b.inputs['Base Color']);tc.bump(tc.noise(tc.coord(),40,5),.006,.4)
    rev([(0,0),(.32,0),(.35,.03),(.42,.48),(.47,.49),(.48,.62),(.44,.63),(.41,.55),(0,.54)],tc.m,(0,0,0),72);rev([(0,.55),(.41,.55),(0,.58)],N('sd').set(Base_Color=srgb('#8a6f4e'),Roughness=1).m,(0,0,0))
    def col(p,r,ribs=12): # ribbed column along a line of points
        v=[];M=ribs*6;P=[V(q) for q in p]
        for i,q in enumerate(P):
            d=(P[min(i+1,len(P)-1)]-P[max(i-1,0)]).normalized();u=d.cross(V((0,1,0)));u=u.normalized() if u.length>.01 else V((1,0,0));w=d.cross(u);t=i/(len(P)-1);rr=r*(1 if t<.86 else math.sqrt(max(.0,1-((t-.86)/.14)**2)))
            for j in range(M): a=2*PI*j/M;q2=rr*(1+.09*math.cos(ribs*a));v.append(q+(u*math.cos(a)+w*math.sin(a))*q2)
            if .05<t<.98:
                for j in range(ribs):
                    if (i+j)%2==0: 
                        a=2*PI*j/ribs;n=(u*math.cos(a)+w*math.sin(a));b=q+n*rr*1.09
                        for k in range(3): e=b+n*.05+V((random.gauss(0,.022),random.gauss(0,.022),random.gauss(0,.022)));tube([(b.x,b.z,-b.y),(e.x,e.z,-e.y)],.0022,sp,res=1)
        mesh('col',v,[(i*M+j,i*M+(j+1)%M,(i+1)*M+(j+1)%M,(i+1)*M+j) for i in range(len(P)-1) for j in range(M)],g.m,True)
    col([(0,0,.55+i*1.42/26) for i in range(27)],.27)
    for s,y,h in((-1,1.02,.52),(1,1.24,.6)):
        q=[(s*(.2+.3*min(1,i/8)),0,y+(0 if i<6 else (i-6)*h/16)+.0) for i in range(22)];q=[(s*(.18+.33*math.sin(min(1,i/9)*PI/2)),0,y+.16*(1-math.cos(min(1,i/9)*PI/2))+max(0,i-9)*h/13) for i in range(23)];col(q,.135,9)
    pt=N('petal').set(Base_Color=srgb('#ff6fa8'),Roughness=.5,Subsurface_Weight=.2).m
    for cx,cy,sc in((0,1.99,1),(-.51,1.72,.6)):
        for i in range(16): leaf(pt,.17*sc,.035*sc,(cx,cy,0),i*PI/8,.95-.4*(i%2),1.1)
        ball(.035*sc,plastic('pol','#ffd23f',.6,0),cx,cy+.05*sc,0)
def balls():
    cl=N('capcl').set(Base_Color=srgb('#f6f4f8'),Roughness=.08,Coat_Weight=1).m
    for i,(x,y,z) in enumerate(((-.42,.33,.1),(.3,.33,.25),(-.02,.33,-.42),(.62,.33,-.3),(-.05,.84,-.02),(.42,.82,-.12),(.18,1.3,-.05))):
        m=plastic('cp%d'%i,POP[i%6],.12,1);rot=(i*1.3+.3,i*.7,i);P=[(.33*math.sin(PI*k/40),.33*math.cos(PI*k/40)) for k in range(41)]
        rev(P[20:][::-1]+[],m,(x,y,z),72,rot);rev(P[:21][::-1],cl,(x,y,z),72,rot);rev([(.325,-.03),(.345,-.026),(.35,0),(.345,.026),(.325,.03)],m,(x,y,z),72,rot)
def lamp():
    br=metal('br','#c99a4a',.22);rev([(0,0),(.38,0),(.4,.02),(.39,.05),(.1,.08),(.04,.12),(.032,.14),(.032,2.95),(0,2.95)],br,(0,0,0),72);sh=N('sh').set(Base_Color=srgb('#ffe9c6'),Roughness=.9,Emission_Color=srgb('#ffb866'));z=sh.n('SeparateXYZ');sh.l(sh.coord('Generated'),z.inputs[0]);r=sh.ramp(z.outputs[2],(0,'#ffd08a'),(.45,'#ffe6bd'),(1,'#e8a55c'));sh.l(r,sh.b.inputs['Emission Color']);sh.b.inputs['Emission Strength'].default_value=1.5;w=sh.n('TexWave');w.bands_direction='Z';w.inputs['Scale'].default_value=40;sh.l(sh.coord(),w.inputs['Vector']);sh.bump(w.outputs['Fac'],.004,.3)
    rev([(.60,2.36),(.38,3.02)],sh.m,(0,0,0),96);ring(.6,.014,br,0,2.36,0);ring(.38,.012,br,0,3.02,0);tube([(.2,2.36,.25),(.2,2.05,.25)],.006,br);ball(.025,br,.2,2.03,.25);area((0,2.3,0),(0,0,0),.5,.5,28,'#ffb866')
def beanbag():
    f=fabric('bb','#4f9bea',60,.95,.9);K=[(0,0),(.55,.0),(.8,.12),(.86,.34),(.76,.6),(.56,.86),(.34,1.08),(.15,1.22),(0,1.25)];P=[]
    for i in range(len(K)-1):
        a,b,c,d=K[max(i-1,0)],K[i],K[i+1],K[min(i+2,len(K)-1)]
        for q in range(8): t=q/8;P.append(tuple(max(0,.5*(2*b[k]+(c[k]-a[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(3*b[k]-a[k]-3*c[k]+d[k])*t**3)) for k in(0,1)))
    P.append(K[-1]);o=rev(P,f,(0,0,0),96)
    for v in o.data.vertices:
        x,y,z=v.co;a=math.atan2(y,x);h=z/1.25;q=1-.04*abs(math.cos(3*a+.4))**14*min(1,h*5);d=math.exp(-(x*x+(y+.38)**2)/.12)*max(0,h-.3);w=.014*math.sin(a*7+z*9)*math.sin(z*8);v.co=((x*q)*(1+w),(y*q+.2*max(0,h-.5))*(1+w)+.12*d,z-.42*d)
    sm=o.modifiers.new('s','SUBSURF');sm.levels=sm.render_levels=1;ball(.06,plastic('btn','#ffffff',.5,.2),0,1.25,-.1,.5)
    pf=fabric('pil','#ff9fc4',70,.95,.8);bpy.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=40);p=bpy.context.object
    for v in p.data.vertices:
        x,y,z=v.co;s=lambda q:math.copysign(abs(q)**.42,q);v.co=(s(x)*.34,y*.13*(1-.35*(abs(s(x))**6+abs(s(z))**6)/2),s(z)*.27)
    p.data.materials.append(pf);p.data.polygons.foreach_set('use_smooth',[True]*len(p.data.polygons));p.location=T3(.5,.27,.86);p.rotation_euler=(-.35,.12,.25)
def fruits():
    wk=N('wick').set(Roughness=.7);b=wk.n('TexBrick');b.inputs['Scale'].default_value=1;b.inputs['Color1'].default_value=srgb('#c4904e');b.inputs['Color2'].default_value=srgb('#a87238');b.inputs['Mortar'].default_value=srgb('#6b4520');b.inputs['Mortar Size'].default_value=.008;b.inputs['Brick Width'].default_value=.1;b.inputs['Row Height'].default_value=.05;wk.l(wk.coord('UV'),b.inputs['Vector']);wk.l(b.outputs['Color'],wk.b.inputs['Base Color']);wk.bump(b.outputs['Fac'],-.015,1)
    p=[(0,0),(.46,0),(.5,.03),(.63,.5),(.6,.5),(.45,.06),(0,.06)];o=rev(p,wk.m,(0,0,0),72);u=o.data.uv_layers.new()
    for po in o.data.polygons:
        for li,vi in zip(po.loop_indices,po.vertices): j=vi%72;j=72 if j==0 and any(q%72==71 for q in po.vertices) else j;u.data[li].uv=(j/72*3.4,p[vi//72][1])
    wd=wood('hd','#7a4a22','#a87238','#cf9a5a');
    for k in range(3): tube([(.61*math.cos(t),.5+.88*math.sin(t),.05*math.sin(t*9+k*2.1)) for t in [i*PI/24 for i in range(25)]],.022,wd)
    for i in range(48): a=i/48*2*PI;a2=(i+3)/48*2*PI;tube([(.625*math.cos(a),.47,.625*math.sin(a)),(.66*math.cos((a+a2)/2),.51,.66*math.sin((a+a2)/2)),(.625*math.cos(a2),.55,.625*math.sin(a2)),(.6*math.cos(a2),.5,.6*math.sin(a2))],.017,wd,res=3)
    st=plastic('stem','#5a3a1e',.7,0);lf=leafmat('flf','#2f8a42','#6bbd58')
    def apple(x,y,z,r,c,c2,rot):
        k=N('ap'+str(x)).set(Roughness=.22,Coat_Weight=.6);k.l(k.ramp(k.noise(k.coord('Object',(6,6,1)),3,8,.7),(.3,c),(.72,c2)),k.b.inputs['Base Color']);P=[]
        for i in range(33): t=PI*i/32;q=r*(1+.13*math.cos(t)-.16*max(0,math.cos(t))**12*0);P.append((q*math.sin(t),-r*.92*math.cos(t)-(.34*r*math.exp(-(PI-t)**2/.12) )+(.12*r*math.exp(-t*t/.1))))
        rev(P,k.m,(x,y,z),48,rot);tube([(x,y+r*.55,z),(x+.01,y+r*.95,z),(x+.04,y+r*1.25,z)],.012,st);leaf(lf,.2,.05,(x+.02,y+r*1.0,z),-1.1+x,.6,1)
    def orange(x,y,z,r): k=N('or'+str(x)).set(Base_Color=srgb('#ff8f1c'),Roughness=.38,Coat_Weight=.4,Subsurface_Weight=.1);k.bump(k.noise(k.coord(),42,2),.012,.6);ball(r,k.m,x,y,z,.95);ball(.02,st,x,y+r*.93,z,.4)
    apple(-.3,.62,.2,.27,'#b3141f','#f04a3e',(.15,.1,0));orange(.24,.6,.28,.27);apple(.34,.64,-.2,.26,'#8fb52e','#d6dc5a',(0,-.2,0));orange(-.24,.62,-.28,.26);apple(.0,.92,.0,.26,'#c01a24','#ff6a4a',(-.1,.1,0))
    gp=N('grape').set(Base_Color=srgb('#6a2fa8'),Roughness=.18,Coat_Weight=.5,Subsurface_Weight=.25).m
    for i in range(26): t=i/26;ball(.075,gp,.5+.1*math.cos(i*2.4)*(1-t*.6)+t*.1,.68-t*.42,.36+.1*math.sin(i*2.4)*(1-t*.6)+t*.06,1,14)
def snowman():
    sn=N('sn').set(Base_Color=srgb('#eef4ff'),Roughness=.8,Subsurface_Weight=.35,Subsurface_Radius=(.1,.12,.16),Coat_Weight=.1);sn.bump(sn.noise(sn.coord(),14,8,.7),.05,.45);sn=sn.m;bk=plastic('coal','#17151b',.7,.1);rd=fabric('scarf','#d42a44',50,.95,.9)
    ball(.62,sn,0,.55,0,.92,48);ball(.46,sn,0,1.32,0,.95,48);ball(.34,sn,0,1.9,0,.97,48)
    for x,y,z,r in((-.12,1.99,.3,.04),(.12,1.99,.3,.04),(0,1.5,.415,.045),(0,1.32,.452,.045),(0,1.14,.43,.045)): ball(r,bk,x,y,z,1,12)
    for i in range(6): a=-.9+i*.36;ball(.022,bk,.17*math.sin(a),1.85-.13*math.cos(a)+.02,.318-.02*abs(a),1,10)
    k=N('car').set(Base_Color=srgb('#ff7a1c'),Roughness=.5);k.bump(k.noise(k.coord('Object',(1,1,14)),4,4),.02,.6);rev([(0,.0),(.055,0),(.05,.1),(.012,.34),(0,.35)],k.m,(0,1.9,.3),24,R9)
    rev([(.3,-.08),(.36,-.1),(.41,-.05),(.41,.05),(.36,.1),(.3,.08)],rd,(0,1.64,0),64);box(.17,.5,.07,rd,.2,1.4,.42,.03,rz=-.12,rx=.12);box(.17,.38,.06,rd,.34,1.46,.36,.03,rz=-.4,rx=.1);[tube([(.13+i*.028,1.16,.46),(.125+i*.03,1.07,.47)],.008,rd) for i in range(6)]
    ft=fabric('hat','#1f1c26',80,.9,.5);rev([(0,2.13),(.47,2.12),(.49,2.14),(.47,2.165),(.3,2.18),(.28,2.22),(.29,2.55),(.28,2.58),(0,2.585)],ft,(0,0,0),72,(.03,.05,0));rev([(.295,2.2),(.305,2.2),(.305,2.29),(.295,2.29)],rd,(0,0,0),72,(.03,.05,0));wd=wood('tw','#3a2618','#5a3d28','#7a5a40','Z')
    for s in(-1,1): tube([(s*.38,1.38,0),(s*.6,1.56,.05),(s*.82,1.84,.08)],.026,wd);[tube([(s*.72,1.72,.07),(s*(.72+a),1.72+b,.1)],.014,wd) for a,b in((.2,.02),(-.02,.2))]
def speaker():
    wd=wood('sp','#1c1318','#2e2027','#463038','Z',1,.3,.6);rm=metal('rm','#d9a6b8',.2);box(1.15,2.2,.85,wd,0,1.14,0,.04);bk=plastic('bf','#141117',.55,.2);box(1.03,2.08,.04,bk,0,1.14,.425,.03);[rod(.06,.05,.05,rm,a*.42,.025,b*.28) for a in(-1,1) for b in(-1,1)]
    cn=N('cone').set(Base_Color=srgb('#ff5fa8'),Roughness=.6);cn.bump(cn.noise(cn.coord(),60,3),.004,.4);rb=plastic('rub','#1b181f',.5,.3)
    for y,r in((.68,.4),(1.58,.25)):
        rev([(r*1.13,0),(r*1.13,.08),(r*1.09,.1),(r*1.0,.09),(r*1.0,0)],rm,(0,y,.44),96,R9);rev([(r,.07),(r*.95,.1),(r*.88,.095),(r*.84,.07)],rb,(0,y,.44),96,R9);rev([(r*.85,.075),(r*.36,.012),(0,.012)],cn.m,(0,y,.44),96,R9);rev([(r*.36,.012),(r*.33,.045),(r*.2,.07),(0,.08)],plastic('dome','#2a2530',.15,1),(0,y,.44),64,R9)
        for i in range(8): a=i*PI/4+.2;rev([(0,.012),(.014,.01),(.018,0)],rm,(math.cos(a)*r*1.08,y+math.sin(a)*r*1.08,.54),10,R9)
    rev([(0,.01),(.03,.01),(.035,0)],glow('pl','#5fffb0',6),(.4,.2,.445),16,R9);box(.36,.07,.012,rm,-.28,.2,.447,.01);rod(.09,.09,.02,rb,.36,1.98,.445,R9)
def tablet():
    wd=wood('tp','#b0804a','#d4a870','#edcf9d','X',.8,.35,.3);dk=metal('lg','#2c2a33',.35);box(1.6,.07,.86,wd,0,1.0,0,.02,rx=.22);[tube([(x,.98+(-z)*.2,z),(x*1.12,.0,z*1.25)],.03,dk) for x in(-.66,.66) for z in(-.28,.28)];tube([(-.72,.25,-.33),(.72,.25,-.33)],.018,dk)
    e=link(bpy.data.objects.new('e',None));e.location=T3(0,1.05,.02);e.rotation_euler=(.22,0,0);b=set(bpy.data.objects);bd=plastic('tb','#1c1a22',.45,.3);box(1.2,.035,.72,bd,0,.02,0,.03);sc=box(.98,.006,.6,N('sf').set(Base_Color=srgb('#2b2833'),Roughness=.75).m,.06,.04,0,.004)
    for i in range(4): box(.08,.02,.09,plastic('tk','#3a3743',.4,.4),-.52,.04,-.21+i*.14,.012)
    gd=N('gd').set(Base_Color=srgb('#ff5fa8'),Emission_Color=srgb('#ff5fa8'),Emission_Strength=1.6).m
    for x in(-.34,.46): 
        for z in(-.22,.22): box(.05,.004,.01,gd,x+(.02 if x<0 else -.02),.045,z,0);box(.01,.004,.05,gd,x,.045,z+(-.02 if z>0 else .02),0)
    ring(.09,.007,gd,.2,.05,.06);ring(.045,.02,N('hc').set(Base_Color=srgb('#ffffff'),Roughness=.4).m,.2,.045,.06,n=32);pn=plastic('pen','#f5f2f6',.2,.9);a=V((.21,-.07,.055));d=V((.35,-.12,.55)).normalized();q=d.to_track_quat('Z','Y').to_euler();o=rev([(0,0),(.008,.03),(.028,.1),(.032,.2),(.03,.55),(.022,.66),(0,.67)],pn,(0,0,0),32);o.location=a;o.rotation_euler=q;o2=rev([(.033,.14),(.0345,.15),(.0345,.24),(.033,.25)],plastic('grip','#ff5fa8',.6,.1),(0,0,0),32);o2.location=a;o2.rotation_euler=q
    for o in set(bpy.data.objects)-b: o.parent=e
    tube([(-.6,1.08,-.2),(-.8,1.0,-.35),(-.78,.5,-.42),(-.7,.02,-.4),(-.4,.02,-.6)],.014,bd);cu=plastic('cup','#7fd0ff',.3,.7);rev([(0,0),(.09,0),(.1,.2),(.09,.2),(.08,.02),(0,.02)],cu,(.62,1.13,-.26),32)
def keys():
    al=metal('case','#3a3545',.32);e=link(bpy.data.objects.new('e',None));e.location=T3(0,.86,.0);e.rotation_euler=(.85,0,0);b=set(bpy.data.objects);box(1.85,.2,.78,al,0,0,0,.05);dk=plastic('plate','#17141c',.5,.2);box(1.7,.02,.62,dk,0,.1,0,.03)
    for i,c in enumerate(('#ffffff','#ff7db5','#ff7db5','#ffffff')):
        x=(i-1.5)*.4;u=N('ug%d'%i).set(Base_Color=(0,0,0,1),Emission_Color=srgb('#ffd0e4' if c=='#ffffff' else '#ff4f9d'),Emission_Strength=5).m;box(.36,.02,.36,u,x,.115,0,.03);o=mesh('kc',[(sx*(.175 if l==0 else .13),sy*(.175 if l==0 else .13)+(0 if l==0 else .01),.0 if l==0 else .17) for l in(0,1) for sx,sy in((-1,-1),(1,-1),(1,1),(-1,1))],[(3,2,1,0),(4,5,6,7)]+[(j,(j+1)%4,4+(j+1)%4,4+j) for j in range(4)],plastic('kc%d'%i,c,.35,.4));o.location=T3(x,.14,0);bev(o,.028,5)
        L=word('DFJK'[i],.13,plastic('leg%d'%i,'#4a4258' if c=='#ffffff' else '#fff4fa',.5,0),0,0,0,.001);L.location=T3(x,.315,.0);L.rotation_euler=(0,0,0)
    lcd=box(.0001,.0001,.0001,al,0,0,0,0)
    for o in set(bpy.data.objects)-b: o.parent=e
    wd=wood('st','#5a3a22','#8a5e3a','#b98a5a','X',1,.4,.3)
    for x in(-.62,.62): prism([(-.5,0),(.42,0),(.42,.08),(-.02,.12),(-.1,.62),(-.3,.86),(-.4,.8),(-.22,.55),(-.2,.12),(-.5,.08)],.09,wd,0,0,0,.015).location=T3(x,0,0)
    for o in [q for q in bpy.context.scene.objects if q.name.startswith('pr')]: o.rotation_euler=(0,0,-PI/2)
    box(1.24,.08,.1,wd,0,.16,-.2,.015);tube([(.7,.98,-.2),(.95,.8,-.4),(.9,.3,-.5),(.75,.02,-.45),(.3,.02,-.7)],.022,dk)
def guitar():
    e=link(bpy.data.objects.new('e',None));e.location=T3(0,.16,.12);e.rotation_euler=(-.2,-.05,.25);b=set(bpy.data.objects);n=80;P=[]
    def bz(a,b_,c,d,t): return tuple((1-t)**3*a[k]+3*(1-t)**2*t*b_[k]+3*(1-t)*t*t*c[k]+t**3*d[k] for k in(0,1))
    for q in(((0,0),(.62,0),(.72,.62),(.38,.86)),((.38,.86),(.27,.95),(.36,1.03),(.4,1.14)),((.4,1.14),(.46,1.4),(.24,1.46),(0,1.42))): P+=[bz(*q,i/20) for i in range(20)]
    P+=[(-x,y) for x,y in P[::-1][:-1]];top=N('spr').set(Roughness=.16,Coat_Weight=1);v=top.coord('Object',(9,1,.5));gd=top.n('TexGradient',gradient_type='SPHERICAL');mp=top.coord('Object',(1.05,1,.78));ad=top.n('VectorMath',operation='ADD');ad.inputs[1].default_value=(0,0,-.52);top.l(mp,ad.inputs[0]);top.l(ad.outputs[0],gd.inputs[0]);mx=top.n('Mix',data_type='RGBA',blend_type='MULTIPLY');mx.inputs['Factor'].default_value=.6;top.l(top.ramp(gd.outputs[1],(0,'#3a0f08'),(.22,'#a8431a'),(.5,'#f0a83c'),(1,'#ffcf6b')),mx.inputs['A']);top.l(top.ramp(top.noise(v,5,8),(.3,(.55,.5,.45,1)),(.7,(1,1,1,1))),mx.inputs['B']);top.l(mx.outputs['Result'],top.b.inputs['Base Color'])
    sd=wood('sd','#3a1a0e','#6b3318','#8f4c26','X',1,.2,.9);prism(P,.24,sd,0,0,0,.02);prism([(x*.985,.71+(y-.71)*.985) for x,y in P],.02,top.m,0,0,.125,.006);bi=plastic('bind','#fff2d8',.3,.6);tube([(x*.99,.71+(y-.71)*.99,.128) for x,y in P],.012,bi,True)
    bk=plastic('hole','#0d0705',.9,0);rev([(0,.001),(.165,.001)],bk,(0,.95,.137),48,R9);[ring(r,.006,m,0,.95,.137,R9) for r,m in((.175,bi),(.2,sd),(.215,bi))];dk=wood('eb','#140c0a','#241713','#35241d','Z',1,.35,.3);br=box(.5,.07,.04,dk,0,.4,.15,.012);box(.22,.018,.02,bi,0,.42,.175,.004);[ball(.013,bi,(i-2.5)*.04,.385,.172) for i in range(6)]
    nk=wood('nk','#5a3018','#8a4f28','#b0703c','Z',1,.3,.5);box(.16,1.3,.1,nk,0,1.98,.09,.03);box(.17,1.56,.03,dk,0,1.87,.155,.006);st=metal('st','#dfe3ec',.15)
    for i in range(14): y=2.6-1.5*(1-.944**(i+1))*1.35;box(.17,.01,.012,st,0,y,.172,.002);(i in(2,4,6,8)) and rev([(0,.002),(.014,.002)],bi,(0,y+.04,.171),16,R9)
    prism([(-.09,0),(.09,0),(.13,.12),(.12,.44),(.05,.4),(-.05,.4),(-.12,.44),(-.13,.12)],.07,sd,0,2.63,.07,.012)
    for i in range(6): x=(i-2.5)*.024;tube([(x*1.6,.42,.185),(x,1.6,.19),(x*.95,2.62,.18),((-.07 if i<3 else .07),2.76+(i%3 if i>2 else 2-i%3)*.1,.12)],.0028,st,res=2)
    for s in(-1,1):
        for i in range(3): rod(.018,.018,.03,st,s*.075,2.76+i*.1,.115,R9);box(.05,.045,.025,bi,s*.18,2.76+i*.1,.07,.01);tube([(s*.12,2.76+i*.1,.07),(s*.16,2.76+i*.1,.07)],.007,st)
    for o in set(bpy.data.objects)-b: o.parent=e
    ir=metal('sir','#23212a',.35);[tube([(s*.05,1.0,-.28),(s*.34,.03,-.1),(s*.36,.03,.42)],.022,ir) for s in(-1,1)];tube([(0,1.0,-.28),(0,.03,-.62)],.022,ir);tube([(-.35,.1,.3),(.35,.1,.3)],.024,ir);[tube([(s*.35,.1,.3),(s*.35,.2,.46)],.024,fabric('foam','#2b2833')) for s in(-1,1)]
def popcorn():
    rd=plastic('pr','#d4202f',.2,1);br=metal('pb','#e0b04a',.18);wh=plastic('pw','#fff6e6',.25,.8);box(1.1,.74,.84,rd,0,.78,0,.03)
    for i in range(7): box(.075,.6,.01,wh,(i-3)*.15,.78,.422,.004)
    box(1.18,.05,.92,br,0,1.17,0,.012);box(1.18,.05,.92,br,0,.42,0,.012)
    for s in(-1,1):
        ring(.29,.026,br,s*.46,.3,.5,R9);ring(.29,.02,plastic('ty','#1b181f',.7,.1),s*.46,.3,.5,R9);[tube([(s*.46,.3,.5),(s*.46+.28*math.cos(k*PI/6),.3+.28*math.sin(k*PI/6),.5)],.011,br) for k in range(12)];rev([(0,.05),(.04,.04),(.055,0)],br,(s*.46,.3,.5),24,R9)
    pc=N('pc').set(Roughness=.8,Subsurface_Weight=.25);pc.l(pc.ramp(pc.noise(pc.coord('Generated'),2,3),(.35,'#f2b63e'),(.5,'#ffeeb8'),(.8,'#fffaf0')),pc.b.inputs['Base Color']);pc.bump(pc.noise(pc.coord(),40,3),.01,.6);ks=[]
    for q in range(4):
        v=[];f=[];
        for a in range(6): c=V((random.gauss(0,.034),random.gauss(0,.034),random.gauss(0,.03)));r=random.uniform(.028,.046);b=len(v);n=10;v+=[c+V((r*math.sin(PI*i/n)*math.cos(2*PI*j/n),r*math.sin(PI*i/n)*math.sin(2*PI*j/n),r*math.cos(PI*i/n))) for i in range(n+1) for j in range(n)];f+=[(b+i*n+j,b+(i+1)*n+j,b+(i+1)*n+(j+1)%n,b+i*n+(j+1)%n) for i in range(n) for j in range(n)]
        o=mesh('k',v,f,pc.m,True);ks.append(o.data);bpy.data.objects.remove(o)
    for i in range(900):
        x,z=random.uniform(-.47,.47),random.uniform(-.34,.36);h=.48*math.exp(-(x*x*3+z*z*2))*random.random()**.35;o=link(bpy.data.objects.new('kk',ks[i%4]));o.location=T3(x,1.22+h,z);o.rotation_euler=[random.random()*6 for _ in range(3)]
    [box(.045,1.05,.045,br,a*.54,1.7,b*.41,.008) for a in(-1,1) for b in(-1,1)];g=glassy('pg',.05);box(1.04,1.0,.006,g,0,1.7,.42,0);[box(.006,1.0,.78,g,a*.54,1.7,0,0) for a in(-1,1)];box(1.06,1.0,.01,N('bk').set(Base_Color=srgb('#ffe7b0'),Roughness=.6).m,0,1.7,-.41,0)
    rev([(0,0),(.17,0),(.2,.05),(.2,.24),(.16,.26),(0,.26)],br,(.12,1.86,0),48);tube([(.12,2.1,0),(.12,2.25,0)],.012,br);box(1.2,.08,.94,rd,0,2.24,0,.02);P=[(-.62,0),(.62,0),(.5,.14),(.34,.34),(.16,.4),(-.16,.4),(-.34,.34),(-.5,.14)];prism(P,.86,rd,0,2.27,0,.03);tube([(x*.98,2.27+y,.44) for x,y in P],.02,br,True);word('POPCORN',.2,wh,0,2.41,.45,.012);area((0,2.15,.1),(0,1.2,0),.8,.5,16,'#ffd98a')
def turntable():
    e=link(bpy.data.objects.new('e',None));e.location=T3(0,1.05,.0);e.rotation_euler=(.42,0,0);b=set(bpy.data.objects);bd=plastic('dj','#1f1b27',.35,.6);al=metal('djm','#c8ccd6',.25);box(1.85,.14,.98,bd,0,0,0,.03);box(.5,.02,.94,plastic('mx','#2d2838',.4,.4),0,.08,0,.01);vn=N('vin').set(Base_Color=srgb('#0c0b0f'),Roughness=.28,Coat_Weight=.4);ln=vn.n('VectorMath',operation='LENGTH');vn.l(vn.coord(),ln.inputs[0]);w=vn.n('Math',operation='SINE');m_=vn.n('Math',operation='MULTIPLY');m_.inputs[1].default_value=900;vn.l(ln.outputs['Value'],m_.inputs[0]);vn.l(m_.outputs[0],w.inputs[0]);vn.bump(w.outputs[0],.002,.6)
    for i,x in enumerate((-.6,.6)):
        rev([(0,0),(.34,0),(.36,.015),(.36,.05),(.345,.06),(0,.06)],al,(x,.07,.0),96);rev([(0,.075),(.325,.075),(.33,.07),(.33,.062)],vn.m,(x,.07,0),96);rev([(0,.079),(.115,.079),(.12,.076)],plastic('lb%d'%i,('#ff5fa8','#5aa9ff')[i],.4,.4),(x,.07,0),64);box(.03,.003,.09,plastic('mk','#fff'*2 if 0 else '#ffffff',.4,0),x+.02,.151,.06,0);rev([(0,.1),(.01,.1),(.012,.08)],al,(x,.07,0),16);s=1;tube([(x+.27,.17,-.36),(x+.3,.18,-.1),(x+.24,.17,.12),(x+.17,.155,.2)],.012,al);rod(.05,.055,.1,al,x+.27,.12,-.36);box(.05,.03,.09,bd,x+.17,.155,.21,.008)
        box(.03,.012,.36,bd,x-.27*0+(.0)-(.4 if 0 else 0)+(-.0),.0,.0,0)
    for r in range(3):
        for c in range(4): rod(.022,.026,.035,al,-.16+c*.107,.105,-.36+r*.12)
    for c,h in zip(range(4),(-.02,.06,.0,.1)): x=-.16+c*.107;box(.014,.004,.3,bd,x,.092,.17,0);box(.05,.035,.03,plastic('fd%d'%c,POP[c],.3,.6),x,.11,.17+h,.006)
    for i in range(10): box(.03,.004,.016,glow('vu%d'%i,('#4fe08a' if i<6 else '#ffd23f' if i<8 else '#ff4b5c'),5),0,.092,-.02-i*.001+(.0),0) if 0 else None
    for o in set(bpy.data.objects)-b: o.parent=e
    ft=plastic('fr','#28232f',.4,.5);box(1.8,.78,.5,ft,0,.46,-.08,.03);[box(.05,.8,.54,al,s*.9,.46,-.08,.01) for s in(-1,1)];[box(.05,.8,.02,al,s*.3,.46,.175,.004) for s in(-1,1)]
    for i in range(12): box(.1,.045,.02,glow('l%d'%i,POP[i%6],5),(i-5.5)*.14,.78,.18,.008)
    word('HANABI',.24,glow('hw','#ff8fc4',3.5),0,.44,.18,.008)
def vending():
    rd=plastic('vr','#d92c44',.2,1);wh=plastic('vw','#f6f3f5',.3,.6);dk=plastic('vd','#17141b',.4,.4);al=metal('va','#c9cdd6',.25);box(1.42,2.95,1.0,rd,0,1.55,0,.06);[box(.14,.08,.14,dk,a*.55,.04,b*.35,.01) for a in(-1,1) for b in(-1,1)];bx=(1.2,1.55);box(bx[0]+.1,bx[1]+.1,.04,al,0,2.02,.5,.02);
    ins=N('ins').set(Base_Color=srgb('#ffffff'),Emission_Color=srgb('#d6ecff'),Emission_Strength=1.6).m;box(bx[0],bx[1],.01,ins,0,2.02,.525,0)
    def can(x,y,z,c,k):
        m=plastic('cn%d'%k,c,.18,.9)
        if k%3==2: rev([(0,0),(.06,0),(.068,.01),(.068,.2),(.05,.25),(.026,.29),(.026,.32),(0,.32)],m,(x,y,z),32);rev([(.03,.315),(.03,.35),(0,.35)],wh,(x,y,z),20);rev([(.0695,.06),(.0695,.15)],wh,(x,y,z),32)
        else: rev([(0,0),(.05,0),(.066,.02),(.066,.27),(.055,.295),(.052,.3)],m,(x,y,z),32);rev([(0,.292),(.05,.292),(.054,.3),(.05,.305)],al,(x,y,z),32);rev([(.0672,.09),(.0672,.19)],wh if k%2 else al,(x,y,z),32)
    k=0
    for r in range(3):
        y=1.34+r*.49;box(bx[0],.03,.2,al,0,y-.02,.6,.006)
        for i in range(6): can((i-2.5)*.19,y,.6,(POP+['#2f6bff','#ffffff'])[(i*3+r*2)%7],k);box(.1,.045,.015,glow('bt%d'%k,'#7dffb8' if (i+r)%4 else '#ff5a5a',3),(i-2.5)*.19,y-.075,.7,.008);k+=1
        box(bx[0],.1,.015,wh,0,y-.075,.69,.004)
    [box(.035,bx[1],.24,rd,s*(bx[0]/2+.01),2.02,.6,.01) for s in(-1,1)];[box(bx[0]+.05,.035,.24,rd,0,2.02+s*(bx[1]/2+.01),.6,.01) for s in(-1,1)]
    box(.92,.34,.05,al,-.12,.55,.5,.02);box(.84,.26,.05,dk,-.12,.55,.51,.015);box(.8,.2,.02,plastic('flap','#2a2631',.15,1),-.12,.57,.54,.01,rx=.15);box(.2,.36,.03,al,.52,.95,.505,.015);box(.03,.1,.03,dk,.52,1.03,.515,.004);rod(.035,.035,.03,al,.52,.88,.525,R9);word('DRINKS',.17,wh,-.14,.95,.505,.01);word('\u2744' if 0 else 'COLD',.1,wh,-.14,.8,.505,.006)
    area((0,2.0,1.2),(0,0,2),1,1.4,10,'#d6ecff')
def fishtank():
    wd=wood('cb','#2e1c14','#4d3224','#6e4b37','X',1,.35,.4);box(1.6,.96,.8,wd,0,.5,0,.02);br=metal('kn','#d6a94e',.22)
    for x in(-.39,.39): box(.74,.82,.03,wood('cd%s'%x,'#38231a','#5a3b2b','#7a5540','Z',1,.35,.4),x,.5,.405,.012);[box(.58,.03,.012,wd,x,.5+s*.33,.424,.004) for s in(-1,1)];[box(.03,.66,.012,wd,x+s*.29,.5,.424,.004) for s in(-1,1)];ball(.026,br,x*.18,.52,.44)
    def bg(x,y): return grad(y,(0,'#0a3f7a'),(.6,'#1784c4'),(1,'#7fdcf5'))
    pic('bg',bg,1.5,1.04,0,1.52,-.33,1.3);sd=N('snd').set(Roughness=1);sd.l(sd.ramp(sd.noise(sd.coord(),60,3),(.35,'#c79a62'),(.65,'#f5e0b4')),sd.b.inputs['Base Color']);n=30;mesh('sd',[T3(-.76+1.52*i/n,1.06+.035*math.sin(i*.6)+.03*math.sin(j*.5+i*.2)-(.0 if j else .0),.34-.68*j/n) for j in range(n+1) for i in range(n+1)],[(j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i) for j in range(n) for i in range(n)],sd.m,True);box(1.52,.06,.68,sd.m,0,1.02,0,0)
    kp=leafmat('kp','#1f8a4a','#5fd07a');kr=leafmat('kr','#c23a6a','#ff8fb0');[leaf(kp if i%3 else kr,random.uniform(.35,.75),.028,(random.choice((-1,1))*random.uniform(.25,.7),1.05,random.uniform(-.28,-.05)),random.random()*6.28,1.5,random.uniform(-.4,.4)) for i in range(34)]
    rk=N('rk').set(Roughness=.85);rk.l(rk.ramp(rk.noise(rk.coord(),6,8),(.3,'#4a5563'),(.7,'#8f9caa')),rk.b.inputs['Base Color']);rk.bump(rk.noise(rk.coord(),9,8),.06,.8);[ball(r,rk.m,x,1.08,z,.7,20) for x,z,r in((.02,-.08,.17),(.22,-.02,.1),(-.18,.02,.09))]
    g=glassy('tg',.06);box(1.56,1.04,.006,g,0,1.52,.385,0);[box(.006,1.04,.77,g,s*.78,1.52,0,0) for s in(-1,1)];w=glassy('wt',.25,'#d8f4ff');box(1.54,.004,.74,w,0,1.95,0,0);fr=plastic('tf','#1d1a22',.35,.5);[box(1.6,.05,.03,fr,0,y,.39,.008) for y in(1.0,2.05)];[box(.03,1.05,.03,fr,s*.785,1.52,.39,.006) for s in(-1,1)];box(1.62,.12,.82,fr,0,2.12,0,.03);area((0,2.02,.05),(0,1,0),1.3,.5,24,'#dff6ff')
def rocket():
    wh=plastic('rk','#f5f2f4',.18,1);rd=plastic('rr','#ee2f45',.18,1);al=metal('rm','#bfc4d0',.25);dk=plastic('rd','#3a3442',.4,.5);y0=.42
    P=[(0,.0),(.28,0),(.36,.18),(.43,.5),(.455,.85),(.42,1.2),(.33,1.52)];rev(P,wh,(0,y0,0),96);rev([(.332,1.52),(.24,1.74),(.12,1.94),(.03,2.05),(0,2.06)],rd,(0,y0,0),96);[rev([(r-.002,y-.02),(r+.012,y-.015),(r+.012,y+.015),(r-.002,y+.02)],al,(0,y0,0),96) for r,y in((.334,1.52),(.4,.36))];tube([(0,y0+2.04,0),(0,y0+2.24,0)],.01,al);ball(.025,rd,0,y0+2.25,0)
    ring(.17,.036,rd,0,y0+1.02,.43,R9);rev([(0,.03),(.08,.025),(.14,.008),(.17,0)],N('win').set(Base_Color=srgb('#2f9be0'),Roughness=.03,Coat_Weight=1,Emission_Color=srgb('#2f8fe0'),Emission_Strength=.6).m,(0,y0+1.02,.435),48,R9);[rev([(0,.012),(.014,.01),(.018,0)],al,(.17*math.cos(a),y0+1.02+.17*math.sin(a),.47),10,R9) for a in [i*PI/4 for i in range(8)]];ring(.08,.02,al,0,y0+.62,.445,R9)
    for i in range(4): q=prism([(.36,.62),(.62,.38),(.78,-.05),(.8,-.4),(.72,-.4),(.55,-.12),(.3,.05)],.07,rd,0,y0+.05,0,.02);q.rotation_euler=(0,0,i*PI/2+PI/4+.22)
    rev([(.18,.0),(.25,-.16),(.22,-.16),(.15,0)],dk,(0,y0,0),64);fl=N('flm').set(Base_Color=(0,0,0,1));z=fl.n('SeparateXYZ');fl.l(fl.coord('Generated'),z.inputs[0]);fl.l(fl.ramp(z.outputs[2],(0,'#ff4a08'),(.5,'#ff9d2e'),(1,'#fff2c0')),fl.b.inputs['Emission Color']);fl.b.inputs['Emission Strength'].default_value=7;rev([(0,-.36),(.06,-.3),(.15,-.16),(.13,-.06),(0,-.04)],fl.m,(0,y0,0),40);area((0,.1,.3),(0,0,.6),.3,.3,6,'#ff8a2e')
    rev([(0,0),(.72,0),(.74,.02),(.7,.07),(.6,.08),(0,.08)],dk,(0,-.0,0),80);sm=N('smk').set(Base_Color=srgb('#ffffff'),Roughness=1,Subsurface_Weight=.4,Subsurface_Radius=(.2,.2,.2)).m;[ball(random.uniform(.09,.17),sm,math.cos(i*2.4)*random.uniform(.25,.55),.13,math.sin(i*2.4)*random.uniform(.2,.5),.8,20) for i in range(16)]
def piano():
    bk=N('pbk').set(Base_Color=srgb('#0b090c'),Roughness=.06,Coat_Weight=1).m;wh=plastic('iv','#fffaf0',.2,.8);gd=metal('pg','#d9ae52',.18);box(1.8,1.8,.5,bk,0,.94,-.25,.02);box(1.88,.06,.6,bk,0,1.87,-.22,.018);box(1.8,.12,.5,bk,0,.78,.2,.02);[box(.1,.3,.5,bk,s*.87,.95,.2,.03) for s in(-1,1)];[rev([(0,0),(.05,0),(.06,.05),(.045,.1),(.07,.55),(.05,.62),(.07,.72),(0,.72)],bk,(s*.82,0,.38),32) for s in(-1,1)];box(1.84,.12,.66,bk,0,.06,-.18,.015)
    for i in range(21): box(.0775,.05,.36,wh,(i-10)*.0785,.87,.26,.008)
    for i in range(20):
        if i%7 not in(2,6): box(.042,.055,.22,bk,(i-9.5)*.0785,.915,.18,.008)
    box(1.66,.012,.03,fabric('felt','#b3122b'),0,.9,.07,.002);box(1.66,.42,.03,bk,0,1.12,.04,.01,rx=-.18);word('Hanabi',.085,gd,0,1.0,.075,.002,-.18);box(.95,.03,.1,bk,0,1.3,.09,.008)
    def sh(x,y):
        o=np.ones(x.shape+(3,),np.float32)*C('#fffaf0')
        for r in range(4):
            for l in range(5): o[abs(y-(.86-r*.22-l*.022))<.0028]=.45
            for q in range(9): cx=.12+q*.092;cy=.86-r*.22-.02*((q*5+r*3)%6);o[((x-cx)/.02)**2+((y-cy)/.013)**2<1]=.1;o[(abs(x-cx-.017)<.0025)&(y>cy)&(y<cy+.075)]=.1
        o[(x<.03)|(x>.97)]=.97;return o
    for s in(-1,1): q=pic('sh%d'%s,sh,.4,.52,s*.205,1.58,.085,0,.8,384,-.12)
    for i in range(3): box(.045,.03,.16,gd,(i-1)*.11,.1,.2,.01)
    [tube([(s*.8,1.9,-.2),(s*.8,1.98,-.2)],.03,gd) for s in()];vs=plastic('vs','#e8f1fb',.2,.9);rev([(0,0),(.07,0),(.1,.09),(.06,.2),(.075,.25),(.06,.25)],vs,(-.62,1.9,-.22),40);rs=N('ros').set(Base_Color=srgb('#ff5f86'),Roughness=.6).m;lf=leafmat('rlf','#2f7a42','#5fae5a')
    for i in range(5): a=i*2.5;x,y,z=-.62+.1*math.cos(a),2.32+.05*(i%2),-.22+.09*math.sin(a);tube([(-.62,2.1,-.22),(x,y,z)],.007,lf);[leaf(rs,.075,.035,(x,y-.01,z),k*2.4,1.3-k*.09,1.2) for k in range(12)];leaf(lf,.16,.035,(-.62,2.2,-.22),a+.5,.5,1)
def heart(): # for people who support the site: a heart under a glass dome on a little table
    wd=wood('hw','#5a3322','#8a5638','#b98058','X',1.2,.3,.5);gd=metal('hg','#e0b45a',.18)
    rev([(0,1.0),(.56,1.0),(.6,1.02),(.6,1.07),(.56,1.1),(0,1.1)],wd,(0,0,0),96);ring(.6,.014,gd,0,1.045,0,n=96);rev([(0,.0),(.36,0),(.38,.03),(.14,.09),(.07,.2),(.055,.5),(.09,.62),(.06,.74),(.09,.92),(.2,1.0),(0,1.0)],wd,(0,0,0),72)
    rev([(0,1.1),(.42,1.1),(.44,1.12),(.44,1.17),(.41,1.2),(0,1.2)],wood('hb','#2e1a14','#4d2e22','#6e4735','X',1.2,.25,.7),(0,0,0),96);ring(.425,.012,gd,0,1.2,0,n=96)
    P=[];n=64
    for i in range(n): t=2*PI*i/n;P.append((16*math.sin(t)**3/17,(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t)+2.5)/17))
    v=[];L=14
    for l in range(L+1): a=PI*l/L;q=math.sin(a)**.62;v+=[(x*.27*q,-math.cos(a)*.13,y*.27*q) for x,y in P]
    m=N('hrt').set(Base_Color=srgb('#ff3f86'),Roughness=.08,Coat_Weight=1,Emission_Color=srgb('#ff2f7c'),Emission_Strength=.55).m;o=mesh('h',v,[(l*n+i,l*n+(i+1)%n,(l+1)*n+(i+1)%n,(l+1)*n+i) for l in range(L) for i in range(n)],m,True);o.location=T3(0,1.68,0);o.rotation_euler=(0,0,.12);tube([(0,1.2,0),(0,1.42,0)],.012,gd)
    fl=N('gl').set(Base_Color=srgb('#ffd98a'),Metallic=.8,Roughness=.2,Emission_Color=srgb('#ffc864'),Emission_Strength=.6).m;rs=random.Random(3)
    for i in range(46): a=rs.random()*6.28;r=.36*math.sqrt(rs.random());ball(rs.uniform(.008,.017),fl,r*math.cos(a),1.205+(rs.random()**2.2)*.5*(r>.2),r*math.sin(a),1,8)
    g=glassy('dome',.09);rev([(.39,1.2),(.39,1.78)]+[(.39*math.cos(a),1.78+.39*math.sin(a)) for a in [i*PI/40 for i in range(1,20)]]+[(0,2.17)],g,(0,0,0),96);ball(.035,gd,0,2.2,0);area((0,1.35,.25),(0,1.7,0),.3,.3,3,'#ff7ab0')
# ---- wall: around (0,0), the wall is behind
def clock():
    rm=plastic('cr','#ff7db5',.18,1);rev([(0,-.02),(.72,-.02),(.76,.02),(.76,.1),(.72,.15),(.64,.13),(.62,.07),(0,.07)],rm,(0,0,0),128,R9);rev([(0,.075),(.622,.075)],N('face').set(Base_Color=srgb('#fffaf4'),Roughness=.6).m,(0,0,0),96,R9);dk=plastic('ck','#2a2430',.4,.3);ring(.655,.014,metal('cg','#e6bf6a',.15),0,0,.135,R9,128)
    for i in range(60):
        a=i/60*2*PI
        if i%5: rev([(0,.004),(.006,.004)],dk,(.575*math.sin(a),.575*math.cos(a),.076),8,R9)
        else: word(str(i//5 or 12),.13,dk,.5*math.sin(a),.5*math.cos(a),.08,.002)
def darts():
    dk=plastic('dk','#17141a',.7,.1);rev([(0,-.02),(.78,-.02),(.8,0),(.8,.07),(.77,.09),(.62,.09)],dk,(0,0,0),128,R9)
    def f(x,y):
        dx,dy=(x-.5)*1.6,(y-.5)*1.6;r=np.hypot(dx,dy);a=(np.arctan2(dx,dy)/(2*PI)*20+.5)%20;i=a.astype(int)%2==0;A=np.where(i[...,None],C('#17131a'),C('#f1e3c4'));B=np.where(i[...,None],C('#cf2a38'),C('#1a8a4c'));o=np.ones(x.shape+(3,))*C('#17131a');o=np.where((r<.6)[...,None],A,o)
        for q0,q1 in((.565,.6),(.34,.372)): o=np.where(((r>q0)&(r<q1))[...,None],B,o)
        o=np.where((r<.06)[...,None],C('#1a8a4c'),o);o=np.where((r<.028)[...,None],C('#cf2a38'),o);n=np.random.random(x.shape)*.12;return np.clip(o*(1-n[...,None]),0,1)
    im=image('dbt',1200,1200,f);k=N('db').set(Roughness=.95);t=k.n('TexImage');t.image=im;k.l(k.coord('Generated'),t.inputs[0]);k.l(t.outputs[0],k.b.inputs['Base Color']);q=quad(1.6,1.6,k.m,0,0,.0);bpy.data.objects.remove(q);v=[(0,0,0)]+[(.62*math.cos(i*PI/48),0,.62*math.sin(i*PI/48)) for i in range(96)];o=mesh('d',v,[(0,1+(i+1)%96,1+i)[::-1] for i in range(96)],k.m);u=o.data.uv_layers.new()
    for li in o.data.loops: c=v[li.vertex_index];u.data[li.index].uv=(c[0]/1.6+.5,c[2]/1.6+.5)
    k.t.links.remove(t.inputs[0].links[0]);o.location=T3(0,0,.092);w=metal('wr','#c9cdd6',.25);[ring(r,.004,w,0,0,.095,R9,96) for r in(.028,.06,.34,.372,.565,.6)];[tube([(.06*math.sin(a),.06*math.cos(a),.096),(.6*math.sin(a),.6*math.cos(a),.096)],.003,w,res=1) for a in [(i+.5)*PI/10 for i in range(20)]]
    for i,n in enumerate((20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5)): word(str(n),.09,w,.69*math.sin(i*PI/10),.69*math.cos(i*PI/10),.092,.002)
    for x,y,c in((.02,.03,'#3f9bff'),(.2,.3,'#ffc21c'),(-.3,-.14,'#ff4f9d')):
        d=V((.16,-1,.12)).normalized();q=d.to_track_quat('Z','Y').to_euler();fl=plastic('ft'+c,c,.3,.6);b=T3(x,y,.09)
        for m,p in((w,[(0,0),(.004,.02),(.006,.09)]),(metal('brl','#8f95a3',.3),[(.006,.09),(.019,.11),(.021,.2),(.017,.27)]),(dk,[(.017,.27),(.01,.3),(.009,.4),(0,.4)])): o=rev(p,m,(0,0,0),20);o.location=b;o.rotation_euler=q
        for k_ in range(4): o=mesh('fl',[(0,0,.36),(.02,0,.35),(.085,0,.42),(.085,0,.53),(0,0,.49)],[(0,1,2,3,4)],fl);o.modifiers.new('s','SOLIDIFY').thickness=.004;o.location=b;o.rotation_euler=(q.to_matrix()@Euler((0,0,k_*PI/2+.6)).to_matrix()).to_euler()
def _neon(paths,sup=()): # paths: (points, radius, colour, closed)
    k=plastic('nk','#d8d4dc',.3,.4)
    for p,r,c,cy in paths: tube(p,r,glow('ne'+c,c,1.0),cy)
    for x,y in sup: tube([(x,y,0),(x,y,.1)],.012,k)
def neonstar():
    def P(R,r): 
        q=[V((math.cos(i*PI/5+PI/2)*(R if i%2==0 else r),math.sin(i*PI/5+PI/2)*(R if i%2==0 else r))) for i in range(10)];o=[]
        for i in range(10): a,b=q[i],q[(i+1)%10];o+=[(*a.lerp(b,t),.1) for t in(.1,.5,.9)]
        return o
    _neon([(P(.8,.39),.032,'#ff9a10',True),(P(.5,.245),.026,'#ff2f86',True)],[(math.cos(i*PI/5*2+PI/2)*.76,math.sin(i*PI/5*2+PI/2)*.76) for i in range(5)])
def neonnote():
    p=[]
    for x,y in((-.42,-.55),(.4,-.45)): p.append(([(x+.23*math.cos(a)*math.cos(.35)-.16*math.sin(a)*math.sin(.35),y+.23*math.cos(a)*math.sin(.35)+.16*math.sin(a)*math.cos(.35),.1) for a in [i*PI/8 for i in range(16)]],.03,'#ff2f86',True))
    p+=[([(-.19,-.5,.1),(-.19,.5,.1),(-.19,.54,.1),(-.14,.56,.1),(.58,.71,.1),(.62,.71,.1),(.63,.66,.1),(.63,-.38,.1)],.03,'#18bfff',False),([(-.19,.28,.1),(.63,.44,.1)],.026,'#18bfff',False)];_neon(p,[(-.19,.0),(.63,.1),(.2,.64)])
def neonrainbow():
    _neon([([(math.cos(a)*r,math.sin(a)*r-.35,.1) for a in [i*PI/24 for i in range(25)]],.03,c,False) for r,c in((.95,'#ff2f55'),(.82,'#ff8a10'),(.69,'#ffd21c'),(.56,'#25d870'),(.43,'#2f8dff'))],[(math.cos(a)*.95,math.sin(a)*.95-.35) for a in(.5,1.57,2.64)])
    c=N('cl').set(Base_Color=srgb('#ffffff'),Roughness=.6,Emission_Color=srgb('#ffe9f4'),Emission_Strength=.45).m;[ball(r,c,s*.7+x,-.42+y,.1,1,28,1,.7) for s in(-1,1) for x,y,r in((0,.03,.2),(.2,-.04,.15),(-.2,-.04,.15),(.08,-.09,.13),(-.1,-.09,.13))]
def neonname():
    f=bpy.data.fonts.load('C:/Windows/Fonts/segoesc.ttf') if os.path.exists('C:/Windows/Fonts/segoesc.ttf') else None;c=bpy.data.curves.new('w','FONT');c.body='Hanabi';c.size=.78;c.align_x='CENTER';c.align_y='CENTER'
    if f: c.font=f
    c.fill_mode='NONE';c.bevel_depth=.014;c.bevel_resolution=4;c.materials.append(glow('nn','#ff3f92',1.0));o=link(bpy.data.objects.new('w',c));o.location=T3(0,.06,.1);o.rotation_euler=(PI/2,0,0)
    _neon([([(-.85+1.7*t,-.46+.08*math.sin(t*PI),.1) for t in(0,.25,.5,.75,1)],.026,'#18bfff',False)],[(-.8,-.44),(.8,-.44),(0,-.38)]);pass
def poster():
    gd=metal('fg','#d9ae52',.24);W_,H_=1.44,1.26
    for s in(-1,1): 
        for d,w,z in((.05,.1,.05),(.015,.03,.085),(.09,.03,.07)): box(W_+2*d+w,w,.09 if w>.05 else .05,gd,0,s*(H_/2+d),z,.012);box(w,H_+2*d+w,.09 if w>.05 else .05,gd,s*(W_/2+d),0,z,.012)
    k=N('mt').set(Base_Color=srgb('#5a4152'),Roughness=.8).m;box(W_,H_,.02,k,0,0,.03,0)
    for a in(-1,1):
        for b in(-1,1): ball(.075,gd,a*(W_/2+.05),b*(H_/2+.05),.1,1,20,1,.5)
def records():
    vn=N('vin').set(Base_Color=srgb('#0b0a0e'),Roughness=.4,Coat_Weight=.15);ln=vn.n('VectorMath',operation='LENGTH');vn.l(vn.coord(),ln.inputs[0]);a=vn.n('Math',operation='MULTIPLY');a.inputs[1].default_value=700;w=vn.n('Math',operation='SINE');vn.l(ln.outputs['Value'],a.inputs[0]);vn.l(a.outputs[0],w.inputs[0]);vn.bump(w.outputs[0],.003,.7)
    for i,(x,y,r) in enumerate(((-.42,.38,.46),(.46,.1,.42),(-.3,-.55,.4))):
        z=.02+i*.035;rev([(0,.012),(r*.97,.012),(r,.006),(r,-.006),(0,-.012)],vn.m,(x,y,z),128,R9);rev([(0,.017),(r*.36,.017),(r*.365,.012)],plastic('rl%d'%i,('#ff5fa8','#ffb13b','#5aa9ff')[i],.45,.3),(x,y,z),64,R9);wh=plastic('rw','#ffffff',.5,.1);word(('HANABI','osu!','LOVE')[i],.055,wh,x,y+r*.17,z+.018,.001);ring(r*.27,.003,wh,x,y,z+.018,R9);rev([(0,.022),(.014,.022),(.016,.017)],metal('pin','#d5d8de',.2),(x,y,z),16,R9)
def _eq(on):
    if not on: box(1.8,1.35,.1,plastic('eq','#16121c',.3,.7),0,0,.04,.05);box(1.68,1.22,.02,plastic('eqs','#0b090f',.12,1),0,0,.09,.03);[rev([(0,.012),(.014,.01),(.017,0)],metal('esc','#d5d8de',.2),(a*.85,b*.63,.09),12,R9) for a in(-1,1) for b in(-1,1)]
    import colorsys
    for i in range(9):
        for j in range(12): c=colorsys.hsv_to_rgb((.93-i*.055)%1,.85,1);h='#%02x%02x%02x'%tuple(int(q*255) for q in c);box(.125,.07,.02,glow('e%d%d'%(i,j),h,1.0) if on else plastic('eo%d'%i,'#2a2433',.4,.3) if j==0 else bpy.data.materials['eo%d'%i],(i-4)*.175,-.5+j*.092,.105,.012)
def equalizer(): _eq(False)
def equalizer_on(): _eq(True)
def moon():
    wd=wood('mw','#3d2413','#66412a','#8a5c3c','X',2,.35,.4);rev([(.78,0),(.78,.13),(.82,.17),(.92,.17),(.96,.12),(.96,0)],wd,(0,0,0),128,R9)
    def f(x,y):
        o=grad(y,(0,'#3a3f8f'),(.5,'#1a1f5a'),(1,'#0c0f33'));rs=np.random.RandomState(3)
        for q in range(140): i,j=int(rs.rand()*(x.shape[0]-2)),int(rs.rand()*(x.shape[1]-2));o[i:i+2,j:j+2]=.6+.4*rs.rand()
        d=np.hypot(x-.6,y-.6);o+=np.exp(-np.maximum(0,d-.2)*11)[...,None]*C('#ffdf9a')*.45;n=.88+.1*np.sin(x*38+np.sin(y*31)*2)*np.sin(y*33+np.cos(x*27)*2)
        for cx,cy,r in((.53,.65,.045),(.66,.55,.06),(.62,.7,.03),(.52,.53,.03),(.7,.66,.025)): n=n-.13*np.clip((r-np.hypot(x-cx,y-cy))/r*2,0,1)
        o=np.where((d<.2)[...,None],C('#fff0c4')*n[...,None],o);h=.2+.035*np.sin(x*14)+.02*np.sin(x*37+1);o=np.where((y<h)[...,None],C('#0a0c26'),o);return np.clip(o,0,1)
    im=image('mn',900,900,f);m=lit('mn',im,1.5);v=[(0,0,0)]+[(.8*math.cos(i*PI/48),0,.8*math.sin(i*PI/48)) for i in range(96)];o=mesh('d',v,[(0,1+i,1+(i+1)%96) for i in range(96)],m);u=o.data.uv_layers.new();[setattr(u.data[l.index],'uv',(v[l.vertex_index][0]/1.6+.5,v[l.vertex_index][2]/1.6+.5)) for l in o.data.loops];o.location=T3(0,0,.03);box(.05,1.62,.07,wd,0,0,.08,.01);box(1.62,.05,.07,wd,0,0,.08,.01)
# ---- hung under the ceiling, the whole width, around y 0
def _wire(k0,n,L,dip,r,m): [tube([(k*L+k0+t*L,-dip*(1-(2*t-1)**2),0) for t in [i/10 for i in range(11)]],r,m) for k in range(n)]
def bunting():
    w=fabric('str','#f7efe4');_wire(-10.5,7,3,.5,.012,w);ms=[fabric('bf%d'%i,c,60,.9,.5) for i,c in enumerate(POP)]
    for k in range(7):
        for i in range(6):
            t=(.28+i*.49)/3;x=-10.5+k*3+t*3;y=-.5*(1-(2*t-1)**2);n=8;v=[];
            for a in range(n+1):
                for b in range(n+1): q=b/n*2-1;h=a/n;v.append(T3(x+q*.21*(1-h),y-h*.48,.05*math.sin(q*2+i)*h+.02*math.sin(h*5)))
            mesh('f',v,[(a*(n+1)+b,a*(n+1)+b+1,(a+1)*(n+1)+b+1,(a+1)*(n+1)+b) for a in range(n) for b in range(n)],ms[(i+k)%6],True)
def fairy():
    w=plastic('wr','#2a2430',.5,.2);_wire(-10.5,7,3,.62,.014,w)
    for k in range(7):
        for i in range(8): t=(i+.5)/8;x=-10.5+k*3+t*3;y=-.62*(1-(2*t-1)**2);c=POP[(i+k)%6];rod(.028,.034,.07,w,x,y-.045,0);rev([(0,-.24),(.035,-.225),(.06,-.17),(.055,-.11),(.03,-.075)],glow('fb'+c,c,1.05),(x,y,0),24)
def balloons():
    for i in range(13):
        x=(i-6)*1.35+math.sin(i*5)*.3;y=-.05+math.sin(i*2.3)*.28;z=math.sin(i*3)*.3;m=N('bl%d'%i).set(Base_Color=srgb(POP[i%6]),Roughness=.08,Coat_Weight=1,Subsurface_Weight=.25).m;P=[(.35*math.sin(PI*t/40)*(1-.13*(1-math.cos(PI*(40-t)/40))/2*(1 if t<20 else 0)),-.42*math.cos(PI*t/40)) for t in range(41)];rev(P,m,(x,y,z),64);rev([(0,-.41),(.03,-.42),(.055,-.48),(.03,-.475),(0,-.46)],m,(x,y,z),20);tube([(x,y-.47,z),(x+.05,y-.8,z),(x-.03,y-1.05,z),(x+.02,y-1.3,z)],.005,fabric('rb','#f4eef2'))
def clouds():
    m=N('cd').set(Base_Color=srgb('#ffffff'),Roughness=1,Subsurface_Weight=.5,Subsurface_Radius=(.2,.2,.25),Sheen_Weight=.4);m.bump(m.noise(m.coord(),9,8,.7),.08,.6);w=fabric('cw','#f4eef2')
    for i in range(-3,4):
        X_=i*2.35;y=-.25+(i%2)*.22;k=.85+((i+4)%3)*.15;rs=random.Random(i+9)
        for x,q,r in((0,.1,.36),(.36,0,.27),(-.36,.02,.28),(.62,-.07,.18),(-.62,-.07,.18),(.18,-.08,.24),(-.18,-.08,.24)): ball(r*k,m.m,X_+x*k,y+q*k,rs.uniform(-.1,.1),.92,36)
        [ball(rs.uniform(.07,.14)*k,m.m,X_+rs.uniform(-.62,.62)*k,y+rs.uniform(-.08,.3)*k*(.6),.24*k,.9,20) for _ in range(14)];tube([(X_,y+.3*k,0),(X_,1.4,0)],.006,w)
def _threads(xs,m): [tube([(x,1.2,0),(x,y,0)],.005,m) for x,y in xs]
def stars():
    ms=[N('st%d'%i).set(Base_Color=srgb(c),Roughness=.25,Metallic=.35,Coat_Weight=.8,Emission_Color=srgb(c),Emission_Strength=.25).m for i,c in enumerate(('#ffc21c','#ff7db5','#7fc4ff'))];w=fabric('sw','#f4eef2')
    for i in range(-7,8):
        x=i*1.25;y=.5-(.5+abs((i*37)%5)*.16)-.14;S=star(.2,.5);n=10;v=[(a,0,b) for a,b in S]+[(0,-.075,0),(0,.075,0)];o=mesh('s',v,[(a,(a+1)%n,10) for a in range(n)]+[((a+1)%n,a,11) for a in range(n)],ms[(i+9)%3]);bev(o,.012,3);o.location=T3(x,y,0);o.rotation_euler=(0,.1*(i%3-1),.35*(i%3-1));_threads([(x,y+.19)],w);ball(.022,ms[(i+9)%3],x,y+.32,0)
def cranes():
    w=fabric('kw','#f4eef2')
    for i in range(-6,7):
        x=i*1.45;y=.5-(.45+((i*7+60)%5)*.16)-.1;k=N('kr%d'%i).set(Roughness=.7);c=POP[(i+6)%6];vo=k.n('TexVoronoi');vo.inputs['Scale'].default_value=9;k.l(k.coord(),vo.inputs['Vector']);k.l(k.ramp(vo.outputs['Distance'],(.12,'#ffffff'),(.2,c)),k.b.inputs['Base Color']);v=[V(p)*1.15 for p in((0,-.09,.02),(0,.09,.02),(.17,0,-.03),(-.17,0,-.03),(0,0,-.14),(.0,0,.13),(.42,0,.36),(.36,.0,.33),(.55,0,.27),(-.47,0,.4),(-.08,-.45,.3),(.12,-.42,.27),(-.08,.45,.3),(.12,.42,.27))]
        o=mesh('cr',v,[(4,2,0),(4,0,3),(4,1,2),(4,3,1),(2,6,0),(2,1,6),(6,8,7),(3,0,9),(3,9,1),(5,10,0),(5,11,10),(0,11,2),(0,10,11),(5,1,12),(5,12,13),(1,2,13),(1,13,12),(5,0,2),(5,2,1),(5,3,0),(5,1,3)],k.m);o.modifiers.new('s','SOLIDIFY').thickness=.006;o.location=T3(x,y,0);o.rotation_euler=(0,0,-.55+.5*math.sin(i*2.1));_threads([(x,y+.14)],w)
def lantern():
    dk=plastic('ld','#241614',.4,.4);tube([(-10,.25,0),(-5,.14,0),(0,.1,0),(5,.14,0),(10,.25,0)],.018,dk)
    for i in range(-4,5):
        x=i*2.1+.3;c='#ff4a2a' if i%2 else '#ffc67a';k=N('lt%d'%i).set(Base_Color=srgb(c),Roughness=.85);z=k.n('SeparateXYZ');k.l(k.coord('Generated'),z.inputs[0]);k.l(k.ramp(z.outputs[2],(0,'#d92a14' if i%2 else '#f0a04a'),(.45,'#ff7a4a' if i%2 else '#ffe2a8'),(1,'#c4220f' if i%2 else '#e8923c')),k.b.inputs['Emission Color']);k.b.inputs['Emission Strength'].default_value=.75;P=[]
        for t in range(81): a=PI*(.12+.76*t/80);P.append((.38*math.sin(a)*(1+.022*abs(math.sin(t*PI/8))),-.46-.33*math.cos(a)))
        rev(P,k.m,(x,.12,0),72);[rod(.15,.15,.07,dk,x,.12+q,0) for q in(-.13,-.79)];ring(.07,.008,dk,x,.06,0,R9);tube([(x,-.7,0),(x,-.98,0)],.022,fabric('ts%d'%i,'#d92a2a'));word('祭' if 0 else '',.2,dk,x,-.34,.4) if 0 else None
def disco():
    al=metal('dm','#cfd3da',.2);x,y,z=-.8,-.35,.6;tube([(x,1.4,z),(x,y+.55,z)],.012,al);rod(.09,.11,.08,al,x,y+.55,z);k=N('mir').set(Base_Color=srgb('#eef1ff'),Metallic=1,Roughness=.06);a=k.n('Attribute',attribute_name='rnd');k.l(k.ramp(a.outputs['Fac'],(0,'#8f9ad0'),(.3,'#ffffff'),(.55,'#ff9fd0'),(.7,'#e8f4ff'),(.85,'#8fe0ff'),(1,'#fff0c0')),k.b.inputs['Base Color']);v=[];f=[];col=[];R=.52;nl=26
    for i in range(nl):
        t0,t1=PI*(i+.06)/nl,PI*(i+.94)/nl;m=max(4,int(2*PI*math.sin((t0+t1)/2)*nl/PI))
        for j in range(m):
            p0,p1=2*PI*(j+.05)/m,2*PI*(j+.95)/m;n=len(v);tl=[random.gauss(0,.035) for _ in range(2)];c=random.random()
            for t,p in((t0,p0),(t1,p0),(t1,p1),(t0,p1)): q=R*(1+tl[0]*(t-t0)*3+tl[1]*(p-p0)*.6);v.append((q*math.sin(t)*math.cos(p),q*math.sin(t)*math.sin(p),q*math.cos(t)));col.append((c,c,c,1))
            f.append((n,n+1,n+2,n+3))
    o=mesh('disco',v,f,k.m);at=o.data.color_attributes.new('rnd','FLOAT_COLOR','POINT');at.data.foreach_set('color',[q for c in col for q in c]);o.location=T3(x,y,z);ball(.505,plastic('dc','#2a2833',.5,.2),x,y,z,1,40)
# ---- small loose things the page moves itself
def _fish(c,c2):
    k=N('fs').set(Roughness=.35,Coat_Weight=.6,Subsurface_Weight=.15);x=k.n('SeparateXYZ');k.l(k.coord('Generated'),x.inputs[0]);k.l(k.ramp(x.outputs[0],(0,c2),(.22,c),(.42,c),(.46,'#fffaf0'),(.54,'#fffaf0'),(.58,c),(1,c2)),k.b.inputs['Base Color']);vo=k.n('TexVoronoi');vo.inputs['Scale'].default_value=26;k.l(k.coord(),vo.inputs['Vector']);k.bump(vo.outputs['Distance'],.01,.35)
    ball(.3,k.m,0,0,0,.72,48,1.35,.42);fn=N('fn').set(Base_Color=srgb(c),Roughness=.5,Subsurface_Weight=.4).m
    def fin(P,z=0): prism(P,.02,fn,0,0,z,.006)
    fin([(-.34,0),(-.5,.14),(-.72,.3),(-.64,.08),(-.62,0),(-.64,-.08),(-.72,-.3),(-.5,-.14)]);fin([(-.22,.16),(-.12,.34),(.06,.36),(.2,.17)]);fin([(-.16,-.15),(-.18,-.32),(-.02,-.28),(.08,-.18)]);fin([(.02,-.04),(-.16,-.14),(-.12,.02)],.13);ball(.05,plastic('ew','#ffffff',.1,1),.24,.05,.09);ball(.03,plastic('eb','#101014',.05,1),.255,.05,.125)
def fish0(): _fish('#ff7a14','#c94400')
def fish1(): _fish('#ffd21c','#e08a00')
def fish2(): _fish('#ff4f7d','#b81a4a')
def fish3(): _fish('#4fd0ff','#1a6fd0')
def petal():
    k=N('pt').set(Roughness=.6,Subsurface_Weight=.2);z=k.n('SeparateXYZ');k.l(k.coord('Generated'),z.inputs[0]);k.l(k.ramp(z.outputs[2],(0,'#ff8fb8'),(.5,'#ffd0e0'),(1,'#fff0f5')),k.b.inputs['Base Color']);n=20;v=[]
    for i in range(n+1):
        t=i/n;w=.3*math.sin(PI*min(1,t*.8+.03))**.8
        for j in range(n+1): s=j/n*2-1;v.append((s*w,-.12*s*s-.1*math.sin(t*PI),t*.8-.4-.12*max(0,1-abs(s)*3)*max(0,t-.8)*5))
    mesh('p',v,[(i*(n+1)+j,i*(n+1)+j+1,(i+1)*(n+1)+j+1,(i+1)*(n+1)+j) for i in range(n) for j in range(n)],k.m,True)
def flake():
    m=N('fk').set(Base_Color=srgb('#f4faff'),Roughness=.3,Emission_Color=srgb('#dcecff'),Emission_Strength=.5).m
    for i in range(6):
        a=i*PI/3;c,s=math.cos(a),math.sin(a);tube([(0,0,0),(.4*c,.4*s,0)],.022,m)
        for r,l in((.17,.1),(.28,.12)):
            for q in(-1,1): b=a+q*PI/3;tube([(r*c,r*s,0),(r*c+l*math.cos(b),r*s+l*math.sin(b),0)],.017,m)
def kernel():
    pc=N('pc').set(Roughness=.8,Subsurface_Weight=.25);pc.l(pc.ramp(pc.noise(pc.coord('Generated'),2,3),(.35,'#f2b63e'),(.5,'#ffeeb8'),(.8,'#fffaf0')),pc.b.inputs['Base Color']);[ball(random.uniform(.13,.2),pc.m,random.gauss(0,.13),random.gauss(0,.13),random.gauss(0,.08),1,20) for _ in range(8)]
def note():
    m=plastic('nt','#ffffff',.15,1);o=ball(.16,m,-.1,-.26,0,.75,28,1.2,.7);tube([(.07,-.24,0),(.07,.38,0)],.026,m);prism([(.05,.4),(.05,.24),(.16,.17),(.26,.02),(.27,-.06),(.31,.04),(.27,.2),(.14,.3),(.1,.4)],.05,m,0,0,0,.015)
# ---- rugs: tufted, each hair takes the colour of the picture under it
def rugof(f,L=.055,n=300000,edge='#ffffff',noise=.05):
    R=3.0;kk=.8;r=np.sqrt(np.random.random(n))*R;a=np.random.random(n)*2*PI;x=r*np.cos(a);y=r*np.sin(a);col=np.clip(f(x/R,y/R),0,1);col=col*(1+np.random.normal(0,noise,n))[:,None];col=np.where(col<=.04045,col/12.92,((np.clip(col,0,1.2)+.055)/1.055)**2.4)
    h=bpy.data.hair_curves.new('h');h.add_curves([4]*n);p=np.zeros((n,4,3),np.float32);l=L*(.85+.3*np.random.random(n));dx,dy=np.random.normal(0,.016,n),np.random.normal(0,.016,n)
    for i in range(4): t=i/3;p[:,i,0]=x+dx*t**1.5;p[:,i,1]=y*kk+dy*t**1.5;p[:,i,2]=.02+l*t
    h.attributes['position'].data.foreach_set('vector',p.ravel());ra=h.attributes.get('radius') or h.attributes.new('radius','FLOAT','POINT');ra.data.foreach_set('value',np.tile(np.array([.0085,.0085,.008,.005],np.float32),n));c=h.attributes.new('col','FLOAT_COLOR','CURVE');c.data.foreach_set('color',np.concatenate([col,np.ones((n,1))],1).ravel().astype(np.float32))
    q=N('tuft').set(Roughness=.8,Sheen_Weight=.4);at=q.n('Attribute',attribute_name='col');q.l(at.outputs['Color'],q.b.inputs['Base Color']);h.materials.append(q.m);o=link(bpy.data.objects.new('rug',h));o.location=T3(-3.1,0,1.2);b=rev([(0,0),(R+.02,0),(R+.045,.02),(R+.03,.05),(R-.03,.055),(0,.02)],fabric('bs',edge),(-3.1,0,1.2),128);b.scale=(1,kk,1)
mix=lambda m,a,b:np.where(m[...,None],a,b)
def rugcheck(): rugof(lambda x,y:mix(((np.floor(x*4)+np.floor(y*4)).astype(int)%2)==0,C('#f4eff2'),C('#2a2430')),edge='#2a2430')
def rugvinyl():
    def f(x,y): r=np.hypot(x,y);a=np.arctan2(y,x);o=np.ones(x.shape+(3,))*C('#1a161d');o=mix((np.sin(r*150)>.55)&(r>.38),C('#37313f'),o);o=o+(np.clip(np.cos(a*2-1.2),0,1)**8*.16*(r>.38))[...,None];o=mix(r<.36,C('#ff5fa8'),o);o=mix((r>.27)&(r<.29),C('#fff'+'fff'),o);return mix(r<.07,C('#ffffff'),o)
    rugof(f,.045,320000,'#17131a')
def rugrainbow(): rugof(lambda x,y:np.array([C(c) for c in('#fff1f7','#ff6b7d','#ffa03b','#ffd23f','#4fd88f','#5aa9ff','#a77bff')])[np.clip((np.hypot(x,y)*7).astype(int),0,6)],edge='#a77bff')
def rugpaw():
    def f(x,y):
        o=np.ones(x.shape+(3,))*C('#ffe6cf')
        for k in range(10):
            q=k/9*2*PI+PI/2;cx,cy,s=(math.cos(q)*.75,math.sin(q)*.75,.42) if k<9 else (0,0,.95);u,v=(x-cx)/s,-(y-cy)/s
            for px,py,a,b in((0,.13,.24,.195),(-.33,-.12,.11,.14),(-.125,-.3,.11,.145),(.125,-.3,.11,.145),(.33,-.12,.11,.14)): o=mix(((u-px)/a)**2+((v-py)/b)**2<1,C('#e87f9f'),o)
        return o
    rugof(f,.075,300000,'#f3c7a8')
def rugcircle():
    def f(x,y): r=np.hypot(x,y);o=np.ones(x.shape+(3,))*C('#2f86ff')*(1.12-.3*r)[...,None];o=mix((r>.78)&(r<.93),C('#ffffff'),o);y2=y;one=((abs(x-.02)<.085)&(abs(y2)<.42))|((y2>.2)&(y2<.42)&(x<.0)&(x>-.24)&(y2>.2+(x+.24)*.62)&(y2<.36+(x+.24)*.7))|((abs(x-.02)<.25)&(y2<-.3)&(y2>-.42));return mix(one,C('#ffffff'),o)
    rugof(f,.05,320000,'#1f6fe0')
def rugstar():
    S=[];rs=np.random.RandomState(12)
    while len(S)<44:
        a,r=rs.rand()*6.28,math.sqrt(rs.rand())*.9;p=(r*math.cos(a),r*math.sin(a),.03+rs.rand()*.07)
        if all(math.hypot(p[0]-q[0],p[1]-q[1])>p[2]+q[2]+.03 for q in S) or len(S)<2: S.append(p)
    def f(x,y):
        o=grad(y*.5+.5,(0,'#3a2f86'),(1,'#1c1d52')).astype(float)
        for i,(cx,cy,s) in enumerate(S): u,v=(x-cx)/s,(y-cy)/s;r=np.hypot(u,v);a=(np.arctan2(v,u)-PI/2)%(2*PI/5);a=np.minimum(a,2*PI/5-a);lim=.475*math.sin(PI*.8-0)/np.maximum(1e-3,np.sin(a+0)*1+0) if 0 else 1/(np.cos(a)+np.sin(a)*(1/.475-math.cos(PI/5))/math.sin(PI/5));o=mix(r<lim,C('#ffdf86') if i%3 else C('#ffffff'),o)
        return o
    rugof(f,.05,320000,'#1c1d52')
def rugpink(): things.rug()
def plant(): things.turn=turn0;things.plant()
def cabinet(): things.turn=turn0;things.cabinet(0,0);box(1.1,.05,.95,plastic('ctop','#15111c',.45,.3),0,2.83,-.07,.01)
def drum(): things.turn=turn0;things.drum()
def turn0(objs,x,z,a):
    for o in objs: pass
KIND={}
for k,l in dict(prop='plant cactus balls lamp beanbag fruits snowman speaker tablet keys guitar popcorn drum turntable vending fishtank rocket piano cabinet heart',wall='clock darts neonstar neonnote neonrainbow poster records neonname moon equalizer equalizer_on',top='bunting fairy balloons clouds stars cranes lantern disco',bit='fish0 fish1 fish2 fish3 petal flake kernel note',rug='rugpink rugcheck rugvinyl rugrainbow rugpaw rugcircle rugstar').items():
    for n in l.split(): KIND[n]=k
PLACE=dict(prop=(PX,0,PZ,1,-.22),wall=(-.75,4.15,-3.2+.02,1.12,0),top=(0,6.05,-1.6,1,0),bit=(0,3.25,0,1,0),rug=(0,0,0,1,0))
LIT=False
def studio(s,kind):
    world('#f4f0f6',.5);area((-6,9,11),(PX,1.5,0),4.5,4.5,1250,'#fff2e4');area((7,5,11),(0,2,0),6,4,260,'#e4ecff');area((-2,8,-6),(PX,1.5,0),6,2,110,'#ffffff');s.view_settings.exposure=.22
    if kind in('prop','rug'): o=mesh('catch',[T3(-14,0,-12),T3(14,0,-12),T3(14,0,12),T3(-14,0,12)],[(3,2,1,0)]);o.is_shadow_catcher=True
    if kind=='wall' and not LIT: o=mesh('catch',[T3(-14,-2,-3.2),T3(14,-2,-3.2),T3(14,12,-3.2),T3(-14,12,-3.2)],[(0,1,2,3)]);o.is_shadow_catcher=True
if __name__=='__main__':
    W,SA,D=int(sys.argv[-4]),int(sys.argv[-3]),sys.argv[-2];names=[n for n in sys.argv[-1].split(',') if n]
    for n in names:
        t0=time.time();random.seed(7);np.random.seed(7);s=reset();kind=KIND[n];LIT=n=='equalizer_on';STD=n.startswith('neon') or n in('equalizer_on','fairy');w=int(W*(.7 if kind in('top','rug') else 1.0));cam(s,w,w//2,SA,'');s.cycles.transparent_max_bounces=24;studio(s,kind);STD and (setattr(s.view_settings,'view_transform','Standard'),setattr(s.view_settings,'look','None'),setattr(s.view_settings,'exposure',0));b=set(bpy.data.objects)
        try: globals()[n]()
        except Exception as e:
            import traceback;print('ITEM-ERROR',n,traceback.format_exc()[-500:]);continue
        obs=[o for o in bpy.data.objects if o not in b];p=PLACE[kind];e=link(bpy.data.objects.new('root',None))
        for o in obs:
            if not o.parent: o.parent=e
        e.location=T3(*p[:3]);e.scale=(p[3],)*3;e.rotation_euler=(0,0,p[4]);bpy.context.view_layer.update();pts=[]
        for o in obs:
            if o.type in('MESH','CURVE','FONT','CURVES') and not o.hide_render: pts+=[w2c(s,s.camera,o.matrix_world@V(c)) for c in o.bound_box]
        m=.012;g=.05 if kind in('prop','rug') else m;x0,x1=min(q.x for q in pts)-(g if kind!='top' else 0),max(q.x for q in pts)+(g if kind!='top' else 0);y0,y1=min(q.y for q in pts)-(g if kind in('prop','rug') else m),max(q.y for q in pts)+m;R_=s.render;R_.use_border=R_.use_crop_to_border=True
        x0,x1,y0,y1=max(0,x0),min(1,x1),max(0,y0),min(1,y1);H2=w//2;x0,x1=math.floor(x0*w)/w,math.ceil(x1*w)/w;y0,y1=math.floor(y0*H2)/H2,math.ceil(y1*H2)/H2;R_.border_min_x,R_.border_max_x,R_.border_min_y,R_.border_max_y=x0,x1,y0,y1;R_.film_transparent=True;R_.image_settings.color_mode='RGBA';R_.filepath=f'{D}/{n}.png';bpy.ops.render.render(write_still=True);json.dump([x0,y0,x1,y1],open(f'{D}/{n}.json','w'));print('ITEM',n,round(time.time()-t0,1))
