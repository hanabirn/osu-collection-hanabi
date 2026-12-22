/* osu!mania difficulty after "Star Rating Rebirth: A VSRG Difficulty-Rating Framework (Feb 2025 Update)"
   by [Crz]sunnyxxy (github.com/sunnyxxy/Star-Rating-Rebirth, Star_Rating_Rebirth.pdf), written here from the
   paper's definitions (sections 2-3), not from its code. Unlike MinaCalc it reads long notes: their bodies in
   the pressing intensity P and their releases in the release factor R.
   Time runs on a 1 ms grid (2 ms past ten minutes); each ±500 ms smoothing is a prefix sum.

   Also, our own (not in the paper): how a map uses long notes, for the 技能雷達's LN row: four kinds as LN dan
   courses group them (hybrid, jack / technical, inverse / wall, speed / density) and how hard its releases are. */

const SUNNY = { ln: 6.0, sync: 24, spacing: 0.8, norm: 5, w0: 0.4, w1: 2.7, p1: 1.5, w2: 0.27 };
// Cross-column weights per key count (paper 2.4), K+1 of them
const SUNNY_X = {
    1: [0.075, 0.075], 2: [0.125, 0.05, 0.125], 3: [0.125, 0.125, 0.125, 0.125], 4: [0.175, 0.25, 0.05, 0.25, 0.175],
    5: [0.175, 0.25, 0.175, 0.175, 0.25, 0.175], 6: [0.225, 0.35, 0.25, 0.05, 0.25, 0.35, 0.225],
    7: [0.225, 0.35, 0.25, 0.225, 0.225, 0.25, 0.35, 0.225], 8: [0.275, 0.45, 0.35, 0.25, 0.05, 0.25, 0.35, 0.45, 0.275],
    9: [0.275, 0.45, 0.35, 0.25, 0.275, 0.275, 0.25, 0.35, 0.45, 0.275],
    10: [0.325, 0.55, 0.45, 0.35, 0.25, 0.05, 0.25, 0.35, 0.45, 0.55, 0.325],
};

/* A mania .osu → { keys, od, notes: [{ k, h, t }] } (t = -1 for a tap), or null. */
function sunnyParse(text) {
    let sec = '', mode = 0, keys = 0, od = 5;
    const notes = [];
    for (const raw of String(text).split(/\r?\n/)) {
        const line = raw.trim();
        if (!line || line.startsWith('//')) continue;
        const h = /^\[(\w+)\]$/.exec(line);
        if (h) { sec = h[1]; continue; }
        if (sec === 'General' && /^Mode\s*:/.test(line)) mode = Number(line.split(':')[1]);
        else if (sec === 'Difficulty' && /^CircleSize\s*:/.test(line)) keys = Math.round(Number(line.split(':')[1]));
        else if (sec === 'Difficulty' && /^OverallDifficulty\s*:/.test(line)) od = Number(line.split(':')[1]);
        else if (sec === 'HitObjects' && keys) {
            const p = line.split(',');
            const x = Number(p[0]), t = Math.round(Number(p[2])), type = Number(p[3]);
            if (!Number.isFinite(x) || !Number.isFinite(t)) continue;
            const k = Math.min(keys - 1, Math.max(0, Math.floor((x * keys) / 512)));
            const tail = type & 128 ? Math.round(Number(String(p[5] || '').split(':')[0])) : -1;
            notes.push({ k, h: t, t: Number.isFinite(tail) && tail >= t ? tail : -1 });
        }
    }
    if (mode !== 3 || !keys || keys > 10 || notes.length < 2) return null;
    return { keys, od, notes };
}

/* Difficulty of a parsed map at a rate (DT 1.5, HT 0.75) and hit-window scale (HR 1/1.4, EZ 1.4).
   → { sr, release, ln: { share, hold, inverse, jack, short, hybrid, density } } */
function sunnyCalc(map, rate = 1, windowScale = 1) {
    const K = map.keys;
    // notes at the rate, sorted by head then column; a later note in a column cuts a held note before it (legal map)
    let notes = map.notes.map((n) => ({ k: n.k, h: Math.round(n.h / rate), t: n.t < 0 ? -1 : Math.round(n.t / rate) }))
        .sort((a, b) => a.h - b.h || a.k - b.k || a.t - b.t);
    const byCol = Array.from({ length: K }, () => []);
    const kept = [];
    for (const n of notes) {
        const col = byCol[n.k], prev = col[col.length - 1];
        if (prev && prev.h === n.h) continue;
        if (prev && prev.t >= n.h) prev.t = n.h - 1 > prev.h ? n.h - 1 : -1;
        col.push(n);
        kept.push(n);
    }
    notes = kept;
    if (notes.length < 2) return null;
    const t0 = notes[0].h;
    for (const n of notes) { n.h -= t0; if (n.t >= 0) n.t -= t0; }
    let T = 0;
    for (const n of notes) T = Math.max(T, n.h, n.t);
    T += 1;
    const g = T > 600000 ? 2 : 1; // ms per grid cell
    const M = Math.ceil(T / g) + 1;
    const odWin = Math.max(1, 64 - 3 * map.od) * windowScale; // one-sided 300 window, ms
    const q = (2 * odWin + 1) / 1000; // two-sided, s (od 8 → 0.081)
    const x = Math.min(0.3 * Math.sqrt(q), 0.6 * (0.3 * Math.sqrt(q) - 0.09) + 0.09);

    const cell = (ms) => Math.min(M - 1, Math.max(0, Math.floor(ms / g)));
    // windowed sum (±500 ms) of a per-cell integral array (values already × ms / 1000)
    const smooth = (arr) => {
        const pre = new Float64Array(M + 1);
        for (let i = 0; i < M; i++) pre[i + 1] = pre[i] + arr[i];
        const out = new Float32Array(M), w = Math.round(500 / g);
        for (let i = 0; i < M; i++) out[i] = pre[Math.min(M, i + w)] - pre[Math.max(0, i - w)];
        return out;
    };
    const fill = (arr, a, b, v) => { // add v (per ms) over [a, b) ms
        if (!(b > a) || !Number.isFinite(v) || v === 0) return;
        const i0 = cell(a), i1 = cell(b - 1);
        for (let i = i0; i <= i1; i++) arr[i] += (v * g) / 1000;
    };

    // ---- J: same-column pressure (2.3)
    const lam1 = 0.11 * Math.pow(x, 0.25);
    const Jbar = Array.from({ length: K }, () => null), invDelta = Array.from({ length: K }, () => null);
    for (let k = 0; k < K; k++) {
        const col = byCol[k];
        const raw = new Float32Array(M), inv = new Float32Array(M);
        for (let i = 0; i + 1 < col.length; i++) {
            const d = 0.001 * (col[i + 1].h - col[i].h);
            if (!(d > 0)) continue;
            const jn = 1 - 7e-5 * Math.pow(0.15 + Math.abs(d - 0.08), -4);
            fill(raw, col[i].h, col[i + 1].h, (1 / d) * (1 / (d + lam1)) * jn);
            for (let c = cell(col[i].h); c <= cell(col[i + 1].h - 1); c++) inv[c] = 1 / d;
        }
        Jbar[k] = smooth(raw);
        invDelta[k] = inv;
    }
    const J = new Float32Array(M);
    for (let i = 0; i < M; i++) {
        let s = 0, w = 0;
        for (let k = 0; k < K; k++) { const iv = invDelta[k][i]; if (iv > 0) { s += Math.pow(Jbar[k][i], SUNNY.norm) * iv; w += iv; } }
        J[i] = w > 0 ? Math.pow(s / w, 1 / SUNNY.norm) : 0;
    }

    // ---- X: cross-column pressure (2.4)
    const coef = SUNNY_X[K];
    const Xraw = new Float32Array(M);
    for (let k = 0; k <= K; k++) {
        const pair = [...(k > 0 ? byCol[k - 1] : []), ...(k < K ? byCol[k] : [])].sort((a, b) => a.h - b.h);
        for (let i = 0; i + 1 < pair.length; i++) {
            const d = 0.001 * (pair[i + 1].h - pair[i].h);
            if (pair[i + 1].h <= pair[i].h) continue;
            fill(Xraw, pair[i].h, pair[i + 1].h, coef[k] * 0.16 * Math.pow(Math.max(x, d), -2));
        }
    }
    const X = smooth(Xraw);

    // ---- P: pressing intensity (2.5), long-note bodies counted through v(s)
    const heads = [...new Set(notes.map((n) => n.h))].sort((a, b) => a - b);
    const lns = notes.filter((n) => n.t >= 0);
    const Praw = new Float32Array(M);
    const limit = Math.pow(0.02 * (4 / x - SUNNY.sync), 0.25);
    const countAt = new Map();
    for (const n of notes) countAt.set(n.h, (countAt.get(n.h) || 0) + 1);
    let li = 0;
    const lnByHead = [...lns].sort((a, b) => a.h - b.h);
    for (let i = 0; i + 1 < heads.length; i++) {
        const hl = heads[i], hr = heads[i + 1], d = 0.001 * (hr - hl);
        let U = 0;
        while (li < lnByHead.length && lnByHead[li].t < hl) li++;
        for (let j = li; j < lnByHead.length && lnByHead[j].h < hr; j++) {
            const n = lnByHead[j];
            if (n.t < hl) continue;
            U += 0.0013 * Math.max(0, Math.min(hr, n.h + 120, n.t) - Math.max(hl, Math.min(n.h + 60, n.t)))
                + 0.001 * Math.max(0, Math.min(hr, n.t) - Math.max(hl, Math.min(n.h + 120, n.t)));
        }
        const v = 1 + SUNNY.ln * U;
        const r = 7.5 / d;
        const b = r > 160 && r < 360 ? 1 + 1.7e-7 * (r - 160) * Math.pow(r - 360, 2) : 1;
        const dd = d <= (2 * x) / 3 ? d - x / 2 : x / 6;
        const fp = Math.pow(Math.max(0, 0.08 / d * (1 - (SUNNY.sync / x) * dd * dd)), 0.25) * b * v;
        fill(Praw, hl, hr, fp / d);
    }
    for (const [h, c] of countAt) if (c > 1) Praw[cell(h)] += (c - 1) * limit; // the Dirac spikes: 1000·(c−1)·limit × 1 ms
    const P = smooth(Praw);

    // ---- A: unevenness (2.6) over the columns active at each time
    const active = Array.from({ length: K }, () => new Uint8Array(M));
    for (const n of notes) { const a = cell(n.h - 150), b2 = cell(Math.max(n.h, n.t) + 149); for (let i = a; i <= b2; i++) active[n.k][i] = 1; }
    const Araw = new Float32Array(M);
    const Kt = new Uint8Array(M);
    for (let i = 0; i < M; i++) {
        let prod = 1, prevK = -1, n = 0;
        for (let k = 0; k < K; k++) {
            if (!active[k][i]) continue;
            n++;
            if (prevK >= 0) {
                const a = invDelta[prevK][i] > 0 ? 1 / invDelta[prevK][i] : Infinity, c = invDelta[k][i] > 0 ? 1 / invDelta[k][i] : Infinity;
                if (Number.isFinite(a) && Number.isFinite(c)) {
                    const mx = Math.max(a, c), d = Math.abs(a - c) + 0.4 * Math.max(0, mx - 0.11);
                    prod *= d < 0.02 ? Math.min(0.75 + 0.5 * mx, 1) : d < 0.07 ? Math.min(0.65 + 5 * d + 0.5 * mx, 1) : 1;
                }
            }
            prevK = k;
        }
        Araw[i] = prod;
        Kt[i] = Math.max(1, n);
    }
    const Asum = smooth(Araw.map((v) => (v * g) / 1000));
    const A = new Float32Array(M);
    for (let i = 0; i < M; i++) { const span = (Math.min(M, i + Math.round(500 / g)) - Math.max(0, i - Math.round(500 / g))) * g / 1000; A[i] = span > 0 ? Asum[i] / span : 1; }

    // ---- R: release factor (2.7)
    const spacing = new Map();
    for (let k = 0; k < K; k++) {
        const col = byCol[k];
        for (let i = 0; i < col.length; i++) {
            const n = col[i];
            if (n.t < 0) continue;
            const ih = (0.001 * Math.abs(n.t - n.h - 80)) / x;
            const it = i + 1 < col.length ? (0.001 * Math.abs(col[i + 1].h - n.t - 80)) / x : 1e3;
            spacing.set(n, 2 / (2 + Math.exp(-5 * (ih - 0.75)) + Math.exp(-5 * (it - 0.75))));
        }
    }
    const tails = [...lns].sort((a, b) => a.t - b.t || a.k - b.k);
    const Rraw = new Float32Array(M);
    for (let i = 0; i + 1 < tails.length; i++) {
        const a = tails[i], b = tails[i + 1];
        if (!(b.t > a.t)) continue;
        const d = 0.001 * (b.t - a.t);
        fill(Rraw, a.t, b.t, (0.08 * Math.pow(d, -0.5) / x) * (1 + SUNNY.spacing * (spacing.get(a) + spacing.get(b))));
    }
    const R = smooth(Rraw);

    // ---- C: notes within ±500 ms
    const headCells = new Float32Array(M);
    for (const n of notes) headCells[cell(n.h)] += 1;
    const C = smooth(headCells); // counts within ±500 ms

    // ---- the overall model (3)
    const D = new Float32Array(M), relPart = new Float32Array(M);
    for (let i = 0; i < M; i++) {
        const a3 = Math.pow(A[i], 3 / Kt[i]);
        const rel = (35 / (C[i] + 8)) * R[i];
        const S = Math.pow(SUNNY.w0 * Math.pow(a3 * J[i], 1.5) + (1 - SUNNY.w0) * Math.pow(Math.pow(A[i], 2 / 3) * (0.8 * P[i] + rel), 1.5), 2 / 3);
        const Tw = (a3 * X[i]) / (X[i] + S + 1);
        D[i] = SUNNY.w1 * Math.sqrt(S) * Math.pow(Tw, SUNNY.p1) + SUNNY.w2 * S;
        relPart[i] = rel;
    }
    // density-weighted percentiles and mean
    const idx = Array.from({ length: M }, (_, i) => i).sort((a, b) => D[a] - D[b] || C[a] - C[b]);
    let total = 0;
    for (let i = 0; i < M; i++) total += C[i];
    if (!(total > 0)) return null;
    const at = (ps) => {
        const out = [];
        let acc = 0, j = 0;
        for (const p of ps) {
            while (j < M && (acc + C[idx[j]]) / total < p) { acc += C[idx[j]]; j++; }
            out.push(D[idx[Math.min(M - 1, j)]]);
        }
        return out;
    };
    const d93 = at([0.915, 0.925, 0.935, 0.945]).reduce((s, v) => s + v, 0) / 4;
    const d83 = at([0.815, 0.825, 0.835, 0.845]).reduce((s, v) => s + v, 0) / 4;
    let mu = 0, muR = 0;
    for (let i = 0; i < M; i++) { const w = C[i] / total; mu += Math.pow(D[i], SUNNY.norm) * w; muR += Math.pow(relPart[i], SUNNY.norm) * w; }
    mu = Math.pow(mu, 1 / SUNNY.norm);
    muR = Math.pow(muR, 1 / SUNNY.norm);
    const N = notes.length, Nstar = N + lns.length / 2;
    let sr = 0.97 * (0.25 * 0.88 * d93 + 0.2 * 0.94 * d83 + 0.55 * mu) * (Nstar / (Nstar + 60));
    sr = sr < 9 ? sr : sr < 10.2 ? 9 + (5 / 6) * (sr - 9) : sr < 11.5 ? 10 + (10 / 13) * (sr - 10.2) : 11 + (2 / 3) * (sr - 11.5);

    return { sr, release: muR, ln: sunnyLnShape(notes, byCol, lns, T) };
}

/* How a map uses long notes (ours, not the paper's). share: LNs of all notes; colHold: how much of the time each
   column is held, averaged (walls and inverse hold most); durCV: how much hold lengths vary (technical LN);
   densityK: LN heads a second per column (speed); hybrid: taps played while another column holds. */
function sunnyLnShape(notes, byCol, lns, T) {
    const out = { share: lns.length / notes.length, colHold: 0, durCV: 0, densityK: 0, hybrid: 0 };
    if (!lns.length) return out;
    const K = byCol.length;
    const span = Math.max(1, notes[notes.length - 1].h - notes[0].h);
    out.densityK = lns.length / (span / 1000) / K;
    out.colHold = lns.reduce((s, n) => s + (n.t - n.h), 0) / span / K;
    const d = lns.map((n) => n.t - n.h), mean = d.reduce((a, b) => a + b, 0) / d.length;
    out.durCV = mean > 0 ? Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length) / mean : 0;
    const taps = notes.filter((n) => n.t < 0);
    if (taps.length) {
        let held = 0, j = 0;
        const byHead = [...lns].sort((a, b) => a.h - b.h);
        for (const tp of taps) {
            while (j < byHead.length && byHead[j].h < tp.h - 60000) j++;
            for (let i = j; i < byHead.length && byHead[i].h < tp.h; i++) if (byHead[i].k !== tp.k && byHead[i].t > tp.h) { held++; break; }
        }
        out.hybrid = held / taps.length;
    }
    return out;
}

/* How much a map is each kind of LN map, 0-1 (ours; ramps set on ranked LN and hybrid maps, 4K-7K):
   hybrid (taps under holds), jack / technical (hold lengths vary), inverse / wall (columns held most of the
   time), speed / density (many LN heads a second per column). Each is also scaled by how LN the map is. */
function sunnyLnKinds(s) {
    const c = (v) => Math.min(1, Math.max(0, v));
    const ln = c((s.share - 0.2) / 0.4);
    return {
        hybrid: ln * c((s.hybrid - 0.1) / 0.35) * c((1 - s.share) / 0.4), // needs taps as well as holds
        jack: ln * c((s.durCV - 0.9) / 1.5),
        inverse: ln * c((s.colHold - 0.25) / 0.3),
        speed: ln * c((s.densityK - 1.4) / 1.2),
    };
}

if (typeof module !== 'undefined') module.exports = { sunnyParse, sunnyCalc, sunnyLnKinds };
