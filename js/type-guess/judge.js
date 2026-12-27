/* ===== What type is this map? The program's own answer (owner 2026-12-26) =====
   typeGuess.judge(text, stars, model) reads a .osu file, measures it (osu.js for osu!, mania.js for osu!mania) and
   scores it with the learned model (assets/type-guess/osu.json / mania.json: small decision trees, learned from the
   type tags players voted on osu!). osu!taiko and osu!catch have no model: { mode: 1 } / { mode: 2 } goes by the
   rules in taiko-catch.js. Used by worker.js in the visitor's browser for the "estimated" types, and by
   scripts/map-types/judge.mjs on GitHub to look for careless votes, so both say the same.
     no    types the map itself rules out ("cutstreams" where nothing is streamed): votes for them are not counted
     low   types it looks nothing like: only 3 % of the maps players really voted that type score this low,
           so a vote for them needs more company (netlify/functions/_type-votes.js LOW_VOTES)
     guess the types it looks like, the surest first */
(function (root) {
    const longest = (f) => 2 ** f.a_runMax - 1; // notes in the longest fast run
    const OSU = {
        out: {
            'skillset/streams': (f) => longest(f) < 5, 'streams/cutstreams': (f) => longest(f) < 5, 'streams/spaced streams': (f) => longest(f) < 5,
            'streams/speed': (f) => longest(f) < 4, 'streams/stamina': (f) => longest(f) < 5 || f.st_time < 0.02, 'streams/bursts': (f) => longest(f) < 3,
            'skillset/jumps': (f) => f.a_jump < 0.05,
            'gimmick/circle only': (f) => f.a_sl > 0.1, 'gimmick/slider only': (f) => f.a_sl < 0.7,
            'sliders/high sv': (f) => f.a_sl < 0.03, 'sliders/complex sv': (f) => f.a_sl < 0.03 || (f.sv_kinds < 2 && f.sv_ch < 0.01),
            'tech/slider tech': (f) => f.a_sl < 0.1, 'sliders/complex slidershapes': (f) => f.a_sl < 0.05,
        },
        // where osu!'s own definition is clear it decides (osu! wiki, Beatmap tags: precision = circle size 6 and up; checked
        // against the players' votes 2026-12-26: right 99 % / 100 % of the time, better than the learned model)
        defined: { 'skillset/precision': (f) => f.cs >= 6, 'gimmick/slider only': (f) => f.a_sl > 0.95, 'gimmick/circle only': (f) => f.a_sl === 0 },
        fits: () => true,
    };
    // 7K has few voted maps yet: only the types that held there. Chordstream is only right from 6K
    const K7 = new Set(['style/chordjack', 'style/chordstream', 'skillset/streams', 'style/LN coordination', 'skillset/speedjack']);
    const MANIA = {
        out: {
            'style/jumpstream': (f) => f.a_c2 < 0.02, 'style/handstream': (f) => f.a_c3 < 0.005, 'style/chordstream': (f) => f.a_c2 + f.a_c3 + f.a_c4 < 0.05,
            'style/chordjack': (f) => f.p_cj < 0.01, 'skillset/speedjack': (f) => f.p_jack < 0.01, 'skillset/wristjack': (f) => f.p_jack < 0.01, 'style/longjack': (f) => f.ljmax < 4,
            'skillset/streams': (f) => f.r_long < 8,
            'gimmick/LN inverse': (f) => f.ln < 0.2, 'style/LN density': (f) => f.ln < 0.1, 'style/LN coordination': (f) => f.ln < 0.03, 'style/LN release': (f) => f.ln < 0.05,
            'style/LN mixed': (f) => f.ln < 0.05, 'style/generic hybrid': (f) => f.ln < 0.03, 'tech/technical hybrid': (f) => f.ln < 0.03,
            'sliders/complex sv': (f) => f.v_any < 0.005, 'sliders/low sv': (f) => f.v_nslow < 0.003,
        },
        defined: {},
        fits: (type, f) => f.K >= 4 && f.K <= 8 && (f.K >= 6 ? K7.has(type) : type !== 'style/chordstream'),
    };

    const TC_OUT = {
        1: {
            'skillset/streams': (f) => f.rmax < 6, 'streams/bursts': (f) => f.rmax < 3, 'style/double bpm': (f) => f.s8 < 0.005 && f.bpm > 150,
            'style/finisher-heavy': (f) => f.big < 0.005, 'style/mono-heavy': (f) => f.mmax < 4, 'sliders/complex sv': (f) => f.sv_ch < 0.003, 'tech/complex snap': (f) => f.kinds < 2 && f.odd < 0.01,
        },
        2: {
            'tech/jump': (f) => f.jump + f.jumph < 0.03, 'skillset/streams': (f) => f.rmax < 5, 'gimmick/no hyperdashes': (f) => f.hypers > 0,
            'gimmick/long sliders': (f) => f.sl < 0.02, 'tech/hyperwalks': (f) => f.hypers === 0,
        },
    };

    const run = (t, x) => { while (Array.isArray(t)) t = x[t[0]] < t[1] ? t[2] : t[3]; return t; };

    /* null: not a map it can read. A type without `th` in the model is never guessed (wrong too often), only checked. */
    function judge(text, stars, model) {
        if (model.mode === 1 || model.mode === 2) {
            const M = root.tcMeasure, m = M[model.mode === 1 ? 'taiko' : 'catcher'](root.replayFormats.parseOsuFile(text), stars);
            return m && { no: Object.keys(TC_OUT[model.mode]).filter((type) => TC_OUT[model.mode][type](m)), low: [], guess: M.guess(model.mode, m) };
        }
        const S = model.mode === 3 ? MANIA : OSU;
        const f = model.mode === 3 ? root.maniaAnalyze.features(text, stars) : root.mapAnalyze.features(root.replayFormats.parseOsuFile(text), stars);
        if (!f) return null;
        const x = model.features.map((k) => f[k]), no = [], low = [], guess = [];
        for (const [type, m] of Object.entries(model.types)) {
            const s = m.trees.reduce((a, t) => a + run(t, x), m.base);
            if (S.out[type] && S.out[type](f)) no.push(type);
            else if (S.defined[type]) { if (S.defined[type](f)) guess.push([9, type]); else if (s < m.lo) low.push(type); }
            else if (s < m.lo) low.push(type);
            else if (m.th !== undefined && s >= m.th && S.fits(type, f)) guess.push([s - m.th, type]);
        }
        return { no, low, guess: guess.sort((a, b) => b[0] - a[0]).map((g) => g[1]).slice(0, 6) };
    }
    root.typeGuess = { judge };
})(typeof window === 'undefined' ? globalThis : window);
