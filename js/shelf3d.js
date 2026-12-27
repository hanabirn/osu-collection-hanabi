/* 💿 3D shelf: a third way to show the collection (js/osu.js osuViewMode 'shelf'), loaded only when chosen.
   Every set of the page is a CD standing on a wooden shelf; a click brings it forward, opens the case and spins the disc.
   mount(host, sets) is called after every render of the list: with the same sets it only goes on where it was.
   Covers come through /osu-cover (assets.ppy.sh sends no CORS headers, which WebGL needs). */
import * as T from './vendor/three-site.js';

const CW = 1.42, CH = 1.25, CD = .11, ROW = 1.56, STEP = 1.55;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let R, S, cam, shelf, cases, led, host, cv, tip, info, cols = 8, rows = 3, W = 0, small = false;
let labels = [], items = [], sel = null, hov = null, turn = 0, raf = 0, seen = false, watch, sized, dim, key = '', until = 0, last = null, guest = null; // guest: someone else's collection (收藏廣場), { mark(id) → text }
const covers = new Map(), wake = (ms = 1500) => { until = Math.max(until, performance.now() + ms); if (!raf && seen && !document.hidden) raf = requestAnimationFrame(frame); };

export const layout = (width) => (width < 620 ? { cols: 3, rows: 4 } : width < 900 ? { cols: 6, rows: 3 } : { cols: 8, rows: 3 });

const phys = (c, o = {}) => new T.MeshPhysicalMaterial({ color: c, roughness: .4, ...o });
let M;
function wood() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#33241f'; g.fillRect(0, 0, 1024, 256); // dark walnut
    for (let i = 0; i < 420; i++) {
        const y = Math.random() * 256, a = Math.random() * 6, f = .003 + Math.random() * .006;
        g.strokeStyle = `rgba(${Math.random() < .5 ? '12,7,6' : '122,90,70'},${Math.random() * .2})`; g.lineWidth = .5 + Math.random() * 1.8; g.beginPath();
        for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x * f + i) * a);
        g.stroke();
    }
    return tex(c);
}
function tex(c) { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }

function setup() {
    R = new T.WebGLRenderer({ antialias: true, alpha: true }); R.setPixelRatio(Math.min(devicePixelRatio, 2));
    R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
    cv = R.domElement; cv.className = 'shelf3d-cv';
    S = new T.Scene(); cam = new T.PerspectiveCamera(24, 1, .1, 100);
    const rm = new T.Scene(), box = new T.BoxGeometry();
    for (const [c, k, p, z] of [['#b3a6a8', .55, [0, 0, 0], [20, 14, 20]], ['#ffffff', 12, [0, 6.8, 0], [7, .1, 5]], ['#ffd9ec', 9, [-9.8, 2, 3], [.1, 7, 3]], ['#dfe4ff', 9, [9.8, 2, 2], [.1, 6, 2.4]]]) {
        const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(...p); m.scale.set(...z); rm.add(m);
    }
    S.environment = new T.PMREMGenerator(R).fromScene(rm, .03).texture; S.environmentIntensity = .3;
    const sun = new T.DirectionalLight('#fff0e2', 2.4); sun.position.set(-4, 7, 12); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 8, bottom: -8, near: 1, far: 34 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02; S.add(sun);
    M = { wood: phys('#ffffff', { map: wood(), roughness: .42, clearcoat: .35, clearcoatRoughness: .3 }), back: phys('#2c1922', { roughness: .8 }), plastic: phys('#17141a', { roughness: .25, clearcoat: .8 }),
        tray: phys('#2b272f', { roughness: .5 }), hub: phys('#4a4450', { roughness: .4 }), spine: phys('#211c24', { roughness: .35, clearcoat: .8 }) };
    led = new T.MeshBasicMaterial();
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, '#fff'); r.addColorStop(.35, '#ffffff66'); r.addColorStop(1, '#fff0'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    M.glow = new T.SpriteMaterial({ map: new T.CanvasTexture(c), opacity: .33, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    dim = new T.Mesh(new T.PlaneGeometry(60, 40), new T.MeshBasicMaterial({ color: '#0b070a', transparent: true, opacity: 0, depthWrite: false })); dim.position.z = 1.35;
    shelf = new T.Group(); cases = new T.Group(); S.add(shelf, cases, dim);
    watch = new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; wake(); }); sized = new ResizeObserver(() => { // drawn while its page was hidden (width 0) or the window changed: another number of cases fits
        if (!host || !host.clientWidth) return; const L = layout(host.clientWidth);
        if (last && (L.cols !== cols || L.rows !== rows)) mount(host, last, guest); else size();
    });
    document.addEventListener('visibilitychange', () => wake());
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && sel && !document.querySelector('.osu-category-picker.open') && !document.documentElement.classList.contains('beatmap-modal-open') && host && host.isConnected) close(); });
    cv.addEventListener('pointermove', move); cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY, 0]; if (sel) cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', () => { down = null; }); cv.addEventListener('pointerleave', () => { hov = null; tip.hidden = true; wake(); });
}

function board(w, h, d, x, y, z, m) { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = m !== M.back; b.receiveShadow = true; shelf.add(b); }
function build() {
    shelf.traverse((o) => { if (o.geometry && o.isMesh) o.geometry.dispose(); }); shelf.clear();
    W = cols * STEP + .4; const top = rows * ROW / 2;
    board(W, rows * ROW, .1, 0, 0, -1.02, M.back);
    for (let r = 0; r <= rows; r++) {
        const y = top - r * ROW; board(W + .32, .13, 1.9, 0, y, -.12, M.wood);
        if (r === rows) continue;
        const l = new T.Mesh(new T.BoxGeometry(W - .1, .03, .05), led); l.position.set(0, y - .1, -.85); shelf.add(l);
        const g = new T.Sprite(M.glow); g.scale.set(W * 1.05, 1.9, 1); g.position.set(0, y - .28, -.93); shelf.add(g);
        const f = new T.Sprite(M.glow); f.scale.set(W * 1.1, 1.1, 1); f.position.set(0, y - ROW + .12, -.9); shelf.add(f); // light on the board the cases stand on
    }
    for (const s of [-1, 1]) board(.16, rows * ROW + .13, 1.9, s * (W / 2 + .08), 0, -.12, M.wood);
}

function plain(m) { // no cover on osu!: a plain sleeve with the title
    const h = (m.beatmapset_id * 47) % 360, c = document.createElement('canvas'); c.width = 580; c.height = 510; const g = c.getContext('2d'), l = g.createLinearGradient(0, 0, 580, 510);
    l.addColorStop(0, `hsl(${h} 45% 34%)`); l.addColorStop(1, `hsl(${h + 40} 50% 16%)`); g.fillStyle = l; g.fillRect(0, 0, 580, 510);
    const f = getComputedStyle(document.body).fontFamily; g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `800 54px ${f}`; g.fillText(m.title, 290, 250, 520); g.globalAlpha = .75; g.font = `600 32px ${f}`; g.fillText(m.artist, 290, 310, 500);
    return c;
}
function cover(m) {
    const id = m.beatmapset_id;
    if (!covers.has(id)) covers.set(id, new Promise((ok) => {
        const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(plain(m));
        im.src = `/.netlify/functions/osu-cover?id=${id}&size=list`;
    }));
    return covers.get(id);
}
function crop(t, a) { const w = t.image.width / t.image.height; if (w > a) { t.repeat.set(a / w, 1); t.offset.set((1 - a / w) / 2, 0); } else { t.repeat.set(1, w / a); t.offset.set(0, (1 - w / a) / 2); } return t; }

let G;
function disc() {
    const s = new T.Shape(); s.absarc(0, 0, .57, 0, Math.PI * 2, false); s.holes.push(new T.Path().absarc(0, 0, .075, 0, Math.PI * 2, true));
    const g = new T.ExtrudeGeometry(s, { depth: .012, bevelEnabled: false, curveSegments: 72 }), u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 1.14 + .5, u.getY(i) / 1.14 + .5);
    return g;
}
const DX = .035; // the tray lies right of the case's spine: the disc turns around its middle
function make(m) {
    G ||= { box: new T.BoxGeometry(CW, CH, CD), lid: new T.BoxGeometry(CW - .07, CH, .025), disc: disc(), well: new T.CylinderGeometry(.6, .6, .012, 64).rotateX(Math.PI / 2), hub: new T.CylinderGeometry(.07, .07, .07, 32).rotateX(Math.PI / 2), spine: new T.BoxGeometry(.07, CH, .027) };
    const g = new T.Group(), lm = phys('#241c24', { roughness: .2, clearcoat: 1, clearcoatRoughness: .04, emissiveIntensity: 0 }), dm = phys('#ffffff', { roughness: .22, clearcoat: 1, iridescence: .6, iridescenceIOR: 1.6 });
    const add = (geo, mat, x, z, to = g) => { const o = new T.Mesh(geo, mat); o.position.set(x, 0, z); to.add(o); return o; };
    const base = add(G.box, M.plastic, 0, 0); base.castShadow = base.receiveShadow = true;
    add(G.well, M.tray, DX, CD / 2 - .003).receiveShadow = true; add(G.hub, M.hub, DX, CD / 2 - .012); add(G.spine, M.spine, -CW / 2 + .035, CD / 2 + .013);
    const lid = new T.Group(); lid.position.set(-CW / 2 + .07, 0, CD / 2 + .036); g.add(lid);
    add(G.lid, [M.plastic, M.plastic, M.plastic, M.plastic, lm, lm], (CW - .07) / 2, -.0225 + .0125, lid).castShadow = true;
    const dk = add(G.disc, dm, DX, CD / 2 + .004); dk.visible = false; dk.castShadow = true;
    const it = { m, g, lid, lm, dm, dk, open: 0, at: 0, maps: [] }; g.traverse((o) => { o.userData.it = it; });
    cover(m).then((im) => {
        if (!items.includes(it)) return;
        for (const [mat, a] of [[lm, CW / CH], [dm, 1]]) { const t = new T.Texture(im); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; crop(t, a); t.needsUpdate = true; mat.map = t; mat.color.set('#fff'); if (mat === lm) { lm.emissive.set('#fff'); lm.emissiveMap = t; } mat.needsUpdate = true; it.maps.push(t); }
        wake(400);
    });
    return it;
}

/* 依歌手分組: a name plate on the board's front edge under each artist's cases (again on every row and page they go on) */
function plates(sets) {
    for (const m of labels) { shelf.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); }
    labels = []; const n = Math.min(sets.length, cols * rows), h = small ? .27 : .21, px = 230, font = getComputedStyle(document.body).fontFamily;
    for (let a = 0; a < n;) {
        const s = sets[a], row = Math.floor(a / cols); let b = a;
        while (b + 1 < n && sets[b + 1].__groupKey === s.__groupKey && Math.floor((b + 1) / cols) === row) b++;
        if (s.__groupLabel) {
            const room = (b - a) * STEP + CW, c = document.createElement('canvas'), g = c.getContext('2d'), H = Math.round(h * px), f = Math.round(H * .62), num = `  ${s.__groupSize}`;
            const set = () => { g.font = `700 ${f}px ${font}`; g.textBaseline = 'middle'; }; set();
            const nw = g.measureText(num).width; let name = String(s.__groupLabel), cut = name;
            while (cut && g.measureText(cut === name ? cut : `${cut}…`).width > room * px - nw - f * 1.4) cut = cut.slice(0, -1);
            if (cut !== name) cut = `${cut.trimEnd()}…`;
            c.width = Math.ceil(g.measureText(cut).width + nw + f * 1.4); c.height = H; set();
            g.fillStyle = '#d9b36a'; g.beginPath(); g.roundRect(0, 0, c.width, H, H * .2); g.fill(); g.fillStyle = '#1d1512'; g.beginPath(); g.roundRect(3, 3, c.width - 6, H - 6, H * .16); g.fill();
            g.fillStyle = '#ffe9c0'; g.fillText(cut, f * .7, H * .54); g.fillStyle = '#d9b36a'; g.fillText(num, f * .7 + g.measureText(cut).width, H * .54);
            const m = new T.Mesh(new T.PlaneGeometry(c.width / px, h), new T.MeshBasicMaterial({ map: tex(c), transparent: true, toneMapped: false }));
            m.position.set(((a % cols) + (b % cols) - (cols - 1)) / 2 * STEP * .925, /* nearer to the eye than the cases */ rows * ROW / 2 - (row + 1) * ROW, .845); shelf.add(m); labels.push(m);
        }
        a = b + 1;
    }
}

function fill(sets) {
    for (const it of items) { it.maps.forEach((t) => t.dispose()); it.lm.dispose(); it.dm.dispose(); unstick(it); }
    if (sel) quiet(sel.m.beatmapset_id);
    cases.clear(); items = []; sel = hov = null; info.classList.remove('on'); info.innerHTML = '';
    plates(sets);
    const top = rows * ROW / 2, now = performance.now();
    items = sets.slice(0, cols * rows).map((m, i) => {
        const it = make(m), r = Math.floor(i / cols), q = i % cols;
        it.home = new T.Vector3((q - (cols - 1) / 2) * STEP, top - (r + 1) * ROW + .065 + CH / 2, -.25); it.rot = new T.Euler(-.12, (q % 2 ? -1 : 1) * .05, 0);
        it.g.position.copy(it.home); it.g.rotation.copy(it.rot); it.born = now + i * 22;
        if (!calm.matches) { it.g.position.z += 4; it.g.visible = false; }
        cases.add(it.g); return it;
    });
    if (covers.size > 120) [...covers.keys()].slice(0, covers.size - 80).forEach((k) => covers.delete(k));
    wake(2600);
}

/* the visitor's own marks on a case: ♥ for a favourite, ★ and the number for their rating */
function unstick(it) { if (it.mark) { it.lid.remove(it.mark); it.mark.material.map.dispose(); it.mark.material.dispose(); it.mark.geometry.dispose(); it.mark = null; } }
function stick(it, fav, rate, text = '') {
    const k = `${fav ? 1 : 0}${rate || 0}${text}`; if (it.markKey === k) return; it.markKey = k; unstick(it); if (!fav && !rate && !text) return;
    const w = (fav ? 60 : 0) + (rate ? 92 : 0) + (text ? 14 + text.length * 34 : 0) + 24, c = document.createElement('canvas'); c.width = w; c.height = 76; const g = c.getContext('2d');
    g.fillStyle = '#120c10e6'; g.beginPath(); g.roundRect(0, 0, w, 76, 38); g.fill(); g.textBaseline = 'middle'; g.font = '800 50px system-ui, sans-serif';
    if (fav) { g.fillStyle = '#ff5fae'; g.fillText('♥', 15, 42); }
    if (rate) { g.fillStyle = '#fcd34d'; g.fillText(`★${rate}`, fav ? 70 : 14, 42); }
    if (text) { g.fillStyle = '#7dd3fc'; g.fillText(text, 18, 42, w - 34); }
    const h = .2, m = new T.Mesh(new T.PlaneGeometry(w / 76 * h, h), new T.MeshBasicMaterial({ map: tex(c), transparent: true, toneMapped: false }));
    m.position.set(CW - .07 - w / 76 * h / 2 - .05, CH / 2 - h / 2 - .05, .006); it.lid.add(m); it.mark = m;
}
const mine = (id) => OSU_MODES.some((m) => getOsuCollection()[m].some((s) => s.beatmapset_id === id));
export function marks() {
    if (guest) { const c = getOsuCollection(), own = new Set(OSU_MODES.flatMap((m) => c[m].map((s) => s.beatmapset_id))); for (const it of items) { const id = it.m.beatmapset_id; stick(it, false, 0, guest.mark(id) || (own.has(id) ? '✓' : '')); } wake(); return; }
    const f = new Set(getOsuFavorites()), n = getOsuSetNotes(); for (const it of items) { const id = it.m.beatmapset_id; stick(it, f.has(id), n[id] && n[id].rating); } }

const playing = (id) => !!osuCurrentAudio && osuCurrentAudio._setId === id && !osuCurrentAudio.paused && !osuCurrentAudio.ended;
const fake = (el) => ({ stopPropagation() {}, currentTarget: el });
function play(id) { const b = info.querySelector('[data-a=play]'); if (b) playOsuPreview(id, fake(b)); }
function quiet(id) { if (osuCurrentAudio && osuCurrentAudio._setId === id) play(id); } // a second call stops it
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function panel() {
    const m = sel.m, id = Number(m.beatmapset_id), st = m.beatmaps.map((b) => Number(b.difficulty_rating) || 0), lo = Math.min(...st), hi = Math.max(...st), b = m.beatmaps[st.indexOf(hi)] || {}, len = Math.round(b.total_length || 0);
    const got = guest && mine(id), fav = isOsuFavorited(id), note = !guest && getOsuSetNotes()[id], mem = getOsuCategoryMembers(), cats = guest ? [] : getOsuCategories().filter((c) => (mem[c.id] || []).includes(id)), have = typeof isLocalDbMatched === 'function' && isLocalDbMatched(id);
    // the same buttons as on a card (js/osu.js renderOsuCollection)
    const B = (a, ic, key, cls = '') => { const x = esc(t(key)).replace(/(\.\.\.|…)$/, ''); return `<button class="shelf3d-b ${cls}" data-a="${a}" title="${x}" aria-label="${x}">${ic}<span>${x}</span></button>`; };
    info.dataset.setId = id;
    info.innerHTML = `<div class="shelf3d-title">${esc(m.title)}</div><div class="shelf3d-sub shelf3d-artist">${esc(m.artist)}</div><div class="shelf3d-sub shelf3d-by">${t('mapped_by', { n: esc(m.creator) })}</div>
        <div class="shelf3d-facts"><b>★ ${lo === hi ? hi.toFixed(2) : `${lo.toFixed(2)}–${hi.toFixed(2)}`}</b>${b.bpm ? `<span>${Math.round(b.bpm)} BPM</span>` : ''}${len ? `<span>${Math.floor(len / 60)}:${String(len % 60).padStart(2, '0')}</span>` : ''}</div>
        ${note || cats.length ? `<div class="shelf3d-mine">${note && note.rating ? `<span class="shelf3d-rate">${'★'.repeat(note.rating)}</span>` : ''}${cats.map((c) => `<span class="shelf3d-cat">${esc(c.name)}</span>`).join('')}${note && note.note ? `<span class="shelf3d-note">${esc(note.note)}</span>` : ''}</div>` : ''}
        <div class="shelf3d-btns"><button class="btn shelf3d-play" data-a="play">${icon('play', { filled: true })}${icon('pause', { filled: true })} ${esc(t('mappools_preview'))}</button><button class="btn btn-ghost" data-a="more">${esc(t('shelf_details'))}</button><button class="btn btn-ghost" data-a="back">${esc(t('shelf_back'))}</button></div>
        <div class="shelf3d-acts">${guest ? `${B('add', icon(got ? 'check' : 'plus'), got ? 'farm_in_collection' : 'fc_add_one', `big${got ? ' on' : ''}`)}<i></i>` : `${B('fav', icon('heart', { filled: fav }), fav ? 'osu_unfav_btn_title' : 'osu_fav_btn_title', `big${fav ? ' on' : ''}`)}${B('cat', icon('tag'), 'osu_category_btn_title', `big${cats.length ? ' on' : ''}`)}${B('note', icon('star', { filled: !!(note && note.rating) }), 'osu_note_btn_title', `big${note ? ' on' : ''}`)}<i></i>`}${B('pp', icon('barChart3'), 'pp_calc_btn_title')}${B('copy', icon('copy'), 'mappools_copy_id')}${B('mp', icon('swords'), 'mplist_mp_hint')}${B('dl', icon('download'), have ? 'local_db_matched_title' : 'osu_download_btn_title', have ? 'on' : '')}${guest ? '' : B('del', icon('x'), 'osu_delete_btn_title')}</div>`;
    if (got) info.querySelector('[data-a=add]').disabled = true;
    const ACT = { play: playOsuPreview, fav: toggleOsuFavorite, cat: toggleCategoryPicker, note: openOsuNoteModal, pp: openPpCalcModal, copy: copyBeatmapId, mp: copyMpMap, dl: downloadBeatmapset };
    info.querySelectorAll('[data-a]').forEach((x) => x.addEventListener('click', (e) => {
        const a = x.dataset.a; e.stopPropagation(); if (a !== 'cat') closeCategoryPicker();
        if (ACT[a]) ACT[a](id, e); else if (a === 'more') openBeatmapDrawer(id); else if (a === 'del') removeOsuSet(id); else if (a === 'add') addSetFromCardButton(id, e).then(() => { if (sel && guest) { panel(); marks(); } }); else close();
        wake();
    }));
}
/* opening a case plays its preview; putting it back stops it */
function open(it) { if (sel) quiet(sel.m.beatmapset_id); sel = it; it.at = performance.now(); turn = 0; hov = null; tip.hidden = true; panel(); info.classList.add('on'); if (!playing(it.m.beatmapset_id)) play(it.m.beatmapset_id); wake(3000); }
function close() { if (sel) quiet(sel.m.beatmapset_id); sel = null; closeCategoryPicker(); info.classList.remove('on'); wake(2500); }

const ray = new T.Raycaster(), P = new T.Vector2(); let down = null;
function pick(e) {
    const b = cv.getBoundingClientRect(); P.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(P, cam);
    const h = ray.intersectObjects(sel ? [sel.g] : items.map((i) => i.g), true)[0]; return h ? h.object.userData.it : null;
}
function move(e) {
    if (down && sel) { turn = Math.max(-1.1, Math.min(1.1, turn + (e.clientX - down[0]) * .007)); down[0] = e.clientX; down[2] += 1; wake(); return; }
    hov = e.pointerType === 'mouse' && !sel ? pick(e) : null; cv.style.cursor = hov ? 'pointer' : sel ? 'grab' : '';
    tip.hidden = !hov; if (hov) tip.textContent = `${hov.m.artist} - ${hov.m.title}`; wake();
}
function up(e) {
    const d = down; down = null; if (!d || d[2] > 3 || Math.abs(e.clientX - d[0]) > 8 || Math.abs(e.clientY - d[1]) > 8) return;
    const it = pick(e); if (it && it !== sel) open(it); else if (it) play(it.m.beatmapset_id); else close(); // the open case: play / stop
}

function size() {
    if (!host || !host.clientWidth) return; const w = host.clientWidth, h = host.clientHeight;
    R.setSize(w, h, false); cam.aspect = w / h; small = w < 620; wake();
}
const v = new T.Vector3(), E = new T.Euler();
function frame(now) {
    raf = 0; if (!host || !host.isConnected) return;
    const half = Math.tan(cam.fov * Math.PI / 360), Z = Math.max((rows * ROW / 2 + .1) / half, (W / 2 + .2) / half / cam.aspect) + .85, k = calm.matches ? 0 : 1;
    cam.position.set(0, .25, Z); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); // still: nothing follows the pointer (owner)
    dim.material.opacity += ((sel ? .8 : 0) - dim.material.opacity) * .1; dim.visible = dim.material.opacity > .01;
    for (const it of items) {
        if (now < it.born) continue; it.g.visible = true; const on = it === sel, sp = calm.matches ? 1 : on ? .1 : .13;
        if (on) { // the open case (lid on the left, disc on the right) is centred in its half
            const d = small ? 1.95 / half / cam.aspect : Math.max(5.2, 1.62 / half / (cam.aspect * .56)), hh = half * d;
            v.set((small ? 0 : -hh * cam.aspect * .4) + it.open * CW / 2, small ? hh * .61 : 0, Z - d); E.set(.04 + k * Math.sin(now / 1500) * .025, .1 + turn + k * Math.sin(now / 1900) * .04, 0);
        } else { v.copy(it.home); E.copy(it.rot); it.lm.emissiveIntensity += ((it === hov ? .42 : 0) - it.lm.emissiveIntensity) * .2; } if (on) { it.lm.emissiveIntensity *= .8; }
        it.g.position.lerp(v, sp); for (const a of ['x', 'y', 'z']) it.g.rotation[a] += (E[a] - it.g.rotation[a]) * sp;
        it.open += ((on && now - it.at > 550 ? 1 : 0) - it.open) * (calm.matches ? 1 : .075); it.lid.rotation.y = -it.open * 2.85; it.dk.visible = it.open > .02;
        it.dk.position.z = CD / 2 + .004 + .05 * it.open; it.spin = (it.spin || 0) + ((on && playing(it.m.beatmapset_id) ? 1 : 0) - (it.spin || 0)) * .05; it.dk.rotation.z -= .045 * it.spin * k; // it turns while the song plays
    }
    if (hov && !sel) { v.copy(hov.g.position); v.y += CH / 2 + .08; v.z += .1; v.project(cam); const w = host.clientWidth, tw = tip.offsetWidth / 2 + 6; tip.style.left = `${Math.max(tw, Math.min(w - tw, (v.x + 1) / 2 * w))}px`; tip.style.top = `${Math.max(30, (1 - v.y) / 2 * host.clientHeight)}px`; }
    if (sel) { const b = info.querySelector('.shelf3d-play'); if (b) b.classList.toggle('on', playing(sel.m.beatmapset_id)); }
    R.render(S, cam);
    if (seen && !document.hidden && (sel || performance.now() < until)) raf = requestAnimationFrame(frame); // at rest nothing is drawn
}

export function mount(el, sets, as = null) {
    if (!R) setup();
    if (sel && !!guest !== !!as) close();
    guest = as; last = sets;
    if (host !== el) { watch.disconnect(); sized.disconnect(); }
    host = el; small = el.clientWidth < 620; const L = layout(el.clientWidth), k = `${guest ? 'g' : ''}${L.cols}x${L.rows}:${sets.map((s) => `${s.beatmapset_id}${s.__groupKey || ''}`)}`, same = k === key;
    host.style.aspectRatio = `${L.cols * STEP + .9} / ${L.rows * ROW + .45}`;
    if (!tip) { tip = document.createElement('div'); tip.className = 'shelf3d-tip'; tip.hidden = true; info = document.createElement('div'); info.className = 'shelf3d-info'; }
    host.append(cv, tip, info);
    const pink = getComputedStyle(document.documentElement).getPropertyValue('--pink').trim() || '#f472b6'; led.color.set(pink).multiplyScalar(1.8); M.glow.color.set(pink);
    if (!shelf.children.length || L.cols !== cols || L.rows !== rows) { cols = L.cols; rows = L.rows; build(); }
    if (!same) { key = k; fill(sets); } else if (sel) panel();
    marks();
    size(); watch.observe(host); sized.observe(host); wake(2600);
}

export function show(id) { const it = items.find((i) => i.m.beatmapset_id === id); if (it && it !== sel) open(it); }
window.shelf3dLeave = () => { if (sel) close(); }; // js/osu.js: another view was chosen
