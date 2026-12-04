/* The difficulty-over-time chart under the bot's score embeds, drawn
   straight into pixels (Workers have no canvas) and packed as a PNG.

   drawChart({ series, sectionMs, end }) -> Promise<Uint8Array> (PNG)
     series:    [{ name, color: [r, g, b], values: number[] }] — rosu-pp's
                strains, one value per `sectionMs` of the map
     end:       0–1, where a failed play stopped (the rest is dimmed), or null
   Text uses glyphs of Space Grotesk (SIL OFL 1.1, the site's own font, see
   css/base.css) rendered once in the browser into _strain-chart-glyphs.js. */
const GLYPHS = require('./_strain-chart-glyphs');

const W = 900, H = 220;
const PL = 16, PR = W - 16, PT = 42, PB = 186; // the plot
const BG = [30, 31, 36];

let glyphCache = null;
function glyphs() {
    if (glyphCache) return glyphCache;
    glyphCache = {};
    for (const [ch, [w, b64]] of Object.entries(GLYPHS.chars)) {
        const bin = atob(b64), a = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
        glyphCache[ch] = { w, a };
    }
    return glyphCache;
}

function drawChart({ series, sectionMs, end = null }) {
    const px = new Uint8Array(W * H * 3);
    // background: a faint vertical gradient
    for (let y = 0; y < H; y++) {
        const k = 1 - (y / H) * 0.25, o = y * W * 3;
        px[o] = Math.round(BG[0] * k); px[o + 1] = Math.round(BG[1] * k); px[o + 2] = Math.round(BG[2] * k);
        for (let n = 3; n < W * 3; n *= 2) px.copyWithin(o + n, o, o + Math.min(n, W * 3 - n));
    }
    const blend = (x, y, c, a) => {
        if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
        const o = (y * W + x) * 3; if (a > 1) a = 1;
        px[o] += (c[0] - px[o]) * a; px[o + 1] += (c[1] - px[o + 1]) * a; px[o + 2] += (c[2] - px[o + 2]) * a;
    };
    const G = glyphs(), GH = GLYPHS.h;
    const textW = (s) => [...s].reduce((w, ch) => w + (G[ch] ? G[ch].w : 6), 0);
    const text = (s, x, y, c, a = 1) => {
        for (const ch of s) {
            const g = G[ch]; if (!g) { x += 6; continue; }
            for (let j = 0; j < GH; j++) for (let i = 0; i < g.w; i++) { const v = g.a[j * g.w + i]; if (v) blend(Math.round(x) + i, y + j, c, (v / 255) * a); }
            x += g.w;
        }
    };
    const fmt = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

    const n = Math.max(...series.map((s) => s.values.length), 1);
    const totalMs = n * sectionMs;
    const pw = PR - PL, ph = PB - PT;
    // time grid and labels: about 8 of them
    const step = [10, 15, 20, 30, 60, 90, 120, 180, 300].map((s) => s * 1000).find((s) => totalMs / s <= 9) || 600000;
    for (let t = step; t < totalMs - step * 0.3; t += step) {
        const x = Math.round(PL + (t / totalMs) * pw);
        for (let y = PT; y < PB; y++) blend(x, y, [255, 255, 255], 0.07);
        const s = fmt(t); text(s, x - textW(s) / 2, PB + 8, [150, 154, 162]);
    }
    for (let x = PL; x < PR; x++) blend(x, PB, [255, 255, 255], 0.18);

    // the curves: max per pixel column group, lightly smoothed, all on one scale
    const N = Math.round(pw / 3);
    const res = series.map((s) => {
        const v = s.values, out = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            const a = Math.floor((i * v.length) / N), b = Math.max(a + 1, Math.floor(((i + 1) * v.length) / N));
            let m = 0; for (let k = a; k < b && k < v.length; k++) if (v[k] > m) m = v[k];
            out[i] = m;
        }
        const sm = new Float32Array(N);
        for (let i = 0; i < N; i++) sm[i] = (out[Math.max(0, i - 1)] + 2 * out[i] + out[Math.min(N - 1, i + 1)]) / 4;
        return sm;
    });
    const top = Math.max(...res.map((r) => Math.max(...r)), 1e-9) * 1.06;
    const yAt = (r, x) => { // x in plot pixels -> curve y
        const f = (x / pw) * (N - 1), i = Math.floor(f), t = f - i;
        const v = r[i] * (1 - t) + r[Math.min(N - 1, i + 1)] * t;
        return PB - (v / top) * ph;
    };
    // fills first (each fades downward), then the lines on top
    res.forEach((r, si) => {
        const c = series[si].color;
        for (let x = 0; x < pw; x++) {
            const y0 = yAt(r, x + 0.5);
            for (let y = Math.floor(y0); y < PB; y++) {
                const cov = y === Math.floor(y0) ? 1 - (y0 - Math.floor(y0)) : 1;
                blend(PL + x, y, c, cov * 0.30 * (1 - (y - y0) / (PB - y0 + 1)));
            }
        }
    });
    // the lines, column by column (the curve is one value per x): each column covers the curve's
    // span there, widened by the line's thickness across the slope
    res.forEach((r, si) => {
        const c = series[si].color, hw = 1.3;
        for (let x = 0; x < pw; x++) {
            const ya = yAt(r, Math.max(0, x - 0.5)), yb = yAt(r, Math.min(pw, x + 0.5));
            const slope = yb - ya, k = Math.sqrt(1 + slope * slope); // vertical thickness grows with the slope
            const lo = Math.min(ya, yb) - hw * k, hi = Math.max(ya, yb) + hw * k;
            for (let y = Math.floor(lo); y <= Math.ceil(hi); y++) {
                const a = Math.min(1, y + 1 - lo, hi - y);
                if (a > 0) blend(PL + x, y, c, a);
            }
        }
    });

    // a failed play: the part it never reached is dimmed, with a red line where it stopped
    if (end != null && end > 0 && end < 1) {
        const xe = Math.round(PL + end * pw);
        for (let y = PT - 6; y < PB; y++) for (let x = xe; x < PR; x++) blend(x, y, BG, 0.6);
        for (let y = PT - 6; y < PB; y++) if ((y >> 2) % 2 === 0) { blend(xe, y, [248, 113, 113], 1); blend(xe + 1, y, [248, 113, 113], 0.5); }
    }

    // legend (top left) and the hardest moment (top right, with a mark on the axis)
    let lx = PL;
    series.forEach((s) => {
        for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) blend(lx + x, 14 + y, s.color, 1);
        text(s.name, lx + 15, 9, [225, 228, 233]); lx += 15 + textW(s.name) + 18;
    });
    let peak = 0, peakI = 0;
    for (let i = 0; i < n; i++) { let v = 0; for (const s of series) v += s.values[i] || 0; if (v > peak) { peak = v; peakI = i; } }
    const pkMs = (peakI + 0.5) * sectionMs, label = `Peak ${fmt(pkMs)}`;
    text(label, PR - textW(label), 9, [225, 228, 233]);
    const xp = Math.round(PL + (pkMs / totalMs) * pw);
    for (let j = 0; j < 7; j++) for (let i = -j; i <= j; i++) blend(xp + i, PB + 1 + j, [244, 114, 182], 1);

    return png(px);
}

// ---- PNG (RGB, 8 bit), zlib through CompressionStream ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
    return out;
}
async function png(px) {
    // each row: filter 1 (Sub), which suits the flat background and gradients
    const raw = new Uint8Array(H * (W * 3 + 1));
    for (let y = 0; y < H; y++) {
        const o = y * (W * 3 + 1), s = y * W * 3; raw[o] = 1;
        for (let i = 0; i < W * 3; i++) raw[o + 1 + i] = (px[s + i] - (i >= 3 ? px[s + i - 3] : 0)) & 255;
    }
    const z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
    dv.setUint32(0, W); dv.setUint32(4, H); ihdr[8] = 8; ihdr[9] = 2; // 8 bit RGB
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
}

module.exports = { drawChart, W, H };
