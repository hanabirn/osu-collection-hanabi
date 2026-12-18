/* ===== Replay player: osu!catch =====
   prepareCatch(map, replay) turns the beatmap into what falls, the way
   osu! does (after osu!lazer's CatchBeatmapConverter / JuiceStream /
   BananaShower / CatchBeatmapProcessor, MIT), then judges the replay:
   - circle -> fruit; slider -> fruit at its head, repeats and tail,
     droplets on its ticks, tiny droplets in between; spinner -> bananas;
   - x offsets from osu!stable's random generator (seed 1337): tiny
     droplets ±20, bananas anywhere; with HR the fruit shuffle as in stable;
   - hyperdash marks where walking + dashing can't make it;
   - a frame's x is the catcher's centre, its key 1 is dash; positions in
     between frames are interpolated; an object is caught when it lands
     within half the catcher's catch width.
   drawCatch(ctx, view, prep, t) draws one frame. */
(function () {
    const MOD = { EZ: 2, HR: 16, DT: 64, HT: 256, NC: 512 };
    const WIDTH = 512, HEIGHT = 384;
    const BASE_SIZE = 106.75, CATCH_RANGE = 0.8, BASE_DASH_SPEED = 1, BASE_WALK_SPEED = 0.5;
    const JUDGE = ['FRUIT', 'DROP', 'TINY', 'TINYMISS', 'MISS'];
    const JUDGE_COLOR = { FRUIT: '#ffd166', DROP: '#7ee787', TINY: '#8bd5ff', TINYMISS: '#b392f0', MISS: '#ff6b6b' };

    /* osu!stable's random generator (xorshift), as osu!lazer's LegacyRandom */
    class LegacyRandom {
        constructor(seed) { this.x = seed >>> 0; this.y = 842502087; this.z = 3579807591; this.w = 273326509; this.bitIndex = 32; this.bitBuffer = 0; }
        nextUInt() {
            const t = (this.x ^ (this.x << 11)) >>> 0;
            this.x = this.y; this.y = this.z; this.z = this.w;
            this.w = (this.w ^ (this.w >>> 19) ^ t ^ (t >>> 8)) >>> 0;
            return this.w;
        }
        next() { return this.nextUInt() & 0x7fffffff; }
        nextDouble() { return this.next() * (1 / 2147483648); }
        nextRange(lo, hi) { return Math.trunc(lo + this.nextDouble() * (hi - lo)); }
        nextBool() {
            if (this.bitIndex === 32) { this.bitBuffer = this.nextUInt(); this.bitIndex = 1; return (this.bitBuffer & 1) === 1; }
            this.bitIndex++;
            this.bitBuffer = this.bitBuffer >>> 1;
            return (this.bitBuffer & 1) === 1;
        }
    }

    function difficulty(map, mods) {
        let cs = map.cs, ar = map.ar, od = map.od, hp = map.hp;
        if (mods & MOD.HR) { cs = Math.min(10, cs * 1.3); ar = Math.min(10, ar * 1.4); od = Math.min(10, od * 1.4); hp = Math.min(10, hp * 1.4); }
        if (mods & MOD.EZ) { cs *= 0.5; ar *= 0.5; od *= 0.5; hp *= 0.5; }
        return { cs, ar, od, hp };
    }
    const catcherScale = (cs) => 1 - (0.7 * (cs - 5)) / 5;
    const preemptFor = (ar) => (ar < 5 ? 1200 + (600 * (5 - ar)) / 5 : 1200 - (750 * (ar - 5)) / 5);

    /* At a time: the uninherited beat length, and the inherited point's raw
       beat length (negative; null when an uninherited point is the latest,
       which resets the velocity), as osu!'s legacy decoder sets them up. */
    function timingAt(map, time) {
        let beat = null, inherited = null;
        for (const tp of map.timing) {
            if (tp.time > time) break;
            if (tp.uninherited) { beat = tp.beatLength; inherited = null; }
            else inherited = tp.beatLength;
        }
        if (beat == null) { const first = map.timing.find((tp) => tp.uninherited); beat = first ? first.beatLength : 500; }
        return { beat, inherited };
    }

    /* osu!'s slider events: head, ticks, repeats, the "legacy last tick", tail */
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
                    const tp = reversed ? 1 - p : p;
                    ticks.push({ type: 'tick', time: spanStart + tp * spanDuration, progress: p });
                }
                if (reversed) ticks.reverse();
                out.push(...ticks);
                if (span < spans - 1) out.push({ type: 'repeat', time: spanStart + spanDuration, progress: (span + 1) % 2 });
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

    function convert(map, mods) {
        const objects = []; // { kind: fruit|droplet|tiny|banana, time, x, xOffset, index, combo }
        let comboIndex = -1, index = 0;
        for (const o of map.objects) {
            if (o.newCombo || comboIndex < 0) comboIndex += 1 + (o.newCombo ? o.comboSkip : 0);
            const base = { index, combo: comboIndex, parent: index };
            if (o.type & 2) {
                const path = window.replayCurves.buildSliderPath(o);
                // osu!lazer JuiceStream: velocity from the "precision adjusted" beat
                // length (float, clamped 10-1000 as stable did), tick distance from
                // velocity × beat length (floating-point errors kept on purpose)
                const { beat, inherited } = timingAt(map, o.time);
                const bpmMultiplier = inherited != null && inherited < 0 ? Math.min(1000, Math.max(10, Math.fround(-inherited))) / 100 : 1;
                const velocity = (100 * map.sliderMultiplier) / (beat * bpmMultiplier);
                const tickDistance = (velocity * beat) / map.sliderTickRate;
                const spanDuration = path.distance / velocity;
                const xAt = (p) => path.positionAt(p).x;
                const stream = { kind: 'stream', time: o.time, lastControlX: o.points[o.points.length - 1].x, nested: [] };
                let last = null;
                for (const e of sliderEvents(o.time, spanDuration, velocity, tickDistance, path.distance, o.slides)) {
                    if (last) {
                        // lazer: (int)e.Time - (int)lastEvent.Time, the tiny droplets' spacing from whole ms
                        const since = Math.trunc(e.time) - Math.trunc(last.time);
                        if (since > 80) {
                            let step = since;
                            while (step > 100) step /= 2;
                            for (let t = step; t < since; t += step) {
                                stream.nested.push({ ...base, kind: 'tiny', time: t + last.time, x: xAt(last.progress + (t / since) * (e.progress - last.progress)), xOffset: 0 });
                            }
                        }
                    }
                    last = e;
                    if (e.type === 'tick') stream.nested.push({ ...base, kind: 'droplet', time: e.time, x: xAt(e.progress), xOffset: 0 });
                    else if (e.type === 'head' || e.type === 'repeat' || e.type === 'tail') stream.nested.push({ ...base, kind: 'fruit', time: e.time, x: xAt(e.progress), xOffset: 0 });
                }
                objects.push(stream);
            } else if (o.type & 8) {
                const shower = { kind: 'shower', time: o.time, nested: [] };
                const duration = o.endTime - o.time;
                let spacing = duration;
                while (spacing > 100) spacing /= 2;
                if (spacing > 0) {
                    for (let t = o.time; t <= o.endTime; t += spacing) shower.nested.push({ ...base, kind: 'banana', time: t, x: 0, xOffset: 0 });
                }
                objects.push(shower);
            } else {
                objects.push({ ...base, kind: 'fruit', time: o.time, x: o.x, xOffset: 0, top: true });
            }
            index++;
        }
        applyOffsets(objects, mods);
        // the last fruit/droplet of each combo: the plate's pile explodes when it's caught
        // (as osu!lazer: a banana shower's last banana always ends a combo, and a shower does
        // not end the combo before it, so the pile rides through the shower and explodes with it)
        for (let i = 0; i < objects.length; i++) {
            const o = objects[i];
            if (o.kind === 'shower') { if (o.nested.length) o.nested[o.nested.length - 1].lastInCombo = true; continue; }
            const next = map.objects[i + 1];
            const nextNew = i === objects.length - 1 || (next.newCombo && !(next.type & 8));
            if (!nextNew) continue;
            const list = o.nested ? o.nested.filter((n) => n.kind === 'fruit' || n.kind === 'droplet') : [o];
            if (list.length) list[list.length - 1].lastInCombo = true;
        }
        const flat = [];
        for (const o of objects) {
            if (o.nested) flat.push(...o.nested);
            else flat.push(o);
        }
        flat.sort((a, b) => a.time - b.time);
        for (const f of flat) f.ex = Math.min(WIDTH, Math.max(0, f.x + f.xOffset));
        return flat;
    }

    function applyOffsets(objects, mods) {
        const rng = new LegacyRandom(1337);
        const hr = !!(mods & MOD.HR);
        let lastPosition = null, lastStartTime = 0;
        for (const o of objects) {
            if (o.kind === 'fruit') {
                if (hr) {
                    const r = hardRockOffset(o, lastPosition, lastStartTime, rng);
                    lastPosition = r.lastPosition; lastStartTime = r.lastStartTime;
                }
            } else if (o.kind === 'shower') {
                for (const b of o.nested) {
                    b.xOffset = rng.nextDouble() * WIDTH;
                    rng.next(); rng.next(); rng.next(); // stable drew a banana type, rotation, colour
                }
            } else if (o.kind === 'stream') {
                lastPosition = o.lastControlX; // stable used the last control point
                lastStartTime = o.time; // and the stream's start time
                for (const n of o.nested) {
                    if (n.kind === 'tiny') n.xOffset = Math.min(WIDTH - n.x, Math.max(-n.x, rng.nextRange(-20, 20)));
                    else if (n.kind === 'droplet') rng.next(); // stable drew a droplet rotation
                }
            }
        }
    }

    function hardRockOffset(o, lastPosition, lastStartTime, rng) {
        let pos = o.x;
        const start = o.time;
        if (lastPosition == null) return { lastPosition: pos, lastStartTime: start };
        const diff = pos - lastPosition;
        const timeDiff = Math.trunc(start - lastStartTime);
        if (timeDiff > 1000) return { lastPosition: pos, lastStartTime: start };
        if (diff === 0) {
            const right = rng.nextBool();
            const rand = Math.min(20, rng.nextRange(0, Math.max(0, timeDiff / 4)));
            if (right) pos = pos + rand <= WIDTH ? pos + rand : pos - rand;
            else pos = pos - rand >= 0 ? pos - rand : pos + rand;
            o.xOffset = pos - o.x;
            return { lastPosition, lastStartTime };
        }
        if (Math.abs(diff) < timeDiff / 3) {
            if (diff > 0) { if (pos + diff < WIDTH) pos += diff; } else if (pos + diff > 0) pos += diff;
        }
        o.xOffset = pos - o.x;
        return { lastPosition: pos, lastStartTime: start };
    }

    /* each hyperdash: from the caught hyper fruit until the catcher passes the next
       object's x (lazer's Catcher corrects the overshoot there) or the next fruit is judged
       (droplets don't end it). [{ start, end }] in time order */
    const hyperCache = new WeakMap();
    function hyperSpans(prep) {
        if (hyperCache.has(prep)) return hyperCache.get(prep);
        const out = [];
        const f = prep.flat;
        for (let i = 0; i < f.length; i++) {
            const o = f[i];
            if (!o.hyper || !o.caught || (o.kind !== 'fruit' && o.kind !== 'droplet')) continue;
            let target = null, end = prep.lastTime + 1000;
            for (let j = i + 1; j < f.length; j++) {
                const n = f[j];
                if (target == null && (n.kind === 'fruit' || n.kind === 'droplet')) target = n.ex;
                if (n.kind === 'fruit' && n.time > o.time) { end = n.time; break; }
            }
            if (target != null) {
                const dir = Math.sign(target - prep.catcherAt(o.time).x);
                for (let tt = o.time + 4; tt < end; tt += 4) {
                    const x = prep.catcherAt(tt).x;
                    if ((dir > 0 && x >= target) || (dir < 0 && x <= target) || dir === 0) { end = tt; break; }
                }
            }
            if (out.length && out[out.length - 1].end > o.time) out[out.length - 1].end = o.time;
            out.push({ start: o.time, end });
        }
        hyperCache.set(prep, out);
        return out;
    }

    function markHyperdash(flat, cs) {
        const palpable = flat.filter((h) => h.kind === 'fruit' || h.kind === 'droplet');
        const half = (BASE_SIZE * Math.abs(catcherScale(cs)) * CATCH_RANGE) / 2 / CATCH_RANGE;
        let lastDirection = 0, lastExcess = half;
        for (let i = 0; i < palpable.length - 1; i++) {
            const cur = palpable[i], next = palpable[i + 1];
            cur.hyper = false;
            const dir = next.ex > cur.ex ? 1 : -1;
            const timeToNext = Math.trunc(next.time) - Math.trunc(cur.time) - 1000 / 60 / 4;
            const distToNext = Math.abs(next.ex - cur.ex) - (lastDirection === dir ? lastExcess : half);
            const toHyper = timeToNext * BASE_DASH_SPEED - distToNext;
            if (toHyper < 0) { cur.hyper = true; lastExcess = half; }
            else lastExcess = Math.min(half, Math.max(0, toHyper));
            lastDirection = dir;
        }
    }

    function prepareCatch(map, replay) {
        const mods = replay.mods >>> 0;
        const diff = difficulty(map, mods);
        const flat = convert(map, mods);
        markHyperdash(flat, diff.cs);
        const scale = catcherScale(diff.cs);
        const catchWidth = BASE_SIZE * Math.abs(scale) * CATCH_RANGE;
        const frames = replay.frames;
        const catcherAt = (t) => {
            if (!frames.length) return { x: WIDTH / 2, dash: false };
            let lo = 0, hi = frames.length - 1;
            if (frames[0].t >= t) return { x: frames[0].x, dash: !!(frames[0].keys & 1) };
            while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid - 1; }
            const a = frames[lo], b = frames[Math.min(lo + 1, frames.length - 1)];
            const x = b.t > a.t ? a.x + ((b.x - a.x) * (t - a.t)) / (b.t - a.t) : a.x;
            return { x: Math.min(WIDTH, Math.max(0, x)), dash: !!(a.keys & 1) };
        };
        // judgements, combo, accuracy over time
        for (const o of flat) {
            const c = catcherAt(o.time);
            o.edge = Math.abs(o.ex - c.x) - catchWidth / 2; // > 0: how far outside the plate
            o.caught = o.edge <= 0;
        }
        /* A replay keeps the catcher only every few ms, with whole-ms times (lazer's export rounds them), so an
           object the game caught by a hair can come out a fraction of a pixel outside here (2026-12-17: one tiny
           droplet 0.46 px out in an SS). Where the game's own counts say more were caught, the misses closest to
           the plate edge, within EDGE px, are counted as caught, never more than the difference. And the other way
           (2026-12-19: 45 of 87 stable replays), only for the player (both, from prep.alignToGame, which
           js/event/game-judge.js align calls; the event's scoring settles on its own): where the game missed more,
           the catches closest to the edge, within EDGE px inside, are counted as missed. */
        const EDGE = 2;
        const settle = (kinds, gameMissed, both) => {
            if (!(gameMissed >= 0)) return;
            const missed = flat.filter((o) => kinds.includes(o.kind) && !o.caught);
            const extra = missed.length - gameMissed;
            if (extra > 0) missed.filter((o) => o.edge <= EDGE).sort((x, y) => x.edge - y.edge).slice(0, extra).forEach((o) => { o.caught = true; o.settled = true; });
            else if (extra < 0 && both) {
                flat.filter((o) => kinds.includes(o.kind) && o.caught && o.edge >= -EDGE).sort((x, y) => y.edge - x.edge)
                    .slice(0, -extra).forEach((o) => { o.caught = false; o.settled = true; });
            }
        };
        settle(['tiny'], replay.nKatu);
        settle(['fruit', 'droplet'], replay.nMiss);
        // the running totals; run again by alignToGame (the player)
        const totals = () => {
        const counts = { FRUIT: 0, DROP: 0, TINY: 0, TINYMISS: 0, MISS: 0, BANANA: 0 };
        let combo = 0, best = 0, hit = 0, total = 0, lMiss = 0, rMiss = 0;
        for (const o of flat) {
            if (o.kind === 'banana') { if (o.caught) counts.BANANA++; }
            else if (o.kind === 'tiny') { counts[o.caught ? 'TINY' : 'TINYMISS']++; total++; if (o.caught) hit++; }
            else {
                if (o.caught) { counts[o.kind === 'fruit' ? 'FRUIT' : 'DROP']++; combo++; hit++; }
                else { counts.MISS++; combo = 0; if (o.ex < WIDTH / 2) lMiss++; else rMiss++; }
                total++;
            }
            best = Math.max(best, combo);
            o.bestAfter = best;
            o.comboAfter = combo;
            o.accAfter = total ? hit / total : 1;
            o.countsAfter = { ...counts };
            o.lMissAfter = lMiss;
            o.rMissAfter = rMiss;
        }
        return { counts, bestCombo: best };
        };
        const { counts, bestCombo: best } = totals();
        const retotal = function () { Object.assign(this, totals()); };
        const alignToGame = function () { settle(['tiny'], replay.nKatu, true); settle(['fruit', 'droplet'], replay.nMiss, true); this.retotal(); };
        const rate = mods & (MOD.DT | MOD.NC) ? 1.5 : mods & MOD.HT ? 0.75 : 1;
        const lastTime = flat.length ? flat[flat.length - 1].time : 0;
        const kiai = map.timing.filter((tp) => tp.uninherited || true).map((tp) => ({ time: tp.time, kiai: !!tp.kiai }));
        const notes = flat; // the player's generic code reads .notes for the first object time
        // the map's own combo colours, which osu! uses before the skin's (unless "ignore beatmap skins")
        const mapColours = (map.colours || []).filter((c) => c.length >= 3 && c.every(Number.isFinite)).map((c) => `rgba(${c[0]},${c[1]},${c[2]},1)`);
        return { mode: 2, retotal, alignToGame, mapColours, flat, notes, counts, bestCombo: best, catcherAt, catchWidth, scale, diff, preempt: preemptFor(diff.ar), rate, lastTime, kiai, hidden: !!(mods & 8), flashlight: !!(mods & 1024) };
    }

    function eventBefore(prep, t) {
        const f = prep.flat;
        let lo = 0, hi = f.length - 1, ans = -1;
        while (lo <= hi) { const mid = (lo + hi) >> 1; if (f[mid].time <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
        return ans;
    }

    function kiaiAt(prep, t) {
        let on = false;
        for (const k of prep.kiai) { if (k.time > t) break; on = k.kiai; }
        return on;
    }

    const DEFAULT_COMBO = ['#ffc04d', '#80d4ff', '#c38cff', '#ff7aa8'];
    const FRUIT_NAMES = ['pear', 'grapes', 'apple', 'orange'];

    /* One frame at song time t. Everything here is worked out from t, so
       seeking anywhere draws the same picture:
       - objects fall from the top of the view to the plate over the
         approach time (AR), across the whole width (no frame to spill out of);
       - caught fruit and droplets pile up on the plate and ride with it,
         explode when the last object of the combo is caught, and fall off
         when one is missed;
       - a catch throws a short beam of light in the object's colour;
       - while hyperdashing the catcher leaves red after-images;
       - the combo rides above the catcher.
       view: { w, h, bg, bgDim, skin (catch skin config | null) } */
    function drawCatch(ctx, view, prep, t) {
        const { w, h } = view;
        const skin = view.skin || prep.defaultSkin || null; // no visitor skin: osu!'s default
        ctx.save();
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, w, h);
        if (view.parallax) { const c = prep.catcherAt(t); view.par = c ? { x: Math.max(-1, Math.min(1, c.x / 256 - 1)), y: 0 } : null; }
        window.replayDrawBg(ctx, view, w, h, t);
        // osu!'s scale: the screen is 480 osu! pixels tall (as in osu!stable),
        // the 512-wide field centred, the plate low in the view
        // side by side (view.fitWidth) the field takes its half's whole width
        const k = view.fitWidth ? Math.min(h / 480, (w * 0.99) / WIDTH) : Math.min(h / 480, (w * 0.96) / (WIDTH + 80));
        const ox = (w - WIDTH * k) / 2;
        const plateY = h * 0.86;
        const fruitR = 32 * Math.abs(prep.scale) * k;
        const colours = !view.ignoreMapSkin && prep.mapColours && prep.mapColours.length ? prep.mapColours : skin && skin.combo && skin.combo.length ? skin.combo : DEFAULT_COMBO;
        const hyperColour = (skin && skin.hyperFruit) || 'rgba(255,40,40,0.9)';
        const yOf = (time) => plateY - ((time - t) / prep.preempt) * plateY;
        const radiusOf = (o) => fruitR * (o.kind === 'droplet' ? 0.8 : o.kind === 'tiny' ? 0.4 : 1);
        const colourOf = (o) => (o.kind === 'banana' ? bananaLook(o).colour : colours[o.combo % colours.length]);
        const f = prep.flat;
        const ei = eventBefore(prep, t);
        const c = prep.catcherAt(t);
        const cx = ox + c.x * k;
        const plateHalf = (prep.catchWidth / 2) * k;

        function drawObject(o, x, y, alpha, rot, scale) {
            const r = radiusOf(o) * (scale || 1);
            ctx.globalAlpha = alpha;
            const img = skin && pickImage(skin, o);
            if (o.kind === 'banana' && !img) { drawBanana(ctx, x, y, r * 1.1, rot); ctx.globalAlpha = 1; return; }
            // hyperdash: the object's own shape, a size bigger, in the hyperdash colour, behind it
            if (o.hyper && o.kind !== 'tiny') {
                if (img) {
                    if (!img.base.blank) { // (a blank base in the skin: nothing to tint)
                        const big = r * 2 * 1.2;
                        ctx.save();
                        ctx.translate(x, y);
                        if (rot) ctx.rotate(rot);
                        drawTinted(ctx, img.base, -big / 2, -big / 2, big, big, hyperColour, true);
                        ctx.restore();
                    }
                } else {
                    ctx.beginPath();
                    ctx.arc(x, y, r * 1.2, 0, Math.PI * 2);
                    ctx.fillStyle = hyperColour;
                    ctx.fill();
                }
            }
            if (img) {
                const size = r * 2;
                ctx.save();
                ctx.translate(x, y);
                if (rot) ctx.rotate(rot);
                if (!img.base.blank) drawTinted(ctx, img.base, -size / 2, -size / 2, size, size, o.kind === 'banana' ? bananaLook(o).colour : colourOf(o));
                if (img.overlay && !img.overlay.blank) ctx.drawImage(img.overlay.bmp, -size / 2, -size / 2, size, size);
                ctx.restore();
            } else {
                ctx.beginPath();
                ctx.arc(x, y, r, 0, Math.PI * 2);
                ctx.fillStyle = colourOf(o);
                ctx.fill();
                if (o.kind === 'fruit') { ctx.lineWidth = Math.max(1.5, r * 0.14); ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.stroke(); }
            }
            ctx.globalAlpha = 1;
        }

        // falling objects: later ones underneath
        let i = eventBefore(prep, t - 400) + 1;
        const visible = [];
        for (; i < f.length && f[i].time <= t + prep.preempt; i++) visible.push(f[i]);
        for (let j = visible.length - 1; j >= 0; j--) {
            const o = visible[j];
            if (o.caught && o.time <= t) continue;
            const y = yOf(o.time);
            if (y > h + 60) continue;
            let alpha = 1;
            // HD: gone by the time it is a little past halfway down (checked against replayviewer.com):
            // full until 40% of the fall, fading out by 60%, nothing near the plate
            if (prep.hidden) { const done = 1 - (o.time - t) / prep.preempt; alpha = done < 0.4 ? 1 : Math.max(0, 1 - (done - 0.4) / 0.2); }
            if (o.time < t) alpha *= Math.max(0, 1 - (t - o.time) / 400); // a miss keeps falling, fading
            if (o.kind === 'banana') {
                // osu!lazer's DrawableBanana: from a random size (0.6 to 2.2) and angle down to
                // 0.6 and another angle as it falls; a missed one keeps going
                const L = bananaLook(o);
                const q = 1 - (o.time - t) / prep.preempt;
                drawObject(o, ox + o.ex * k, y, alpha, ((L.a0 + (L.a1 - L.a0) * q) * Math.PI) / 180, Math.abs(L.s0 + (0.6 - L.s0) * q));
                continue;
            }
            const spin = o.kind === 'droplet' || o.kind === 'tiny' ? (o.time - t) / 300 : tiltOf(o);
            drawObject(o, ox + o.ex * k, y, alpha, spin);
        }

        // what is on the plate now, and what is exploding / falling off
        const pile = [];
        let gone = null; // { kind: 'explode' | 'drop', at, items }
        for (let j = ei; j >= 0 && pile.length < 40; j--) {
            const o = f[j];
            if (o.kind === 'tiny') continue;
            if (o.kind === 'banana') {
                if (o.lastInCombo) { if (t - o.time < 1000) gone = { kind: 'explode', at: o.time, items: collectBefore(f, j + 1) }; break; }
                if (o.caught) pile.push(o);
                continue;
            }
            if (!o.caught) { // a miss: what was on the plate fell off
                if (t - o.time < 750) { gone = { kind: 'drop', at: o.time, items: collectBefore(f, j) }; }
                break;
            }
            if (o.lastInCombo) { // the combo ended here: the pile exploded at that moment
                // (it keeps flying for its whole second even once the next combo is landing)
                if (t - o.time < 1000) gone = { kind: 'explode', at: o.time, items: collectBefore(f, j + 1) };
                break;
            }
            pile.push(o);
        }
        /* the hit lighting, as osu! draws it (lazer's LegacyHitExplosion, after stable): two
           additive glows in the object's colour, turned upright, standing on the plate where
           the object landed, at half size in the catcher's units:
           - scoreboard-explosion-2 (fruit only): shoots up to 16x its width times
             clamp(combo / 200, 0.35, 1.125) in 160 ms (out), 0.9 -> 1.1 wide, fading over 300 ms;
           - scoreboard-explosion-1: 0.9 tall, 1 -> 1.3 wide over 500 ms (out), fading over 700 ms */
        const ex1 = skin && skin.explosion2, ex2 = skin && skin.explosion1;
        const cu0 = k * Math.abs(prep.scale || 1) * 0.5;
        /* the lighting belongs to the catcher (osu! adds it to the catcher, friends' stable recordings 2026-12-14):
           it stays where the object landed ON the plate and moves along with the catcher, with a slight
           fixed random sideways offset per object */
        const plateAt = (o) => {
            const half = (BASE_SIZE / 2) * Math.abs(prep.scale || 1) * k;
            const jit = ((((o.time * 9301 + 49297) % 233280) / 233280) - 0.5) * 12 * cu0;
            return [cx + Math.max(-half, Math.min(half, (o.ex - prep.catcherAt(o.time).x) * k)) + jit, cx];
        };
        const glow = (img, x, y, len, wid, a, colour) => {
            if (!img || a <= 0) return;
            // the image's left edge (its bright side) on the plate, its width pointing up
            ctx.save();
            ctx.globalAlpha = a;
            ctx.translate(x, y);
            ctx.rotate(-Math.PI / 2);
            const iw = img.bmp.width * img.s * len, ih = img.bmp.height * img.s * wid;
            drawTinted(ctx, img, 0, -ih / 2, iw, ih, colour);
            ctx.restore();
        };
        if ((view.hud === 'game' || view.hud === 'custom') && (ex1 || ex2)) {
            ctx.globalCompositeOperation = 'lighter';
            for (let j = ei; j >= 0 && t - f[j].time < 700; j--) {
                const o = f[j];
                if (!o.caught || o.kind === 'tiny') continue;
                const dt = t - o.time;
                const [x] = plateAt(o);
                const y = plateY; // the catcher's top edge, where osu! stands the lighting
                const colour = colourOf(o);
                // the tall beam only for fruit (not droplets or bananas): those get just the glow on the plate
                if (o.kind === 'fruit' && dt < 300) {
                    const sc = Math.max(0.35, Math.min(1.125, (o.comboAfter || 0) / 200));
                    const q = 1 - Math.pow(1 - Math.min(1, dt / 160), 3);
                    glow(ex1, x, y, (1 + (16 * sc - 1) * q) * cu0, (0.9 + 0.2 * q) * cu0, 1 - dt / 300, colour);
                }
                const q2 = 1 - Math.pow(1 - Math.min(1, dt / 500), 3);
                glow(ex2, x, y, 0.9 * cu0, (1 + 0.3 * q2) * cu0, 1 - dt / 700, colour);
            }
        } else {
            // 資訊模式 (or a skin that hides both): the plain light beams
            ctx.globalCompositeOperation = 'lighter';
            for (let j = ei; j >= 0 && t - f[j].time < 260; j--) {
                const o = f[j];
                if (!o.caught || o.kind === 'banana') continue;
                const a = 1 - (t - o.time) / 260;
                const x = ox + o.ex * k;
                const bw = radiusOf(o) * (o.kind === 'tiny' ? 1.6 : 1.2);
                const g = ctx.createLinearGradient(0, plateY - h * 0.35, 0, plateY);
                g.addColorStop(0, 'rgba(255,255,255,0)');
                g.addColorStop(1, colourOf(o));
                ctx.globalAlpha = a * (o.kind === 'tiny' ? 0.35 : 0.6);
                ctx.fillStyle = g;
                ctx.fillRect(x - bw / 2, plateY - h * 0.35, bw, h * 0.35);
            }
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';

        // hyperdash after-images behind the catcher
        let lastPalpable = null;
        for (let j = ei; j >= 0; j--) { const o = f[j]; if (o.kind === 'fruit' || o.kind === 'droplet') { lastPalpable = o; break; } }
        const hyperActive = lastPalpable && lastPalpable.caught && lastPalpable.hyper;
        const catcherPick = skin && (lastPalpable && !lastPalpable.caught && t - lastPalpable.time < 600 ? skin.catcherFail : kiaiAt(prep, t) ? skin.catcherKiai : skin.catcherIdle);
        // a blank catcher in the skin hides it (and its trails); our plate only without a skin image at all
        const catcherHidden = !!(catcherPick && catcherPick.blank);
        const catcherImg = catcherHidden ? null : catcherPick;
        // the catcher sprite is as wide as the catcher (106.75 × its scale), height in proportion
        const catcherSize = (img) => { const iw = BASE_SIZE * Math.abs(prep.scale) * k; return [iw, (iw * img.bmp.height) / img.bmp.width]; };
        /* trails and after-images (osu!lazer's CatcherArea / CatcherTrail, after stable):
           while dash is held or hyperdashing, a copy of the catcher every 16 ms at 0.4, fading
           out over 800 ms (OutQuint); a dash's copies as they are, a hyperdash's in HyperDash.
           As a hyperdash starts, one after-image rising 10 and growing 0.95 -> 1.2 as it fades
           over 1200 ms, in HyperDashAfterImage. The catcher itself turns HyperDash while it
           hyperdashes (180 ms in and out). */
        const hyper = hyperSpans(prep);
        const hyperAt = (tt) => hyper.find((sp) => tt >= sp.start && tt < sp.end) || null;
        const hdRgb = (skin && skin.hyperDash) || [255, 0, 0];
        const afterRgb = (skin && skin.hyperAfter) || hdRgb;
        const hdA = skin && skin.hyperDashA != null ? skin.hyperDashA : 1;
        const afterA = skin && skin.hyperAfterA != null ? skin.hyperAfterA : 1;
        const drawCopy = (img, gx, face, sc, dy, tint) => {
            const [iw, ih] = catcherSize(img);
            ctx.save(); ctx.translate(gx, plateY + dy); ctx.scale(face * sc, sc);
            drawTinted(ctx, img, -iw / 2, 0, iw, ih, tint);
            ctx.restore();
        };
        if (catcherImg) {
            for (let n = 50; n >= 1; n--) {
                const ts = Math.floor(t / 16) * 16 - (n - 1) * 16;
                const age = t - ts;
                if (age >= 800 || age < 0) continue;
                const hs = hyperAt(ts);
                if (!hs && !prep.catcherAt(ts).dash) continue;
                const a = 0.4 * Math.pow(1 - age / 800, 5);
                if (a < 0.004) continue;
                ctx.globalAlpha = a * (hs ? hdA : 1);
                drawCopy(catcherImg, ox + prep.catcherAt(ts).x * k, facingAt(prep, ts), 1, 0, hs ? `rgb(${hdRgb.join(',')})` : null);
            }
            for (const sp of hyper) {
                const age = t - sp.start;
                if (age < 0 || age >= 1200) continue;
                const q = age / 1200, ein = q * q;
                ctx.globalAlpha = (1 - q) * afterA;
                if (ctx.globalAlpha <= 0) continue;
                drawCopy(catcherImg, ox + prep.catcherAt(sp.start).x * k, facingAt(prep, sp.start), 0.95 + (1.2 - 0.95) * ein, -10 * k * ein, `rgb(${afterRgb.join(',')})`);
            }
            ctx.globalAlpha = 1;
        }

        // the catcher
        if (catcherImg) {
            const [iw, ih] = catcherSize(catcherImg);
            // how far into HyperDash colour: in over 180 ms from a start, out over 180 from an end
            let mix = 0;
            for (const sp of hyper) {
                if (t < sp.start) break;
                const qin = 1 - Math.pow(1 - Math.min(1, (t - sp.start) / 180), 5);
                mix = t < sp.end ? qin : Math.min(qin, Math.pow(1 - Math.min(1, (t - sp.end) / 180), 5));
            }
            mix = Math.round(mix * 10) / 10; // ten steps (each tint is a cached canvas)
            const tint = mix > 0 ? `rgb(${hdRgb.map((v) => Math.round(255 + (v - 255) * mix)).join(',')})` : null;
            ctx.save();
            ctx.translate(cx, plateY);
            ctx.scale(facingAt(prep, t), 1);
            drawTinted(ctx, catcherImg, -iw / 2, 0, iw, ih, tint);
            ctx.restore();
        } else if (!catcherHidden) {
            ctx.fillStyle = hyperActive ? '#ff5050' : c.dash ? '#ffd166' : '#f472b6';
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(cx - plateHalf, plateY, plateHalf * 2, Math.max(10, 14 * k), 6 * k); else ctx.rect(cx - plateHalf, plateY, plateHalf * 2, 14 * k);
            ctx.fill();
        }

        // the pile, riding with the plate. HD: nothing stays on the plate (osu!'s Hidden turns that off)
        if (prep.hidden) { pile.length = 0; gone = null; }
        // caught objects sit on the plate at half size, where they landed on it
        // where the plate really starts: skins often leave transparent space above it
        const plateTop = catcherImg ? plateY + topPadding(catcherImg.bmp) * catcherSize(catcherImg)[1] : plateY;
        const place = (o, idx, catcherX) => {
            const off = Math.max(-plateHalf, Math.min(plateHalf, (o.ex - prep.catcherAt(o.time).x) * k));
            const r = radiusOf(o) * pileLook(o).scale;
            const lift = ((idx * 37) % 7) / 7;
            return { x: catcherX + off, y: plateTop - r * (0.8 + lift * 0.35) };
        };
        for (let n = pile.length - 1; n >= 0; n--) {
            const p = place(pile[n], n, cx);
            const pl = pileLook(pile[n]);
            drawObject(pile[n], p.x, p.y, 1, pl.rot, pl.scale);
        }
        /* the pile leaving the plate, as osu! animates it (lazer's Catcher, matching stable):
           explode (the combo's last object caught): each piece flies out sideways to 6x
           its distance from the plate's middle over 1 s, rising 50 then falling to 50 below
           where it sat (250 ms out-sine, then 500 ms in-sine), fading out over 750 ms;
           drop (a miss): falls 75 over 750 ms (in-sine) and fades. They stay where it
           happened; the catcher moves on without them. */
        if (gone) {
            const dt = t - gone.at;
            const atX = ox + prep.catcherAt(gone.at).x * k;
            const cu = k * Math.abs(prep.scale || 1); // the catcher's own units on screen
            gone.items.forEach((o, n) => {
                const base = place(o, n, atX);
                let x = base.x, y = base.y, a;
                if (gone.kind === 'explode') {
                    x += (base.x - atX) * 6 * Math.min(1, dt / 1000);
                    if (dt < 250) y -= 50 * cu * Math.sin((dt / 250) * Math.PI / 2);
                    else y += (-50 + 100 * (1 - Math.cos((Math.min(1, (dt - 250) / 500) * Math.PI) / 2))) * cu;
                    a = 1 - dt / 750;
                } else {
                    y += 75 * cu * (1 - Math.cos((Math.min(1, dt / 750) * Math.PI) / 2));
                    a = 1 - dt / 750;
                }
                if (a > 0) { const pl = pileLook(o); drawObject(o, x, y, a, pl.rot, pl.scale); }
            });
        }

        // FL: dark but for a circle around the plate, smaller with combo
        if (prep.flashlight) {
            const flScale = (combo) => (combo >= 200 ? 0.75 : combo >= 100 ? 0.875 : 1);
            const eFl = eventBefore(prep, t);
            const R = 250 * k * flScale(eFl >= 0 ? prep.flat[eFl].comboAfter || 0 : 0);
            const g = ctx.createRadialGradient(cx, plateY, R * 0.7, cx, plateY, R);
            g.addColorStop(0, 'rgba(0,0,0,0)');
            g.addColorStop(1, 'rgba(0,0,0,1)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
            ctx.fillStyle = '#000';
            ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.arc(cx, plateY, R, 0, Math.PI * 2, true); ctx.fill();
        }

        // stable's colour meter at the bottom (js/replay/hitmeter.js): fruit blue, droplets
        // green, tiny droplets orange, a missed fruit or droplet red; bananas don't count
        if (window.replayHitMeter) {
            if (!prep.meterHits) {
                const COL = { fruit: [50, 188, 231], droplet: [87, 227, 19], tiny: [218, 174, 70] };
                prep.meterHits = f.filter((o) => (o.kind === 'fruit' || o.kind === 'droplet' || o.kind === 'tiny') && (o.caught || o.kind !== 'tiny'))
                    .map((o) => ({ t: o.time, colour: o.caught ? COL[o.kind] : [255, 40, 40] }));
            }
            window.replayHitMeter.queue(ctx, view, { kind: 'colour', cx: w / 2, h, t, size: 1, hits: prep.meterHits });
        }

        // combo above the catcher
        const last = ei >= 0 ? f[ei] : null;
        const combo = last ? last.comboAfter : 0;
        if (combo > 0) {
            const cs = 0.6; // stable's size (the old ⚙ default, which matched stable's footage)
            const cy = plateY - h * 0.38;
            ctx.save(); // a soft shadow so the number reads on bright backgrounds
            ctx.shadowColor = 'rgba(0,0,0,0.75)';
            ctx.shadowBlur = 6;
            /* the number itself pops on each catch (lazer's LegacyCatchComboCounter, friends' stable recordings
               2026-12-14): 1.5x shrinking to 0.8x over 250 ms (out), then back to 1x over 200 ms (in) */
            const since0 = last ? t - last.time : 1e9;
            let pop = 1;
            if ((view.hud === 'game' || view.hud === 'custom') && last && last.caught && since0 >= 0 && since0 < 450) {
                if (since0 < 250) pop = 1.5 - 0.7 * (1 - Math.pow(1 - since0 / 250, 3));
                else { const q = (since0 - 250) / 200; pop = 0.8 + 0.2 * q * q * q; }
            }
            if (skin && skin.comboDigits) {
                const ds = String(combo).split('').map((d) => skin.comboDigits[Number(d)]);
                // 遊戲畫面: stable's size (about 7% of the screen's height at the default size)
                const dk = (view.hud === 'game' || view.hud === 'custom') ? (h * 0.09 * (cs / 0.6)) / (ds[0].bmp.height * ds[0].s) : (h / 480) * cs * 0.8;
                const widths = ds.map((d) => d.bmp.width * d.s * dk);
                const gap = -(skin.comboOverlap || 0) * dk;
                const total = widths.reduce((a, b) => a + b, 0) + gap * (ds.length - 1);
                const drawDigits = (sc, colour) => {
                    let dx = cx - (total * sc) / 2;
                    ds.forEach((d, n) => { const dh = d.bmp.height * d.s * dk * sc; drawTinted(ctx, d, dx, cy - dh / 2, widths[n] * sc, dh, colour); dx += (widths[n] + gap) * sc; });
                };
                drawDigits(pop);
                // and as stable, a glowing copy on each catch (osu!lazer's LegacyCatchComboCounter
                // "explosion"): additive at 0.65, tinted with the caught fruit's combo colour, from
                // 1.5x out to 1.9x over 400 ms (ease out) as it fades, so it rings the white number
                // rather than colouring it
                const sinceCatch = last ? t - last.time : 1e9;
                if ((view.hud === 'game' || view.hud === 'custom') && last && last.caught && sinceCatch >= 0 && sinceCatch < 400) {
                    const p = sinceCatch / 400;
                    ctx.shadowBlur = 0;
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.globalAlpha = 0.65 * (1 - p);
                    drawDigits(1.5 + 0.4 * (1 - Math.pow(1 - p, 3)), colourOf(last));
                    ctx.globalCompositeOperation = 'source-over';
                    ctx.globalAlpha = 1;
                }
            } else {
                ctx.fillStyle = 'rgba(255,255,255,0.9)';
                ctx.font = `800 ${Math.round(h * 0.045 * cs * pop)}px system-ui, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(String(combo), cx, cy);
            }
            ctx.restore();
        }
        ctx.restore();
        return {
            combo,
            best: last ? last.bestAfter || 0 : 0,
            acc: last ? last.accAfter : 1,
            counts: last ? last.countsAfter : { FRUIT: 0, DROP: 0, TINY: 0, TINYMISS: 0, MISS: 0 },
            ur: 0,
            lMiss: 0,
            rMiss: 0,
        };
    }

    // banana yellows, as in osu!lazer (one of three per banana)
    const BANANA_COLOURS = ['rgb(255,240,0)', 'rgb(255,192,0)', 'rgb(214,221,28)'];

    /* Which way the catcher faces at time t: the way it last moved (as in the
       game, the sprite is mirrored when moving left and stays that way until
       it moves right again). Looks back at most 8 s. */
    function facingAt(prep, t) {
        let x = prep.catcherAt(t).x;
        for (let back = 16; back <= 8000; back += 16) {
            const px = prep.catcherAt(t - back).x;
            if (Math.abs(px - x) > 0.5) return px > x ? -1 : 1;
        }
        return 1;
    }

    /* The share of an image's height above its first solid row (looked for
       in the middle third, where the plate is), worked out once per image. */
    const padCache = new WeakMap();
    function topPadding(bmp) {
        if (padCache.has(bmp)) return padCache.get(bmp);
        let pad = 0;
        try {
            const c = document.createElement('canvas');
            c.width = bmp.width; c.height = bmp.height;
            const g = c.getContext('2d', { willReadFrequently: true });
            g.drawImage(bmp, 0, 0);
            const x0 = Math.floor(bmp.width / 3), w = Math.max(1, Math.floor(bmp.width / 3));
            const d = g.getImageData(x0, 0, w, bmp.height).data;
            outer: for (let y = 0; y < bmp.height; y++) {
                for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 60) { pad = y / bmp.height; break outer; }
            }
        } catch { pad = 0; }
        padCache.set(bmp, pad);
        return pad;
    }

    /* osu!'s StatelessRNG (osu!lazer, MIT): a number from a seed and a series, the same every
       time. A banana's seed is its start time, whole milliseconds. */
    const M64 = (1n << 64n) - 1n;
    function rngULong(seed, series) {
        let x = ((BigInt(series >>> 0) << 32n) | BigInt(seed >>> 0)) ^ 0x12345678n;
        x ^= x >> 33n; x = (x * 0xff51afd7ed558ccdn) & M64;
        x ^= x >> 33n; x = (x * 0xc4ceb9fe1a85ec53n) & M64;
        x ^= x >> 33n;
        return x;
    }
    const rngSingle = (seed, series) => Number(rngULong(seed, series) & 0xffffffn) / 16777216;
    // a banana's colour, starting size and angles (lazer's Banana and DrawableBanana)
    function bananaLook(o) {
        if (!o.look) {
            const seed = Math.trunc(o.time);
            o.look = {
                colour: BANANA_COLOURS[Number(rngULong(seed, 0) % 3n)],
                s0: 0.6 + 1.6 * rngSingle(seed, 3),
                a0: 180 * (rngSingle(seed, 1) * 2 - 1),
                a1: 180 * (rngSingle(seed, 2) * 2 - 1),
            };
        }
        return o.look;
    }
    // how a caught object sits on the plate: half size; a banana keeps the size (0.6) and
    // angle it was caught at
    function pileLook(o) {
        if (o.kind === 'banana') return { rot: (bananaLook(o).a1 * Math.PI) / 180, scale: 0.3 };
        return { rot: tiltOf(o), scale: 0.5 };
    }

    // a fruit's fixed tilt, ±12°, the same every time it is drawn
    function tiltOf(o) {
        const x = Math.sin(o.time * 12.9898 + o.ex * 78.233) * 43758.5453;
        return ((x - Math.floor(x)) - 0.5) * 0.42;
    }

    // the caught fruit/droplets of the combo that ends at index end-1
    function collectBefore(f, end) {
        const out = [];
        for (let j = end - 1; j >= 0 && out.length < 40; j--) {
            const o = f[j];
            if (o.kind === 'tiny') continue;
            if (o.lastInCombo && j !== end - 1) break;
            if (o.kind === 'banana') { if (o.caught) out.push(o); continue; }
            if (!o.caught) break;
            out.push(o);
        }
        return out;
    }

    // a banana, drawn (skins without a banana image)
    function drawBanana(ctx, x, y, r, rot) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot || 0);
        ctx.beginPath();
        ctx.moveTo(-r, -r * 0.2);
        ctx.quadraticCurveTo(0, r * 1.05, r, -r * 0.2);
        ctx.quadraticCurveTo(0, r * 0.45, -r, -r * 0.2);
        ctx.closePath();
        ctx.fillStyle = '#ffd84d';
        ctx.fill();
        ctx.lineWidth = Math.max(1, r * 0.08);
        ctx.strokeStyle = '#b8860b';
        ctx.stroke();
        ctx.fillStyle = '#5a3d0a';
        ctx.beginPath(); ctx.arc(-r * 0.98, -r * 0.2, r * 0.09, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.98, -r * 0.2, r * 0.09, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    // the skin's image for an object; null (our own drawing, as osu! falls back
    // to its default) when the skin has no base image for it. A blank base
    // ({ blank: true }) still counts: the object is then drawn as nothing (but its overlay)
    function pickImage(skin, o) {
        const img = o.kind === 'banana' ? skin.banana : o.kind === 'droplet' || o.kind === 'tiny' ? skin.drop : skin.fruits[o.parent % 4];
        return img && img.base ? img : null;
    }

    // the fruit image tinted with its combo colour (the overlay stays as is)
    const tintCache = new Map();
    function drawTinted(ctx, img, x, y, w, h, colour) {
        if (!colour) { ctx.drawImage(img.bmp, x, y, w, h); return; }
        const key = img.bmp;
        let byColour = tintCache.get(key);
        if (!byColour) { byColour = new Map(); tintCache.set(key, byColour); }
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

    window.replayCatch = { prepareCatch, drawCatch, convert, JUDGE, JUDGE_COLOR, LegacyRandom, MOD };
})();
