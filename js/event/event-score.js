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
        const multiplier = multiplierOf(mods, replay.mode);
        const score = Math.round((700000 * comboPart + 300000 * accuracy ** 10) * multiplier);

        // what the game itself recorded, to flag replays that don't judge the same way
        const gameCounts = { 300: replay.n300, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss };
        const off = ['300', '100', '50', 'MISS'].reduce((a, k) => a + Math.abs((gameCounts[k] || 0) - counts[k]), 0);
        return {
            score, counts, maxCombo: best, accuracy, comboPart, multiplier, mods,
            gameCounts, gameMaxCombo: replay.maxCombo, gameScore: replay.score,
            // objects judged differently from the game, as a share of the map
            mismatch: off / 2 / n,
            // for the worked formula the page shows (owner 2026-12-12): the accuracy power and the mods that count
            accPow: 10, multMods: mods.filter((k) => multOf(k, 0) !== 1), objects: n,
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
        const multiplier = multiplierOf(mods, replay.mode);
        const score = Math.round((700000 * combo.part + 300000 * acc ** accPow) * multiplier);
        const off = compareKeys.reduce((a, k) => a + Math.abs((gameCounts[k] || 0) - (counts[k] || 0)), 0);
        return {
            score, counts, maxCombo: combo.best, accuracy: acc, comboPart: combo.part, multiplier, mods,
            gameCounts, gameMaxCombo: replay.maxCombo, gameScore: replay.score, mismatch: off / 2 / (n || 1),
            accPow, multMods: mods.filter((k) => multOf(k, replay.mode) !== 1), objects: n,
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
        const judged = judgeManiaV2(prep, maniaWindowsV2(map.od));
        // the game's own counts, for the check only: stable ScoreV2 and lazer judge as above; lazer with Classic
        // uses stable's older windows, so the closer of the two is compared
        const alt = judgeManiaV2(prep, maniaWindowsClassic(map.od));
        const counts = countOf(judged), altCounts = countOf(alt);
        let got = 0;
        for (const j of judged) got += MANIA_VALUE[j.r];
        const n = judged.length;
        const mods = modList(replay.mods).filter((k) => !['HD', 'FL', 'FI', 'MR'].includes(k));
        const f = MODE_FORMULA.mania;
        const res = finish(n ? got / (305 * n) : 1, comboPartOf(judged.map((j) => j.r !== 'MISS'), f.weight), replay, mods, counts,
            { MAX: replay.nGeki, 300: replay.n300, 200: replay.nKatu, 100: replay.n100, 50: replay.n50, MISS: replay.nMiss },
            ['MAX', '300', '200', '100', '50', 'MISS'], n, f.accPow);
        res.mods = modList(replay.mods);
        const altOff = ['MAX', '300', '200', '100', '50', 'MISS'].reduce((t, k) => t + Math.abs(altCounts[k] - res.gameCounts[k]), 0) / 2 / (n || 1);
        if (altOff < res.mismatch) res.mismatch = altOff;
        return res;
    }

    /* Mania windows as osu!lazer has them (ManiaHitWindows: stable's ScoreV2 and lazer use the OD ranges below; lazer's
       Classic without ScoreV2 uses stable's old ones), each floor(x) + 0.5 ms. Checked 2026-12-11 against 120 of the
       owner's own stable ScoreV2 4K replays: median 0.5% off the game's counts (was 7.9% with the old windows).
       A long note's tail is judged by release offset / 1.5 (TailNote.RELEASE_WINDOW_LENIENCE). Lazer also gives a
       tail 50 after a missed head or a broken hold (DrawableHoldNoteTail.GetCappedResult); tried, it matched stable's
       counts worse (12 vs 10 of 120 over 2%), so it is left out. The rest over 2% were LN practice packs with
       hundreds of misses. */
    function odRange(od, [lo, mid, hi]) { return od > 5 ? mid + (hi - mid) * (od - 5) / 5 : od < 5 ? mid - (mid - lo) * (5 - od) / 5 : mid; }
    function maniaWindowsV2(od) {
        const R = { MAX: [22.4, 19.4, 13.9], 300: [64, 49, 34], 200: [97, 82, 67], 100: [127, 112, 97], 50: [151, 136, 121] };
        return Object.fromEntries(Object.entries(R).map(([k, r]) => [k, Math.floor(odRange(od, r)) + 0.5]));
    }
    function maniaWindowsClassic(od) {
        const inv = Math.min(10, Math.max(0, 10 - od));
        return { MAX: 16.5, 300: Math.floor(34 + 3 * inv) + 0.5, 200: Math.floor(67 + 3 * inv) + 0.5, 100: Math.floor(97 + 3 * inv) + 0.5, 50: Math.floor(121 + 3 * inv) + 0.5 };
    }
    function judgeManiaV2(prep, w) {
        const judge = (off) => { const a = Math.abs(off); for (const j of ['MAX', '300', '200', '100', '50']) if (a <= w[j]) return j; return 'MISS'; };
        const judged = []; // { t, r }
        for (const n of prep.notes) {
            if (n.hitAt == null) {
                judged.push({ t: n.time, r: 'MISS' });
                if (n.end != null) judged.push({ t: n.end, r: 'MISS' });
                continue;
            }
            judged.push({ t: n.hitAt, r: judge(n.hitAt - n.time) });
            if (n.end != null) judged.push({ t: Math.max(n.releaseAt, n.hitAt), r: judge((n.releaseAt - n.end) / 1.5) });
        }
        return judged.sort((a, b) => a.t - b.t);
    }
    function countOf(judged) {
        const c = { MAX: 0, 300: 0, 200: 0, 100: 0, 50: 0, MISS: 0 };
        for (const j of judged) c[j.r]++;
        return c;
    }

    // by the replay's own mode: 0 osu!, 1 taiko, 2 catch, 3 mania
    function eventScoreOf(map, replay, slot) {
        return [eventScoreStd, eventScoreTaiko, eventScoreCatch, eventScoreMania][replay.mode](map, replay, slot);
    }

    window.eventScore = { MODE_FORMULA, eventScoreOf, eventScoreStd, eventScoreTaiko, eventScoreCatch, eventScoreMania, multiplierOf, multOf, modList, judgeV2, MULT };
})();
