# live.py : a visible Blender that puts the models together part by part, so the owner can watch. Drag with the middle mouse button to look around.
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bpy
from items import *
bpy.context.preferences.use_preferences_save=False
s=reset();random.seed(7);np.random.seed(7)
world('#e9e2ee',.7);area((-6,9,11),(0,1.5,0),4.5,4.5,1250,'#fff2e4');area((7,5,11),(0,2,0),6,4,300,'#e4ecff')
base=set(bpy.data.objects);parts=[]
for n,x in(('popcorn',-3.4),('fishtank',-1.1),('guitar',1.0),('rocket',3.0)):
    b=set(bpy.data.objects);globals()[n]();new=[o for o in bpy.data.objects if o not in b];e=link(bpy.data.objects.new('root_'+n,None));L=[]
    for o in new:
        if not o.parent: o.parent=e
        if o.type!='EMPTY' and o.type!='LIGHT': L.append(o)
    e.location=T3(x,0,0);e.rotation_euler=(0,0,-.22);parts.append(L)
rev([(0,-.05),(7,-.05),(7,-.0),(0,-.0)],plastic('floor','#d9c3cf',.7,0),(0,0,0),96)
for L in parts:
    for o in L: o.hide_viewport=True
queue=[]
for L in parts:
    k=max(1,len(L)//70);queue+=[L[i:i+k] for i in range(0,len(L),k)]+[None]*8
st={'i':0,'a':.0,'ready':0}
def view():
    for w in bpy.context.window_manager.windows:
        for a in w.screen.areas:
            if a.type=='VIEW_3D': return a
def go():
    a=view()
    if not a: return .3
    r=a.spaces.active.region_3d
    if not st['ready']:
        st['ready']=1;a.spaces.active.shading.type='MATERIAL';a.spaces.active.shading.use_scene_lights=True;a.spaces.active.shading.use_scene_world=True;a.spaces.active.overlay.show_extras=False;r.view_perspective='PERSP'
    st['a']+=.004;r.view_rotation=Euler((1.32,0,.25*math.sin(st['a']*6))).to_quaternion();r.view_location=(0,0,1.35);r.view_distance=11
    if st['i']<len(queue):
        q=queue[st['i']];st['i']+=1
        for o in q or []: o.hide_viewport=False;bpy.context.view_layer.objects.active=o
        a.tag_redraw();return .12
    a.tag_redraw();return None
bpy.app.timers.register(go,first_interval=2.5)
