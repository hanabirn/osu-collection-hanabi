/* ===== Replay player: osu!mania =====
   prepareMania(map, replay) works everything out once:
     - notes per column (column = floor(x * keys / 512); Mirror flips),
     - the key presses/releases from the replay frames (in mania a frame's
       x is the bitmask of held keys),
     - every note's judgement with osu!stable's mania hit windows (OD based;
       HR /1.4, EZ ×1.4) and its long-note rule (head + release together),
     - the scroll position over time from the map's slider velocity.
   drawMania(ctx, view, prep, t) draws one frame at song time t (ms).
   Judgements are this player's reading of the inputs: close to the game's,
   not guaranteed identical, so the replay's own counts are shown beside. */
(function () {
    const MOD = { EZ: 2, HR: 16, DT: 64, HT: 256, NC: 512, MR: 1 << 30 };
    const JUDGE = ['MAX', '300', '200', '100', '50', 'MISS'];
    const JUDGE_VALUE = { MAX: 300, 300: 300, 200: 200, 100: 100, 50: 50, MISS: 0 };
    const JUDGE_COLOR = { MAX: '#e8f6ff', 300: '#ffd166', 200: '#7ee787', 100: '#58a6ff', 50: '#b392f0', MISS: '#ff6b6b' };

    function windowsFor(od, mods) {
        const base = { MAX: 16, 300: 64 - 3 * od, 200: 97 - 3 * od, 100: 127 - 3 * od, 50: 151 - 3 * od, MISS: 188 - 3 * od };
        const k = mods & MOD.HR ? 1 / 1.4 : mods & MOD.EZ ? 1.4 : 1;
        const w = {};
        for (const [j, v] of Object.entries(base)) w[j] = v * k;
        return w;
    }

    function judgeOffset(off, w) {
        const a = Math.abs(off);
        for (const j of ['MAX', '300', '200', '100', '50']) if (a <= w[j]) return j;
        return 'MISS';
    }

    // osu!stable's long note: head offset and head+tail offsets together
    function judgeHold(head, tail, w) {
        const h = Math.abs(head), sum = h + Math.abs(tail);
        if (h <= w.MAX * 1.2 && sum <= w.MAX * 2.4) return 'MAX';
        if (h <= w[300] * 1.1 && sum <= w[300] * 2.2) return '300';
        if (h <= w[200] && sum <= w[200] * 2) return '200';
        if (h <= w[100] && sum <= w[100] * 2) return '100';
        return '50';
    }

    function prepareMania(map, replay) {
        const keys = Math.max(1, Math.min(18, Math.round(map.cs)));
        const mods = replay.mods >>> 0;
        const mirror = !!(mods & MOD.MR);
        const w = windowsFor(map.od, mods);

        // notes
        const cols = Array.from({ length: keys }, () => []);
        const notes = map.objects.map((o, i) => {
            let c = Math.max(0, Math.min(keys - 1, Math.floor((o.x * keys) / 512)));
            if (mirror) c = keys - 1 - c;
            const n = { i, col: c, time: o.time, end: o.type & 128 ? o.endTime : null, judge: null, hitAt: null, releaseAt: null };
            cols[c].push(n);
            return n;
        });

        // presses / releases per column
        const presses = Array.from({ length: keys }, () => []);
        const releases = Array.from({ length: keys }, () => []);
        let prev = 0;
        for (const f of replay.frames) {
            const now = Math.round(f.x) | 0;
            const changed = now ^ prev;
            if (changed) {
                for (let c = 0; c < keys; c++) {
                    if (!(changed & (1 << c))) continue;
                    (now & (1 << c) ? presses : releases)[c].push(f.t);
                }
            }
            prev = now;
        }

        // judgements
        for (let c = 0; c < keys; c++) {
            const ps = presses[c], rs = releases[c];
            let pi = 0;
            for (const n of cols[c]) {
                while (pi < ps.length && ps[pi] < n.time - w.MISS) pi++;
                if (pi < ps.length && ps[pi] <= n.time + w[50]) {
                    const at = ps[pi++];
                    n.hitAt = at;
                    const head = at - n.time;
                    if (n.end == null) {
                        n.judge = judgeOffset(head, w);
                    } else {
                        const rel = rs.find((r) => r > at);
                        n.releaseAt = rel == null ? n.end + w.MISS : rel;
                        // held past the end: the game settles the note once the late (50)
                        // window has passed, so a long hold isn't a very late release
                        const tail = Math.min(n.releaseAt - n.end, w[50]);
                        n.judge = judgeOffset(head, w) === 'MISS' ? 'MISS' : judgeHold(head, tail, w);
                    }
                } else {
                    n.judge = 'MISS';
                }
                // where the judgement shows: on the hit, or once the note is gone
                n.judgedAt = n.judge === 'MISS' ? n.time + w[50] : n.end != null ? Math.max(n.releaseAt, n.hitAt) : n.hitAt;
            }
        }

        // running combo / accuracy, in the order things were judged
        const events = notes.slice().sort((a, b) => a.judgedAt - b.judgedAt);
        // stable ScoreV2 judges a long note's head and tail apart (as lazer), and a MAX is worth 305 of 305
        // (osu! wiki, Accuracy); without it one judgement a note, a MAX worth 300
        const stable = !replay.lazer && !(replay.version >= 30000000);
        const v2 = stable && !!(mods & (1 << 29));
        const mid = (keys - 1) / 2;
        /* The running totals; run again (prep.retotal) once the results follow the game's own rules
           (js/event/game-judge.js align, from the player: it sets n.judge, and n.tailJudge for a long note's tail
           where the game judges it apart). Each event keeps the totals up to and including it, so a frame only
           looks them up: counts, UR (10 × the standard deviation of hit offsets in real time), misses per hand.
           Combo as osu!lazer counts it: a long note's head and tail are one each. */
        const totals = () => {
            let combo = 0, best = 0, got = 0, max = 0;
            let offN = 0, offSum = 0, offSq = 0, lMiss = 0, rMiss = 0;
            const rateNow = mods & (MOD.DT | MOD.NC) ? 1.5 : mods & MOD.HT ? 0.75 : 1;
            const counts = { MAX: 0, 300: 0, 200: 0, 100: 0, 50: 0, MISS: 0 };
            const top = v2 || replay.lazer ? 305 : 300;
            const value = { ...JUDGE_VALUE, MAX: top };
            for (const n of events) {
                const parts = n.tailJudge ? [n.judge, n.tailJudge] : [n.judge];
                for (const j of parts) {
                    counts[j]++;
                    got += value[j];
                    max += top;
                }
                if (n.tailJudge) for (const j of parts) combo = j === 'MISS' ? 0 : combo + 1;
                else combo = n.judge === 'MISS' ? 0 : combo + (n.end != null ? 2 : 1);
                best = Math.max(best, combo);
                n.bestAfter = best;
                if (n.judge === 'MISS') {
                    if (n.col < mid) lMiss++; else if (n.col > mid) rMiss++;
                } else if (n.hitAt != null) {
                    const o = (n.hitAt - n.time) / rateNow;
                    offN++; offSum += o; offSq += o * o;
                }
                n.comboAfter = combo;
                n.accAfter = max ? got / max : 1;
                n.countsAfter = { ...counts };
                n.urAfter = offN > 1 ? 10 * Math.sqrt(Math.max(0, offSq / offN - (offSum / offN) ** 2)) : 0;
                n.lMissAfter = lMiss;
                n.rMissAfter = rMiss;
            }

            // The combo on screen as the game that played it showed it. osu!stable without ScoreV2 adds
            // one for every 100 ms a long note is held and breaks on an early release (below); osu!lazer and
            // ScoreV2 (above) count the head and the tail.
            let comboAt = null, comboSteps = null;
            const steps = (ce) => {
                ce.sort((a, b) => a.t - b.t || a.hit - b.hit);
                const times = new Float64Array(ce.length), vals = new Int32Array(ce.length), bests = new Int32Array(ce.length);
                let c = 0, b = 0;
                ce.forEach((e, i) => { c = e.hit ? c + 1 : 0; b = Math.max(b, c); times[i] = e.t; vals[i] = c; bests[i] = b; });
                best = b;
                comboSteps = { times, vals };
                comboAt = (t) => {
                    let lo = 0, hi = times.length - 1, ans = -1;
                    while (lo <= hi) { const mid2 = (lo + hi) >> 1; if (times[mid2] <= t) { ans = mid2; lo = mid2 + 1; } else hi = mid2 - 1; }
                    return ans < 0 ? { combo: 0, best: 0 } : { combo: vals[ans], best: bests[ans] };
                };
            };
            if (events.some((n) => n.tailJudge)) {
                // head and tail apart (ScoreV2, lazer): each when the game judged it, the head at the press and the
                // tail at the release (one moment for both, as before, matched stable ScoreV2's max combo in 84 of
                // 200 of the owner's replays; this in 172 of 228, 2026-12-19)
                const ce = [];
                for (const n of notes) {
                    ce.push({ t: n.gAt ?? n.judgedAt, hit: n.judge !== 'MISS' });
                    if (n.tailJudge) ce.push({ t: n.gTailAt ?? n.judgedAt, hit: n.tailJudge !== 'MISS' });
                }
                steps(ce);
            } else if (stable && !v2) {
                /* stable: from the press, one more every 100 ms while the key stays down, up to the hold's end (not
                   past it); letting go before the tail's 50 window breaks it. Fitted to 246 of the owner's stable
                   replays (2026-12-19): max combo as the game's in 82 (counting from the note's time, as before: 31),
                   1.9% off on average. The press and release are the game's own when js/event/game-judge.js align
                   has set them (gPress, gRel). */
                const ce = [];
                for (const n of notes) {
                    if (n.end == null) { ce.push({ t: n.judgedAt, hit: n.judge !== 'MISS' }); continue; }
                    const press = n.gPress !== undefined ? n.gPress : n.hitAt;
                    const rel = n.gRel !== undefined ? n.gRel : n.releaseAt;
                    const at = n.gAt ?? n.judgedAt;
                    if (press == null) { ce.push({ t: at, hit: n.judge !== 'MISS' }); continue; }
                    ce.push({ t: press, hit: true });
                    const to = Math.min(rel, n.end);
                    for (let tt = press + 100; tt < to; tt += 100) ce.push({ t: tt, hit: true });
                    if (n.letGo ?? rel < n.end - w[50]) ce.push({ t: rel, hit: false });
                    if (n.judge === 'MISS') ce.push({ t: at, hit: false });
                }
                steps(ce);
            }
            // every change of the shown combo, for the counter's bounce and break (stable's own count, else lazer's)
            const comboMarks = comboSteps || { times: Float64Array.from(events, (n) => n.judgedAt), vals: Int32Array.from(events, (n) => n.comboAfter) };
            return { counts, bestCombo: best, comboAt, comboSteps, comboMarks };
        };
        const T = totals();
        const { counts, comboAt, comboSteps, comboMarks } = T;
        const best = T.bestCombo;
        const retotal = function () { Object.assign(this, totals()); };

        // scroll position from slider velocity (inherited timing points)
        // sv[i] holds from sv[i].time until sv[i+1].time; pos is the scroll
        // distance at sv[i].time. Before the first point: speed 1.
        const sv = [{ time: -100000, sv: 1 }];
        for (const tp of map.timing) {
            const v = tp.uninherited ? 1 : Math.min(10, Math.max(0.1, -100 / tp.beatLength));
            const t0 = Math.max(tp.time, -100000);
            if (sv[sv.length - 1].time === t0) sv[sv.length - 1].sv = v;
            else sv.push({ time: t0, sv: v });
        }
        sv[0].pos = 0;
        for (let i = 1; i < sv.length; i++) sv[i].pos = sv[i - 1].pos + (sv[i].time - sv[i - 1].time) * sv[i - 1].sv;

        const rate = mods & (MOD.DT | MOD.NC) ? 1.5 : mods & MOD.HT ? 0.75 : 1;
        const lastTime = notes.reduce((m, n) => Math.max(m, n.end ?? n.time), 0);
        return { retotal, v2, keys, notes, cols, presses, releases, timing: map.timing, comboSteps, comboMarks, frames: replay.frames, w, counts, bestCombo: best, comboAt, events, sv, rate, lastTime, hidden: !!(mods & 8), fadeIn: !!(mods & 1048576), flashlight: !!(mods & 1024) };
    }

    function scrollPos(prep, t) {
        const sv = prep.sv;
        let lo = 0, hi = sv.length - 1;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (sv[mid].time <= t) lo = mid; else hi = mid - 1; }
        const s = sv[lo];
        return s.pos + (t - s.time) * s.sv;
    }

    function heldAt(prep, t) {
        const f = prep.frames;
        let lo = 0, hi = f.length - 1;
        if (!f.length || f[0].t > t) return 0;
        while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (f[mid].t <= t) lo = mid; else hi = mid - 1; }
        return Math.round(f[lo].x) | 0;
    }

    /* worked out once for the skin's lights: bar lines (every measure of each red
       line, as osu! draws them), and per column the times a hit lights up
       (lightingN: a note hit, a long note's tail let go in time) and the spans a
       long note is held (lightingL) */
    function lightsFor(prep) {
        if (prep.lights) return prep.lights;
        const red = (prep.timing || []).filter((tp) => tp.uninherited && tp.beatLength > 0).sort((a, b) => a.time - b.time);
        const bars = [];
        red.forEach((tp, i) => {
            const next = red[i + 1] ? red[i + 1].time : prep.lastTime + 1;
            const step = tp.beatLength * (tp.meter || 4);
            for (let tt = tp.time, first = true; tt < next - 1 && bars.length < 20000; tt += step, first = false) {
                if (!(first && tp.omitBarline)) bars.push(tt);
            }
        });
        const flashes = Array.from({ length: prep.keys }, () => []);
        const holds = Array.from({ length: prep.keys }, () => []);
        for (const n of prep.notes) {
            if (n.judge === 'MISS' || n.hitAt == null) continue;
            if (n.end == null) { flashes[n.col].push(n.hitAt); continue; }
            const until = Math.min(n.releaseAt ?? n.end, n.end);
            holds[n.col].push([n.hitAt, until]);
            if (n.releaseAt == null || n.releaseAt >= n.end - prep.w[50]) flashes[n.col].push(until);
        }
        flashes.forEach((a) => a.sort((p, q) => p - q));
        holds.forEach((a) => a.sort((p, q) => p[0] - q[0]));
        prep.lights = { bars, flashes, holds };
        return prep.lights;
    }
    // the index of the last value <= t in a sorted array (-1 if none); key picks the value
    function lastAtOrBefore(arr, t, key = (x) => x) {
        let lo = 0, hi = arr.length - 1, ans = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (key(arr[mid]) <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
        return ans;
    }

    function lastEventBefore(prep, t) {
        const e = prep.events;
        let lo = 0, hi = e.length - 1, ans = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (e[mid].judgedAt <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
        return ans;
    }

    /* One frame at song time t (ms).
       view: { w, h, speed (scroll px per ms at 1080 px height), bg, bgDim, skin (forKeys() result | null) }
       Returns the live numbers for the page around the canvas. */
    function drawMania(ctx, view, prep, t) {
        const { w, h } = view;
        const skin = view.skin;
        ctx.save();
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        window.replayDrawBg(ctx, view, w, h, t);

        // stage geometry: the skin's (in osu!'s 480-high space) or ours
        const keys = prep.keys;
        let colW, gaps, hitY;
        if (skin) {
            const k = h / 480;
            colW = skin.columnWidth.map((x) => x * k);
            gaps = skin.columnSpacing.map((x) => x * k);
            hitY = skin.hitPosition * k;
        } else {
            const each = Math.min(h * 0.13, (w * 0.62) / keys, 120);
            colW = Array(keys).fill(each);
            gaps = Array(Math.max(1, keys - 1)).fill(0);
            hitY = h - Math.max(90, h * 0.16);
        }
        // two stages side by side (SplitStages; 10 keys and up by default), StageSeparation
        // apart (osu!'s 480-high units, as ColumnSpacing)
        const split = skin ? skin.split : !!(window.replaySkin && window.replaySkin.splitStages(keys, null));
        const half = split ? keys / 2 : keys;
        if (split) {
            gaps = Array.from({ length: keys - 1 }, (_, i) => gaps[i] || 0);
            gaps[half - 1] += (skin ? skin.stageSeparation : 40) * (h / 480);
        }
        let fieldW = colW.reduce((a, b) => a + b, 0) + gaps.slice(0, keys - 1).reduce((a, b) => a + b, 0);
        // a narrower view (side-by-side comparison) shrinks the stage to fit
        let shrink = 1;
        if (view.maxField && fieldW > view.maxField) {
            const f = view.maxField / fieldW;
            shrink = f;
            colW = colW.map((x) => x * f);
            gaps = gaps.map((x) => x * f);
            fieldW = view.maxField;
        }
        // 遊戲畫面: where the skin puts the stage (ColumnStart, in osu!'s 640 × 480
        // space with the 4:3 area centred on a wide screen), as stable does
        const placed = view.hud === 'game' && !view.maxField && skin && skin.ownColumnStart;
        const x0 = placed
            ? Math.round(Math.max(0, Math.min(w - fieldW, (w - 640 * (h / 480)) / 2 + skin.columnStart * (h / 480))))
            : Math.round((w - fieldW) / 2);
        // where the stage is (share of the width), for the custom HUD to keep its parts off it
        if (!view.maxField) prep.stageBox = { l: x0 / w, r: (x0 + fieldW) / w };
        const colX = [];
        for (let c = 0, x = x0; c < keys; c++) { colX.push(x); x += colW[c] + (gaps[c] || 0); }
        const stages = split
            ? [{ x: colX[0], w: colX[half - 1] + colW[half - 1] - colX[0] }, { x: colX[half], w: colX[keys - 1] + colW[keys - 1] - colX[half] }]
            : [{ x: x0, w: fieldW }];
        // fill a band across each stage (not the gap between them)
        const across = (y, ht) => { for (const st of stages) ctx.fillRect(st.x, y, st.w, ht); };
        // osu! scroll speed (1-40): a note takes 11485 / speed ms to fall to
        // the hit line (osu!lazer's mania time range), whatever the screen size
        const speed = hitY / (11485 / Math.max(1, view.scroll || 24));

        /* UpsideDown: 1 (the skin's [Mania] setting): the whole stage drawn mirrored, notes
           rising to keys at the top. A part the skin says not to flip (KeyFlipWhenUpsideDown /
           NoteFlipWhenUpsideDown 0) is turned back the right way up where it stands. */
        const upside = !!(skin && skin.upsideDown);
        if (upside) { ctx.save(); ctx.translate(0, h); ctx.scale(1, -1); }
        const upright = (keep, y0, y1, fn) => {
            if (!upside || !keep) { fn(); return; }
            const m = (y0 + y1) / 2;
            ctx.save(); ctx.translate(0, m); ctx.scale(1, -1); ctx.translate(0, -m); fn(); ctx.restore();
        };

        // stage
        // with a skin, each column in its [Mania] ColourN alone (default opaque black; a
        // skin with an alpha below 255 lets the background show through, as in stable)
        // (measured from the user's footage: Colour 0,0,0,230 lets about a fifth of the
        // background through, so stable's column is a little lighter than its alpha says: × 0.9)
        if (skin) {
            ctx.globalAlpha = 0.9;
            // (edges on whole pixels: half-pixel edges would leave a lighter seam between columns)
            for (let c = 0; c < keys; c++) {
                const l = Math.round(colX[c]), r = c < keys - 1 && !gaps[c] ? Math.round(colX[c + 1]) : Math.round(colX[c] + colW[c]);
                ctx.fillStyle = skin.colours[c] || '#000'; ctx.fillRect(l, 0, r - l, h);
            }
            ctx.globalAlpha = 1;
        } else {
            ctx.fillStyle = 'rgba(0,0,0,0.88)';
            across(0, h);
        }
        const drawImg = (img, x, y, wd, ht) => { if (img) ctx.drawImage(img.bmp, x, y, wd, ht); };
        const heightFor = (img, wd) => (img ? img.bmp.height * (wd / img.bmp.width) : 0);
        if (skin) {
            // as tall as the stage, width in proportion (art on the edges keeps its shape)
            for (const st of stages) {
                if (skin.stageLeft) { const sw = skin.stageLeft.bmp.width * (h / skin.stageLeft.bmp.height); drawImg(skin.stageLeft, st.x - sw, 0, sw, h); }
                if (skin.stageRight) { const sw = skin.stageRight.bmp.width * (h / skin.stageRight.bmp.height); drawImg(skin.stageRight, st.x + st.w, 0, sw, h); }
            }
        } else {
            ctx.fillStyle = 'rgba(255,255,255,0.14)';
            for (const st of stages) { ctx.fillRect(st.x - 2, 0, 2, h); ctx.fillRect(st.x + st.w, 0, 2, h); }
            for (let c = 1; c < keys; c++) { if (c === half) continue; ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(colX[c] - 0.5, 0, 1, hitY); }
        }

        // held keys: lane glow
        const held = heldAt(prep, t);
        if (!skin) {
            for (let c = 0; c < keys; c++) {
                if (!(held & (1 << c))) continue;
                const g = ctx.createLinearGradient(0, hitY - h * 0.35, 0, hitY);
                g.addColorStop(0, 'rgba(244,114,182,0)');
                g.addColorStop(1, 'rgba(244,114,182,0.28)');
                ctx.fillStyle = g;
                ctx.fillRect(colX[c], hitY - h * 0.35, colW[c], h * 0.35);
            }
        }

        const drawSkinKeys = () => {
            for (let c = 0; c < keys; c++) {
                const down = held & (1 << c);
                const img = down ? skin.keysDown[c] : skin.keys[c];
                if (!img) continue;
                const kh = heightFor(img, colW[c]);
                upright(!(down ? skin.upFlip.keyD[c] : skin.upFlip.key[c]), h - kh, h, () => drawImg(img, colX[c], h - kh, colW[c], kh));
            }
        };
        // osu!'s own sizes for skin images: 1x pixels in a 768-tall screen
        const u = (h / 768) * shrink;
        const lights = skin ? lightsFor(prep) : null;
        if (skin) {
            // column lines (ColumnLineWidth, default 2; ColourColumnLine at twice its alpha),
            // from the top down to the hit position; a column's right line from skin 2.4
            const lw = skin.columnLineWidth, lc = skin.columnLineColour;
            ctx.fillStyle = lc.rgb;
            ctx.globalAlpha = Math.min(1, lc.a * 2);
            for (let c = 0; c < keys; c++) {
                if (lw[c] > 0) ctx.fillRect(colX[c], 0, lw[c] * 0.74 * u, hitY);
                if (lw[c + 1] > 0 && (skin.version >= 2.4 || c === keys - 1 || c === half - 1)) ctx.fillRect(colX[c] + colW[c], 0, lw[c + 1] * 0.74 * u, hitY);
            }
            ctx.globalAlpha = 1;
            // a held key lights its column (mania-stage-light in ColourLightN, its foot at
            // LightPosition, as tall as the image); let go, it shrinks down and fades in 250 ms
            if (skin.stageLight.length) {
                for (let c = 0; c < keys; c++) {
                    const pi = lastAtOrBefore(prep.presses[c], t);
                    if (pi < 0) continue;
                    const pressT = prep.presses[c][pi];
                    const ri = lastAtOrBefore(prep.releases[c], t);
                    const relT = ri >= 0 && prep.releases[c][ri] >= pressT ? prep.releases[c][ri] : null;
                    const q = relT == null ? 0 : (t - relT) / 250;
                    if (q >= 1) continue;
                    const fr = skin.stageLight[Math.floor(((t - pressT) * skin.lightFps) / 1000) % skin.stageLight.length];
                    const lh = fr.bmp.height * fr.s * (h / 768) * (1 - q);
                    const foot = skin.lightPosition * (h / 480);
                    const col = skin.lightColours[c];
                    ctx.globalAlpha = col.a * (1 - q);
                    drawTinted(ctx, fr, colX[c], foot - lh, colW[c], lh, col.rgb);
                }
                ctx.globalAlpha = 1;
            }
        }
        if (skin && skin.keysUnderNotes) drawSkinKeys();

        // notes
        const now = scrollPos(prep, t);
        const yOf = (time) => hitY - (scrollPos(prep, time) - now) * speed;
        // bar lines: one a measure, BarlineHeight thick in ColourBarline, across the stage,
        // under the notes; each fades out in 150 ms once it reaches the hit position
        if (lights && lights.bars.length && skin.barlineHeight > 0) {
            const bc = skin.barlineColour, bh = skin.barlineHeight * (h / 768);
            ctx.fillStyle = bc.rgb;
            for (let i = Math.max(0, lastAtOrBefore(lights.bars, t - 150)); i < lights.bars.length; i++) {
                const bt = lights.bars[i];
                const y = yOf(bt);
                if (y < -bh) break;
                if (bt < t - 150) continue;
                ctx.globalAlpha = bc.a * (bt < t ? 1 - (t - bt) / 150 : 1);
                across(y - bh, bh);
            }
            ctx.globalAlpha = 1;
        }
        const defColor = (c) => {
            const ty = window.replaySkin ? window.replaySkin.columnType(keys, c, 0, split) : '1';
            return ty === 'S' ? '#ffd166' : ty === '1' ? '#eceaf2' : '#f472b6';
        };
        for (let c = 0; c < keys; c++) {
            const x = colX[c], cw = colW[c];
            const noteImg = skin && skin.notes[c], headImg = skin && skin.heads[c], bodyImg = skin && skin.bodies[c], tailImg = skin && skin.tails[c];
            const nhW = skin && skin.noteHeightWidth ? skin.noteHeightWidth * (h / 480) : cw;
            const nh = skin && noteImg ? noteImg.bmp.height * (nhW / noteImg.bmp.width) : Math.max(12, cw * 0.32);
            for (const n of prep.cols[c]) {
                const endT = n.end ?? n.time;
                if (endT < t - 400) continue;
                const yHead = yOf(n.time);
                if (yHead < -h) break;
                const hit = n.judge !== 'MISS' && n.hitAt != null && n.hitAt <= t;
                const missed = n.judge === 'MISS' && t > n.time + prep.w[50];
                ctx.globalAlpha = missed ? 0.35 : 1;
                if (n.end != null) {
                    const released = n.releaseAt != null && n.releaseAt <= t;
                    if (released && !missed) { ctx.globalAlpha = 1; continue; }
                    const yTail = yOf(n.end);
                    if (yTail > h + nh) { ctx.globalAlpha = 1; continue; }
                    const bottom = hit ? hitY : yHead;
                    const top = Math.max(-nh, yTail);
                    if (skin && (bodyImg || headImg)) {
                        if (bodyImg) upright(!skin.upFlip.body[c], yTail, bottom, () => drawBody(ctx, bodyImg, x, cw, yTail, bottom, skin.bodyStyle[c]));
                        if (tailImg) {
                            const th = tailImg.bmp.height * (nhW / tailImg.bmp.width);
                            if (skin.flipTail[c]) {
                                ctx.save();
                                ctx.translate(0, yTail);
                                ctx.scale(1, -1);
                                drawImg(tailImg, x, -th, cw, th);
                                ctx.restore();
                            } else {
                                drawImg(tailImg, x, yTail - th, cw, th);
                            }
                        }
                        const hh = headImg ? headImg.bmp.height * (nhW / headImg.bmp.width) : 0;
                        upright(!skin.upFlip.head[c], bottom - hh, bottom, () => drawImg(headImg, x, bottom - hh, cw, hh));
                    } else {
                        ctx.fillStyle = defColor(c);
                        ctx.globalAlpha *= 0.55;
                        ctx.fillRect(x + cw * 0.14, top, cw * 0.72, Math.max(0, bottom - top));
                        ctx.globalAlpha = missed ? 0.35 : 1;
                        roundRect(ctx, x + 2, bottom - nh, cw - 4, nh, nh * 0.35);
                    }
                } else {
                    if (hit) { ctx.globalAlpha = 1; continue; }
                    if (yHead > h + nh) { ctx.globalAlpha = 1; continue; }
                    if (skin && noteImg) upright(!skin.upFlip.note[c], yHead - nh, yHead, () => drawImg(noteImg, x, yHead - nh, cw, nh));
                    else { ctx.fillStyle = defColor(c); roundRect(ctx, x + 2, yHead - nh, cw - 4, nh, nh * 0.35); }
                }
                ctx.globalAlpha = 1;
            }
        }

        // HD: notes fade out over the lower part of the stage; FI: they fade in
        // from the middle, the top dark (as replayviewer / osu! show them)
        const shade = (y0s, y1s, fromDark) => {
            const g = ctx.createLinearGradient(0, y0s, 0, y1s);
            g.addColorStop(0, fromDark ? 'rgba(0,0,0,1)' : 'rgba(0,0,0,0)');
            g.addColorStop(1, fromDark ? 'rgba(0,0,0,0)' : 'rgba(0,0,0,1)');
            ctx.fillStyle = g;
            across(y0s, y1s - y0s);
        };
        if (prep.hidden) { shade(hitY * 0.42, hitY * 0.62, false); ctx.fillStyle = '#000'; across(hitY * 0.62, hitY * 0.38); }
        if (prep.fadeIn) { ctx.fillStyle = '#000'; across(0, hitY * 0.38); shade(hitY * 0.38, hitY * 0.58, true); }

        // judgement line / stage hint, then keys
        if (skin) {
            if (skin.stageHint) for (const st of stages) { const hh = heightFor(skin.stageHint, st.w); drawImg(skin.stageHint, st.x, hitY - hh / 2, st.w, hh); }
            // the judgement line on top of the hint (JudgementLine, on unless 0): one pixel
            // of ColourJudgementLine at 0.9
            if (skin.judgementLine) {
                const lh = Math.max(1, h / 768);
                ctx.globalAlpha = 0.9 * skin.judgementLineColour.a;
                ctx.fillStyle = skin.judgementLineColour.rgb;
                across(hitY - lh / 2, lh);
                ctx.globalAlpha = 1;
            }
            if (!skin.keysUnderNotes) drawSkinKeys();
            // over everything in the column, centred where the hit line crosses it (additive):
            // lightingL while a long note is held (fades in 80 ms, out 120 ms, loops), and
            // lightingN for each hit (in over 80 ms, out over 120 ms, frames in 170 ms)
            const glow = (fr, c, scale) => {
                const iw = fr.bmp.width * fr.s * u * scale, ih = fr.bmp.height * fr.s * u * scale;
                ctx.drawImage(fr.bmp, colX[c] + colW[c] / 2 - iw / 2, hitY - ih / 2, iw, ih);
            };
            ctx.globalCompositeOperation = 'lighter';
            for (let c = 0; c < keys; c++) {
                const L = skin.lightingL;
                if (L.length) {
                    const hs = lights.holds[c];
                    const i = lastAtOrBefore(hs, t, (x) => x[0]);
                    if (i >= 0 && t < hs[i][1] + 120) {
                        const [from, until] = hs[i];
                        ctx.globalAlpha = t < until ? Math.min(1, (t - from) / 80) : 1 - (t - until) / 120;
                        const fl = Math.max(1000 / 60, 170 / L.length);
                        glow(L[Math.floor((t - from) / fl) % L.length], c, skin.lightingLScale[c]);
                    }
                }
                const N = skin.lightingN;
                if (N.length) {
                    const fs = lights.flashes[c];
                    const i = lastAtOrBefore(fs, t);
                    const dt = i >= 0 ? t - fs[i] : Infinity;
                    if (dt < 200) {
                        ctx.globalAlpha = dt < 80 ? dt / 80 : 1 - (dt - 80) / 120;
                        const fl = Math.max(1000 / 60, 170 / N.length);
                        glow(N[Math.min(N.length - 1, Math.floor(dt / fl))], c, skin.lightingNScale[c]);
                    }
                }
            }
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
        } else {
            ctx.fillStyle = 'rgba(255,255,255,0.8)';
            across(hitY - 1, 2);
            for (let c = 0; c < keys; c++) {
                const on = held & (1 << c);
                const r = Math.min(colW[c] * 0.4, (h - hitY) * 0.38);
                ctx.beginPath();
                ctx.arc(colX[c] + colW[c] / 2, hitY + (h - hitY) / 2, r, 0, Math.PI * 2);
                ctx.lineWidth = Math.max(3, r * 0.12);
                ctx.strokeStyle = on ? '#fff' : 'rgba(255,255,255,0.4)';
                ctx.fillStyle = on ? defColor(c) : 'transparent';
                if (on) ctx.fill();
                ctx.stroke();
            }
        }

        /* the warning arrows before the map starts, as stable (measured from the user's two stable
           recordings, DEAREST DROP and Cryptarithm): one arrow pointing down, centred on each
           stage, falling like a note at the scroll speed; up to three of them, a second apart,
           the last reaching the judgement line one second before the first note (its bottom edge,
           as a note's). Only the skin's own arrow: no default stands in (the user's rule for
           extra decorations). */
        if (prep.notes.length && skin && skin.warnArrow && !skin.warnArrow.blank) {
            if (prep.firstNote === undefined) prep.firstNote = prep.notes.reduce((a, n) => Math.min(a, n.time), Infinity);
            const k = h / 480;
            const wa = skin.warnArrow;
            const aw = wa.bmp.width * wa.s * k, ah = wa.bmp.height * wa.s * k;
            for (let n = 1; n <= 3; n++) {
                const at = prep.firstNote - 1000 * n * (prep.rate || 1);
                const yb = yOf(at);
                if (yb < 0 || yb - ah > h) continue;
                for (const st of stages) ctx.drawImage(wa.bmp, st.x + st.w / 2 - aw / 2, yb - ah, aw, ah);
            }
        }

        // FL: the stage dark but for one band across its middle, narrower with combo
        if (prep.flashlight) {
            const eFl = lastEventBefore(prep, t);
            const flScale = (combo) => (combo >= 200 ? 0.75 : combo >= 100 ? 0.875 : 1);
            const band = h * 0.1 * flScale(prep.comboAt ? prep.comboAt(t).combo : eFl >= 0 ? prep.events[eFl].comboAfter || 0 : 0);
            const mid = h * 0.5, soft = band * 0.6;
            const g = ctx.createLinearGradient(0, mid - band / 2 - soft, 0, mid + band / 2 + soft);
            g.addColorStop(0, 'rgba(0,0,0,1)');
            g.addColorStop(soft / (band + soft * 2), 'rgba(0,0,0,0)');
            g.addColorStop(1 - soft / (band + soft * 2), 'rgba(0,0,0,0)');
            g.addColorStop(1, 'rgba(0,0,0,1)');
            ctx.fillStyle = '#000';
            across(0, mid - band / 2 - soft);
            across(mid + band / 2 + soft, h - (mid + band / 2 + soft));
            ctx.fillStyle = g;
            across(mid - band / 2 - soft, band + soft * 2);
        }

        if (upside) ctx.restore();

        // judgement + combo
        const ei = lastEventBefore(prep, t);
        const last = ei >= 0 ? prep.events[ei] : null;
        // the judgement and combo sit over each stage; with split stages a judgement shows
        // only on the stage it was scored on unless the skin says SeparateScore: 0
        const centres = stages.map((st) => st.x + st.w / 2);
        const judgeXs = !last ? [] : split && (!skin || skin.separateScore) ? [centres[last.col < half ? 0 : 1]] : centres;
        // (upside down: the judgement and combo mirrored with the stage, the text still upright)
        const judgeY = skin ? (upside ? h - skin.scorePosition * (h / 480) : skin.scorePosition * (h / 480)) : h * 0.42;
        /* the judgement as stable shows it (osu!lazer's LegacyManiaJudgementPiece, checked
           against stable's footage): from 0.8x it springs to full size, then shrinks to
           0.75x and is gone after a quarter second; a miss drops in from 1.6x and falls
           away over 0.8 s */
        const miss = last && last.judge === 'MISS';
        const dt = last ? t - last.judgedAt : Infinity;
        if (last && dt < (miss ? 800 : 300)) {
            let grow, a, drop = 0, rot = 0;
            if (miss) {
                grow = dt < 100 ? 1.6 - 0.6 * (dt / 100) * (dt / 100) : 1;
                // tilted at random (lazer's LegacyJudgementPieceOld, friends' stable recordings 2026-12-14): to an
                // angle within ±8.6° as it drops in, then on to twice that as it falls away
                const r0 = ((((last.judgedAt * 9301 + 49297) % 233280) / 233280) * 2 - 1) * 8.6;
                const deg = dt < 100 ? r0 * (dt / 100) : r0 * (1 + Math.pow((dt - 100) / 700, 2));
                rot = (deg * Math.PI) / 180;
                a = 1 - dt / 800;
                drop = 100 * Math.pow(dt / 800, 5) * (h / 768);
            } else {
                grow = dt < 50 ? 0.8 + 0.2 * (1 - Math.pow(1 - dt / 50, 3)) : 1 - 0.25 * Math.min(1, (dt - 50) / 250);
                a = dt < 50 ? 1 : Math.max(0, 1 - (dt - 50) / 200);
            }
            ctx.globalAlpha = a;
            const img = skin && skin.hits[last.judge];
            if (img) {
                // stable draws it at the skin's own size in its 768-tall screen space (measured from its footage)
                const iw = img.bmp.width * img.s * (h / 768) * grow, ih = img.bmp.height * img.s * (h / 768) * grow;
                for (const jx of judgeXs) {
                    if (rot) { ctx.save(); ctx.translate(jx, judgeY + drop); ctx.rotate(rot); ctx.drawImage(img.bmp, -iw / 2, -ih / 2, iw, ih); ctx.restore(); }
                    else ctx.drawImage(img.bmp, jx - iw / 2, judgeY - ih / 2 + drop, iw, ih);
                }
            } else {
                ctx.fillStyle = JUDGE_COLOR[last.judge];
                ctx.font = `800 ${Math.round(h * 0.045 * grow)}px system-ui, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                for (const jx of judgeXs) ctx.fillText(last.judge === 'MAX' ? 'MAX' : last.judge, jx, judgeY);
            }
            ctx.globalAlpha = 1;
        }
        const shownCombo = prep.comboAt ? prep.comboAt(t) : null; // stable's count, with the long notes' ticks
        const combo = shownCombo ? shownCombo.combo : last ? last.comboAfter : 0;
        /* the counter as osu!lazer's LegacyManiaComboCounter (stable's): each new hit stretches
           it 1.4x tall, back over 300 ms; on a break the lost combo bursts out in the skin's
           ColourBreak (additive, 0.8 -> 0 and 1x -> 4x over 200 ms) while the number, at half
           strength, counts down to nothing one step every 20 ms */
        let bounce = 1, roll = null;
        const cm = prep.comboMarks;
        if (cm && cm.times.length) {
            let lo = 0, hi = cm.times.length - 1, ci = -1;
            while (lo <= hi) { const mid = (lo + hi) >> 1; if (cm.times[mid] <= t) { ci = mid; lo = mid + 1; } else hi = mid - 1; }
            const prev = ci > 0 ? cm.vals[ci - 1] : 0;
            if (ci >= 0) {
                const since = t - cm.times[ci];
                if (combo > 0 && cm.vals[ci] > prev && since < 300) bounce = 1 + 0.4 * (1 - since / 300) * (1 - since / 300);
                else if (combo === 0 && prev > 0) {
                    const left = prev - Math.floor(since / 20);
                    roll = { from: prev, left, since, alpha: 1 - 0.5 * Math.min(1, since / 300) };
                }
            }
        }
        const comboText = (n, cx, a, sc, tint, add) => {
            if (!skin || !skin.comboDigits) {
                ctx.globalAlpha = a;
                ctx.fillStyle = tint || 'rgba(255,255,255,0.92)';
                ctx.font = `800 ${Math.round(h * 0.055 * sc)}px system-ui, sans-serif`;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(String(n), cx, judgeY - h * 0.075);
                ctx.globalAlpha = 1;
                return;
            }
            const k = h / 480;
            const ds = String(n).split('').map((d) => skin.comboDigits[Number(d)]);
            const cs = 0.8; // stable's size for the mania combo (measured from its footage)
            const widths = ds.map((d) => d.bmp.width * d.s * k * cs * sc.x);
            const gap = -skin.comboOverlap * k * cs * sc.x;
            const total = widths.reduce((q, b) => q + b, 0) + gap * (ds.length - 1);
            const cy = upside ? h - skin.comboPosition * k : skin.comboPosition * k;
            ctx.globalAlpha = a;
            if (add) ctx.globalCompositeOperation = 'lighter';
            let dx = cx - total / 2;
            ds.forEach((d, i) => { const dh = d.bmp.height * d.s * k * cs * sc.y; drawTinted(ctx, d, dx, cy - dh / 2, widths[i], dh, tint); dx += widths[i] + gap; });
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
        };
        if (roll) {
            const brk = (skin && skin.colourBreak) || 'rgba(255,0,0,1)';
            for (const ccx of centres) {
                if (roll.left > 0) comboText(roll.left, ccx, roll.alpha, skin && skin.comboDigits ? { x: 1, y: 1 } : 1, null, false);
                if (roll.since < 200) {
                    const g = 1 + 3 * (roll.since / 200);
                    comboText(roll.from, ccx, 0.8 * (1 - roll.since / 200), skin && skin.comboDigits ? { x: g, y: g } : g, brk, true);
                }
            }
        }
        if (combo > 0 && skin && skin.comboDigits) {
            // while a long note is held the counter takes the skin's ColourHold (osu! wiki, skin.ini [Mania])
            let holding = false;
            for (const n of prep.notes) {
                if (n.time > t) break;
                if (n.end != null && n.judge !== 'MISS' && n.hitAt != null && n.hitAt <= t && t < Math.min(n.releaseAt ?? n.end, n.end)) { holding = true; break; }
            }
            const tint = holding ? skin.colourHold : null;
            for (const ccx of centres) comboText(combo, ccx, 1, { x: 1, y: bounce }, tint, false);
        } else if (combo > 0) {
            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.font = `800 ${Math.round(h * 0.055)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (const ccx of centres) ctx.fillText(String(combo), ccx, judgeY - h * 0.075);
        }

        // the hit error bar at the bottom centre of the screen, as stable draws it
        // (js/replay/hitmeter.js): 300 (and MAX) blue, 100 (and 200) green, 50 orange
        if (window.replayHitMeter) {
            const COL = { blue: 'rgba(50,188,231,1)', green: 'rgba(87,227,19,1)', orange: 'rgba(218,174,70,1)' };
            const tone = (j2) => (j2 === 'MAX' || j2 === '300' ? COL.blue : j2 === '50' ? COL.orange : COL.green);
            if (!prep.meterHits) prep.meterHits = prep.events.filter((e) => e.judge !== 'MISS' && e.hitAt != null).sort((a, b) => a.judgedAt - b.judgedAt).map((e) => ({ t: e.judgedAt, off: e.hitAt - e.time, colour: tone(e.judge) }));
            window.replayHitMeter.queue(ctx, view, { cx: w / 2, h, t, size: view.errorScale || 1, hits: prep.meterHits,
                windows: [{ ms: prep.w[50], colour: COL.orange }, { ms: prep.w[100], colour: COL.green }, { ms: prep.w[300], colour: COL.blue }] });
        }
        ctx.restore();
        return {
            stage: { x: x0, w: fieldW },
            combo,
            best: shownCombo ? shownCombo.best : last ? last.bestAfter || 0 : 0,
            acc: last ? last.accAfter : 1,
            counts: last ? last.countsAfter : { MAX: 0, 300: 0, 200: 0, 100: 0, 50: 0, MISS: 0 },
            ur: last ? last.urAfter : 0,
            lMiss: last ? last.lMissAfter : 0,
            rMiss: last ? last.rMissAfter : 0,
        };
    }

    /* A long note's body between its tail (top, yTail) and head (bottom).
       style 0: the image stretched over the whole length.
       style 1: laid from the tail down at its own scale, repeated, cut at
                the head (osu! skin 2.5+ default; a "percy" skin puts a
                rounded cap and some empty space at the top of a very tall
                body image, so the end is round and drawn a little short).
       style 2: the same, laid from the head up. */
    function drawBody(ctx, img, x, cw, yTail, yBottom, style) {
        const top = Math.max(yTail, -10), height = yBottom - top;
        if (height <= 0) return;
        if (!style) { ctx.drawImage(img.bmp, x, top, cw, height); return; }
        const texH = img.bmp.height * (cw / img.bmp.width);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, top, cw, height);
        ctx.clip();
        if (style === 2) {
            for (let y = yBottom - texH; y + texH > top; y -= texH) ctx.drawImage(img.bmp, x, y, cw, texH);
        } else {
            let y = yTail;
            if (y < top - texH) y += Math.floor((top - y) / texH) * texH;
            for (; y < yBottom; y += texH) ctx.drawImage(img.bmp, x, y, cw, texH);
        }
        ctx.restore();
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
        else ctx.rect(x, y, w, h);
        ctx.fill();
    }

    // an image tinted with a colour (multiplied, keeping its own alpha)
    const tintCache = new Map();
    function drawTinted(ctx, img, x, y, w, h, colour) {
        if (!colour) { ctx.drawImage(img.bmp, x, y, w, h); return; }
        let byColour = tintCache.get(img.bmp);
        if (!byColour) { byColour = new Map(); tintCache.set(img.bmp, byColour); }
        let c = byColour.get(colour);
        if (!c) {
            c = document.createElement('canvas');
            c.width = img.bmp.width; c.height = img.bmp.height;
            const g = c.getContext('2d');
            g.drawImage(img.bmp, 0, 0);
            g.globalCompositeOperation = 'multiply';
            g.fillStyle = colour;
            g.fillRect(0, 0, c.width, c.height);
            g.globalCompositeOperation = 'destination-in';
            g.drawImage(img.bmp, 0, 0);
            byColour.set(colour, c);
        }
        ctx.drawImage(c, x, y, w, h);
    }

    window.replayMania = { prepareMania, drawMania, JUDGE, JUDGE_COLOR, MOD };
})();
