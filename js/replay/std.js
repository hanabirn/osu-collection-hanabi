/* ===== Replay player: osu! (standard) =====
   prepareStd(map, replay) builds what the game shows and judges the replay,
   after osu!lazer's OsuBeatmapProcessor (stacking), Slider / SliderEventGenerator
   and the stable-era rules (MIT):
   - circles, sliders (head, ticks, repeats, the legacy last tick 36 ms
     before the end, tail) and spinners; HR flips the field upside down;
   - a press (M1/M2/K1/K2) hits the earliest object still waiting, if the
     cursor is on it and it is within its windows; a later object can't be
     hit before it (note lock); too early (but within 400 ms) is a miss;
   - sliders track while a key is held and the cursor is on the ball (2.4×
     the radius once tracking); the slider's result is from how many of its
     parts were hit (all 300, half 100, any 50); missing the head, a tick or
     a repeat breaks the combo;
   - spinners count turns of the cursor around the centre while a key is held.
   drawStd(ctx, view, prep, t) draws one frame. */
(function () {
    const MOD = { EZ: 2, HD: 8, HR: 16, DT: 64, HT: 256, NC: 512, FL: 1024 };
    const JUDGE = ['300', '100', '50', 'MISS'];
    const JUDGE_COLOR = { 300: '#8bd5ff', 100: '#7ee787', 50: '#ffd166', MISS: '#ff6b6b' };
    const W = 512, H = 384;
    const range = (d, lo, mid, hi) => (d > 5 ? mid + ((hi - mid) * (d - 5)) / 5 : d < 5 ? mid - ((mid - lo) * (5 - d)) / 5 : mid);

    function difficulty(map, mods) {
        let cs = map.cs, ar = map.ar, od = map.od, hp = map.hp;
        if (mods & MOD.HR) { cs = Math.min(10, cs * 1.3); ar = Math.min(10, ar * 1.4); od = Math.min(10, od * 1.4); hp = Math.min(10, hp * 1.4); }
        if (mods & MOD.EZ) { cs *= 0.5; ar *= 0.5; od *= 0.5; hp *= 0.5; }
        return { cs, ar, od, hp };
    }
    // osu!stable compares whole ms (as in taiko): a window of 49.6 lets in 49
    const win = (x) => Math.floor(x) - 0.5;
    function windows(od) { return { 300: win(range(od, 80, 50, 20)), 100: win(range(od, 140, 100, 60)), 50: win(range(od, 200, 150, 100)), miss: 400 }; }

    function timingAt(map, time) {
        let beat = 500, inherited = null;
        for (const tp of map.timing) {
            if (tp.time > time + 1) break;
            if (tp.uninherited) { beat = tp.beatLength; inherited = null; } else inherited = tp.beatLength;
        }
        return { beat, inherited };
    }

    // osu!lazer SliderEventGenerator (as in catch.js)
    function sliderEvents(start, spanDuration, velocity, tickDistance, distance, spans) {
        const out = [];
        const length = Math.min(100000, distance);
        tickDistance = Math.min(Math.max(tickDistance, 0), length);
        const minFromEnd = velocity * 10;
        out.push({ type: 'head', time: start, progress: 0 });
        if (tickDistance !== 0) {
            for (let span = 0; span < spans; span++) {
                const spanStart = start + span * spanDuration;
                const reversed = span % 2 === 1;
                const ticks = [];
                for (let d = tickDistance; d <= length; d += tickDistance) {
                    if (d >= length - minFromEnd) break;
                    const p = d / length;
                    ticks.push({ type: 'tick', time: spanStart + (reversed ? 1 - p : p) * spanDuration, progress: p, span });
                }
                if (reversed) ticks.reverse();
                out.push(...ticks);
                if (span < spans - 1) out.push({ type: 'repeat', time: spanStart + spanDuration, progress: (span + 1) % 2, span });
            }
        }
        const totalDuration = spans * spanDuration;
        const finalSpanStart = start + (spans - 1) * spanDuration;
        const finalSpanEnd = Math.max(start + totalDuration / 2, finalSpanStart + spanDuration - 36);
        let finalProgress = (finalSpanEnd - finalSpanStart) / spanDuration;
        if (spans % 2 === 0) finalProgress = 1 - finalProgress;
        out.push({ type: 'legacylast', time: finalSpanEnd, progress: finalProgress });
        out.push({ type: 'tail', time: start + totalDuration, progress: spans % 2 });
        return out;
    }

    function convert(map, mods, diff) {
        const flip = !!(mods & MOD.HR);
        const fy = (y) => (flip ? H - y : y);
        const scale = (1 - (0.7 * (diff.cs - 5)) / 5) / 2;
        const radius = 64 * scale;
        const preempt = range(diff.ar, 1800, 1200, 450);
        const objs = [];
        let combo = -1, number = 0;
        map.objects.forEach((o, index) => {
            if (o.newCombo || combo < 0 || (o.type & 8)) { if (o.newCombo || combo < 0) { combo += 1 + (o.newCombo ? o.comboSkip : 0); number = 0; } }
            const base = { index, time: o.time, x: o.x, y: fy(o.y), combo: Math.max(0, combo), stack: 0 };
            if (o.type & 8) {
                objs.push({ ...base, kind: 'spinner', x: W / 2, y: H / 2, end: o.endTime || o.time });
                number = 0; // a spinner starts the numbers again
                return;
            }
            number++;
            base.number = number;
            if (o.type & 2) {
                const pts = o.points.map((p) => ({ x: p.x, y: fy(p.y) }));
                const path = window.replayCurves.buildSliderPath({ ...o, points: pts });
                const { beat, inherited } = timingAt(map, o.time);
                const bpmMultiplier = inherited != null && inherited < 0 ? Math.min(1000, Math.max(10, Math.fround(-inherited))) / 100 : 1;
                const velocity = (100 * map.sliderMultiplier) / (beat * bpmMultiplier);
                const tickDistance = (velocity * beat) / map.sliderTickRate * (map.version < 8 ? bpmMultiplier : 1);
                const spanDuration = path.distance / velocity;
                const spans = o.slides || 1;
                const events = sliderEvents(o.time, spanDuration, velocity, tickDistance, path.distance, spans);
                const endPos = path.positionAt(spans % 2);
                objs.push({ ...base, kind: 'slider', path, spans, spanDuration, end: o.time + spans * spanDuration, events, endX: endPos.x, endY: endPos.y });
            } else {
                objs.push({ ...base, kind: 'circle' });
            }
        });
        return { objs, radius, scale, preempt };
    }

    // osu!lazer OsuBeatmapProcessor.applyStacking (beatmap version 6+), and the old one
    function applyStacking(objs, preempt, leniency, version) {
        const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
        const endTime = (o) => (o.kind === 'circle' ? o.time : o.end);
        const endX = (o) => (o.kind === 'slider' ? o.endX : o.x), endY = (o) => (o.kind === 'slider' ? o.endY : o.y);
        const STACK = 3;
        if (version >= 6) {
            let extendedStart = 0;
            for (let i = objs.length - 1; i > 0; i--) {
                let n = i;
                let oi = objs[i];
                if (oi.stack !== 0 || oi.kind === 'spinner') continue;
                const threshold = preempt * leniency;
                if (oi.kind === 'circle') {
                    while (--n >= 0) {
                        const on = objs[n];
                        if (on.kind === 'spinner') continue;
                        if (oi.time - endTime(on) > threshold) break;
                        if (n < extendedStart) { on.stack = 0; extendedStart = n; }
                        if (on.kind === 'slider' && dist(endX(on), endY(on), oi.x, oi.y) < STACK) {
                            const offset = oi.stack - on.stack + 1;
                            for (let j = n + 1; j <= i; j++) {
                                const oj = objs[j];
                                if (dist(endX(on), endY(on), oj.x, oj.y) < STACK) oj.stack -= offset;
                            }
                            break;
                        }
                        if (dist(on.x, on.y, oi.x, oi.y) < STACK) { on.stack = oi.stack + 1; oi = on; }
                    }
                } else if (oi.kind === 'slider') {
                    while (--n >= 0) {
                        const on = objs[n];
                        if (on.kind === 'spinner') continue;
                        if (oi.time - on.time > threshold) break;
                        if (dist(endX(on), endY(on), oi.x, oi.y) < STACK) { on.stack = oi.stack + 1; oi = on; }
                    }
                }
            }
        } else {
            for (let i = 0; i < objs.length; i++) {
                const cur = objs[i];
                if (cur.stack !== 0 && cur.kind !== 'slider') continue;
                let start = endTime(cur);
                let sliderStack = 0;
                for (let j = i + 1; j < objs.length; j++) {
                    if (objs[j].time - preempt * leniency > start) break;
                    if (dist(objs[j].x, objs[j].y, cur.x, cur.y) < STACK) { cur.stack++; start = endTime(objs[j]); }
                    else if (dist(objs[j].x, objs[j].y, endX(cur), endY(cur)) < STACK) { sliderStack++; objs[j].stack -= sliderStack; start = endTime(objs[j]); }
                }
            }
        }
    }

    function prepareStd(map, replay) {
        const mods = replay.mods >>> 0;
        const diff = difficulty(map, mods);
        const { objs, radius, scale, preempt } = convert(map, mods, diff);
        const leniency = Number(map.general && map.general.StackLeniency) || 0.7;
        applyStacking(objs, preempt, leniency, map.version || 14);
        for (const o of objs) {
            const off = o.stack * scale * -6.4;
            o.sx = o.x + off; o.sy = o.y + off; // where it is drawn and hit
            o.off = off;
        }
        const w = windows(diff.od);
        const frames = replay.frames;
        // a lazer score without CL: its accuracy counts slider ticks and ends (formats.js)
        const lazerAcc = replay.lazerAcc != null;
        // the cursor between frames, and the key state of the frame before
        const posAt = (t) => {
            if (!frames.length) return { x: W / 2, y: H / 2, keys: 0 };
            if (t <= frames[0].t) return { x: frames[0].x, y: frames[0].y, keys: frames[0].keys };
            let lo = 0, hi = frames.length - 1;
            while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid - 1; }
            const a = frames[lo], b = frames[Math.min(lo + 1, frames.length - 1)];
            const k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
            return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, keys: a.keys };
        };
        // smoke: each hold of the smoke key (bit 16) and the cursor's path while it is held
        const smoke = [];
        for (let i = 0, cur = null; i < frames.length; i++) {
            const f = frames[i];
            if (f.keys & 16) {
                if (!cur) { cur = { start: f.t, end: Infinity, path: [] }; smoke.push(cur); }
                cur.path.push({ t: f.t, x: f.x, y: f.y });
            } else if (cur) { cur.end = f.t; cur = null; }
        }
        const flip = !!(mods & MOD.HR);
        const cy = (y) => (flip ? H - y : y); // replay cursor is in unflipped space? (stable records what the player saw)

        // presses: a new M1 / M2 (K1 sets M1, K2 sets M2)
        const presses = [];
        let prev = 0;
        for (const f of frames) {
            const k = f.keys & 3;
            const now = k & ~prev;
            if (now & 1) presses.push({ t: f.t, x: f.x, y: f.y });
            if (now & 2) presses.push({ t: f.t, x: f.x, y: f.y });
            prev = k;
        }

        // each key on its own, for the key overlay: K1 (4), K2 (8), M1 (1 without K1), M2 (2 without K2)
        const keyPress = { K1: [], K2: [], M1: [], M2: [] };
        // osu!lazer's replays record only a left and a right button (lazer doesn't tell keys
        // from mouse buttons): shown as K1 / K2, as most players use the keyboard
        const lazerButtons = replay.version >= 30000000 && !frames.some((f) => f.keys & 12);
        const keyDown = lazerButtons
            ? (keys) => ({ K1: !!(keys & 1), K2: !!(keys & 2), M1: false, M2: false })
            : (keys) => ({ K1: !!(keys & 4), K2: !!(keys & 8), M1: !!(keys & 1) && !(keys & 4), M2: !!(keys & 2) && !(keys & 8) });
        const keyList = lazerButtons ? ['K1', 'K2'] : ['K1', 'K2', 'M1', 'M2'];
        // Counted only from when the first object appears: the frames before it hold
        // whatever the keys did while the game loaded or the intro was skipped (a lone
        // M1, all four at once...), which made keyboard players look like mouse players.
        const countFrom = objs.length ? objs[0].time - preempt : 0;
        let was = keyDown(0);
        for (const f of frames) {
            const now = keyDown(f.keys);
            if (f.t >= countFrom) for (const key of keyList) if (now[key] && !was[key]) keyPress[key].push(f.t);
            was = now;
        }

        // 1) heads: circles and slider heads, in order, with note lock
        const heads = objs.filter((o) => o.kind !== 'spinner');
        let hi = 0;
        const missHead = (o) => { o.headResult = 'MISS'; o.headAt = o.time + w[50]; };
        // osu!lazer without Classic (CL): its own note lock (StartTimeOrderedHitPolicy). A press goes to the
        // earliest circle under the cursor; it is locked only while the circle before it is unjudged and its
        // time hasn't come; hitting it makes every unjudged circle before it a miss.
        const lazerLock = replay.version >= 30000000 && !((replay.lazer && replay.lazer.mods) || []).some((m) => m.acronym === 'CL');
        if (lazerLock) {
            const judge = (o, p) => {
                const a = Math.abs(p.t - o.time);
                o.headResult = a <= w[300] ? '300' : a <= w[100] ? '100' : a <= w[50] ? '50' : 'MISS';
                o.headAt = p.t;
                o.offset = p.t - o.time;
            };
            let lo = 0; // heads before lo are judged
            for (const p of presses) {
                while (lo < heads.length && (heads[lo].headResult || p.t - heads[lo].time > w[50])) { if (!heads[lo].headResult) missHead(heads[lo]); lo++; }
                for (let i = lo; i < heads.length && heads[i].time - p.t <= w.miss; i++) {
                    const o = heads[i];
                    if (o.headResult || p.t - o.time > w[50]) continue;
                    if (Math.hypot(p.x - o.sx, p.y - o.sy) > radius) continue;
                    const before = i > 0 ? heads[i - 1] : null;
                    if (before && !before.headResult && p.t - before.time <= w[50] && p.t < before.time) break; // locked: shakes
                    judge(o, p);
                    for (let j = lo; j < i; j++) if (!heads[j].headResult) missHead(heads[j]);
                    break;
                }
            }
            hi = heads.length;
            for (const o of heads) if (!o.headResult) missHead(o);
        }
        for (const p of lazerLock ? [] : presses) {
            while (hi < heads.length && p.t - heads[hi].time > w[50]) { missHead(heads[hi]); hi++; }
            if (hi >= heads.length) break;
            const o = heads[hi];
            const off = p.t - o.time;
            if (off < -w.miss) continue; // too early to count
            // note lock as osu!lazer's Classic writes stable's (LegacyHitPolicy): while the slider before it is still
            // running and ends before this circle (by over 3 ms), a press on the circle does nothing. 300 of the owner's
            // stable replays (2026-12-19): counts as the game's 121 -> 164, max combo 240 -> 283
            { const pv = heads[hi - 1]; if (pv && pv.kind === 'slider' && p.t < pv.end && pv.end + 3 < o.time) continue; }
            if (Math.hypot(p.x - o.sx, p.y - o.sy) > radius) continue; // not on it (and later ones are locked)
            const a = Math.abs(off);
            o.headResult = a <= w[300] ? '300' : a <= w[100] ? '100' : a <= w[50] ? '50' : 'MISS';
            o.headAt = p.t;
            o.offset = off;
            hi++;
        }
        for (; hi < heads.length; hi++) if (!heads[hi].headResult) missHead(heads[hi]);

        // 2) sliders: tracking frame by frame over each slider
        const lazer = replay.version >= 30000000;
        for (const s of objs) {
            if (s.kind !== 'slider') continue;
            const ballAt = (t) => {
                const local = Math.max(0, Math.min(s.spans, (t - s.time) / s.spanDuration));
                const span = Math.min(s.spans - 1, Math.floor(local));
                let p = local - span;
                if (span % 2 === 1) p = 1 - p;
                const pos = s.path.positionAt(p);
                return { x: pos.x + s.off, y: pos.y + s.off };
            };
            s.ballAt = ballAt;
            // frames in the slider (and the one just before)
            let lo = 0, hi2 = frames.length - 1;
            while (lo < hi2) { const mid = (lo + hi2 + 1) >> 1; if (frames[mid].t <= s.time) lo = mid; else hi2 = mid - 1; }
            let tracking = false;
            const track = []; // [{t, on}]
            const headHitAt = lazer && s.headResult && s.headResult !== 'MISS' ? s.headAt : null;
            /* osu!lazer (SliderInputManager, DrawableSlider; checked in its source 2026-12-19). The ticks, repeats and
               end wait for the head to be judged (a missed head: when its 50 window has passed): one that came before
               is judged then, by the tracking at that moment. When the head is hit with the cursor in the expanded
               follow area, the parts already due are hit if all lie in that area (else missed), and tracking starts
               if they did or the cursor is on the ball (PostProcessHeadJudgement). */
            const headJudgedAt = lazer ? s.headAt : s.time;
            const postHit = new Map(); // part event -> hit, from the head hit
            const posOf = (e) => (e.type === 'legacylast' ? ballAt(s.end) : ballAt(e.time));
            const until = Math.max(s.end, lazer ? headJudgedAt : s.end) + 20;
            for (let i = lo; i < frames.length && frames[i].t <= until; i++) {
                const f = frames[i];
                const t = Math.max(f.t, s.time);
                const b = ballAt(Math.min(t, s.end));
                const held = (f.keys & 3) !== 0;
                if (f.t === headHitAt) {
                    // LuigiChan710's lazer DT replay (2026-12-18) and saki san's lazer CL replay (2026-12-19)
                    if (Math.hypot(f.x - b.x, f.y - b.y) <= radius * 2.4) {
                        const due = s.events.filter((e) => e.type !== 'head' && e.type !== 'tail' && (e.type === 'legacylast' ? s.end : e.time) <= f.t);
                        let allIn = true;
                        for (const e of due) { const q = posOf(e); if (Math.hypot(f.x - q.x, f.y - q.y) > radius * 2.4) { allIn = false; break; } }
                        for (const e of due) postHit.set(e, allIn);
                        tracking = held && (allIn || Math.hypot(f.x - b.x, f.y - b.y) <= radius);
                    } else tracking = held && Math.hypot(f.x - b.x, f.y - b.y) <= radius;
                    track.push({ t: f.t, on: tracking });
                    continue;
                }
                const reach = tracking ? radius * 2.4 : radius;
                tracking = held && Math.hypot(f.x - b.x, f.y - b.y) <= reach && f.t >= s.time - 0.5;
                track.push({ t: f.t, on: tracking });
            }
            const trackingAt = (t) => { let on = false; for (const e of track) { if (e.t > t) break; on = e.on; } return on; };
            s.track = track;
            let got = s.headResult !== 'MISS' ? 1 : 0, total = 1;
            s.parts = [{ type: 'head', time: s.time, hit: got === 1, at: s.headAt }];
            for (const e of s.events) {
                if (e.type === 'head' || e.type === 'tail') continue;
                let hit;
                if (!lazer) hit = trackingAt(e.time); // stable: at that one moment (the end: the legacy last tick)
                else if (postHit.has(e)) hit = postHit.get(e);
                else if (e.type === 'legacylast') {
                    // the end (DrawableSliderTail): hit if tracked at any time from 36 ms before the slider's end to
                    // its end, once the head is judged; if that comes later, by the tracking then
                    const from = Math.max(e.time, headJudgedAt);
                    hit = from > s.end ? trackingAt(from) : trackingAt(from) || track.some((x) => x.on && x.t >= from && x.t <= s.end);
                } else hit = trackingAt(Math.max(e.time, headJudgedAt));
                total++; if (hit) got++;
                s.parts.push({ type: e.type, time: e.time, hit, progress: e.progress });
            }
            s.result = got === total ? '300' : got * 2 >= total ? '100' : got > 0 ? '50' : 'MISS';
        }

        // 3) spinners: turns of the cursor while a key is held
        for (const sp of objs) {
            if (sp.kind !== 'spinner') continue;
            const dur = sp.end - sp.time;
            sp.required = Math.max(0, Math.trunc((dur / 1000) * range(diff.od, 1.5, 2.5, 3.75)));
            let total = 0, last = null;
            sp.turns = []; // [{t, total}] for drawing
            for (const f of frames) {
                if (f.t < sp.time) continue;
                if (f.t > sp.end) break;
                const ang = Math.atan2(f.y - H / 2, f.x - W / 2);
                if (last && (f.keys & 3)) {
                    let d = ang - last.ang;
                    while (d > Math.PI) d -= 2 * Math.PI;
                    while (d < -Math.PI) d += 2 * Math.PI;
                    const cap = 0.05 * Math.max(1, f.t - last.t); // stable's top speed (~477 rpm)
                    total += Math.max(-cap, Math.min(cap, d));
                }
                last = { ang, t: f.t };
                sp.turns.push({ t: f.t, total });
            }
            const spins = Math.abs(total) / (2 * Math.PI);
            const prog = sp.required ? spins / sp.required : 1;
            sp.spins = spins;
            sp.result = prog >= 1 ? '300' : prog > 0.9 ? '100' : prog > 0.75 ? '50' : 'MISS';
        }

        // 4) judgement events in time order, with combo, accuracy, UR
        const events = [];
        for (const o of objs) {
            if (o.kind === 'circle') events.push({ o, jt: o.headAt, result: o.headResult, combo: o.headResult !== 'MISS' ? 1 : 'break', count: true });
            else if (o.kind === 'slider') {
                for (const p of o.parts) {
                    if (p.type === 'head') events.push({ o, jt: p.hit ? p.at : o.time + w[50], combo: p.hit ? 1 : 'break' });
                    else if (p.type === 'legacylast') events.push({ o, jt: p.time, combo: p.hit ? 1 : 0, part: 'end', hit: p.hit });
                    else events.push({ o, jt: p.time, combo: p.hit ? 1 : 'break', part: 'tick', pt: p.type, hit: p.hit });
                }
                // lazer (no CL) judges a slider by its head's timing; stable by all its parts
                events.push({ o, jt: o.end, result: lazerAcc ? o.headResult : o.result, combo: 0, count: true });
            } else events.push({ o, jt: o.end, result: o.result, combo: o.result !== 'MISS' ? 1 : 0, count: true });
        }
        events.sort((a, b) => a.jt - b.jt);
        const rate = mods & (MOD.DT | MOD.NC) ? 1.5 : mods & MOD.HT ? 0.75 : 1;
        // the running totals after each event; run again (prep.retotal) once the results follow the game's
        // own rules (js/event/game-judge.js align, from the player)
        const totals = () => {
        const counts = { 300: 0, 100: 0, 50: 0, MISS: 0 };
        let combo = 0, best = 0, offN = 0, offSum = 0, offSq = 0;
        let lzGot = 0, lzMax = 0; // lazer accuracy: objects, slider ticks (30) and ends (150)
        let ltHit = 0, seHit = 0; // slider ticks / repeats hit, slider ends hit (lazer pp)
        for (const e of events) {
            if (e.combo === 'break') combo = 0; else combo += e.combo;
            if (e.count) {
                counts[e.result]++;
                if (e.result === 'MISS' && e.o.kind === 'circle') combo = 0;
                if (e.o.kind !== 'spinner' && e.o.headResult && e.o.headResult !== 'MISS' && e.o.offset != null) {
                    const off = e.o.offset / rate;
                    offN++; offSum += off; offSq += off * off;
                }
            }
            best = Math.max(best, combo);
            e.bestAfter = best;
            const n = counts[300] + counts[100] + counts[50] + counts.MISS;
            e.comboAfter = combo;
            if (lazerAcc) {
                if (e.count) { lzMax += 300; lzGot += { 300: 300, 100: 100, 50: 50 }[e.result] || 0; }
                else if (e.part === 'tick') { lzMax += 30; if (e.hit) { lzGot += 30; ltHit++; } }
                else if (e.part === 'end') { lzMax += 150; if (e.hit) { lzGot += 150; seHit++; } }
                e.ltAfter = ltHit; e.seAfter = seHit;
                e.accAfter = lzMax ? lzGot / lzMax : 1;
            } else e.accAfter = n ? (300 * counts[300] + 100 * counts[100] + 50 * counts[50]) / (300 * n) : 1;
            e.countsAfter = { ...counts };
            e.urAfter = offN > 1 ? 10 * Math.sqrt(Math.max(0, offSq / offN - (offSum / offN) ** 2)) : 0;
        }
        return { counts, best };
        };
        const { counts, best } = totals();

        // hits with their timing, for the error bar
        const hitOffsets = heads.filter((o) => o.headResult && o.headResult !== 'MISS' && o.offset != null).map((o) => ({ t: o.headAt, off: o.offset, r: o.headResult })).sort((a, b) => a.t - b.t);
        const last = objs[objs.length - 1];
        const lastTime = last ? (last.kind === 'circle' ? last.time : last.end) : 0;
        const kiai = map.timing.map((tp) => ({ time: tp.time, kiai: !!tp.kiai }));
        /* when stable's cursor spews star2 (osu!lazer's LegacyCursorParticles, which redoes
           it): in breaks (650 ms or longer), and in kiai while a kiai slider is tracked or
           a kiai spinner is held. [{ from, to }] each, in time order. */
        const kiaiAt = (t) => { let on = false; for (const tp of kiai) { if (tp.time > t) break; on = tp.kiai; } return on; };
        const sparkKiai = [];
        for (const o of objs) {
            if (!kiaiAt(o.time)) continue;
            if (o.kind === 'slider') {
                let from = null;
                for (const e of o.track) {
                    const tt = Math.min(Math.max(e.t, o.time), o.end);
                    if (e.on && from == null) from = tt;
                    else if (!e.on && from != null) { sparkKiai.push({ from, to: tt }); from = null; }
                }
                if (from != null) sparkKiai.push({ from, to: o.end });
            } else if (o.kind === 'spinner') {
                let from = null;
                for (const f of frames) {
                    if (f.t < o.time) continue;
                    if (f.t > o.end) break;
                    const held = (f.keys & 3) !== 0;
                    if (held && from == null) from = f.t;
                    else if (!held && from != null) { sparkKiai.push({ from, to: f.t }); from = null; }
                }
                if (from != null) sparkKiai.push({ from, to: o.end });
            }
        }
        sparkKiai.sort((a, b) => a.from - b.from);
        const sparkBreaks = (map.breaks || []).filter((b) => b.end - b.start >= 650).map((b) => ({ from: b.start, to: b.end }));
        /* stable's score multiplier (score v1): difficulty points from HP, CS, OD and the note density
           over the drain time (osu!lazer's LegacyScoreSimulator), times the mods' multipliers */
        let scoreMult = 1;
        if (objs.length) {
            const brk = (map.breaks || []).reduce((a, b) => a + (b.end - b.start), 0);
            const drain = Math.round((objs[objs.length - 1].time - objs[0].time - brk) / 1000);
            const dens = drain > 0 ? Math.min(16, Math.max(0, (objs.length / drain) * 8)) : 16;
            const peppy = Math.round(((map.hp || 0) + (map.od || 0) + (map.cs || 0) + dens) / 38 * 5);
            let modMult = 1;
            if (mods & MOD.HD) modMult *= 1.06;
            if (mods & MOD.HR) modMult *= 1.06;
            if (mods & (MOD.DT | MOD.NC)) modMult *= 1.12;
            if (mods & MOD.FL) modMult *= 1.12;
            if (mods & MOD.EZ) modMult *= 0.5;
            if (mods & 1) modMult *= 0.5; // NF
            if (mods & MOD.HT) modMult *= 0.3;
            if (mods & 4096) modMult *= 0.9; // SO
            scoreMult = peppy * modMult;
        }
        // the map's own combo colours come first, as in osu! (unless the visitor ticks 忽略譜面皮膚,
        // stable's "Ignore all beatmap skins")
        const mapColours = (map.colours || []).filter((c) => c.length >= 3 && c.every(Number.isFinite)).map((c) => `rgba(${c[0]},${c[1]},${c[2]},1)`);
        const retotal = function () { const r = totals(); this.counts = r.counts; this.bestCombo = r.best; };
        return { mode: 0, retotal, mapColours, scoreMult, keyPress, keyDown, keyList, hitOffsets, objs, notes: objs, events, counts, bestCombo: best, posAt, presses, smoke, radius, scale, preempt, fadeIn: 400 * Math.min(1, preempt / 450), windows: w, diff, rate, lastTime, kiai, kiaiAt, sparkKiai, sparkBreaks, hidden: !!(mods & MOD.HD), flashlight: !!(mods & MOD.FL), flip, cy };
    }


    const FADE_OUT = 240; // a hit circle's burst / a slider's fade after its end
    // stable's spinner bonus (1000 a spin) starts at the required spins + 3 (the user's footage:
    // Souzetsu Gekkou, 11 required, 19.7 spun, 6000 shown)
    const SPIN_BONUS_GAP = 3;
    const tintCache = new WeakMap();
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
    function eventBefore(list, t) {
        let lo = 0, hi = list.length - 1, ans = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].jt <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
        return ans;
    }

    /* a slider's body, drawn once per size into its own canvas, shaded as osu!stable
       does (its MmSliderRenderer, as osu!lazer's LegacySliderBody copies it), from the
       edge (p = 0) to the middle (p = 1): a soft shadow to 0.078 (the 59/64 of a
       skin's circle), the border (SliderBorder) to 0.1875, then the track running from
       its colour a little darker to a lighter one in the middle, at 70% opacity so the
       background shows through. The track's colour is SliderTrackOverride, else the
       combo colour. Each band first clears what is under it, so the path's own
       overlaps never add up. */
    const bodyCache = new WeakMap();
    const rgbaOf = (str) => { const m = /rgba?\(([^)]+)\)/.exec(str || ''); const v = m ? m[1].split(',').map(Number) : [255, 255, 255, 1]; return [v[0], v[1], v[2], v[3] == null ? 1 : v[3]]; };
    const mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);
    const css = (v) => `rgba(${Math.round(v[0])},${Math.round(v[1])},${Math.round(v[2])},${Math.max(0, Math.min(1, v[3])).toFixed(3)})`;
    function sliderBody(s, k, r, skin, colour) {
        const key = `${k.toFixed(3)}|${colour}|${skin.sliderTrack || ''}|${skin.sliderBorder || ''}`;
        const hit = bodyCache.get(s);
        if (hit && hit.key === key) return hit;
        const pts = s.path.path.map((p) => ({ x: (p.x + s.off) * k, y: (p.y + s.off) * k }));
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of pts) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
        const R = r * k, pad = R + 4;
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(x1 - x0 + pad * 2));
        c.height = Math.max(1, Math.ceil(y1 - y0 + pad * 2));
        const g = c.getContext('2d');
        g.translate(pad - x0, pad - y0);
        g.lineCap = 'round'; g.lineJoin = 'round';
        const stroke = (width) => {
            g.beginPath();
            pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
            if (pts.length === 1) g.lineTo(pts[0].x + 0.01, pts[0].y);
            g.lineWidth = Math.max(0.5, width); g.stroke();
        };
        // the band from p outwards is `col`: clear it, then paint it
        const band = (p, col) => {
            const width = R * 2 * (1 - p);
            g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; stroke(width);
            g.globalCompositeOperation = 'source-over'; g.strokeStyle = css(col); stroke(width);
        };
        const SHADOW = 1 - 59 / 64, BORDER = 0.1875;
        const acc = rgbaOf(skin.sliderTrack || colour);
        const outer = [acc[0] / 1.1, acc[1] / 1.1, acc[2] / 1.1, 0.7];
        const inner = [Math.min(255, acc[0] * 1.125 + 63.75), Math.min(255, acc[1] * 1.125 + 63.75), Math.min(255, acc[2] * 1.125 + 63.75), 0.7];
        const shadow = [0, 0, 0, 0.25];
        for (let i = 0; i < 4; i++) band(SHADOW * (i / 4), mix([0, 0, 0, 0], shadow, (i + 0.5) / 4));
        band(SHADOW, rgbaOf(skin.sliderBorder || 'rgba(255,255,255,1)'));
        const STEPS = Math.max(8, Math.min(40, Math.round(R / 1.5)));
        for (let i = 0; i < STEPS; i++) band(BORDER + (1 - BORDER) * (i / STEPS), mix(outer, inner, (i + 0.5) / STEPS));
        g.globalCompositeOperation = 'source-over';
        const out = { key, c, x: x0 - pad, y: y0 - pad };
        bodyCache.set(s, out);
        return out;
    }

    /* One frame at song time t, as osu! draws it (checked against
       replayviewer.com): the 512×384 field in the middle of the view,
       circles with their numbers and approach circles, sliders with ball,
       follow circle, ticks and reverse arrows, spinners, judgements, the
       cursor and its trail, the combo at the bottom left.
       view: { w, h, bg, bgDim, skin (standard skin config) } */
    /* star2 spewed from the cursor, as osu!lazer's LegacyCursorParticles redoes stable's:
       20 a second in breaks (sideways while M1 / M2 is held: left, right or every way),
       60 a second in kiai while a kiai slider is tracked or a kiai spinner held. Each lives
       0.3 to 1 s, falls (gravity 240), turns, grows or shrinks to up to 2x, fades out, in
       StarBreakAdditive, added. Only the skin's own star2. Each spawn is a fixed slot in
       time with its own seeded randomness, so seeking shows the same stars. */
    function rand(seed) {
        let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
        x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
        return (x >>> 0) / 4294967296;
    }
    function inSpans(spans, t) {
        let lo = 0, hi = spans.length - 1;
        while (lo <= hi) { const m = (lo + hi) >> 1; if (spans[m].from <= t) lo = m + 1; else hi = m - 1; }
        for (let i = hi; i >= 0 && i > hi - 4; i--) if (t >= spans[i].from && t < spans[i].to) return true;
        return false;
    }
    function drawSparks(ctx, prep, t, skin, k, X, Y) {
        const star = skin.star2;
        if (!star || !prep.sparkKiai) return;
        const tint = `rgb(${(skin.starBreak || [255, 182, 193]).join(',')})`;
        const base = (star.bmp.width * star.s) / 1.6 * k;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const [rate, spans, id, sideways] of [[20, prep.sparkBreaks, 1, true], [60, prep.sparkKiai, 2, false]]) {
            if (!spans.length) continue;
            const step = 1000 / rate;
            for (let n = Math.floor((t - 1000) / step) + 1; n <= Math.floor(t / step); n++) {
                const ts = n * step;
                if (!inSpans(spans, ts)) continue;
                const r = (j) => rand(n * 8 + j + id * 0x1000000);
                const dur = 300 + 700 * r(0);
                const age = t - ts;
                if (age < 0 || age >= dur) continue;
                const p = prep.posAt(ts), q = prep.posAt(ts - 15);
                let vx = 0, vy = 0;
                if (sideways) {
                    const left = (p.keys & 1) !== 0, right = (p.keys & 2) !== 0;
                    if (left && right) { vx = -460 + 920 * r(1); vy = -160 + 320 * r(2); }
                    else if (left) { vx = -460 * r(1); vy = -40 + 80 * r(2); }
                    else if (right) { vx = 460 * r(1); vy = -40 + 80 * r(2); }
                }
                vx += ((p.x - q.x) / 15) * 40; vy += ((p.y - q.y) / 15) * 40;
                const prog = Math.min(1, age / dur);
                const gy = 240 * (dur / 1000) * prog;
                const x = p.x + (vx * age) / 1000, y = p.y + ((vy + gy) * age) / 1000;
                const scale = 1 + (2 * r(3) - 1) * prog;
                const ang = (-2 + 4 * r(4)) + ((-2 + 4 * r(5)) - (-2 + 4 * r(4))) * prog;
                const d = base * scale;
                if (d <= 0) continue;
                ctx.globalAlpha = 1 - prog;
                ctx.setTransform(1, 0, 0, 1, X(x), Y(y));
                ctx.rotate(ang);
                const dh = d * (star.bmp.height / star.bmp.width);
                drawTinted(ctx, star, -d / 2, -dh / 2, d, dh, tint);
            }
        }
        ctx.restore();
    }

    function drawStd(ctx, view, prep, t) {
        const { w, h } = view;
        const skin = view.skin || prep.defaultSkin || { img: {}, combo: ['rgba(255,192,0,1)'], sliderBorder: 'rgba(255,255,255,1)', sliderb: [] };
        const I = skin.img || {};
        ctx.save();
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        if (view.parallax) { const p = prep.posAt(t); view.par = p ? { x: Math.max(-1, Math.min(1, p.x / 256 - 1)), y: Math.max(-1, Math.min(1, (prep.cy ? prep.cy(p.y) : p.y) / 192 - 1)) } : null; }
        window.replayDrawBg(ctx, view, w, h, t);
        // view.fieldW: the share of the width the field may take (narrower in a half screen,
        // where objects at the edge would otherwise be cut off)
        const k = Math.min((h * 0.8) / H, (w * (view.fieldW || 0.92)) / W);
        // stable's field sits 8 osu pixels below the middle (osu!lazer's
        // OsuPlayfieldAdjustmentContainer, "PlayfieldShift"; the user's footage: the spinner's
        // middle at 248 of 480)
        const ox = (w - W * k) / 2, oy = (h - H * k) / 2 + 8 * k;
        const X = (x) => ox + x * k, Y = (y) => oy + y * k;
        const r = prep.radius, R = r * k;
        const u = h / 768; // skin pixels (judgements, cursor) scale with the screen
        const palette = !view.ignoreMapSkin && prep.mapColours && prep.mapColours.length ? prep.mapColours : skin.combo;
        const colourOf = (o) => palette[o.combo % palette.length];
        const { preempt, fadeIn } = prep;
        const hd = prep.hidden;

        // a circle (or slider head) with its number
        function circle(o, x, y, alpha, scale, start) {
            const base = I[start ? 'sliderstartcircle' : 'hitcircle'] || I.hitcircle;
            const over = I[start ? 'sliderstartcircleoverlay' : 'hitcircleoverlay'] || I.hitcircleoverlay;
            const d = R * 2 * scale * (base ? (base.bmp.width * base.s) / 128 : 1);
            ctx.globalAlpha = alpha;
            if (base) drawTinted(ctx, base, x - d / 2, y - d / 2, d, d, colourOf(o));
            else { ctx.beginPath(); ctx.arc(x, y, R * scale, 0, Math.PI * 2); ctx.fillStyle = colourOf(o); ctx.fill(); }
            const number = () => {
                if (!o.number || scale > 1.01) return;
                if (skin.digits) {
                    // osu!: digits at 0.8× the circle's scale, each next one overlapping by HitCircleOverlap
                    const kk = (R / 64) * 0.8;
                    const ds = String(o.number).split('').map((c) => skin.digits[Number(c)]);
                    const widths = ds.map((g) => g.bmp.width * g.s * kk);
                    const step = (i) => widths[i] - (skin.overlap || 0) * kk;
                    const total = widths.reduce((s2, wd, i) => s2 + (i < widths.length - 1 ? step(i) : wd), 0);
                    let dx = x - total / 2;
                    ds.forEach((g, i) => { const dh = g.bmp.height * g.s * kk; ctx.drawImage(g.bmp, dx, y - dh / 2, widths[i], dh); dx += step(i); });
                } else {
                    ctx.fillStyle = '#fff';
                    ctx.font = `700 ${Math.round(R * 0.8)}px system-ui, sans-serif`;
                    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillText(String(o.number), x, y);
                }
            };
            if (!skin.overlayAbove) number();
            if (over) { const od = R * 2 * scale * ((over.bmp.width * over.s) / 128); ctx.drawImage(over.bmp, x - od / 2, y - od / 2, od, od); }
            if (skin.overlayAbove) number();
            ctx.globalAlpha = 1;
        }
        function approach(o, x, y, alpha) {
            const p = (o.time - t) / preempt;
            if (p < 0 || p > 1) return;
            if (hd && o !== prep.objs[0]) return;
            const sc = 1 + 3 * p;
            const a = I.approachcircle;
            const d = R * 2 * sc * (a ? (a.bmp.width * a.s) / 128 : 1);
            ctx.globalAlpha = alpha * 0.9;
            if (a) drawTinted(ctx, a, x - d / 2, y - d / 2, d, d, colourOf(o));
            else { ctx.beginPath(); ctx.arc(x, y, R * sc, 0, Math.PI * 2); ctx.lineWidth = Math.max(2, R * 0.08); ctx.strokeStyle = colourOf(o); ctx.stroke(); }
            ctx.globalAlpha = 1;
        }
        // how visible an object is before its time (fade-in, or HD's in-and-out)
        const appear = (o) => {
            const since = t - (o.time - preempt);
            if (since < 0) return 0;
            if (hd) {
                const inD = preempt * 0.4;
                if (since < inD) return since / inD;
                return Math.max(0, 1 - (since - inD) / (preempt * 0.3));
            }
            return Math.min(1, since / fadeIn);
        };

        /* follow points between objects of one combo, as osu! places them (osu!lazer's
           FollowPointConnection, after stable): one every 32 px from 48 px on, each
           appearing 800 ms before the line reaches it, sliding the last tenth of the
           way in and shrinking from 1.5x over the object's fade-in time, gone once
           the line has passed it. A skin's animated follow point (followpoint-0, -1,
           ...) plays from when its point appears: some skins draw the line only in
           the later frames. */
        const fp = I.followpoint;
        const fpAnim = skin.followAnim;
        const fpFadeIn = 400 * Math.min(1, preempt / 450);
        const fpu = (r / 64) * k; // sized with the circles (the object's scale), as osu!
        for (let i = 0; i < prep.objs.length - 1; i++) {
            const a = prep.objs[i], b = prep.objs[i + 1];
            if (b.time - preempt - 800 > t) break;
            if (b.kind === 'spinner' || a.kind === 'spinner' || b.combo !== a.combo) continue;
            const aEnd = a.kind === 'slider' ? a.end : a.time;
            if (t > b.time + fpFadeIn) continue;
            const ax = a.kind === 'slider' ? a.endX + a.off : a.sx, ay = a.kind === 'slider' ? a.endY + a.off : a.sy;
            const dx = b.sx - ax, dy = b.sy - ay, dist = Math.hypot(dx, dy);
            const ang = Math.atan2(dy, dx);
            for (let d = 48; d < dist - 32; d += 32) {
                const f = d / dist;
                const outAt = aEnd + (b.time - aEnd) * f;
                const inAt = outAt - 800;
                if (t < inAt || t > outAt + fpFadeIn) continue;
                const p = Math.min(1, (t - inAt) / fpFadeIn), ease = 1 - (1 - p) * (1 - p);
                const al = p * (t > outAt ? Math.max(0, 1 - (t - outAt) / fpFadeIn) : 1);
                const ff = f - 0.1 * (1 - ease);
                const px = X(ax + dx * ff), py = Y(ay + dy * ff);
                const img = fpAnim ? fpAnim.frames[Math.floor(((t - inAt) / 1000) * fpAnim.fps) % fpAnim.frames.length] : fp;
                const sc = 1.5 - 0.5 * ease;
                ctx.globalAlpha = al;
                if (img) { const fw = img.bmp.width * img.s * fpu * sc, fh = img.bmp.height * img.s * fpu * sc; ctx.save(); ctx.translate(px, py); ctx.rotate(ang); ctx.drawImage(img.bmp, -fw / 2, -fh / 2, fw, fh); ctx.restore(); }
                else { ctx.fillStyle = '#fff'; ctx.fillRect(px - 2, py - 1, 4, 2); }
            }
        }
        ctx.globalAlpha = 1;

        // objects, later ones underneath
        for (let i = prep.objs.length - 1; i >= 0; i--) {
            const o = prep.objs[i];
            if (o.time - preempt > t) continue;
            const end = o.kind === 'circle' ? o.time : o.end;
            if (t > end + FADE_OUT + 400) continue;
            const x = X(o.sx), y = Y(o.sy);
            if (o.kind === 'circle') {
                const a = appear(o);
                if (o.headAt != null && t >= o.headAt) {
                    const p = (t - o.headAt) / FADE_OUT;
                    if (p >= 1) continue;
                    if (o.headResult === 'MISS') circle(o, x, y, (hd ? 0 : 1) * (1 - p), 1);
                    else if (!hd) circle(o, x, y, 1 - p, 1 + 0.4 * p);
                    continue;
                }
                circle(o, x, y, a, 1);
                approach(o, x, y, hd ? appear(o) : Math.min(1, (t - (o.time - preempt)) / fadeIn));
            } else if (o.kind === 'slider') {
                const col = colourOf(o);
                const since = t - (o.time - preempt);
                let bodyA = Math.min(1, since / fadeIn);
                if (hd) bodyA = t < o.time ? Math.min(1, since / (preempt * 0.4)) * 1 : Math.max(0, 1 - (t - o.time) / Math.max(1, o.end - o.time));
                if (t > o.end) bodyA *= Math.max(0, 1 - (t - o.end) / FADE_OUT);
                if (bodyA > 0) {
                    const body = sliderBody(o, k, r, skin, col);
                    ctx.globalAlpha = bodyA; // the track carries its own 70%
                    ctx.drawImage(body.c, ox + body.x, oy + body.y);
                    ctx.globalAlpha = 1;
                }
                const active = t >= o.time && t <= o.end;
                const local = Math.max(0, Math.min(o.spans, (t - o.time) / o.spanDuration));
                const span = Math.min(o.spans - 1, Math.floor(local));
                // ticks still to come in this span
                const tp = I.sliderscorepoint;
                if (bodyA > 0 && t <= o.end) {
                    for (const e of o.events) {
                        if (e.type !== 'tick' || e.time <= t) continue;
                        if (t >= o.time ? e.span !== span : e.span !== 0) continue;
                        const pos = o.path.positionAt(e.progress);
                        const px = X(pos.x + o.off), py = Y(pos.y + o.off);
                        ctx.globalAlpha = bodyA;
                        if (tp) { const tw = tp.bmp.width * tp.s * (R / 64), th = tp.bmp.height * tp.s * (R / 64); ctx.drawImage(tp.bmp, px - tw / 2, py - th / 2, tw, th); }
                        else { ctx.beginPath(); ctx.arc(px, py, R * 0.12, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); }
                    }
                    ctx.globalAlpha = 1;
                }
                // a reverse arrow at the end the ball is heading to, while repeats remain
                const ra = I.reversearrow;
                if (bodyA > 0 && o.spans > 1 && span < o.spans - 1) {
                    const towardEnd = span % 2 === 0;
                    const pEnd = towardEnd ? 1 : 0, pIn = towardEnd ? 0.98 : 0.02;
                    const a1 = o.path.positionAt(pEnd), a2 = o.path.positionAt(pIn);
                    const px = X(a1.x + o.off), py = Y(a1.y + o.off);
                    const ang = Math.atan2(a2.y - a1.y, a2.x - a1.x);
                    const pulse = 1 + 0.15 * (1 - ((t % 300) / 300));
                    ctx.globalAlpha = bodyA;
                    ctx.save(); ctx.translate(px, py); ctx.rotate(ang); ctx.scale(pulse, pulse);
                    if (ra) { const d = R * 2 * ((ra.bmp.width * ra.s) / 128); ctx.drawImage(ra.bmp, -d / 2, -d / 2, d, d); }
                    else { ctx.beginPath(); ctx.moveTo(R * 0.5, 0); ctx.lineTo(-R * 0.3, -R * 0.4); ctx.lineTo(-R * 0.3, R * 0.4); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); }
                    ctx.restore();
                    ctx.globalAlpha = 1;
                }
                // the end circle (skins that draw one)
                if (I.sliderendcircle && bodyA > 0 && t <= o.end) {
                    const ex = X(o.path.positionAt(1).x + o.off), ey = Y(o.path.positionAt(1).y + o.off);
                    const d = R * 2;
                    ctx.globalAlpha = bodyA;
                    drawTinted(ctx, I.sliderendcircle, ex - d / 2, ey - d / 2, d, d, col);
                    if (I.sliderendcircleoverlay) ctx.drawImage(I.sliderendcircleoverlay.bmp, ex - d / 2, ey - d / 2, d, d);
                    ctx.globalAlpha = 1;
                }
                // the head until it is hit (then it bursts)
                if (o.headAt == null || t < o.headAt) {
                    circle(o, x, y, appear(o), 1, true);
                    approach(o, x, y, hd ? appear(o) : Math.min(1, since / fadeIn));
                } else if (t - o.headAt < FADE_OUT && o.headResult !== 'MISS' && !hd) {
                    const p = (t - o.headAt) / FADE_OUT;
                    circle({ ...o, number: 0 }, x, y, 1 - p, 1 + 0.4 * p, true);
                }
                // the ball and, while tracking, the follow circle
                if (active) {
                    const b = o.ballAt(t);
                    const bx = X(b.x), by = Y(b.y);
                    let tracking = false;
                    let since2 = 0;
                    for (const e of o.track) { if (e.t > t) break; if (e.on !== tracking) since2 = e.t; tracking = e.on; }
                    const fc = I.sliderfollowcircle;
                    if (tracking) {
                        const grow = Math.min(1, (t - since2) / 150);
                        const d = R * 2 * (fc ? (fc.bmp.width * fc.s) / 128 : 2.4) * (0.5 + 0.5 * grow);
                        ctx.globalAlpha = grow;
                        if (fc) ctx.drawImage(fc.bmp, bx - d / 2, by - d / 2, d, d);
                        else { ctx.beginPath(); ctx.arc(bx, by, d / 2, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.stroke(); }
                        ctx.globalAlpha = 1;
                    }
                    /* the ball (osu!lazer's LegacySliderBall / DrawableSliderBall): turned along
                       the path where it is (the way the path runs, not the way it moves); on the
                       way back mirrored, unless SliderBallFlip: 0 (then it moonwalks). Frames at
                       max(0.15 / velocity, 1) x 1/60 s; sliderb-nd under it in (5,5,5), unturned;
                       sliderb-spec over it, added, unturned. At most 2.4 circles wide. */
                    const ball = skin.ball || { frames: skin.sliderb || [], colour: [255, 255, 255], tint: skin.allowBallTint };
                    const frames = ball.frames;
                    const fit = (im) => Math.min(R * 2 * ((im.bmp.width * im.s) / 128), R * 2 * 2.4);
                    if (frames && frames.length) {
                        const vel = o.path.distance / Math.max(1, o.spanDuration);
                        const frameMs = Math.max((0.15 / Math.max(1e-6, vel)) * (1000 / 60), 1000 / 60);
                        const f = frames[Math.floor(Math.max(0, t - o.time) / frameMs) % frames.length];
                        const local = Math.max(0, Math.min(o.spans, (t - o.time) / o.spanDuration));
                        const span = Math.min(o.spans - 1, Math.floor(local));
                        let pp = local - span;
                        if (span % 2 === 1) pp = 1 - pp;
                        const dp = Math.min(0.5, 0.1 / Math.max(1, o.path.distance));
                        const pa = o.path.positionAt(Math.max(0, Math.min(1 - dp, pp))), pb = o.path.positionAt(Math.min(1, pp + dp));
                        if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 0.001) o.ballAngle = Math.atan2(Y(pb.y) - Y(pa.y), X(pb.x) - X(pa.x));
                        const ang = o.ballAngle || 0;
                        const back = span % 2 === 1 && skin.ballFlip !== false;
                        if (ball.nd) { const d = fit(ball.nd); drawTinted(ctx, ball.nd, bx - d / 2, by - d / 2, d, d, 'rgb(5,5,5)'); }
                        const d = fit(f);
                        ctx.save(); ctx.translate(bx, by); ctx.rotate(ang); if (back) ctx.scale(-1, 1);
                        const bc = ball.tint ? col : `rgb(${(ball.colour || [255, 255, 255]).join(',')})`;
                        drawTinted(ctx, f, -d / 2, -d / 2, d, d, bc === 'rgb(255,255,255)' ? null : bc);
                        ctx.restore();
                        if (ball.spec) {
                            const ds = fit(ball.spec);
                            ctx.save(); ctx.globalCompositeOperation = 'lighter';
                            ctx.drawImage(ball.spec.bmp, bx - ds / 2, by - ds / 2, ds, ds);
                            ctx.restore();
                        }
                    } else if (!skin.ball) { ctx.beginPath(); ctx.arc(bx, by, R * 0.9, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); }
                }
            } else {
                drawSpinner(o);
            }
        }

        /* the spinner, as osu!lazer's LegacySpinner / LegacyOldStyleSpinner /
           LegacyNewStyleSpinner redo stable's. Stable lays it out in its 640 x 480 window,
           centred on the field (its centre at 248 down); images at their own size there x 0.625,
           i.e. their natural size in 768-tall space (su). */
        function drawSpinner(o) {
            const fadeIn = prep.fadeIn || 400;
            if (t < o.time - fadeIn) return;
            let a = Math.min(1, (t - (o.time - fadeIn)) / fadeIn);
            if (t > o.end) a *= Math.max(0, 1 - (t - o.end) / FADE_OUT);
            if (a <= 0) return;
            const su = k / 1.6;
            const cx = X(W / 2), cy = Y(H / 2);
            const wy = (y) => cy + (y - 248) * k; // stable's window y
            const wx = (x) => cx + x * k; // from the middle
            let turn = 0;
            for (const e of o.turns) { if (e.t > t) break; turn = e.total; }
            const spins = Math.abs(turn) / (2 * Math.PI);
            const req = o.required || 0;
            const progress = req > 0 ? Math.min(1, spins / req) : 1;
            // when the spins were reached: the first full one, the required ones
            if (o.spunAt === undefined) {
                o.spunAt = null; o.clearAt = null;
                for (const e of o.turns) {
                    const n = Math.abs(e.total) / (2 * Math.PI);
                    if (o.spunAt == null && n >= 1) o.spunAt = e.t;
                    if (o.clearAt == null && n >= req) { o.clearAt = Math.max(o.time, e.t); break; }
                }
                if (req === 0) o.clearAt = o.time;
            }
            const img = (name, x, y, sc, rot, tint, alpha, add) => {
                const im = I[name];
                if (!im || alpha <= 0) return;
                const dw = im.bmp.width * im.s * su * sc, dh = im.bmp.height * im.s * su * sc;
                ctx.save();
                ctx.globalAlpha = a * alpha;
                if (add) ctx.globalCompositeOperation = 'lighter';
                ctx.translate(x, y); if (rot) ctx.rotate(rot);
                drawTinted(ctx, im, -dw / 2, -dh / 2, dw, dh, tint || null);
                ctx.restore();
            };
            // SpinnerFadePlayfield: 1, the field behind goes black (0: it stays seen)
            if (skin.spinnerFadePlayfield) {
                ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); ctx.restore();
            }
            const approachScale = t < o.time ? 1.86 : 1.86 + (0.1 - 1.86) * Math.min(1, (t - o.time) / Math.max(1, o.end - o.time));
            if (skin.spinnerOld) {
                img('spinner-background', cx, wy(248), 1, 0, `rgb(${(skin.spinnerBg || [100, 100, 100]).join(',')})`, 1);
                img('spinner-circle', cx, wy(248), 1, turn, null, 1);
                // the metre: from the window's left edge, 29 down; ten bars lit from the bottom.
                // Unless SpinnerNoBlink, the next bar flickers on by chance as it nears (and
                // the top one never stays lit)
                const me = I['spinner-metre'];
                if (me) {
                    let pc = progress * 100;
                    const blink = !skin.spinnerNoBlink;
                    if (blink) pc = Math.min(99, pc);
                    let bars = Math.floor(pc / 10);
                    if (blink && rand(Math.floor(t / 16) * 31 + o.index) < (Math.floor(pc) % 10) / 10) bars++;
                    const full = 692; // stable's metre height (in the image's own pixels)
                    const shownTop = full * (1 - bars / 10); // in the image's own (1x) pixels
                    const natH = me.bmp.height * me.s;
                    if (bars > 0 && shownTop < natH) {
                        const sy = shownTop / me.s;
                        const dx = cx - 320 * k, dy = wy(29) + shownTop * su;
                        ctx.save(); ctx.globalAlpha = a;
                        ctx.drawImage(me.bmp, 0, sy, me.bmp.width, me.bmp.height - sy, dx, dy, me.bmp.width * me.s * su, (natH - shownTop) * su);
                        ctx.restore();
                    }
                }
                if (t < o.end) img('spinner-approachcircle', cx, wy(248), approachScale, 0, null, 1);
            } else {
                // the new style: grows from 0.8 to 1 with the progress
                const grow = 0.8 + (1 - Math.pow(1 - progress, 3)) * 0.2;
                const topTurn = turn * (I['spinner-middle2'] ? 0.5 : 1);
                const glowA = progress * (o.clearAt != null && t > o.end ? Math.max(0, 1 - (t - o.end) / 300) : 1);
                img('spinner-glow', cx, wy(248), grow, 0, 'rgba(3,151,255,1)', glowA, true);
                img('spinner-bottom', cx, wy(248), grow, topTurn / 3, null, 1);
                img('spinner-top', cx, wy(248), grow, topTurn, null, 1);
                img('spinner-middle2', cx, wy(248), grow, turn, null, 1);
                // white to red over the spinner's time
                const q = Math.max(0, Math.min(1, (t - o.time) / Math.max(1, o.end - o.time)));
                const gb = Math.round(255 * (1 - q));
                img('spinner-middle', cx, wy(248), grow, 0, q > 0 ? `rgba(255,${gb},${gb},1)` : null, 1);
                if (skin.spinnerOwnTop && t < o.end) img('spinner-approachcircle', cx, wy(248), approachScale, 0, null, 1);
            }
            // "spin!": in over half the fade-in before the start; out over 300 ms once the first
            // spin is done, or by the end
            {
                let sa = Math.min(1, Math.max(0, (t - (o.time - fadeIn / 2)) / (fadeIn / 2)));
                const outLen = Math.min(400, o.end - o.time);
                if (t > o.end - outLen) sa = Math.min(sa, Math.max(0, (o.end - t) / Math.max(1, outLen)));
                if (o.spunAt != null && t > o.spunAt) sa = Math.min(sa, Math.max(0, 1 - (t - o.spunAt) / 300));
                img('spinner-spin', cx, wy(29 + 335), 1, 0, null, sa);
            }
            // "clear": when the required spins are done (at the latest 400 ms before the end),
            // in over 400 ms, scale 2 -> 0.8 (240 ms) -> 1 (160 ms); gone over the last 50 ms
            if (o.clearAt != null && o.clearAt <= o.end) {
                const st = Math.min(o.clearAt, o.end - 400);
                if (t >= st && t <= o.end) {
                    const d = t - st;
                    const ca = (1 - Math.pow(1 - Math.min(1, d / 400), 3)) * (t > o.end - 50 ? (o.end - t) / 50 : 1);
                    const sc = d < 240 ? 2 + (0.8 - 2) * (1 - Math.pow(1 - d / 240, 3)) : d < 400 ? 0.8 + 0.2 * ((d - 240) / 160) : 1;
                    img('spinner-clear', cx, wy(29 + 115), sc, 0, null, ca);
                }
            }
            // digits in the score font, in 768-space units
            const font = skin.scoreFont || skin.comboFont;
            const number = (text, x, y, sc, align, alpha) => {
                if (!font || alpha <= 0) return;
                const gs = text.split('').map((d) => font.digits[Number(d)]);
                const adv = (g) => (g.bmp.width * g.s - (font.overlap || 0)) * su * sc;
                const total = gs.reduce((s2, g) => s2 + adv(g), 0) + (font.overlap || 0) * su * sc;
                let x0 = align === 'right' ? x - total : align === 'centre' ? x - total / 2 : x;
                ctx.save(); ctx.globalAlpha = a * alpha;
                for (const g of gs) {
                    const gw = g.bmp.width * g.s * su * sc, gh = g.bmp.height * g.s * su * sc;
                    ctx.drawImage(g.bmp, x0, align === 'centre' ? y - gh / 2 : y, gw, gh);
                    x0 += adv(g);
                }
                ctx.restore();
            };
            // the bonus: from the third spin past the required ones, 1000 each (stable; lazer
            // starts one spin sooner), under the middle; each new one flashes in at 2x and
            // shrinks to 1.28x as it fades (800 ms)
            {
                const bonusFrom = req + SPIN_BONUS_GAP;
                if (spins >= bonusFrom && t <= o.end + FADE_OUT) {
                    const count = Math.floor(spins) - bonusFrom + 1;
                    let since = 0;
                    for (const e of o.turns) {
                        if (e.t > t) break;
                        if (Math.floor(Math.abs(e.total) / (2 * Math.PI)) >= Math.floor(spins)) { since = t - e.t; break; }
                    }
                    if (since < 800) {
                        const e8 = 1 - Math.pow(1 - since / 800, 3);
                        number(String(count * 1000), cx, wy(29 + 299), 2 + (1.28 - 2) * e8, 'centre', 1 - e8);
                    }
                }
            }
            // the rpm: spinner-rpm slides up 50 into place over the fade-in, the number (0.9x)
            // right-aligned 80 right of the middle; spins over the last 595 ms
            {
                const slide = Math.min(1, Math.max(0, (t - (o.time - fadeIn)) / fadeIn));
                const off = 50 * (1 - (1 - Math.pow(1 - slide, 3)));
                const rpmI = I['spinner-rpm'];
                if (rpmI) {
                    ctx.save(); ctx.globalAlpha = a;
                    ctx.drawImage(rpmI.bmp, wx(-87), wy(445 + off), rpmI.bmp.width * rpmI.s * su, rpmI.bmp.height * rpmI.s * su);
                    ctx.restore();
                }
                let rpm = 0;
                if (t > o.time) {
                    const tn = Math.min(t, o.end);
                    const t0 = Math.max(o.time, tn - 595);
                    let r0 = 0, r1 = 0, at0 = o.time;
                    for (const e of o.turns) { if (e.t <= t0) { r0 = e.total; at0 = e.t; } if (e.t > tn) break; r1 = e.total; }
                    const dt = tn - at0;
                    if (dt > 0) rpm = Math.abs(r1 - r0) / (2 * Math.PI) / dt * 60000;
                }
                number(String(Math.trunc(rpm)), wx(80), wy(448 + off), 0.9, 'right', 1);
            }
        }

        /* judgements where they happened, as osu!lazer's LegacyJudgementPieceOld / New (its
           rewrite of stable). Old style: in over 120 ms, out from 500 over 600; a hit springs
           0.6 -> 1.1 -> 0.9 -> 1; a miss drops from 1.6x, sinks 80 (skin 2.0+) and tilts. A skin
           with particle50/100/300 shows that result in the new style instead: 150 of its particles
           burst out (additive, up to 70 skin px, each fading over 1/3 to all of 1.6 s), the image
           grows 0.9 -> 1.05, and the old style flashes over it at half strength for a moment.
           An animated judgement (hit100-0, -1 ...) only fades, as stable. */
        const ev = prep.events;
        const ei = eventBefore(ev, t);
        const inQ = (q) => q * q, outQ = (q) => 1 - (1 - q) * (1 - q);
        const oldScale = (dt, fin) => (dt < 96 ? 0.6 + 0.5 * (dt / 96) : dt < 120 ? 1.1 : dt < 144 ? 1.1 - 0.2 * ((dt - 120) / 24) : dt < 168 ? 0.95 + (fin - 0.95) * ((dt - 144) / 24) : fin);
        for (let j = ei; j >= 0 && t - ev[j].jt < 1100; j--) {
            const e = ev[j];
            if (!e.count) continue;
            const dt = t - e.jt;
            const name = e.result === 'MISS' ? 'hit0' : `hit${e.result}`;
            const frames = skin.hitAnim && skin.hitAnim[name];
            const animated = !!frames;
            const img = animated ? frames[Math.min(frames.length - 1, Math.floor(dt / (1000 / 60)))] : I[name];
            const o = e.o;
            const px = X(o.kind === 'slider' ? o.endX + o.off : o.sx), py = Y(o.kind === 'slider' ? o.endY + o.off : o.sy);
            const fade = dt < 120 ? dt / 120 : dt < 500 ? 1 : Math.max(0, 1 - (dt - 500) / 600);
            const miss = e.result === 'MISS';
            const part = !miss && I[`particle${e.result}`];
            if (part && !part.blank) {
                // the burst (started 100 ms in, so it breaks away from the middle at once)
                if (!e.spray) {
                    let seed = (Math.imul(Math.round(e.jt), 0x9e3779b1) + j) >>> 0;
                    const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let x = seed; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
                    e.spray = Array.from({ length: 150 }, () => ({ dist: rnd() * 0.5, dur: 1600 / 3 + rnd() * (1600 - 1600 / 3), dir: rnd() * Math.PI * 2 }));
                }
                const pt = dt + 100, boom = Math.max(0, 1 - pt / 1600);
                const pw = part.bmp.width * part.s * u, ph = part.bmp.height * part.s * u;
                ctx.globalCompositeOperation = 'lighter';
                for (const sp of e.spray) {
                    const q = Math.min(1, pt / sp.dur);
                    const a = fade * boom * (1 - q);
                    if (a <= 0) continue;
                    const d = sp.dist * q * 140 * u;
                    ctx.globalAlpha = a;
                    ctx.drawImage(part.bmp, px + Math.sin(sp.dir) * d - pw / 2, py + Math.cos(sp.dir) * d - ph / 2, pw, ph);
                }
                ctx.globalCompositeOperation = 'source-over';
            }
            if (!img) {
                if (part || e.result === '300') continue;
                ctx.globalAlpha = fade;
                ctx.fillStyle = JUDGE_COLOR[e.result];
                ctx.font = `800 ${Math.round(R * 0.7)}px system-ui, sans-serif`;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(miss ? '×' : e.result, px, py + (miss ? inQ(Math.min(1, dt / 1100)) * 80 * k : 0));
                continue;
            }
            const draw = (sc, a, dy = 0, rot = 0) => {
                if (a <= 0) return;
                const iw = img.bmp.width * img.s * u * sc, ih = img.bmp.height * img.s * u * sc;
                ctx.globalAlpha = Math.min(1, a);
                if (rot) { ctx.save(); ctx.translate(px, py + dy); ctx.rotate(rot); ctx.drawImage(img.bmp, -iw / 2, -ih / 2, iw, ih); ctx.restore(); }
                else ctx.drawImage(img.bmp, px - iw / 2, py + dy - ih / 2, iw, ih);
            };
            if (part) {
                draw(animated ? 1 : 0.9 + 0.15 * Math.min(1, dt / 1100), fade);
                // the old style over it, additive: to half strength by 40 ms, gone by 340
                const ta = dt < 40 ? 0.5 * outQ(Math.max(0, (dt + 16) / 56)) : Math.max(0, 0.5 * (1 - (dt - 40) / 300));
                if (ta > 0) { ctx.globalCompositeOperation = 'lighter'; draw(oldScale(dt, 1.05), fade * ta); ctx.globalCompositeOperation = 'source-over'; }
            } else if (animated) {
                draw(1, fade);
            } else if (miss) {
                // a fixed tilt per miss, up to 8.6°: reached in 120 ms, then doubled by the end
                const r0 = (((Math.imul(Math.round(e.jt), 0x9e3779b1) >>> 0) / 4294967296) * 2 - 1) * 8.6 * (Math.PI / 180);
                const rot = dt < 120 ? r0 * (dt / 120) : r0 + r0 * inQ(Math.min(1, (dt - 120) / 980));
                const dy = skin.version > 1 ? (-5 + 80 * inQ(Math.min(1, dt / 1100))) * k : 0;
                draw(dt < 100 ? 1.6 - 0.6 * inQ(dt / 100) : 1, fade, dy, rot);
            } else {
                draw(oldScale(dt, 1), fade);
            }
        }
        ctx.globalAlpha = 1;

        // FL: dark but for a circle around the cursor, smaller with combo
        if (prep.flashlight) {
            const flScale = (combo) => (combo >= 200 ? 0.75 : combo >= 100 ? 0.875 : 1);
            const cp = prep.posAt(t);
            const eFl = eventBefore(ev, t);
            const R = 130 * k * flScale(eFl >= 0 ? ev[eFl].comboAfter || 0 : 0);
            const fx = X(cp.x), fy = Y(cp.y);
            const g = ctx.createRadialGradient(fx, fy, R * 0.65, fx, fy, R);
            g.addColorStop(0, 'rgba(0,0,0,0)');
            g.addColorStop(1, 'rgba(0,0,0,1)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#000';
            ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(fx, fy, R, 0, Math.PI * 2, true); ctx.fill();
        }

        drawSparks(ctx, prep, t, skin, k, X, Y);

        /* smoke (the skin's cursor-smoke), as osu!lazer's SmokeSegment: puffs laid along the
           cursor's path 7/8 of a puff apart while the smoke key is held, additive. Each grows
           0.65 -> 1 and turns a little as it settles; it starts at 0.6 and fades over 4 s; once
           the key is let go the last 4 s of it flash back to full and fade away over 8 s. */
        const sm = I['cursor-smoke'];
        if (sm && prep.smoke && prep.smoke.length) {
            const sw = sm.bmp.width * sm.s * 0.165, sh = sm.bmp.height * sm.s * 0.165; // half sizes, playfield units
            const gap = (sw * 7) / 8;
            const ease5 = (q) => 1 - Math.pow(1 - q, 5);
            const cl = (q) => Math.max(0, Math.min(1, q));
            ctx.globalCompositeOperation = 'lighter';
            prep.smoke.forEach((seg, si) => {
                if (t < seg.start) return;
                const dur0 = Math.min(4000, seg.end - seg.start);
                if (t > seg.end + 8000 + dur0 / 3 + dur0 / 2) return;
                if (!seg.pts || seg.gap !== gap) {
                    // AddPosition: the first puff where the key went down, then one every gap along the path
                    const pts = [];
                    let last = null, total = gap, n = 0;
                    for (const p of seg.path) {
                        if (!last) last = p;
                        const dx = p.x - last.x, dy = p.y - last.y, d = Math.hypot(dx, dy);
                        total += d;
                        const count = Math.floor(total / gap);
                        if (count > 0) {
                            const ux = d ? dx / d : 0, uy = d ? dy / d : 0;
                            let px = last.x + ux * (gap - (total - d)), py = last.y + uy * (gap - (total - d));
                            total %= gap;
                            for (let i = 0; i < count; i++) {
                                const h1 = Math.imul(si * 7919 + n, 0x9e3779b1) >>> 0, h2 = Math.imul(h1 ^ (h1 >>> 15), 0x85ebca6b) >>> 0;
                                pts.push({ x: px, y: py, t: p.t, angle: (h1 / 4294967296) * Math.PI * 2, turn: 0.25 * ((h2 / 4294967296) * 2 - 1) });
                                px += ux * gap; py += uy * gap; n++;
                            }
                        }
                        last = p;
                    }
                    seg.pts = pts; seg.gap = gap;
                }
                const E = t < seg.end ? 1e12 : seg.end; // still drawing: no end yet
                const D = Math.min(4000, E - seg.start);
                const firstAfter = E - D;
                const initT = Math.min(t, E);
                const reT = t - D - firstAfter * (1 - 1 / 3);
                const finT = t - D - firstAfter * (1 - 1 / 2);
                const firstVisible = Math.min(E, t) - D;
                for (const p of seg.pts) {
                    if (p.t < firstVisible) continue;
                    if (p.t > t) break;
                    let a = 1;
                    const tf = finT - p.t / 2;
                    if (tf > 0 && p.t >= firstAfter) a = 1 - Math.pow(cl(tf / 8000), 5);
                    else {
                        const ti = initT - p.t;
                        if (ti > 0) a = (1 - cl(ti / 4000)) * 0.6;
                        if (p.t > firstAfter) { const tr = reT - p.t / 3; if (tr > 0) a = ease5(cl(tr / 50)) * (1 - a) + a; }
                    }
                    if (a <= 0) continue;
                    const sc = 0.65 + 0.35 * ease5(cl((t - p.t) / 1200));
                    const ang = ease5(cl((t - p.t) / 500)) * p.turn + p.angle;
                    ctx.globalAlpha = a;
                    ctx.save();
                    ctx.translate(X(p.x), Y(p.y)); ctx.rotate(ang - Math.PI / 2);
                    const qw = sw * sc * k, qh = sh * sc * k;
                    ctx.drawImage(sm.bmp, -qw, -qh, qw * 2, qh * 2);
                    ctx.restore();
                }
            });
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = 1;
        }

        // the cursor and its trail
        const cur = prep.posAt(t);
        const trail = I.cursortrail;
        if (trail) {
            const tw = trail.bmp.width * trail.s * u * (view.cursorScale || 1), th = trail.bmp.height * trail.s * u * (view.cursorScale || 1);
            const steps = I.cursormiddle ? 24 : 8;
            // each part turned as the cursor is now (CursorTrailRotate, when the cursor rotates)
            const tr = skin.cursorRotate !== false && skin.cursorTrailRotate !== false ? (t / 10000) * Math.PI * 2 : 0;
            for (let n = steps; n >= 1; n--) {
                const p = prep.posAt(t - n * (I.cursormiddle ? 4 : 16));
                ctx.globalAlpha = (1 - n / (steps + 1)) * 0.8;
                if (tr) { ctx.save(); ctx.translate(X(p.x), Y(p.y)); ctx.rotate(tr); ctx.drawImage(trail.bmp, -tw / 2, -th / 2, tw, th); ctx.restore(); }
                else ctx.drawImage(trail.bmp, X(p.x) - tw / 2, Y(p.y) - th / 2, tw, th);
            }
            ctx.globalAlpha = 1;
        }
        const ci = I.cursor;
        const pressed = (cur.keys & 3) !== 0;
        if (ci) {
            // osu!'s defaults when the skin doesn't say (the built-in default skin has no ini):
            // centred, expanding on a press, rotating
            const sc = skin.cursorExpand !== false && pressed ? 1.2 : 1;
            const cz = view.cursorScale || 1;
            const cw = ci.bmp.width * ci.s * u * sc * cz, ch = ci.bmp.height * ci.s * u * sc * cz;
            ctx.save(); ctx.translate(X(cur.x), Y(cur.y));
            if (skin.cursorRotate !== false) ctx.rotate((t / 10000) * Math.PI * 2);
            if (skin.cursorCentre !== false) ctx.drawImage(ci.bmp, -cw / 2, -ch / 2, cw, ch); else ctx.drawImage(ci.bmp, 0, 0, cw, ch);
            ctx.restore();
        } else { ctx.beginPath(); ctx.arc(X(cur.x), Y(cur.y), 8 * u, 0, Math.PI * 2); ctx.fillStyle = '#ffd166'; ctx.fill(); }
        if (I.cursormiddle) { const m = I.cursormiddle; const mw = m.bmp.width * m.s * u * (view.cursorScale || 1), mh = m.bmp.height * m.s * u * (view.cursorScale || 1); ctx.drawImage(m.bmp, X(cur.x) - mw / 2, Y(cur.y) - mh / 2, mw, mh); }

        // (the combo at the bottom left is drawn by the player for every mode)
        const last = ei >= 0 ? ev[ei] : null;
        const combo = last ? last.comboAfter : 0;

        // the key overlay on the right: K1 K2 M1 M2, lit while held, with their press counts
        // (a custom layout has its own)
        if (view.hud !== 'custom') {
            const down = prep.keyDown(cur.keys);
            const keyI = I['inputoverlay-key'];
            const keys = prep.keyList || ['K1', 'K2', 'M1', 'M2'];
            // 遊戲畫面: where stable puts it (osu! wiki, Skinning/Interface: on a 768-tall
            // screen, 24 px in from the right, the keys at heights 350 / 398 / 446 / 492,
            // the background turned a quarter clockwise from height 320, 1.05×)
            const game = view.hud === 'game';
            const g768 = h / 768;
            const size = game ? 46 * g768 : h * 0.062;
            const x0 = game ? w - 24 * g768 : w - size * 0.5 - 10, yMid = h * 0.72;
            const bgI = I['inputoverlay-background'];
            if (game && bgI) {
                ctx.save();
                ctx.translate(w, 320 * g768); ctx.rotate(Math.PI / 2);
                ctx.drawImage(bgI.bmp, 0, 0, bgI.bmp.width * bgI.s * g768 * 1.05, bgI.bmp.height * bgI.s * g768 * 1.05);
                ctx.restore();
            }
            keys.forEach((key, i) => {
                const list = prep.keyPress[key];
                let lo = 0, hi = list.length - 1, n = 0;
                while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid] <= t) { n = mid + 1; lo = mid + 1; } else hi = mid - 1; }
                const y = game ? [350, 398, 446, 492][i] * g768 : yMid + (i - (keys.length - 1) / 2) * size * 1.12;
                const on = down[key];
                const sc = on ? 0.92 : 1;
                const col = on ? (key[0] === 'K' ? 'rgba(255,222,0,1)' : 'rgba(248,0,158,1)') : null;
                if (keyI) {
                    drawTinted(ctx, keyI, x0 - (size * sc) / 2, y - (size * sc) / 2, size * sc, size * sc, col);
                    // dark keys don't show a tint, so a held key also gets a coloured wash
                    if (on) { ctx.globalAlpha = 0.55; ctx.fillStyle = col; ctx.fillRect(x0 - (size * sc) / 2, y - (size * sc) / 2, size * sc, size * sc); ctx.globalAlpha = 1; }
                }
                else { ctx.fillStyle = on ? (key[0] === 'K' ? 'rgba(255,222,0,0.9)' : 'rgba(248,0,158,0.9)') : 'rgba(20,20,24,0.75)'; ctx.fillRect(x0 - (size * sc) / 2, y - (size * sc) / 2, size * sc, size * sc); }
                // the numbers in the skin's InputOverlayText colour in the game view (black unless the skin says)
                // (a count in the skin's scoreentry font when it has one, centred from the top)
                if (game && n && view.rankSkin && view.rankSkin.entry && window.__replayEntryText) {
                    const s0 = view.rankSkin.entry['0'];
                    const gh = s0.bmp.height * s0.s * g768 * (n > 999 ? 0.8 : 1);
                    window.__replayEntryText(ctx, String(n), x0, y - gh / 2, g768 * (n > 999 ? 0.8 : 1), 'center', skin.inputOverlayText || 'rgb(0,0,0)');
                    return;
                }
                ctx.fillStyle = game ? skin.inputOverlayText || '#000' : '#fff';
                if (!game) { ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 3; }
                ctx.font = `700 ${Math.round(size * (n > 999 ? 0.3 : 0.38))}px system-ui, sans-serif`;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                ctx.fillText(n ? String(n) : key, x0, y + 1);
                ctx.shadowBlur = 0;
            });
        }

        // the hit error bar, bottom centre, as stable draws it (js/replay/hitmeter.js)
        if (window.replayHitMeter) {
            const wnd = prep.windows;
            const COL = { 300: 'rgba(50,188,231,1)', 100: 'rgba(87,227,19,1)', 50: 'rgba(218,174,70,1)' };
            if (!prep.meterHits) prep.meterHits = prep.hitOffsets.map((e) => ({ t: e.t, off: e.off, colour: COL[e.r] || COL[50] }));
            window.replayHitMeter.queue(ctx, view, { cx: w / 2, h, t, size: view.errorScale || 1, hits: prep.meterHits,
                windows: [{ ms: wnd[50], colour: COL[50] }, { ms: wnd[100], colour: COL[100] }, { ms: wnd[300], colour: COL[300] }] });
        }
        ctx.restore();
        return {
            combo,
            best: last ? last.bestAfter || 0 : 0,
            acc: last ? last.accAfter : 1,
            counts: last ? last.countsAfter : { 300: 0, 100: 0, 50: 0, MISS: 0 },
            ur: last ? last.urAfter : 0,
            lMiss: 0,
            rMiss: 0,
        };
    }

    window.replayStd = { SPIN_BONUS_GAP, prepareStd, drawStd, JUDGE, JUDGE_COLOR, MOD, windows };
})();
