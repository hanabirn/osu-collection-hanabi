/* ===== 🎰 每日轉蛋 (owner 2026-12-27) =====
   One scene: a Japanese capsule machine on the left, the visitor's shelf of what came out on the right (phones: one
   at a time). A module, loaded with three.js when the page is first opened (js/gacha-day.js ensureGachaPage).
   The purse, the draw and the shelf belong to the osu! account: netlify/functions/gacha.js. This file only picks
   which map the capsule holds: one of the visitor's own modes at about their level, now and then a surprise. */
import * as T from './vendor/three-site.js';
import { makeRoom, NAMES } from './gacha-room.js';
const DAILY = 50, COST = 10, RATE = [45, 27, 16, 8, 3, 1], BACK = [0, 0, 0, 10, 30, 100]; // as in netlify/functions/gacha.js, for the labels
const RC = ['#c9c2cf', '#f0915a', '#cfe2ff', '#ffc13b', '#7fe9ff', '#ff8fe0'], MARK = ['', '● ', '✦ ', '★ ', '💎 ', '🌈 '], NAME = (r) => t(`gacha_r${r}`), PER = 12;
const esc = escHtml, calm = matchMedia('(prefers-reduced-motion: reduce)'), store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* private mode */ } return null; };

const host = document.getElementById('gacha-root');
host.innerHTML = `<div class="gacha-top"><div class="gacha-purse"><i class="gacha-c"></i><span data-g="cn">0</span></div><div class="gacha-rates" data-g="rates"></div></div><button type="button" class="gacha-snd" data-g="snd"></button><p class="gacha-sub" data-g="sub"></p>
    <div class="gacha-tabs"><button type="button" data-v="m" class="on"></button><button type="button" data-v="s"></button></div>
    <div class="gacha-sh"><b data-g="sh"></b><small data-g="hint"></small><span class="gacha-pages"><button type="button" data-p="-1">‹</button><span data-g="pg"></span><button type="button" data-p="1">›</button></span></div>
    <button type="button" class="btn gacha-go" data-g="go"></button><button type="button" class="gacha-tip" data-g="tip"></button><div class="gacha-info" data-g="info"></div><button type="button" class="gacha-deco" data-g="deco"></button><div class="gacha-shop" data-g="shop" hidden></div><div class="gacha-gate" data-g="gate" hidden></div>`;
const el = Object.fromEntries([...host.querySelectorAll('[data-g]')].map((x) => [x.dataset.g, x])), { info, tip } = el;
let purse = 0, shown = 0, count = 0, own = [], page = 0, ready = false, resetDay = 0;
function pay(n, add = 0, why = '') { // the number runs to its new value; what came or went stands beside it
    purse = n; button();
    if (add) { const f = document.createElement('b'); f.className = add > 0 ? 'gacha-fl up' : 'gacha-fl'; f.textContent = `${add > 0 ? '＋' : '−'}${Math.abs(add)}${why ? ` ${why}` : ''}`; host.querySelector('.gacha-purse').append(f); setTimeout(() => f.remove(), 1900); if (add > 0) for (let i = 0; i < 4; i++) snd(1180 + i * 170, .16, 'sine', .07, i * .07); }
    clearInterval(count); count = setInterval(() => { shown += Math.sign(purse - shown) * Math.max(1, Math.round(Math.abs(purse - shown) / 9)) || 0; el.cn.textContent = shown; if (shown === purse) clearInterval(count); }, 32);
}
function button() {
    const h = Math.max(1, Math.ceil((864e5 - Date.now() % 864e5) / 36e5)), broke = ready && purse < COST;
    el.go.disabled = !ready || broke; el.go.innerHTML = broke ? esc(t('gacha_empty', { h, n: DAILY })) : `${esc(t('gacha_turn'))}<i class="gacha-c"></i>${COST}`;
}

const R = new T.WebGLRenderer({ antialias: true, alpha: true }); R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
host.prepend(R.domElement); const cv = R.domElement, S = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, .1, 100); S.add(cam);
{ const rm = new T.Scene(), box = new T.BoxGeometry();
    for (const [c, k, p, z] of [['#b3a6a8', .55, [0, 0, 0], [20, 14, 20]], ['#ffffff', 12, [0, 6.8, 0], [7, .1, 5]], ['#ffd9ec', 9, [-9.8, 2, 3], [.1, 7, 3]], ['#dfe4ff', 9, [9.8, 2, 2], [.1, 6, 2.4]], ['#ffffff', 3, [3, 3, 9.8], [2.4, 5, .1]]]) { const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...p); m.scale.set(...z); rm.add(m); }
    S.environment = new T.PMREMGenerator(R).fromScene(rm, .03).texture; S.environmentIntensity = .45; }
const sun = new T.DirectionalLight('#fff0e2', 2.3); sun.position.set(-5, 10, 10); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -7, near: 1, far: 32 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; S.add(sun);
const phys = (c, o = {}) => new T.MeshPhysicalMaterial({ color: c, roughness: .28, clearcoat: .8, clearcoatRoughness: .12, ...o });
const tex = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const dot = tex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.35, '#ffffff66'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
const add = (geo, mat, x, y, z, to, sh = true) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = sh; to.add(o); return o; };
const slab = (w, h, d, r, b = .06) => { const s = new T.Shape(), x = w / 2 - b, y = h / 2 - b; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return new T.ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 4, curveSegments: 16 }).translate(0, 0, -d / 2 + b); };

/* ---- room (js/gacha-room.js) ---- */
const best = async () => { const e = own.reduce((a, b) => (a && a.r >= b.r ? a : b), null), im = e && await cover(e.s); if (!im) return null; const t = new T.Texture(im); t.colorSpace = T.SRGBColorSpace; crop(t, 1.44 / 1.26); t.needsUpdate = true; return t; };
const Room = makeRoom({ T, phys, tex, add, slab, dot, best }); S.add(Room.root);

/* ---- the machine ---- */
const M = new T.Group(); S.add(M);
const pink = phys('#ff4b9b'), cream = phys('#fff1e6', { roughness: .35 }), gold = phys('#ffc34d', { metalness: .75, roughness: .24, emissive: '#d07a00', emissiveIntensity: .3 }), dark = phys('#1a1018', { roughness: .6, clearcoat: 0 });
const glass = new T.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: .13, roughness: .03, clearcoat: 1, depthWrite: false });
const white = phys('#f7f3f5', { roughness: .3 }), signs = []; // printed text: drawn again when the language changes
const print = (w, h, x, y, z, f) => { const c = document.createElement('canvas'); c.width = Math.round(w * 400); c.height = Math.round(h * 400); const g = c.getContext('2d'), map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8; signs.push(() => { g.clearRect(0, 0, c.width, c.height); f(g, c.width, c.height); map.needsUpdate = true; }); add(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ transparent: true, toneMapped: false, map }), x, y, z, M, false); };
const word = (g, s, x, y, px, c, max) => { const F = getComputedStyle(document.body).fontFamily; do g.font = `800 ${px}px ${F}`; while (max && g.measureText(s).width > max && (px -= 2) > 12); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = c; g.fillText(s, x, y); };
add(slab(3.1, .26, 2.6, .08), phys('#d9d2d8'), 0, .13, 0, M); add(slab(2.95, 2.62, 2.4, .16), white, 0, 1.52, 0, M); // foot and body
add(slab(2.95, .56, 2.4, .16), white, 0, 5.2, 0, M); add(slab(2.2, .36, .06, .1, .02), pink, 0, 5.2, 1.22, M); print(2.1, .32, 0, 5.2, 1.255, (g, w, h) => word(g, 'HANABI GACHA', w / 2, h * .54, 92, '#fff', w * .94)); // header
add(new T.BoxGeometry(2.7, 2.2, .06), white, 0, 3.9, -1.1, M); for (const x of [-1.36, 1.36]) for (const z of [-1.08, 1.08]) add(new T.CylinderGeometry(.06, .06, 2.2, 16), white, x, 3.9, z, M); // back wall, posts
print(1.9, 1.3, 0, 4.2, -1.06, (g, w, h) => { const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, '#ff5fa8'); l.addColorStop(1, '#8b5cff'); g.fillStyle = l; g.beginPath(); g.roundRect(0, 0, w, h, 40); g.fill(); g.fillStyle = '#ffffff2e'; for (let i = 0; i < 24; i++) { g.save(); g.translate(w / 2, h * .5); g.rotate(i / 12 * Math.PI); g.fillRect(-8, 60, 16, 700); g.restore(); } word(g, t('nav_gacha'), w / 2, h * .36, 150, '#fff', w * .9); word(g, t('gacha_sign_card'), w / 2, h * .66, 58, '#ffe9a8', w * .9); });
const pane = add(new T.BoxGeometry(2.72, 2.16, 2.14), glass, 0, 3.92, 0, M, false); pane.renderOrder = 3;
add(slab(2.72, .5, .12, .1, .03), white, 0, 3.02, 1.14, M); for (let i = -4; i <= 4; i++) add(slab(.05, .36, .04, .02, .01), phys('#ddd4db'), i * .28, 3.03, 1.21, M); // ribbed lip under the window
const Z = 1.2, ringM = phys('#ff4b9b'), yel = phys('#ffd23f', { emissive: '#ffb400', emissiveIntensity: .25 });
const dial = new T.Group(); dial.scale.setScalar(.86); dial.position.set(.014, .47, Z * .14); M.add(dial); // ring and knob, clear of the pick-up mouth below
add(new T.CylinderGeometry(.68, .7, .07, 72).rotateX(Math.PI / 2), ringM, .1, 1.78, Z + .03, dial); add(new T.CylinderGeometry(.5, .5, .05, 64).rotateX(Math.PI / 2), white, .1, 1.78, Z + .06, dial, false);
{ const tri = new T.Shape(); tri.moveTo(-.07, -.075); tri.lineTo(.1, 0); tri.lineTo(-.07, .075); const tg = new T.ExtrudeGeometry(tri, { depth: .02, bevelEnabled: false }); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + .26, o = add(tg, yel, .1 + Math.cos(a) * .595, 1.78 + Math.sin(a) * .595, Z + .062, dial, false); o.rotation.z = a - Math.PI / 2; } }
const knob = new T.Group(); knob.position.set(.1, 1.78, Z + .1); dial.add(knob); add(new T.CylinderGeometry(.42, .46, .16, 56).rotateX(Math.PI / 2), white, 0, 0, 0, knob); add(slab(.2, .82, .26, .08, .04), white, 0, 0, .16, knob); add(slab(.05, .5, .03, .02, .01), ringM, 0, 0, .295, knob, false);
const steel = phys('#cfd3da', { metalness: .8, roughness: .28 }); add(new T.CylinderGeometry(.21, .21, .07, 48).rotateX(Math.PI / 2), steel, 1.1, 2.42, Z + .03, M); add(slab(.045, .26, .03, .02, .01), dark, 1.1, 2.42, Z + .065, M, false); add(new T.CylinderGeometry(.1, .1, .05, 32).rotateX(Math.PI / 2), steel, 1.12, 1.5, Z + .02, M); add(new T.CylinderGeometry(.06, .06, .06, 32).rotateX(Math.PI / 2), dark, 1.12, 1.5, Z + .025, M, false);
print(.56, .56, -1.02, 2.32, Z + .012, (g, w, h) => { g.fillStyle = '#2f6bff'; g.beginPath(); g.roundRect(0, 0, w, h, 34); g.fill(); word(g, t('gacha_sign_turn'), w / 2, h * .31, 88, '#fff', w * .86); word(g, t('gacha_sign_coins', { n: COST }), w / 2, h * .71, 88, '#fff', w * .86); });
print(.56, .3, -1.02, 1.8, Z + .012, (g, w, h) => { g.fillStyle = '#ff4b9b'; g.beginPath(); g.roundRect(0, 0, w, h, 24); g.fill(); word(g, t('gacha_sign_day', { n: DAILY }), w / 2, h * .54, 56, '#fff', w * .88); });
const coin = new T.Group(); { const cg = new T.CylinderGeometry(.15, .15, .035, 48).rotateZ(Math.PI / 2); add(cg, gold, 0, 0, 0, coin); add(new T.TorusGeometry(.115, .012, 10, 40).rotateY(Math.PI / 2), yel, .018, 0, 0, coin, false); add(new T.TorusGeometry(.115, .012, 10, 40).rotateY(Math.PI / 2), yel, -.018, 0, 0, coin, false); coin.visible = false; M.add(coin); }
print(.8, .5, .92, .66, Z + .012, (g, w, h) => { g.fillStyle = '#fff6cf'; g.beginPath(); g.roundRect(0, 0, w, h, 24); g.fill(); word(g, t('gacha_sign_a'), w / 2, h * .32, 56, '#6b4a00', w * .9); word(g, t('gacha_sign_b'), w / 2, h * .7, 50, '#6b4a00', w * .9); });
{ const o = slab(1.36, .96, .1, .2, .04), dk = phys('#3b2f3a', { roughness: .7, clearcoat: 0 }); add(o, phys('#e4dce2'), -.55, .72, Z + .02, M); add(slab(1.16, .78, .06, .14, .02), dk, -.55, .74, Z + .055, M, false); add(slab(1.24, .2, .34, .08, .04), white, -.55, .3, Z + .16, M); } // pick-up mouth with its lip
/* ---- capsules: a small verlet pile behind the window ---- */
const FLOOR = 2.74, HOPS = [[-.55, .78, 1.1], [-.62, .33, 2.05], [-.72, .33, 2.55], [-.78, .33, 2.8]];
const CR = .33, COL = ['#ff5fa8', '#5aa9ff', '#4fd88f', '#ffb13b', '#a77bff', '#ff6b5a'], topG = new T.SphereGeometry(CR, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), botG = new T.SphereGeometry(CR, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), beltG = new T.CylinderGeometry(CR * 1.03, CR * 1.03, .05, 40);
const clear = phys('#ffffff', { roughness: .12, side: T.DoubleSide }), colM = COL.map((c) => phys(c, { side: T.DoubleSide }));
const capsule = (k) => { const g = new T.Group(), a = new T.Group(), b = new T.Group(); add(topG, clear, 0, 0, 0, a); add(botG, colM[k], 0, 0, 0, b); add(beltG, colM[k], 0, 0, 0, b); g.add(a, b); Object.assign(g.userData, { a, b, k }); return g; };
const pile = []; const drop = (y) => { const g = capsule(Math.floor(Math.random() * COL.length)), p = new T.Vector3((Math.random() - .5) * 1.3, y, (Math.random() - .5) * 1.3); g.rotation.set(Math.random() * 6, Math.random() * 6, 0); M.add(g); pile.push({ g, p, q: p.clone() }); };
let stir = 0; const d = new T.Vector3(), ax = new T.Vector3(), up = new T.Vector3(0, 1, 0);
function physics() {
    for (const c of pile) { d.subVectors(c.p, c.q); const l = d.length(); if (l > .06) d.multiplyScalar(.06 / l); c.q.copy(c.p); c.p.addScaledVector(d, .992); c.p.y -= 9 / 14400;
        if (stir) { c.p.x += -c.p.z * .0011 * stir + (Math.random() - .5) * .004 * stir; c.p.z += c.p.x * .0011 * stir + (Math.random() - .5) * .004 * stir; c.p.y += Math.random() * .0021 * stir; } }
    for (let n = 0; n < 4; n++) {
        for (let i = 0; i < pile.length; i++) for (let j = i + 1; j < pile.length; j++) { const a = pile[i], b = pile[j]; d.subVectors(b.p, a.p); const l = d.length() || .001; if (l < CR * 2) { d.multiplyScalar((CR * 2 - l) / l * .5); a.p.sub(d); b.p.add(d); a.hit = b.hit = true; } }
        for (const c of pile) { const fy = FLOOR + CR; if (c.p.y < fy) { c.p.y = fy; c.hit = true; } for (const [k, m] of [['x', 1.3 - CR], ['z', 1.03 - CR]]) if (Math.abs(c.p[k]) > m) { c.p[k] = Math.sign(c.p[k]) * m; c.hit = true; } if (c.p.y > 4.95 - CR) c.p.y = 4.95 - CR; }
    }
    for (const c of pile) { if (c.hit) { c.q.lerp(c.p, .06); c.hit = false; } }
}
function roll() { for (const c of pile) { d.subVectors(c.p, c.g.position); const l = d.length(); if (l > .0008) { ax.crossVectors(up, d); if (ax.length() > 1e-5) c.g.rotateOnWorldAxis(ax.normalize(), l / CR); } c.g.position.copy(c.p); } }
for (let i = 0; i < 22; i++) drop(3.26 + (i % 7) * .2); for (let i = 0; i < 500; i++) physics(); roll();

/* ---- CD cases with their finish ---- */
const CW = 1.42, CH = 1.25, CD = .11;
const discG = (() => { const s = new T.Shape(); s.absarc(0, 0, .57, 0, Math.PI * 2, false); s.holes.push(new T.Path().absarc(0, 0, .075, 0, Math.PI * 2, true)); const g = new T.ExtrudeGeometry(s, { depth: .012, bevelEnabled: false, curveSegments: 72 }), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 1.14 + .5, u.getY(i) / 1.14 + .5); return g; })();
const G = { box: slab(CW + .06, CH + .06, CD, .05, .02), lid: new T.BoxGeometry(CW - .07, CH, .025), foil: new T.PlaneGeometry(CW - .07, CH), well: new T.CylinderGeometry(.6, .6, .012, 64).rotateX(Math.PI / 2), hub: new T.CylinderGeometry(.07, .07, .07, 32).rotateX(Math.PI / 2) };
const frameM = [phys('#17141a'), phys('#c06a3a', { metalness: .9, roughness: .3, emissive: '#5a1e00', emissiveIntensity: .35 }), phys('#dfe8f2', { metalness: 1, roughness: .22 }), gold, phys('#a9f1ff', { metalness: .35, roughness: .05, iridescence: 1, iridescenceIOR: 1.5, emissive: '#1f9fc4', emissiveIntensity: .5 }), phys('#ffd6f2', { metalness: .9, roughness: .14, iridescence: 1, iridescenceIOR: 1.9 })], tray = phys('#2b272f', { roughness: .5 }), hub = phys('#4a4450'), clk = { value: 0 };
const foilM = [0, 1, 2, 3, 4, 5].map((k) => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { k: { value: k }, t: clk },
    vertexShader: 'varying vec2 u;varying vec3 n;varying vec3 v;void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader: `uniform float k;uniform float t;varying vec2 u;varying vec3 n;varying vec3 v;
    float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){float s=u.x*.8+u.y*.5+n.x*2.4+n.y*1.6-v.x*.8;float g=pow(max(0.,sin(s*3.2+1.)),26.);
    vec2 c=floor(u*vec2(26.,23.));float r=h(c);vec2 f=fract(u*vec2(26.,23.))-.5;float st=step(.86,r)*pow(max(0.,sin(s*9.+r*60.+t*1.2)),8.)*smoothstep(.32,0.,abs(f.x)+abs(f.y)*.9);
    vec3 o=vec3(1.)*g*(k<.5?.14:.42);if(k>.5&&k<1.5)o=vec3(1.,.56,.3)*(g*.62+.035);if(k>2.5&&k<3.5)o=vec3(1.,.78,.32)*(g*.6+.05+st*.9);
    if(k>3.5&&k<4.5){vec2 q=vec2(u.x*1.13,u.y)*5.;vec2 i=floor(q),w=fract(q);float up=step(1.,w.x+w.y),e=h(i+up*.37);
    float fl=pow(.5+.5*sin(s*7.+e*40.+t*.7),7.);vec3 ice=mix(vec3(.35,.85,1.),vec3(.92,.96,1.),e);ice=mix(ice,.5+.5*cos(6.2831*(e+s*.6+vec3(0.,.33,.67))),.22);
    float ed=min(min(min(w.x,1.-w.x),min(w.y,1.-w.y)),abs(w.x+w.y-1.)*.7);o=ice*(fl*.27+g*.36+.02)+vec3(.6,.92,1.)*smoothstep(.02,0.,ed)*(.05+fl*.3)+st*1.1;}
    if(k>4.5){vec3 b=.5+.5*cos(6.2831*(s*1.15+vec3(0.,.33,.67)));o=b*(.1+.24*g)+vec3(g*.2)+st*mix(vec3(1.),b,.4);}
    gl_FragColor=vec4(o,1.);}` }));
const covers = new Map(), cover = (s) => { if (!covers.has(s)) covers.set(s, new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = `/.netlify/functions/osu-cover?id=${s}&size=list`; })); return covers.get(s); };
const crop = (t, a) => { const w = t.image.width / t.image.height; if (w > a) { t.repeat.set(a / w, 1); t.offset.set((1 - a / w) / 2, 0); } else { t.repeat.set(1, w / a); t.offset.set(0, (1 - w / a) / 2); } return t; };
function cd(e) { // e: { s: set, m: mode, r: tier }
    const g = new T.Group(), lm = phys('#3a2c38', { roughness: .22, clearcoat: 1 }), dm = phys('#ffffff', { roughness: .22, clearcoat: 1, iridescence: .6, iridescenceIOR: 1.6 }), sp = frameM[e.r];
    add(G.box, sp, 0, 0, 0, g); add(G.well, tray, .035, 0, CD / 2, g); add(G.hub, hub, .035, 0, CD / 2, g); const dk = add(discG, dm, .035, 0, CD / 2 + .006, g); dk.visible = false;
    const lid = new T.Group(); lid.position.set(-CW / 2 + .07, 0, CD / 2 + .036); g.add(lid); add(G.lid, [sp, sp, sp, sp, lm, lm], (CW - .07) / 2, 0, -.01, lid); add(G.foil, foilM[e.r], (CW - .07) / 2, 0, .006, lid, false).renderOrder = 6;
    cover(e.s).then((im) => { if (!im) return; for (const [mat, a] of [[lm, CW / CH], [dm, 1]]) { const t = new T.Texture(im); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; crop(t, a); t.needsUpdate = true; mat.map = t; mat.color.set('#fff'); mat.needsUpdate = true; } });
    const it = { e, g, lid, dk }; g.traverse((o) => { o.userData.it = it; }); return it;
}

/* ---- the shelf ---- */
const COLS = 4, ROWS = 3, K = .82, SX = 1.36, SY = 1.34, Sh = new T.Group(); S.add(Sh);
{ const wm = phys('#ffffff', { roughness: .42, clearcoat: .35, map: tex(1024, 256, (g) => { g.fillStyle = '#33241f'; g.fillRect(0, 0, 1024, 256); for (let i = 0; i < 420; i++) { const y = Math.random() * 256, a = Math.random() * 6, f = .003 + Math.random() * .006; g.strokeStyle = `rgba(${Math.random() < .5 ? '12,7,6' : '122,90,70'},${Math.random() * .2})`; g.lineWidth = .5 + Math.random() * 1.8; g.beginPath(); for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x * f + i) * a); g.stroke(); } }) }), bk = phys('#2c1922', { roughness: .8, clearcoat: 0 }), led = new T.MeshBasicMaterial({ color: '#ff9fd0' }), gl = new T.SpriteMaterial({ map: dot, color: '#ff7ab8', opacity: .3, transparent: true, blending: T.AdditiveBlending, depthWrite: false }), W = COLS * SX + .3;
    add(new T.BoxGeometry(W, ROWS * SY, .08), bk, 0, ROWS * SY / 2, -.6, Sh); for (let r = 0; r <= ROWS; r++) { add(new T.BoxGeometry(W + .28, .12, 1.3), wm, 0, r * SY, 0, Sh); if (r) { add(new T.BoxGeometry(W - .1, .03, .04), led, 0, r * SY - .08, -.45, Sh, false); const s = new T.Sprite(gl); s.scale.set(W, 1.6, 1); s.position.set(0, r * SY - .3, -.5); Sh.add(s); } }
    for (const s of [-1, 1]) add(new T.BoxGeometry(.14, ROWS * SY + .12, 1.3), wm, s * (W / 2 + .07), ROWS * SY / 2, 0, Sh);
    Sh.userData.foot = add(new T.BoxGeometry(W + .1, 1, 1.15).translate(0, -.5, 0), wm, 0, -.05, 0, Sh); }
const slot = (i) => new T.Vector3((i % COLS - (COLS - 1) / 2) * SX, (ROWS - 1 - Math.floor(i / COLS)) * SY + .08 + CH * K / 2, .05);
let cases = [];
const pages = () => Math.max(1, Math.ceil(own.length / PER)); // oldest first; a new one goes to the next free place on the last page
function stock() { cases.forEach((c) => Sh.remove(c.g)); page = Math.max(0, Math.min(page, pages() - 1)); cases = own.slice(page * PER, page * PER + PER).map((e, i) => { const c = cd(e); c.g.scale.setScalar(K); c.g.position.copy(slot(i)); c.g.rotation.x = -.05; Sh.add(c.g); return c; }); pager(); }
function pager() { el.sh.textContent = `💿 ${t('gacha_shelf')} ${own.length}`; el.pg.textContent = `${page + 1} / ${pages()}`; host.querySelector('.gacha-pages').hidden = pages() < 2; const [b, f] = host.querySelectorAll('.gacha-pages button'); b.disabled = page < 1; f.disabled = page > pages() - 2; }

/* ---- close-up: dark sheet, light, rays, sparks (all hang on the camera) ---- */
const sheet = add(new T.PlaneGeometry(40, 30), new T.MeshBasicMaterial({ color: '#0d070b', transparent: true, opacity: 0, depthWrite: false }), 0, 0, -8.2, cam, false); sheet.renderOrder = 8;
const near = new T.Group(); cam.add(near); // what is held in front of the camera
const lamp = new T.Sprite(new T.SpriteMaterial({ map: dot, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false })); lamp.position.z = -1; lamp.renderOrder = 9; near.add(lamp);
const rays = add(new T.PlaneGeometry(7, 7), new T.MeshBasicMaterial({ transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, map: tex(512, 512, (g) => { g.translate(256, 256); for (let i = 0; i < 14; i++) { g.rotate(Math.PI / 7); const l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, '#ffffffb0'); l.addColorStop(1, '#fff0'); g.fillStyle = l; g.beginPath(); g.moveTo(0, 0); g.lineTo(-24, 256); g.lineTo(24, 256); g.fill(); } }) }), 0, 0, -.95, near, false); rays.renderOrder = 9;
const N = 130, spG = new T.BufferGeometry(), spP = new Float32Array(N * 3), spC = new Float32Array(N * 3), spV = new Float32Array(N * 3); spG.setAttribute('position', new T.BufferAttribute(spP, 3)); spG.setAttribute('color', new T.BufferAttribute(spC, 3));
const sparks = new T.Points(spG, new T.PointsMaterial({ size: .13, map: dot, vertexColors: true, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false })); sparks.frustumCulled = false; sparks.renderOrder = 12; near.add(sparks); let spT = 9;
function burst(r) { const n = [36, 50, 70, 100, 120, N][r], c = new T.Color(); for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, b = Math.random() * 2 - 1, v = i < n ? 1 + Math.random() * 2.6 : 0, s = Math.sqrt(1 - b * b); spP[i * 3] = spP[i * 3 + 1] = 0; spP[i * 3 + 2] = i < n ? 0 : 99; spV.set([Math.cos(a) * s * v, b * v + .6, Math.sin(a) * s * v * .5], i * 3); if (r === 5) c.set(`hsl(${Math.floor(Math.random() * 360)},100%,70%)`); else c.set(Math.random() < .3 ? '#ffffff' : RC[r]); spC.set([c.r, c.g, c.b], i * 3); } spG.attributes.color.needsUpdate = true; spT = 0; }

/* ---- sounds, made here ---- */
let ac, loud = store('gacha_sound') !== '0';
function snd(f, len = .08, type = 'triangle', v = .12, at = 0, to = f) { if (!loud) return; try { ac ||= new AudioContext(); const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, s); o.frequency.exponentialRampToValueAtTime(to, s + len); g.gain.setValueAtTime(v, s); g.gain.exponentialRampToValueAtTime(.0001, s + len); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + len); } catch { /* silent */ } }
const chime = (r) => [[660, 880], [660, 880, 1100], [660, 880, 1320], [523, 659, 784, 1047, 1319], [784, 988, 1175, 1568, 1976, 2349], [523, 659, 784, 1047, 1319, 1568, 2093]][r].forEach((f, i) => snd(f, .5, 'sine', .11, i * .08));
// the preview is the site's own player (js/osu.js): its volume, its bar at the bottom
const playing = () => !!held && !!osuCurrentAudio && osuCurrentAudio._setId === held.e.s && !osuCurrentAudio.paused;
const play = () => { const b = info.querySelector('[data-a=play]'); if (b && held) playOsuPreview(held.e.s, { stopPropagation() {}, currentTarget: b }); };
const hush = () => { if (held && osuCurrentAudio && osuCurrentAudio._setId === held.e.s) play(); };

/* ---- the account ---- */
async function ask(body, qs = '') {
    const r = await fetch(`/.netlify/functions/gacha${qs}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${getOsuAuthToken()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }), d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || r.status), { code: r.status, n: d.n });
    return d;
}
const signedIn = () => !!getOsuAuthToken() && !isOsuAuthTokenExpired();
function gate() {
    const out = !signedIn(); el.gate.hidden = !out; host.classList.toggle('is-out', out);
    if (out) el.gate.innerHTML = `<b>${esc(t('gacha_login'))}</b><p>${esc(t('gacha_login_sub', { n: DAILY }))}</p><a class="btn" href="/.netlify/functions/osu-login">${esc(t('osu_login_btn'))}</a>`;
    return out;
}
let who = null;
async function load() {
    const u = getLoggedInOsuUser(), id = u && u.id; if (id !== who) { who = id; own = []; ready = false; purse = shown = 0; el.cn.textContent = 0; stock(); }
    if (gate()) { button(); return; }
    try {
        const d = await ask({ a: 'day' }); own = d.own.map(([s, m, r]) => ({ s, m, r })); ready = true; keep(d); page = pages() - 1; stock();
        shown = d.n - d.gift; el.cn.textContent = shown; pay(d.n, d.gift, d.gift ? t('gacha_gift') : ''); window.gachaDayDone(); resetDay = d.day;
        ensureCatalogData().catch(() => {}); taste();
    } catch (e) { if (e.code === 401) { host.classList.add('is-out'); el.gate.hidden = false; el.gate.innerHTML = `<b>${esc(t('gacha_login'))}</b><a class="btn" href="/.netlify/functions/osu-login">${esc(t('osu_login_btn'))}</a>`; } else { showShareToast(t('gacha_fail')); el.go.disabled = false; el.go.textContent = t('gacha_retry'); } }
}

/* ---- which map: the visitor's modes by play count, about the stars osu! itself recommends for their pp ---- */
let tastes = null;
async function taste() {
    if (tastes) return tastes; const id = String(who), day = Math.floor(Date.now() / 864e5);
    try { const k = JSON.parse(store('gacha_taste')); if (k.id === id && day - k.day < 3) return (tastes = k.m); } catch { /* not kept yet */ }
    const got = await Promise.all([0, 1, 2, 3].map((m) => osuFetch(`u=${id}&type=id&m=${m}`).then((x) => x[0]).catch(() => null)));
    const m = got.map((u, i) => [i, Number(u && u.playcount) || 0, Math.min(9, Math.max(1.5, (Number(u && u.pp_raw) || 0) ** .4 * .195))]).filter((x) => x[1] >= 20);
    if (m.length) store('gacha_taste', JSON.stringify({ id, day, m }));
    return (tastes = m.length ? m : [[0, 1, 2]]);
}
// a capsule for each tier: a map the visitors voted into it, or one without a tier yet (half and half while both fit)
let rated = {}, ratedAt = 0;
async function pool() {
    if (Date.now() - ratedAt > 3e5) { ratedAt = Date.now(); rated = await fetch('/.netlify/functions/gacha?pool=1').then((r) => (r.ok ? r.json() : {})).catch(() => ({})); }
    return rated;
}
async function choose() { // six maps, one for each tier (the server draws the tier)
    const [{ records }, list, votes] = await Promise.all([ensureCatalogData(), taste(), pool()]), col = getOsuCollection();
    const mine = new Set(own.map((e) => e.s)), have = new Set([...mine, ...OSU_MODES.flatMap((m) => col[m].map((s) => s.beatmapset_id))]), any = Math.random() < .15; // now and then a surprise
    let x = Math.random() * list.reduce((n, q) => n + q[1], 0), i = 0; while (i < list.length - 1 && (x -= list[i][1]) > 0) i++;
    const [mode, , star] = list[i], fits = (c) => any || (c.modeMask === 1 << mode && c.star_min <= star + .4 && c.star_max >= star - .7 && (c.star_max <= star + .8 || c.star_min >= star - .8 || c.diff_count > 3));
    const one = (l) => l[Math.floor(Math.random() * l.length)], free = records.filter((c) => !c.nsfw && !have.has(c.id)), good = free.filter(fits), plain = good.filter((c) => !votes[c.id]);
    return RATE.map((_, r) => {
        const voted = good.filter((c) => votes[c.id] && votes[c.id][0] === r);
        const c = (voted.length && (Math.random() < .5 || !plain.length) && one(voted)) || one(plain) || one(free) || one(records.filter((c) => !mine.has(c.id)));
        return { s: c.id, m: any || !(c.modeMask & 1 << mode) ? [0, 1, 2, 3].find((m) => c.modeMask & 1 << m) || 0 : mode, any };
    });
}
const facts = new Map(); // set → its difficulties, as osu! has them now
const diffs = (s) => { if (!facts.has(s)) facts.set(s, osuFetch(`s=${s}`).catch(() => { facts.delete(s); return []; })); return facts.get(s); };

/* ---- the turn ---- */
const jobs = new Set(), tw = (ms, f, e = (x) => x) => new Promise((ok) => { const j = { t: 0, ms: calm.matches ? ms * .4 : ms, f: (x) => f(e(x)), ok }; jobs.add(j); }), out = (x) => 1 - (1 - x) ** 3, back = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2, inOut = (x) => x * x * (3 - 2 * x);
let state = 'idle', held = null, cap = null, tapped = null, spin = [0, 0], grab = null, view = 'm', pan = 0;
// how far left and how large the open CD is held: a narrow scene has less room
const fit = () => Math.min(1, cam.aspect * 1.5 / 2.4), big = () => (small() ? .62 : 1.4 * fit());
const small = () => host.clientWidth <= 820;
async function turnIt() {
    if (state !== 'idle' || el.gate.hidden === false) return; if (!ready) return load(); if (purse < COST) { snd(170, .16, 'square', .05); return; }
    state = 'busy'; host.classList.add('busy'); pay(purse - COST, -COST);
    // the answer is asked for at once; the knob keeps turning until it is here
    let e = null, got = null, fail = null; const k = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    const answer = (async () => { for (let i = 0; ; i++) { try { e ||= await choose(); got = await ask({ a: 'turn', k, c: e.map((x) => [x.s, x.m]) }); e = e[got.r]; cover(e.s); diffs(e.s); return; } catch (x) { if (x.message === 'have') e = null; if (i > 1 || x.code === 401 || x.code === 402) { fail = x; return; } if (x.code !== 409) await new Promise((r) => setTimeout(r, 900)); } } })();
    { coin.visible = true; await tw(620, (x) => { const y = Math.min(1, x * 1.35), z = Math.max(0, (x - .74) / .26); coin.position.set(1.1 + (1 - y) * .5, 2.42 - (1 - y) ** 2 * 1.3 + Math.sin(y * Math.PI) * .35, Z + .32 + (1 - y) * 1.3 - z * .5); coin.rotation.x = (1 - y) * 9; coin.rotation.y = (1 - y) * 5; }); coin.visible = false; snd(1500, .09, 'triangle', .12); snd(2100, .14, 'triangle', .09, .06); }
    stir = 1; do { let click = 0; await tw(1300, (x) => { knob.rotation.z = -Math.PI * 2 * x; if (Math.floor(x * 14) > click) { click = Math.floor(x * 14); snd(260 + click * 9, .05, 'square', .05); } }, inOut); } while (!got && !fail); knob.rotation.z = 0; stir = 0; await answer;
    if (fail) { state = 'idle'; host.classList.remove('busy'); showShareToast(t('gacha_fail')); return load(); } // the server's own count is shown again
    const { r } = got; e = { ...e, r };
    const low = pile.reduce((a, b) => (b.p.y + Math.hypot(b.p.x, b.p.z) * .3 < a.p.y + Math.hypot(a.p.x, a.p.z) * .3 ? b : a)); pile.splice(pile.indexOf(low), 1); cap = low.g; const w = new T.Vector3();
    snd(150, .2, 'sine', .2, 0, 70); await tw(160, (x) => { cap.scale.setScalar(1 - x); cap.position.y = low.p.y - x * .3; }); drop(4.6);
    cap.scale.setScalar(.8); // out of the chute, two hops, then to the eye
    const hop = HOPS, hi = [.12, .4, .12];
    for (let i = 0; i < 3; i++) { await tw([260, 330, 200][i], (x) => { cap.position.set(...hop[i].map((v, k) => v + (hop[i + 1][k] - v) * x)); cap.position.y += Math.sin(x * Math.PI) * hi[i]; cap.rotation.x += .16; cap.rotation.z += .05; }); snd(190 - i * 20, .07, 'sine', .14 - i * .04, 0, 90); }
    cap.getWorldPosition(w); cam.worldToLocal(w); near.position.set(0, small() ? .35 : 0, -6); cam.add(cap); const a = w.clone(), rx = cap.rotation.x % 6.283, rz = cap.rotation.z % 6.283; cap.traverse((o) => { o.renderOrder = 10; });
    host.classList.add('show'); lamp.material.color.set('#ffffff');
    await tw(700, (x) => { cap.position.lerpVectors(a, near.position, x); cap.position.y += Math.sin(x * Math.PI) * .3; cap.scale.setScalar(.8 + 1.1 * x); cap.rotation.set(rx * (1 - x) + .25 * x, 0, rz * (1 - x)); sheet.material.opacity = .72 * x; lamp.material.opacity = .25 * x; lamp.scale.setScalar(4); }, inOut);
    tip.classList.add('on'); state = 'ready'; lamp.userData.r = r; await new Promise((ok) => { tapped = ok; tip.focus({ preventScroll: true }); }); tapped = null; tip.classList.remove('on'); state = 'busy';
    const p = r * .6; lamp.material.color.set(RC[r]); const len = 500 + r * 150; let q = 0; // the better the prize, the longer it shakes and glows
    await tw(len, (x) => { cap.rotation.z = Math.sin(x * (24 + r * 5)) * .14 * (.4 + x); cap.scale.setScalar(1.9 + x * .15); lamp.material.opacity = .25 + x * (.3 + p * .15); lamp.scale.setScalar(4 + x * 2); if (Math.floor(x * (6 + r * 2)) > q) { q++; snd(330 + q * 50, .06, 'triangle', .07); } });
    chime(r); burst(r); held = cd(e); const g = held.g; g.traverse((o) => { o.renderOrder = o.renderOrder === 6 ? 11.5 : 11; }); g.scale.setScalar(.01); near.add(g); spin = [0, 0]; const { a: hiH, b: loH } = cap.userData, side = small() ? [0, .92] : [-1.25 * fit(), 0];
    if (r > 2) { rays.material.color.set(RC[r]); }
    await tw(900, (x) => { const o = Math.min(1, x * 2.2); hiH.position.y = o * 1.1; loH.position.y = -o * 1.1; hiH.rotation.z = o * .8; loH.rotation.z = -o * .7; cap.scale.setScalar(Math.max(.001, 2.05 * (1 - Math.max(0, o - .4) / .6))); const b = back(Math.min(1, x * 1.15)); g.scale.setScalar(Math.max(.01, b * big())); g.rotation.y = (1 - out(x)) * -9; near.position.x = side[0] * inOut(x); near.position.y = (small() ? .35 : 0) + (side[1] - (small() ? .35 : 0)) * inOut(x); rays.material.opacity = r > 2 ? x * (r === 5 ? .2 : .24) : 0; lamp.material.opacity = (.25 + p * .12) + (1 - x) * .5; });
    cam.remove(cap); cap = null; show(e, true); pay(got.n, got.back, t('gacha_back')); if (got.gift) window.gachaDayDone();
}
function show(e, fresh) {
    state = 'show'; const B = (a, body, cls = 'btn-ghost') => `<button type="button" class="btn ${cls}" data-a="${a}">${body}</button>`, mine = OSU_MODES.some((m) => getOsuCollection()[m].some((s) => s.beatmapset_id === e.s));
    info.innerHTML = `<span class="gacha-r r${e.r}">${MARK[e.r]}${esc(NAME(e.r))}${fresh ? `・${esc(t('gacha_new'))}` : ''}</span>${fresh && BACK[e.r] ? `<span class="gacha-bk"><i class="gacha-c"></i>＋${BACK[e.r]}</span>` : ''}${e.any ? `<span class="gacha-any">🎁 ${esc(t('gacha_surprise'))}</span>` : ''}
        <h3 class="gacha-t">…</h3><p class="gacha-a"></p><p class="gacha-by"></p><div class="gacha-f"></div>
        <div class="gacha-bt">${B('shelf', esc(t(fresh ? 'gacha_put' : 'shelf_back')), '')}${B('play', `${icon('play', { filled: true })}${icon('pause', { filled: true })} ${esc(t('mappools_preview'))}`, 'btn-ghost gacha-play')}${B('add', `${icon(mine ? 'check' : 'plus')} ${esc(t(mine ? 'farm_in_collection' : 'fc_add_one'))}`)}${B('more', esc(t('shelf_details')))}</div><div class="gacha-vote"></div>`;
    info.querySelector('[data-a=add]').disabled = mine; info.classList.add('on'); fill(e); if (e.v) vote(e); else ask(null, `?s=${e.s}`).then((d) => { e.v = d; vote(e); }).catch(() => { if (fresh) { e.v = { n: 0, tier: null, mine: null, need: 5 }; vote(e); } });
}
function vote(e) { // which tier does it deserve? What others said is shown only after one's own vote
    const box = info.querySelector('.gacha-vote'); if (!held || held.e !== e || !box) return; const v = e.v, done = v.mine !== null;
    box.innerHTML = `<p>${esc(done ? (v.tier === null ? t('gacha_vote_n', { n: v.n, m: v.need }) : t('gacha_vote_tier', { r: NAME(v.tier), n: v.n })) : t('gacha_vote_q'))}</p><div role="group">${RATE.map((_, r) => `<button type="button" class="gacha-r r${r}" data-v="${r}" aria-pressed="${v.mine === r}">${esc(NAME(r))}</button>`).join('')}</div>`; box.classList.toggle('done', done);
}
let casting = false;
async function cast(r) {
    if (casting) return; casting = true; const e = held.e, was = e.v, mine = was.mine === r ? null : r; e.v = { ...was, mine, n: was.n + (mine === null ? -1 : was.mine === null ? 1 : 0) }; vote(e); if (mine !== null) snd(740 + r * 110, .12, 'sine', .08);
    try { e.v = await ask({ a: 'vote', s: e.s, t: mine }); } catch { e.v = was; showShareToast(t('gacha_fail')); } casting = false; vote(e);
}
async function fill(e) { // title and numbers: from the catalogue at once, then the difficulty nearest the visitor's level
    const put1 = (c, s) => { info.querySelector(c).textContent = s; }, ok = () => held && held.e === e, ja = typeof siteLang !== 'undefined' && ['zh', 'zh-Hans', 'ja'].includes(siteLang);
    ensureCatalogData().then(({ records }) => { const c = records.find((x) => x.id === e.s); if (!c || !ok()) return; put1('.gacha-t', ja ? c.title_unicode : c.title); put1('.gacha-a', ja ? c.artist_unicode : c.artist); info.querySelector('.gacha-by').innerHTML = t('mapped_by', { n: esc(c.creator) }); if (!playing()) play(); }).catch(() => { if (ok() && !playing()) play(); });
    const [list, ts] = await Promise.all([diffs(e.s), taste()]); if (!ok() || !list.length) return;
    if (info.querySelector('.gacha-t').textContent === '…') { put1('.gacha-t', list[0].title); put1('.gacha-a', list[0].artist); }
    const want = (ts.find((x) => x[0] === e.m) || [0, 0, 3])[2], of = list.filter((b) => Number(b.mode) === e.m), b = (of.length ? of : list).reduce((p, q) => (Math.abs(q.difficultyrating - want) < Math.abs(p.difficultyrating - want) ? q : p)), len = Number(b.total_length) || 0, col = starRatingColor(b.difficultyrating);
    info.querySelector('.gacha-f').innerHTML = `<b style="background:${col};color:${onAccentColor(hexToRgb(col))}">★ ${Number(b.difficultyrating).toFixed(2)}</b><span>${modeIconSvg(OSU_MODES[Number(b.mode)], col)} ${esc(b.version)}</span><span>${Math.round(b.bpm)} BPM</span><span>${Math.floor(len / 60)}:${String(len % 60).padStart(2, '0')}</span>`;
}
async function put() {
    if (state !== 'show') return; state = 'busy'; info.classList.remove('on'); hush(); if (typeof closeCategoryPicker === 'function') closeCategoryPicker(); const it = held, g = it.g, fresh = it.i == null;
    let i = it.i; if (fresh) { own.push(it.e); if (page !== pages() - 1) { page = pages() - 1; own.pop(); stock(); own.push(it.e); } pager(); i = (own.length - 1) % PER; }
    if (small() && fresh) go('s');
    S.updateMatrixWorld(); const w = new T.Vector3(); g.getWorldPosition(w); Sh.worldToLocal(w); const k0 = g.scale.x * 1, to = slot(i), r0 = [g.rotation.x, g.rotation.y], o0 = it.open || 0; Sh.add(g); g.traverse((o) => { if (o.renderOrder !== 11.5) o.renderOrder = 0; else o.renderOrder = 6; });
    const s0 = sheet.material.opacity, l0 = lamp.material.opacity, y0 = rays.material.opacity; host.classList.remove('show');
    await tw(800, (x) => { g.position.lerpVectors(w, to, x); g.position.z += Math.sin(x * Math.PI) * .9; g.scale.setScalar(k0 + (K - k0) * x); g.rotation.set(r0[0] * (1 - x) - .05 * x, r0[1] * (1 - x), 0); it.lid.rotation.y = -o0 * (1 - Math.min(1, x * 2)) * 2.5; sheet.material.opacity = s0 * (1 - x); lamp.material.opacity = l0 * (1 - x); rays.material.opacity = y0 * (1 - x); }, inOut);
    it.dk.visible = false; it.open = 0; if (fresh) cases[i] = it; it.i = null; snd(220, .09, 'sine', .15, 0, 120); held = null; state = 'idle'; host.classList.remove('busy');
}
async function take(it) { // from the shelf to the eye
    state = 'busy'; host.classList.add('busy', 'show'); held = it; it.i = cases.indexOf(it); const g = it.g, w = new T.Vector3(); near.position.set(small() ? 0 : -1.25 * fit(), small() ? .92 : 0, -6); S.updateMatrixWorld(); g.getWorldPosition(w); near.worldToLocal(w); near.add(g); g.traverse((o) => { o.renderOrder = o.renderOrder === 6 ? 11.5 : 11; }); spin = [0, 0]; lamp.material.color.set(RC[it.e.r]); rays.material.color.set(RC[it.e.r]); lamp.scale.setScalar(6);
    await tw(650, (x) => { g.position.set(w.x * (1 - x), w.y * (1 - x), w.z * (1 - x)); g.scale.setScalar(K + (big() - K) * x); g.rotation.set(-.05 * (1 - x), 0, 0); sheet.material.opacity = .72 * x; lamp.material.opacity = (.2 + it.e.r * .07) * x; rays.material.opacity = it.e.r > 2 ? .22 * x : 0; }, inOut); show(it.e, false);
}

/* ---- pointer, buttons ---- */
const ray = new T.Raycaster(), at = (e) => { const b = cv.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), cam); return ray; };
let down = null;
cv.onpointerdown = (e) => { down = [e.clientX, e.clientY, 0]; if (state === 'show') cv.setPointerCapture(e.pointerId); };
cv.onpointermove = (e) => { if (down && state === 'show') { spin[1] += (e.clientX - down[0]) * .009; spin[0] = Math.max(-.9, Math.min(.9, spin[0] + (e.clientY - down[1]) * .007)); down = [e.clientX, e.clientY, down[2] + 1]; } else if (state === 'idle' && !deco) cv.style.cursor = at(e).intersectObjects([M, ...cases.map((c) => c.g)], true).length ? 'pointer' : ''; };
cv.onpointercancel = () => { down = null; };
cv.onpointerup = (e) => { const d0 = down; down = null; if (!d0 || d0[2] > 3) return; if (state === 'ready') return tapped(); if (state === 'show') { const h = at(e).intersectObjects([held.g], true)[0]; if (h) held.want = !held.want; else put(); return; } if (state !== 'idle' || deco) return; const h = at(e).intersectObjects([M, ...cases.map((c) => c.g)], true)[0]; if (!h) return; if (h.object.userData.it) take(h.object.userData.it); else turnIt(); };
el.go.onclick = turnIt; tip.onclick = () => { if (tapped) tapped(); };
el.snd.onclick = () => { loud = !loud; store('gacha_sound', loud ? '1' : '0'); labels(); };
info.onclick = (e) => { const b = e.target.closest('button'); if (!b || state !== 'show') return; const id = held.e.s; if (b.dataset.v) return cast(Number(b.dataset.v)); if (b.dataset.a === 'shelf') put(); if (b.dataset.a === 'play') play(); if (b.dataset.a === 'more') openBeatmapDrawer(id); if (b.dataset.a === 'add') addSetFromCardButton(id, { stopPropagation() {}, currentTarget: b }).then(() => { if (OSU_MODES.some((m) => getOsuCollection()[m].some((s) => s.beatmapset_id === id)) && b.isConnected) { b.disabled = true; b.innerHTML = `${icon('check')} ${esc(t('farm_in_collection'))}`; } }); };
host.querySelector('.gacha-pages').onclick = (e) => { const b = e.target.closest('button'); if (b && state === 'idle') { page += Number(b.dataset.p); stock(); } };
const go = (v) => { view = v; host.classList.toggle('shelf', v === 's'); host.querySelectorAll('.gacha-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); }; host.querySelector('.gacha-tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) go(b.dataset.v); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state === 'show' && host.offsetParent && !document.documentElement.classList.contains('beatmap-modal-open')) put(); });

/* ---- 🛋️ decorating: a click tries a thing in the room; what is not bought goes back when the shop closes ---- */
const W2 = (zh, en) => (siteLang.startsWith('zh') ? zh : en), nameOf = (id) => W2(...NAMES[id]); // words of the sample, js/i18n once decided
const SLOTS = [['room', 'room', () => W2('房間', 'Room')], ['rug', 'rug', () => W2('地毯', 'Rug')], ['left', 'prop', () => W2('左邊', 'Left')], ['mid', 'prop', () => W2(small() ? '右邊' : '中間', small() ? 'Right' : 'Middle')], ['wall', 'wall', () => W2('牆上', 'Wall')], ['top', 'top', () => W2('天花板', 'Ceiling')]];
let goods = {}, items = [], saved = {}, trying = null, deco = false, tab = 'room', shots = {}, buying = false;
function keep(d) { goods = d.shop; items = d.items; saved = d.deck; Room.set(saved); }
const has = (id) => !goods[id][1] || items.includes(id);
const withIt = (id) => { const d = { room: 'plain', ...saved }, off = d[tab] === id; for (const s in d) if (d[s] === id) delete d[s]; if (!off) d[tab] = id; return d; };
function shop() {
    const kind = SLOTS.find((s) => s[0] === tab)[1], list = Object.keys(goods).filter((id) => goods[id][0] === kind), now = { room: 'plain', ...saved }[tab]; let drew = false;
    for (const id of list) if (!shots[id]) { shots[id] = Room.shot(R, S, id, kind); drew = true; }
    if (drew) { R.setPixelRatio(Math.min(devicePixelRatio, 2)); size(); R.render(S, cam); }
    const n = trying && goods[trying][1], poor = trying && purse < n;
    el.shop.innerHTML = `<div class="gacha-shop-h"><b>🛋️ ${esc(W2('布置房間', 'Decorate'))}</b><button type="button" class="gacha-x" data-x aria-label="${esc(W2('完成', 'Done'))}">${esc(W2('完成', 'Done'))}</button></div>
        <div class="gacha-shop-t" role="tablist">${SLOTS.map(([s, , f]) => `<button type="button" role="tab" data-s="${s}" aria-selected="${s === tab}">${esc(f())}</button>`).join('')}</div>
        <div class="gacha-shop-l">${list.map((id) => { const at = Object.keys(saved).find((s) => saved[s] === id && s !== tab); return `<button type="button" data-i="${id}" class="${id === now && !trying ? 'on' : ''}${id === trying ? ' try' : ''}"><img src="${shots[id]}" alt="" width="200" height="160"><b>${esc(nameOf(id))}</b><small>${id === now && !trying ? `✓ ${esc(W2('使用中', 'In use'))}` : has(id) ? esc(at ? W2('放在另一邊', 'On the other side') : W2('已擁有', 'Owned')) : `<i class="gacha-c"></i>${goods[id][1]}`}</small></button>`; }).join('')}</div>
        <div class="gacha-shop-b">${trying ? `<span>${esc(W2('試擺中：', 'Trying: '))}<b>${esc(nameOf(trying))}</b></span><button type="button" class="btn" data-buy ${poor || buying ? 'disabled' : ''}>${poor ? esc(W2(`還差 ${n - purse} 金幣`, `${n - purse} coins short`)) : `${esc(W2('買下', 'Buy'))} <i class="gacha-c"></i>${n}`}</button>` : `<span>${esc(W2(tab === 'room' ? '點一下就能先試擺，喜歡再買。' : '點一下先試擺，再點一次收起來。', tab === 'room' ? 'Click to try it out, buy it if you like it.' : 'Click to try it out, click again to put it away.'))}</span>`}</div>`;
}
function openShop(v) { if (v && (state !== 'idle' || !ready)) return; deco = v; trying = null; host.classList.toggle('deco', v); el.shop.hidden = !v; Room.set(saved); if (v) { go('m'); shop(); } }
async function saveRoom(body, d) { buying = true; const was = saved; saved = d; Room.set(d); try { const r = await ask({ ...body, d }); if (r.n !== purse) pay(r.n, r.n - purse); keep(r); trying = null; } catch (x) { saved = was; Room.set(trying ? withIt(trying) : was); showShareToast(t('gacha_fail')); } buying = false; if (deco) shop(); }
el.deco.onclick = () => openShop(!deco);
el.shop.onclick = (e) => { const b = e.target.closest('button'); if (!b || buying) return; if ('x' in b.dataset) return openShop(false); if (b.dataset.s) { tab = b.dataset.s; trying = null; Room.set(saved); return shop(); }
    if ('buy' in b.dataset) { const i = trying; if (i) { snd(880, .12, 'sine', .1); snd(1320, .2, 'sine', .1, .09); saveRoom({ a: 'buy', i }, withIt(i)); } return; }
    const id = b.dataset.i; if (!id) return; snd(520, .06, 'triangle', .08); if (has(id)) { if (tab === 'room' && (saved.room || 'plain') === id) { trying = null; Room.set(saved); return shop(); } trying = null; return saveRoom({ a: 'deck' }, withIt(id)); } trying = trying === id ? null : id; Room.set(trying ? withIt(trying) : saved); shop(); };

/* ---- words, sizes, the loop ---- */
function labels() {
    el.sub.textContent = t('gacha_sub', { n: DAILY, c: COST }); el.hint.textContent = t('gacha_shelf_hint'); tip.textContent = t('gacha_open');
    el.snd.textContent = loud ? '🔊' : '🔇'; el.snd.title = t('gacha_sound'); el.snd.setAttribute('aria-label', t('gacha_sound')); el.snd.setAttribute('aria-pressed', loud);
    host.querySelector('[data-v=m]').textContent = `🎰 ${t('gacha_machine')}`; host.querySelector('[data-v=s]').textContent = `💿 ${t('gacha_shelf')}`;
    el.rates.innerHTML = RATE.map((n, r) => `<div><span class="gacha-r r${r}">${esc(NAME(r))} ${n}%</span>${BACK[r] ? `<small>＋${BACK[r]}<i class="gacha-c"></i></small>` : ''}</div>`).join('');
    el.deco.textContent = `🛋️ ${W2('布置房間', 'Decorate')}`; if (deco) shop(); signs.forEach((f) => f()); pager(); button(); gate(); if (state === 'show') show(held.e, held.i == null);
}
function size() {
    const w = host.clientWidth, h = host.clientHeight; if (!w) return; host.classList.toggle('is-small', small()); host.classList.toggle('is-mid', w < 1250); R.setSize(w, h, false); cam.aspect = w / h; const t = Math.tan(14 * Math.PI / 180), s = small();
    M.position.x = s ? 0 : -3.1; Sh.position.set(s ? 12 : 3.15, s ? 1.1 : .75, -.3); cam.userData.d = s ? Math.max(4.9 / t, 2.1 / t / cam.aspect) : Math.max(3.85 / t, 6.4 / t / cam.aspect); cam.userData.s = s ? 3.2 / t / cam.aspect : 0; cam.updateProjectionMatrix(); Room.size(s); Sh.userData.foot.scale.y = Sh.position.y - .05;
}
let last = 0, raf = 0, decoAt = 0;
function frame(n) {
    raf = 0; if (!host.offsetParent) return; // another page is open: nothing is drawn until mount()
    raf = requestAnimationFrame(frame); const dt = Math.min(50, n - last); last = n; clk.value = n / 1000;
    physics(); physics(); roll();
    for (const j of [...jobs]) { j.t += dt; const x = Math.min(1, j.t / j.ms); j.f(x); if (x === 1) { jobs.delete(j); j.ok(); } }
    pan += ((view === 's' && small() ? 1 : 0) - pan) * Math.min(1, dt * .008); const D = cam.userData.d + ((cam.userData.s || cam.userData.d) - cam.userData.d) * pan; cam.position.set(12 * pan, 3 + .25, D); decoAt += ((deco ? 1 : 0) - decoAt) * Math.min(1, dt * .008); cam.lookAt(12 * pan, (small() ? 2.58 : 2.55) - decoAt * (small() ? 2.3 : 0), 0); Room.root.position.x = 12 * pan; Room.tick(n, calm.matches);
    if (state === 'idle' && !el.go.disabled && !calm.matches) { knob.scale.setScalar(1 + Math.max(0, Math.sin(n / 260)) * .05); } else knob.scale.setScalar(1);
    if (state === 'ready') { cap.rotation.z = Math.sin(n / 90) * .1 * Math.max(0, Math.sin(n / 420)); cap.rotation.y += .01; }
    if (held && state === 'show') { const g = held.g; g.rotation.x += (spin[0] + Math.sin(n / 1300) * .1 - g.rotation.x) * .15; g.rotation.y += (spin[1] + Math.sin(n / 1000) * .32 - g.rotation.y) * .15; held.open = (held.open || 0) + ((held.want ? 1 : 0) - (held.open || 0)) * .12; held.lid.rotation.y = -held.open * 2.5; held.dk.visible = held.open > .02; { const on = playing(); info.querySelector('.gacha-play')?.classList.toggle('on', on); if (on) held.dk.rotation.z -= dt * .0025; } }
    rays.rotation.z = n / 4000; if (state === 'show' && held && held.e.r === 5) { rays.material.color.set(`hsl(${Math.floor(n / 14) % 360},90%,72%)`); lamp.material.color.copy(rays.material.color); }
    if (spT < 2) { spT += dt / 1000; for (let i = 0; i < N * 3; i++) { spP[i] += spV[i] * dt / 1000; spV[i] *= .985; if (i % 3 === 1) spV[i] -= dt * .0012; } spG.attributes.position.needsUpdate = true; sparks.material.opacity = Math.max(0, 1 - spT / 1.7); }
    R.render(S, cam);
}
new ResizeObserver(size).observe(host);
let lang = '';
export function mount() {
    if (lang !== siteLang) { lang = siteLang; labels(); }
    size(); if (!raf) raf = requestAnimationFrame(frame);
    if (state === 'idle') load();
}
window.gachaWords = () => { if (host.offsetParent) mount(); };
document.fonts?.ready.then(() => signs.forEach((f) => f()));
