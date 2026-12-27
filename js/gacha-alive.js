/* ===== 🐟🌸 Living things of the gacha room (owner 2026-12-27: "like the ones in games") =====
   Fish and petals are real models from Blender (tools/gacha-room/alive.py → assets/gacha/alive.json, fish.webp); they move
   in the vertex shader. Fish: a wave runs from head to tail, the body bends into turns, side fins paddle, and they swim
   real loops behind the window. Petals: swing and tumble down the wind, come to rest on the ground, fade. */
const KINDS = ['clown', 'yellow', 'blue', 'pink'], CAUSTIC = 'float ca(vec2 p,float t){float a=sin(p.x*3.1+t*1.3+sin(p.y*2.3+t*.7)*1.4),b=sin(p.y*3.7-t*1.1+sin(p.x*2.9-t*.9)*1.3);return pow(max(0.,1.-abs(a+b)*.55),3.);}';
export { CAUSTIC };
export function makeAlive({ T, pic, base, v }) {
    let data = null; const models = () => (data ||= fetch(`${base}alive.json?v=${v}`).then((r) => r.json()).catch((e) => { data = null; throw e; }));
    const time = { value: 0 }, shape = (d, k) => { const g = new T.BufferGeometry(), st = k ? 4 : 3, n = d.v.length / st, p = new Float32Array(n * 3), f = new Float32Array(n), u = new Float32Array(n * 2), at = KINDS.indexOf(k);
        for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) p[i * 3 + c] = d.v[i * st + c] / 1000; if (k) f[i] = d.v[i * st + 3] / 1000; const a = d.u[i * 2] / 4000, b = d.u[i * 2 + 1] / 4000; u[i * 2] = k ? (a + at % 2) / 2 : a; u[i * 2 + 1] = k ? (b + (at < 2 ? 1 : 0)) / 2 : b; }
        g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('uv', new T.BufferAttribute(u, 2)); g.setIndex(d.i); g.computeVertexNormals(); if (k) g.setAttribute('f', new T.BufferAttribute(f, 1)); return g; };

    /* ---- one fish; `glass`: only seen through the aquarium's window (its frame stands in front of it) ---- */
    const geo = {};
    function fish(kind, size, to, glass, order) {
        const u = { map: { value: null }, T: time, t: { value: Math.random() * 6 }, turn: { value: 0 }, tint: { value: new T.Vector3(1, 1, 1) } }, m = new T.ShaderMaterial({ uniforms: u, side: T.DoubleSide, alphaToCoverage: true,
            vertexShader: `attribute float f;uniform float t;uniform float turn;varying vec2 u;varying vec3 n;varying vec3 w;void main(){u=uv;vec3 p=position;float k=max(0.,.55-p.x),a=.012+.075*pow(k/1.5,1.6)*1.6,g=t-k*2.7;
                float z=sin(g)*a,s=cos(g)*a*2.7+turn*k*.5;p.z+=z-turn*k*k*.25;p.z+=f*(.1+.075*sin(t*.62));p.y+=abs(f)*.05*sin(t*.62+1.2);n=normalize(mat3(modelMatrix)*vec3(normal.x-normal.z*s,normal.y,normal.z));vec4 q=modelMatrix*vec4(p,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}`,
            fragmentShader: `uniform sampler2D map;uniform float T;uniform vec3 tint;varying vec2 u;varying vec3 n;varying vec3 w;${CAUSTIC}
                void main(){${glass ? 'vec3 e=cameraPosition;vec2 q=mix(e,w,(-2.96-e.z)/(w.z-e.z)).xy;if(abs(q.x)>7.6||q.y<.86||q.y>6.55||abs(fract((q.x-.95)/4.5+.5)-.5)*4.5<.135)discard;' : ''}
                vec4 c=texture2D(map,u);if(c.a<.4)discard;c.rgb/=c.a;vec3 N=normalize(n),V=normalize(cameraPosition-w);if(dot(N,V)<0.)N=-N;float up=N.y*.5+.5;
                vec3 o=c.rgb*(mix(vec3(.5,.62,.78),vec3(1.16,1.14,1.08),up)+${glass ? 'ca(w.xz*.8+w.y*.35,T)*up*.55' : '0.'});o+=pow(max(0.,dot(N,normalize(V+vec3(-.2,1.,.35)))),38.)*.4+pow(1.-max(0.,dot(N,V)),3.)*vec3(.1,.22,.3);
                ${glass ? 'o=mix(o,vec3(.1,.5,.76)*(.62+w.y*.09),smoothstep(-4.2,-12.5,w.z)*.8);' : ''}gl_FragColor=vec4(o*tint,smoothstep(.4,.62,c.a));}` });
        const o = new T.Mesh(new T.BufferGeometry(), m); o.scale.setScalar(size); o.rotation.order = 'YZX'; o.renderOrder = order; o.frustumCulled = false; o.visible = false; o.userData.keep = glass; to.add(o);
        Promise.all([pic('fish'), models()]).then(([t, d]) => { u.map.value = t; o.geometry = geo[kind] ||= shape(d[kind], kind); o.visible = true; }).catch(() => {});
        let was = null, yaw = 0, ph = Math.random() * 6;
        return (x, y, z, dt) => { // where it is now: it looks where it goes, and beats its tail as fast as it swims
            if (was) { const dx = x - was[0], dy = y - was[1], dz = z - was[2], l = Math.hypot(dx, dz); if (l > 1e-6) { const a = Math.atan2(-dz, dx); let q = a - yaw; q -= Math.round(q / 6.28318) * 6.28318; if (was[3]) yaw += q * Math.min(1, dt * 7); else yaw = a; const v = dt ? q * 1.5 : 0; u.turn.value += (Math.max(-.9, Math.min(.9, v)) - u.turn.value) * Math.min(1, dt * 5); o.rotation.set(u.turn.value * -.25, yaw, Math.atan2(dy, l) * .7); if (dt) ph += dt * (3.2 + Math.min(9, l / dt / size * 3.2)); u.t.value = ph; was[3] = 1; } }
            was = [x, y, z, was ? was[3] : 0]; o.position.set(x, y, z);
        };
    }
    /* ---- the aquarium: some that wander, a small school, and big dim ones far back ---- */
    function aquarium(to) {
        const big = [['clown', .62], ['yellow', .66], ['blue', .8], ['clown', .5], ['yellow', .52], ['blue', .62], ['clown', .44], ['blue', .5], ['yellow', .44], ['clown', .4]].map(([k, s], i) => ({ go: fish(k, s, to, true, -16), c: [-1, -4.6, -.8, -3, -1.4, -2, -5, 2, 3, 1][i], a: i > 6 ? 7 : 3.4 + (i % 3) * 1.1, w: (.13 + (i * 37 % 7) * .014) * (i % 2 ? 1 : -1), p: i * 2.3 + .4, y: i > 6 ? 5.75 + (i % 3) * .25 : 2.35 + (i * 1.13) % 3.1, z: -5.1 - (i % 4) * .75 })),
            far = [['blue', 1.5], ['yellow', 1.25]].map(([k, s], i) => ({ go: fish(k, s, to, true, -17), c: -1.5, a: 7, w: i ? -.06 : .07, p: 1 + i * 2.6, y: 4.6 - i * 1.3, z: -10.4 - i * .8 })),
            school = Array.from({ length: 16 }, (_, i) => ({ go: fish('pink', .24 + (i % 4) * .025, to, true, -16), l: (i % 8) * .055 + Math.random() * .05, y: ((i * 7) % 16 / 16 - .5) * 1.25, z: ((i * 5) % 16 / 16 - .5) * 1.1, p: Math.random() * 6 }));
        return (n, dt) => { const t = n / 1000; for (const f of [...big, ...far]) { const s = t * f.w + f.p; f.go(f.c + Math.sin(s) * f.a, f.y + Math.sin(s * 2.7 + f.p) * .35, f.z + Math.sin(s * 2) * 1.05, dt); }
            for (const f of school) { const s = t * .17 - f.l; f.go(-1.6 + Math.sin(s) * 5.4, 3.9 + Math.sin(s * 3.1) * .8 + f.y * (.8 + .25 * Math.sin(t * .6)) + Math.sin(t * 1.4 + f.p) * .05, -5 + Math.sin(s * 2) * 1.2 + f.z, dt); } };
    }
    /* ---- the little tank: three fish in the front of it (flat in depth, the tank's back is a picture) ---- */
    function tank(to) {
        const g = new T.Group(); g.position.z = .43; g.scale.z = .16; to.add(g); const all = [['clown', .2], ['yellow', .17], ['blue', .19]].map(([k, s], i) => ({ go: fish(k, s, g, false, -5), w: [.55, -.42, .36][i], p: i * 2.2, y: 1.4 + i * .19 }));
        return (n, dt) => { for (const f of all) { const s = n / 1000 * f.w + f.p; f.go(Math.sin(s) * .5, f.y + Math.sin(s * 2.6) * .05, Math.sin(s * 2) * .16, dt); } };
    }
    /* ---- petals: one mesh for all of them ---- */
    function petals({ count, z0, z1, wide = 23, size = 1 }) {
        const m = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { T: time, z: { value: new T.Vector2(z0, z1) }, W: { value: wide }, S: { value: size }, tint: { value: new T.Vector3(1, 1, 1) } },
            vertexShader: `attribute vec4 a;uniform float T;uniform float W;uniform float S;uniform vec2 z;varying vec3 n;varying vec3 w;varying vec3 c;
                mat3 rx(float q){float s=sin(q),k=cos(q);return mat3(1.,0.,0.,0.,k,s,0.,-s,k);}mat3 ry(float q){float s=sin(q),k=cos(q);return mat3(k,0.,-s,0.,1.,0.,s,0.,k);}mat3 rz(float q){float s=sin(q),k=cos(q);return mat3(k,s,0.,-s,k,0.,0.,0.,1.);}
                void main(){float L=11.+8.*a.w,c0=fract(T/L+a.y),t=T-max(0.,c0-.78)*L,fall=min(1.,c0/.78),air=1.-smoothstep(.95,1.,fall),h=fract(a.w*7.3),e=a.y*40.;
                float g=sin(t*.31)*1.5+sin(t*.83+1.)*.55+sin(t*1.9)*.12,sw=sin(t*(1.5+h)+e); // the wind blows for all of them, each swings by itself
                vec3 p=vec3(mod(a.x*W+t*.55+g*(.6+.5*h)+sw*.42,W)-W*.5,7.4*(1.-fall)+.035+abs(sw)*.12*air,mix(z.x,z.y,a.z)+cos(t*(1.1+h)+e)*.35);
                float roll=mix(1.5708,sw*1.15+(h>.45?t*(1.2+h*1.6):.5)+e,air),yaw=e*3.+t*.7*h,tilt=cos(t*(1.5+h)+e)*.8*air;mat3 R=ry(yaw)*rz(tilt)*rx(roll);
                float s=S*(.2+.15*h)*smoothstep(0.,.03,c0)*(1.-smoothstep(.95,1.,c0));vec3 q=p+R*(position*s);n=R*normal;w=q;c=mix(mix(vec3(1.,.5,.68),vec3(1.,.62,.76),h),mix(vec3(1.,.84,.9),vec3(1.,.93,.96),h),smoothstep(0.,.75,uv.y));gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`,
            fragmentShader: 'uniform vec3 tint;varying vec3 n;varying vec3 w;varying vec3 c;void main(){vec3 N=normalize(n),V=normalize(cameraPosition-w);if(dot(N,V)<0.)N=-N;vec3 L=normalize(vec3(-.45,.8,.45));float d=dot(N,L);vec3 o=c*(.8+.24*max(0.,d))+c*c*.2*max(0.,-d);gl_FragColor=vec4(o*tint,1.);}' });
        const o = new T.Mesh(new T.BufferGeometry(), m); o.frustumCulled = false; o.renderOrder = -3; o.visible = false;
        models().then((d) => { const one = shape(d.petal), P = one.attributes.position, k = P.count, g = new T.BufferGeometry(), out = { position: 3, normal: 3, uv: 2 }, ix = one.index.array, idx = new Uint32Array(ix.length * count), sd = new Float32Array(k * count * 4);
            for (const n in out) { const s = one.attributes[n].array, b = new Float32Array(s.length * count); for (let i = 0; i < count; i++) b.set(s, i * s.length); g.setAttribute(n, new T.BufferAttribute(b, out[n])); }
            for (let i = 0; i < count; i++) { const r = [0, 0, 0, 0].map(Math.random); for (let j = 0; j < k; j++) sd.set(r, (i * k + j) * 4); for (let j = 0; j < ix.length; j++) idx[i * ix.length + j] = ix[j] + i * k; } g.setAttribute('a', new T.BufferAttribute(sd, 4)); g.setIndex(new T.BufferAttribute(idx, 1)); o.geometry = g; o.visible = true; }).catch(() => {});
        return o;
    }
    return { time, aquarium, tank, petals };
}
