/* ===== Server event: 活動分數 =====
   One fixed, public formula for every replay, whatever client played it
   (stable or lazer, with or without NF). The replay is judged again by the
   site's own replay engine (js/replay/std.js), so the client's own score and
   its mod multipliers (lazer's NF ×0.5) are never used.

   Per map:  (700,000 × combo part + 300,000 × accuracy¹⁰) × mod multiplier
   - accuracy: (300·n300 + 100·n100 + 50·n50) / (300·objects), judged the
     ScoreV2 way: a circle by its timing; a slider by the worse of its head's
     timing and how many of its parts were hit; a slider whose head was
     missed but whose parts were hit is a 50;
   - combo part: the combo each object is judged at, summed, over the same sum
     for a full combo;
   - spinner bonus and any score above that are not counted.
   Mod multipliers (decided 2026-12-10): NF 1.00, HD 1.06, HR 1.10, DT/NC 1.20,
   FL 1.12, EZ 1.75 (FM only), multiplied together.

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

    function multiplierOf(mods) {
        return mods.reduce((m, k) => m * (MULT[k] || 1), 1);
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

    function eventScoreStd(map, replay) {
        const prep = window.replayStd.prepareStd(map, replay);
        const counts = { 300: 0, 100: 0, 50: 0, MISS: 0 };
        const resultOf = new Map();
        for (const o of prep.objs) {
            const r = judgeV2(o);
            resultOf.set(o, r);
            counts[r]++;
        }
        const n = prep.objs.length || 1;
        const accuracy = (300 * counts[300] + 100 * counts[100] + 50 * counts[50]) / (300 * n);

        // combo when each object is judged, against a full-combo run of the same events
        let combo = 0, full = 0, got = 0, max = 0, best = 0;
        for (const e of prep.events) {
            // a slider head pressed too early (and held) doesn't break the combo in stable,
            // it just gives none; only a head never pressed breaks it
            const earlyHead = e.combo === 'break' && !e.part && !e.count && e.o.kind === 'slider' && e.o.offset != null;
            if (earlyHead) { /* combo stays */ } else if (e.combo === 'break') combo = 0;
            else combo += e.combo;
            // a circle judged as a miss breaks the combo
            if (e.count && e.o.kind === 'circle' && resultOf.get(e.o) === 'MISS') combo = 0;
            // a full combo gains on every event that can add to the combo
            // (slider heads, ticks, repeats and ends, circles, spinners; not a slider's own result)
            if (e.part || !e.count || e.o.kind !== 'slider') full++;
            best = Math.max(best, combo);
            if (e.count) {
                max += full;
                if (resultOf.get(e.o) !== 'MISS') got += combo;
            }
        }
        const comboPart = max ? got / max : 1;
        const mods = modList(replay.mods);
        const multiplier = multiplierOf(mods);
        const score = Math.round((700000 * comboPart + 300000 * accuracy ** 10) * multiplier);

        // what the game itself recorded, to flag replays that don't judge the same way
        const gameCounts = { 300: replay.n300, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss };
        const off = ['300', '100', '50', 'MISS'].reduce((a, k) => a + Math.abs((gameCounts[k] || 0) - counts[k]), 0);
        return {
            score, counts, maxCombo: best, accuracy, comboPart, multiplier, mods,
            gameCounts, gameMaxCombo: replay.maxCombo, gameScore: replay.score,
            // objects judged differently from the game, as a share of the map
            mismatch: off / 2 / n,
        };
    }

    /* combo part from judgements in the order they happened: each hit is worth
       weight(combo after it), over the same sum for a full combo. A gentler weight
       than osu!'s own (the combo itself) keeps one miss from costing too much in
       modes with many objects; picked to land near stable ScoreV2 (about ±10%,
       from the owner's test replays 2026-12-10; to be tuned before the event):
         taiko  weight c^0.4,      accuracy^5
         catch  weight ln(1 + c),  accuracy^1
         mania  weight ln(1 + c),  accuracy^1 */
    const MODE_FORMULA = {
        taiko: { weight: (c) => c ** 0.4, accPow: 5 },
        catch: { weight: (c) => Math.log(1 + c), accPow: 1 },
        mania: { weight: (c) => Math.log(1 + c), accPow: 1 },
    };
    function comboPartOf(list, weight) {
        let combo = 0, got = 0, max = 0, best = 0;
        list.forEach((hit, i) => {
            if (hit) { combo++; got += weight(combo); } else combo = 0;
            max += weight(i + 1);
            best = Math.max(best, combo);
        });
        return { part: max ? got / max : 1, best };
    }

    function finish(acc, combo, replay, mods, counts, gameCounts, compareKeys, n, accPow) {
        const multiplier = multiplierOf(mods);
        const score = Math.round((700000 * combo.part + 300000 * acc ** accPow) * multiplier);
        const off = compareKeys.reduce((a, k) => a + Math.abs((gameCounts[k] || 0) - (counts[k] || 0)), 0);
        return {
            score, counts, maxCombo: combo.best, accuracy: acc, comboPart: combo.part, multiplier, mods,
            gameCounts, gameMaxCombo: replay.maxCombo, gameScore: replay.score, mismatch: off / 2 / (n || 1),
        };
    }

    /* osu!taiko: notes only (drumrolls and swells add nothing);
       accuracy = (GREAT + ½ OK) / notes */
    function eventScoreTaiko(map, replay) {
        const prep = window.replayTaiko.prepareTaiko(map, replay);
        const counts = { 300: 0, 100: 0, MISS: 0 };
        const seq = [];
        for (const e of prep.events) { counts[e.result]++; seq.push(e.result !== 'MISS'); }
        const n = seq.length;
        const acc = n ? (counts[300] + 0.5 * counts[100]) / n : 1;
        const f = MODE_FORMULA.taiko;
        return finish(acc, comboPartOf(seq, f.weight), replay, modList(replay.mods), counts,
            { 300: replay.n300, 100: replay.n100, MISS: replay.nMiss }, ['300', '100', 'MISS'], n, f.accPow);
    }

    /* osu!catch: fruits and droplets make the combo; tiny droplets only count
       for accuracy; bananas add nothing. accuracy = caught / all three kinds.
       (The game's tiny droplet count can differ from ours on some maps, so
       only fruits, droplets and misses are compared with the game.) */
    // In catch, HD played together with HR or DT adds nothing (owner 2026-12-11): HD is allowed on HR and DT maps as
    // a help, and FM's HDHR counts as HR alone (stable V2 gives it no bonus there either). HD on its own still counts.
    function eventScoreCatch(map, replay, slot) {
        const prep = window.replayCatch.prepareCatch(map, replay);
        const counts = { FRUIT: 0, DROP: 0, TINY: 0, TINYMISS: 0, MISS: 0 };
        const seq = [];
        let hit = 0, total = 0;
        for (const o of prep.flat) {
            if (o.kind === 'banana') continue;
            total++;
            if (o.caught) hit++;
            if (o.kind === 'tiny') { counts[o.caught ? 'TINY' : 'TINYMISS']++; continue; }
            counts[o.caught ? (o.kind === 'fruit' ? 'FRUIT' : 'DROP') : 'MISS']++;
            seq.push(o.caught);
        }
        const f = MODE_FORMULA.catch;
        const all = modList(replay.mods);
        const mods = all.filter((k) => !(k === 'HD' && (all.includes('HR') || all.includes('DT') || all.includes('NC'))));
        return finish(total ? hit / total : 1, comboPartOf(seq, f.weight), replay, mods, counts,
            { FRUIT: replay.n300, DROP: replay.n100, MISS: replay.nMiss }, ['FRUIT', 'DROP', 'MISS'], seq.length, f.accPow);
    }

    /* osu!mania (ScoreV2 style): a long note is judged twice, at its head and at
       its tail; the tail's windows are 1.5× wider and holding past the end is a
       MAX; the MAX window is 1.125× stable's (fitted to a stable V2 replay).
       accuracy = (305·MAX + 300·300 + 200·200 + 100·100 + 50·50) / (305 · judgements).
       MR, FI, FL and HD add nothing. */
    const MANIA_VALUE = { MAX: 305, 300: 300, 200: 200, 100: 100, 50: 50, MISS: 0 };
    function eventScoreMania(map, replay) {
        const prep = window.replayMania.prepareMania(map, replay);
        const w = { ...prep.w, MAX: prep.w.MAX * 1.125 };
        const judge = (off, k) => {
            const a = Math.abs(off);
            for (const j of ['MAX', '300', '200', '100', '50']) if (a <= w[j] * k) return j;
            return 'MISS';
        };
        const counts = { MAX: 0, 300: 0, 200: 0, 100: 0, 50: 0, MISS: 0 };
        const judged = []; // { t, r }
        for (const n of prep.notes) {
            if (n.hitAt == null) {
                judged.push({ t: n.time, r: 'MISS' });
                if (n.end != null) judged.push({ t: n.end, r: 'MISS' });
                continue;
            }
            judged.push({ t: n.hitAt, r: judge(n.hitAt - n.time, 1) });
            if (n.end != null) {
                const off = n.releaseAt - n.end;
                judged.push({ t: Math.max(n.releaseAt, n.hitAt), r: off >= 0 ? 'MAX' : judge(off, 1.5) });
            }
        }
        judged.sort((a, b) => a.t - b.t);
        let got = 0;
        for (const j of judged) { counts[j.r]++; got += MANIA_VALUE[j.r]; }
        const n = judged.length;
        const mods = modList(replay.mods).filter((k) => !['HD', 'FL', 'FI', 'MR'].includes(k));
        const f = MODE_FORMULA.mania;
        const res = finish(n ? got / (305 * n) : 1, comboPartOf(judged.map((j) => j.r !== 'MISS'), f.weight), replay, mods, counts,
            { MAX: replay.nGeki, 300: replay.n300, 200: replay.nKatu, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss },
            ['MAX', '300', '200', '100', '50', 'MISS'], n, f.accPow);
        res.mods = modList(replay.mods);
        return res;
    }

    // by the replay's own mode: 0 osu!, 1 taiko, 2 catch, 3 mania
    function eventScoreOf(map, replay, slot) {
        return [eventScoreStd, eventScoreTaiko, eventScoreCatch, eventScoreMania][replay.mode](map, replay, slot);
    }

    window.eventScore = { MODE_FORMULA, eventScoreOf, eventScoreStd, eventScoreTaiko, eventScoreCatch, eventScoreMania, multiplierOf, modList, judgeV2, MULT };
})();
