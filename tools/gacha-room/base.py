import bpy,math,json,random,sys,os
import numpy as np
from mathutils import Vector as V, Matrix, Euler
HERE=os.path.dirname(os.path.abspath(__file__));PI=math.pi
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene;s.render.engine='CYCLES';p=bpy.context.preferences.addons['cycles'].preferences;p.compute_device_type='OPTIX';p.get_devices()
    for d in p.devices: d.use=d.type=='OPTIX'
    s.cycles.device='GPU';s.cycles.use_denoising=True;s.cycles.denoiser='OPENIMAGEDENOISE';s.cycles.max_bounces=8;s.cycles.caustics_reflective=s.cycles.caustics_refractive=False
    s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast'
    return s
def cam(s,W,H,samples,out):
    c=bpy.data.cameras.new('c');o=bpy.data.objects.new('c',c);s.collection.objects.link(o);s.camera=o
    D=15.4415;o.location=(0,-D,3.25);o.rotation_euler=(PI/2-math.atan2(.7,D),0,0);c.sensor_fit='HORIZONTAL';c.angle=2*math.atan(.72)
    s.render.resolution_x=W;s.render.resolution_y=H;s.render.resolution_percentage=100;s.cycles.samples=samples;s.render.filepath=out;s.render.image_settings.file_format='PNG'
T3=lambda x,y,z:V((x,-z,y)) # three.js place -> Blender place
def link(o): bpy.context.scene.collection.objects.link(o);return o
def mesh(n,v,f,m=None,smooth=False,uv=None):
    me=bpy.data.meshes.new(n);me.from_pydata([tuple(x) for x in v],[],f);me.update()
    if m: me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return link(bpy.data.objects.new(n,me))
def bev(o,w=.02,s=3):
    b=o.modifiers.new('b','BEVEL');b.width=w;b.segments=s;b.limit_method='ANGLE';b.harden_normals=False;o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons));o.modifiers.new('w','WEIGHTED_NORMAL');return o
def box(w,h,d,m,x,y,z,b=.015,ry=0,rx=0,rz=0): # three.js sizes and place
    a,c,e=w/2,h/2,d/2;v=[(sx*a,sy*e,sz*c) for sz in(-1,1) for sx,sy in((-1,-1),(1,-1),(1,1),(-1,1))]
    o=mesh('box',v,[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,4+(i+1)%4,4+i) for i in range(4)],m);o.location=T3(x,y,z);o.rotation_euler=(rx,-rz if 0 else rz,ry)
    return bev(o,b) if b else o
def rev(p,m,loc,M=64,rot=(0,0,0),smooth=True): # (r, height) turned round the upright axis
    v=[(r*math.cos(2*PI*j/M),r*math.sin(2*PI*j/M),z) for r,z in p for j in range(M)];N=len(p)
    f=[(i*M+j,i*M+(j+1)%M,(i+1)*M+(j+1)%M,(i+1)*M+j) for i in range(N-1) for j in range(M)]
    o=mesh('rev',v,f,m,smooth);o.location=T3(*loc);o.rotation_euler=rot;s=o.modifiers.new('e','EDGE_SPLIT');s.split_angle=math.radians(40);return o
def tube(pts,r,m,cyc=False,res=8):
    c=bpy.data.curves.new('t','CURVE');c.dimensions='3D';c.bevel_depth=r;c.bevel_resolution=res;s=c.splines.new('NURBS' if len(pts)>3 else 'POLY');s.points.add(len(pts)-1)
    for q,p in zip(s.points,pts): q.co=(*T3(*p),1)
    if s.type=='NURBS': s.order_u=3;s.use_endpoint_u=not cyc
    s.use_cyclic_u=cyc;c.materials.append(m);return link(bpy.data.objects.new('t',c))
def srgb(h): h=h.lstrip('#');return tuple((lambda c:c/12.92 if c<=.04045 else((c+.055)/1.055)**2.4)(int(h[i:i+2],16)/255) for i in(0,2,4))+(1,)
class N: # a small way to write node materials
    def __init__(s,name): s.m=bpy.data.materials.new(name);s.m.use_nodes=True;s.t=s.m.node_tree;s.b=next(n for n in s.t.nodes if n.type=='BSDF_PRINCIPLED')
    def n(s,k,**a):
        x=s.t.nodes.new('ShaderNode'+k)
        for q,v in a.items(): setattr(x,q,v)
        return x
    def l(s,a,b): s.t.links.new(a,b)
    def set(s,**a):
        for q,v in a.items(): s.b.inputs[q.replace('_',' ')].default_value=v
        return s
    def bump(s,h,d=.02,st=.4,nrm=None):
        b=s.n('Bump');b.inputs['Distance'].default_value=d;b.inputs['Strength'].default_value=st;s.l(h,b.inputs['Height']);s.l(b.outputs[0],s.b.inputs['Normal']);return b
    def ramp(s,f,*c):
        r=s.n('ValToRGB');e=r.color_ramp.elements
        while len(e)<len(c): e.new(.5)
        for q,(p,h) in zip(e,c): q.position=p;q.color=srgb(h) if isinstance(h,str) else h
        s.l(f,r.inputs[0]);return r.outputs[0]
    def noise(s,vec,sc,det=6,ro=.6,dist=0):
        x=s.n('TexNoise');x.inputs['Scale'].default_value=sc;x.inputs['Detail'].default_value=det;x.inputs['Roughness'].default_value=ro;x.inputs['Distortion'].default_value=dist;s.l(vec,x.inputs['Vector']);return x.outputs[0]
    def coord(s,kind='Object',scale=(1,1,1),rot=(0,0,0)):
        c=s.n('TexCoord');q=s.n('Mapping');q.inputs['Scale'].default_value=scale;q.inputs['Rotation'].default_value=rot;s.l(c.outputs[kind],q.inputs['Vector']);return q.outputs[0]
def plastic(name,c,r=.28,coat=.6,worn=True):
    k=N(name).set(Base_Color=srgb(c),Roughness=r,Coat_Weight=coat,Coat_Roughness=.08);v=k.coord()
    if worn:
        k.l(k.ramp(k.noise(v,3,8),(.35,(r-.08,)*3+(1,)),(.75,(r+.14,)*3+(1,))),k.b.inputs['Roughness']);k.bump(k.noise(v,60,2),.002,.12)
    return k.m
def metal(name,c,r=.25):
    k=N(name).set(Base_Color=srgb(c),Metallic=1,Roughness=r);k.l(k.ramp(k.noise(k.coord(),9,6),(.3,(r-.1,)*3+(1,)),(.8,(r+.15,)*3+(1,))),k.b.inputs['Roughness']);return k.m
def wood(name,dark,mid,light,along='X',sc=1,r=.38,coat=.25,rnd=False):
    k=N(name).set(Roughness=r,Coat_Weight=coat,Coat_Roughness=.15);s={'X':(.35,5,5),'Y':(5,.35,5),'Z':(5,5,.35)}[along];v=k.coord('Object',tuple(q*sc for q in s))
    if rnd:
        a=k.n('Attribute',attribute_name='rnd');gr=k.n('Attribute',attribute_name='gr');ms=k.n('VectorMath',operation='MULTIPLY');ms.inputs[1].default_value=(.35*sc,5*sc,5*sc);k.l(gr.outputs['Color'],ms.inputs[0]);v=ms.outputs[0];m=k.n('VectorMath',operation='ADD');k.l(v,m.inputs[0]);k.l(a.outputs['Color'],m.inputs[1]);w=k.n('VectorMath',operation='SCALE');w.inputs['Scale'].default_value=40;k.l(a.outputs['Color'],w.inputs[0]);k.l(w.outputs[0],m.inputs[1]);v=m.outputs[0]
    g=k.noise(v,2.2,10,.65,1.6);fine=k.noise(v,16,4,.7);c=k.ramp(g,(.28,dark),(.5,mid),(.74,light));mx=k.n('Mix',data_type='RGBA',blend_type='MULTIPLY');mx.inputs['Factor'].default_value=.45;k.l(c,mx.inputs['A']);k.l(k.ramp(fine,(.35,(.45,.4,.38,1)),(.6,(1,1,1,1))),mx.inputs['B']);out=mx.outputs['Result']
    if rnd:
        h=k.n('HueSaturation');sp=k.n('SeparateColor');k.l(a.outputs['Color'],sp.inputs[0]);mr=k.n('MapRange');mr.inputs['To Min'].default_value=.62;mr.inputs['To Max'].default_value=1.25;k.l(sp.outputs[0],mr.inputs[0]);k.l(mr.outputs[0],h.inputs['Value']);k.l(out,h.inputs['Color']);out=h.outputs[0]
    k.l(out,k.b.inputs['Base Color']);k.bump(fine,.004,.25);return k.m
def fabric(name,c,sc=90,r=.95,sheen=.6):
    k=N(name).set(Base_Color=srgb(c),Roughness=r,Sheen_Weight=sheen,Sheen_Roughness=.4);v=k.coord();w=k.noise(v,sc,3);k.bump(w,.006,.5);h=k.n('HueSaturation');h.inputs['Color'].default_value=srgb(c);mr=k.n('MapRange');mr.inputs['To Min'].default_value=.8;mr.inputs['To Max'].default_value=1.12;k.l(k.noise(v,4,5),mr.inputs[0]);k.l(mr.outputs[0],h.inputs['Value']);k.l(h.outputs[0],k.b.inputs['Base Color']);return k.m
def glow(name,c,s): return N(name).set(Base_Color=(0,0,0,1),Emission_Color=srgb(c),Emission_Strength=s).m
def leafmat(name,c,c2):
    k=N(name).set(Roughness=.35,Coat_Weight=.3,Subsurface_Weight=.12);k.l(k.ramp(k.noise(k.coord(),5,5),(.3,c),(.7,c2)),k.b.inputs['Base Color']);k.b.inputs['Transmission Weight'].default_value=0;return k.m
def leaf(m,L,W,loc,yaw,pitch,curl=.9,split=0): # a curved leaf with a mid rib; split: cuts like a monstera
    v=[];f=[];n=26;q=9
    for i in range(n+1):
        t=i/n;w=W*math.sin(PI*min(1,t*.96+.03))**.75*(1-.25*t)
        if split and .16<t<.92: w*=1-split*max(0,math.sin(t*PI*2*4.5))**3
        a=pitch-curl*t*t;x=0
        for j in range(q):
            s=j/(q-1)*2-1;v.append((s*w,t*L*math.cos(pitch-curl*t*.5),t*L*math.sin(pitch-curl*t*.5)+abs(s)**1.3*w*.35-(.012 if j==q//2 else 0)))
    for i in range(n):
        for j in range(q-1): f.append((i*q+j,i*q+j+1,(i+1)*q+j+1,(i+1)*q+j))
    o=mesh('leaf',v,f,m,True);o.location=T3(*loc);o.rotation_euler=(0,0,yaw);s=o.modifiers.new('s','SOLIDIFY');s.thickness=.006;u=o.modifiers.new('u','SUBSURF');u.levels=u.render_levels=1;return o
def area(loc,to,sx,sy,p,c='#ffffff'):
    l=bpy.data.lights.new('a','AREA');l.shape='RECTANGLE';l.size=sx;l.size_y=sy;l.energy=p;l.color=srgb(c)[:3];o=link(bpy.data.objects.new('a',l));o.location=T3(*loc);o.rotation_euler=(T3(*to)-T3(*loc)).to_track_quat('-Z','Y').to_euler();o.visible_camera=False;return o
def sun(frm,to,p,c,ang=1.2):
    l=bpy.data.lights.new('s','SUN');l.energy=p;l.color=srgb(c)[:3];l.angle=math.radians(ang);o=link(bpy.data.objects.new('s',l));o.rotation_euler=(T3(*to)-T3(*frm)).to_track_quat('-Z','Y').to_euler();return o
def world(c,s):
    w=bpy.data.worlds.new('w');bpy.context.scene.world=w;w.use_nodes=True;b=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND');b.inputs[0].default_value=srgb(c);b.inputs[1].default_value=s
# what the page itself has: machine and shelf, exactly its shapes (dump.json, world places)
def page_parts(mats,skip=lambda i,d:False):
    out=[]
    for i,d in enumerate(json.load(open(HERE+'/dump.json'))):
        if d['tr'] or d['k']=='PlaneGeometry' or d['t'] in('knob','coin') or skip(i,d): continue
        M=Matrix([d['m'][k::4] for k in range(4)]);p=d['p'];v=[M@V(p[k:k+3]) for k in range(0,len(p),3)];ix=d['i'] or list(range(len(v)))
        o=mesh(f'{d["t"]}{i}',[(a.x,-a.z,a.y) for a in v],[tuple(ix[k:k+3]) for k in range(0,len(ix),3)],mats(i,d));import bmesh;b=bmesh.new();b.from_mesh(o.data);bmesh.ops.remove_doubles(b,verts=b.verts,dist=1e-4);bmesh.ops.recalc_face_normals(b,faces=b.faces);b.to_mesh(o.data);b.free();o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons));e=o.modifiers.new('e','EDGE_SPLIT');e.split_angle=math.radians(35);out.append(o)
    return out
