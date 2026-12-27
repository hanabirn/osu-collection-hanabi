/* ===== 🛋️ The visitor's own gacha room (owner 2026-12-27) =====
   Everything that can stand in the scene of js/gacha.js, bought with coins. Prices and ownership are the server's
   (netlify/functions/gacha.js SHOP). Names: js/i18n gacha_i_<id>. Kinds: room, rug, prop (left or middle), wall, top.
   All of it is made and lit in Blender (path traced; scripts in tools/gacha-room/) from the very place this page's camera
   stands. A room is two pictures: room-<id> without the machine and shelf, laid on the inside of a box, and set-<id>, laid
   on the page's own machine and shelf, so capsules, knob and CDs still move behind and in front of them. A thing is one
   picture standing where it was made, plus the small parts the page moves (hands, fish, bubbles, light). */
import { RECT, SET, V } from './gacha-art.js';
import { makeAlive, CAUSTIC } from './gacha-alive.js';
const POP = ['#ff5fa8', '#5aa9ff', '#4fd88f', '#ffb13b', '#a77bff', '#ff6b5a'], BASE = 'assets/gacha/', HW = .72, HH = .36, D = 15.4415, WZ = -3.2;
// how each room lights what is not in its own picture: the things (a tint), and the capsules, knob and CDs (sun colour, sun, ambient)
const MOOD = {
    plain: [[1, .97, .95], '#fff0e2', 2.3, .45], arcade: [[.74, .64, 1], '#c9b0ff', 1.5, .4], washitsu: [[1, .92, .78], '#ffe6c0', 2, .42], city: [[.7, .64, .76], '#ffd9c0', 1.3, .3],
    space: [[.88, .97, 1.05], '#eaf2ff', 2.1, .45], sakura: [[1.06, 1.06, 1.04], '#fff6e8', 2.6, .5], candy: [[1.05, 1.02, 1.03], '#fff4f4', 2.5, .5], cabin: [[.92, .74, .56], '#ffc890', 1.7, .32], aquarium: [[.62, .84, 1], '#bfe8ff', 1.7, .38],
};
const LIT = /^(neon|equalizer|fairy|lantern|moon)/; // these shine by themselves: the room barely tints them
const PLACE = { left: [-5.5, .3], mid: [-.75, .1] }, PHONE = { left: [-5.35, -.4], mid: [-.85, -.4] }, TURN = -.22, FIT = { neonname: .78, neonrainbow: .84, equalizer: .92, poster: .96 }; // the wall between machine and shelf is 2.2 wide // props were made at `mid`, turned a little

export function makeRoom({ T, dot, best, mood }) {
    const eye = new T.PerspectiveCamera(28, 1, .1, 100); eye.position.set(0, 3.25, D); eye.lookAt(0, 2.55, 0); eye.updateMatrixWorld(); const v0 = eye.matrixWorldInverse.clone();
    const pics = new Map(), pic = (n, keep = true) => { if (pics.has(n)) return pics.get(n); const p = new Promise((ok, no) => { const i = new Image(); i.onload = () => { const t = new T.Texture(i); t.anisotropy = 8; t.premultiplyAlpha = true; t.needsUpdate = true; ok(t); }; i.onerror = () => { pics.delete(n); no(new Error(n)); }; i.src = `${BASE}${n}.webp?v=${V}`; }); if (keep) pics.set(n, p); return p; };
    const Alive = makeAlive({ T, pic, base: BASE, v: V }), blank = new T.Texture(), root = new T.Group(), bits = new T.Group(); root.add(bits);

    /* ---- a picture laid back on whatever stands there, from the place it was seen from ---- */
    const laid = (r, o = {}) => new T.ShaderMaterial({ uniforms: { map: { value: blank }, v0: { value: v0 }, r: { value: r }, tint: { value: new T.Vector3(1, 1, 1) } }, ...o,
        vertexShader: 'uniform mat4 v0;varying vec3 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=(v0*w).xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
        fragmentShader: `uniform sampler2D map;uniform float r[4];uniform vec3 tint;varying vec3 p;void main(){vec2 u=vec2(p.x/-p.z/${HW},p.y/-p.z/${HH})*.5+.5;u=(u-vec2(r[0],r[1]))/vec2(r[2]-r[0],r[3]-r[1]);vec4 c=texture2D(map,clamp(u,.0008,.9992));gl_FragColor=vec4(c.rgb*tint,c.a);}` });
    const wall = laid([0, 0, 1, 1], { side: 1, depthWrite: false }), air = { value: 0 }, skin = laid(SET, { side: T.DoubleSide });
    // the wind in the garden (1: treetops sway, light runs over the grass) and the water in the aquarium (2: weeds sway, light plays on the floor)
    wall.uniforms.A = air; wall.uniforms.T = Alive.time; wall.fragmentShader = `uniform sampler2D map;uniform float A;uniform float T;varying vec3 p;${CAUSTIC}
        float tree(vec2 u,vec2 c,vec2 r){return 1.-smoothstep(.5,1.,length((u-c)/r));}
        void main(){vec2 u=vec2(p.x/-p.z/${HW},p.y/-p.z/${HH})*.5+.5;u=clamp(1.-abs(1.-abs(u)),.0008,.9992);float k=1.; // past the picture's edge (a phone sees more floor) it goes on mirrored
        
        if(A>.5&&A<1.5){float m=max(max(tree(u,vec2(.195,.68),vec2(.12,.15)),tree(u,vec2(.485,.7),vec2(.09,.14))),tree(u,vec2(.775,.7),vec2(.11,.15))),g=smoothstep(.36,.2,u.y),w=.6+.4*sin(T*.31+1.);
            k+=g*.13*smoothstep(.2,1.,sin(u.x*8.-u.y*11.-T*.85+sin(u.x*23.+u.y*31.)*.5))*w;u+=vec2(sin(T*1.1+u.x*22.+u.y*14.)+.45*sin(T*2.6+u.y*95.+u.x*60.),.5*sin(T*1.5+u.x*48.))*.0016*m*w;}
        if(A>1.5){vec2 q=vec2((u.x-.5)*26.5,3.25+18.42*((u.y-.5)*.72-.0453));float m=smoothstep(.95,2.2,q.y)*(1.-smoothstep(5.,6.3,q.y))*smoothstep(.16,.6,abs(fract((q.x-.95)/4.5+.5)-.5)*4.5)*smoothstep(7.5,7.,abs(q.x));
            k+=ca(vec2(u.x*9.,u.y*17.),T)*.3*smoothstep(.27,.12,u.y);u.x+=sin(T*.9+q.y*1.5+q.x*.9)*.0032*m;}
        gl_FragColor=vec4(texture2D(map,u).rgb*k,1.);}`;
    const shell = new T.Mesh(new T.BoxGeometry(15.4, 6.9, 19).translate(0, 3.45, WZ + 9.5), wall); shell.renderOrder = -20; root.add(shell);

    /* ---- a thing: its picture on an upright plane at its own depth; it may sway, hang or flicker ---- */
    const corner = (u, v, z) => { const d = new T.Vector3((u * 2 - 1) * HW, (v * 2 - 1) * HH, -1).applyQuaternion(eye.quaternion); return d.multiplyScalar((z - D) / d.z).add(eye.position); };
    const upright = (r, z, ox = 0, oy = 0) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([[0, 1], [2, 1], [0, 3], [2, 3]].flatMap(([i, j]) => { const c = corner(r[i], r[j], z); return [c.x - ox, c.y - oy, 0]; })), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2)); g.setIndex([0, 1, 3, 0, 3, 2]); return g; };
    const cut = (o = {}) => new T.ShaderMaterial({ transparent: true, depthWrite: false, premultipliedAlpha: true, side: T.DoubleSide, uniforms: { map: { value: blank }, tint: { value: new T.Vector3(1, 1, 1) }, k: { value: 1 }, sway: { value: 0 }, lean: { value: 0 }, bar: { value: new Array(9).fill(2) } }, ...o,
        vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        // sway: a plant (its head moves, its pot stands still); lean: things on strings (their ends swing)
        fragmentShader: 'uniform sampler2D map;uniform vec3 tint;uniform float k;uniform float sway;uniform float lean;uniform float bar[9];varying vec2 u;void main(){vec2 q=u;q.x+=sway*pow(max(0.,u.y-.35),2.)+lean*sin(u.x*19.)*(1.-u.y);if(BARS&&u.y>bar[int(clamp(u.x*9.,0.,8.))])discard;vec4 c=texture2D(map,q);gl_FragColor=vec4(c.rgb*tint*k,c.a);}'.replace('BARS', o.bars ? 'true' : 'false') });
    const cutOf = (bars) => { const m = cut(bars ? { bars: true } : {}); delete m.bars; return m; };
    const natural = (n) => { const r = RECT[n]; return [(r[2] - r[0]) * 2 * HW * D, (r[3] - r[1]) * 2 * HH * D]; };
    const bit = (n, w, to, order = -5) => { const [a, b] = natural(n), m = cutOf(), o = new T.Mesh(new T.PlaneGeometry(w, w * b / a), m); o.renderOrder = order; o.frustumCulled = false; to.add(o); pic(n).then((t) => { m.uniforms.map.value = t; }).catch(() => {}); o.userData.m = m; return o; };
    const glow = (c, s, x, y, z, to, op = .5) => { const p = new T.Sprite(new T.SpriteMaterial({ map: dot, color: c, opacity: op, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); if (Array.isArray(s)) p.scale.set(s[0], s[1], 1); else p.scale.set(s, s, 1); p.position.set(x, y, z); p.renderOrder = -4; to.add(p); return p; };
    const box = (w, h, d, c, x, y, z, to) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: c, toneMapped: false })); o.position.set(x, y, z); o.renderOrder = -4; to.add(o); return o; };
    const beat = (n, ms, sharp = 1) => Math.max(0, Math.sin(n / ms)) ** sharp;

    // the parts that move, in the thing's own measures (the floor or the hook is 0,0,0); `m` is the picture's material
    const LIVE = {
        plant: (g, m) => (n) => { m.uniforms.sway.value = Math.sin(n / 1500) * .014; },
        lamp: (g) => { const a = glow('#ffb45a', 3.4, 0, 2.65, .3, g, .4); return (n) => { a.material.opacity = .38 + Math.sin(n / 900) * .04; }; },
        speaker: (g) => { const a = [[.68, 1.5], [1.58, 1]].map(([y, s]) => glow('#ff5fa8', s, 0, y, .6, g, 0)); return (n) => a.forEach((s, i) => { s.material.opacity = beat(n, 150 + i * 40, 6) * .34; }); },
        keys: (g) => { const a = [0, 1, 2, 3].map((i) => glow(i % 3 ? '#ff5fa8' : '#ffffff', .75, (i - 1.5) * .4, 1.02, .3, g, 0)); return (n) => a.forEach((s, i) => { s.material.opacity += (([0, 2, 1, 3, 2, 0, 3, 1][Math.floor(n / 230) % 8] === i ? .75 : 0) - s.material.opacity) * .3; }); },
        tablet: (g) => { const a = glow('#ff5fa8', .4, .2, 1.13, .12, g, .5); return (n) => { const q = (n / 1100) % 1; a.scale.setScalar(.2 + q * .55); a.material.opacity = (1 - q) * .7; }; },
        turntable: (g) => { const a = Array.from({ length: 12 }, (_, i) => glow(POP[i % 6], .26, (i - 5.5) * .14, .78, .25, g, .4)); return (n) => a.forEach((s, i) => { s.material.opacity = beat(n + i * 260, 330, 2) * .9; }); },
        vending: (g) => { const a = glow('#a8d4ff', 3, 0, 2, .9, g, .16); return (n) => { a.material.opacity = .15 + (Math.sin(n / 97) > .985 ? -.08 : 0) + Math.sin(n / 1900) * .02; }; },
        cabinet: (g) => { const a = glow('#8f9bff', 2.4, 0, 1.8, .7, g, .2); return (n) => { a.material.opacity = .16 + beat(n, 240, 3) * .12; a.material.color.set(POP[Math.floor(n / 1500) % 6]); }; },
        rocket: (g) => { const a = glow('#ff9d2e', 1.5, 0, .2, .4, g, .6), b = glow('#ffe08a', .7, 0, .26, .45, g, .7); return (n) => { a.material.opacity = .5 + Math.sin(n / 60) * .14; b.scale.setScalar(.65 + Math.sin(n / 45) * .1); }; },
        popcorn: (g) => { const a = Array.from({ length: 6 }, (_, i) => { const o = bit('kernel', .1, g); o.userData.i = i; return o; }); return (n) => a.forEach((o, i) => { const q = (n / 1100 + i / 6) % 1; o.position.set(.12 + Math.sin(i * 2.4 + Math.floor(n / 1100 + i / 6)) * .3 * q, 1.62 + Math.sin(q * Math.PI) * .3 - q * .12, .42); o.rotation.z = q * 5 + i; o.userData.m.uniforms.k.value = 1.05; o.visible = q < .97; }); },
        piano: (g) => { const a = [0, 1, 2].map((i) => { const o = bit('note', .26, g), c = new T.Color(POP[i]).convertLinearToSRGB(); o.userData.m.uniforms.tint.value.set(c.r * 1.25, c.g * 1.25, c.b * 1.25); o.userData.keep = true; return o; }); return (n) => a.forEach((o, i) => { const q = (n / 3200 + i / 3) % 1; o.position.set(-.15 + i * .35 + Math.sin(q * 7 + i) * .1, 2.05 + q * .85, .1); o.scale.setScalar(Math.max(.01, Math.sin(q * Math.PI))); }); },
        fishtank: (g) => { const swim = Alive.tank(g), b = Array.from({ length: 5 }, () => glow('#d8f4ff', .05, 0, 0, .4, g, .8)); return (n, dt) => { swim(n, dt); b.forEach((o, i) => { const q = (n / 2400 + i / 5) % 1; o.position.set(.52 + Math.sin(q * 9 + i) * .02, 1.12 + q * .8, .42); }); }; },
        clock: (g) => { const hand = (w, l, c, z) => { const o = box(w, l, .012, c, 0, 0, z, g); o.geometry.translate(0, l * .4, 0); return o; }, h = hand(.055, .33, '#2a2430', .14), m = hand(.04, .47, '#2a2430', .15), s = hand(.016, .54, '#ff3b6b', .16); const p = new T.Mesh(new T.CylinderGeometry(.045, .045, .03, 24).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ color: '#ff3b6b', toneMapped: false })); p.position.z = .16; p.renderOrder = -3; g.add(p); return () => { const d = new Date(), q = d.getSeconds(), i = d.getMinutes() + q / 60; s.rotation.z = -q / 60 * 6.2832; m.rotation.z = -i / 60 * 6.2832; h.rotation.z = -((d.getHours() % 12) + i / 60) / 12 * 6.2832; }; },
        neonstar: (g, m) => { const a = glow('#ffb13b', 3.4, 0, 0, .02, g, .4); return (n) => { const k = Math.sin(n / 700) > -.96 ? 1 : .55; a.material.opacity = .4 * k; m.uniforms.k.value = 1.12 * k; }; },
        neonnote: (g, m) => { const a = glow('#4fd8ff', 3, .1, .1, .02, g, .36); glow('#ff5fa8', 1.8, 0, -.5, .02, g, .3); return (n) => { const k = Math.sin(n / 830) > -.97 ? 1 : .6; a.material.opacity = .36 * k; m.uniforms.k.value = 1.12 * k; }; },
        neonrainbow: (g) => { const a = glow('#ffb1d8', 3.5, 0, .1, .02, g, .32); return (n) => { a.material.opacity = .3 + Math.sin(n / 1200) * .04; }; },
        neonname: (g, m) => { const a = glow('#ff4fa8', [3.6, 2.1], 0, .05, .02, g, .45); return (n) => { const k = Math.sin(n / 610) > -.975 ? 1 : .5; a.material.opacity = .45 * k; m.uniforms.k.value = 1.12 * k; }; },
        moon: (g) => { const a = glow('#ffe9a8', 1.9, .16, .16, .1, g, .3); return (n) => { a.material.opacity = .28 + Math.sin(n / 1700) * .05; }; },
        poster: (g) => { const m = new T.MeshBasicMaterial({ color: '#5a4152', toneMapped: false }), o = new T.Mesh(new T.PlaneGeometry(1.42, 1.24), m); o.position.z = .05; o.renderOrder = -4; g.add(o); best().then((t) => { if (t) { m.map = t; m.color.set('#e6e6e6'); m.needsUpdate = true; } }); return null; },
        equalizer: (g) => { const m = cutOf(true), r = RECT.equalizer_on, o = new T.Mesh(upright(r, WZ + .02, -.75, 4.15), m); o.scale.setScalar(1 / 1.12); o.renderOrder = -4; g.add(o); pic('equalizer_on').then((t) => { m.uniforms.map.value = t; }).catch(() => {}); glow('#a77bff', 2.8, 0, 0, .02, g, .2); return (n) => { const b = m.uniforms.bar.value; for (let i = 0; i < 9; i++) b[i] = Math.ceil((.1 + .88 * Math.abs(Math.sin(n / (260 + i * 37) + i) * Math.sin(n / 910 + i * .7))) * 12) / 12; }; },
        fairy: (g, m) => (n) => { m.uniforms.k.value = 1.05 + Math.sin(n / 520) * .2; m.uniforms.lean.value = Math.sin(n / 1900) * .0006; },
        lantern: (g, m) => { for (let i = -4; i <= 4; i++) glow(i % 2 ? '#ff6a4f' : '#ffc98a', 1.9, i * 2.1 + .3, -.34, .3, g, .26); return (n) => { m.uniforms.lean.value = Math.sin(n / 1500) * .0009; }; },
        balloons: (g, m, o) => (n) => { o.position.y = Math.sin(n / 1300) * .06; m.uniforms.lean.value = Math.sin(n / 1700) * .0016; },
        disco: (g) => { const sp = Array.from({ length: 22 }, (_, i) => glow(POP[i % 6], .6, 0, 0, WZ + 1.75, g, .5)), k = Array.from({ length: 3 }, () => glow('#ffffff', .3, 0, 0, 1.2, g, 0)); return (n) => { sp.forEach((s, i) => { const a = n / 4200 + i * 2.39; s.position.x = Math.sin(a) * (3 + (i % 5) * 1.6); s.position.y = -3 + Math.cos(a * 1.3 + i) * 2.4; }); k.forEach((s, i) => { const c = Math.floor(n / 420 + i / 3), q = (n / 420 + i / 3) % 1, a = c * 2.4 + i; s.position.set(-.8 + Math.cos(a) * .33, -.35 + Math.sin(a * 1.7) * .33, 1.2); s.material.opacity = Math.sin(q * Math.PI) * .95; }); }; },
    };
    for (const id of ['bunting', 'clouds', 'stars', 'cranes']) LIVE[id] = (g, m) => (n) => { m.uniforms.lean.value = Math.sin(n / 1300) * (id === 'bunting' ? .0008 : .0018); };
    // something falling through the whole room, in front of the things too
    const flakes = () => { const g = new T.Group(), all = Array.from({ length: 90 }, (_, i) => { const o = bit('flake', .17 * (.7 + (i % 4) * .18), g, -2); return [o, (Math.random() - .5) * 21, Math.random(), Math.random() * 3.6 - .6, Math.random() * 6]; }); return { g, tick: (t) => all.forEach(([o, x, y, z, a]) => { const q = (y + t / 13000 * (.7 + a * .1)) % 1; o.position.set(x + Math.sin(t / 1500 + a * 3) * .4, 6.95 - q * 6.9, z); o.rotation.z = t / 2600 + a; }) }; };
    const FALL = { petals: () => { const g = new T.Group(); g.add(Alive.petals({ count: 190, z0: -2.7, z1: 6 })); return { g, tick: null }; }, snow: flakes };

    /* ---- what moves in a room itself ---- */
    const points = (n, size, z) => { const p = new Float32Array(n * 3), ge = new T.BufferGeometry(); ge.setAttribute('position', new T.BufferAttribute(p, 3)); const m = new T.PointsMaterial({ size, map: dot, transparent: true, depthWrite: false }), o = new T.Points(ge, m); o.frustumCulled = false; o.position.z = z; o.renderOrder = -15; return { p, ge, m, o }; };
    const ROOM = {
        city(g) { const N = 46, sh = [0, 1, 2].map((k) => { const s = points(N, .2, WZ + .03); s.m.blending = T.AdditiveBlending; g.add(s.o); return { ...s, a: Array.from({ length: N }, () => [Math.random() * 6.283, .45 + Math.random() * .55]), was: -1, k }; });
            return (n) => sh.forEach((s) => { const q = n / 3400 + s.k / 3, c = Math.floor(q), x = q - c; if (c !== s.was) { s.was = c; s.o.position.set([-6.6, -1, -.4, 6.6, .1][(c * 2 + s.k) % 5] + Math.random() * .6, 4.3 + Math.random() * 1.1, WZ + .03); s.m.color.set(POP[(c + s.k * 2) % 6]); } const r = 1.5 * (1 - (1 - Math.min(1, x * 1.6)) ** 3); s.a.forEach(([a, v], i) => { s.p[i * 3] = Math.cos(a) * v * r; s.p[i * 3 + 1] = Math.sin(a) * v * r - x * x * .7; }); s.ge.attributes.position.needsUpdate = true; s.m.opacity = Math.max(0, 1 - x * 1.4); }); },
        cabin(g) { const N = 46, s = points(N, .075, WZ + .06), a = Array.from({ length: N }, () => [-7.2 + Math.random() * 2.05, Math.random(), .5 + Math.random() * .6]); g.add(s.o); const f = glow('#ff7a2a', 3, 7, 1.05, 1.6, g, .3);
            return (n) => { a.forEach(([x, y, v], i) => { s.p[i * 3] = x; s.p[i * 3 + 1] = 4.85 - ((y + n / 7000 * v) % 1) * 2.4; }); s.ge.attributes.position.needsUpdate = true; f.material.opacity = .27 + Math.sin(n / 130) * .04 + Math.sin(n / 47) * .025; }; },
        sakura(g) { g.add(Alive.petals({ count: 170, z0: -7, z1: 6 })); return null; },
        aquarium(g) { const swim = Alive.aquarium(g), bb = Array.from({ length: 14 }, (_, i) => glow('#d8f6ff', .07 + (i % 3) * .03, 0, 0, WZ + .06, g, .6)); return (n, dt) => { swim(n, dt); bb.forEach((s, i) => { const q = (n / 6500 + i / 14) % 1; s.position.set([-6.9, -1.1, .15, 6.9][i % 4] + Math.sin(q * 12 + i) * .06, 1 + q * 5.2, WZ + .06); }); }; },
        space(g) { const s = glow('#ffffff', [1.1, .05], 0, 0, WZ + .04, g, 0); s.material.rotation = -.45; return (n) => { const q = (n / 9000) % 1; s.material.opacity = q < .06 ? Math.sin(q / .06 * Math.PI) * .9 : 0; s.position.set(-1.6 + q * 24, 5.3 - q * 11, WZ + .04); }; },
    };

    /* ---- made once, when first worn ---- */
    const made = {}, on = {}, tints = new Set();
    const get = (id, slot) => (made[id] ||= (() => {
        if (FALL[id]) return { ...FALL[id](), ready: Promise.resolve() };
        const g = new T.Group(), kind = slot === 'left' || slot === 'mid' ? 'prop' : slot; let o, m, live = null;
        if (kind === 'rug') { const r = RECT[id]; m = laid(r, { transparent: true, depthWrite: false, premultipliedAlpha: true }); const ge = new T.BufferGeometry(), hit = (u, v) => { const d = new T.Vector3((u * 2 - 1) * HW, (v * 2 - 1) * HH, -1).applyQuaternion(eye.quaternion); return d.multiplyScalar((.035 - eye.position.y) / d.y).add(eye.position); }; ge.setAttribute('position', new T.BufferAttribute(new Float32Array([[0, 1], [2, 1], [0, 3], [2, 3]].flatMap(([i, j]) => hit(r[i], r[j]).toArray())), 3)); ge.setIndex([0, 1, 3, 0, 3, 2]); o = new T.Mesh(ge, m); o.renderOrder = -12; g.add(o); }
        else {
            const z = { prop: PLACE.mid[1], wall: WZ + .02, top: -1.6 }[kind], at = { prop: [PLACE.mid[0], 0], wall: [-.75, 4.15], top: [0, 6.05] }[kind]; m = cutOf(); o = new T.Mesh(upright(RECT[id], z, at[0], at[1]), m); o.renderOrder = { prop: -6, wall: -10, top: -8 }[kind]; g.add(o);
            if (LIVE[id]) { const q = new T.Group(); if (kind === 'prop') q.rotation.y = TURN; if (kind === 'wall') q.scale.setScalar(1.12); g.add(q); live = LIVE[id](q, m, o); }
            if (kind === 'wall' || kind === 'top') { g.position.set(kind === 'wall' ? -.85 : at[0], at[1], z); g.scale.setScalar(FIT[id] || 1); }
        }
        o.frustumCulled = false; g.visible = false; const it = { g, tick: live, m, lum: LIT.test(id) }; it.ready = pic(id).then((t) => { m.uniforms.map.value = t; g.visible = true; }).catch(() => {}); shade(it); return it;
    })());
    let tint = [1, 1, 1];
    function shade(it) { if (!it.m) return; const k = it.lum ? .15 : 1; it.g.traverse((o) => { const u = o.material && o.material.uniforms; if (u && u.tint && !o.userData.keep) u.tint.value.set(...tint.map((c) => 1 + (c - 1) * k)); }); }

    /* ---- the room: both pictures are here before it changes ---- */
    let want = null, live = null, roomG = null;
    async function enter(id) {
        if (want === id) return; const was = want; want = id; let a, b;
        try { [a, b] = await Promise.all([pic(`room-${id}`, false), pic(`set-${id}`, false)]); } catch (e) { if (want === id) want = was; if (!was && id !== 'plain') return enter('plain'); throw e; }
        if (want !== id) { a.dispose(); b.dispose(); return; }
        for (const [m, t] of [[wall, a], [skin, b]]) { const old = m.uniforms.map.value; m.uniforms.map.value = t; if (old !== blank) old.dispose(); }
        if (roomG) bits.remove(roomG); live = null; roomG = null; if (ROOM[id]) { roomG = new T.Group(); live = ROOM[id](roomG); bits.add(roomG); } air.value = { sakura: 1, aquarium: 2 }[id] || 0;
        const [c, ...rest] = MOOD[id]; tint = c; for (const k in made) shade(made[k]); if (roomG) shade({ g: roomG, m: 1 }); mood(...rest);
    }
    let first = null, small = false, frames = 0;
    const stand = () => { for (const s of ['left', 'mid']) if (on[s]) { const g = made[on[s]].g, p = (small ? PHONE : PLACE)[s]; g.position.set(p[0], 0, p[1]); g.scale.setScalar(small ? .92 : 1); } };
    return {
        root, skin, get ready() { return first; },
        set(d) {
            const deck = { room: 'plain', ...d }, r = enter(MOOD[deck.room] ? deck.room : 'plain').catch(() => {}), wait = [r];
            for (const s of ['rug', 'left', 'mid', 'wall', 'top']) {
                const id = deck[s] && (RECT[deck[s]] || FALL[deck[s]]) ? deck[s] : null;
                if (on[s] && on[s] !== id && !Object.entries(deck).some(([k, v]) => v === on[s] && k !== s)) root.remove(made[on[s]].g);
                delete on[s]; if (!id) continue; on[s] = id; const it = get(id, s); root.add(it.g); wait.push(it.ready); }
            stand();
            first ||= Promise.all(wait);
        },
        tick(n, dt, still) { if (still) { dt = 0; n = 9000 + frames++ % 2; } Alive.time.value = n / 1000; dt /= 1000; if (live) live(n, dt); for (const id of Object.values(on)) { const t = made[id].tick; if (t) t(n, dt); } },
        size(v) { small = v; stand(); },
        again(id) { const old = made[id]; if (!old) return; const s = Object.keys(on).find((k) => on[k] === id); root.remove(old.g); delete made[id]; if (s) { root.add(get(id, s).g); stand(); } },
        shot: (id) => `${BASE}t/${id}.webp?v=${V}`,
    };
}
