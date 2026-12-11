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
   multiplier, mods, gameCounts, gameMaxCombo, mismatch } */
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

    window.eventScore = { eventScoreStd, multiplierOf, modList, judgeV2, MULT };
})();
