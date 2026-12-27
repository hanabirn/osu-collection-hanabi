/* 🏆 The champions' 3D trophies on the event's award stage (js/event/event-page.js awardStage).
   Loaded only when the stage shows. The model is made in Blender (scripts/trophy/) and packed into
   assets/trophy/champion.dat: the mode's icon and the name on the plate are added here.
   One canvas lies over the stage and draws each trophy into its own .ev-aw-tro box, so a stage with two champions
   needs one WebGL context. Without WebGL the crown stays. */
import * as T from '../vendor/three-site.js'; // three.js, only the used parts (scripts/three-bundle.mjs)

const COLOR = { standard: '#ff4fa3', taiko: '#ff7a2e', catch: '#35d07f', mania: '#8b63ff' };
let R, scene, cam, model, stage, items = [], raf = 0, seen = false, watch, sized;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

async function loadModel() {
    const res = await fetch('assets/trophy/champion.dat');
    if (!res.ok) throw new Error('trophy ' + res.status);
    const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const b = new Uint8Array(buf), jl = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + jl)));
    let o = 4 + jl;
    const deltas = (n, k) => { // zigzag differences, one byte plane after another (packs smaller)
        const a = new Uint32Array(n); let p = 0;
        for (let i = 0; i < n; i++) { let z = 0; for (let q = 0; q < k; q++) z |= b[o + q * n + i] << (8 * q); p += (z >>> 1) ^ -(z & 1); a[i] = p; }
        o += n * k; return a;
    };
    const parts = head.parts.map((h) => {
        const pos = new Float32Array(h.v * 3), nor = new Int8Array(h.v * 3);
        for (let a = 0; a < 3; a++) { const d = deltas(h.v, 2); for (let i = 0; i < h.v; i++) pos[i * 3 + a] = h.lo[a] + d[i] * h.s; }
        for (let a = 0; a < 3; a++) { for (let i = 0; i < h.v; i++) nor[i * 3 + a] = b[o + i] << 24 >> 24; o += h.v; }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(pos, 3));
        g.setAttribute('normal', new T.BufferAttribute(nor, 3, true));
        if (h.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(h.uv), 2));
        g.setIndex(new T.BufferAttribute(deltas(h.i, 3), 1));
        return { m: h.m, g };
    });
    return { parts, icon: head.icon };
}

/* a softly lit room for the metal to mirror */
function room() {
    const s = new T.Scene(), box = new T.BoxGeometry();
    const add = (c, k, p, z) => { const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...p); m.scale.set(...z); s.add(m); };
    add('#b3a6a8', 1.15, [0, 0, 0], [20, 14, 20]);
    add('#ffffff', 14, [0, 6.8, 0], [7, .1, 5]);
    add('#fff0dc', 11, [-9.8, 2, 3], [.1, 7, 3]);
    add('#ffffff', 9, [9.8, 2, 2], [.1, 6, 2.4]);
    add('#ffffff', 5, [3, 3, 9.8], [2.4, 5, .1]);
    add('#241a22', .6, [0, -6.8, 0], [19, .1, 19]);
    add('#120d12', 1, [-4, 0, 8], [2.5, 12, .2]);
    return s;
}

/* the mode's icon as solid shapes on a 100 × 100 field (mania: three bars, the middle one longest, like osu!'s; a player's suggestion 2026-12-27) */
function iconShapes(mode) {
    const disc = (x, y, r) => { const s = new T.Shape(); s.absarc(x, y, r, 0, Math.PI * 2); return s; };
    const ring = (r, w) => { const s = disc(0, 0, r + w); s.holes.push(new T.Path().absarc(0, 0, r - w, 0, Math.PI * 2, true)); return s; };
    const bar = (x, y, w, h, r) => { const s = new T.Shape(); s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; };
    const out = [ring(41, 3.5)];
    if (mode === 'taiko') out.push(ring(29, 3), bar(-3, -27, 6, 54, .5));
    else if (mode === 'catch') out.push(disc(0, 12, 8), disc(-12, -10, 6.5), disc(12, -10, 6.5));
    else if (mode === 'mania') [[-19, 28], [-4.5, 48], [10, 28]].forEach(([x, h]) => out.push(bar(x, -h / 2, 9, h, 4.4)));
    else out.push(disc(0, 0, 22));
    return out;
}

function plateTexture(name, sub) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 387;
    const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 1024, 387);
    l.addColorStop(0, '#e9b85c'); l.addColorStop(.5, '#ffe3a0'); l.addColorStop(1, '#c98f35');
    g.fillStyle = l; g.fillRect(0, 0, 1024, 387); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#3a2208';
    const font = getComputedStyle(document.body).fontFamily;
    const line = (text, w, z, y) => { do g.font = `${w} ${z}px ${font}`; while (g.measureText(text).width > 930 && (z -= 4) > 30); g.fillText(text, 512, y); };
    line(name, 800, 150, 165); line(sub, 700, 64, 305);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    return t;
}

let shared;
function trophy(el) {
    const mode = el.dataset.mode, c = COLOR[mode] || COLOR.standard, g = new T.Group();
    shared ||= {
        gold: new T.MeshPhysicalMaterial({ color: '#ffbf47', metalness: 1, roughness: .19, clearcoat: .4, side: T.DoubleSide }),
        satin: new T.MeshPhysicalMaterial({ color: '#f0ad3c', metalness: 1, roughness: .42, side: T.DoubleSide }),
        deep: new T.MeshPhysicalMaterial({ color: '#21131f', metalness: .6, roughness: .35 }),
        marble: new T.MeshPhysicalMaterial({ color: '#0d0a10', roughness: .16, clearcoat: .8 }),
    };
    const own = [];
    for (const p of model.parts) {
        let m = shared[p.m];
        if (!m) { m = new T.MeshPhysicalMaterial({ metalness: .7, roughness: .4, map: plateTexture(el.dataset.name, el.dataset.sub) }); own.push(m); }
        g.add(new T.Mesh(p.g, m));
    }
    const im = new T.MeshPhysicalMaterial({ color: c, emissive: c, emissiveIntensity: .45, roughness: .22, clearcoat: 1 });
    const ig = new T.ExtrudeGeometry(iconShapes(mode), { depth: 8, bevelEnabled: true, bevelThickness: 2, bevelSize: .4, bevelSegments: 3, curveSegments: 32 });
    const icon = new T.Mesh(ig, im);
    icon.scale.setScalar(.56 / 88); icon.position.set(...model.icon); icon.rotation.x = .2; g.add(icon);
    own.push(im);
    return { el, g, own, ig, turn: 0, vel: 0, held: false };
}

function free() {
    for (const it of items) { scene.remove(it.g); it.ig.dispose(); it.own.forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); }
    items = [];
}

function size() {
    if (!stage) return;
    R.setSize(stage.clientWidth, stage.clientHeight, false);
}

function draw(t) {
    raf = 0;
    if (!stage || !stage.isConnected) { stop(); return; }
    const s = stage.getBoundingClientRect(), W = stage.clientWidth, H = stage.clientHeight;
    R.setScissorTest(false); R.clear(); R.setScissorTest(true);
    let moving = !calm.matches;
    items.forEach((it, i) => {
        const r = it.el.getBoundingClientRect(), w = r.width, h = r.height, x = r.left - s.left, y = H - (r.bottom - s.top);
        if (!w || !h) return;
        if (!it.held) { it.turn += it.vel; it.vel *= .95; it.turn += (0 - Math.atan2(Math.sin(it.turn), Math.cos(it.turn))) * (Math.abs(it.vel) < .01 ? .03 : 0); }
        if (it.held || Math.abs(it.vel) > .001 || Math.abs(Math.sin(it.turn / 2)) > .002) moving = true;
        it.g.rotation.y = it.turn + (calm.matches ? -.25 : Math.sin(t / 1900 + i * .8) * .5);
        items.forEach((o) => { o.g.visible = o === it; });
        R.setViewport(x, y, w, h); R.setScissor(x, y, w, h);
        cam.aspect = w / h; cam.updateProjectionMatrix();
        // the whole trophy (about 2.9 wide, 4.1 tall) fits the box
        const d = Math.max(2.08 / Math.tan(cam.fov * Math.PI / 360), 1.6 / Math.tan(cam.fov * Math.PI / 360) / cam.aspect) + .9;
        cam.position.set(0, 3, d); cam.lookAt(0, 2.02, 0);
        // slide the picture so the foot's nearest corner (turned to the front) ends 3px above the box's lower edge
        cam.updateMatrixWorld();
        const foot = new T.Vector3(0, 0, 1.22).project(cam).y;
        cam.projectionMatrix.elements[9] = foot - (-1 + 6 / h);
        R.render(scene, cam);
    });
    if (seen && moving) raf = requestAnimationFrame(draw);
}
function go() { if (!raf && seen && !document.hidden) raf = requestAnimationFrame(draw); }
function stop() { cancelAnimationFrame(raf); raf = 0; }

function grab(it) {
    const el = it.el; let x = 0;
    el.onpointerdown = (e) => { it.held = true; it.vel = 0; x = e.clientX; el.setPointerCapture(e.pointerId); go(); };
    el.onpointermove = (e) => { if (!it.held) return; it.vel = (e.clientX - x) * .011; it.turn += it.vel; x = e.clientX; };
    el.onpointerup = el.onpointercancel = () => { it.held = false; go(); };
}

/* draws the trophies of this stage; called after every render of the event page */
export async function mount(el) {
    if (!R) {
        R = new T.WebGLRenderer({ antialias: true, alpha: true });
        R.setPixelRatio(Math.min(devicePixelRatio, 2)); R.autoClear = false;
        R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
        R.domElement.className = 'ev-aw-3d'; R.domElement.setAttribute('aria-hidden', 'true');
        scene = new T.Scene(); cam = new T.PerspectiveCamera(26, 1, .1, 60);
        scene.environment = new T.PMREMGenerator(R).fromScene(room(), .03).texture;
        const key = new T.DirectionalLight('#fff1dc', 2); key.position.set(3, 7, 6); scene.add(key);
        for (const [c, x] of [['#f472b6', -5], ['#8b7bff', 5]]) { const l = new T.PointLight(c, 45); l.position.set(x, 4, -4); scene.add(l); }
        document.addEventListener('visibilitychange', go);
        addEventListener('resize', () => { size(); go(); });
        watch = new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; if (seen) go(); else stop(); });
    }
    model ||= await loadModel();
    if (!el.isConnected) return;
    if (document.fonts) await document.fonts.ready;
    free(); watch.disconnect(); if (sized) sized.disconnect();
    stage = el; stage.appendChild(R.domElement); size();
    items = [...stage.querySelectorAll('.ev-aw-tro')].map(trophy);
    items.forEach((it) => { scene.add(it.g); grab(it); });
    stage.classList.add('has-3d');
    sized = new ResizeObserver(() => { size(); go(); }); sized.observe(stage);
    watch.observe(stage);
}
