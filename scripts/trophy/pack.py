"""blender -b classic.blend -P pack.py -- out.gz : one small file for js/event/trophy.js.
[u32 json length][json][per part: x,y,z u16 delta (low bytes, high bytes) | normals i8 xyz | indices u32 delta zigzag as 3 byte planes] gzip"""
import bpy,sys,json,struct,gzip,math
out=sys.argv[-1];parts=[];blob=bytearray();icon=None
def planes(a,n):
    for k in range(n): blob.extend(bytes((x>>(8*k))&255 for x in a))
for o in bpy.data.objects:
    if o.type=='EMPTY': icon=[list(r) for r in o.matrix_world];continue
    me=o.data;me.calc_loop_triangles();cn=me.corner_normals;W=o.matrix_world;N=W.to_3x3().normalized();uv=me.uv_layers.active
    seen={};V=[];Q=[];U=[];I=[]
    for t in me.loop_triangles:
        for l in t.loops:
            v=me.loops[l].vertex_index;n=N@cn[l].vector;q=tuple(max(-127,min(127,round(c*127))) for c in (n.x,n.z,-n.y));u=tuple(round(c) for c in uv.data[l].uv) if o.name=='plate' else ()
            k=(v,tuple(c//6 for c in q),u)
            if k not in seen:
                seen[k]=len(V);p=W@me.vertices[v].co;V.append((p.x,p.z,-p.y));Q.append(q);U.append(u)
            I.append(seen[k])
    lo=[min(p[a] for p in V) for a in range(3)];sc=max(max(p[a] for p in V)-lo[a] for a in range(3))/16383
    parts.append(dict(m=me.materials[0].name,v=len(V),i=len(I),lo=[round(x,5) for x in lo],s=sc,**({'uv':[c for u in U for c in u]} if o.name=='plate' else {})))
    zz=lambda d:(d<<1)^(d>>31)
    for a in range(3):
        q=[round((p[a]-lo[a])/sc) for p in V];planes([zz(q[i]-(q[i-1] if i else 0)) for i in range(len(q))],2)
    for a in range(3): blob.extend((x[a]&255) for x in Q)
    planes([zz(I[i]-(I[i-1] if i else 0)) for i in range(len(I))],3)
m=icon;j=json.dumps(dict(parts=parts,icon=[round(x,5) for x in (m[0][3],m[2][3],-m[1][3])]),separators=(',',':')).encode()
d=gzip.compress(struct.pack('<I',len(j))+j+bytes(blob),9);open(out,'wb').write(d);print('PACK',sum(p['v'] for p in parts),sum(p['i'] for p in parts)//3,len(d))
