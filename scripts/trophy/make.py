import bpy,math,sys
from mathutils import Vector as V, Matrix
OUT,ONLY=sys.argv[-2],sys.argv[-1]; PI=math.pi
def mat(n,c,m=0,r=.3,em=None):
    x=bpy.data.materials.new(n);x.use_nodes=True;b=next(k for k in x.node_tree.nodes if k.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*c,1);b.inputs['Metallic'].default_value=m;b.inputs['Roughness'].default_value=r;return x
def obj(n,v,f,m,ang=38):
    me=bpy.data.meshes.new(n);me.from_pydata([tuple(p) for p in v],[],f);me.validate();me.update();o=bpy.data.objects.new(n,me);bpy.context.collection.objects.link(o);me.materials.append(m)
    bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.remove_doubles(threshold=1e-5);bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(ang));return o
def cr(P,n):
    P=[V(p) for p in P];Q=[2*P[0]-P[1]]+P+[2*P[-1]-P[-2]];o=[]
    for i in range(len(P)-1):
        a,b,c,d=Q[i:i+4]
        for k in range(n):
            t=k/n;o.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return o+[P[-1]]
def prof(*segs,n=5):
    o=[]
    for s in segs: o+=[(p.x,p.y) for p in (cr([(*q,0) for q in s],n) if len(s)>2 else [V((*q,0)) for q in s])]
    return o
def rev(n,p,m,M=72,mod=None,ang=38):
    v=[];f=[];N=len(p)
    for i,(r,z) in enumerate(p):
        for j in range(M):
            a=2*PI*j/M;R,Z=mod(a,r,z) if mod else (r,z);v.append((R*math.cos(a),R*math.sin(a),Z))
    for i in range(N-1):
        for j in range(M): f.append((i*M+j,i*M+(j+1)%M,(i+1)*M+(j+1)%M,(i+1)*M+j))
    return obj(n,v,f,m,ang)
def sweep(n,path,w,h,m,sec=14,sq=2.6,up=V((0,1,0)),ang=50):
    """w: across `up`x tangent, h: along `up`; both may be functions of t"""
    v=[];f=[];N=len(path);W=w if callable(w) else (lambda t:w);H=h if callable(h) else (lambda t:h)
    for i,p in enumerate(path):
        t=(path[min(i+1,N-1)]-path[max(i-1,0)]).normalized();u=(up-t*up.dot(t)).normalized();s=t.cross(u);k=i/(N-1)
        for j in range(sec):
            a=2*PI*j/sec;c,d=math.cos(a),math.sin(a);e=2/sq
            v.append(p+s*(W(k)*math.copysign(abs(c)**e,c))+u*(H(k)*math.copysign(abs(d)**e,d)))
    for i in range(N-1):
        for j in range(sec): f.append((i*sec+j,i*sec+(j+1)%sec,(i+1)*sec+(j+1)%sec,(i+1)*sec+j))
    f+=[tuple(range(sec)),tuple((N-1)*sec+j for j in range(sec))];return obj(n,v,f,m,ang)
def beads(R,z,n,r,m):
    v=[];f=[]
    for k in range(n):
        a=2*PI*k/n;c=V((R*math.cos(a),R*math.sin(a),z));b=len(v)
        for i in range(6):
            th=PI*i/5
            for j in range(8): v.append(c+V((math.sin(th)*math.cos(j*PI/4),math.sin(th)*math.sin(j*PI/4),math.cos(th)))*r)
        for i in range(5):
            for j in range(8): f.append((b+i*8+j,b+i*8+(j+1)%8,b+(i+1)*8+(j+1)%8,b+(i+1)*8+j))
    return obj('beads',v,f,m)
def box(sx,z0,z1,m,taper=1,bev=.025):
    v=[(x*sx*k,y*sx*k,z) for z,k in((z0,1),(z1,taper)) for x,y in((-1,-1),(1,-1),(1,1),(-1,1))]
    o=obj('box',v,[(0,1,2,3),(4,5,6,7)]+[(i,(i+1)%4,4+(i+1)%4,4+i) for i in range(4)],m);
    if bev: b=o.modifiers.new('b','BEVEL');b.width=bev;b.segments=4;bpy.ops.object.modifier_apply(modifier='b');bpy.ops.object.shade_smooth_by_angle(angle=.6)
    return o
def empty(n,loc,rx=0):
    o=bpy.data.objects.new(n,None);o.location=loc;o.rotation_euler=(rx,0,0);bpy.context.collection.objects.link(o)
def place(o,M):
    o.data.transform(M);return o
def spiral(c,r0,a0,turns,n=26,shrink=.25,sgn=1):
    return [V((c[0]+r0*(1-(1-shrink)*i/n)*math.cos(a0+sgn*2*PI*turns*i/n),0,c[1]+r0*(1-(1-shrink)*i/n)*math.sin(a0+sgn*2*PI*turns*i/n))) for i in range(1,n+1)]
def medal(y,z,R,tilt,G,Sat,D):
    """disc with a rolled edge and a laurel wreath; the mode's icon is put on it by the page"""
    M=Matrix.Translation((0,y,z))@Matrix.Rotation(tilt,4,'X')@Matrix.Rotation(PI/2,4,'X')
    place(rev('disc',prof([(0,.0),(R*.72,.0)],[(R*.72,.0),(R*.74,.02),(R*.78,.0)]),D,72),M)
    place(rev('edge',prof([(R*.76,-.08),(R*.76,.0)],[(R*.76,.0),(R*.79,.035),(R*.83,.0)],[(R*.83,.0),(R*1.0,-.02)],[(R*1.0,-.02),(R*1.0,-.12)]),G,72),M)
    for s in(-1,1):
        for i in range(11):
            a=-PI/2+s*(.18+i*.235);p=V((math.cos(a),math.sin(a),0))*R*.93;L=R*.2;T=a+s*PI/2
            for side in(-1,1):
                v=[];q=T+side*.62*s
                for k in range(7):
                    t=k/6;w=math.sin(PI*t**.8)*L*.24
                    for e,h in((-1,0),(0,.022),(1,0)): v.append(V((t*L,e*w,h+.03+.035*t)))
                f=[(k*3+e,k*3+e+1,k*3+e+4,k*3+e+3) for k in range(6) for e in(0,1)]
                f+=[tuple(reversed(x)) for x in []]
                o=obj('leaf',[*v],f,Sat,80);sd=o.modifiers.new('s','SOLIDIFY');sd.thickness=.012;bpy.ops.object.modifier_apply(modifier='s');place(o,M@Matrix.Translation(p+V((0,0,-.02)))@Matrix.Rotation(q,4,'Z'))
    empty('icon',(M@V((0,0,.012))),tilt)
def finial(c,R,m,tip,n=46):
    for i in range(n):
        y=1-2*(i+.5)/n
        if y<-.55: continue
        q=math.sqrt(1-y*y);a=i*2.39996;d=V((math.cos(a)*q,math.sin(a)*q,y));L=R*(1 if i%2 else .72)
        P=[c+d*L*(t/7)+V((0,0,-.22*L*(t/7)**2)) for t in range(8)];up=d.orthogonal().normalized()
        sweep('ray',P,lambda t:.006+.007*t,lambda t:.006+.007*t,m if i%3 else tip,6,2,up)
        place(rev('dot',[(0,-.022),(.016,-.012),(.022,0),(.016,.012),(0,.022)],tip,8),Matrix.Translation(P[-1]))
def new():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return dict(G=mat('gold',(1,.56,.13),1,.16),S=mat('satin',(.95,.5,.12),1,.42),D=mat('deep',(.12,.05,.02),1,.38),B=mat('marble',(.012,.009,.014),.05,.13),P=mat('plate',(.9,.55,.2),1,.35),C=mat('colour',(1,.11,.42),.25,.25),R=mat('ribbon',(1,.11,.42),.0,.55))
def plate(y,z,w,h,m,tilt=0):
    v=[(-w,0,-h),(w,0,-h),(w,0,h),(-w,0,h)];me=bpy.data.meshes.new('plate');me.from_pydata(v,[],[(0,1,2,3)]);uv=me.uv_layers.new();[setattr(uv.data[i],'uv',c) for i,c in enumerate(((0,0),(1,0),(1,1),(0,1)))]
    me.materials.append(m['P']);o=bpy.data.objects.new('plate',me);o.location=(0,y-.022,z);o.rotation_euler=(tilt,0,0);bpy.context.collection.objects.link(o)
    f=box(1,-1,1,m['G'],1,.0);f.scale=(w+.035,.012,h+.035);f.location=(0,y-.006,z);f.rotation_euler=(tilt,0,0)
win=lambda z,a,b,s:max(0,min(1,(z-a)/s))*max(0,min(1,(b-z)/s))
def classic():
    m=new();G,S=m['G'],m['S']
    box(.86,0,.13,m['B']);box(.74,.13,.24,m['B']);box(.66,.24,.78,m['B'],.93);box(.7,.78,.86,m['B']);plate(-.642,.51,.45,.17,m,-.085)
    rev('foot',prof([(0,.86),(.56,.86)],[(.56,.86),(.6,.89),(.56,.93)],[(.56,.93),(.5,.94),(.46,.98)],[(.46,.98),(.34,1.03),(.2,1.14),(.13,1.3)]),G);beads(.505,.945,44,.022,S)
    rev('stem',prof([(.13,1.3),(.19,1.32),(.19,1.35),(.13,1.37)],[(.13,1.37),(.115,1.4)]),G)
    rev('knop',prof([(.115,1.4),(.24,1.48),(.27,1.57),(.22,1.67),(.12,1.73)],n=6),G,96,lambda a,r,z:(r*(1+.055*math.cos(12*a)*math.sin(PI*max(0,min(1,(z-1.4)/.33)))),z))
    rev('collar',prof([(.12,1.73),(.2,1.75),(.2,1.785),(.12,1.81)],[(.12,1.81),(.1,1.88),(.13,1.94)],[(.13,1.94),(.24,1.955),(.24,1.985),(.18,2.0)]),G);beads(.225,1.97,26,.018,S)
    rev('bowl',prof([(.18,2.0),(.36,2.03),(.5,2.13),(.55,2.26)],n=6),G,144,lambda a,r,z:(r*(1+.05*abs(math.cos(12*a))*win(z,2.0,2.27,.05)),z))
    rev('ring1',prof([(.55,2.26),(.6,2.285),(.6,2.315),(.555,2.34)]),G)
    B=prof([(.555,2.34),(.585,2.6),(.63,2.9),(.69,3.2),(.76,3.42)],n=8)
    rev('body',B,G,160,lambda a,r,z:(r*(1+.042*math.cos(16*(a+1.1*(z-2.34)))*win(z,2.36,3.36,.12)),z),30)
    rev('band',prof([(.76,3.42),(.795,3.435),(.795,3.46),(.775,3.47)],[(.775,3.47),(.8,3.62)],[(.8,3.62),(.83,3.63),(.88,3.66),(.9,3.69),(.88,3.715),(.84,3.71)],[(.84,3.71),(.8,3.6),(.74,3.35),(.6,2.7),(.5,2.4),(.0,2.35)]),G,80);beads(.795,3.545,56,.024,S)
    for s in(-1,1):
        P=[V((.8,0,3.5)),V((1.02,0,3.72)),V((1.26,0,3.7)),V((1.36,0,3.42)),V((1.26,0,3.08)),V((1.02,0,2.8)),V((.84,0,2.56)),V((.86,0,2.36))]
        path=cr(P,12)+spiral((.95,2.36),.09,PI,.9,24,.3,1);pp=[V((s*p.x,p.y,p.z)) for p in path]
        sweep('handle',pp,lambda t:.034+.026*math.sin(PI*min(1,t*1.15)),lambda t:.05+.03*math.sin(PI*min(1,t*1.15)),G,12,3)
        path=[V((s*p.x,0,p.z)) for p in cr([(1.24,0,3.7),(1.36,0,3.82),(1.36,0,3.97),(1.25,0,4.02)],9)+spiral((1.25,3.96),.06,PI/2,.8,16,.25,1)];sweep('leaf2',path,lambda t:.035*(1-.6*t),lambda t:.055*(1-.5*t),G,12,2.6)
        sweep('arm',[V((s*x,0,z)) for x,z in((.62,2.78),(.8,2.7),(.95,2.72))],.022,.04,G)
    medal(-.79,3.0,.47,.2,G,S,m['D'])
def royal():
    m=new();G,S=m['G'],m['S']
    for r0,r1,z0,z1 in((.92,.92,0,.16),(.74,.7,.24,.74)): rev('wood',prof([(0,z0),(r0-.03,z0)],[(r0-.03,z0),(r0,z0+.03)],[(r0,z0+.03),(r1,z1-.04)],[(r1,z1-.04),(r1-.04,z1)],[(r1-.04,z1),(0,z1)]),m['B'],96)
    rev('hoop',prof([(.88,.16),(.84,.17),(.78,.2),(.76,.24)],[(.76,.24),(.7,.24)]),G);rev('hoop2',prof([(.66,.74),(.7,.755),(.7,.79),(.64,.81)],[(.64,.81),(0,.81)]),G);beads(.7,.772,52,.02,S);plate(-.725,.48,.42,.16,m,-.07)
    rev('foot',prof([(.56,.81),(.58,.84),(.54,.88)],[(.54,.88),(.42,.92),(.22,1.02),(.13,1.2),(.12,1.3)]),G,144,lambda a,r,z:(r*(1+.03*math.cos(16*a)*win(z,.88,1.12,.06)),z))
    rev('knop',prof([(.12,1.3),(.22,1.33),(.25,1.39),(.22,1.45),(.12,1.48)],[(.12,1.48),(.11,1.53),(.2,1.57)]),G)
    rev('urn',prof([(.2,1.57),(.42,1.63),(.6,1.8),(.68,2.05)],n=12),G,240,lambda a,r,z:(r*(1+.055*abs(math.cos(10*a))**.8*win(z,1.57,2.04,.12)),z))
    rev('urn2',prof([(.68,2.05),(.72,2.07),(.72,2.1),(.69,2.12)],[(.69,2.12),(.72,2.4),(.715,2.7),(.66,2.92)],[(.66,2.92),(.7,2.94),(.7,2.97),(.64,2.99)],[(.64,2.99),(.62,3.06),(.7,3.13),(.76,3.16),(.76,3.2),(.7,3.22)]),G,120);beads(.7,2.955,54,.02,S)
    rev('lid',prof([(.7,3.22),(.69,3.27),(.6,3.33)],[(.6,3.33),(.5,3.46),(.28,3.58),(.13,3.66)],n=10),G,216,lambda a,r,z:(r*(1+.05*math.cos(18*a)*win(z,3.33,3.64,.07)),z))
    rev('lid2',prof([(.13,3.66),(.18,3.68),(.18,3.71),(.09,3.74)],[(.09,3.74),(.07,3.8),(.1,3.85),(.05,3.9)],[(.05,3.9),(0,3.9)]),G);finial(V((0,0,4.02)),.42,G,m['C'])
    for s in(-1,1):
        P=cr([(.7,0,2.86),(.92,0,3.1),(1.2,0,3.14),(1.38,0,2.88),(1.34,0,2.5),(1.1,0,2.14),(.82,0,1.96),(.62,0,1.84)],14);sweep('ear',[V((s*p.x,0,p.z)) for p in P],lambda t:.034+.02*math.sin(PI*t),lambda t:.055+.03*math.sin(PI*t),G,16,3)
        for q,(cx,cz,r,a0,g) in enumerate(((1.13,2.95,.12,PI*.9,-1),(1.1,2.4,.1,PI*1.4,1))): sweep('curl',[V((s*p.x,0,p.z)) for p in spiral((cx,cz),r,a0,1.1,30,.2,g)],.02,.035,G)
        for k in range(2):   # ribbons in the mode's colour, tied to the handles
            N=40;P=[];off=.05*(k*2-1)
            for i in range(N+1):
                t=i/N;P.append(V((s*(1.36+.12*math.sin(t*5+k*1.9)*t+.09*k*t),off+.13*math.sin(t*7+k)*t-.05*t,2.72-(1.62-.22*k)*t)))
            sweep('ribbon',P,.007,lambda t:.085+.012*math.sin(t*9),m['R'],8,6,V((1,.45*s,.25)).normalized())
        sweep('knot',[V((s*(1.365+.062*math.cos(a)),.0+.085*math.sin(a),2.72+.03*math.sin(2*a))) for a in[2*PI*i/24 for i in range(25)]],.045,.02,m['R'],8,4,V((0,0,1)))
    medal(-.755,2.5,.46,0,G,S,m['D'])
def modern():
    m=new();G,S=m['G'],m['S']
    def poly(z0,z1,r0,r1,mt,n=6): 
        o=rev('hex',[(0,z0),(r0,z0),(r1,z1),(0,z1)],mt,n,None,20);b=o.modifiers.new('b','BEVEL');b.width=.022;b.segments=3;bpy.ops.object.modifier_apply(modifier='b');bpy.ops.object.shade_smooth_by_angle(angle=.5);return o
    poly(0,.14,1.0,1.0,m['B']);poly(.14,.2,.9,.88,G);poly(.2,.8,.86,.7,m['B']);poly(.8,.87,.72,.68,G);plate(-.672,.5,.36,.16,m,-.225)
    rev('hub',prof([(.62,.87),(.5,.9),(.3,.98),(.2,1.1)],[(.2,1.1),(.24,1.13),(.24,1.17),(.18,1.2)]),G)
    n=6
    for i in range(n):                      # wings, open at the front so the crystal shows
        a0=2*PI*i/n;P=[];back=math.sin(a0)>-.1
        for k in range(49):
            t=k/48;r=.15+.62*math.sin(PI*.5*min(1,t*1.55))**1.6+.24*max(0,t-.6)**1.2*2;z=1.1+(2.75 if back else 2.2)*t;a=a0-.75*(1-t)**1.6;P.append(V((r*math.cos(a),r*math.sin(a),z)))
        up=V((-math.sin(a0),math.cos(a0),0));w=lambda t:.03+.19*math.sin(PI*min(1,t*1.0)**.9)**1.1*(1-.35*t)
        sweep('blade',P,lambda t:.034*(1-t)**.6+.005,w,G,18,2.1,up,60)
        N=range(6,40);P2=[P[q]+V((P[q].x,P[q].y,0)).normalized()*.026 for q in N];sweep('inlay',P2,lambda t:.012,lambda t:.006+.034*math.sin(PI*t),m['C'],8,2,up)
    rev('tie',prof([(.17,1.2),(.27,1.22),(.3,1.27),(.27,1.32),(.17,1.34)]),S)
    rev('cradle',prof([(.12,1.3),(.1,1.55),(.16,1.72),(.3,1.84)],[(.3,1.84),(.33,1.87),(.3,1.9),(.0,1.88)]),G)
    rev('gem',[(0,1.8),(.36,2.2),(.47,2.55),(.36,2.95),(0,3.35)],m['C'],8,None,10)
    for s in(-1,1): sweep('prong',cr([(s*.62,-.36,2.55),(s*.58,-.52,2.55),(s*.42,-.6,2.55)],10),.02,.035,G,12,2,V((0,0,1)))
    M=Matrix.Translation((0,-.6,2.55))@Matrix.Rotation(PI/2,4,'X')
    place(rev('disc',[(0,.0),(.37,.0)],m['D'],72),M);place(rev('halo',prof([(.36,-.03),(.36,.02),(.4,.05),(.45,.02),(.45,-.05)],[(.45,-.05),(0,-.05)]),G,72),M);empty('icon',(0,-.61,2.55),0)
for n,f in(('classic',classic),('royal',royal),('modern',modern)):
    if ONLY not in('all',n): continue
    f();bpy.ops.object.select_all(action='DESELECT');bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{n}-parts.blend')
    # one mesh per material keeps the page fast; plate and icon stay on their own
    by={}
    for o in list(bpy.data.objects):
        if o.type=='MESH' and o.name!='plate': by.setdefault(o.data.materials[0].name,[]).append(o)
    for k,L in by.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in L:o.select_set(True)
        bpy.context.view_layer.objects.active=L[0]
        if len(L)>1:bpy.ops.object.join()
        L[0].name='m_'+k;bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{n}.blend');bpy.ops.export_scene.gltf(filepath=f'{OUT}/{n}.glb',export_apply=True);print('OK',n,sum(len(o.data.vertices) for o in bpy.data.objects if o.type=='MESH'))
