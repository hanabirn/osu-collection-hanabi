'use strict';
/* Canvas backgrounds for the year recap (js/year-wrapped.js):
   - <canvas class="yw-fx" data-fx="play" data-mode="standard|taiko|catch|mania">: a made-up map being
     played, drawn with stable's default skin (assets/osu-resources/skin-legacy, ppy/osu-resources
     CC BY-NC 4.0, credited on the 資源 page) the way js/replay draws a replay.
   - <canvas class="yw-fx" data-fx="globe" data-pins="jp,cn,...">: a dotted Earth turning, with a
     glowing pin on each country whose language the visitor collected.
   One loop draws the canvases of the slide that is showing, and stops when the recap is closed. */

const YWFX_SKIN = 'assets/osu-resources/skin-legacy/';
const ywfxImg = {};
function ywfxLoad(name) {
    if (!ywfxImg[name]) { const im = new Image(); im.src = `${YWFX_SKIN}${name}.png`; ywfxImg[name] = im; }
    return ywfxImg[name];
}
const ywfxReady = im => im && im.complete && im.naturalWidth > 0;
// stable's default combo colours
const YWFX_COMBO = ['#ffc000', '#00ca00', '#127cff', '#f21839'];
// a white skin image tinted to a colour (cached), like stable colours hitcircle.png
const ywfxTints = new Map();
function ywfxTint(name, color) {
    const key = `${name}|${color}`;
    if (ywfxTints.has(key)) return ywfxTints.get(key);
    const im = ywfxLoad(name);
    if (!ywfxReady(im)) return null;
    const c = document.createElement('canvas');
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    const g = c.getContext('2d');
    g.drawImage(im, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0);
    ywfxTints.set(key, c);
    return c;
}
function ywfxDraw(g, im, x, y, size, alpha = 1, rot = 0) {
    if (!im || (im instanceof HTMLImageElement && !ywfxReady(im))) return;
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    const s = size / Math.max(w, h);
    g.save(); g.globalAlpha = alpha; g.translate(x, y); if (rot) g.rotate(rot);
    g.drawImage(im, -w * s / 2, -h * s / 2, w * s, h * s); g.restore();
}
// deterministic "random" per object index
const ywfxR = (k, salt = 0) => { const x = Math.sin(k * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x); };

/* ---------- osu!standard ---------- */
const YWFX_BEAT = 300; // ms between objects
function ywfxStdPos(k, W, H) {
    // a wandering path so jumps look like a real map, not noise
    const a = k * 0.9 + Math.sin(k * 0.37) * 2.2;
    const x = 0.5 + 0.34 * Math.sin(a) * (0.7 + 0.3 * ywfxR(k, 1));
    const y = 0.5 + 0.30 * Math.cos(a * 1.3 + 0.5) * (0.7 + 0.3 * ywfxR(k, 2));
    return [x * W, (0.12 + y * 0.76) * H];
}
function ywfxStandard(g, t, W, H, st) {
    const r = W * 0.068, pre = 950, post = 260;
    const now = Math.floor(t / YWFX_BEAT);
    const objs = [];
    for (let k = now - 3; k <= now + 5; k++) {
        if (k < 0) continue;
        const slider = k % 7 === 3;
        if (k % 7 === 4) continue; // the slider's second beat
        objs.push({ k, t0: k * YWFX_BEAT, t1: k * YWFX_BEAT + (slider ? 2 * YWFX_BEAT : 0), a: ywfxStdPos(k, W, H), b: slider ? ywfxStdPos(k + 1, W, H) : null, combo: Math.floor(k / 8) % 4, n: (k % 8) + 1 });
    }
    // follow points to the next circle
    for (let i = 0; i < objs.length - 1; i++) {
        const o = objs[i], p = objs[i + 1], from = o.b || o.a;
        if (t > p.t0 || t < o.t1 - pre) continue;
        const dx = p.a[0] - from[0], dy = p.a[1] - from[1], d = Math.hypot(dx, dy);
        for (let s = r * 1.4; s < d - r * 1.4; s += r * 0.6) ywfxDraw(g, ywfxLoad('followpoint@2x'), from[0] + dx * s / d, from[1] + dy * s / d, r * 0.5, 0.5, Math.atan2(dy, dx));
    }
    for (const o of objs.slice().reverse()) {
        const col = YWFX_COMBO[o.combo];
        if (t < o.t0 - pre || t > o.t1 + post) continue;
        const fadeIn = Math.min(1, (t - (o.t0 - pre)) / 200);
        if (o.b) { // slider body
            const mid = [(o.a[0] + o.b[0]) / 2 + (o.b[1] - o.a[1]) * 0.25, (o.a[1] + o.b[1]) / 2 - (o.b[0] - o.a[0]) * 0.25];
            const alpha = t > o.t1 ? Math.max(0, 1 - (t - o.t1) / post) : fadeIn;
            g.save(); g.globalAlpha = alpha * 0.9; g.lineCap = 'round'; g.lineJoin = 'round';
            const path = () => { g.beginPath(); g.moveTo(o.a[0], o.a[1]); g.quadraticCurveTo(mid[0], mid[1], o.b[0], o.b[1]); };
            path(); g.strokeStyle = '#fff'; g.lineWidth = r * 1.9; g.stroke();
            path(); g.strokeStyle = 'rgba(20,20,30,.85)'; g.lineWidth = r * 1.72; g.stroke();
            g.restore();
            if (t >= o.t0 && t <= o.t1) {
                const u = (t - o.t0) / (o.t1 - o.t0);
                const bx = (1 - u) * (1 - u) * o.a[0] + 2 * (1 - u) * u * mid[0] + u * u * o.b[0];
                const by = (1 - u) * (1 - u) * o.a[1] + 2 * (1 - u) * u * mid[1] + u * u * o.b[1];
                o.ball = [bx, by];
                ywfxDraw(g, ywfxTint('sliderb0@2x', col), bx, by, r * 2, 1);
                ywfxDraw(g, ywfxLoad('sliderfollowcircle@2x'), bx, by, r * 4.2, 0.9);
            }
        }
        // head circle: approach, then the hit
        if (t <= o.t0) {
            const u = (o.t0 - t) / pre;
            ywfxDraw(g, ywfxTint('hitcircle@2x', col), o.a[0], o.a[1], r * 2, fadeIn);
            ywfxDraw(g, ywfxLoad('hitcircleoverlay@2x'), o.a[0], o.a[1], r * 2, fadeIn);
            ywfxDraw(g, ywfxLoad(`default-${o.n}@2x`), o.a[0], o.a[1], r * 0.75, fadeIn);
            ywfxDraw(g, ywfxTint('approachcircle@2x', col), o.a[0], o.a[1], r * 2 * (1 + 2.6 * u), fadeIn * 0.9);
        } else if (t < o.t0 + post && !o.b) {
            const u = (t - o.t0) / post;
            ywfxDraw(g, ywfxTint('hitcircle@2x', col), o.a[0], o.a[1], r * 2 * (1 + 0.45 * u), 1 - u);
            ywfxDraw(g, ywfxLoad('hitcircleoverlay@2x'), o.a[0], o.a[1], r * 2 * (1 + 0.45 * u), 1 - u);
        }
        const end = o.b || o.a;
        if (t > o.t1 && t < o.t1 + 420 && o.k % 3 === 0) ywfxDraw(g, ywfxLoad('hit300@2x'), end[0], end[1] - r * 0.2, r * 1.6, 1 - (t - o.t1) / 420);
    }
    // cursor: rests on the current object, glides to the next
    let cur = null;
    const active = objs.find(o => t >= o.t0 && t <= o.t1 && o.ball);
    if (active) cur = active.ball;
    else {
        const prev = objs.filter(o => o.t1 <= t).pop(), next = objs.find(o => o.t0 > t);
        if (prev && next) {
            const u = Math.min(1, Math.max(0, (t - prev.t1) / (next.t0 - prev.t1)));
            const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
            const from = prev.b || prev.a;
            cur = [from[0] + (next.a[0] - from[0]) * e, from[1] + (next.a[1] - from[1]) * e];
        } else if (next) cur = next.a;
    }
    if (cur) {
        st.trail = (st.trail || []).concat([cur]).slice(-14);
        st.trail.forEach((p, i) => ywfxDraw(g, ywfxLoad('cursortrail@2x'), p[0], p[1], r * 0.9, (i + 1) / st.trail.length * 0.7));
        ywfxDraw(g, ywfxLoad('cursor@2x'), cur[0], cur[1], r * 1.3, 1);
    }
}

/* ---------- osu!taiko ---------- */
function ywfxTaiko(g, t, W, H) {
    const laneY = H * 0.43, laneH = W * 0.24, hitX = W * 0.2, speed = W / 1100, beat = 220;
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, laneY - laneH / 2, W, laneH);
    g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(0, laneY - laneH / 2, W, 2); g.fillRect(0, laneY + laneH / 2 - 2, W, 2);
    g.fillStyle = 'rgba(30,20,40,.9)'; g.fillRect(0, laneY - laneH / 2, W * 0.1, laneH);
    ywfxDraw(g, ywfxLoad('taiko-drum-outer@2x'), W * 0.05, laneY, laneH * 0.8, 0.9);
    ywfxDraw(g, ywfxLoad('taikobigcircle@2x'), hitX, laneY, laneH * 0.72, 0.35);
    const now = Math.floor(t / beat);
    let flash = null;
    for (let k = now + 12; k >= now - 2; k--) {
        if (k < 0 || ywfxR(k, 3) < 0.28) continue; // gaps make it read as a rhythm
        const kat = ywfxR(k, 4) < 0.45, big = ywfxR(k, 5) < 0.12;
        const tk = k * beat, x = hitX + (tk - t) * speed;
        const size = laneH * (big ? 0.8 : 0.55);
        if (t >= tk) { if (t - tk < 160) flash = { kat, u: (t - tk) / 160, big }; continue; }
        if (x > W + size) continue;
        const col = kat ? '#438eac' : '#eb452c';
        ywfxDraw(g, ywfxTint(big ? 'taikobigcircle@2x' : 'taikohitcircle@2x', col), x, laneY, size);
        ywfxDraw(g, ywfxLoad(big ? 'taikobigcircleoverlay@2x' : 'taikohitcircleoverlay@2x'), x, laneY, size);
    }
    if (flash) {
        ywfxDraw(g, ywfxLoad('taiko-hit300@2x'), hitX, laneY, laneH * (0.9 + flash.u * 0.3), 1 - flash.u);
        ywfxDraw(g, ywfxTint('taiko-drum-inner@2x', flash.kat ? '#438eac' : '#eb452c'), W * 0.05, laneY, laneH * 0.6, 1 - flash.u);
    }
    const frame = Math.floor(t / 400) % 2;
    ywfxDraw(g, ywfxLoad(`pippidonidle${frame}`), W * 0.2, laneY - laneH * 1.05, laneH * 1.1, 0.95);
}

/* ---------- osu!catch ---------- */
const YWFX_FRUITS = ['apple', 'grapes', 'pear', 'orange'];
function ywfxCatch(g, t, W, H, st) {
    const plateY = H * 0.56, beat = 300, fall = 1100, size = W * 0.12;
    const fx = k => W * (0.15 + 0.7 * (0.5 + 0.45 * Math.sin(k * 0.55) * (0.6 + 0.4 * ywfxR(k, 6))));
    const now = Math.floor(t / beat);
    for (let k = now - 1; k <= now + Math.ceil(fall / beat); k++) {
        if (k < 0) continue;
        const tk = k * beat, y = plateY - (tk - t) / fall * plateY;
        if (t > tk) continue;
        if (k % 4 === 2) { ywfxDraw(g, ywfxTint('fruit-drop@2x', YWFX_COMBO[Math.floor(k / 6) % 4]), fx(k), y, size * 0.45); continue; }
        const name = YWFX_FRUITS[k % 4], col = YWFX_COMBO[Math.floor(k / 6) % 4];
        ywfxDraw(g, ywfxTint(`fruit-${name}@2x`, col), fx(k), y, size, 1, Math.sin(t / 300 + k) * 0.2);
        ywfxDraw(g, ywfxLoad(`fruit-${name}-overlay@2x`), fx(k), y, size, 1, Math.sin(t / 300 + k) * 0.2);
    }
    // the catcher heads for the next fruit
    const k = Math.max(0, Math.ceil(t / beat)), prev = Math.max(0, k - 1);
    const u = Math.min(1, Math.max(0, (t - prev * beat) / beat));
    const e = 1 - Math.pow(1 - u, 3);
    const cx = fx(prev) + (fx(k) - fx(prev)) * e;
    const kiai = Math.floor(t / 4000) % 3 === 2;
    ywfxDraw(g, ywfxLoad(kiai ? 'fruit-catcher-kiai@2x' : 'fruit-catcher-idle@2x'), cx, plateY + size * 0.9, W * 0.34, 1);
    st.catches = st.catches || 0;
}

/* ---------- osu!mania ---------- */
function ywfxMania(g, t, W, H) {
    const lanes = 4, stageW = W * 0.62, x0 = (W - stageW) / 2, lw = stageW / lanes, judge = H * 0.58, speed = H / 1100, beat = 130;
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x0, 0, stageW, judge + H * 0.08);
    g.fillStyle = 'rgba(255,255,255,.12)';
    for (let i = 0; i <= lanes; i++) g.fillRect(x0 + i * lw - 1, 0, 2, judge + H * 0.08);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x0, judge, stageW, 3);
    const now = Math.floor(t / beat), lit = new Array(lanes).fill(0);
    let judgeAt = -1;
    for (let k = now - 4; k <= now + Math.ceil(H / speed / beat); k++) {
        if (k < 0 || ywfxR(k, 7) < 0.2) continue;
        const lane = Math.floor(ywfxR(k, 8) * lanes), tk = k * beat;
        const hold = ywfxR(k, 9) < 0.15 ? beat * (2 + Math.floor(ywfxR(k, 10) * 4)) : 0;
        const y = judge - (tk - t) * speed;
        const col = lane === 1 || lane === 2 ? '#6ec8ff' : '#ffffff';
        if (t >= tk && t <= tk + hold + 120) lit[lane] = 1;
        if (t >= tk && t - tk < 260) judgeAt = Math.max(judgeAt, (t - tk) / 260);
        if (t > tk + hold) continue;
        const nh = lw * 0.32;
        if (hold) {
            const yEnd = judge - (tk + hold - t) * speed;
            g.fillStyle = lane === 1 || lane === 2 ? 'rgba(110,200,255,.55)' : 'rgba(255,255,255,.5)';
            g.fillRect(x0 + lane * lw + lw * 0.12, yEnd, lw * 0.76, Math.min(y, judge) - yEnd);
        }
        if (t < tk) { g.fillStyle = col; g.fillRect(x0 + lane * lw + 3, y - nh, lw - 6, nh); }
    }
    lit.forEach((on, i) => { if (on) ywfxDraw(g, ywfxTint('mania-stage-light@2x', i === 1 || i === 2 ? '#6ec8ff' : '#ffffff'), x0 + i * lw + lw / 2, judge - lw * 1.6, lw * 3.4, 0.7); });
    lit.forEach((on, i) => { g.fillStyle = on ? (i === 1 || i === 2 ? '#6ec8ff' : '#fff') : 'rgba(255,255,255,.18)'; g.fillRect(x0 + i * lw + 4, judge + 8, lw - 8, H * 0.05); });
    if (judgeAt >= 0) ywfxDraw(g, ywfxLoad('mania-hit300g-0@2x'), W / 2, H * 0.5, stageW * 0.55, 1 - judgeAt * 0.7);
}

/* ---------- Earth ---------- */
// simplified coastlines (lon, lat), enough for a dotted globe
const YWFX_LAND = [
    [[-168,66],[-162,70],[-156,71],[-140,70],[-128,70],[-115,68],[-95,72],[-85,70],[-80,63],[-90,57],[-94,59],[-82,52],[-78,55],[-77,62],[-70,60],[-64,60],[-60,55],[-56,52],[-60,47],[-66,44],[-70,42],[-75,38],[-76,35],[-81,31],[-80,26],[-82,26],[-84,30],[-90,30],[-97,27],[-97,22],[-92,19],[-88,21],[-87,15],[-83,10],[-79,9],[-77,8],[-80,7],[-85,11],[-92,14],[-105,20],[-112,28],[-117,32],[-121,35],[-124,40],[-124,46],[-127,50],[-133,55],[-140,59],[-150,60],[-155,58],[-162,58],[-165,61],[-166,64]],
    [[-120,74],[-90,80],[-70,82],[-62,82],[-80,74],[-100,70],[-120,70]],
    [[-73,78],[-60,82],[-30,83],[-20,80],[-18,75],[-22,70],[-30,68],[-40,65],[-43,60],[-50,62],[-55,68],[-58,74],[-68,77]],
    [[-77,8],[-72,12],[-62,10],[-52,5],[-50,0],[-44,-2],[-35,-5],[-35,-9],[-39,-15],[-41,-22],[-48,-26],[-53,-34],[-58,-38],[-62,-40],[-65,-45],[-68,-50],[-70,-54],[-74,-52],[-75,-46],[-73,-37],[-71,-30],[-70,-18],[-76,-14],[-80,-6],[-81,-2],[-80,1],[-78,4]],
    [[-9,37],[-9,43],[-1,46],[-4,48],[2,51],[8,54],[10,54],[14,54],[20,55],[22,58],[24,60],[30,60],[30,70],[40,67],[44,68],[55,68],[60,70],[70,73],[80,73],[90,76],[100,77],[110,74],[120,73],[130,71],[140,72],[150,71],[160,70],[170,70],[180,68],[180,65],[178,62],[170,60],[163,58],[160,54],[156,51],[155,57],[150,59],[142,59],[137,54],[140,48],[135,43],[130,42],[129,35],[126,35],[126,38],[125,40],[121,40],[122,37],[119,35],[121,31],[122,28],[119,25],[114,22],[109,21],[106,18],[109,12],[105,9],[103,10],[100,13],[100,8],[103,2],[101,3],[98,8],[98,16],[94,17],[92,22],[90,22],[87,21],[80,15],[80,10],[77,8],[73,17],[72,22],[67,25],[62,25],[57,25],[56,22],[59,22],[55,17],[52,16],[45,13],[43,13],[40,20],[35,28],[34,30],[35,33],[36,36],[30,36],[27,37],[26,40],[22,37],[19,41],[13,45],[12,44],[16,41],[18,40],[16,38],[15,40],[12,42],[9,44],[5,43],[3,42],[0,39],[-2,37],[-6,36]],
    [[5,58],[5,62],[10,64],[15,68],[20,70],[28,71],[30,70],[29,66],[25,65],[22,63],[18,60],[16,56],[13,55],[11,58],[8,58]],
    [[-17,21],[-17,15],[-13,9],[-8,4],[-3,5],[3,6],[8,4],[10,2],[9,-1],[12,-5],[13,-12],[12,-17],[15,-27],[18,-33],[20,-35],[26,-34],[31,-29],[33,-25],[35,-22],[41,-15],[40,-10],[39,-5],[42,0],[48,5],[51,11],[44,12],[43,13],[39,18],[37,22],[35,27],[32,31],[25,32],[20,31],[15,32],[10,34],[10,37],[3,37],[-2,35],[-6,36],[-10,30],[-13,27]],
    [[44,-25],[47,-25],[50,-16],[49,-12],[44,-17]],
    [[113,-22],[114,-26],[115,-34],[118,-35],[123,-34],[129,-32],[132,-32],[135,-35],[138,-35],[140,-38],[146,-39],[150,-37],[153,-32],[153,-26],[150,-22],[146,-19],[145,-15],[142,-11],[141,-17],[136,-12],[132,-11],[129,-15],[125,-14],[122,-17],[114,-21]],
    [[130,31],[131,34],[135,35],[140,36],[141,39],[141,42],[145,44],[142,45],[140,42],[139,38],[136,36],[132,34]],
    [[-5,50],[1,51],[2,53],[-1,55],[-2,57],[-5,58],[-6,56],[-3,55],[-3,53],[-5,52]],
    [[-10,52],[-6,52],[-6,55],[-8,55],[-10,54]],
    [[95,5],[98,4],[104,-2],[106,-6],[104,-5],[100,-1],[96,3]],
    [[105,-6],[114,-7],[114,-8.5],[106,-7.5]],
    [[109,1],[110,-3],[116,-4],[119,0],[119,5],[117,7],[113,3]],
    [[131,-1],[138,-2],[147,-6],[150,-10],[143,-9],[138,-8],[132,-4]],
    [[120,18],[122,18],[124,12],[126,7],[122,7],[120,14]],
    [[120,22],[122,25],[121,25],[120,23]],
    [[172,-34],[178,-38],[174,-41],[171,-44],[167,-46],[172,-41]],
    [[-24,64],[-14,64],[-14,66],[-22,66]],
    [[-85,22],[-80,23],[-74,20],[-78,20]],
];
// a country's middle (lat, lon), for the language pins
const YWFX_PINS = { jp: [36, 138], cn: [35, 104], kr: [36, 128], gb: [54, -2], fr: [46, 2], de: [51, 10], se: [62, 15], es: [40, -4], it: [42, 12], ru: [58, 60], pl: [52, 19], tw: [23.7, 121] };
let ywfxLandDots = null;
function ywfxInPoly(lon, lat, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
}
function ywfxDots() {
    if (ywfxLandDots) return ywfxLandDots;
    ywfxLandDots = [];
    for (let lat = -84; lat <= 84; lat += 2.6) {
        const step = 2.6 / Math.max(0.15, Math.cos(lat * Math.PI / 180));
        for (let lon = -180; lon < 180; lon += step) {
            if (lat < -70 || YWFX_LAND.some(p => ywfxInPoly(lon, lat, p))) ywfxLandDots.push([lat * Math.PI / 180, lon * Math.PI / 180]);
        }
    }
    return ywfxLandDots;
}
function ywfxGlobe(g, t, W, H, st, cv) {
    const R = W * 0.55, cx = W * 0.58, cy = H * 0.84, tilt = 0.32;
    const rot = t / 9000 * Math.PI * 2 * 0.35 - 2.2;
    const proj = (lat, lon) => {
        const x = Math.cos(lat) * Math.sin(lon + rot), y0 = Math.sin(lat), z0 = Math.cos(lat) * Math.cos(lon + rot);
        const y = y0 * Math.cos(tilt) - z0 * Math.sin(tilt), z = y0 * Math.sin(tilt) + z0 * Math.cos(tilt);
        return [cx + x * R, cy - y * R, z];
    };
    // the sea and the glow around it
    const glow = g.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.25);
    glow.addColorStop(0, 'rgba(120,200,255,.35)'); glow.addColorStop(1, 'rgba(120,200,255,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(cx, cy, R * 1.25, 0, Math.PI * 2); g.fill();
    const sea = g.createRadialGradient(cx - R * 0.35, cy - R * 0.35, R * 0.1, cx, cy, R);
    sea.addColorStop(0, '#2a7fd4'); sea.addColorStop(1, '#0b2a6b');
    g.fillStyle = sea; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    // land
    const ds = Math.max(2, R * 0.019);
    for (const [lat, lon] of ywfxDots()) {
        const [x, y, z] = proj(lat, lon);
        if (z <= 0) continue;
        g.fillStyle = lat < -1.2 ? `rgba(235,245,255,${0.35 + z * 0.6})` : `rgba(150,240,180,${0.55 + z * 0.45})`;
        g.fillRect(x - ds / 2, y - ds / 2, ds, ds);
    }
    // the visitor's language countries
    const pins = (cv.dataset.pins || '').split(',').filter(c => YWFX_PINS[c]);
    pins.forEach((c, i) => {
        const [lat, lon] = YWFX_PINS[c];
        const [x, y, z] = proj(lat * Math.PI / 180, lon * Math.PI / 180);
        if (z <= 0.05) return;
        const pulse = (t / 1400 + i * 0.3) % 1;
        g.strokeStyle = `rgba(255,210,63,${(1 - pulse) * z})`; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, R * 0.02 + pulse * R * 0.09, 0, Math.PI * 2); g.stroke();
        g.fillStyle = `rgba(255,210,63,${z})`; g.beginPath(); g.arc(x, y, R * 0.022, 0, Math.PI * 2); g.fill();
    });
    // shading on the night side
    const shade = g.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.2, cx, cy, R * 1.02);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,20,.55)');
    g.fillStyle = shade; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
}

/* ---------- the loop ---------- */
const ywfxState = new WeakMap();
let ywfxRaf = 0;
function ywfxFrame(now) {
    ywfxRaf = 0;
    const root = document.getElementById('yw');
    if (!root || root.style.display === 'none') return;
    const slide = root.querySelector('.yw-slide.on');
    const paused = root.classList.contains('paused');
    if (slide) slide.querySelectorAll('canvas.yw-fx').forEach(cv => {
        let st = ywfxState.get(cv);
        if (!st) { st = { t0: now, t: 0, last: now }; ywfxState.set(cv, st); }
        if (!paused) st.t += Math.min(64, now - st.last);
        st.last = now;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
        if (!w || !h) return;
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        const g = cv.getContext('2d');
        g.clearRect(0, 0, w, h);
        const fx = cv.dataset.fx, m = cv.dataset.mode;
        if (fx === 'globe') ywfxGlobe(g, st.t, w, h, st, cv);
        else if (m === 'taiko') ywfxTaiko(g, st.t, w, h, st);
        else if (m === 'catch') ywfxCatch(g, st.t, w, h, st);
        else if (m === 'mania') ywfxMania(g, st.t, w, h, st);
        else ywfxStandard(g, st.t, w, h, st);
    });
    ywfxRaf = requestAnimationFrame(ywfxFrame);
}
function ywfxStart(slide) {
    if (slide) slide.querySelectorAll('canvas.yw-fx').forEach(cv => ywfxState.delete(cv)); // each visit starts from the top
    if (!ywfxRaf) ywfxRaf = requestAnimationFrame(ywfxFrame);
}
function ywfxPreload(mode) {
    const common = ['followpoint@2x', 'cursor@2x', 'cursortrail@2x', 'hit300@2x'];
    const per = {
        standard: ['hitcircle@2x', 'hitcircleoverlay@2x', 'approachcircle@2x', 'sliderb0@2x', 'sliderfollowcircle@2x', ...Array.from({ length: 9 }, (_, i) => `default-${i + 1}@2x`)],
        taiko: ['taikohitcircle@2x', 'taikohitcircleoverlay@2x', 'taikobigcircle@2x', 'taikobigcircleoverlay@2x', 'taiko-hit300@2x', 'taiko-drum-outer@2x', 'taiko-drum-inner@2x', 'pippidonidle0', 'pippidonidle1'],
        catch: ['fruit-drop@2x', 'fruit-catcher-idle@2x', 'fruit-catcher-kiai@2x', ...YWFX_FRUITS.flatMap(f => [`fruit-${f}@2x`, `fruit-${f}-overlay@2x`])],
        mania: ['mania-stage-light@2x', 'mania-hit300g-0@2x'],
    };
    [...(mode === 'standard' ? common : []), ...(per[mode] || [])].forEach(ywfxLoad);
}
