/* ===== What kind of map is it? (owner 2026-12-25: judged from an autoplay run, not from votes) =====
   mapAnalyze.features(map) walks a beatmap the way autoplay does (circle to circle, along each slider,
   leaving it where the follow circle lets go) and measures what a hand has to do: how far, how fast,
   at what angles, in which rhythm. `map` = replayFormats.parseOsuFile(text). osu! only for now.

   Two sets of numbers come out: over the whole map (a_…) and over its hardest 30 % of the time (h_…),
   because players name a map after its hard parts. A model per type (model.json) turns them
   into "is it a jumps map" etc. Distances are in circle diameters, so small circles count as harder. */
(function (root) {
    const q = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * p, l = Math.floor(i); return s[l] + (s[Math.min(l + 1, s.length - 1)] - s[l]) * (i - l); };
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
    const sd = (a) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
    const frac = (a, f) => (a.length ? a.filter(f).length / a.length : 0);
    const D = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

    // the run: one step per circle / slider head
    function autoRun(map) {
        const timing = map.timing.length ? map.timing : [{ time: 0, beatLength: 500, uninherited: true }];
        const red = timing.filter((p) => p.uninherited && p.beatLength > 0);
        if (!red.length) red.push({ time: 0, beatLength: 500 });
        let ri = 0, ti = 0, bl = red[0].beatLength, sv = 1;
        const R = 54.4 - 4.48 * Math.max(0, Math.min(10, map.cs)), diam = Math.max(8, R * 2);
        const objs = map.objects, steps = [], spins = [], sliders = [];
        let over = 0, busy = -1e9;
        for (const o of objs) {
            while (ri < red.length && red[ri].time <= o.time + 1) bl = red[ri++].beatLength;
            while (ti < timing.length && timing[ti].time <= o.time + 1) { const p = timing[ti++]; sv = p.uninherited ? 1 : p.beatLength < 0 ? Math.max(0.1, Math.min(10, -100 / p.beatLength)) : 1; }
            if (o.time < busy - 5) over++;
            if (o.type & 8) { spins.push({ t: o.time, d: (o.endTime || o.time) - o.time }); busy = Math.max(busy, o.endTime || 0); continue; }
            const s = { t: o.time, x: o.x, y: o.y, ex: o.x, ey: o.y, et: o.time, bl, nc: !!o.newCombo, sl: false };
            if (o.type & 2 && o.points) {
                const path = root.replayCurves.buildSliderPath(o), len = path.distance;
                const span = (len / (map.sliderMultiplier * 100 * sv)) * bl, dur = span * o.slides;
                // autoplay, lazily: the cursor stays where the follow circle (2.4 radii) still holds the ball
                let cx = o.x, cy = o.y, trav = 0, turn = 0, prevA = null;
                const n = Math.max(4, Math.min(60, Math.ceil(len / 12)));
                for (let i = 1; i <= n; i++) {
                    const p = path.positionAt(i / n), dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy);
                    if (d > R * 1.2) { const k = (d - R * 1.2) / d; cx += dx * k; cy += dy * k; trav += d * k; }
                    const b = path.positionAt((i - 1) / n), ang = Math.atan2(p.y - b.y, p.x - b.x);
                    if (prevA != null) { let da = Math.abs(ang - prevA); if (da > Math.PI) da = 2 * Math.PI - da; turn += da; }
                    prevA = ang;
                }
                if (o.slides % 2 === 0) { cx = o.x; cy = o.y; }
                Object.assign(s, { sl: true, ex: cx, ey: cy, et: o.time + dur, len, dur, sv, slides: o.slides, trav: (trav * o.slides) / diam, turn, pts: o.points.length, vel: (len * o.slides) / Math.max(1, dur) });
                sliders.push(s);
                busy = Math.max(busy, s.et);
            } else busy = Math.max(busy, o.time);
            steps.push(s);
        }
        for (let i = 0; i < steps.length; i++) {
            const s = steps[i], a = steps[i - 1], b = steps[i - 2];
            s.i = i; s.dt = a ? Math.max(1, s.t - a.t) : 0; s.move = a ? Math.max(20, s.t - a.et) : 0;
            s.d = a ? Math.hypot(s.x - a.ex, s.y - a.ey) / diam : 0; s.raw = a ? D(s, a) : 0;
            s.v = a ? (s.d / Math.max(40, s.move)) * 1000 : 0; // diameters a second
            s.ang = null;
            if (b && s.raw > 8 && D(a, b) > 8) { const v1x = b.x - a.x, v1y = b.y - a.y, v2x = s.x - a.x, v2y = s.y - a.y; s.ang = (Math.abs(Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y)) * 180) / Math.PI; }
            s.snap = a ? s.dt / s.bl : 0;
        }
        // runs: notes at one steady, fast pace (streams, bursts, triples, doubles)
        const fast = (s) => s.dt <= 130 || (s.dt <= 175 && s.snap <= 0.27);
        for (let i = 1; i < steps.length;) {
            if (!fast(steps[i]) || steps[i - 1].sl && steps[i].t - steps[i - 1].et < 5 && steps[i - 1].dur > steps[i].dt * 0.9) { i++; continue; }
            let j = i; while (j + 1 < steps.length && fast(steps[j + 1]) && Math.abs(steps[j + 1].dt - steps[i].dt) < steps[i].dt * 0.15 + 2) j++;
            const n = j - i + 2; for (let k = i - 1; k <= j; k++) steps[k].run = Math.max(steps[k].run || 0, n);
            i = j + 1;
        }
        return { steps, spins, sliders, over, diam, R, objs: objs.length, red };
    }

    function measure(run, st, map) {
        const f = {}, dur = Math.max(1, st.reduce((x, s) => x + Math.min(s.dt, 2000), 0));
        const mv = st.filter((s) => s.dt > 0 && s.dt < 1500), N = Math.max(1, mv.length);
        const R = mv.filter((s) => (s.run || 0) >= 3), S = mv.filter((s) => (s.run || 0) >= 5);
        const jump = mv.filter((s) => (s.run || 0) < 3 && s.d >= 1 && s.dt < 650);
        const ang = (L) => L.filter((s) => s.ang != null).map((s) => s.ang);
        f.nps = (st.length / dur) * 1000; f.dt50 = q(mv.map((s) => s.dt), 0.5); f.dt10 = q(mv.map((s) => s.dt), 0.1);
        f.run2 = mv.filter((s) => s.run === 2).length / N; f.run3 = mv.filter((s) => s.run === 3).length / N; f.run4 = mv.filter((s) => s.run === 4).length / N;
        f.run5 = mv.filter((s) => s.run >= 5 && s.run <= 9).length / N; f.run10 = mv.filter((s) => s.run >= 10 && s.run <= 20).length / N;
        f.run21 = mv.filter((s) => s.run > 20).length / N; f.runs = S.length / N; f.runMax = Math.log2(1 + Math.max(0, ...mv.map((s) => s.run || 0)));
        f.runDt = S.length ? q(S.map((s) => s.dt), 0.4) : 200; f.runD = q(S.map((s) => s.d), 0.5); f.runD90 = q(S.map((s) => s.d), 0.9); f.runV = q(S.map((s) => s.v), 0.7);
        f.runCut = frac(S, (s) => s.d > 1.6 * Math.max(0.35, f.runD)); f.runSd = f.runD ? sd(S.map((s) => s.d)) / (f.runD + 0.2) : 0;
        f.runAng = S.length ? q(ang(S), 0.4) : 130; f.runStr = frac(ang(S), (a) => a > 150);
        f.jump = jump.length / N; f.jD = q(jump.map((s) => s.d), 0.5); f.jD90 = q(jump.map((s) => s.d), 0.9); f.jV = q(jump.map((s) => s.v), 0.5); f.jV90 = q(jump.map((s) => s.v), 0.9);
        f.jDt = q(jump.map((s) => s.dt), 0.5); f.jSd = f.jD ? sd(jump.map((s) => s.d)) / f.jD : 0;
        f.far = frac(mv, (s) => s.raw > 280); f.far2 = frac(mv, (s) => s.raw > 350);
        const ja = ang(jump);
        f.aSharp = frac(ja, (a) => a < 60); f.aMid = frac(ja, (a) => a >= 60 && a < 110); f.aWide = frac(ja, (a) => a >= 110); f.aLine = frac(ja, (a) => a > 160); f.aBack = frac(ja, (a) => a < 20); f.a50 = q(ja, 0.5);
        f.a60 = frac(ja, (a) => Math.abs(a - 60) < 4); f.a90 = frac(ja, (a) => Math.abs(a - 90) < 4); f.a120 = frac(ja, (a) => Math.abs(a - 120) < 5); f.a36 = frac(ja, (a) => Math.abs(a - 36) < 5);
        // the longest stretch of jumps without a rest
        let ch = 0, best = 0, tot = 0; for (const s of mv) { if ((s.run || 0) < 3 && s.d >= 1.3 && s.dt < 420) { ch++; if (ch > 8) tot++; } else if (s.dt > 600 || (s.run || 0) >= 3) ch = 0; best = Math.max(best, ch); }
        f.jChain = Math.log2(1 + best); f.jLong = tot / N;
        // aim control: spacing and direction that keep changing
        const dv = [], da = []; for (let i = 1; i < mv.length; i++) { const a = mv[i - 1], b = mv[i]; if (b.i !== a.i + 1) continue; if (Math.max(a.d, b.d) > 0.5) dv.push(Math.abs(a.v - b.v) / (Math.max(a.v, b.v) + 1)); if (a.ang != null && b.ang != null) da.push(Math.abs(a.ang - b.ang)); }
        f.vCh = mean(dv); f.vCh90 = q(dv, 0.85); f.aCh = mean(da); f.v90 = q(mv.map((s) => s.v), 0.9); f.v50 = q(mv.map((s) => s.v), 0.5);
        // rhythm
        let ch2 = 0, odd = 0; const h = {};
        for (let i = 1; i < mv.length; i++) if (Math.abs(mv[i].dt - mv[i - 1].dt) > 0.15 * mv[i].dt + 2 && Math.min(mv[i].dt, mv[i - 1].dt) < 300) ch2++;
        for (const s of mv) { const k = [0.125, 1 / 6, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1, 1.5, 2].reduce((b, x) => (Math.abs(Math.log(s.snap / x)) < Math.abs(Math.log(s.snap / b)) ? x : b), 1); h[k] = (h[k] || 0) + 1; if (k < 0.2 || k === 1 / 3 || k === 2 / 3 || Math.abs(Math.log(s.snap / k)) > 0.1) odd++; }
        f.rCh = ch2 / N; f.rOdd = odd / N; f.rEnt = -Object.values(h).reduce((x, n) => x + (n / N) * Math.log2(n / N), 0);
        // sliders
        const sl = st.filter((s) => s.sl), SN = Math.max(1, sl.length);
        f.sl = sl.length / Math.max(1, st.length); f.slV = q(sl.map((s) => s.vel), 0.5); f.slV90 = q(sl.map((s) => s.vel), 0.92); f.slV10 = q(sl.map((s) => s.vel), 0.1);
        f.svSd = sd(sl.map((s) => Math.log(Math.max(0.02, s.vel)))); let sc = 0; for (let i = 1; i < sl.length; i++) if (Math.abs(Math.log(sl[i].vel / sl[i - 1].vel)) > 0.12) sc++; f.svCh = sc / SN;
        f.slTurn = q(sl.map((s) => s.turn), 0.6); f.slTurn90 = q(sl.map((s) => s.turn), 0.9); f.slPts = q(sl.map((s) => s.pts), 0.9); f.slPtsM = mean(sl.map((s) => Math.min(20, s.pts)));
        f.slTrav = mean(sl.map((s) => Math.min(20, s.trav))); f.slTrV = q(sl.map((s) => (s.trav / Math.max(60, s.dur)) * 1000), 0.85); f.slRep = frac(sl, (s) => s.slides > 1); f.slRep3 = frac(sl, (s) => s.slides > 3);
        f.slLen = q(sl.map((s) => s.len), 0.9); f.slShort = frac(sl, (s) => s.dur < 110); f.slTime = sl.reduce((x, s) => x + s.dur, 0) / dur;
        // reading: how much is on screen, and how it lies on top of each other
        const ar = Math.max(0, Math.min(10, map.ar)), pre = ar < 5 ? 1200 + 600 * (5 - ar) / 5 : 1200 - 750 * (ar - 5) / 5;
        const all = run.steps, dens = [], lap = [], stack = []; let mir = 0, tri = 0, sq = 0, star = 0, back = 0, geo = 0;
        for (const s of st) {
            let c = 0, o = 0, p = 0, m = 0;
            for (let j = s.i - 1; j >= 0 && all[j].t > s.t - pre; j--) { const r = D(s, all[j]) / run.diam; c++; if (r < 0.06) p++; else if (r < 0.75 && s.i - j > 1) o++; }
            for (let j = s.i - 1; j >= Math.max(0, s.i - 8); j--) { const o2 = all[j]; if ((Math.abs(512 - s.x - o2.x) < 7 && (Math.abs(s.y - o2.y) < 7 || Math.abs(384 - s.y - o2.y) < 7)) || (Math.abs(s.x - o2.x) < 7 && Math.abs(384 - s.y - o2.y) < 7 && Math.abs(s.y - 192) > 20)) { m = 1; break; } }
            dens.push(c); lap.push(o ? 1 : 0); stack.push(p ? 1 : 0); mir += m;
            const a = all[s.i - 1], b = all[s.i - 2], c3 = all[s.i - 3], c4 = all[s.i - 4]; if (!b) continue;
            const l1 = D(s, a) / run.diam, l2 = D(a, b) / run.diam;
            if (l1 > 1.1 && l2 > 1.1) {
                geo++;
                if (D(s, b) / run.diam < 0.35) back++;
                else if (c3 && D(s, c3) / run.diam < 0.4 && D(b, c3) / run.diam > 1.1) tri++;
                else if (c4 && D(b, c3) / run.diam > 1.1 && (D(s, c4) / run.diam < 0.4 || (s.ang > 78 && s.ang < 102 && Math.abs(l1 - l2) < 0.2 * l1 && a.ang > 78 && a.ang < 102))) sq++;
                if (s.ang != null && Math.abs(s.ang - 36) < 6 && a.ang != null && Math.abs(a.ang - 36) < 6 && Math.abs(l1 - l2) < 0.12 * l1) star++;
            }
        }
        const G = Math.max(20, geo);
        f.dens = mean(dens); f.dens90 = q(dens, 0.9); f.lap = mean(lap); f.stack = mean(stack); f.mirror = mir / Math.max(1, st.length);
        f.tri = tri / G; f.sq = sq / G; f.star = star / G; f.back = back / G;
        // how the mapper placed things
        const snap = (g) => frac(st, (s) => s.x % g === 0 && s.y % g === 0); f.g4 = snap(4); f.g16 = snap(16); f.g32 = snap(32);
        // distance snap: spacing follows the time between notes
        const pr = mv.filter((s) => s.raw > 5 && s.dt < 1200).map((s) => (s.raw / s.dt)); f.dsSd = pr.length > 5 ? sd(pr) / (mean(pr) + 1e-6) : 1; f.dsMed = pr.length > 5 ? frac(pr, (x) => Math.abs(x / q(pr, 0.5) - 1) < 0.12) : 0;
        const X = st.map((s) => s.x), Y = st.map((s) => s.y); f.area = ((q(X, 0.97) - q(X, 0.03)) * (q(Y, 0.97) - q(Y, 0.03))) / (512 * 384); f.off = frac(st, (s) => s.x < 0 || s.x > 512 || s.y < 0 || s.y > 384);
        f.nc = frac(st, (s) => s.nc);
        return f;
    }

    // what the general numbers miss: answering (mirrored) patterns, slider speed as the mapper set it, cuts inside streams, how long the fast parts last
    function patterns(run, map) {
        const st = run.steps, f = {}, any = new Uint8Array(st.length), near = (x, y, o) => Math.hypot(x - o.x, y - o.y) < 9;
        // symmetry: notes in a row that answer earlier notes by one and the same mirror; syb_ is how often that happens by chance
        const mirrors = { x: (s) => [512 - s.x, s.y], y: (s) => [s.x, 384 - s.y], p: (s) => [512 - s.x, 384 - s.y] };
        for (const k in mirrors) {
            const M = mirrors[k], hit = new Uint8Array(st.length); let base = 0, bn = 0;
            const answers = (i, lag) => { const o = st[i - lag]; return near(...M(st[i]), o) && D(st[i], o) > 40; };
            for (let lag = 1; lag <= 16; lag++) for (let i = lag, len = 0; i <= st.length; i++) {
                if (i < st.length && answers(i, lag)) { len++; continue; }
                if (len >= Math.min(4, Math.max(2, lag))) for (let j = i - len; j < i; j++) hit[j] = any[j] = 1;
                len = 0;
            }
            for (let i = 40; i < st.length; i++) for (const g of [29, 33, 37]) { bn++; if (answers(i, g)) base++; }
            f['sy_' + k] = mean([...hit]); f['syb_' + k] = base / Math.max(1, bn);
        }
        f.sy_any = mean([...any]); f.sy_max = Math.max(f.sy_x, f.sy_y, f.sy_p);
        let L = 0, b = 0; for (const v of any) { L = v ? L + 1 : 0; b = Math.max(b, L); } f.sy_long = Math.log2(1 + b);
        const far = st.filter((s) => s.i > 0 && s.raw >= 60);
        f.sy_pair = far.filter((s) => { const a = st[s.i - 1]; return Math.abs(512 - a.x - s.x) < 9 && (Math.abs(a.y - s.y) < 9 || Math.abs(384 - a.y - s.y) < 9); }).length / Math.max(1, far.length);

        // slider speed against the beat, so a tempo change is not a slider speed change
        const sl = st.filter((s) => s.sl), n = Math.max(1, sl.length), sv = sl.map((s) => s.sv), dom = q(sv, 0.5) || 1, h = {};
        for (const v of sv) { const k = Math.round(Math.log2(v / dom) * 4); h[k] = (h[k] || 0) + 1; }
        f.sv_ent = -Object.values(h).reduce((x, v) => x + (v / n) * Math.log2(v / n), 0); f.sv_kinds = Object.values(h).filter((v) => v >= 2).length;
        f.sv_slow = sv.filter((v) => v < 0.7 * dom).length / n; f.sv_fast = sv.filter((v) => v > 1.4 * dom).length / n; f.sv_rng = Math.log2((q(sv, 0.97) || 1) / (q(sv, 0.03) || 1));
        const step = sl.slice(1).map((s, i) => Math.abs(Math.log2(s.sv / sl[i].sv))); f.sv_ch = step.filter((g) => g > 0.12).length / n; f.sv_big = step.filter((g) => g > 0.6).length / n;
        const green = map.timing.filter((p) => !p.uninherited); f.sv_pts = green.length / Math.max(20, sl.length);
        f.sv_real = green.filter((p, i) => i && Math.abs(p.beatLength - green[i - 1].beatLength) > 3).length / Math.max(20, sl.length); f.sv_mul = map.sliderMultiplier;
        const one = (s) => s.len / Math.max(1, s.dur / s.slides), px = sl.map((s) => (one(s) * 1000) / run.diam);
        f.sv_px50 = q(px, 0.5); f.sv_px75 = q(px, 0.75); f.sv_px97 = q(px, 0.97); f.sv_beat = q(sl.map((s) => one(s) * s.bl), 0.6);
        f.sv_fastlong = sl.filter((s) => s.trav / Math.max(1, s.slides) > 3 && s.vel > 1).length / n;

        // each stream: cuts (a clearly wider gap inside it) and whether they come regularly
        const runs = [];
        for (let i = 0; i < st.length;) {
            if ((st[i].run || 0) < 4) { i++; continue; }
            const d0 = st[i + 1] ? st[i + 1].dt : 0; let j = i + 1;
            while (j < st.length && (st[j].run || 0) >= 4 && Math.abs(st[j].dt - d0) < st[j].dt * 0.2 + 3) j++;
            if (j - i >= 4) runs.push(st.slice(i, j));
            i = j;
        }
        let cut = 0, gaps = 0, reg = 0, cutRuns = 0;
        for (const R of runs) {
            const d = R.slice(1).map((s) => s.d), m = q(d, 0.4), at = []; gaps += d.length;
            d.forEach((x, i) => { if (x > m + 0.55 && x > 1.8 * m) at.push(i); });
            cut += at.length; if (at.length && at.length <= d.length * 0.45) cutRuns++;
            for (let i = 1; i < at.length; i++) if ([2, 3, 4, 6, 8].includes(at[i] - at[i - 1])) reg++;
        }
        f.cu_rate = cut / Math.max(12, gaps); f.cu_runs = cutRuns / Math.max(4, runs.length); f.cu_reg = reg / Math.max(12, gaps); f.cu_share = (cutRuns / Math.max(20, st.length)) * 20;

        // staying power: how much of the map is fast, the longest go without half a second of rest, the busiest 20 seconds
        const quick = (s) => s.dt > 0 && s.dt <= 140, fast = st.filter(quick), span = Math.max(1, st[st.length - 1].t - st[0].t);
        f.st_time = fast.reduce((a, s) => a + s.dt, 0) / span; f.st_total = fast.length;
        let best = 0, cur = 0, rest = 0; for (const s of st) { if (quick(s)) { cur += s.dt; rest = 0; } else { rest += s.dt; if (rest > 450) cur = 0; } best = Math.max(best, cur); } f.st_long = best / 1000;
        const W = []; for (let i = 0, j = 0; i < st.length; i++) { while (st[i].t - st[j].t > 20000) j++; W.push((i - j + 1) / 20); }
        f.st_20 = q(W, 0.98); f.st_20m = q(W, 0.6); f.st_hold = f.st_20m / (f.st_20 + 0.1);
        f.st_16 = runs.filter((R) => R.length >= 16).reduce((a, R) => a + R.length, 0) / st.length; f.st_n = runs.filter((R) => R.length >= 12).length;
        return f;
    }

    function features(map, stars) {
        const run = autoRun(map), st = run.steps, out = {};
        if (st.length < 10) return null;
        // how hard each 4 seconds are: aim speed and key speed together
        const W = 4000, t0 = st[0].t, win = new Map();
        for (const s of st) { const k = Math.floor((s.t - t0) / W); if (!win.has(k)) win.set(k, []); win.get(k).push(s); }
        const hard = [...win].map(([k, L]) => ({ k, L, h: mean(L.map((s) => Math.min(60, s.v) * 0.6 + (s.dt ? 1100 / Math.max(50, s.dt) : 0))) * Math.sqrt(Math.min(L.length, 40)) })).sort((a, b) => b.h - a.h);
        const top = hard.slice(0, Math.max(2, Math.ceil(hard.length * 0.3))).flatMap((x) => x.L).sort((a, b) => a.i - b.i);
        for (const [k, v] of Object.entries(measure(run, st, map))) out['a_' + k] = v;
        for (const [k, v] of Object.entries(measure(run, top, map))) out['h_' + k] = v;
        Object.assign(out, patterns(run, map));
        const hs = hard.map((x) => x.h);
        Object.assign(out, {
            sr: stars || 0, cs: map.cs, ar: map.ar, od: map.od, len: (st[st.length - 1].t - t0) / 1000, bpm: 60000 / q(st.map((s) => s.bl), 0.5),
            spike: hs[0] / (q(hs, 0.6) + 1e-6), spike2: q(hs, 0.93) / (q(hs, 0.5) + 1e-6), even: q(hs, 0.25) / (hs[0] + 1e-6),
            spin: run.spins.length, spinShort: run.spins.filter((s) => s.d < 700).length, spinShare: run.spins.length / st.length,
            over: run.over / run.objs, reds: Math.log2(run.red.length + 1), n: Math.log2(st.length),
        });
        for (const k in out) if (!Number.isFinite(out[k])) out[k] = 0;
        return out;
    }
    root.mapAnalyze = { autoRun, features };
})(typeof window !== 'undefined' ? window : globalThis);
