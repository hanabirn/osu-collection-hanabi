/* ===== Server event: 活動分數 =====
   One fixed, public formula for every replay, whatever client played it
   (stable or lazer, with or without NF). The replay is judged again by the
   site's own replay engine (js/replay/std.js), so the client's own score and
   its mod multipliers (lazer's NF ×0.5) are never used.

   Per map (osu!; taiko, catch and mania are scored as osu!lazer, see MODE_FORMULA):
             (700,000 × combo part + 300,000 × accuracy¹⁰) × mod multiplier
   - accuracy: (300·n300 + 100·n100 + 50·n50) / (300·objects), judged the
     ScoreV2 way: a circle by its timing; a slider by the worse of its head's
     timing and how many of its parts were hit; a slider whose head was
     missed but whose parts were hit is a 50;
   - combo part: the combo each object is judged at, summed, over the same sum
     for a full combo;
   - spinner bonus and any score above that are not counted.
   Mod multipliers (decided 2026-12-10): NF 1.00, HD 1.06, HR 1.10, DT/NC 1.20,
   FL 1.12, EZ 1.75 (FM only), multiplied together. EZ in taiko and catch is ×0.50 instead (owner 2026-12-12:
   there it only makes the map easier; 0.50 is the game's own EZ multiplier), so EZFL there is ×0.56.

   eventScoreStd(map, replay) -> { score, counts, maxCombo, accuracy, comboPart,
   multiplier, mods, gameCounts, gameMaxCombo, mismatch }
   eventScoreOf(map, replay) picks the mode's own (taiko, catch, mania below). */
(function () {
    const MULT = { NF: 1, HD: 1.06, HR: 1.10, DT: 1.20, NC: 1.20, FL: 1.12, EZ: 1.75 };
    const BITS = { NF: 1, EZ: 2, TD: 4, HD: 8, HR: 16, SD: 32, DT: 64, RX: 128, HT: 256, NC: 512, FL: 1024, AT: 2048, SO: 4096, AP: 8192, PF: 16384, FI: 1048576, MR: 1073741824, CL: null };
    const RANK = { 300: 3, 100: 2, 50: 1, MISS: 0 };
    const BACK = ['MISS', '50', '100', '300'];

    function modList(bits) {
        bits >>>= 0;
        const out = [];
        for (const [k, b] of Object.entries(BITS)) if (b && bits & b) out.push(k);
        if (out.includes('NC')) out.splice(out.indexOf('DT'), out.includes('DT') ? 1 : 0);
        if (out.includes('PF')) out.splice(out.indexOf('SD'), out.includes('SD') ? 1 : 0);
        return out;
    }

    // mode: 0 osu!, 1 taiko, 2 catch, 3 mania
    const multOf = (k, mode) => (k === 'EZ' && (mode === 1 || mode === 2) ? 0.5 : MULT[k] || 1);
    function multiplierOf(mods, mode = 0) {
        return mods.reduce((m, k) => m * multOf(k, mode), 1);
    }

    // the ScoreV2 way to judge one object
    function judgeV2(o) {
        if (o.kind === 'circle') return o.headResult || 'MISS';
        if (o.kind === 'slider') {
            const head = o.headResult || 'MISS';
            const parts = o.result || 'MISS';
            if (head === 'MISS') return parts === 'MISS' ? 'MISS' : '50';
            return BACK[Math.min(RANK[head], RANK[parts])];
        }
        return o.result || 'MISS'; // spinner
    }

    /* The counts, accuracy and max combo shown are the game's own (owner 2026-12-17): each replay is judged by its
       own game's rules (js/event/game-judge.js), then settled to the counts the game wrote into the replay.
       mismatch, the share judged differently BEFORE settling, is what flags a replay for the owner. */
    const tally = (items) => { const c = {}; for (const it of items) c[it.r] = (c[it.r] || 0) + 1; return c; };
    const offOf = (a, b, keys) => keys.reduce((t, k) => t + Math.abs((a[k] || 0) - (b[k] || 0)), 0);
    function settleTo(items, gameCounts, combo) {
        const keys = Object.keys(gameCounts);
        const before = tally(items);
        const off = offOf(before, gameCounts, keys);
        const s = window.gameJudge.settle(items, gameCounts, combo);
        const counts = {};
        for (const k of keys) counts[k] = 0;
        Object.assign(counts, tally(items));
        return { counts, off, settled: s.moved + s.forced, forced: s.forced };
    }

    function eventScoreStd(map, replay) {
        const g = window.gameJudge.std(map, replay);
        const prep = g.prep;
        const gameCounts = { 300: replay.n300, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss };
        const itemOf = new Map(g.items.map((it) => [it.o, it]));
        const resultOf = (o) => (itemOf.get(o) || {}).r;
        // combo when each object is judged, against a full-combo run of the same events
        const run = () => {
            let combo = 0, full = 0, got = 0, max = 0, best = 0;
            for (const e of prep.events) {
                // a slider head pressed too early (and held) doesn't break the combo in stable,
                // it just gives none; only a head never pressed breaks it
                const earlyHead = e.combo === 'break' && !e.part && !e.count && e.o.kind === 'slider' && e.o.offset != null;
                if (earlyHead) { /* combo stays */ } else if (e.combo === 'break') combo = 0;
                else combo += e.combo;
                // a circle judged as a miss breaks the combo
                if (e.count && e.o.kind === 'circle' && resultOf(e.o) === 'MISS') combo = 0;
                // a full combo gains on every event that can add to the combo
                // (slider heads, ticks, repeats and ends, circles, spinners; not a slider's own result)
                if (e.part || !e.count || e.o.kind !== 'slider') full++;
                best = Math.max(best, combo);
                if (e.count) {
                    max += full;
                    if (resultOf(e.o) !== 'MISS') got += combo;
                }
            }
            return { got, max, best };
        };
        const st = settleTo(g.items, gameCounts, { G: replay.maxCombo, longest: () => run().best });
        const counts = { 300: 0, 100: 0, 50: 0, MISS: 0, ...st.counts };
        const n = prep.objs.length || 1;
        const accuracy = (300 * counts[300] + 100 * counts[100] + 50 * counts[50]) / (300 * n);
        const { got, max, best } = run();
        const comboPart = max ? got / max : 1;
        const mods = modList(replay.mods);
        const multiplier = multiplierOf(mods, replay.mode);
        const score = Math.round((700000 * comboPart + 300000 * accuracy ** 10) * multiplier);
        return {
            score, counts, maxCombo: replay.maxCombo, judgedMaxCombo: best, accuracy, comboPart, multiplier, mods,
            gameCounts, gameMaxCombo: replay.maxCombo, gameScore: replay.score,
            // objects judged differently from the game (before settling), as a share of the map
            mismatch: st.off / 2 / n, settled: st.settled, rules: g.rules,
            // for the worked formula the page shows (owner 2026-12-12): the accuracy power and the mods that count
            accPow: 10, multMods: mods.filter((k) => multOf(k, 0) !== 1), objects: n,
        };
    }

    /* Taiko, Catch and Mania are scored as osu!lazer scores them (its Taiko/Catch/ManiaScoreProcessor), which is
       also what stable gives with ScoreV2: checked on the owner's stable V2 replays, mods taken out, the median
       gap is 1.2% in taiko and 0.7% in catch (owner 2026-12-21: the old 70 / 30 split put taiko ~25% under the
       game). Combo progress: each hit adds its base value × clamp(log4(combo after it), 0.5, log4(cap)), over the
       same sum for a full combo.
         taiko  250,000 × combo progress (GREAT 300, OK 150; cap 400) + 750,000 × accuracy^3.6
         catch  (600,000 + 400,000 × (1 − s)) × combo progress (fruit 300, drop 100; cap 200)
                + 400,000 × s × droplets caught / droplets, s = droplets / (droplets + fruits) (no accuracy power)
         mania  150,000 × combo progress + 850,000 × accuracy^(2 + 2·accuracy) (owner 2026-12-20, eventScoreMania) */
    const L4 = Math.log(4);
    const lazerWeight = (cap) => (c) => Math.min(Math.max(0.5, Math.log(c) / L4), Math.log(cap) / L4);
    const MODE_FORMULA = {
        taiko: { comboMax: 250000, accMax: 750000, accPow: 3.6, weight: lazerWeight(400) },
        catch: { weight: lazerWeight(200), tinyMax: 400000 },
        // mania: osu!lazer ManiaScoreProcessor: 150,000 × combo progress + 850,000 × accuracy^(2 + 2·accuracy);
        // each judgement adds its base (300 for MAX and 300, 200, 100, 50) × clamp(log4(combo after it), 0.5, log4(400))
        mania: { comboMax: 150000, accMax: 850000, weight: (c) => Math.min(Math.max(0.5, Math.log(c) / Math.log(4)), Math.log(400) / Math.log(4)) },
    };
    // list: { got (base value earned, 0 = a miss), max (base value of the best result) } in judgement order
    function comboPartOf(list, weight) {
        let combo = 0, got = 0, max = 0, best = 0;
        list.forEach((it, i) => {
            if (it.got) { combo++; got += it.got * weight(combo); } else combo = 0;
            max += it.max * weight(i + 1);
            best = Math.max(best, combo);
        });
        return { part: max ? got / max : 1, best };
    }

    // off: judgements that differed from the game's before settling (see settleTo)
    function finish(acc, combo, replay, mods, counts, gameCounts, off, n, accPow, extra) {
        const multiplier = multiplierOf(mods, replay.mode);
        const score = Math.round((700000 * combo.part + 300000 * acc ** accPow) * multiplier);
        return {
            ...extra,
            score, counts, maxCombo: replay.maxCombo, judgedMaxCombo: combo.best, accuracy: acc, comboPart: combo.part, multiplier, mods,
            gameCounts, gameMaxCombo: replay.maxCombo, gameScore: replay.score, mismatch: off / 2 / (n || 1),
            accPow, multMods: mods.filter((k) => multOf(k, replay.mode) !== 1), objects: n,
        };
    }

    /* osu!taiko: notes only (drumrolls and swells add nothing);
       accuracy = (GREAT + ½ OK) / notes */
    function eventScoreTaiko(map, replay) {
        const g = window.gameJudge.taiko(map, replay);
        const gameCounts = { 300: replay.n300, 100: replay.n100, MISS: replay.nMiss };
        // combo: notes only (drum rolls and swells add none)
        const st = settleTo(g.items, gameCounts, { G: replay.maxCombo, weight: (it) => (it.x ? 0 : 1) });
        const counts = { 300: 0, 100: 0, MISS: 0, ...st.counts };
        // notes only count (event rules): a ScoreV2 replay's drum roll and swell judgements are shown, not scored
        const notes = g.items.filter((it) => !it.x);
        const nc = { 300: 0, 100: 0, MISS: 0, ...tally(notes) };
        // osu!lazer: a GREAT is worth 300, an OK 150
        const seq = notes.map((it) => ({ got: it.r === '300' ? 300 : it.r === '100' ? 150 : 0, max: 300 }));
        const n = seq.length;
        const acc = n ? (nc[300] + 0.5 * nc[100]) / n : 1;
        const f = MODE_FORMULA.taiko;
        const res = finish(acc, comboPartOf(seq, f.weight), replay, modList(replay.mods), counts, gameCounts, st.off, n, f.accPow,
            { settled: st.settled, rules: g.rules, noteCounts: nc, unscored: g.items.length - n, comboMax: f.comboMax, accMax: f.accMax });
        res.score = Math.round((f.comboMax * res.comboPart + f.accMax * acc ** f.accPow) * res.multiplier);
        return res;
    }

    /* osu!catch: fruits and droplets make the combo; tiny droplets only count
       for accuracy; bananas add nothing. accuracy = caught / all three kinds.
       (The game's tiny droplet count can differ from ours on some maps, so
       only fruits, droplets and misses are compared with the game.) */
    // In catch, HD played together with HR or DT adds nothing (owner 2026-12-11): HD is allowed on HR and DT maps as
    // a help, and FM's HDHR counts as HR alone (stable V2 gives it no bonus there either). HD on its own still counts.
    function eventScoreCatch(map, replay, slot) {
        const prep = window.replayCatch.prepareCatch(map, replay);
        // fruit and droplets make the combo and can only be caught or missed; tiny droplets count for accuracy only
        const items = [];
        for (const o of prep.flat) {
            if (o.kind === 'banana') continue;
            if (o.kind === 'tiny') items.push({ r: o.caught ? 'TINY' : 'TINYMISS', can: ['TINY', 'TINYMISS'], tiny: true });
            // a caught fruit and a caught droplet score the same here; stable builds a few slider parts as the other
            // kind (its own float maths), so those two labels may be swapped to match the game
            else if (o.kind === 'fruit') items.push({ r: o.caught ? 'FRUIT' : 'MISS', can: ['FRUIT', 'DROP', 'MISS'], base: 300 });
            else items.push({ r: o.caught ? 'DROP' : 'MISS', can: ['DROP', 'FRUIT', 'MISS'], base: 100 });
        }
        const gameCounts = { FRUIT: replay.n300, DROP: replay.n100, TINY: replay.n50, TINYMISS: replay.nKatu, MISS: replay.nMiss };
        const st = settleTo(items, gameCounts, { G: replay.maxCombo, weight: (it) => (it.tiny ? 0 : 1) });
        const counts = { FRUIT: 0, DROP: 0, TINY: 0, TINYMISS: 0, MISS: 0, ...st.counts };
        // osu!lazer: a fruit adds 300 to the combo score, a drop 100 (by what the object is)
        const seq = items.filter((it) => !it.tiny).map((it) => ({ got: it.r !== 'MISS' ? it.base : 0, max: it.base }));
        let total = items.length, hit = items.filter((it) => it.r !== 'MISS' && it.r !== 'TINYMISS').length;
        // stable can make a few more or fewer tiny droplets than this conversion: then accuracy is the game's own
        const gTotal = Object.values(gameCounts).reduce((a, v) => a + (v || 0), 0);
        if (gTotal !== total && gTotal > 0) { Object.assign(counts, gameCounts); total = gTotal; hit = gameCounts.FRUIT + gameCounts.DROP + gameCounts.TINY; }
        const f = MODE_FORMULA.catch;
        const all = modList(replay.mods);
        const mods = all.filter((k) => !(k === 'HD' && (all.includes('HR') || all.includes('DT') || all.includes('NC'))));
        // droplets' share s = droplets / (droplets + fruits) (osu!lazer leaves drops out of it, as stable does)
        const fruits = items.filter((it) => it.base === 300).length;
        const tinyAll = counts.TINY + counts.TINYMISS;
        const s = tinyAll + fruits ? tinyAll / (tinyAll + fruits) : 0;
        const tinyShare = tinyAll ? counts.TINY / tinyAll : 0;
        const comboMax = 1000000 - f.tinyMax * s, tinyMax = f.tinyMax * s;
        const res = finish(total ? hit / total : 1, comboPartOf(seq, f.weight), replay, mods, counts, gameCounts, st.off, seq.length, 1,
            { settled: st.settled, comboMax, accMax: tinyMax, tinyPart: tinyShare, fruits });
        res.score = Math.round((comboMax * res.comboPart + tinyMax * tinyShare) * res.multiplier);
        return res;
    }

    /* osu!mania (ScoreV2 style): a long note is judged twice, at its head and at
       its tail; the tail's windows are 1.5× wider and holding past the end is a
       MAX; the MAX window is 1.125× stable's (fitted to a stable V2 replay).
       accuracy = (305·MAX + 300·300 + 200·200 + 100·100 + 50·50) / (305 · judgements).
       MR, FI, FL and HD add nothing. */
    const MANIA_VALUE = { MAX: 305, 300: 300, 200: 200, 100: 100, 50: 50, MISS: 0 };
    function eventScoreMania(map, replay) {
        const g = window.gameJudge.mania(map, replay);
        const gameCounts = { MAX: replay.nGeki, 300: replay.n300, 200: replay.nKatu, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss };
        // combo: one per judgement, except stable without ScoreV2, whose long notes add combo while held
        const longNotes = map.objects.some((o) => o.type & 128);
        const st = settleTo(g.items, gameCounts, g.rules === 'v1' && longNotes ? null : { G: replay.maxCombo, weight: () => 1 });
        const counts = { MAX: 0, 300: 0, 200: 0, 100: 0, 50: 0, MISS: 0, ...st.counts };
        // accuracy as the game shows it: without ScoreV2 a MAX is worth 300, with it (and in lazer) 305 (osu! wiki, Accuracy)
        const top = g.rules === 'v1' ? 300 : 305;
        const value = { ...MANIA_VALUE, MAX: top };
        let got = 0;
        for (const it of g.items) got += value[it.r];
        const n = g.items.length;
        const mods = modList(replay.mods).filter((k) => !['HD', 'FL', 'FI', 'MR'].includes(k));
        const f = MODE_FORMULA.mania;
        // combo progress as osu!lazer: judgements in order, each its base value (MAX counts 300) × the weight of the combo after it
        const BASE = { MAX: 300, 300: 300, 200: 200, 100: 100, 50: 50, MISS: 0 };
        let combo = 0, best = 0, cGot = 0, cMax = 0;
        [...g.items].sort((a, b) => a.t - b.t).forEach((it, i) => {
            if (it.r === 'MISS') combo = 0; else combo++;
            best = Math.max(best, combo);
            if (it.r !== 'MISS') cGot += BASE[it.r] * f.weight(combo);
            cMax += 300 * f.weight(i + 1);
        });
        const acc = n ? got / (top * n) : 1;
        const accPow = 2 + 2 * acc;
        const res = finish(acc, { part: cMax ? cGot / cMax : 1, best }, replay, mods, counts,
            gameCounts, st.off, n, accPow, { settled: st.settled, rules: g.rules, maxValue: top, comboMax: f.comboMax, accMax: f.accMax });
        res.score = Math.round((f.comboMax * res.comboPart + f.accMax * acc ** accPow) * res.multiplier);
        res.mods = modList(replay.mods);
        return res;
    }

    // by the replay's own mode: 0 osu!, 1 taiko, 2 catch, 3 mania
    function eventScoreOf(map, replay, slot) {
        return [eventScoreStd, eventScoreTaiko, eventScoreCatch, eventScoreMania][replay.mode](map, replay, slot);
    }

    window.eventScore = { MODE_FORMULA, eventScoreOf, eventScoreStd, eventScoreTaiko, eventScoreCatch, eventScoreMania, multiplierOf, multOf, modList, judgeV2, MULT };
})();
