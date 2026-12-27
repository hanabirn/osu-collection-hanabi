/* osu!taiko and osu!catch, measured after the osu! wiki's own tag definitions (owner 2026-12-27: players voted on too
   few maps to learn from). `map` = replayFormats.parseOsuFile(text); needs replay/curves.js, taiko.js, catch.js.
   RULES: when a map is said to be of a type, on the measures in KEYS. Checked against every difficulty players had
   voted on (301 taiko / 97 catch): right for streams 49 of 59, complex sv 10/15, double bpm 18/25, finishers 8/14,
   complex snap 7/11; catch jump 15/22, streams 10/17. Tried and left out, wrong too often: bursts, stamina, speed,
   mono-heavy, wiggles. KEYS are kept by scripts/type-guess-crawl.mjs, so a rule can change without new downloads. */
(function (root) {
    const q = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)]; };
    const share = (a, fn) => (a.length ? a.filter(fn).length / a.length : 0);
    const SNAPS = [1 / 12, 1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 1.5, 2];
    const snapOf = (x) => SNAPS.reduce((b, s) => (Math.abs(Math.log(x / s)) < Math.abs(Math.log(x / b)) ? s : b), 1);
    const beats = (map) => { const red = map.timing.filter((p) => p.uninherited && p.beatLength > 0); let i = 0; return (t) => { while (i && red[i].time > t + 2) i--; while (red[i + 1] && red[i + 1].time <= t + 2) i++; return red[i] ? red[i].beatLength : 500; }; };
    // even runs of gaps no longer than `max` ms: [[from, to] …]
    const runs = (H, max) => { const o = []; for (let i = 1; i < H.length;) { if (H[i].dt > max) { i++; continue; } let j = i; while (j + 1 < H.length && H[j + 1].dt <= max && Math.abs(H[j + 1].dt - H[i].dt) <= H[i].dt * 0.2 + 3) j++; o.push([i - 1, j]); i = j + 1; } return o; };
    function sv(map, a, z) {
        const T = map.timing, V = []; let g = 1, b = 500; const all = T.filter((p) => p.uninherited && p.beatLength > 0).map((p) => p.beatLength), base = q(all, 0.5) || 500;
        for (const p of T) { if (p.uninherited) { if (p.beatLength > 0) { b = p.beatLength; g = 1; } } else if (p.beatLength < 0) g = Math.min(10, Math.max(0.01, -100 / p.beatLength)); const v = g * base / b, l = V[V.length - 1]; if (l && Math.abs(l.t - p.time) < 1) l.v = v; else V.push({ t: p.time, v }); }
        let ch = 0, big = 0; const w = []; V.forEach((x, i) => { const d = Math.min(z, V[i + 1] ? V[i + 1].t : z) - Math.max(a, x.t); if (d > 0) w.push([x.v * (map.sliderMultiplier || 1.4) * 60000 / base / 100, d]); if (i && x.t >= a && x.t <= z) { const r = Math.abs(Math.log2(x.v / V[i - 1].v)); if (r > 0.12) ch++; if (r > 0.5) big++; } });
        w.sort((x, y) => x[0] - y[0]); const tot = w.reduce((s, x) => s + x[1], 0); const at = (p) => { let s = 0; for (const x of w) { s += x[1]; if (s >= tot * p) return x[0]; } return 0; };
        const span = Math.max(1, (z - a) / 1000); return { sv_ch: ch / span, sv_big: big / span, scroll: at(0.5), scroll90: at(0.9), sv_spread: at(0.9) / (at(0.1) || 1) };
    }
    function taiko(map, sr) {
        const O = root.replayTaiko.convert(map, { od: map.od, hp: map.hp, sm: map.sliderMultiplier || 1.4, tickRate: map.sliderTickRate || 1 }), H = O.filter((o) => o.kind === 'hit').sort((a, b) => a.time - b.time);
        if (H.length < 50) return null;
        const beat = beats(map), N = H.length, a = H[0].time, z = H[N - 1].time, span = (z - a) / 1000;
        H.forEach((h, i) => { h.dt = i ? h.time - H[i - 1].time : 9999; h.snap = h.dt / beat(h.time); h.k = h.snap < 2.3 ? snapOf(h.snap) : 9; });
        const R = runs(H, 135), len = R.map(([i, j]) => j - i + 1), f = { sr, len: span, n: N, nps: N / span };
        f.r10 = len.filter((x) => x > 9).reduce((s, x) => s + x, 0) / N; f.r59 = len.filter((x) => x >= 5 && x <= 9).reduce((s, x) => s + x, 0) / N; f.r25 = len.filter((x) => x >= 25).reduce((s, x) => s + x, 0) / N; f.rmax = Math.max(0, ...len);
        const inR = R.filter(([i, j]) => j - i >= 4).flatMap(([i, j]) => H.slice(i + 1, j + 1).map((h) => h.dt));
        f.dt_run = q(inR, 0.5) || 300; f.dt10 = q(H.map((h) => h.dt), 0.1); f.fast = H.filter((h) => h.dt <= 72).length / N; f.fast65 = H.filter((h) => h.dt <= 65).length / N; f.bpmeff = inR.length ? 15000 / f.dt_run : 0;
        const W = 10000, win = []; for (let t = a; t < z; t += W / 2) win.push(H.filter((h) => h.time >= t && h.time < t + W).length / 10); f.d50 = q(win, 0.5); f.d90 = q(win, 0.9); f.dense = win.filter((x) => x >= 7).length * 5; f.dense_sh = share(win, (x) => x >= 7);
        f.big = share(H, (h) => h.big); f.big_per_s = f.big * N / span; let bc = 0; H.forEach((h, i) => { if (i && h.big && H[i - 1].big && h.snap <= 0.55) bc++; }); f.big_close = bc / N;
        let m = 0, mono = 0, mmax = 0; H.forEach((h, i) => { if (i && h.dt <= 200 && h.kat === H[i - 1].kat) m++; else { if (m >= 4) mono += m + 1; mmax = Math.max(mmax, m + 1); m = 0; } }); f.mono = mono / N; f.mmax = mmax; f.same = share(H.slice(1).filter((h) => h.dt <= 135), (h) => h.kat === H[H.indexOf(h) - 1].kat);
        f.bpm = 60000 / q(H.map((h) => beat(h.time)), 0.5); f.s8 = share(H, (h) => h.k <= 1 / 8 + 0.01); f.s4 = share(H, (h) => h.k === 1 / 4); f.s16 = share(H, (h) => h.k === 1 / 6); f.s13 = share(H, (h) => h.k === 1 / 3 || h.k === 2 / 3); f.s2 = share(H, (h) => h.k === 1 / 2);
        const K = {}; H.forEach((h) => { K[h.k] = (K[h.k] || 0) + 1; }); f.kinds = Object.entries(K).filter(([k, v]) => Number(k) < 1 && v > N * 0.04).length; let ch = 0; H.forEach((h, i) => { if (i > 1 && h.k < 1 && H[i - 1].k < 1 && h.k !== H[i - 1].k && Math.abs(Math.log2(h.k / H[i - 1].k) % 1) > 0.1) ch++; }); f.odd_ch = ch / N; f.odd = f.s16 + f.s13 + share(H, (h) => h.k === 1 / 12);
        return Object.assign(f, sv(map, a, z));
    }
    function catcher(map, sr) {
        const P = root.replayCatch.prepareCatch(map, { mods: 0, frames: [] }), L = P.flat.filter((o) => o.kind === 'fruit' || o.kind === 'droplet'), F = P.flat.filter((o) => o.kind === 'fruit');
        if (F.length < 40) return null;
        const beat = beats(map), a = L[0].time, z = L[L.length - 1].time, span = (z - a) / 1000, N = L.length, f = { sr, cs: map.cs, len: span, n: N, nps: F.length / span };
        L.forEach((o, i) => { const p = L[i - 1]; o.dt = p ? o.time - p.time : 9999; o.dx = p ? o.ex - p.ex : 0; o.v = Math.abs(o.dx) / Math.max(1, o.dt); o.snap = o.dt / beat(o.time); o.ph = !!(p && p.hyper); });
        f.hyper = share(L, (o) => o.hyper); f.hypers = L.filter((o) => o.hyper).length;
        // jump: half-beat (or as fast in ms) fruits that need a dash or hyperdash, one after another
        const dash = (o) => o.v > 0.55, J = L.filter((o) => o.dt >= 100 && o.dt <= 260 && dash(o)); f.jump = J.length / N; f.jumph = L.filter((o) => o.dt >= 100 && o.dt <= 260 && o.ph).length / N;
        let jr = 0, m = 0; for (const o of L) { if (o.dt >= 100 && o.dt <= 260 && (o.ph || dash(o))) m++; else { if (m >= 3) jr += m; m = 0; } } f.jumprun = jr / N;
        // turns
        let tn = 0, tq = 0, tj = 0, last = 0; L.forEach((o) => { if (o.dt > 500) { last = 0; return; } const s = Math.abs(o.dx) < 8 ? 0 : Math.sign(o.dx); if (s && last && s !== last) { tn++; if (o.dt <= 130) tq++; if (o.ph || o.v > 0.7) tj++; } if (s) last = s; }); f.turn = tn / N; f.turnq = tq / N; f.turnj = tj / N;
        const fr = F.map((o, i) => ({ dt: i ? o.time - F[i - 1].time : 9999 })), len = runs(fr, 135).map(([i, j]) => j - i + 1); f.r10 = len.filter((x) => x > 9).reduce((s, x) => s + x, 0) / F.length; f.r59 = len.filter((x) => x >= 5 && x <= 9).reduce((s, x) => s + x, 0) / F.length; f.rmax = Math.max(0, ...len); f.fast = share(fr, (o) => o.dt <= 95);
        // sliders: time spent on them, by how long each is
        const by = {}; P.flat.forEach((o) => { if (o.kind === 'banana') return; const b = by[o.index] = by[o.index] || [o.time, o.time, 0]; b[1] = Math.max(b[1], o.time); if (o.kind === 'droplet') b[2]++; }); const S = Object.values(by).map((b) => b[1] - b[0]).filter((x) => x > 0); f.sl = S.reduce((s, x) => s + x, 0) / (z - a); f.sl_long = S.filter((x) => x > 1000).reduce((s, x) => s + x, 0) / (z - a); f.sl_2s = S.filter((x) => x > 2000).reduce((s, x) => s + x, 0) / (z - a); f.drops = share(L, (o) => o.kind === 'droplet'); f.k14 = S.filter((x) => x < 130).length / N;
        f.spin = map.objects.filter((o) => o.type & 8).reduce((s, o) => s + o.endTime - o.time, 0) / (z - a);
        f.move = L.reduce((s, o) => s + (o.dt < 500 ? Math.abs(o.dx) : 0), 0) / span; f.stack = share(L, (o) => o.dt < 500 && Math.abs(o.dx) < 5); f.nstar = f.hypers === 0 ? sr : 0;
        return f;
    }
    const KEYS = { 1: ['r10', 'rmax', 'r59', 'r25', 'len', 'dt10', 'fast', 's8', 'bpm', 'big', 'mono', 'mmax', 'odd', 'odd_ch', 'kinds', 'sv_ch', 'sv_big', 'scroll'],
        2: ['jump', 'jumph', 'jumprun', 'fast', 'rmax', 'r10', 'hypers', 'sl', 'sl_long', 'turnq', 'cs', 'spin'] };
    const RULES = {
        1: {
            'skillset/streams': (f) => f.r10 >= 0.2 && f.rmax >= 13,
            'sliders/complex sv': (f) => f.sv_big >= 0.1,
            'style/double bpm': (f) => f.s8 >= 0.14 && f.bpm <= 180,
            'style/finisher-heavy': (f) => f.big >= 0.15,
            'tech/complex snap': (f) => f.odd >= 0.1 && f.odd_ch >= 0.1,
        },
        2: {
            'tech/jump': (f) => f.jump >= 0.45 && f.fast < 0.15,
            'skillset/streams': (f) => f.fast >= 0.4 && f.rmax >= 9,
        },
    };
    root.tcMeasure = { taiko, catcher, KEYS, RULES, guess: (mode, f) => Object.keys(RULES[mode]).filter((type) => RULES[mode][type](f)) };
})(typeof window === 'undefined' ? globalThis : window);
