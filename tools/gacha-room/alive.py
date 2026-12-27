# alive.py <out folder> : four fish and a petal as real models, for the page to move. Each fish: body, fins, eyes; its colours are rendered from the side.
import sys,os;sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from items import *
from items import _fish
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def curve(P,x): # smooth line through (x,y) points
    xs,ys=zip(*P);n=len(xs);m=[0]*n
    for i in range(n): m[i]=((ys[min(i+1,n-1)]-ys[max(i-1,0)])/(xs[min(i+1,n-1)]-xs[max(i-1,0)]))
    i=np.clip(np.searchsorted(xs,x)-1,0,n-2);xs,ys,m=map(np.array,(xs,ys,m));h=xs[i+1]-xs[i];t=np.clip((x-xs[i])/h,0,1);return (2*t**3-3*t*t+1)*ys[i]+(t**3-2*t*t+t)*h*m[i]+(-2*t**3+3*t*t)*ys[i+1]+(t**3-t*t)*h*m[i+1]
mixc=lambda m,a,b:a*(1-m[...,None])+b*m[...,None]
FISH=dict(
 clown=dict(top=[(-.62,.10),(-.4,.17),(-.05,.33),(.3,.33),(.55,.2),(.7,.02)],bot=[(-.62,-.10),(-.4,-.17),(-.05,-.31),(.3,-.31),(.55,-.2),(.7,-.05)],w=.17,eye=(.46,.07,.075),
  tail=[(-.58,.09),(-.72,.2),(-.9,.25),(-1.02,.18),(-1.05,0),(-1.02,-.18),(-.9,-.25),(-.72,-.2),(-.58,-.09)],dor=[(.32,.3),(.22,.46),(.02,.5),(-.12,.41),(-.26,.47),(-.42,.4),(-.5,.13),(0,.25)],ana=[(-.05,-.28),(-.14,-.45),(-.32,-.46),(-.46,-.32),(-.46,-.12)],pel=[(.2,-.28),(.14,-.52),(.02,-.55),(-.02,-.3)],pec=(.2,-.06,.3)),
 yellow=dict(top=[(-.55,.07),(-.42,.2),(-.1,.5),(.2,.48),(.48,.2),(.62,.06),(.78,-.04)],bot=[(-.55,-.07),(-.42,-.2),(-.1,-.47),(.2,-.44),(.48,-.24),(.62,-.13),(.78,-.09)],w=.115,eye=(.45,.08,.066),
  tail=[(-.52,.06),(-.7,.2),(-.92,.34),(-.86,.1),(-.84,0),(-.86,-.1),(-.92,-.34),(-.7,-.2),(-.52,-.06)],dor=[(.3,.4),(.18,.66),(-.1,.74),(-.4,.62),(-.5,.36),(-.46,.12),(0,.4)],ana=[(.14,-.42),(0,-.62),(-.26,-.66),(-.46,-.46),(-.46,-.12),(-.1,-.4)],pel=[(.26,-.38),(.12,-.6),(.08,-.6),(.12,-.4)],pec=(.22,-.02,.26)),
 blue=dict(top=[(-.6,.06),(-.45,.15),(-.1,.36),(.25,.36),(.52,.19),(.72,-.01)],bot=[(-.6,-.06),(-.45,-.15),(-.1,-.35),(.25,-.33),(.52,-.2),(.72,-.07)],w=.13,eye=(.48,.06,.07),
  tail=[(-.56,.05),(-.74,.2),(-1.0,.36),(-.92,.1),(-.9,0),(-.92,-.1),(-1.0,-.36),(-.74,-.2),(-.56,-.05)],dor=[(.36,.3),(.24,.46),(-.1,.52),(-.4,.42),(-.52,.24),(-.5,.1),(0,.3)],ana=[(.06,-.32),(-.06,-.45),(-.36,-.42),(-.52,-.24),(-.5,-.1),(-.1,-.3)],pel=[(.24,-.3),(.1,-.47),(.06,-.44),(.12,-.32)],pec=(.26,-.05,.26)),
 pink=dict(top=[(-.6,.05),(-.4,.11),(0,.22),(.3,.21),(.55,.11),(.7,.0)],bot=[(-.6,-.05),(-.4,-.11),(0,-.2),(.3,-.19),(.55,-.12),(.7,-.05)],w=.105,eye=(.5,.035,.058),
  tail=[(-.57,.04),(-.75,.16),(-1.12,.33),(-.9,.08),(-.86,0),(-.9,-.08),(-1.12,-.33),(-.75,-.16),(-.57,-.04)],dor=[(.3,.18),(.26,.42),(.2,.36),(0,.34),(-.25,.36),(-.42,.26),(-.42,.09),(0,.18)],ana=[(-.06,-.18),(-.16,-.34),(-.38,-.32),(-.4,-.1)],pel=[(.22,-.17),(.06,-.42),(.04,-.36),(.1,-.18)],pec=(.24,-.04,.22)))
def paint(k,x,y): # colour of a body point
    n=.94+.1*np.sin(x*97+np.sin(y*61)*1.3)*np.sin(y*88)
    if k=='clown':
        o=mixc(smooth(-.35,.35,y),C('#ff8a1c'),C('#f0520a'));bands=[(.31,.055,.03),(-.12,.065,.05),(-.52,.035,0)]
        for c,w,b in bands: d=np.abs(x-c-b*np.cos(y*9)+.05*y);o=mixc(1-smooth(w+.022,w+.034,d),o,C('#141014'));o=mixc(1-smooth(w-.004,w+.008,d),o,C('#fffaf2'))
    elif k=='yellow': o=mixc(smooth(-.5,.5,y),C('#ffc400'),C('#ffe21c'));o=mixc((1-smooth(.008,.016,np.abs(y)))*smooth(-.56,-.5,x)*(1-smooth(-.42,-.38,x)),o,C('#ffffff'))
    elif k=='blue':
        o=mixc(smooth(-.35,.35,y),C('#2f86ff'),C('#0f47d8'));u=(x+.05)/.5;v=(y-.05)/.25;r=np.hypot(u,v);m=(1-smooth(.95,1.08,r))*smooth(.42,.55,np.hypot((x+.08)/.52,(y+.03)/.24));m=np.maximum(m*smooth(-.17,-.11,y),(1-smooth(.03,.07,np.abs(y-.02-.1*(x+.35))))*(1-smooth(-.32,-.22,x))*smooth(-.6,-.55,x));m=np.maximum(m,smooth(.3,.42,x)*(1-smooth(.05,.1,np.abs(y-.1)))*(1-smooth(.44,.54,x)));o=mixc(m,o,C('#0b0d26'));o=mixc(1-smooth(-.6,-.52,x),o,C('#ffd21c'))
    else: o=mixc(smooth(-.2,.2,y),C('#ffb0a0'),C('#ff4f8f'));o=mixc(1-smooth(-.5,.1,x),o,C('#b05cff'));o=mixc((1-smooth(.012,.024,np.abs(y-.02-.12*(x-.45))))*smooth(.14,.3,x),o,C('#ffd86b'))
    return np.clip(o*n[...,None],0,1)
FIN=dict(clown=('#ff8a1c','#1a1216'),yellow=('#ffd400','#ffb800'),blue=('#1f5ef0','#0b0d26'),pink=('#ff7ab0','#b05cff'));TAIL=dict(FIN,blue=('#ffd21c','#ff9d00'),yellow=('#ffd400','#fff0a0'))
def outline(P,n=10): # smooth closed line
    q=[V((*p,0)) for p in P];o=[]
    for i in range(len(q)):
        a,b,c,d=q[i-1],q[i],q[(i+1)%len(q)],q[(i+2)%len(q)]
        for j in range(n): t=j/n;o.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return o
def fin(P,k,cols,root): # fine flat fin for the picture: rays, a dark rim, thinner toward the edge
    from mathutils.geometry import tessellate_polygon
    O=outline(P);cx,cy=root;m=N('fin%s%d'%(k,len(bpy.data.materials))).set(Roughness=.5);q=m.coord();sp=m.n('SeparateXYZ');m.l(q,sp.inputs[0]);at=m.n('Math',operation='ARCTAN2')
    sx=m.n('Math',operation='SUBTRACT');sx.inputs[1].default_value=cx;m.l(sp.outputs[0],sx.inputs[0]);sy=m.n('Math',operation='SUBTRACT');sy.inputs[1].default_value=cy;m.l(sp.outputs[2],sy.inputs[0]);m.l(sy.outputs[0],at.inputs[0]);m.l(sx.outputs[0],at.inputs[1]);w=m.n('Math',operation='SINE');mu=m.n('Math',operation='MULTIPLY');mu.inputs[1].default_value=58;m.l(at.outputs[0],mu.inputs[0]);m.l(mu.outputs[0],w.inputs[0])
    a=m.n('Attribute',attribute_name='edge');c=m.n('Mix',data_type='RGBA');m.l(m.ramp(a.outputs['Fac'],(.0,cols[1]),(.16,cols[1]),(.3,cols[0])),c.inputs['A']);d=m.n('Mix',data_type='RGBA',blend_type='MULTIPLY');d.inputs['Factor'].default_value=1;m.l(m.ramp(a.outputs['Fac'],(.0,cols[1]),(.16,cols[1]),(.3,cols[0])),d.inputs['A']);m.l(m.ramp(w.outputs[0],(0,'#b8b8b8'),(.6,'#ffffff')),d.inputs['B']);m.l(d.outputs['Result'],m.b.inputs['Base Color'])
    x0,x1=min(p.x for p in O),max(p.x for p in O);y0,y1=min(p.y for p in O),max(p.y for p in O);n=90;vs=[];ix={};fs=[];ed=[]
    X_=np.array([(p.x,p.y) for p in O]);g=np.stack(np.meshgrid(np.linspace(x0,x1,n),np.linspace(y0,y1,n)),-1).reshape(-1,2);ins=np.zeros(len(g),bool);j=len(X_)-1
    for i in range(len(X_)):
        a_,b_=X_[i],X_[j];c_=((a_[1]>g[:,1])!=(b_[1]>g[:,1]))&(g[:,0]<(b_[0]-a_[0])*(g[:,1]-a_[1])/((b_[1]-a_[1]) or 1e-9)+a_[0]);ins^=c_;j=i
    dd=np.min(np.hypot(g[:,None,0]-X_[None,:,0],g[:,None,1]-X_[None,:,1]),1);near=ins|(dd<1.2*max(x1-x0,y1-y0)/n);snap=g.copy();far=np.argmin(np.hypot(g[:,None,0]-X_[None,:,0],g[:,None,1]-X_[None,:,1]),1);snap[~ins]=X_[far[~ins]];dd[~ins]=0
    v=[(p[0],0,p[1]) for p in snap];f=[(r*n+c_,r*n+c_+1,(r+1)*n+c_+1,(r+1)*n+c_) for r in range(n-1) for c_ in range(n-1) if all(near[q_] for q_ in(r*n+c_,r*n+c_+1,(r+1)*n+c_+1,(r+1)*n+c_))]
    o=mesh('fin',v,f,m.m,True);at=o.data.color_attributes.new('edge','FLOAT_COLOR','POINT');s=np.clip(dd/.16,0,1);at.data.foreach_set('color',np.repeat(np.c_[s,s,s,np.ones(len(s))],1,0).ravel());return O
PEC=(-.98,-.72) # where the side fin lies in the picture
def grid(P,root,nx,out,flag=0,uvat=None): # coarse fin for the page: a fan strip from its root line to its rim, bending with the body
    O=outline(P,4);b=len(out['v']);cx,cy=root;m=4
    for p in O:
        for j in range(m+1): t=j/m;x,y=cx+(p.x-cx)*t,cy+(p.y-cy)*t;out['v'].append((x,y,0,flag*t));out['u'].append((x,y) if uvat is None else (x-uvat[0],y-uvat[1]))
    k=len(O)
    for i in range(k):
        for j in range(m): a,b2,c,d=b+i*(m+1)+j,b+((i+1)%k)*(m+1)+j,b+((i+1)%k)*(m+1)+j+1,b+i*(m+1)+j+1;out['f']+=[(a,b2,c),(a,c,d)]
out_=sys.argv[-1];os.makedirs(out_,exist_ok=True);res={}
VX,VY=2.6,1.8
for k,F in FISH.items():
    s=reset();s.render.resolution_x,s.render.resolution_y=1040,720;s.cycles.samples=64;s.render.film_transparent=True;s.view_settings.view_transform='Standard';s.view_settings.look='None'
    prefs=None;bpy.ops.object.camera_add(location=(0,-6,0),rotation=(PI/2,0,0));c=bpy.context.object;c.data.type='ORTHO';c.data.ortho_scale=VX;s.camera=c;world('#ffffff',.72);area((-1.5,5,5),(0,0,0),4,4,130)
    x0,x1=F['top'][0][0],F['top'][-1][0]
    def body(nx,na):
        v=[];X=x0+(x1-x0)*(1-np.cos(np.linspace(0,PI,nx)*1.0))/2;T_,B_=curve(F['top'],X),curve(F['bot'],X);L=(X-x0)/(x1-x0);wd=F['w']*np.sin(PI*np.clip(L*.93+.045,0,1))**.62*(.45+.55*smooth(0,.5,L));e=np.minimum(1,((1-L)/.06))**.5;mid=(T_+B_)/2;h=(T_-B_)/2*e
        for i in range(nx):
            for j in range(na): a=2*PI*j/na;ca,sa=math.cos(a),math.sin(a);v.append((X[i],mid[i]+h[i]*math.copysign(abs(sa)**.92,sa),wd[i]*e[i]*math.copysign(abs(ca)**1.12,ca)))
        f=[(i*na+j,i*na+(j+1)%na,(i+1)*na+(j+1)%na,(i+1)*na+j) for i in range(nx-1) for j in range(na)];return v,f+[tuple(range(na))[::-1],tuple((nx-1)*na+j for j in range(na))]
    v,f=body(420,240);o=mesh('b',[T3(*p) for p in v],f,None,True);xy=np.array(v);col=paint(k,xy[:,0],xy[:,1]);lin=np.where(col<=.04045,col/12.92,((col+.055)/1.055)**2.4);at=o.data.color_attributes.new('c','FLOAT_COLOR','POINT');at.data.foreach_set('color',np.c_[lin,np.ones(len(lin))].ravel().astype(np.float32));m=N('skin').set(Roughness=.38,Coat_Weight=.25);a=m.n('Attribute',attribute_name='c');m.l(a.outputs['Color'],m.b.inputs['Base Color'])
    vo=m.n('TexVoronoi');vo.inputs['Scale'].default_value=34;mp=m.coord('Object',(1,1,1.25));m.l(mp,vo.inputs['Vector']);m.bump(vo.outputs['Distance'],.006,.45);o.data.materials.append(m.m)
    ex,ey,er=F['eye'];wz=F['w'];ball(er,plastic('ew','#fff6d8' if k!='blue' else '#ffe9a0',.2,1),ex,ey,wz*.66,1,32,1,.7);ball(er*.66,plastic('eb','#07070c',.05,1),ex+.004,ey,wz*.66+er*.4,1,32,1,.5);ball(er*.2,glow('hi','#ffffff',2),ex+er*.22,ey+er*.25,wz*.66+er*.75)
    mz=F['top'][-1][1];tube([(ex+.1,ey-.13,wz*.8),(ex+.15,ey-.12,wz*.62),(x1-.005,mz-.025,0.03)],.005,plastic('mo','#5a2a20',.6,0));tube([(ex-.13,ey+.1,wz*.93),(ex-.165,ey-.03,wz*1.0),(ex-.14,ey-.16,wz*.9)],.0045,plastic('gi','#7a3a20' if k!='blue' else '#0b1a5a',.7,0))
    G=dict(v=[],u=[],f=[]);bv,bf=body(26,16)
    G['v']+=[(*p,0) for p in bv];G['u']+=[(p[0],p[1]) for p in bv]
    for q in bf:
        for i in range(1,len(q)-1): G['f'].append((q[0],q[i],q[i+1]))
    # keep the picture's outline inside the painted part: pull texture places a little inward
    for part,root in(('tail',(-.56,0)),('dor',(-.05,.1)),('ana',(-.18,-.08)),('pel',(.16,-.2))):
        P=F[part];fin(P,k+part,TAIL[k] if part=='tail' else FIN[k],root if part!='tail' else (-.35,0));grid(P,root if part!='tail' else (-.52,0),0,G)
    px,py,pl=F['pec'];PP=[(0,.03),(-.4*pl,.42*pl),(-.95*pl,.4*pl),(-1.1*pl,.0),(-.85*pl,-.34*pl),(-.35*pl,-.24*pl),(0,-.03)]
    fin([(x+PEC[0]+pl,y+PEC[1]) for x,y in PP],k+'pec',FIN[k],(PEC[0]+pl,PEC[1]))
    for side in(1,-1):
        b=len(G['v']);grid(PP,(0,0),0,G,side,(-PEC[0]-pl,-PEC[1]))
        for i in range(b,len(G['v'])): x,y,z,w=G['v'][i];G['v'][i]=(x+px,y+py,side*(F['w']*.93),w)
    s.render.filepath=f'{out_}/{k}.png';bpy.ops.render.render(write_still=True);res[k]=dict(v=[round(q*1000) for p in G['v'] for q in p],u=[round((q[0]/VX+.5)*4000) if i==0 else round((q[1]/VY+.5)*4000) for q in G['u'] for i in(0,1)],i=[q for t in G['f'] for q in t]);print('FISH',k,len(G['v']),len(G['f']))
# the petal: the same curved sheet as the still one, coarser
n=6;v=[];u=[]
for i in range(n+1):
    t=i/n;w=.3*math.sin(PI*min(1,t*.8+.03))**.8
    for j in range(n+1): s_=j/n*2-1;v+=[round(1000*q) for q in(s_*w,t*.8-.4-.12*max(0,1-abs(s_)*3)*max(0,t-.8)*5,.17*s_*s_+.14*math.sin(t*PI))];u+=[round(4000*q) for q in(s_*w/.6+.5,t)]
res['petal']=dict(v=v,u=u,i=[q for i in range(n) for j in range(n) for q in(i*(n+1)+j,i*(n+1)+j+1,(i+1)*(n+1)+j+1,i*(n+1)+j,(i+1)*(n+1)+j+1,(i+1)*(n+1)+j)])
ks=list(FISH)
json.dump(res,open(f'{out_}/alive.json','w'),separators=(',',':'))
