/* ===== Server event: judging the way the player's own game did =====
   Owner 2026-12-17: the counts the event shows (300/100/50/miss…, combo,
   accuracy) must be exactly the game's own, or players are confused. Each
   replay is judged by the rules of the game and scoring that made it:
     - osu!stable without ScoreV2 ("v1"), osu!stable with ScoreV2 ("v2"),
     - osu!lazer ("lazer": a replay whose version is 30000000 or more).
   Sources: the osu! wiki judgement pages (which quote stable's own code) and
   osu!lazer (ppy/osu, MIT), e.g. ManiaHitWindows, DrawableHoldNote*.

   Then settle(): a few judgements that sit within 2 ms of a window's edge
   are moved to the side the game recorded (the replay file keeps the game's
   own counts). Frame times in a replay are rounded, so the game itself saw
   those hits a fraction of a millisecond away from where the file says.
   Only as many are moved as the counts differ, and only edge cases; a replay
   that still differs is flagged for the owner (scripts/event-score.mjs).

   gameJudge.mania(map, replay) -> { items, rules }
     items: [{ t, r, near }] in the order judged; near(δ) lists the results the
     item gets with its timings moved by up to δ ms.
   gameJudge.settle(items, gameCounts) -> how many were moved */
(function () {
    const V2 = 1 << 29, MR = 1 << 30;
    const MOD = { EZ: 2, HR: 16, DT: 64, HT: 256, NC: 512 };
    const rulesOf = (replay) => ((replay.version || 0) >= 30000000 ? 'lazer' : (replay.mods >>> 0) & V2 ? 'v2' : 'v1');
    const rateOf = (mods) => (mods & (MOD.DT | MOD.NC) ? 1.5 : mods & MOD.HT ? 0.75 : 1);
    const range = (d, lo, mid, hi) => (d > 5 ? mid + ((hi - mid) * (d - 5)) / 5 : d < 5 ? mid - ((mid - lo) * (5 - d)) / 5 : mid);

    /* ---------- osu!mania ---------- */
    const MANIA_ORDER = ['MAX', '300', '200', '100', '50'];
    // whole-ms windows (a hit counts when its rounded error is at most the window)
    function maniaWindows(map, mods, rules) {
        const od = map.od;
        const convert = map.mode !== 3;
        let base;
        if (rules === 'v1') {
            const inv = Math.min(10, Math.max(0, 10 - od));
            base = convert
                ? { MAX: 16, 300: Math.round(od) > 4 ? 34 : 47, 200: Math.round(od) > 4 ? 67 : 77, 100: 97, 50: 121, MISS: 158 }
                : { MAX: 16, 300: 34 + 3 * inv, 200: 67 + 3 * inv, 100: 97 + 3 * inv, 50: 121 + 3 * inv, MISS: 158 + 3 * inv };
        } else {
            base = { MAX: range(od, 22.4, 19.4, 13.9), 300: range(od, 64, 49, 34), 200: range(od, 97, 82, 67), 100: range(od, 127, 112, 97), 50: range(od, 151, 136, 121), MISS: range(od, 188, 173, 158) };
        }
        // windows stay the same in real time, so in song time they scale with the rate; HR makes them 1.4× tighter, EZ 1.4× looser
        const k = rateOf(mods) / (mods & MOD.HR ? 1.4 : mods & MOD.EZ ? 1 / 1.4 : 1);
        const w = {};
        for (const [j, v] of Object.entries(base)) w[j] = Math.floor(v * k);
        return w;
    }
    // a single press: early past the 50 window is a miss; late past `late` the note was already missed
    const noteResult = (off, w) => {
        const a = Math.round(Math.abs(off));
        if (off < 0 && a > w[50]) return 'MISS';
        for (const j of MANIA_ORDER) if (a <= w[j]) return j;
        return 'MISS';
    };
    // osu!stable (no ScoreV2): one judgement for a long note from the press and the release together
    function holdV1(h, t, w) {
        h = Math.round(Math.abs(h)); t = Math.round(Math.abs(t));
        const s = h + t;
        if (h <= w.MAX * 1.2 && s <= w.MAX * 2.4) return 'MAX';
        if (h <= w[300] * 1.1 && s <= w[300] * 2.2) return '300';
        if (h <= w[200] && s <= w[200] * 2) return '200';
        if (h <= w[100] && s <= w[100] * 2) return '100';
        return '50';
    }
    function mania(map, replay) {
        const mods = replay.mods >>> 0;
        const rules = rulesOf(replay);
        // osu!lazer with Classic (CL) and without ScoreV2: stable's classic windows (lazer ManiaHitWindows),
        // long notes still judged head and tail apart
        const classic = rules === 'lazer' && ((replay.lazer && replay.lazer.mods) || []).some((m) => m.acronym === 'CL') && !((replay.lazer.mods || []).some((m) => m.acronym === 'SV2'));
        const w = maniaWindows(map, mods, classic ? 'v1' : rules);
        // the latest a press still counts: stable has no late 50 (a late 50 is a miss); lazer has
        const late = rules === 'lazer' ? w[50] : w[100];
        const keys = Math.max(1, Math.min(18, Math.round(map.cs)));
        const cols = Array.from({ length: keys }, () => []);
        for (const o of map.objects) {
            let c = Math.max(0, Math.min(keys - 1, Math.floor((o.x * keys) / 512)));
            if (mods & MR) c = keys - 1 - c;
            cols[c].push({ time: o.time, end: o.type & 128 ? o.endTime : null });
        }
        const ev = Array.from({ length: keys }, () => []);
        let prev = 0;
        for (const f of replay.frames) {
            const now = Math.round(f.x) | 0, ch = now ^ prev;
            if (ch) for (let c = 0; c < keys; c++) if (ch & (1 << c)) ev[c].push({ t: f.t, down: !!(now & (1 << c)) });
            prev = now;
        }
        const items = [];
        cols.forEach((notes, c) => {
            const E = ev[c];
            let ei = 0;
            for (const n of notes) {
                let p = null;
                while (ei < E.length) {
                    const e = E[ei];
                    if (!e.down || e.t < n.time - w.MISS) { ei++; continue; }
                    if (e.t > n.time + late) break;
                    p = e.t; ei++; break;
                }
                const h = p == null ? null : p - n.time;
                if (n.end == null) {
                    if (h == null) items.push({ t: n.time + late, r: 'MISS', near: () => [], k: 'note', c, n, h });
                    else items.push({ t: p, r: noteResult(h, w), near: (d) => [noteResult(h - d, w), noteResult(h + d, w)], k: 'note', c, n, h });
                    continue;
                }
                let rel = Infinity;
                for (let k = ei; k < E.length; k++) if (!E[k].down) { rel = E[k].t; break; }
                // presses during the body belong to this hold (picking it up again), never to the next note
                while (ei < E.length && E[ei].t < n.end) ei++;
                // the key down at some moment from a to b (a hold picked up during its body still counts, as a 50)
                const heldIn = (a, b) => { let down = false; for (const e of E) { if (e.t > b) break; if (e.t <= a) down = e.down; else if (e.down) return true; } return down; };
                if (rules === 'v1') {
                    // one judgement (osu! wiki, Judgement/osu!mania); a release later than the tail's 50 window counts
                    // as that late (fitted to stable's own counts: 1729 of the owner's stable replays, 2026-12-18;
                    // with the 100 window, as before, 137 of them were judged over 2% differently, now 5)
                    if (h == null) {
                        // head missed: a 50 only if the key went down during the body and is still down 50-window before
                        // the end (2026-12-18: a key merely down near the end, as before, gave thousands of 50s the game
                        // counts as misses)
                        let down = false, pressed = false;
                        for (const e of E) { if (e.t > n.end) break; if (e.t > n.time && e.down) pressed = true; if (e.t <= n.end - w[50]) down = e.down; }
                        items.push({ t: n.end + w[100], r: pressed && down ? '50' : 'MISS', near: () => [], k: 'hold', c, n, h });
                        continue;
                    }
                    // let go during the body (before the tail's 50 window): a 50 if the key is down again in time, else a miss
                    if (rel < n.end - w[50]) { items.push({ t: n.end + w[100], r: heldIn(n.end - w[50], n.end + w[100]) ? '50' : 'MISS', near: () => [], k: 'hold', c, n, h, tl: rel - n.end }); continue; }
                    const cap = (x) => (x > 0 ? Math.min(x, w[50]) : -x);
                    const tl = rel - n.end;
                    items.push({ t: Math.min(rel, n.end + w[100]), r: holdV1(h, cap(tl), w), near: (d) => [holdV1(h - d, cap(tl), w), holdV1(h + d, cap(tl), w), holdV1(h, cap(tl - d), w), holdV1(h, cap(tl + d), w)], k: 'hold', c, n, h, tl });
                    continue;
                }
                // ScoreV2 and lazer: the head like a note, the tail by its release with 1.5× windows;
                // a hold let go early, or one whose head was missed, can't give the tail more than a 50
                if (h == null) items.push({ t: n.time + late, r: 'MISS', near: () => [], k: 'head', c, n, h });
                else items.push({ t: p, r: noteResult(h, w), near: (d) => [noteResult(h - d, w), noteResult(h + d, w)], k: 'head', c, n, h });
                const pickedUp = heldIn(n.end - w[50] * 1.5, n.end + late * 1.5);
                const tailRes = (x) => {
                    // a missed head: lazer gives the tail at most a 50; stable ScoreV2 judges the tail by its release as
                    // usual once the key is down again (owner's Focus [4K] Blur, NF+V2, 2026-12-18: 25 tails, counts then match)
                    if (h == null || noteResult(h, w) === 'MISS') {
                        if (rules === 'lazer' || !pickedUp) return pickedUp ? '50' : 'MISS';
                        // ... and up to its 50 window late (1.5 × the 50 window), where a hit head would have missed
                        if (rel === Infinity || x > w[50] * 1.5) return 'MISS';
                        return noteResult(x / 1.5, w);
                    }
                    if (rel === Infinity || x / 1.5 > late) return 'MISS'; // held past the tail's last chance
                    const r = noteResult(x / 1.5, w);
                    return r !== 'MISS' && rel < n.end - w[50] * 1.5 ? '50' : r;
                };
                const tl = rel - n.end;
                items.push({ t: Math.min(rel, n.end + late * 1.5), r: tailRes(tl), near: (d) => [tailRes(tl - d), tailRes(tl + d)], k: 'tail', c, n, h, tl });
            }
        });
        items.sort((a, b) => a.t - b.t);
        return { items, rules, windows: w };
    }

    /* ---------- osu! ---------- */
    const STD_RANK = { 300: 3, 100: 2, 50: 1, MISS: 0 };
    const STD_BACK = ['MISS', '50', '100', '300'];
    // osu!stable without ScoreV2: a slider by how many of its parts (head, ticks, repeats, end) were hit;
    // with ScoreV2 and in lazer: by the worse of its head's timing and its parts (a missed head with parts hit is a 50)
    function std(map, replay, given) {
        const rules = rulesOf(replay);
        const classic = ((replay.lazer && replay.lazer.mods) || []).some((m) => m.acronym === 'CL');
        const prep = given || window.replayStd.prepareStd(map, replay);
        const w = prep.windows;
        const headOf = (off) => { const a = Math.abs(off); return a <= w[300] ? '300' : a <= w[100] ? '100' : a <= w[50] ? '50' : 'MISS'; };
        const items = prep.objs.map((o) => {
            const it = { t: o.kind === 'circle' ? o.headAt : o.end || o.time, o };
            if (o.kind === 'spinner') { it.r = o.result || 'MISS'; return it; }
            if (o.kind === 'circle') {
                it.r = o.headResult || 'MISS';
                if (o.offset != null) it.near = (d) => [headOf(o.offset - d), headOf(o.offset + d)];
                return it;
            }
            const parts = o.result || 'MISS';
            // lazer with Classic (CL): the slider by how many of its parts were hit, as in stable without V2
            // (lazer DrawableSlider: ClassicSliderBehaviour); lazer without CL: the slider's own judgement is
            // ignored and its head is judged like a circle
            if (rules === 'v1' || (rules === 'lazer' && classic)) { it.r = parts; return it; }
            if (rules === 'lazer') {
                it.r = o.headResult || 'MISS';
                if (o.offset != null) it.near = (d) => [headOf(o.offset - d), headOf(o.offset + d)];
                return it;
            }
            const v2 = (head) => (head === 'MISS' ? (parts === 'MISS' ? 'MISS' : '50') : STD_BACK[Math.min(STD_RANK[head], STD_RANK[parts])]);
            it.r = v2(o.headResult || 'MISS');
            if (o.offset != null) it.near = (d) => [v2(headOf(o.offset - d)), v2(headOf(o.offset + d))];
            return it;
        });
        return { items, rules, prep };
    }

    /* ---------- osu!taiko ---------- */
    function taiko(map, replay, given) {
        const prep = given || window.replayTaiko.prepareTaiko(map, replay);
        const w = prep.windows;
        const res = (off, right) => { const a = Math.abs(off); return !right || a > w.ok ? 'MISS' : a <= w.great ? '300' : '100'; };
        const items = prep.events.map((e) => {
            const it = { t: e.jt, r: e.result, e };
            if (e.offset != null && e.result !== 'MISS') it.near = (d) => [res(e.offset - d, true), res(e.offset + d, true)];
            else if (e.offset != null && Math.abs(e.offset) > w.ok) it.near = (d) => [res(Math.abs(e.offset) - d, true)];
            return it;
        });
        // ScoreV2 (stable) also gives every drum roll and swell one judgement of its own (checked on the owner's
        // replays 2026-12-17); they are shown with the counts but never scored (event rules: x marks them).
        // It is a 300 even when not every tick or hit was made (2026-12-18: 7/9 rolls and 9/12 swells on DT in the
        // event, and 222 of the owner's 325 V2 replays match the game exactly only this way); one never hit is left a miss
        // (no replay shows what the game gives then)
        const rules = rulesOf(replay);
        if (rules === 'v2') {
            for (const r of prep.rolls) {
                // a roll that ends where it starts (or a hair before: 95 of them in Central Nucleus [my braincell],
                // 2026-12-18) has no ticks in stable and is always a 300; the player's one tick there doesn't count
                if (!(r.end > r.time)) { items.push({ t: r.end, r: '300', x: 'roll' }); continue; }
                items.push({ t: r.end, r: r.ticks.some((k) => k.hit) ? '300' : 'MISS', x: 'roll' });
            }
            for (const s of prep.swells) items.push({ t: s.end, r: s.count ? '300' : 'MISS', x: 'swell' });
            items.sort((p, q) => p.t - q.t);
        }
        return { items, rules, prep };
    }

    /* ---------- settle to the game's own counts ----------
       1. hits within 2 ms of a window's edge (rounded frame times: the game saw them on the other side);
       2. then the closest ones by timing, up to 40 ms;
       3. then, if the counts still differ, the rest is moved without timing.
       With combo (the game's max combo G and each item's combo weight), a move is only taken if it brings
       the longest combo nearer to G or keeps it there: the misses land where the game's combo breaks can be.
       The share judged differently before this (mismatch) is what flags a replay for the owner. */
    function settle(items, game, combo) {
        const have = {};
        for (const it of items) have[it.r] = (have[it.r] || 0) + 1;
        const need = (k) => (game[k] || 0) - (have[k] || 0);
        const move = (it, r) => { have[it.r]--; have[r] = (have[r] || 0) + 1; it.was = it.was || it.r; it.r = r; it.settled = true; };
        const breaks = (r) => r === 'MISS';
        const longest = () => {
            if (combo.longest) return combo.longest();
            let c = 0, best = 0;
            for (const it of items) {
                const wt = combo.weight(it);
                if (!wt) continue;
                c = breaks(it.r) ? 0 : c + wt;
                if (c > best) best = c;
            }
            return best;
        };
        const gap = () => (combo ? Math.abs(longest() - combo.G) : 0);
        // try one move: kept if the combo gets nearer (strict) or stays as near (loose)
        const tryMove = (it, r, strict) => {
            if (!combo || breaks(it.r) === breaks(r)) { move(it, r); return true; }
            const before = gap(), was = it.r;
            it.r = r;
            const after = gap();
            it.r = was;
            if (strict ? after < before : after <= before) { move(it, r); return true; }
            return false;
        };
        let moved = 0, forced = 0;
        for (const D of [2, 40]) {
            const cands = [];
            items.forEach((it, i) => {
                if (!it.near || it.settled) return;
                const seen = new Set([it.r]);
                for (let d = 1; d <= D; d++) for (const r of it.near(d)) if (!seen.has(r)) { seen.add(r); cands.push({ i, r, d }); }
            });
            cands.sort((x, y) => x.d - y.d);
            for (const strict of [true, false]) {
                for (const c of cands) {
                    const it = items[c.i];
                    if (it.settled || need(c.r) <= 0 || need(it.r) >= 0) continue;
                    if (tryMove(it, c.r, strict)) moved++;
                }
            }
        }
        const keys = Object.keys(game);
        const ok = (it, to) => !it.settled && (!it.can || it.can.includes(to));
        for (const from of keys) {
            for (const to of keys) {
                for (const strict of [true, false, null]) {
                    for (let i = items.length - 1; i >= 0 && need(from) < 0 && need(to) > 0; i--) {
                        const it = items[i];
                        if (it.r !== from || !ok(it, to)) continue;
                        if (strict === null) { move(it, to); forced++; } else if (tryMove(it, to, strict)) forced++;
                    }
                }
            }
        }
        return { moved, forced, combo: combo ? longest() : null };
    }

    /* ---------- the replay player (js/replay/*): judge as the game that played it ----------
       The player's own judging follows one set of rules; align() re-judges the prepared replay by its own game's
       rules (stable, stable ScoreV2, lazer, as above), settles to the counts the game wrote into the replay, and
       writes the results back, so the judgements shown, the running counts and the accuracy follow the game and
       end on its own numbers (owner 2026-12-19: the live accuracy ended up to 15% from the results screen).
       Catch settles by the plate edge (js/replay/catch.js alignToGame). Returns false when it left the replay as it was. */
    function align(map, replay, prep) {
        if (!prep || typeof prep.retotal !== 'function') return false;
        if (replay.mode === 0) {
            const g = std(map, replay, prep);
            const game = { 300: replay.n300, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss };
            const itemOf = new Map(g.items.map((it) => [it.o, it]));
            const resultOf = (o) => (itemOf.get(o) || {}).r;
            // the longest combo with the results so far, as the player counts it (js/replay/std.js totals: an early
            // slider head breaks the combo there; eventScoreStd's "early head keeps it" matched stable's max combo
            // in 195 of 250 replays, this in 210, 2026-12-19)
            const longest = () => {
                let c = 0, best = 0;
                for (const e of prep.events) {
                    if (e.combo === 'break') c = 0;
                    else c += e.combo;
                    if (e.count && e.o.kind === 'circle' && resultOf(e.o) === 'MISS') c = 0;
                    if (c > best) best = c;
                }
                return best;
            };
            /* A slider judged by its parts (stable without ScoreV2, lazer with CL) that the game counted lower
               lost a part there that the replay's frames (every ~16 ms) only just kept here. So the settling takes
               the sliders that held on by the least first, and the part they held by the least is then let go,
               which moves the combo as the game's did (kept only if the max combo comes nearer the game's or
               stays as near). */
            const R = prep.radius, frames = replay.frames;
            const partMargin = (o, q) => {
                let i = 0, hi = frames.length - 1;
                while (i < hi) { const m = (i + hi + 1) >> 1; if (frames[m].t <= q.time) i = m; else hi = m - 1; }
                const f = frames[i];
                const b = o.ballAt(Math.max(f.t, o.time));
                const room = (R * 2.4 - Math.hypot(f.x - b.x, f.y - b.y)) / R; // follow circle left, in radii
                let off = Infinity; // how soon tracking stops after it
                for (const e of o.track || []) if (e.t > q.time && !e.on) { off = e.t - q.time; break; }
                return Math.min(room / 0.3, off / 30);
            };
            const byParts = g.rules === 'v1' || (g.rules === 'lazer' && ((replay.lazer && replay.lazer.mods) || []).some((m) => m.acronym === 'CL'));
            const v2rules = g.rules === 'v2';
            const weakest = new Map(); // slider -> { part, m }
            if (byParts || v2rules) {
                for (const it of g.items) {
                    const o = it.o;
                    if (o.kind !== 'slider' || !o.parts) continue;
                    let w = null;
                    for (const q of o.parts) {
                        if (q.type === 'head' || !q.hit) continue;
                        const m = partMargin(o, q);
                        if (!w || m < w.m) w = { part: q, m };
                    }
                    if (w) weakest.set(o, w);
                }
            }
            // the settling's last resort moves items from the end of the list: the weakest sliders go last
            const order = g.items.slice().sort((x, y) => ((weakest.get(y.o) || { m: Infinity }).m - (weakest.get(x.o) || { m: Infinity }).m));
            settle(order, game, { G: replay.maxCombo, longest });
            for (const e of prep.events) if (e.count && itemOf.has(e.o)) e.result = itemOf.get(e.o).r;
            if (byParts || v2rules) {
                const RANK = { 300: 3, 100: 2, 50: 1, MISS: 0 };
                const gap = () => Math.abs(longest() - replay.maxCombo);
                for (const it of byParts ? g.items : []) {
                    const w = weakest.get(it.o);
                    if (!w || !it.was || RANK[it.r] >= RANK[it.was]) continue;
                    const ev = prep.events.find((e) => e.o === it.o && e.part && e.jt === w.part.time);
                    if (!ev) continue;
                    const before = gap(), keep = { combo: ev.combo, hit: ev.hit };
                    ev.hit = false; ev.combo = ev.part === 'end' ? 0 : 'break';
                    if (gap() <= before) w.part.hit = false; else Object.assign(ev, keep);
                }
                /* Still a longer combo than the game's: a judgement the settling moved by timing (a circle at a
                   window's edge) is put back and the weakest slider part let go instead, when that gives the same
                   counts and brings the max combo nearer (2026-12-19: no misses, the game's max combo one short of
                   ours and the map's, i.e. a slider end the game lost). */
                const resultByParts = (o) => {
                    let got = 0, total = 0;
                    for (const q of o.parts) { total++; if (q.hit) got++; }
                    const parts = got === total ? '300' : got * 2 >= total ? '100' : got > 0 ? '50' : 'MISS';
                    if (!v2rules) return parts;
                    // ScoreV2: the worse of the head's timing and the parts (std() above)
                    const head = o.headResult || 'MISS';
                    return head === 'MISS' ? (parts === 'MISS' ? 'MISS' : '50') : STD_BACK[Math.min(STD_RANK[head], STD_RANK[parts])];
                };
                const weak = [...weakest.entries()].sort((x, y) => x[1].m - y[1].m);
                for (let guard = 0; guard < 20 && longest() > replay.maxCombo; guard++) {
                    let done = false;
                    for (const [o, w] of weak) {
                        if (!w.part.hit) continue;
                        const it = itemOf.get(o);
                        const ev = prep.events.find((e) => e.o === o && e.part && e.jt === w.part.time);
                        if (!it || !ev || (v2rules && it.was)) continue;
                        w.part.hit = false;
                        const to = resultByParts(o);
                        w.part.hit = true;
                        const back = to === it.r ? null : g.items.find((c) => c !== it && c.was && c.r === to && c.was === it.r && c.o.kind === 'circle');
                        if (to !== it.r && !back) continue;
                        const before = gap(), keep = { combo: ev.combo, hit: ev.hit, r: it.r };
                        ev.hit = false; ev.combo = ev.part === 'end' ? 0 : 'break'; w.part.hit = false;
                        if (back) { it.r = to; back.r = back.was; }
                        if (gap() < before) { done = true; break; }
                        ev.hit = keep.hit; ev.combo = keep.combo; w.part.hit = true;
                        if (back) { it.r = keep.r; back.r = to; }
                    }
                    if (!done) break;
                }
                for (const e of prep.events) if (e.count && itemOf.has(e.o)) e.result = itemOf.get(e.o).r;
            }
            prep.retotal();
            return true;
        }
        if (replay.mode === 1) {
            const g = taiko(map, replay, prep);
            // in time order, ScoreV2's rolls and swells count in the combo too (js/replay/taiko.js totals)
            const inOrder = g.items.slice().sort((a, b) => a.t - b.t);
            settle(inOrder, { 300: replay.n300, 100: replay.n100, MISS: replay.nMiss }, { G: replay.maxCombo, weight: () => 1 });
            for (const it of g.items) if (it.e) it.e.result = it.r;
            prep.retotal(g.items.filter((it) => it.x).map((it) => ({ t: it.t, r: it.r })));
            return true;
        }
        if (replay.mode === 2) {
            if (typeof prep.alignToGame !== 'function') return false;
            prep.alignToGame();
            return true;
        }
        if (replay.mode === 3) {
            const g = mania(map, replay);
            const game = { MAX: replay.nGeki, 300: replay.n300, 200: replay.nKatu, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss };
            const longNotes = map.objects.some((o) => o.type & 128);
            settle(g.items, game, g.rules === 'v1' && longNotes ? null : { G: replay.maxCombo, weight: () => 1 });
            // the player's notes by column and time (both sides mirror the columns for MR)
            const noteAt = new Map();
            for (const n of prep.notes || []) noteAt.set(`${n.col}:${Math.round(n.time)}`, n);
            const twice = g.rules !== 'v1'; // ScoreV2 and lazer: a long note's head and tail apart
            const noteOf = (it) => noteAt.get(`${it.c}:${Math.round(it.n.time)}`);
            // a different conversion (e.g. another key count): keep the player's own, untouched
            if (g.items.some((it) => !noteOf(it))) return false;
            for (const it of g.items) {
                const n = noteOf(it);
                if (it.k === 'tail') { n.tailJudge = it.r; n.gTailAt = it.t; }
                else { n.judge = it.r; n.gAt = it.t; }
                // stable: let go before the tail's 50 window (by the game's own windows, which scale with DT/HT)
                if (it.k === 'hold') {
                    n.letGo = it.tl != null && it.tl < -g.windows[50];
                    // the press and release the game used, and when it judged it (for the hold's combo, mania.js totals)
                    n.gPress = it.h == null ? null : n.time + it.h;
                    n.gRel = it.tl == null || !isFinite(it.tl) ? Infinity : n.end + it.tl;
                }
            }
            if (!twice) for (const n of prep.notes) delete n.tailJudge;
            prep.retotal();
            return true;
        }
        return false;
    }

    window.gameJudge = { mania, std, taiko, settle, rulesOf, maniaWindows, align };
})();
