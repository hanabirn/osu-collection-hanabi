/* What an osu!mania difficulty is made of, in numbers: the osu! wiki's own definitions (Beatmap/Pattern/osu!mania, Beatmap
   tags, ranking criteria) measured on the rows of notes. A row = the notes hit at one moment.
   stream  even interval, a beat or longer, no column twice in a row (else it is a minijack); js / hs / qs = with 2 / 3 / 4 note chords
   jack    a column hit again at the very next row; long jack from 4; chordjack = both rows chords
   inverse a hold that ends just before the next note of its column */
(function (root) {
    const q = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)]; };
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    const SNAPS = [1 / 12, 1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 1.5, 2];
    function read(text) {
        const g = (k) => Number((text.match(new RegExp(`^${k}:\\s*([\\d.]+)`, 'm')) || [])[1] || 0);
        const sec = (n) => { const i = text.indexOf(`[${n}]`); if (i < 0) return []; const j = text.indexOf('\n[', i + 3); return text.slice(i, j < 0 ? undefined : j).split(/\r?\n/).slice(1).filter((x) => x && !x.startsWith('//')); };
        const tp = sec('TimingPoints').map((l) => { const a = l.split(','); return { t: Number(a[0]), b: Number(a[1]), red: a[6] === undefined || a[6].trim() === '1' }; }).filter((p) => Number.isFinite(p.b));
        return { mode: g('Mode'), K: g('CircleSize'), od: g('OverallDifficulty'), tp, ho: sec('HitObjects').map((l) => l.split(',')) };
    }
    function features(text, sr) {
        const m = read(text), K = m.K;
        if (m.mode !== 3 || K < 1) return null;
        const N = m.ho.map((a) => { const t = Number(a[2]), ln = !!(Number(a[3]) & 128), e = ln ? Number(a[5].split(':')[0]) : t; return { c: Math.min(K - 1, Math.max(0, Math.floor(Number(a[0]) * K / 512))), t, e, ln: ln && e > t }; }).sort((a, b) => a.t - b.t);
        if (N.length < 60) return null;
        const red = m.tp.filter((p) => p.red && p.b > 0);
        let ri = 0; const beat = (t) => { while (ri && red[ri].t > t + 2) ri--; while (red[ri + 1] && red[ri + 1].t <= t + 2) ri++; return red[ri] ? red[ri].b : 500; };
        const R = [];
        for (const n of N) { const l = R[R.length - 1]; if (l && n.t - l.t <= 3) { l.s++; l.k |= 1 << n.c; } else R.push({ t: n.t, s: 1, k: 1 << n.c }); }
        const T = R.length, NN = N.length, span = Math.max(1, (N[NN - 1].t - N[0].t) / 1000), chain = Array(K).fill(0);
        R.forEach((r, i) => {
            const p = R[i - 1]; r.dt = p ? r.t - p.t : 9999; r.b = beat(r.t); r.snap = r.dt / r.b;
            r.jack = !!p && r.dt <= 260 && !!(r.k & p.k); r.cj = r.jack && r.s >= 2 && p.s >= 2; r.lj = 0;
            for (let c = 0; c < K; c++) if (r.k >> c & 1) { chain[c] = r.jack && p.k >> c & 1 ? chain[c] + 1 : 1; r.lj = Math.max(r.lj, chain[c]); }
        });
        // runs
        const seg = []; const ok = (r) => r.dt <= 150 && !r.jack;
        for (let i = 1; i < T;) { if (!ok(R[i])) { i++; continue; } let j = i; while (j + 1 < T && ok(R[j + 1]) && Math.abs(R[j + 1].dt - R[i].dt) <= R[i].dt * 0.2 + 3) j++; if (j - i + 2 >= 5) { const s = R.slice(i - 1, j + 1); seg.push(s); for (const r of s) r.run = s.length; } i = j + 1; }
        const share = (fn, L = R) => L.filter(fn).length / (L.length || 1), inS = (L) => L.filter((r) => r.run);
        const f = { K, k4: K === 4 ? 1 : 0, k7: K >= 6 ? 1 : 0, sr: Number(sr) || 0, od: m.od, len: span };
        // what a stretch of rows is; for the whole map, and for its busiest and its middle parts
        const kind = (L, pre) => {
            const S = inS(L), n = L.length || 1;
            f[pre + 'st'] = S.length / n; f[pre + 'js'] = S.filter((r) => r.s === 2).length / n; f[pre + 'hs'] = S.filter((r) => r.s === 3).length / n; f[pre + 'qs'] = S.filter((r) => r.s >= 4).length / n;
            f[pre + 'c2'] = share((r) => r.s === 2, L); f[pre + 'c3'] = share((r) => r.s === 3, L); f[pre + 'c4'] = share((r) => r.s >= 4, L); f[pre + 'dens'] = mean(L.map((r) => r.s)); f[pre + 'fill'] = f[pre + 'dens'] / K;
            f[pre + 'jack'] = share((r) => r.jack, L); f[pre + 'cj'] = share((r) => r.cj, L); f[pre + 'sj'] = share((r) => r.jack && r.dt <= 110, L); f[pre + 'mj'] = share((r) => r.jack && r.dt > 110 && r.dt <= 175, L);
            f[pre + 'dt'] = q(L.map((r) => r.dt).filter((x) => x < 400), 0.3); f[pre + 'jdt'] = q(L.filter((r) => r.jack).map((r) => r.dt), 0.4) || 300;
        };
        kind(R, 'a_');
        const W = 8000, win = [];
        for (let t = N[0].t; t < N[NN - 1].t; t += W / 2) { const L = R.filter((r) => r.t >= t && r.t < t + W); if (L.length > 4) win.push({ L, n: L.reduce((a, r) => a + r.s, 0) / (W / 1000) }); }
        const by = [...win].sort((a, b) => b.n - a.n);
        kind(by.slice(0, Math.max(2, Math.ceil(by.length * 0.2))).flatMap((w) => w.L), 'p_');
        const nps = win.map((w) => w.n);
        f.nps = NN / span; f.n50 = q(nps, 0.5); f.n95 = q(nps, 0.95); f.spike = q(nps, 0.98) / (q(nps, 0.6) + 0.5); f.flat = q(nps, 0.25) / (q(nps, 0.9) + 0.5); f.hard = nps.filter((x) => x > f.n95 * 0.75).length * W / 2000;
        const len = seg.map((s) => s.length); f.r_long = Math.max(0, ...len); f.r_mid = q(len, 0.75); f.r_burst = len.filter((x) => x <= 12).reduce((a, x) => a + x, 0) / T; f.r_25 = len.filter((x) => x >= 25).reduce((a, x) => a + x, 0) / T; f.r_dt = q(seg.map((s) => s[1].dt), 0.3) || 200; f.r_fast = inS(R).filter((r) => r.dt <= 75).length / T;
        f.lj = R.filter((r) => r.lj >= 4).length / T; f.ljmax = Math.max(...R.map((r) => r.lj)); f.lj3 = R.filter((r) => r.lj === 3).length / T;
        let tr = 0, ro = 0, an = 0; for (let i = 3; i < T; i++) { if (R[i].dt > 150) continue; if (R[i].k === R[i - 2].k && R[i - 1].k === R[i - 3].k && !R[i].jack) tr++; if (R[i].k & R[i - 2].k && !R[i].jack) an++; const b = [0, 1, 2, 3].map((x) => (R[i - x].s === 1 ? Math.log2(R[i - x].k) : NaN)); if (b[0] - b[1] === b[1] - b[2] && Math.abs(b[0] - b[1]) === 1) ro++; }
        f.trill = tr / T; f.roll = ro / T; f.anchor = an / T;
        // holds
        const H = N.filter((n) => n.ln), col = Array.from({ length: K }, () => []); N.forEach((n) => col[n.c].push(n));
        let inv = 0, shield = 0; const gap = [];
        for (const c of col) for (let i = 0; i < c.length - 1; i++) { if (!c[i].ln) { if (c[i + 1].ln && c[i + 1].t - c[i].t <= 175) shield++; continue; } const d = c[i + 1].t - c[i].e; gap.push(d); if (d <= beat(c[i].e) * 0.3 + 5) inv++; }
        let act = [], h1 = 0, h2 = 0, h3 = 0, tap = 0; for (const n of N) { act = act.filter((a) => a.e > n.t + 5); const h = act.filter((a) => a.t < n.t - 5).length; if (h) { h1++; if (!n.ln) tap++; } if (h > 1) h2++; if (h > 2) h3++; if (n.ln) act.push(n); }
        const E = H.map((n) => n.e).sort((a, b) => a - b); let sep = 0, tog = 0; for (let i = 1; i < E.length; i++) { const d = E[i] - E[i - 1]; if (d > 8 && d < 160) sep++; if (d <= 8) tog++; }
        const L = H.map((n) => n.e - n.t);
        Object.assign(f, { ln: H.length / NN, l_rate: H.length / span, l_len: q(L, 0.5), l_short: L.filter((x) => x < 130).length / NN, l_long: L.filter((x) => x > 600).length / NN, l_var: L.length ? q(L, 0.85) / (q(L, 0.2) + 20) : 0, l_inv: inv / NN, l_gap: q(gap, 0.4), l_h1: h1 / NN, l_h2: h2 / NN, l_h3: h3 / NN, l_tap: tap / NN, l_rel: sep / NN, l_tog: tog / NN, l_shield: shield / NN, l_mix: H.length / NN * (1 - H.length / NN) * 4 });
        const wl = win.map((w) => { const a = w.L[0].t, z = a + W, x = N.filter((n) => n.t >= a && n.t < z); return x.filter((n) => n.ln).length / (x.length || 1); }); f.l_p90 = q(wl, 0.9); f.l_p10 = q(wl, 0.1); f.l_none = wl.filter((x) => x < 0.05).length / (wl.length || 1);
        // snaps
        const kinds = {}; let odd = 0, ch = 0, last = 0; for (const r of R) { if (r.snap > 2.3) continue; const k = SNAPS.reduce((b, x) => (Math.abs(Math.log(r.snap / x)) < Math.abs(Math.log(r.snap / b)) ? x : b), 1); kinds[k] = (kinds[k] || 0) + 1; if (Math.abs(Math.log(r.snap / k)) > 0.08) odd++; if (last && k !== last) ch++; last = k; }
        f.s_odd = odd / T; f.s_ch = ch / T; f.s_16 = (kinds[1 / 6] || 0) / T; f.s_13 = ((kinds[1 / 3] || 0) + (kinds[2 / 3] || 0)) / T; f.s_fast = ((kinds[1 / 8] || 0) + (kinds[1 / 12] || 0)) / T; f.s_14 = (kinds[1 / 4] || 0) / T; f.s_kinds = Object.values(kinds).filter((x) => x > T * 0.03).length; f.grace = R.filter((r) => r.dt < 45).length / T; f.bpm = 60000 / q(R.map((r) => r.b), 0.5); f.reds = Math.min(200, red.length) / span * 60;
        // scroll speed, as seen: green lines, and tempo changes nobody evened out
        const base = q(R.map((r) => r.b), 0.5), V = []; let rb = red[0] ? red[0].b : 500, gv = 1; for (const p of [...m.tp].sort((a, b) => a.t - b.t || (b.red - a.red))) { if (p.red) { if (p.b > 0) { rb = p.b; gv = 1; } } else if (p.b < 0) gv = -100 / p.b; const v = Math.min(20, Math.max(0.01, gv * base / rb)), l = V[V.length - 1]; if (l && Math.abs(l.t - p.t) < 1) l.v = v; else V.push({ t: p.t, v }); }
        let sc = 0, big = 0, up = 0; const slow = [], fast = []; V.forEach((x, i) => { const p = V[i - 1], d = Math.max(0, Math.min(N[NN - 1].t, V[i + 1] ? V[i + 1].t : N[NN - 1].t) - Math.max(N[0].t, x.t)); if (x.v < 0.8) slow.push(d); if (x.v > 1.3) fast.push(d); if (p) { const r = Math.abs(Math.log2(x.v / p.v)); if (r > 0.15) sc++; if (r > 0.6) big++; if (r > 0.02) up++; } });
        f.v_ch = sc / span; f.v_big = big / span; f.v_any = up / span; f.v_slow = slow.reduce((a, x) => a + x, 0) / span / 1000; f.v_fast = fast.reduce((a, x) => a + x, 0) / span / 1000; f.v_nslow = slow.length / span; f.v_nfast = fast.length / span;
        for (const k in f) f[k] = Number.isFinite(f[k]) ? Math.round(f[k] * 1e4) / 1e4 : 0;
        return f;
    }
    root.maniaAnalyze = { features };
})(typeof window === 'undefined' ? globalThis : window);
