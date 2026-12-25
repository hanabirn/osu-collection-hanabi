/* ===== 技能雷達 (skill radar) =====
   What a player is good at, read from their 50 best scores in one mode, weighted like pp (0.95^i, so
   the top plays count most). Each play's map is broken into skills with the play's own mods by rosu-pp
   (netlify/functions/skill-attrs.js); catch movement comes from the replay player's conversion.

   osu!:   Jump (aim without the slider part), Slider (aim's slider part), Burst (speed), Stamina
           (speed held over many hard sections), Reading (rosu-pp's reading skill), Precision (CS),
           Accuracy (acc and OD).
   taiko:  Stamina, Colour, Rhythm, Reading (rosu-pp's own skills; HD/FL add), Accuracy, Length.
   catch:  Movement (stars), Hyperdash, Dash, Pace (moves a second), Precision (CS), Reading (AR,
           HD/FL), Accuracy, Length.
   mania:  Etterna's MinaCalc skillsets (Stream, Jumpstream, Handstream, Stamina, JackSpeed, Chordjack,
           Technical; 6K/7K: Chordstream, Bracketing), for the key count most top plays use; the old
           Stars / Density / Accuracy / OD / Length / BPM only when no top play is a native mania map.

   Each axis is scaled 0-100 against fixed ranges (SR_AXES), so two players compare directly (PP 查詢's
   雙人對比 draws both). An estimate, not osu!'s own skill model; the raw values are listed beside the
   chart, with the play that shows each skill most (代表圖). Data: get_user_best (50) and get_beatmaps
   per map (both through the existing v1 proxy), skill-attrs per play, osu-file for catch. */

const skillRadarCache = new Map(); // `${userId}:${mode}:${lang}` -> profile | null
const skillMapCache = new Map();   // beatmap id -> get_beatmaps row

const clamp01 = (x) => Math.max(0, Math.min(1, x));

function srRate(mods) {
    if (mods.includes('DT') || mods.includes('NC')) return 1.5;
    if (mods.includes('HT')) return 0.75;
    return 1;
}
/* AR after HR/EZ and a clock rate (preempt time scales with the rate). */
function srEffAr(ar, mods, rate) {
    let a = ar;
    if (mods.includes('HR')) a = Math.min(10, a * 1.4);
    if (mods.includes('EZ')) a *= 0.5;
    let ms = a < 5 ? 1800 - 120 * a : 1950 - 150 * a;
    ms /= rate;
    return ms > 1200 ? (1800 - ms) / 120 : (1950 - ms) / 150;
}
/* OD after HR/EZ and a clock rate (300 window = 80 - 6·OD ms). */
function srEffOd(od, mods, rate) {
    let o = od;
    if (mods.includes('HR')) o = Math.min(10, o * 1.4);
    if (mods.includes('EZ')) o *= 0.5;
    return (80 - (80 - 6 * o) / rate) / 6;
}

/* 4 at a time (8 + 8 with the attributes got osu! to refuse requests), and a
   failed map is not remembered, so the next look tries it again. Stops early
   once stale() says nobody is waiting for it any more (the mode was switched).
   Returns how many failed. */
const SR_WORKERS = 8;
async function srFetchMaps(ids, stale) {
    const todo = ids.filter((id) => !skillMapCache.has(id));
    let i = 0, failed = 0;
    const worker = async () => {
        while (i < todo.length && !(stale && stale())) {
            const id = todo[i++];
            try {
                const r = await osuFetch(`b=${id}`);
                skillMapCache.set(id, Array.isArray(r) ? r[0] || null : null);
            } catch {
                failed++;
            }
        }
    };
    await Promise.all(Array.from({ length: SR_WORKERS }, worker));
    return failed;
}

/* Each top play's map broken into skills with the play's own mods (netlify/functions/skill-attrs.js,
   rosu-pp), 4 at a time. */
const skillAttrCache = new Map(); // `${beatmapId}:${mods}:${mode}` -> attributes | null
const SR_DIFF_MODS = new Set(['EZ', 'HR', 'DT', 'NC', 'HT', 'FL', 'HD']);
const srModKey = (mods) => mods.filter((m) => SR_DIFF_MODS.has(m)).join('');
async function srFetchAttrs(plays, mode, stale) {
    const keys = [...new Set(plays.map((p) => `${p.beatmap_id}:${srModKey(decodeOsuMods(p.enabled_mods))}:${mode}`))]
        .filter((k) => !skillAttrCache.has(k));
    let i = 0, failed = 0;
    const worker = async () => {
        while (i < keys.length && !(stale && stale())) {
            const k = keys[i++];
            const [id, mods] = k.split(':');
            try {
                const r = await fetch(`/.netlify/functions/skill-attrs?id=${id}&mods=${mods}&m=${mode}`);
                if (r.ok) skillAttrCache.set(k, await r.json());
                else if (r.status === 404) skillAttrCache.set(k, null);
                else failed++;
            } catch {
                failed++;
            }
        }
    };
    await Promise.all(Array.from({ length: SR_WORKERS }, worker));
    return failed;
}

/* osu!catch: how a map makes the catcher move, from the replay player's own conversion (js/replay/catch.js:
   fruit positions, HR offsets, hyperdashes as osu! marks them). hyper / dash: the share of moves that need a
   hyperdash / a dash (faster than walking, past half the plate); movesPerSec: moves past half the plate a
   second (with DT / HT). */
const skillMoveCache = new Map(); // `${beatmapId}:${mod bits}` -> moves | null
const SR_CATCH_BITS = 2 | 16 | 64 | 256 | 512; // EZ HR DT HT NC
function srCatchMoves(map, bits) {
    const prep = window.replayCatch.prepareCatch(map, { mods: bits, frames: [] });
    const pal = prep.flat.filter((o) => o.kind === 'fruit' || o.kind === 'droplet');
    if (pal.length < 10) return null;
    const half = prep.catchWidth / 2;
    let hyper = 0, dash = 0, moves = 0;
    for (let i = 0; i < pal.length - 1; i++) {
        const a = pal[i], b = pal[i + 1];
        const dt = Math.max(1, b.time - a.time), dx = Math.abs(b.ex - a.ex);
        if (a.hyper) hyper++;
        else if ((dx - half) / dt > 0.5) dash++;
        if (dx > half) moves++;
    }
    const n = pal.length - 1, span = (pal[pal.length - 1].time - pal[0].time) / prep.rate / 1000;
    return { hyper: hyper / n, dash: dash / n, movesPerSec: moves / Math.max(1, span) };
}
async function srFetchCatchMoves(plays, stale) {
    if (!window.replayCatch || !window.replayFormats) return 0;
    const keys = [...new Set(plays.map((p) => `${p.beatmap_id}:${Number(p.enabled_mods) & SR_CATCH_BITS}`))].filter((k) => !skillMoveCache.has(k));
    const texts = new Map();
    let i = 0, failed = 0;
    const worker = async () => {
        while (i < keys.length && !(stale && stale())) {
            const k = keys[i++];
            const [id, bits] = k.split(':');
            try {
                if (!texts.has(id)) {
                    const r = await fetch(`/.netlify/functions/osu-file?b=${id}`);
                    if (r.status === 404) { skillMoveCache.set(k, null); continue; }
                    if (!r.ok) { failed++; continue; }
                    texts.set(id, (await r.json()).text);
                }
                skillMoveCache.set(k, srCatchMoves(window.replayFormats.parseOsuFile(texts.get(id)), Number(bits)));
            } catch {
                skillMoveCache.set(k, null); // a map the engine can't read: drawn without it
            }
        }
    };
    await Promise.all(Array.from({ length: SR_WORKERS }, worker));
    return failed;
}

/* osu!mania: Etterna's MinaCalc (assets/minacalc/, MIT), the same calculator mania-tracker.com uses.
   Each top play's score-specific rating (SSR) per skillset at the play's rate and accuracy; a player's
   skillset is Etterna's aggregate of those (srAggregate). Only native mania maps (converts are left out). */
/* osu!mania for MinaCalc: a native mania .osu → rows (column bits, seconds) and the key count; null for
   other modes. Long notes count at their head, as Etterna counts taps. */
function srManiaRows(text) {
    const lines = String(text).split(/\r?\n/);
    let sec = '', mode = 0, keys = 0, nObj = 0, nLn = 0;
    const byTime = new Map();
    for (const raw of lines) {
        const line = raw.trim();
        if (!line || line.startsWith('//')) continue;
        const h = /^\[(\w+)\]$/.exec(line);
        if (h) { sec = h[1]; continue; }
        if (sec === 'General' && /^Mode\s*:/.test(line)) mode = Number(line.split(':')[1]);
        else if (sec === 'Difficulty' && /^CircleSize\s*:/.test(line)) keys = Math.round(Number(line.split(':')[1]));
        else if (sec === 'HitObjects') {
            const p = line.split(',');
            const x = Number(p[0]), t = Number(p[2]);
            if (!Number.isFinite(x) || !Number.isFinite(t) || !keys) continue;
            const col = Math.min(keys - 1, Math.max(0, Math.floor((x * keys) / 512)));
            byTime.set(t, (byTime.get(t) || 0) | (1 << col));
            nObj++;
            if (Number(p[3]) & 128) nLn++;
        }
    }
    if (mode !== 3 || !keys || byTime.size < 2) return null;
    const times = [...byTime.keys()].sort((a, b) => a - b);
    return { keys, ln: nObj ? nLn / nObj : 0, notes: times.map((t) => byTime.get(t) >>> 0), times: times.map((t) => t / 1000) };
}
/* Etterna's player rating from a list of scores' values (MinaCalcHelpers.h aggregate_skill, MIT):
   the rating where 2^(r/10) first stays above Σ max(0, 2/erfc(0.1(v − r)) − 2), times 1.05. */
function srErfc(x) { // Numerical Recipes erfc, |error| < 1.2e-7
    const z = Math.abs(x), t = 1 / (1 + 0.5 * z);
    const r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return x >= 0 ? r : 2 - r;
}
function srAggregate(values) {
    let rating = 0, res = 10.24;
    for (let i = 0; i < 11; i++) {
        let sum;
        do {
            rating += res;
            sum = 0;
            for (const v of values) sum += Math.max(0, 2 / srErfc(0.1 * (v - rating)) - 2);
        } while (Math.pow(2, rating * 0.1) < sum);
        rating -= res;
        res /= 2;
    }
    return (rating + res * 2) * 1.05;
}

const SR_MINA_DIR = 'assets/minacalc/';
let srMinaPromise = null;
function srMinaCalc() {
    if (!srMinaPromise) {
        srMinaPromise = new Promise((ok, no) => {
            if (window.createMinaCalc) { ok(); return; }
            const el = document.createElement('script');
            el.src = `${SR_MINA_DIR}minacalc.js`;
            el.onload = () => ok();
            el.onerror = () => no(new Error('minacalc did not load'));
            document.head.appendChild(el);
        }).then(() => window.createMinaCalc({ locateFile: (f) => SR_MINA_DIR + f }))
            .catch((e) => { srMinaPromise = null; throw e; });
    }
    return srMinaPromise;
}
function srMinaRun(M, r, rate, goal) {
    const n = r.notes.length, pn = M._malloc(n * 4), pt = M._malloc(n * 4), po = M._malloc(32);
    try {
        M.HEAPU32.set(r.notes, pn >> 2);
        M.HEAPF32.set(r.times, pt >> 2);
        if (M._mina_calc(pn, pt, n, rate, goal, r.keys, po) < 8) return null;
        return Array.from(M.HEAPF32.subarray(po >> 2, (po >> 2) + 8));
    } finally { M._free(pn); M._free(pt); M._free(po); }
}
const skillManiaCache = new Map(); // `${beatmapId}:${rate}:${accuracy}` -> { keys, ssr: [8] } | null
const srManiaKey = (p) => {
    const mods = decodeOsuMods(p.enabled_mods);
    return `${p.beatmap_id}:${srRate(mods)}:${((p._acc != null ? p._acc : parseFloat(calcOsuAccuracy(p, 3))) / 100).toFixed(4)}`;
};
/* Sunny's star rating with long notes (js/mania-sunny.js), once per map and rate. */
const skillSunnyCache = new Map();
function srSunny(id, rate, map) {
    const key = `${id}:${rate}`;
    if (!skillSunnyCache.has(key)) {
        let r = null;
        try { r = map ? sunnyCalc(map, Number(rate)) : null; } catch (e) { console.warn('Sunny SR:', e); }
        skillSunnyCache.set(key, r ? { sr: r.sr, release: r.release, kinds: sunnyLnKinds(r.ln), share: r.ln.share } : null);
    }
    return skillSunnyCache.get(key);
}
const srFetchMania = (plays, stale) => srFetchManiaKeys(plays.map(srManiaKey), stale);
async function srFetchManiaKeys(allKeys, stale) {
    const keys = [...new Set(allKeys)].filter((k) => !skillManiaCache.has(k));
    if (!keys.length) return 0;
    const M = await srMinaCalc();
    const texts = new Map();
    let i = 0, failed = 0;
    const worker = async () => {
        while (i < keys.length && !(stale && stale())) {
            const k = keys[i++];
            const [id, rate, goal] = k.split(':');
            try {
                if (!texts.has(id)) {
                    const r = await fetch(`/.netlify/functions/osu-file?b=${id}`);
                    if (r.status === 404) { skillManiaCache.set(k, null); continue; }
                    if (!r.ok) { failed++; continue; }
                    const text = (await r.json()).text;
                    texts.set(id, { rows: srManiaRows(text), sunny: typeof sunnyParse === 'function' ? sunnyParse(text) : null });
                }
                const { rows, sunny } = texts.get(id);
                const ssr = rows ? srMinaRun(M, rows, Number(rate), Number(goal)) : null;
                skillManiaCache.set(k, ssr ? { keys: rows.keys, ssr, ln: rows.ln, sunny: srSunny(id, rate, sunny) } : null);
            } catch {
                skillManiaCache.set(k, null);
            }
        }
    };
    await Promise.all(Array.from({ length: SR_WORKERS }, worker));
    return failed;
}
// MinaCalc's skillsets after Overall, in its order; 6K / 7K call two of them by other names (as Etterna)
const SR_MINA_SETS = ['stream', 'jumpstream', 'handstream', 'stamina', 'jackspeed', 'chordjack', 'technical'];
const srMinaName = (k, keys) => (keys === 4 ? k : { jumpstream: 'chordstream', handstream: 'bracketing' }[k] || k);

/* The axes of each mode. val(f): one play's number for the axis (f: its features, below), also used
   to pick the play that shows the skill most (代表圖); norm(v): 0-1 on the radar, from the weighted
   average; text(V): the raw numbers beside it (V: every feature's weighted average). The ranges come from
   the best plays of players from rank ~60 to ~800,000 (2026-12-22), so a top player sits near the edge. */
const srN = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');
const srAccOd = (accLo, accSpan, odLo, odSpan) => (f) => 0.7 * clamp01((f.acc - accLo) / accSpan) + 0.3 * clamp01((f.od - odLo) / odSpan);
const srLength = (f) => 0.5 * clamp01((f.len - 60) / 240) + 0.5 * clamp01((f.combo - 300) / 2200);
const srLengthText = (V) => `${fmtMapLength(V.len)} · ${Math.round(V.combo).toLocaleString()}x`;
const srHdFl = (V) => `${V.hd > 0.05 ? ` · HD ${Math.round(V.hd * 100)}%` : ''}${V.fl > 0.05 ? ` · FL ${Math.round(V.fl * 100)}%` : ''}`;
const SR_AXES = {
    0: [
        { k: 'jump', val: (f) => f.aim * (1 - f.atw), norm: (v) => v / 5, text: (V) => srN(V.aim * (1 - V.atw)) },
        { k: 'slider', val: (f) => f.aim * f.atw, norm: (v) => v / 2.5, text: (V) => srN(V.aim * V.atw) },
        { k: 'burst', val: (f) => f.speed, norm: (v) => v / 4.2, text: (V) => `${srN(V.speed)} · ${Math.round(V.bpm)} BPM` },
        { k: 'stamina', val: (f) => (f.speed * f.sdc) / (f.sdc + 250), norm: (v) => v / 2.4, text: (V) => `${srN((V.speed * V.sdc) / (V.sdc + 250))} · ${srLengthText(V)}` },
        { k: 'read', val: (f) => f.reading, norm: (v) => v / 4.5, text: (V) => `${srN(V.reading)} · AR ${srN(V.ar, 1)}${srHdFl(V)}` },
        { k: 'precision', val: (f) => f.cs, norm: (v) => (v - 3.5) / 2.5, text: (V) => `CS ${srN(V.cs, 1)}` },
        { k: 'acc', val: srAccOd(88, 12, 7, 4), norm: (v) => v, text: (V) => `${srN(V.acc)}% · OD ${srN(V.od, 1)}` },
    ],
    1: [
        { k: 'stamina', val: (f) => f.stamina, norm: (v) => v / 5, text: (V) => srN(V.stamina) },
        { k: 'colour', val: (f) => f.color, norm: (v) => v / 2.6, text: (V) => srN(V.color) },
        { k: 'rhythm', val: (f) => f.rhythm, norm: (v) => v / 1.6, text: (V) => srN(V.rhythm) },
        { k: 'read', val: (f) => f.reading + 0.4 * f.hd + 0.6 * f.fl, norm: (v) => v / 1.4, text: (V) => `${srN(V.reading)}${srHdFl(V)}` },
        { k: 'acc', val: srAccOd(90, 10, 5, 5), norm: (v) => v, text: (V) => `${srN(V.acc)}% · OD ${srN(V.od, 1)}` },
        { k: 'length', val: srLength, norm: (v) => v, text: srLengthText },
    ],
    2: [
        { k: 'move', val: (f) => f.stars, norm: (v) => v / 8.5, text: (V) => `${srN(V.stars)}★` },
        { k: 'hyper', val: (f) => f.hyper, norm: (v) => v / 0.4, text: (V) => `${Math.round(V.hyper * 100)}%` },
        { k: 'dash', val: (f) => f.dash, norm: (v) => v / 0.2, text: (V) => `${Math.round(V.dash * 100)}%` },
        { k: 'pace', val: (f) => f.mps, norm: (v) => v / 8, text: (V) => `${srN(V.mps, 1)}/s` },
        { k: 'precision', val: (f) => f.cs, norm: (v) => (v - 2.5) / 3, text: (V) => `CS ${srN(V.cs, 1)}` },
        { k: 'read', val: (f) => clamp01((f.ar - 7) / 3.5) + 0.15 * f.hd + 0.25 * f.fl, norm: (v) => v, text: (V) => `AR ${srN(V.ar, 1)}${srHdFl(V)}` },
        { k: 'acc', val: (f) => clamp01((f.acc - 94) / 6), norm: (v) => v, text: (V) => `${srN(V.acc)}%` },
        { k: 'length', val: srLength, norm: (v) => v, text: srLengthText },
    ],
    3: [
        { k: 'stars', val: (f) => f.stars, norm: (v) => v / 8, text: (V) => `${srN(V.stars)}★` },
        { k: 'density', val: (f) => f.density, norm: (v) => (v - 5) / 20, text: (V) => `${srN(V.density, 1)}/s` },
        { k: 'acc', val: (f) => f.acc, norm: (v) => (v - 90) / 10, text: (V) => `${srN(V.acc)}%` },
        { k: 'od', val: (f) => f.od, norm: (v) => (v - 5) / 6, text: (V) => `OD ${srN(V.od, 1)}` },
        { k: 'length', val: srLength, norm: (v) => v, text: srLengthText },
        { k: 'bpm', val: (f) => f.bpm, norm: (v) => (v - 120) / 180, text: (V) => `${Math.round(V.bpm)} BPM` },
    ],
};

/* One play's features: the map's skill numbers with the play's mods (a: skill-attrs; mv: catch moves),
   the v1 map row (m) for length, BPM and objects, and the play itself. */
function srFeatures(p, m, a, mv, mode) {
    const mods = decodeOsuMods(p.enabled_mods);
    const rate = srRate(mods);
    const hit = (Number(m.hit_length) || Number(m.total_length) || 1) / rate;
    const objects = (Number(m.count_normal) || 0) + (Number(m.count_slider) || 0) + (Number(m.count_spinner) || 0);
    const num = (x, fb = 0) => (Number.isFinite(Number(x)) && x !== null && x !== undefined ? Number(x) : fb);
    const f = {
        stars: num(a && a.stars, parseFloat(m.difficultyrating) || 0),
        acc: p._acc != null ? p._acc : parseFloat(calcOsuAccuracy(p, mode)),
        od: num(a && a.od, srEffOd(parseFloat(m.diff_overall) || 0, mods, rate)),
        ar: num(a && a.ar, srEffAr(parseFloat(m.diff_approach) || 0, mods, rate)),
        cs: num(a && a.cs, parseFloat(m.diff_size) || 0),
        len: hit, combo: Number(p.maxcombo) || (p._acc != null ? Number(m.max_combo) || 0 : 0), bpm: (parseFloat(m.bpm) || 0) * rate, density: objects / Math.max(1, hit),
        hd: mods.includes('HD') ? 1 : 0, fl: mods.includes('FL') ? 1 : 0,
        aim: num(a && a.aim), speed: num(a && a.speed), reading: num(a && a.reading), atw: num(a && a.aimTopWeightedSliderFactor),
        sdc: num(a && a.speedDifficultStrainCount), stamina: num(a && a.stamina), color: num(a && a.color), rhythm: num(a && a.rhythm),
        hyper: mv ? mv.hyper : NaN, dash: mv ? mv.dash : NaN, mps: mv ? mv.movesPerSec : NaN,
    };
    // modes whose own numbers this play lacks (no skill-attrs answer) keep NaN, so it is left out of those axes
    if (!a && mode !== 3) for (const k of ['aim', 'speed', 'reading', 'atw', 'sdc', 'stamina', 'color', 'rhythm']) f[k] = NaN;
    return f;
}

/* A skill over a list of plays (in pp order): plays weighted 0.95^i by their place in the list. */
const srWeighted = (val) => (sub) => {
    let s = 0, w = 0;
    sub.forEach((r, i) => { const k = SR_WEIGHT(i, r.t); s += k * val(r); w += k; });
    return w ? s / w : NaN;
};
// srWeighted with each play's weight times the skill's share of its map (r.share, computeSkillProfile)
const srShareWeighted = (val, k) => (sub) => {
    let s = 0, w = 0;
    sub.forEach((r, i) => { const q = SR_WEIGHT(i, r.t) * ((r.share && r.share[k]) || 0); s += q * val(r); w += q; });
    return w > 0 ? s / w : NaN;
};
/* One axis in depth (the 詳細分析 rows), after skillset!analyzer's ideas (owner 2026-12-22):
   avg — the skill from every play that has it (agg); n — how many plays that is (few: 暫定);
   ceil — the mean of the three plays that show it most, on the same 0-1 scale (上限: shown more than once,
   so one freak play does not make it 100);
   top — the three plays (different maps) that show it most;
   hist — the skill as the top plays stood at 12 dates from the oldest of them to now (agg over the
   plays set by then), so a rise shows which play lifted it. */
const SR_FEW = 10;
const SR_LN_FULL = 9.5; // LN axis: 100 at this many Sunny stars of long-note play
const SR_LN_KINDS = ['hybrid', 'jack', 'inverse', 'speed'];
function srAxisDetail(rows, val, agg, norm) {
    const have = rows.filter((r) => Number.isFinite(val(r)));
    const avg = have.length ? agg(have) : NaN;
    const sorted = [...have].sort((a, b) => val(b) - val(a));
    const top = [], seen = new Set();
    for (const r of sorted) {
        if (seen.has(r.map.id)) continue;
        seen.add(r.map.id);
        top.push({ ...r.map, mods: r.mods, pp: r.pp, v: val(r), s: clamp01(norm(val(r))), t: r.t });
        if (top.length === 3) break;
    }
    const ceil = top.length ? Math.max(top.reduce((t, x) => t + x.s, 0) / top.length, Number.isFinite(avg) ? clamp01(norm(avg)) : 0) : 0;
    let hist = [];
    const dated = have.filter((r) => r.t > 0);
    if (dated.length >= 3) {
        const t0 = Math.min(...dated.map((r) => r.t)), t1 = Math.max(Date.now(), t0 + 1);
        hist = Array.from({ length: 12 }, (_, i) => {
            const t = t0 + ((t1 - t0) * i) / 11;
            const sub = dated.filter((r) => r.t <= t);
            return { t, v: sub.length ? clamp01(norm(agg(sub))) : 0, n: sub.length };
        });
    }
    return { avg, n: have.length, ceil, top, hist, val, agg, norm };
}
/* 練弱項's star range: a little below the top plays (stars with their mods), so the map trains the one skill
   instead of being hard all round (owner 2026-12-23: the old range, 25th-75th percentile ±0.2, gave maps
   players could hardly pass). From 0.8★ under the easier quarter of the top plays to 0.3★ under their
   median, at least 0.5★ wide. */
function srStarBand(rows) {
    const st = rows.map((r) => r.f.stars).filter((x) => x > 0).sort((a, b) => a - b);
    if (!st.length) return null;
    const q = (p) => st[Math.min(st.length - 1, Math.floor(p * (st.length - 1)))];
    const hi = Math.max(1, q(0.5) - 0.3);
    return { lo: Math.max(0.5, Math.min(q(0.25) - 0.8, hi - 0.5)), hi };
}

/* The mods 練弱項 suggests maps with (owner 2026-12-23): the combination most top plays use, when over half
   of them use it (NC counts as DT; NF, SD, PF and the like change nothing). A DT player gets maps to play
   with DT at their DT level, not nomod maps that hard. Mania: only the rate mods. */
function srPracticeMods(rows, mode) {
    const keep = mode === 3 ? ['DT', 'HT'] : ['EZ', 'HD', 'HR', 'DT', 'HT', 'FL'];
    const count = new Map();
    for (const r of rows) {
        const k = [...new Set(r.mods.map((x) => (x === 'NC' ? 'DT' : x)).filter((x) => keep.includes(x)))].sort((a, b) => keep.indexOf(a) - keep.indexOf(b)).join(',');
        count.set(k, (count.get(k) || 0) + 1);
    }
    const [best, n] = [...count].sort((a, b) => b[1] - a[1])[0] || ['', 0];
    return best && n > rows.length / 2 ? best.split(',') : [];
}
const SR_MOD_BIT = { EZ: 2, HD: 8, HR: 16, DT: 64, HT: 256, FL: 1024 };
/* How much a mod can change the stars (low, high), to find nomod candidates whose stars with the mods may
   fall in the band; the exact stars with the mods (skill-attrs) then decide. */
function srModStarSpan(mods, mode) {
    let lo = 1, hi = 1;
    const m = (a, b) => { lo *= a; hi *= b; };
    if (mods.includes('DT')) m(1.2, 1.6);
    if (mods.includes('HT')) m(0.6, 0.85);
    if (mods.includes('HR') && mode !== 3) m(1, mode === 1 ? 1.15 : 1.2);
    if (mods.includes('EZ') && mode !== 3) m(0.6, 0.95);
    if (mods.includes('FL') && mode === 0) m(1, 1.35);
    if (mods.includes('HD') && mode === 0) m(1, 1.05);
    return [lo, hi];
}

/* What the top plays are set with: the share of plays with each mod (NC counts as DT), and without any. */
function srModShare(rows) {
    const share = {};
    for (const r of rows) {
        const ms = r.mods.map((x) => (x === 'NC' ? 'DT' : x)).filter((x) => ['HD', 'HR', 'DT', 'HT', 'EZ', 'FL'].includes(x));
        for (const x of ms.length ? ms : ['NM']) share[x] = (share[x] || 0) + 1 / rows.length;
    }
    return share;
}

/* How much each play counts, by its place in the pp order (0 = best) and its date (ms). Two ways the visitor
   picks between (owner 2026-12-24): 整體實力 (all) — the top 100, each place 0.98 of the one before, so the
   second fifty still weigh about a quarter; 近期實力 (recent) — the same, a play a year old counting half.
   Mania's skillsets are Etterna's aggregate (no weights): 近期 there reads only the last year's plays. */
const SR_YEAR = 365 * 864e5;
const SR_WEIGHTS = {
    all: (i) => Math.pow(0.98, i),
    recent: (i, t) => Math.pow(0.98, i) * (t ? Math.pow(0.5, Math.max(0, Date.now() - t) / SR_YEAR) : 0.5),
};
let srWeightMode = (() => { try { return localStorage.getItem('srWeight') === 'recent' ? 'recent' : 'all'; } catch { return 'all'; } })();
let srWCur = SR_WEIGHTS.all; // the profile being worked out (set after its last await)
var SR_WEIGHT = (i, t) => srWCur(i, t);
/* Plays (in pp order) → rows: each play's features from what was fetched (srFetchMaps / Attrs / CatchMoves /
   Mania); a play whose map could not be read is left out. */
function srRows(plays, mode) {
    const rows = [];
    plays.forEach((p, idx) => {
        const m = skillMapCache.get(String(p.beatmap_id));
        if (!m) return;
        const mods = decodeOsuMods(p.enabled_mods);
        const a = skillAttrCache.get(`${p.beatmap_id}:${srModKey(mods)}:${mode}`) || null;
        const mv = mode === 2 ? skillMoveCache.get(`${p.beatmap_id}:${Number(p.enabled_mods) & SR_CATCH_BITS}`) || null : null;
        const mina = mode === 3 ? skillManiaCache.get(srManiaKey(p)) || null : null;
        const t = Date.parse(/T/.test(String(p.date || '')) ? p.date : `${String(p.date || '').replace(' ', 'T')}Z`);
        rows.push({ play: p, w: SR_WEIGHT(idx, Number.isFinite(t) ? t : 0), f: srFeatures(p, m, a, mv, mode), mods, pp: Number(p.pp) || 0, mina, t: Number.isFinite(t) ? t : 0,
            map: { id: String(p.beatmap_id), setId: String(m.beatmapset_id || ''), title: m.title || '', version: m.version || '', stars: Number(m.difficultyrating) || 0 } });
    });
    return rows;
}

/* Throws when osu! can't be reached (nothing is remembered, so trying again
   works); null only when the player really has no plays in this mode.
   stale(): nobody wants this any more, stop asking osu! (returns undefined). */
/* The radar against players of the same level (owner 2026-12-23, "A"): each axis as the share of sampled
   players near this player's pp that this player beats on it. SR_PEER_SAMPLE[mode] = { k: axis names
   (mania: `${axis}@${keys}`), p: [[x, v1, v2, …], …] } — x = log10 of a sampled player's pp from their top
   plays (Σ pp·0.95^i, ppEst), v the raw axis value (null: none). Each sampled player counts by how near
   their pp is (exp(-(Δx/0.2)²/2): about ±60% pp) and counts as beaten softly (Φ of the gap over 0.15 of the
   axis's spread), so the share is smooth. At the very top the peers are the top sampled players (no
   curve run past the data). Fewer than 5 near players' worth: the absolute scale (ax.norm). Sampled
   2026-12-23 (scratchpad radar-cal: rankings, country rankings, random accounts, the event's sign-ups).
   mania: 4K only (242 players: est = pp of their 4K plays with at least 20 4K plays (kp), or older rows with 45 of 50 plays 4K;
   2026-12-24, _event-test/sample-mania.cjs); 7K had 26, too few, so 7K
   keeps the absolute scale (no `@7` axes in the table).
   雙人對比 keeps the absolute scale, so two players of different levels can be told apart (scale 'abs'). */
const SR_PEER_SAMPLE = {"0":{"k":["jump","slider","burst","stamina","read","precision","acc"],"p":[[3.094,1.283,2.897,1.685,0.3025,0.5783,4.034,0.4144],[3.615,1.798,1.601,2.564,0.893,2.231,4.224,0.7016],[3.959,3.153,1.305,2.864,1.3,1.583,4.31,0.8108],[3.95,2.843,1.334,3.068,1.141,2.349,4.596,0.8573],[3.932,2.574,1.312,3.327,1.758,2.492,4.25,0.7926],[3.923,2.53,2.293,2.776,0.8072,1.741,4.137,0.8312],[3.341,1.819,1.395,1.953,0.6711,0.9853,4.546,0.6639],[3.804,2.279,1.809,2.618,0.9061,1.111,4.958,0.842],[3.459,2.434,1.494,2.062,0.581,1.043,4.061,0.4576],[3.843,2.41,1.466,2.521,0.7911,2.437,4.23,0.8062],[3.634,1.878,1.507,2.371,0.8773,2.188,3.983,0.7225],[3.373,1.926,1.847,1.635,0.337,1.742,4.92,0.684],[4.037,3.582,2.08,3.241,2.256,1.507,5.04,0.8657],[3.941,2.989,1.774,2.774,1.365,1.364,5.265,0.8654],[4.027,2.936,1.878,2.992,1.677,2.688,4.809,0.8332],[3.609,2.47,0.9743,1.953,0.4813,0.8744,3.966,0.7762],[3.887,2.883,1.671,2.514,0.9684,1.46,4.19,0.8219],[3.937,2.713,1.797,2.224,0.7501,2.094,4.148,0.8922],[2.066,2.349,3.116,1.334,0.3357,0.9246,4.012,0.04937],[3.962,3.11,1.639,3.045,1.652,1.692,4.021,0.7579],[3.591,2.168,1.38,2.166,0.5986,1.607,3.985,0.661],[3.243,1.424,2.452,1.756,0.4132,1.848,3.987,0.6468],[2.813,0.5599,2.642,0.8638,0.1168,0.3328,4.102,0.6052],[3.842,2.788,1.473,2.779,1.216,2.43,4.207,0.7504],[3.638,2.438,1.255,2.108,0.5122,0.8564,4.25,0.738],[3.935,2.814,1.215,3.005,1.347,2.323,4.366,0.8195],[3.347,2.409,1.425,1.776,0.422,0.8363,4.062,0.354],[3.657,2.421,1.259,2.152,0.6213,0.97,4.069,0.7757],[3.877,3.064,1.674,2.295,0.7433,1.672,3.983,0.7983],[4.062,3.383,1.161,3.192,1.998,1.477,4.62,0.858],[1.472,0.8637,2.41,0.7955,0.1025,0.7372,5.109,0],[1.799,0.3583,1.741,0.7653,0.1421,0.6743,4.281,0.145],[3.826,2.572,1.839,2.317,0.9192,1.339,4.217,0.7855],[1.934,0.5954,2.598,0.7165,0.1016,0.5737,3.92,0.1762],[1.945,0.818,2.49,0.9073,0.1512,0.6368,4.68,0.0652],[2.213,0.8729,2.605,1.237,0.2615,0.7609,4.176,0.01898],[2.006,0.7969,1.956,0.7407,0.09371,0.7418,4.129,0.1417],[2.372,0.638,3.096,1.415,0.2319,0.4837,3.938,0.01961],[2.345,0.8731,3.272,1.007,0.1645,0.6529,4.344,0.1417],[2.5,0.6386,3.251,1.1,0.1679,0.5855,3.952,0.1305],[2.364,0.8901,3.313,0.9295,0.1493,0.7512,4.008,0.3762],[2.6,0.8039,2.894,1.152,0.2345,0.9042,3.865,0.4159],[2.474,0.9411,2.432,1.157,0.197,0.8629,4.314,0.1953],[2.715,0.676,3.038,0.9339,0.1696,0.4384,4.282,0.5019],[2.782,1.183,2.693,1.6,0.2577,0.5809,4.129,0.1481],[2.836,0.8671,3.411,1.305,0.2609,0.5439,4.058,0.454],[2.97,2.24,1.499,1.57,0.2319,0.6267,4.08,0.1605],[2.91,1.693,2.076,2.017,0.4951,0.8412,4.024,0.1858],[3.108,1.447,2.009,1.648,0.3218,1.438,4.027,0.447],[3.148,1.746,1.974,1.876,0.372,0.8468,4.061,0.1479],[3.177,0.9726,2.817,1.545,0.3125,0.7198,4.057,0.4636],[3.192,1.388,1.725,1.616,0.2293,0.7494,4.125,0.5773],[3.246,2.333,1.433,1.914,0.391,0.9021,4.12,0.1908],[3.264,1.612,1.991,1.673,0.283,0.7335,4.192,0.6242],[3.361,2.02,2.101,1.667,0.3677,1.015,4.03,0.3686],[3.38,2.562,1.351,2.127,0.5168,0.9596,4.032,0.2758],[3.399,1.975,1.589,1.736,0.3266,0.8425,4.029,0.564],[3.67,2.675,1.215,2.082,0.5225,1.028,4.206,0.7354],[3.95,3.125,1.273,3.21,1.43,1.467,4.346,0.7785],[3.999,3.199,0.9107,3.312,2.119,2.073,4.612,0.8419],[3.733,2.39,1.345,2.536,0.7394,2.165,4.032,0.7798],[4.012,2.89,2.09,2.3,0.6623,2.287,3.792,0.8894],[4.022,3.099,1.613,3.341,1.376,2.321,4.112,0.8262],[4.027,2.935,1.69,3.694,2.038,2.277,4.309,0.8566],[4.033,3.356,1.922,3.224,1.305,2.622,3.994,0.8013],[4.041,3.463,1.508,2.364,0.8474,1.803,4.659,0.8633],[4.037,3.603,0.6967,3.375,2.537,1.242,4.861,0.8498],[4.045,3.336,1.71,2.688,1.011,2.352,4.225,0.8503],[4.047,3.335,0.9648,3.756,2.247,1.487,4.23,0.8451],[4.052,3.441,1.213,3.419,2.086,2.37,5.031,0.8677],[4.06,3.317,1.132,3.402,2.184,2.177,4.735,0.837],[4.053,3.011,1.889,2.992,0.8524,2.463,4.041,0.8865],[4.063,3.44,0.6683,3.592,2.462,2.612,4.777,0.8595],[4.077,3.655,0.5735,3.303,2.314,2.589,5.111,0.8726],[4.083,3.593,0.5272,3.337,2.351,2.503,5.036,0.8729],[4.082,3.279,1.327,3.592,1.962,2.181,4.3,0.8247],[4.086,3.505,1.075,3.652,2.598,2.326,4.795,0.8479],[4.09,2.771,2.531,2.576,0.6381,2.733,4.09,0.8896],[4.098,3.79,1.623,2.885,0.7534,2.779,4.311,0.7943],[4.103,3.564,1.519,3.707,2.296,2.181,4.392,0.8318],[4.107,3.225,1.476,3.952,2.175,2.291,4.048,0.8407],[4.109,3.38,1.296,3.997,2.364,1.735,4.765,0.8203],[4.117,4.078,1.042,3.339,2.366,2.591,5.537,0.8682],[4.122,3.195,1.502,4.117,2.685,1.554,4.203,0.7914],[4.132,3.779,1.7,2.989,1.386,2.289,4.867,0.8333],[4.126,2.668,1.7,5.207,2.687,1.898,3.917,0.6302],[4.132,3.587,1.452,3.747,2.327,1.98,4.306,0.8219],[4.132,3.471,1.229,3.305,2.327,2.78,5.078,0.8518],[4.12,3.643,0.8233,3.646,2.703,1.385,5.057,0.8631],[4.142,3.166,1.159,4.613,2.423,2.533,3.968,0.8244],[4.164,4.428,0.5611,3.483,2.603,1.594,5.568,0.8502],[4.146,3.27,3.107,3.074,0.956,3.037,4.276,0.7017],[4.188,4.537,1.012,3.468,2.404,1.748,6.047,0.8117],[4.169,3.241,1.245,4.456,2.138,2.738,3.997,0.8332],[4.19,3.861,1.725,3.769,2.589,2.383,4.928,0.8526],[4.193,3.234,2.399,5.062,2.572,2.927,3.969,0.5772],[4.215,4.672,0.4671,3.463,2.58,2.752,5.725,0.8742],[4.2,3.517,2.546,2.747,0.7245,2.778,4.006,0.8259],[4.235,3.509,1.625,4.992,2.846,2.337,4,0.7662],[4.226,3.104,1.534,4.827,2.736,1.974,4.198,0.8622],[4.235,3.532,1.328,4.755,3.029,1.858,4.257,0.8402],[4.256,3.544,2.909,3.14,1.192,3.278,4.075,0.8459],[4.264,3.86,2.215,3.502,1.213,3.303,4.06,0.8136],[4.266,4.033,1.304,4.04,2.61,2.61,4.856,0.8925],[4.27,3.488,1.444,4.764,2.646,2.542,4.439,0.8585],[4.286,3.266,3.289,2.697,0.7501,3.468,4.453,0.9049],[4.286,4.689,0.7698,3.782,2.827,1.895,5.541,0.886],[4.291,3.824,2.492,2.952,1.262,4.299,5.285,0.7122],[4.296,2.882,2.085,5.231,2.95,2.593,3.973,0.8798],[4.308,3.999,1.718,4.507,2.581,3.134,4.208,0.8746],[4.333,3.734,2.826,2.904,0.9077,3.586,4.307,0.8603],[4.359,4.315,0.8295,5.333,3.464,3.428,4.11,0.8003],[4.356,3.861,1.113,5.589,3.224,2.733,4.126,0.8142],[4.473,4.636,2.534,3.38,1.676,4.238,4.485,0.8867],[4.386,4.121,1.731,5.207,2.74,3.65,4.071,0.8051],[4.447,3.498,2.844,5.979,3.362,3.427,4.156,0.7705]]},"1":{"k":["stamina","colour","rhythm","read","acc","length"],"p":[[4.089,4.311,2.03,1.446,0.6988,0.7506,0.4839],[3.709,2.832,1.236,1.091,0.3719,0.6879,0.3898],[3.792,3.332,1.367,1.108,0.5609,0.6787,0.2595],[2.465,0.9756,0.5018,0.09936,0.0002,0.3568,0.08324],[4.106,3.465,1.742,1.313,1.532,0.9164,0.5643],[3.766,3.082,1.309,1.249,0.3475,0.6315,0.1722],[4.233,4.826,2.312,1.574,0.7647,0.8759,0.7246],[3.834,3.234,1.415,1.165,0.6108,0.7475,0.4618],[3.954,3.135,1.57,1.018,1.555,0.8492,0.3515],[2.741,1.697,0.7828,0.4474,0.0005,0.1135,0.1185],[3.516,2.428,1.099,0.913,0.02321,0.558,0.1703],[3.707,2.499,1.196,0.8813,0.7446,0.6934,0.2873],[3.653,2.771,1.182,1.031,0.724,0.6075,0.237],[4.085,3.612,1.631,1.776,1.872,0.6364,0.5214],[2.975,1.126,0.4846,0.1773,0.003598,0.5265,0.06886],[3.158,1.66,0.7708,0.348,0.2443,0.5099,0.06885],[3.24,1.746,0.8101,0.3987,null,0.5449,0.1583],[3.247,1.656,0.787,0.4463,null,0.5401,0.2341],[3.237,1.809,0.8445,0.4499,0.01158,0.5157,0.1187],[3.264,1.877,0.9352,0.4963,0.0188,0.4957,0.1889],[3.268,1.408,0.6904,0.2291,0.007,0.6879,0.2248],[3.298,1.787,0.8065,0.4318,0.002435,0.6201,0.1765],[3.348,2.327,1.051,0.6846,0.001675,0.4131,0.1213],[3.336,1.575,0.6789,0.2324,0.07188,0.7057,0.08272],[3.384,2.038,0.8807,0.4282,0.3734,0.6366,0.2275],[3.403,2.186,1.001,0.7168,0.1692,0.5123,0.2311],[3.444,2.135,0.9437,0.511,1.758,0.6448,0.2215],[3.46,2.459,1.05,0.9602,0.07946,0.4416,0.1452],[3.484,2.151,0.9904,0.7124,0.3916,0.637,0.158],[3.508,2.252,1.029,0.6005,0.2786,0.6579,0.263],[3.517,2.454,1.123,1.037,0.1031,0.4526,0.3722],[3.574,2.477,1.129,0.9408,0.001206,0.6031,0.2028],[3.551,2.675,1.2,1.105,0.3137,0.5119,0.2119],[3.563,2.278,1.138,0.7615,0.006116,0.6934,0.2745],[3.67,3.278,1.256,1.199,0.5946,0.4964,0.1902],[3.599,2.84,1.213,1.122,0.1092,0.4983,0.2727],[3.623,2.597,1.164,1.071,0.1267,0.6104,0.39],[3.631,2.928,1.332,1.141,0.1453,0.4431,0.2912],[3.663,2.836,1.184,1.013,0.03618,0.656,0.215],[3.668,2.959,1.242,1.041,0.05845,0.6369,0.2837],[3.682,3.04,1.307,1.162,0.08668,0.5794,0.2203],[3.697,3.053,1.423,0.993,0.3353,0.6332,0.1891],[3.699,2.93,1.261,1.086,0.5782,0.6127,0.326],[3.709,3.156,1.323,1.073,0.1633,0.6148,0.2908],[3.721,2.959,1.322,1.246,0.3846,0.6293,0.3428],[3.735,2.539,1.19,0.8385,0.5818,0.7648,0.3522],[3.765,3.305,1.516,1.177,0.04096,0.5653,0.3815],[3.753,3.25,1.545,1.266,0.2456,0.5719,0.3485],[3.755,3.236,1.403,1.205,0.3888,0.582,0.2742],[3.757,3.143,1.27,1.213,0.116,0.6451,0.366],[3.768,3.258,1.428,1.017,0.0562,0.6682,0.2516],[3.774,3.248,1.352,1.162,0.6889,0.6296,0.5439],[3.78,3.179,1.393,1.106,0.04579,0.7012,0.4086],[3.801,3.085,1.321,1.253,0.2237,0.7554,0.2005],[3.792,3.692,1.55,1.103,0.7361,0.478,0.05514],[3.817,3.474,1.584,1.056,0.09779,0.6693,0.3994],[3.816,3.392,1.423,1.28,0.05484,0.6654,0.4495],[3.816,2.838,1.204,0.9407,0.7128,0.7745,0.3351],[3.825,3.486,1.443,1.399,0.1214,0.6109,0.5276],[3.825,3.397,1.429,1.229,0.04373,0.6847,0.4732],[3.84,3.328,1.464,1.206,0.09912,0.7393,0.4439],[3.828,3.579,1.552,1.262,0.377,0.5638,0.6514],[3.848,3.496,1.549,1.339,0.3408,0.6498,0.2847],[3.854,3.586,1.368,1.297,0.5252,0.6824,0.5199],[3.856,3.406,1.439,1.458,0.2603,0.7047,0.651],[3.866,3.623,1.522,1.376,0.1562,0.6295,0.7273],[3.858,3.236,1.32,1.251,1.212,0.7359,0.368],[3.868,3.336,1.315,1.397,0.7452,0.7644,0.4381],[3.877,3.577,1.588,1.265,0.2126,0.7098,0.3112],[3.886,2.946,1.321,0.9607,1.88,0.3317,0.2073],[3.896,3.643,1.617,1.225,0.1009,0.7306,0.5851],[3.898,3.796,1.72,1.3,0.1393,0.6876,0.3863],[3.899,3.696,1.782,1.298,0.05902,0.62,0.6386],[3.905,3.601,1.668,1.492,0.1744,0.6918,0.5628],[3.915,3.759,1.795,1.287,0.8051,0.6587,0.5041],[3.918,3.678,1.647,1.416,0.3805,0.6967,0.4503],[3.919,3.845,1.667,1.306,0.3753,0.7224,0.2831],[3.923,3.871,1.492,1.445,0.551,0.6986,0.3985],[3.931,3.814,1.848,1.356,0.5224,0.7021,0.3716],[3.941,3.789,1.687,1.799,0.08735,0.6518,0.5928],[3.946,3.773,1.69,1.723,0.3043,0.7094,0.4812],[3.948,3.727,1.771,1.507,0.329,0.7415,0.4203],[3.953,3.427,1.523,1.282,1.316,0.7946,0.4533],[3.962,3.711,1.986,1.177,0.05104,0.7652,0.7472],[3.968,4.104,1.646,1.513,0.5622,0.6534,0.2476],[3.983,3.676,1.55,1.495,1.294,0.8424,0.5787],[3.969,3.002,1.269,1.266,1.259,0.8672,0.635],[3.991,3.891,1.792,1.338,0.1727,0.8154,0.5729],[3.985,3.775,1.762,1.4,0.7889,0.7583,0.4238],[3.998,4.089,1.807,1.25,0.5199,0.748,0.4119],[4.008,3.817,1.756,1.67,0.5422,0.7956,0.6676],[4.003,3.693,1.663,1.763,0.5044,0.7676,0.755],[4.013,4.012,2.003,1.256,0.1876,0.7926,0.661],[4.025,3.798,1.674,1.327,1.302,0.8883,0.6068],[4.027,3.751,1.876,1.37,1.209,0.8174,0.769],[4.039,4.049,1.858,1.98,0.401,0.7536,0.5461],[4.045,4.23,2.049,1.186,1.28,0.8042,0.5364],[4.043,4.031,1.78,1.234,1.416,0.784,0.3172],[4.049,4.3,2.011,1.276,0.6325,0.8044,0.3393],[4.063,4.358,1.978,1.736,0.6043,0.6193,0.5705],[4.073,3.927,1.741,1.507,1.148,0.8475,0.7241],[4.079,3.898,1.841,2.099,0.5307,0.8009,0.6966],[4.09,4.377,1.755,1.818,0.8833,0.6381,0.2553],[4.094,4.146,2.023,1.644,0.3765,0.8033,0.7996],[4.092,3.196,1.579,0.9971,1.888,0.8778,0.6572],[4.104,4.242,2.021,1.671,0.9156,0.7581,0.6738],[4.127,4.124,1.993,2.159,0.6074,0.7916,0.5521],[4.138,3.927,1.906,1.813,1.611,0.6935,0.5677],[4.157,4.299,2.083,1.537,0.697,0.8559,0.7751],[4.161,4.52,2.27,1.543,0.5944,0.8115,0.6735],[4.175,4.517,1.974,1.786,0.8558,0.8553,0.687],[4.186,4.478,2.151,1.743,0.8082,0.8676,0.6418],[4.221,4.665,2.357,1.406,1.004,0.8945,0.753],[4.189,4.371,1.93,1.692,0.8591,0.9243,0.6417],[4.242,4.875,2.422,1.301,0.7664,0.8859,0.7302],[4.227,4.685,2.229,2.134,0.8,0.7928,0.646],[4.263,4.879,2.232,1.504,0.9828,0.9019,0.6285],[4.269,4.809,2.137,1.776,1.372,0.8054,0.6108],[4.281,4.533,1.947,1.672,2.518,0.7833,0.4564],[4.3,4.526,1.97,2.708,1.015,0.8868,0.6943]]},"2":{"k":["move","hyper","dash","pace","precision","read","acc","length"],"p":[[4.137,7.61,0.3547,0.1704,7.082,4.192,0.8007,0.9884,0.625],[3.672,5.152,0.3127,0.1756,5.467,4.056,0.6595,0.8401,0.1051],[2.878,2.253,0.05694,0.1434,2.965,3.177,0.2588,0.8805,0.1059],[3.954,6.576,0.3788,0.2,6.754,4.48,0.7443,0.9515,0.2968],[3.556,4.72,0.3153,0.2312,4.767,4.407,0.5971,0.8029,0.04701],[3.479,4.347,0.2604,0.1635,5.212,4.033,0.5974,0.7482,0.065],[2.984,2.903,0.1697,0.1671,3.678,3.705,0.4203,0.6026,0.03624],[3.258,3.317,0.138,0.1647,4.211,3.588,0.3843,0.9158,0.1057],[3.733,5.482,0.329,0.1438,5.954,4.092,0.6768,0.8409,0.2373],[3.282,4.075,0.1385,0.1529,3.604,4.023,0.7047,0.7428,0.1674],[2.947,2.657,0.02215,0.2789,3.061,3.723,0.325,0.7723,0.04045],[3.532,4.481,0.3114,0.1859,5.039,3.981,0.612,0.8562,0.03873],[2.894,2.326,0.09786,0.1628,3.23,3.291,0.361,0.7015,0.03903],[2.88,2.03,0.003215,0.008279,2.642,3.753,0.264,0.9592,0.246],[3.041,2.825,0.1172,0.161,3.714,3.516,0.3384,0.7814,0.02086],[3.112,2.991,0.09811,0.2045,3.476,4.076,0.3939,0.8081,0.02652],[3.122,3.011,0.1109,0.2003,3.458,4.047,0.4549,0.7681,0.003391],[3.282,3.514,0.1661,0.1942,4.869,3.858,0.4734,0.7616,0.05953],[3.208,3.063,0.08915,0.1452,4.548,3.193,0.5381,0.8965,0.01617],[3.213,3.291,0.1037,0.2071,3.682,3.629,0.3684,0.8535,0.08281],[3.221,2.871,0.002661,0.0742,2.857,3.948,0.4625,0.9851,0.4187],[3.29,3.284,0.1214,0.1696,4.192,3.681,0.3848,0.9552,0.1266],[3.278,3.5,0.01361,0.1145,2.851,4.067,0.5328,0.9121,0.2722],[3.375,4.165,0.1916,0.1686,4.671,3.997,0.5748,0.7806,0.1295],[3.343,3.71,0.1498,0.2079,3.713,3.734,0.4968,0.8802,0.03413],[3.393,4.362,0.05167,0.2125,4.103,3.599,0.2198,0.7723,0.01761],[3.354,3.402,0.05571,0.2354,3.482,3,0.25,0.7911,0.03776],[3.411,4.093,0.03344,0.2332,3.525,3.813,0.2493,0.8344,0.02265],[3.377,3.571,0.1364,0.1947,4.298,3.968,0.4875,0.9657,0.1258],[3.424,4.049,0.226,0.1886,4.872,3.986,0.5809,0.7746,0.05916],[3.463,4.186,0.1632,0.1703,4.792,3.93,0.6062,0.8605,0.09735],[3.446,4.527,0.1337,0.2342,3.687,3.935,0.431,0.781,0.01491],[3.467,4.153,0.2081,0.1563,4.73,4.052,0.5783,0.8352,0.07796],[3.474,4.134,0.2053,0.1895,4.557,3.983,0.5922,0.8859,0.1106],[3.508,4.239,0.2173,0.1676,4.856,3.896,0.5936,0.9168,0.1233],[3.518,4.193,0.2088,0.1608,4.739,4.088,0.7466,0.8077,0.07069],[3.531,3.996,0.09303,0.2657,3.631,3.951,0.2858,0.8801,0.004329],[3.512,3.792,0.1315,0.171,3.769,4.075,0.6985,1,0.2117],[3.542,4.32,0.2174,0.1973,4.853,3.974,0.5783,0.9622,0.123],[3.586,4.653,0.2567,0.146,5.015,4.004,0.6596,0.8916,0.1264],[3.555,4.347,0.2462,0.1503,4.932,3.941,0.6054,0.9628,0.1595],[3.57,4.392,0.1814,0.1959,4.967,3.876,0.6301,0.9289,0.257],[3.572,4.737,0.2795,0.1773,4.961,4.099,0.6322,0.8153,0.09072],[3.624,4.69,0.2631,0.1469,5.03,4.014,0.6193,0.9535,0.1646],[3.588,4.83,0.35,0.2305,4.738,4.228,0.5628,0.8962,0.03238],[3.604,4.768,0.2779,0.1277,5.325,3.922,0.62,0.8723,0.1306],[3.595,4.708,0.03792,0.2317,3.919,null,0.0275,0.8905,0.02985],[3.618,4.849,0.2685,0.132,5.306,3.973,0.6584,0.8588,0.1682],[3.629,4.77,0.2928,0.181,4.974,4.135,0.6163,0.8958,0.08701],[3.656,4.946,0.2862,0.1645,5.306,4.009,0.6348,0.8863,0.1278],[3.637,4.754,0.2466,0.1319,5.095,4.011,0.6297,0.924,0.1991],[3.654,5.639,0.03192,0.2447,4.709,null,0.04559,0.8547,0.01499],[3.691,5.381,0.3336,0.1675,5.626,4.354,0.745,0.804,0.07706],[3.68,5.17,0.02952,0.2565,4.286,null,0.1053,0.9113,0.05289],[3.711,5.301,0.3008,0.128,5.635,4.017,0.6723,0.8721,0.1597],[3.705,5.229,0.279,0.1406,5.54,4.05,0.6575,0.8966,0.1716],[3.725,5.268,0.2862,0.1162,5.362,4.119,0.6635,0.9293,0.157],[3.73,5.187,0.2716,0.1378,5.242,4.037,0.7224,0.9305,0.1728],[3.741,5.759,0.3271,0.1551,6.099,4.491,0.8289,0.8242,0.1997],[3.749,5.074,0.2554,0.1452,5.105,4.06,0.7957,0.9299,0.2555],[3.764,5.397,0.2789,0.156,5.598,4.037,0.672,0.9509,0.3671],[3.781,5.679,0.3518,0.1576,6.101,4.139,0.6841,0.8758,0.1464],[3.78,6.323,0.3695,0.1269,6.779,4.734,0.8027,0.8336,0.08959],[3.796,5.695,0.3779,0.1252,6.251,4.299,0.7538,0.9169,0.1115],[3.798,5.668,0.241,0.1231,5.235,4.101,0.6862,0.9128,0.5127],[3.8,5.762,0.3084,0.1319,6.05,4.157,0.7163,0.8978,0.2411],[3.809,5.706,0.3069,0.1333,5.863,4.134,0.7064,0.9324,0.1778],[3.815,5.929,0.3651,0.122,6.157,4.166,0.7043,0.8868,0.1902],[3.821,5.994,0.3704,0.1358,6.412,4.2,0.7337,0.8492,0.1352],[3.849,6.174,0.3866,0.1291,6.738,4.555,0.7857,0.8168,0.144],[3.843,5.627,0.2773,0.136,5.472,4.14,0.8344,0.8803,0.3194],[3.858,6.184,0.3709,0.1446,6.241,4.254,0.7259,0.9009,0.2999],[3.872,6.066,0.3119,0.1227,6.278,4.089,0.7234,0.9231,0.3346],[3.876,6.169,0.3269,0.1224,6.259,4.227,0.7338,0.9274,0.2338],[3.871,6.009,0.2975,0.1796,6.485,4.848,0.9067,0.8906,0.1323],[3.881,6.184,0.3498,0.1075,6.491,4.29,0.7688,0.8991,0.2329],[3.891,6.008,0.3418,0.119,6.304,4.206,0.8488,0.9385,0.2005],[3.894,6.192,0.289,0.1058,6.019,4.174,0.7262,0.9493,0.437],[3.908,6.316,0.3112,0.1044,6.572,4.174,0.7418,0.9454,0.3501],[3.917,6.33,0.3589,0.1286,6.419,4.364,0.75,0.9398,0.1716],[3.923,6.28,0.3358,0.1207,6.573,4.189,0.7396,0.9581,0.2511],[3.927,6.033,0.2946,0.1052,5.987,4.113,0.72,0.9907,0.6455],[3.931,6.22,0.3065,0.09721,6.275,4.145,0.7651,0.9657,0.4652],[3.934,6.377,0.3209,0.1038,6.569,4.365,0.7679,0.9449,0.3874],[3.964,6.662,0.3822,0.1013,6.865,4.346,0.7768,0.9618,0.3319],[3.943,6.34,0.2828,0.1965,7.562,4.358,0.9234,0.9162,0.1745],[3.971,6.623,0.3245,0.0891,6.385,4.165,0.7452,0.9646,0.3362],[3.985,6.813,0.371,0.09785,6.98,4.22,0.7722,0.9532,0.3133],[3.958,6.016,0.3215,0.1409,6.397,4.103,0.8646,1,0.3664],[4.001,7.217,0.3966,0.09397,7.234,4.198,0.7671,0.9453,0.3847],[4.003,6.647,0.3367,0.09022,6.52,4.175,0.7726,0.9828,0.5509],[4.016,7.085,0.3475,0.1051,6.726,4.318,0.8208,0.9331,0.3786],[4.05,6.946,0.3168,0.09747,6.525,4.139,0.7669,0.9778,0.5928],[4.02,6.842,0.3331,0.09578,6.561,4.37,0.7419,0.9777,0.6274],[4.036,6.816,0.3334,0.0997,6.919,4.644,0.9358,1,0.2941],[4.062,6.988,0.3142,0.1012,6.638,4.376,0.8675,0.9722,0.4704],[4.077,7.348,0.3194,0.1154,7.003,4.646,0.8311,0.9645,0.3988],[4.073,6.882,0.3362,0.1003,6.658,4.158,0.9081,0.9725,0.5741],[4.086,7.257,0.329,0.1008,7.027,4.488,0.8011,0.9791,0.5452],[4.097,7.319,0.3241,0.08818,6.908,4.18,0.862,0.9764,0.5139],[4.12,7.614,0.3708,0.07913,7.344,4.291,0.9113,0.9661,0.4464],[4.102,7.729,0.3737,0.1169,7.593,5.29,0.8562,0.9551,0.2931],[4.138,7.443,0.3634,0.07531,7.063,4.269,0.9267,0.986,0.6004],[4.151,7.63,0.3285,0.09006,7.241,4.364,0.8456,0.99,0.584],[4.144,8.096,0.3863,0.1348,8.675,4.45,0.9169,0.909,0.2064],[4.166,7.644,0.3515,0.08857,6.965,4.259,0.9458,0.9787,0.6409],[4.179,8.059,0.381,0.07046,7.726,4.322,0.8236,0.9787,0.4916],[4.188,8.04,0.3447,0.07711,7.4,4.445,0.8185,0.9882,0.626],[4.2,8.232,0.3527,0.08602,7.832,4.979,0.8415,0.9718,0.6012],[4.217,8.396,0.3915,0.09257,8.11,4.846,0.863,0.975,0.4702],[4.236,8.627,0.3994,0.0993,8.743,4.752,0.9206,0.9529,0.4071],[4.228,8.439,0.4022,0.08476,7.799,4.447,0.8334,0.9855,0.5558],[4.25,8.545,0.3865,0.1125,8.304,4.384,0.8928,0.9724,0.5245],[4.264,8.697,0.3855,0.1196,8.07,4.755,0.8506,0.9893,0.5677],[4.275,8.673,0.3755,0.125,8.063,4.879,0.8518,0.9905,0.6336],[4.299,8.94,0.3979,0.1069,7.965,4.817,0.8508,0.9894,0.6324],[4.314,9.304,0.4275,0.1489,8.808,5.141,0.8857,0.9891,0.4489],[4.283,8.636,0.4037,0.1361,7.87,4.498,0.9761,0.9914,0.6357],[4.328,9.187,0.3915,0.1318,8.383,5.148,0.8547,0.9894,0.6447],[4.365,9.31,0.4044,0.1494,8.57,5.243,1.004,0.9934,0.6387]]},"3":{"k":["stream@4","jumpstream@4","handstream@4","stamina@4","ln@4","jackspeed@4","chordjack@4","technical@4"],"p":[[2.902,13,13.02,8.274,13.86,0,8.421,9.124,14.48],[4.081,29.1,28.75,26.52,30.72,8.181,21.15,26.21,30.63],[3.989,27.24,28.65,27.37,29.68,6.613,21.11,25.32,29.46],[3.911,26.01,28.51,27.3,28.41,4.948,20.15,24.53,27.27],[4.145,29.95,29.36,27.54,31.53,8.348,19.01,25.07,31.43],[4.085,29.13,32.29,30.72,32.25,8.025,23.73,30.68,31.96],[4.043,27.97,27.81,25.58,29.87,7.683,18.66,23.38,29.77],[4.1,29.06,28,25.56,30.81,8.131,17.67,23.57,30.77],[3.884,24.35,24.76,23.26,26.21,6.34,16.48,20.5,26.06],[3.741,21.18,22.96,19.74,23.53,3.626,15.81,19.33,23.28],[3.948,24.58,25.21,22.6,26.7,6.549,17.69,20.71,26.65],[4.147,29.89,29.32,27.65,31.95,8.061,19.25,25.59,31.8],[4.04,28.23,27.75,24.51,30.07,7.72,18.74,23.56,29.91],[4.05,27.72,26.57,24.36,29.95,7.616,16.65,22.62,29.83],[3.923,24.01,22.98,19.8,25.74,6.417,14.05,18.02,25.64],[4.004,26.76,25.83,23.29,28.63,7.189,15.93,21.21,28.58],[3.956,24.84,25.08,21.99,26.8,6.472,16.27,20.21,26.65],[4.036,27.63,27.07,25,29.64,7.604,16.94,22.41,29.49],[4.038,28.32,27.92,24.85,29.56,8.177,19.64,24.02,29.56],[3.479,18.98,20.66,18.99,20.7,0.3871,13.39,16.9,20.7],[4.115,29.15,27.91,25.55,30.91,8.176,17.84,23.7,30.91],[3.94,25.37,25.25,22.64,26.85,6.908,17.13,20.54,26.83],[3.65,19.65,21.96,18.64,21.82,1.961,14.03,16.8,21.85],[3.685,23.42,25.35,24.56,25.09,0,16.58,19.76,25.15],[3.754,24.52,26.3,24.1,25.79,0.3382,17.44,21.62,25.6],[3.708,22.44,24.39,21.69,24.76,0.8869,16.71,22.14,24.38],[3.779,22.53,24.92,21.91,25.38,0.7022,18.44,22.97,25.02],[3.798,23.04,24.34,21.3,24.89,6.388,16.34,19.38,24.72],[3.826,25.07,27.37,25.46,27.37,3.502,19.24,25.89,27.05],[3.833,23.8,26.1,23.14,26.11,1.088,19.36,25.22,25.51],[3.847,24.41,26.36,23.9,26.58,5.855,18.07,22.3,26.39],[3.862,24.1,25.21,21.44,25.73,5.942,18.02,21.69,25.81],[3.901,27.41,26.89,24.42,29.19,6.392,20.28,25.2,29.06],[3.88,26.33,26.94,25.53,27.93,6.665,18,22.54,27.76],[3.907,25.06,28.22,25.97,27.85,4.57,20.1,24.74,27.49],[3.914,28.58,26.93,26.12,31.49,7.716,19.09,25.28,31.35],[3.925,25.06,24.98,22.87,26.87,7.048,15.77,20.22,26.74],[3.928,24.99,25.29,23.23,26.93,6.562,16.83,20.53,26.78],[3.929,25.64,25.74,23.64,27.36,6.547,19.45,21.28,27.27],[3.937,27.12,26.54,23.91,28.82,7.39,17.58,21.98,28.76],[3.942,26.29,27.2,24.18,28.17,7.046,18.78,23.36,27.86],[3.955,26.85,27.08,26.36,28.9,6.761,19.83,23.55,28.64],[3.96,28.28,26.81,26.14,30.6,7.885,17.73,22.53,30.47],[3.971,26.81,27.45,24.76,28.76,6.954,19.34,22.32,28.53],[3.961,26.31,27.46,24.71,28.36,6.47,18.85,22.91,27.97],[3.981,26.85,27.83,25.55,28.85,6.699,21.3,26.31,28.57],[3.98,26.95,27.09,25.48,28.74,7.667,17.72,22.1,28.68],[3.989,26.96,29.11,27.95,29.39,6.38,21.08,26.32,28.99],[4.004,27.45,28.9,26.36,29.61,7.126,20.46,24.86,29.36],[4,27.99,29.09,26.85,29.63,6.796,20.62,24.74,29.42],[3.992,27.55,31.03,30.99,31.09,5.133,23.56,29.57,28.93],[4.013,27.85,29.8,28.81,30.41,5.609,23.06,29.33,29.57],[4.016,28.04,30.77,31.21,30.94,6.616,22.05,28.68,30.06],[4.029,28.71,27.75,25.9,30.87,7.88,18.92,23.48,30.71],[4.038,28.05,27.22,24.61,29.99,7.764,17.31,22.4,29.88],[4.042,28.52,28.71,26.8,30.47,7.402,19.37,24.63,30.31],[4.043,28.8,28.93,28.14,30.32,8.218,19.38,23.79,30.04],[4.056,28.8,28.43,26.19,30.42,8.062,17.82,23.38,30.33],[4.066,29.22,28.68,27.15,31,8.005,18.77,24.25,30.82],[4.063,28.28,27.68,26.14,30.18,7.698,18.1,23.56,30.15],[4.068,29.11,28.8,26.34,30.44,8.252,18.19,23.55,30.31],[4.076,29.25,28.58,26.63,30.88,8.33,17.92,23.89,30.81],[4.081,28.62,29.8,28.57,30.72,7.595,22.24,29.25,30.42],[4.088,28.7,29.02,26.84,30.21,7.973,20.32,25.95,30.07],[4.085,29.19,28.68,26.88,31.06,8.224,18.63,24.56,30.94],[4.088,29.28,28.8,26.32,31.38,7.736,22.04,27.04,31.23],[4.09,29.2,30.71,29.55,31.24,8.166,19.66,25.17,30.71],[4.098,29.74,29.01,27.35,31.17,8.397,18.28,23.91,31.12],[4.104,29.44,28.58,26.45,31.21,8.25,18.25,24.23,31.14],[4.106,29.64,29.09,26.8,31.24,8.283,23.02,28.14,31.2],[4.108,29.44,28.64,26.63,31.15,8.164,18.09,23.91,31.06],[4.111,29.35,31.65,31.16,31.76,8.052,23.6,30.63,31.11],[4.117,29.63,29.64,28.73,31.42,8.317,19.18,24.7,31.11],[4.128,30.01,29.75,27.73,31.84,8.34,19.93,25.47,31.75],[4.13,30.34,33.29,31.9,34.04,7.542,26.23,32.47,32.84],[4.133,30.14,29.33,27.58,31.76,8.459,18.66,25.06,31.67],[4.143,30.08,30.27,29.33,31.84,8.434,19.38,25.08,31.56],[4.143,30.17,29.78,28.29,31.75,8.486,19.24,25.32,31.55],[4.146,31.02,30.67,30.08,33.01,8.648,20.57,27.04,32.77],[4.149,29.8,30.29,29.84,31.65,8.572,20.27,27.37,31.29],[4.151,30.15,29.81,28.27,31.7,8.582,21.32,26.54,31.63],[4.164,30.09,30.69,29.23,32.91,8.611,22.27,30.02,32.58],[4.168,30.21,29.93,28.37,32.16,8.679,19.26,25.92,32.07],[4.186,31.74,32.51,32.23,35.04,9.007,23.11,30.29,34.56],[4.185,31.78,30.99,29.79,34.1,8.866,21.55,28.53,34.09],[4.201,31.34,30.59,29.68,33.59,8.623,20.09,27.79,33.41],[4.217,32.33,33.73,32.41,35.13,9.026,25.89,31.83,34.69],[4.241,33.67,35.5,35.05,36.98,9.435,28.74,34.95,36.07],[2.679,10.68,11.44,5.544,11.28,1.266,6.079,6.888,11.93],[2.707,12.21,13.26,10.84,13.79,0.6912,7.686,9.145,14.37],[2.535,8.631,9.261,4.515,9.408,1.203,4.788,5.67,9.429],[2.361,7.213,7.696,3.958,7.749,0.1106,4.074,4.693,8.2],[2.53,9.996,10.2,5.197,10.56,0.1001,5.68,6.247,11.05],[2.583,9.124,9.366,4.977,9.649,0.3992,6.153,5.775,10.11],[2.687,13.22,12.77,7.949,14.02,1.006,7.549,8.316,14.22],[2.721,9.943,10.74,7.486,10.64,0,6.226,6.825,11.16],[2.802,10.69,11.53,8.053,11.61,0.2307,8.662,7.444,12.15],[2.815,11.74,12.26,6.342,12.33,0.1246,6.909,7.791,12.9],[2.659,10.07,11.02,5.985,10.75,0.2865,6.247,6.909,11.29],[2.796,14.49,14.69,11.99,15.68,0.6659,8.158,10.68,16.17],[2.793,11.37,12.52,8.956,12.39,0.3566,8.736,8.043,12.95],[2.63,10.25,10.79,6.184,11.09,0.02032,6.048,6.814,11.68],[3.015,15.95,15.11,11.31,16.21,0.6137,8.851,10.29,16.87],[2.909,12.84,13.85,11.33,14.28,0.2788,7.581,9.313,14.66],[2.976,13.69,14.52,10.33,15.24,0,10.43,10.12,15.56],[2.881,12.61,13.26,8.158,13.48,0.09393,7.423,8.904,14.11],[3.042,13.71,14.78,12.34,15.06,1.143,8.389,10.09,15.51],[3.025,16.04,17.58,15.54,18.24,1.823,10.5,13.35,18.33],[2.877,13.88,14.07,8.253,14.15,0.3724,7.329,9.324,14.62],[2.897,13.17,13.46,8.967,14.13,0.3629,9.156,9.009,14.49],[2.99,13.08,13.99,10.62,13.84,0.1949,8.463,9.282,14.36],[3.136,15.79,16.04,13.42,17.65,1.544,9.576,11.42,17.97],[3.237,17.24,18.13,15.55,18.55,0.5091,11.2,13.01,18.91],[3.104,14.93,15.13,12.15,15.77,0.1235,9.061,10.52,16.42],[3.215,16.35,16.95,14.05,16.98,0.449,12.14,13.35,17.49],[3.21,17.8,17.7,14.26,18.66,0.9296,10.81,12.66,19.01],[3.179,17.5,16.98,14.24,19.15,0.6777,10.53,12.28,19.6],[3.209,15.46,16.42,13.38,17.04,0.5796,10.34,11.52,17.45],[3.209,15.85,16.56,12.86,16.78,0.004235,14.04,11.78,17.45],[3.131,16.08,16.4,12.35,16.64,0.08013,9.366,11.35,17.13],[3.198,16.22,16.74,14.32,17.3,0.2276,9.775,12,17.83],[3.377,20.15,20.4,18.05,20.57,0.2279,12.04,16.04,20.92],[3.297,16.83,17.59,15.24,18.15,0.6225,11.46,13.29,18.36],[3.406,19.54,21,19.23,21.35,0.201,15.3,16.87,21.29],[3.273,14.82,17.22,14.68,16.87,0,10.94,13.04,17.29],[3.346,17.95,19.54,16.93,21.03,2.382,14.78,18.64,21.2],[3.22,16.37,16.89,14.11,17.34,0.1019,9.901,11.92,18.04],[3.243,17.3,18.09,14.94,18.36,1.25,9.975,13.23,18.71],[3.295,16.79,17.83,15.04,18.86,1.518,11.07,13.78,19.29],[3.414,18.64,19.59,16.24,19.75,0.4267,12.34,14.13,19.98],[3.368,17.71,18.5,17.18,18.64,0.4341,11.88,14.72,19.2],[3.265,16,17.38,15,17.17,0.0224,11.18,12.59,17.95],[3.378,20.08,20.38,18.05,20.18,0.3035,11.76,15.36,20.44],[3.349,18.25,19.24,16.5,19.1,0.3771,11.78,14.21,19.33],[3.365,17.28,18.4,15.71,18.64,0,12.53,16.16,18.86],[3.523,19.61,21.99,19.05,21.7,1.777,14.28,17.27,21.99],[3.48,19.46,20.62,18.13,21.12,0.8753,13.99,18.59,21.27],[3.584,20.23,22.17,20.3,21.82,0.04157,14.15,16.69,22.05],[3.429,17.89,19.56,16.88,19.78,0.3434,12.31,14.66,20.09],[3.429,17.88,19.27,17.36,19.38,0.05602,12.12,14.27,19.57],[3.517,18.73,20.65,17.64,20.44,0,13.12,15.31,20.28],[3.437,17.98,19.89,17.64,19.4,0.3428,12.53,15.66,19.76],[3.543,18.97,21.14,17.69,21.24,0.01128,14.23,17.32,21.25],[3.467,17.61,19.87,16.83,19.87,0.2085,12.74,15.38,19.9],[3.509,18.75,20.99,18.01,21.07,0.2241,14.5,18.96,21.36],[3.53,20.5,21.69,19.03,21.99,0.9068,14.52,18.73,21.73],[3.507,21.65,21.99,19.8,22.18,0.5065,13.26,16.51,22.38],[3.556,19.12,21.62,19.16,21.43,1.139,13.89,17.21,21.54],[3.527,19.72,21.92,19.25,21.87,0,14.15,19.58,21.81],[3.711,21.69,24.82,23.17,24.74,1.838,16.5,20.06,24.31],[3.627,20.92,23.03,21.6,23.08,0,15.29,18,23.07],[3.74,22.68,24.63,21.91,24.61,4.099,16.92,21.75,24.02],[3.707,22.71,24.98,23.07,24.67,0.2259,16.78,20.93,24.67],[3.626,21.95,23.86,22.89,23.77,0.2623,14.83,19.48,23],[3.682,18.82,22.35,18.91,22.13,0,16.71,21.32,22.27],[3.609,21.71,23.3,22.43,23.71,0.1737,15.31,21.87,23.37],[3.6,19.93,21.84,18.83,21.02,0.01591,13.52,16.59,21.43],[3.643,20.41,22.27,20.19,22.26,0.7135,15.14,19.02,21.97],[3.65,21.09,23,20.75,23.5,1.967,15.71,18.73,23.59],[3.674,20.8,22.65,20.72,22.5,5.032,15.75,21.23,22.46],[3.736,22.42,23.67,20.24,24.39,5.524,15.41,19.5,24.05],[3.686,22.44,24.07,22.12,24.05,0.2127,16.86,19.44,24.44],[3.733,22.19,25.78,21.93,25.47,0.7769,16.87,21.63,24.44],[3.751,22.77,25.12,21.42,24.81,3.072,17.32,23.06,24.6],[3.812,24.08,26.67,23.16,26.44,4.31,19.06,24.19,25.9],[3.875,25.57,26.18,24.3,27.55,6.344,18.3,21.79,27.37],[3.786,22.57,25.39,22.85,25.38,1.041,16.93,22.95,25.14],[3.803,23.56,26.43,23.37,26.31,5.534,18.45,25.29,25.34],[3.934,26.68,29.19,28.9,29.94,3.16,21.44,27.44,28.94],[2.536,9.324,10.01,5.05,10.16,0.3725,5.649,6.363,10.61],[2.588,9.586,8.904,5.05,9.87,0.1967,7.14,5.785,10.63],[2.554,11.49,12.57,11.12,12.81,0.08628,6.457,8.211,13.1],[2.564,9.261,9.534,4.977,10.02,0.793,6.195,5.922,10.46],[2.589,10.31,11.06,7.024,11.35,0.4697,5.754,7.171,11.85],[2.458,9.649,9.271,4.903,10.14,0.05824,5.313,5.554,10.56],[2.604,10.31,10.12,5.88,10.83,0.6602,7.308,6.205,11.41],[2.608,11.32,11.73,6.069,11.4,0.0745,5.754,7.444,12.18],[2.574,11.64,11.65,6.321,11.69,0.6755,6.153,6.867,12.44],[2.573,10.13,10.68,6.037,11.11,0.9894,5.281,6.73,11.5],[2.598,10.02,10.86,5.796,10.26,0.05431,5.533,6.951,11.21],[2.665,13.28,13.22,8.211,13.61,0.7521,7.203,8.505,14.28],[2.687,9.366,10.14,5.292,9.723,0.6856,5.523,6.31,10.29],[2.801,12.81,13.09,10.95,13.93,0.7487,7.875,9.114,14.41],[2.711,11.44,12.36,8.673,12.46,0.2276,6.373,7.875,12.86],[2.786,13.37,13.17,8.127,14.12,0.3941,7.696,9.072,14.56],[2.616,9.817,10.37,5.197,10.47,0.9136,5.544,6.562,10.96],[2.597,10.21,11.16,6.237,11.05,0.5523,6.279,7.077,11.58],[2.77,13.05,13.08,8.484,14.19,0.5859,7.371,8.673,14.54],[2.828,14.95,14.41,9.943,15.33,0.6605,8.095,9.544,15.81],[2.465,8.421,8.473,4.504,9.093,0,5.418,5.345,9.597],[2.615,9.124,9.523,4.935,9.807,0.08236,5.071,6.1,10.21],[2.636,11.78,10.85,6.951,12.14,0.2417,9.24,7.455,13.15],[2.894,13.78,14.24,11.74,15.42,0.9349,8.547,10.25,15.73],[2.567,10.59,11.63,7.801,11.68,0.9699,5.68,7.182,11.73],[2.903,12.3,13.05,9.639,12.84,0.08955,8.757,8.82,13.66],[2.823,13.94,14.42,11.06,14.99,0.1654,8.326,9.985,15.45],[2.747,11.37,12.21,7.959,12.36,0.7439,6.111,7.56,12.42],[2.847,12.85,13.27,9.313,13.69,0.9686,6.783,8.788,13.83],[2.886,14.62,15.05,12.05,15.59,0.4817,8.694,10.7,15.91],[2.798,10.97,11.65,7.696,11.76,0,6.268,7.518,12.32],[2.859,12.39,12.79,8.725,13.43,0.3961,7.224,8.61,13.8],[2.835,11.68,12.79,7.171,12.64,0.09784,9.282,8.064,13.12],[2.874,15.96,15.55,10.78,16.29,0.582,8.431,10.67,16.99],[3.959,26.24,26.03,23.99,28.28,6.396,19.53,22.46,28.19],[3.258,17.92,18.49,16.29,19.12,0.4284,11.44,13.71,19.53],[3.71,21.75,24.33,22.04,24.24,1.515,16.54,19.05,24.18],[3.364,18.03,18.72,16.12,18.98,0.0122,11.06,13.63,19.62],[3.412,18.1,18.68,15.63,18.38,0.07188,11.97,14.23,19.27],[3.27,16.9,17.5,14.99,17.98,0.1293,10.3,13.35,18.48],[3.696,21.8,23.9,21.5,23.61,4.163,15.47,19.55,23.4],[3.947,26.46,27.43,24.34,28.3,6.74,19.39,24.5,28.01],[3.235,16.31,17.5,14.7,17.2,0.3265,10.34,12.02,17.71],[2.565,8.421,8.83,5.733,9.03,0.06902,4.956,5.208,9.733],[3.055,15.92,15.72,12.37,17.1,0.8992,8.967,10.75,17.47],[3.622,21.24,23.5,22.02,23.16,0.3533,15.16,18.6,23.24],[2.984,13.49,13.95,10.24,14.44,0,9.418,9.429,14.94],[3.516,21.26,22.61,20.44,22.21,0.08102,13.96,17.22,22.07],[3.368,16.74,18.81,16.24,18.67,0.0312,12.49,14.5,18.82],[3.408,18,19.33,17.19,19.23,0.0313,12.4,14.96,19.82],[3.941,26.43,28.8,26.63,30.24,5.958,20.76,28.37,29.58],[3.689,22.11,24.16,21.56,23.94,4.552,15.77,21.25,23.91],[3.626,21.71,23.12,21.76,23.94,0.6491,16.4,21.76,23.1],[3.652,21.2,23.58,20.99,23.72,0.4392,16.62,19.69,23.86],[4.042,28.34,31.51,31.06,31.2,6.288,23.19,28.65,29.88],[4.148,30.48,31.09,29.87,32.37,8.912,21.01,26.82,32.12],[4.165,30.21,29.41,27.73,32.02,8.536,18.68,25.41,31.94],[3.7,18.66,22.7,18.81,22.41,1.361,16.34,21.03,22.4],[3.703,22.68,24.61,22.48,24.54,0.6239,16.87,19.56,24.58],[3.488,19.18,21.99,19.83,21.8,0.08169,14.05,17.39,21.76],[3.844,22.59,24.57,20.94,24.96,5.967,18.94,24.46,24.48],[3.57,20.37,22.15,19.8,22.37,0,15.27,16.45,22.33],[3.77,22.11,23.79,21.07,24.28,5.061,16.64,20.65,24.24],[3.956,26.39,28.81,27.7,29.58,4.158,22.53,28.78,28.44],[4.172,31.14,30.26,29.33,33.45,8.753,19.95,26.78,33.27],[3.724,23.15,25.25,23.08,25.18,4.559,16.27,20.1,25],[4.003,27.02,28.26,26.88,29.45,6.594,20.45,25.18,29.15],[3.917,25.62,26.69,24.39,27.87,6.461,17.5,22.21,27.43],[3.739,23.4,26.39,23.17,25.79,0.3573,17.51,21.57,25.65],[3.736,23.11,25.65,20.99,25.35,2.291,17.6,21.72,25.38],[3.905,24.74,23.95,21.67,26.43,6.203,16.29,20.04,26.43],[3.817,24.33,27.57,25.16,27.39,5.374,20.16,24.9,26.62],[4.136,29.95,33.8,32.53,33.29,8.733,25.91,32.77,32.76]]}};
// the same, from the same players' plays weighted as 近期實力 (SR_WEIGHTS.recent)
const SR_PEER_SAMPLE_RECENT = {};
const SR_PEER_H = 0.2, SR_PEER_MIN = 5;
const srPhi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)); const d = 0.3989423 * Math.exp(-z * z / 2); const q = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - q : q; };
const srPeerCols = new Map(); // `${mode}:${k}` -> { xs, vs, bw }
const srPeerTable = (wm) => (wm === 'recent' ? SR_PEER_SAMPLE_RECENT : SR_PEER_SAMPLE);
function srPeerNorm(mode, k, ppEst, wm = 'all') {
    const S = srPeerTable(wm)[mode];
    if (!S || !(ppEst > 0)) return null;
    const key = `${wm}:${mode}:${k}`;
    if (!srPeerCols.has(key)) {
        const j = S.k.indexOf(k);
        const pts = j < 0 ? [] : S.p.filter((r) => r[j + 1] !== null && Number.isFinite(r[j + 1]));
        const vs = pts.map((r) => r[j + 1]);
        const m = vs.reduce((t, v) => t + v, 0) / (vs.length || 1);
        const sd = Math.sqrt(vs.reduce((t, v) => t + (v - m) ** 2, 0) / (vs.length || 1));
        srPeerCols.set(key, { xs: pts.map((r) => r[0]), vs, bw: Math.max(1e-6, 0.15 * sd) });
    }
    const c = srPeerCols.get(key);
    const x = Math.log10(Math.max(10, ppEst));
    const ws = c.xs.map((xi) => Math.exp(-(((xi - x) / SR_PEER_H) ** 2) / 2));
    const wsum = ws.reduce((t, w) => t + w, 0);
    if (wsum < SR_PEER_MIN) return null;
    return (v) => (Number.isFinite(v) ? c.vs.reduce((t, vi, i) => t + ws[i] * srPhi((v - vi) / c.bw), 0) / wsum : NaN);
}
// the radar's explanation: against players of the same level when the peer table covers the mode
const srSubText = (p) => (p.scale === 'peer' && srPeerTable(p.wm)[p.mode] && p.ppEst > 0
    ? t('sr_sub_peer', { n: p.plays, pp: Math.round(p.ppEst).toLocaleString() }) : t('sr_sub', { n: p.plays }));
/* How many of a player's best plays the radar reads (osu! gives at most 100 in one call). */
var SR_TOP_N = 100;
async function computeSkillProfile(userId, mode, stale, scale = 'peer', wm = srWeightMode) {
    const key = `${userId}:${mode}:${scale}:${wm}`;
    if (skillRadarCache.has(key)) return skillRadarCache.get(key);
    const plays = await osuFetch(`best=${encodeURIComponent(userId)}&limit=${SR_TOP_N}&m=${mode}`);
    if (!Array.isArray(plays) || !plays.length) { skillRadarCache.set(key, null); return null; }
    if (stale && stale()) return undefined;
    const [mapsFailed, attrsFailed, movesFailed, minaFailed] = await Promise.all([
        srFetchMaps([...new Set(plays.map((p) => String(p.beatmap_id)))], stale),
        srFetchAttrs(plays, mode, stale),
        mode === 2 ? srFetchCatchMoves(plays, stale) : 0,
        mode === 3 ? srFetchMania(plays, stale).catch((e) => { console.warn('MinaCalc:', e); return 1; }) : 0,
    ]);
    if (stale && stale()) return undefined;
    srWCur = SR_WEIGHTS[wm] || SR_WEIGHTS.all;
    // drawn from fewer maps than it should be: shown, but not kept, so the next look completes it
    const keep = !mapsFailed && !attrsFailed && !movesFailed && !minaFailed;

    const rows = srRows(plays, mode);
    if (!rows.length) { if (keep) skillRadarCache.set(key, null); return null; }
    const srPpOf = (ps) => ps.map((p) => Number(p.pp) || 0).sort((a, b) => b - a).reduce((t, v, i) => t + v * 0.95 ** i, 0);
    let ppEst = srPpOf(plays);
    const peer = (k, abs) => (scale === 'peer' && srPeerNorm(mode, k, ppEst, wm)) || abs;
    // every feature's weighted average, over the plays that have it
    const V = {};
    for (const k of Object.keys(rows[0].f)) {
        let s = 0, w = 0;
        for (const r of rows) if (Number.isFinite(r.f[k])) { s += r.w * r.f[k]; w += r.w; }
        V[k] = w ? s / w : NaN;
    }
    // mania with MinaCalc: the key count most top plays use, each skillset Etterna's aggregate of those plays
    let mina = null;
    if (mode === 3) {
        const count = {};
        for (const r of rows) if (r.mina) count[r.mina.keys] = (count[r.mina.keys] || 0) + 1;
        const keys = Number(Object.entries(count).sort((x, y) => y[1] - x[1])[0]?.[0]) || 0;
        const keyed = rows.filter((r) => r.mina && r.mina.keys === keys);
        const lastYear = keyed.filter((r) => r.t && Date.now() - r.t < SR_YEAR);
        const used = wm === 'recent' && lastYear.length >= 20 ? lastYear : keyed;
        if (used.length) {
            // peers are matched by the pp of this key count's own plays (6K/7K plays of a 4K player don't count)
            ppEst = srPpOf(used);
            const axes = [];
            SR_MINA_SETS.forEach((k, j) => {
                const val = (r) => (r.mina && r.mina.keys === keys ? r.mina.ssr[j + 1] : NaN);
                const nm = peer(`${srMinaName(k, keys)}@${keys}`, (v) => v / 35);
                const d = srAxisDetail(used, val, (sub) => srAggregate(sub.map(val)), nm);
                if (!(d.avg > 0.5)) return; // 7K has no Technical
                axes.push([srMinaName(k, keys), clamp01(nm(d.avg)), d.avg.toFixed(2), d.top[0] || null, d]);
            });
            const overall = axes.reduce((t, ax) => t + Number(ax[2]), 0) / axes.length;
            // MinaCalc reads long notes as taps (Etterna has no LN rating): LN is its own axis, from Sunny's star
            // rating (js/mania-sunny.js, which reads LN bodies and releases) of the play at its rate, times how much
            // of the map is long notes (none up to 20%, full from 60%), the strongest plays counting most (0.9^i
            // over the top 15). Its row opens to the four kinds of LN map and releases, the same way.
            const sun = (r) => (r.mina && r.mina.keys === keys && r.mina.sunny ? r.mina.sunny : null);
            const lnVal = (r) => { const z = sun(r); return z ? z.sr * clamp01((z.share - 0.2) / 0.4) : NaN; };
            const lnAgg = (sub) => { const v = sub.map(lnVal).filter(Number.isFinite).sort((a, b) => b - a).slice(0, 15); let s = 0, w = 0; v.forEach((x, i) => { s += x * 0.9 ** i; w += 0.9 ** i; }); return w ? s / w : NaN; };
            const lnNorm = peer(`ln@${keys}`, (v) => v / SR_LN_FULL);
            const dl = srAxisDetail(used, lnVal, lnAgg, lnNorm);
            if (Number.isFinite(dl.avg)) {
                const lnShare = used.reduce((t, r) => t + (r.mina.ln || 0), 0) / used.length;
                dl.kinds = SR_LN_KINDS.map((kind) => {
                    const v = (r) => { const z = sun(r); return z ? z.sr * z.kinds[kind] : NaN; };
                    const vals = used.map(v).filter(Number.isFinite).sort((a, b) => b - a).slice(0, 15);
                    let s2 = 0, w2 = 0; vals.forEach((x, i) => { s2 += x * 0.9 ** i; w2 += 0.9 ** i; });
                    const best = used.filter((r) => Number.isFinite(v(r))).sort((a, b) => v(b) - v(a))[0];
                    return { k: kind, v: w2 ? clamp01(s2 / w2 / SR_LN_FULL) : 0, rep: best && v(best) > 0 ? { ...best.map, mods: best.mods, pp: best.pp } : null };
                });
                // releases: Sunny's release part (35/(C+8)·R, its density-weighted mean) of the play, × its stars / 6
                const rels = used.map((r) => { const z = sun(r); return z ? (z.sr * z.release / 6) * clamp01((z.share - 0.2) / 0.4) : NaN; }).filter(Number.isFinite).sort((a, b) => b - a).slice(0, 15);
                let s3 = 0, w3 = 0; rels.forEach((x, i) => { s3 += x * 0.9 ** i; w3 += 0.9 ** i; });
                dl.release = w3 ? { v: clamp01(s3 / w3 / SR_LN_FULL), raw: s3 / w3 } : null;
                axes.splice(Math.min(axes.length, 4), 0, ['ln', clamp01(lnNorm(dl.avg)), `${dl.avg.toFixed(2)}★ · LN ${Math.round(lnShare * 100)}%`, dl.top[0] || null, dl]);
            }
            mina = { keys, plays: used.length, overall };
            const profile = { mode, plays: plays.length, axes, modShare: srModShare(rows), mina, band: srStarBand(rows), pmods: srPracticeMods(rows, mode), userId, raw: plays, ppEst, scale, wm };
            if (keep) skillRadarCache.set(key, profile);
            return profile;
        }
    }
    /* Each play counts toward a skill by that skill's share of its map (owner 2026-12-23, "B"): the axis's
       radar value over the mean of the map's skill axes, times the usual 0.95^i of its place in the top
       plays. So a jump map lifts 跳 more than 爆發, and a skill is judged on the maps that ask for it.
       Accuracy and length are no part of a map's skill mix: plain 0.95^i as before. */
    const own = (k) => k === 'acc' || k === 'length';
    const skills = SR_AXES[mode].filter((b) => !own(b.k));
    for (const r of rows) {
        const vs = skills.map((b) => clamp01(b.norm(b.val(r.f))));
        const mean = vs.reduce((t, x) => t + x, 0) / vs.length;
        r.share = Object.fromEntries(skills.map((b, i) => [b.k, mean > 0 ? vs[i] / mean : 0]));
    }
    const axes = SR_AXES[mode].map((ax) => {
        const val = (r) => ax.val(r.f);
        const agg = own(ax.k) ? srWeighted(val) : srShareWeighted(val, ax.k);
        const nm = peer(ax.k, ax.norm);
        const d = srAxisDetail(rows, val, agg, nm);
        return [ax.k, d.n ? clamp01(nm(d.avg)) : 0, () => ax.text(V), d.top[0] || null, d];
    });
    const profile = { mode, plays: plays.length, axes, modShare: srModShare(rows), band: srStarBand(rows), pmods: srPracticeMods(rows, mode), userId, raw: plays, ppEst, scale, wm };
    if (keep) skillRadarCache.set(key, profile);
    return profile;
}

/* The radar as inline SVG: one polygon per profile (A pink, B blue). */
function skillRadarSvg(profiles) {
    const axes = profiles[0].axes;
    const n = axes.length;
    const R = 100;
    const pt = (i, r) => {
        const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
        return [Math.cos(a) * r, Math.sin(a) * r];
    };
    const ring = (f) => axes.map((_, i) => pt(i, R * f).map((x) => x.toFixed(1)).join(',')).join(' ');
    const colors = ['var(--pink)', '#4ea3ff'];
    const polys = profiles.map((p, k) => {
        const pts = p.axes.map((ax, i) => pt(i, R * Math.max(0.04, ax[1])).map((x) => x.toFixed(1)).join(',')).join(' ');
        return `<polygon class="sr-poly" points="${pts}" style="--c:${colors[k]}"/>`
            + p.axes.map((ax, i) => { const [x, y] = pt(i, R * Math.max(0.04, ax[1])); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" style="fill:${colors[k]}"/>`; }).join('');
    }).join('');
    const labels = axes.map((ax, i) => {
        const [x, y] = pt(i, R + 22);
        const vals = profiles.map((p, k) => `<tspan class="sr-val" style="fill:${colors[k]}" x="${x.toFixed(1)}" dy="${k ? 14 : 15}">${Math.round(p.axes[i][1] * 100)}</tspan>`).join('');
        return `<text class="sr-label" x="${x.toFixed(1)}" y="${(y - (profiles.length > 1 ? 10 : 4)).toFixed(1)}" text-anchor="middle">${escHtml(t(`sr_${ax[0]}`))}${vals}</text>`;
    }).join('');
    return `<svg class="sr-svg" viewBox="-150 -140 300 290" role="img" aria-label="${escHtml(t('sr_title'))}">
        ${[0.25, 0.5, 0.75, 1].map((f) => `<polygon class="sr-ring" points="${ring(f)}"/>`).join('')}
        ${axes.map((_, i) => { const [x, y] = pt(i, R); return `<line class="sr-axis" x1="0" y1="0" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('')}
        ${polys}${labels}
    </svg>`;
}

const srText = (x) => (typeof x === 'function' ? x() : x);
function skillRadarDetails(profiles, names) {
    const axes = profiles[0].axes;
    return `<dl class="sr-details">${axes.map((ax, i) => `<div><dt>${escHtml(t(`sr_${ax[0]}`))}</dt>${profiles.map((p, k) => `<dd class="${k ? 'is-b' : 'is-a'}">${names && names[k] ? `<small>${escHtml(names[k])}</small>` : ''}${escHtml(srText(p.axes[i][2]))}</dd>`).join('')}</div>`).join('')}</dl>`;
}

/* 雙人對比: A | axis | B per row, the higher side lit, the score bar
   between the value and the axis name. */
function skillRadarHeadToHead(pa, pb, nameA, nameB) {
    const rows = pa.axes.map((ax, i) => {
        const sa = ax[1];
        const sb = pb.axes[i][1];
        return `<div class="sr-h2h-row">
            <span class="sr-h2h-val is-a${sa > sb + 0.005 ? ' is-win' : ''}"><b>${Math.round(sa * 100)}</b><small>${escHtml(srText(ax[2]))}</small></span>
            <span class="sr-h2h-bar is-a"><i style="width:${(sa * 100).toFixed(1)}%"></i></span>
            <span class="sr-h2h-axis">${escHtml(t(`sr_${ax[0]}`))}</span>
            <span class="sr-h2h-bar is-b"><i style="width:${(sb * 100).toFixed(1)}%"></i></span>
            <span class="sr-h2h-val is-b${sb > sa + 0.005 ? ' is-win' : ''}"><b>${Math.round(sb * 100)}</b><small>${escHtml(srText(pb.axes[i][2]))}</small></span>
        </div>`;
    }).join('');
    return `<div class="sr-h2h" aria-label="${escHtml(`${nameA} / ${nameB}`)}">${rows}</div>`;
}

/* PP 查詢, one player: the card above 依實力推薦, following the mode tabs. */
let skillRadarReq = 0;
async function loadSkillRadar(userId, mode) {
    const box = document.getElementById('lookup-radar');
    if (!box) return;
    const req = ++skillRadarReq;
    box.hidden = false;
    box.innerHTML = `<h3 class="home-h">${escHtml(t('sr_title'))}</h3><p class="home-sub">${escHtml(t('sr_loading'))}</p>`;
    const stale = () => req !== skillRadarReq;
    let p;
    try {
        p = await computeSkillProfile(userId, mode, stale);
    } catch (e) {
        if (stale()) return;
        console.error('Skill radar failed:', e);
        box.innerHTML = `<h3 class="home-h">${escHtml(t('sr_title'))}</h3>` + loadFailRetryHtml(`loadSkillRadar(${JSON.stringify(userId)}, ${mode})`.replace(/"/g, '&quot;'));
        return;
    }
    if (stale()) return;
    skillRadarLast = p;
    renderSkillRadarBox(p);
}

// drawn from the computed profile, so a language switch can redraw it as is
let skillRadarLast;
/* The two strongest axes and the weakest one (only when it is clearly below the strongest). */
function srStrengths(p) {
    const order = p.axes.map((ax, i) => [i, ax[1]]).sort((x, y) => y[1] - x[1]);
    const strong = order.slice(0, 2).filter(([, v]) => v >= 0.12).map(([i]) => p.axes[i][0]);
    const last = order[order.length - 1];
    const weak = order.length > 2 && order[0][1] - last[1] >= 0.15 ? [p.axes[last[0]][0]] : [];
    return { strong, weak };
}
function srStrengthsHtml(p) {
    const { strong, weak } = srStrengths(p);
    const names = (ks) => ks.map((k) => `<b>${escHtml(t(`sr_${k}`))}</b>`).join(' · ');
    return `<p class="sr-sum">${strong.length ? `<span class="is-strong">${escHtml(t('sr_strong'))} ${names(strong)}</span>` : ''}${weak.length ? `<span class="is-weak">${escHtml(t('sr_weak'))} ${names(weak)}</span>` : ''}</p>`;
}
/* 整體實力 / 近期實力 (SR_WEIGHTS): the visitor's pick, kept; switching redraws the radar (and its dialog). */
const srWeightToggleHtml = () => `<div class="sr-wm" role="group" aria-label="${escHtml(t('sr_w_label'))}">${['all', 'recent'].map((w) =>
    `<button type="button" class="sr-wm-btn${srWeightMode === w ? ' is-on' : ''}" aria-pressed="${srWeightMode === w}" title="${escHtml(t(`sr_w_${w}_hint`))}" onclick="setSrWeight('${w}')">${escHtml(t(`sr_w_${w}`))}</button>`).join('')}</div>`;
async function setSrWeight(w) {
    if (!SR_WEIGHTS[w] || w === srWeightMode) return;
    srWeightMode = w;
    try { localStorage.setItem('srWeight', w); } catch { /* private mode */ }
    const p = skillRadarLast;
    if (!p) return;
    const modal = document.getElementById('sr-modal');
    const wasOpen = modal && modal.style.display === 'flex';
    await loadSkillRadar(p.userId, p.mode);
    if (wasOpen && skillRadarLast && skillRadarLast !== p) openSkillRadarDetail();
}
function renderSkillRadarBox(p) {
    const box = document.getElementById('lookup-radar');
    if (!box) return;
    box.innerHTML = p
        ? `<h3 class="home-h" title="${escHtml(srSubText(p))}">${escHtml(t('sr_title'))} <span class="sr-info" aria-hidden="true">ⓘ</span></h3>
           ${srWeightToggleHtml()}<div class="sr-wrap">${skillRadarSvg([p])}${srStrengthsHtml(p)}</div>
           <button type="button" class="btn btn-ghost sr-more" onclick="openSkillRadarDetail()">${escHtml(t('sr_more'))}</button>`
        : `<h3 class="home-h">${escHtml(t('sr_title'))}</h3><p class="home-sub">${escHtml(t('recs_none_plays'))}</p>`;
}

/* 詳細分析: the radar large, and per skill its score with its ceiling (上限), how many plays it rests on
   (few: 暫定), the raw numbers, what it measures and the play that shows it most (opens the beatmap). A row
   opens to the three plays that show it most and how the skill grew; 練弱項 under it finds practice maps. */
let srOpenAxis = -1;
let srPractice = null; // { key, axis, busy, items, error }
const srDate = (t) => {
    try { return new Intl.DateTimeFormat(typeof siteLang !== 'undefined' ? ({ zh: 'zh-Hant' }[siteLang] || siteLang) : 'zh-Hant', { year: 'numeric', month: 'short' }).format(new Date(t)); } catch { return new Date(t).toISOString().slice(0, 7); }
};
function srMapCard(m, extra) {
    const mods = (m.mods || []).filter((x) => x !== 'NF');
    return `<button type="button" class="sr-row-rep" style="--cover:url('https://assets.ppy.sh/beatmaps/${escHtml(m.setId)}/covers/card@2x.jpg')" onclick="closeSkillRadarDetail(); openBeatmapDrawer(${Number(m.setId) || 0})" title="${escHtml(`${m.title} [${m.version}]`)}">${extra ? `<small>${extra}</small>` : ''}<b>${escHtml(m.title)}</b><span>[${escHtml(m.version)}]${mods.length ? ` +${escHtml(mods.join(''))}` : ''}${m.pp ? ` · ${Math.round(m.pp)}pp` : m.stars ? ` · ${Number(m.stars).toFixed(2)}★` : ''}</span></button>`;
}
function srHistSvg(hist, note) {
    if (!hist || hist.length < 2) return `<p class="sr-note">${escHtml(t('sr_hist_none'))}</p>`;
    const W = 300, H = 74, x = (i) => 6 + (i * (W - 12)) / (hist.length - 1), y = (v) => H - 8 - v * (H - 20);
    const pts = hist.map((h, i) => `${x(i).toFixed(1)},${y(h.v).toFixed(1)}`).join(' ');
    return `<figure class="sr-hist"><figcaption>${escHtml(t('sr_hist'))}${note ? `<small>${escHtml(note)}</small>` : ''}</figcaption>
        <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${escHtml(t('sr_hist'))}">
            <polyline class="sr-hist-line" points="${pts}"/>
            ${hist.map((h, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(h.v).toFixed(1)}" r="2.6"><title>${escHtml(`${srDate(h.t)}: ${Math.round(h.v * 100)} (${t('sr_plays_n', { n: h.n })})`)}</title></circle>`).join('')}
            <text x="6" y="${H - 1}" class="sr-hist-lab">${escHtml(srDate(hist[0].t))}</text>
            <text x="${W - 6}" y="${H - 1}" text-anchor="end" class="sr-hist-lab">${escHtml(srDate(hist[hist.length - 1].t))}</text>
            <text x="${W - 6}" y="${(y(hist[hist.length - 1].v) - 6).toFixed(1)}" text-anchor="end" class="sr-hist-val">${Math.round(hist[hist.length - 1].v * 100)}</text>
            <text x="6" y="${(y(hist[0].v) - 6).toFixed(1)}" class="sr-hist-val">${Math.round(hist[0].v * 100)}</text>
        </svg></figure>`;
}
/* 成長曲線 from osu!track (owner 2026-12-22: the top 50 of today hide what was pushed out). osu!track keeps every
   score it saw in a player's best scores (netlify/functions/osu-score-history.js: map, mods, pp, grade, date; no
   accuracy or combo). At 12 dates from the oldest score to now, the top 50 as they stood then (each map's best
   pp by that date, today's top plays with their full numbers), read like today's: accuracy guessed from the grade
   (SR_EST_ACC), combo as the map's full combo. Loaded once per profile, when a row is first opened. */
const SR_EST_ACC = { X: [100, 100, 100, 100], S: [98.5, 98.5, 99.2, 97.5], A: [94.5, 95, 97.5, 94], B: [89, 90, 96, 88], C: [83, 85, 94, 80], D: [75, 75, 85, 70] };
const srEstAcc = (rank, mode) => (SR_EST_ACC[String(rank || 'D').replace('H', '')] || SR_EST_ACC.D)[mode];
/* An old score osu!track recorded is often still the player's best on that map with those mods: then osu!'s
   own API has it with its real judgements and combo (matched by score), and the guess from the grade goes. */
async function srExactOld(old, p, st, redraw) {
    let i = 0, n = 0;
    const worker = async () => {
        while (i < old.length) {
            const x = old[i++];
            try {
                const d = await osuFetch(`scoreBeatmap=${x.beatmap_id}&scoreUser=${encodeURIComponent(p.userId)}&m=${p.mode}&scoreMods=${x.enabled_mods}`);
                const s = Array.isArray(d) && d.find((y) => Number(y.score) === x.score && x.score > 0);
                if (s) {
                    for (const k of ['count300', 'count100', 'count50', 'countmiss', 'countkatu', 'countgeki', 'maxcombo']) x[k] = s[k];
                    delete x._acc;
                }
            } catch { /* keeps the guess */ }
            if (++n % 16 === 0) { st.done = n; redraw(); }
        }
    };
    await Promise.all(Array.from({ length: SR_WORKERS }, worker));
}
async function srLoadHistory(p) {
    if (p.histState) return;
    const st = p.histState = { busy: true, done: 0, total: 0, error: false };
    const redraw = () => { const m = document.getElementById('sr-modal'); if (skillRadarLast === p && m && m.style.display !== 'none') openSkillRadarDetail(); };
    redraw();
    try {
        const r = await fetch(`/.netlify/functions/osu-score-history?user=${encodeURIComponent(p.userId)}&mode=${p.mode}`);
        const hs = r.ok ? await r.json() : [];
        const cur = p.raw || [];
        const curKey = new Set(cur.map((x) => `${x.beatmap_id}:${Number(x.enabled_mods)}`));
        const old = (Array.isArray(hs) ? hs : [])
            .filter((h) => h && h.beatmap_id && h.score_time && !curKey.has(`${h.beatmap_id}:${Number(h.mods) || 0}`))
            .map((h) => ({ beatmap_id: String(h.beatmap_id), enabled_mods: Number(h.mods) || 0, pp: Number(h.pp) || 0, date: h.score_time, score: Number(h.score) || 0, _acc: srEstAcc(h.rank, p.mode) }));
        const time = (x) => { const t = Date.parse(/T/.test(String(x.date)) ? x.date : `${String(x.date || '').replace(' ', 'T')}Z`); return Number.isFinite(t) ? t : 0; };
        const all = [...cur, ...old].filter((x) => time(x) > 0);
        if (!old.length || all.length < 3) { st.none = true; throw new Error('no history'); }
        const t0 = Math.min(...all.map(time)), t1 = Math.max(Date.now(), t0 + 1);
        const dates = Array.from({ length: 12 }, (_, i) => t0 + ((t1 - t0) * i) / 11);
        const tops = dates.map((t) => {
            const best = new Map();
            for (const x of all) if (time(x) <= t) { const b = best.get(String(x.beatmap_id)); if (!b || x.pp > b.pp) best.set(String(x.beatmap_id), x); }
            return [...best.values()].sort((a, b) => b.pp - a.pp).slice(0, 50);
        });
        const need = [...new Set(tops.flat())];
        st.total = need.length;
        await srExactOld(need.filter((x) => x._acc != null), p, st, redraw);
        st.done = 0;
        st.phase = 1;
        for (let i = 0; i < need.length; i += 48) {
            const part = need.slice(i, i + 48);
            await Promise.all([
                srFetchMaps([...new Set(part.map((x) => String(x.beatmap_id)))]),
                srFetchAttrs(part, p.mode),
                p.mode === 2 ? srFetchCatchMoves(part) : 0,
                p.mode === 3 ? srFetchMania(part).catch(() => 1) : 0,
            ]);
            st.done = Math.min(need.length, i + 48);
            redraw();
        }
        const rowOf = new Map(srRows(need, p.mode).map((r) => [r.play, r]));
        st.exact = need.filter((x) => x._acc == null).length;
        p.histFull = p.axes.map((ax) => {
            const d = ax[4];
            if (!d) return [];
            return dates.map((t, i) => {
                const rows = tops[i].map((x) => rowOf.get(x)).filter((r) => r && Number.isFinite(d.val(r)));
                return { t, v: rows.length ? clamp01(d.norm(d.agg(rows))) : 0, n: rows.length };
            });
        });
    } catch (e) {
        if (!st.none) { console.warn('skill history:', e); st.error = true; }
    }
    st.busy = false;
    redraw();
}
/* The LN row opened: the four kinds of LN map and releases, each a bar with the play that shows it most. */
function srLnKindsHtml(d) {
    const bar = (name, help, v, extra, rep) => `<li><span class="sr-lnk-name"><b>${escHtml(name)}</b><small>${escHtml(help)}</small></span>
        <span class="sr-row-score"><b>${Math.round(v * 100)}</b><i><em style="width:${(v * 100).toFixed(1)}%"></em></i>${extra ? `<small>${escHtml(extra)}</small>` : ''}</span>
        ${rep ? srMapCard(rep, escHtml(t('sr_rep'))) : '<span></span>'}</li>`;
    return `<div class="sr-lnk"><span class="sr-sub-h">${escHtml(t('sr_ln_kinds'))}</span><ol>
        ${d.kinds.map((x) => bar(t(`sr_ln_${x.k}`), t(`sr_h_ln_${x.k}`), x.v, '', x.rep)).join('')}
        ${d.release ? bar(t('sr_ln_release'), t('sr_h_ln_release'), d.release.v, d.release.raw.toFixed(2), null) : ''}
    </ol><p class="sr-note">${escHtml(t('sr_ln_note'))}</p></div>`;
}
function srHistBlock(p, i, d) {
    const st = p.histState;
    if (p.histFull && p.histFull[i] && p.histFull[i].length) return srHistSvg(p.histFull[i], `${t('sr_hist_track')} · ${t('sr_hist_exact', { n: st.exact, t: st.total })}`);
    if (st && st.busy) return `<p class="sr-note sr-hist-wait">${escHtml(t(st.phase ? 'sr_hist_loading' : 'sr_hist_scores', { n: st.done, t: st.total || '…' }))}</p>`;
    return srHistSvg(d.hist, t('sr_hist_top'));
}
function srToggleAxis(i) {
    srOpenAxis = srOpenAxis === i ? -1 : i;
    openSkillRadarDetail();
}
function openSkillRadarDetail() {
    const p = skillRadarLast;
    if (!p) return;
    let m = document.getElementById('sr-modal');
    if (!m) {
        m = document.createElement('div');
        m.id = 'sr-modal';
        m.className = 'pp-calc-modal-overlay';
        m.onclick = (e) => { if (e.target === m) closeSkillRadarDetail(); };
        document.body.appendChild(m);
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.style.display !== 'none') closeSkillRadarDetail(); });
    }
    const pkey = `${p.userId}:${p.mode}`;
    if (!srPractice || srPractice.key !== pkey) {
        srOpenAxis = -1;
        const { weak, strong } = srStrengths(p);
        const k = weak[0] || p.axes.map((ax) => ax).sort((x, y) => x[1] - y[1])[0][0] || strong[0];
        srPractice = { key: pkey, axis: k, busy: false, items: null, error: false };
    }
    const wasOpen = m.style.display === 'flex';
    const scrollTop = wasOpen ? (m.querySelector('.sr-rows') || {}).scrollTop || 0 : 0;
    const name = typeof visitorLookupUsername === 'string' ? visitorLookupUsername : '';
    const rows = p.axes.map(([k, v, text, rep, d], i) => {
        const open = srOpenAxis === i;
        const few = d && d.n < SR_FEW;
        return `
        <li class="sr-row${open ? ' is-open' : ''}">
            <div class="sr-row-line">
                <button type="button" class="sr-row-main" onclick="srToggleAxis(${i})" aria-expanded="${open}">
                    <span class="sr-row-name"><b>${escHtml(t(`sr_${k}`))}</b><small>${escHtml(t(`sr_h_${k}`))}</small></span>
                    <span class="sr-row-score"><b>${Math.round(v * 100)}</b><i>${d ? `<u style="left:${(d.ceil * 100).toFixed(1)}%" title="${escHtml(t('sr_ceil'))}"></u>` : ''}<em style="width:${(v * 100).toFixed(1)}%"></em></i>${d ? `<small>${escHtml(t('sr_ceil'))} ${Math.round(d.ceil * 100)}</small>` : ''}</span>
                    <span class="sr-row-raw">${escHtml(srText(text))}${d ? `<small class="${few ? 'is-few' : ''}">${escHtml(t('sr_plays_n', { n: d.n }))}${few ? ` · ${escHtml(t('sr_few'))}` : ''}</small>` : ''}</span>
                    <span class="sr-row-chev" aria-hidden="true">${icon(open ? 'chevronUp' : 'chevronDown')}</span>
                </button>
                ${rep ? srMapCard(rep, escHtml(t('sr_rep'))) : '<span></span>'}
            </div>
            ${open && d && d.kinds ? srLnKindsHtml(d) : ''}
            ${open && d ? `<div class="sr-row-more">
                <div class="sr-top3"><span class="sr-sub-h">${escHtml(t('sr_top3'))}</span>${d.top.map((x, j) => srMapCard(x, `#${j + 1} · ${Math.round(x.s * 100)}${x.t ? ` · ${escHtml(srDate(x.t))}` : ''}`)).join('')}</div>
                ${srHistBlock(p, i, d)}
            </div>` : ''}
        </li>`;
    }).join('');
    const mods = Object.entries(p.modShare || {}).sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `<span class="sr-mod"><b>${escHtml(k === 'NM' ? t('sr_nm') : k)}</b>${Math.round(v * 100)}%</span>`).join('');
    const pr = srPractice;
    const practice = `<div class="sr-practice">
        <div class="sr-practice-head"><span class="sr-sub-h">${escHtml(t('sr_practice'))}</span>
            ${p.axes.map(([k]) => `<button type="button" class="sr-chip${pr.axis === k ? ' on' : ''}" onclick="srPracticeFor('${escHtml(k)}')">${escHtml(t(`sr_${k}`))}</button>`).join('')}
            <button type="button" class="btn btn-ghost sr-practice-go" onclick="srPracticeFor(srPractice.axis, true)" ${pr.busy || !p.band ? 'disabled' : ''}>${escHtml(pr.busy ? t('sr_practice_busy') : t('sr_practice_go'))}</button></div>
        ${pr.items ? (pr.items.length ? `<div class="sr-practice-list">${pr.items.map((x) => srMapCard(x, `${escHtml(t(`sr_${pr.axis}`))} ${Math.round(x.s * 100)}`)).join('')}</div>` : `<p class="sr-note">${escHtml(t('sr_practice_none'))}</p>`)
            : `<p class="sr-note">${escHtml(pr.error ? t('mp_fail') : srPracticeHint(p))}</p>`}
    </div>`;
    m.innerHTML = `<div class="pp-calc-modal sr-modal" role="dialog" aria-modal="true" aria-labelledby="sr-modal-title">
        <button class="pp-calc-close" aria-label="${escHtml(t('close_label'))}" onclick="closeSkillRadarDetail()">${icon('x')}</button>
        <h3 class="pp-calc-title" id="sr-modal-title">${escHtml(t('sr_title'))}${name.trim() ? ` · ${escHtml(name.trim())}` : ''} · ${escHtml(OSU_MODE_LABELS[p.mode] || '')}${p.mina ? ` ${p.mina.keys}K` : ''}</h3>
        <div class="sr-modal-body">
            <div class="sr-modal-left">${srWeightToggleHtml()}${skillRadarSvg([p])}${srStrengthsHtml(p)}
                ${p.mina ? `<p class="sr-mina"><span>${escHtml(t('sr_overall'))}</span><b>${p.mina.overall.toFixed(2)}</b></p>` : ''}
                <div class="sr-mods"><span class="sr-mods-h">${escHtml(t('sr_mods'))}</span>${mods}</div>
                <p class="sr-note">${escHtml(srSubText(p))}${p.mina ? ` ${escHtml(t('sr_mina_note', { k: p.mina.keys, n: p.mina.plays }))}` : ''}</p>
            </div>
            <div class="sr-modal-right"><ol class="sr-rows">${rows}</ol>${practice}</div>
        </div>
    </div>`;
    m.style.display = 'flex';
    // the growth curves take a while the first time: start reading them as soon as the dialog opens
    if (!p.histState) setTimeout(() => { if (skillRadarLast === p) srLoadHistory(p); }, 0);
    const list = m.querySelector('.sr-rows');
    if (list) list.scrollTop = scrollTop;
    if (!wasOpen) { const c = m.querySelector('.pp-calc-close'); if (c) c.focus(); }
}

/* 練弱項: maps a little below the player's level (srStarBand, from the site's catalogue, not in their top
   plays) that are mostly one skill. Up to 24 sets: each set's difficulty in this mode nearest the middle of
   the band, read like a top play without mods; the five where the skill has the biggest share (mania: the
   skillset's share of the map's overall rating, at Etterna's default 93%; other modes: see srFindPractice). */
async function srPracticeFor(axis, go) {
    const p = skillRadarLast;
    if (!p || !srPractice) return;
    if (srPractice.busy) return;
    srPractice.axis = axis;
    srPractice.items = null;
    srPractice.error = false;
    if (!go) { openSkillRadarDetail(); return; }
    srPractice.busy = true;
    openSkillRadarDetail();
    const mine = srPractice;
    try {
        mine.items = await srFindPractice(p, axis);
    } catch (e) {
        console.error('練弱項 failed:', e);
        mine.error = true;
    }
    mine.busy = false;
    if (srPractice === mine) openSkillRadarDetail();
}
// the hint under 練弱項: the star range, with the mods the maps are meant for after it (★ +DT)
function srPracticeHint(p) {
    const hi = p.band ? p.band.hi.toFixed(1) : '?';
    const txt = t('sr_practice_hint', { lo: p.band ? p.band.lo.toFixed(1) : '?', hi });
    return p.pmods && p.pmods.length ? txt.replace(`${hi}★`, `${hi}★ +${p.pmods.join('')}`) : txt;
}
async function srFindPractice(p, axis) {
    const mode = p.mode, band = p.band;
    if (!band || typeof catalogFetchLocal !== 'function') return [];
    const mods = p.pmods || [];
    const bits = mods.reduce((t, x) => t | SR_MOD_BIT[x], 0);
    const [fLo, fHi] = srModStarSpan(mods, mode);
    const nLo = band.lo / fHi, nHi = band.hi / fLo; // nomod stars that may land in the band with the mods
    const skip = new Set(p.axes.flatMap((ax) => (ax[4] ? ax[4].top.map((x) => Number(x.setId)) : [])));
    if (typeof getOsuCollection === 'function' && typeof OSU_MODES !== 'undefined') for (const md of OSU_MODES) for (const x of getOsuCollection()[md] || []) skip.add(Number(x.beatmapset_id));
    const sets = [];
    for (let page = 0; page < 2 && sets.length < 60; page++) {
        const data = await catalogFetchLocal(new URLSearchParams({ sort: 'ranked_desc', page: String(page), pageSize: '50', mode: String(mode), starMin: nLo.toFixed(2), starMax: nHi.toFixed(2) }));
        for (const it of data.items || []) if (!skip.has(it.id)) sets.push(it.id);
        if ((data.items || []).length < 50) break;
    }
    for (let i = sets.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [sets[i], sets[j]] = [sets[j], sets[i]]; }
    const mid = (band.lo + band.hi) / 2, nMid = (nLo + nHi) / 2;
    const cands = []; // up to two difficulties a set, nearest the middle; one is kept after the exact stars
    let i = 0;
    const worker = async () => {
        while (i < Math.min(24, sets.length)) {
            const id = sets[i++];
            try {
                const diffs = (await osuFetch(`s=${id}`)) || [];
                const ok = diffs.filter((d) => Number(d.mode) === mode && Number(d.difficultyrating) >= nLo && Number(d.difficultyrating) <= nHi
                    && (!p.mina || Math.round(Number(d.diff_size)) === p.mina.keys));
                ok.sort((a, b) => Math.abs(a.difficultyrating - nMid) - Math.abs(b.difficultyrating - nMid));
                cands.push(...ok.slice(0, mods.length ? 2 : 1));
            } catch { /* skip this set */ }
        }
    };
    await Promise.all(Array.from({ length: SR_WORKERS }, worker));
    for (const m of cands) skillMapCache.set(String(m.beatmap_id), m);
    let fake = cands.map((m) => ({ beatmap_id: m.beatmap_id, enabled_mods: bits, maxcombo: m.max_combo, count300: 1, count100: 0, count50: 0, countmiss: 0, countgeki: 0, countkatu: 0 }));
    const modKey = srModKey(mods);
    const attr = (x) => skillAttrCache.get(`${x.beatmap_id}:${modKey}:${mode}`) || null;
    await Promise.all([srFetchAttrs(fake, mode), mode === 2 ? srFetchCatchMoves(fake) : 0]);
    const starsOf = (x) => { const a = attr(x); return a && Number(a.stars) > 0 ? Number(a.stars) : mods.length ? NaN : Number(skillMapCache.get(String(x.beatmap_id)).difficultyrating); };
    // with the mods' exact stars: in the band, one difficulty a set (nearest the middle)
    const bySet = new Map();
    for (const x of fake) {
        const st = starsOf(x);
        if (!(st >= band.lo && st <= band.hi)) continue;
        const set = skillMapCache.get(String(x.beatmap_id)).beatmapset_id;
        const had = bySet.get(set);
        if (!had || Math.abs(st - mid) < Math.abs(starsOf(had) - mid)) bySet.set(set, x);
    }
    fake = [...bySet.values()];
    let score;
    if (p.mina) {
        const j = SR_MINA_SETS.findIndex((k) => srMinaName(k, p.mina.keys) === axis);
        if (j < 0 && axis !== 'ln') return [];
        const rate = srRate(mods);
        await srFetchManiaKeys(fake.map((x) => `${x.beatmap_id}:${rate}:0.9300`));
        score = (x) => {
            const r = skillManiaCache.get(`${x.beatmap_id}:${rate}:0.9300`);
            if (axis === 'ln') return r ? r.ln || 0 : NaN;
            return r && r.ssr[0] > 0 ? r.ssr[j + 1] / r.ssr[0] : NaN;
        };
    } else {
        const ax = SR_AXES[mode].find((a) => a.k === axis);
        if (!ax) return [];
        /* By the skill's share of the map, as mania (owner 2026-12-23): its radar value over the mean of the
           map's skill axes, so the pick is a map that is mostly this skill, not the hardest map in the range.
           Accuracy and length are not part of a map's skill mix (the play's own accuracy, the map's length):
           for them the value itself (OD, length) decides, as before. */
        const own = (k) => k === 'acc' || k === 'length';
        const skills = SR_AXES[mode].filter((a) => !own(a.k));
        score = (x) => {
            const m = skillMapCache.get(String(x.beatmap_id));
            const a = attr(x);
            const mv = mode === 2 ? skillMoveCache.get(`${x.beatmap_id}:${bits & SR_CATCH_BITS}`) || null : null;
            if (!a && mode !== 3) return NaN;
            const f = srFeatures(x, m, a, mv, mode);
            const v = clamp01(ax.norm(ax.val(f)));
            if (own(axis)) return v;
            const mean = skills.reduce((t, b) => t + clamp01(b.norm(b.val(f))), 0) / skills.length;
            return mean > 0 && v > 0 ? v / mean : NaN;
        };
    }
    const scored = fake.map((x) => ({ x, v: score(x) })).filter((o) => Number.isFinite(o.v)).sort((a, b) => b.v - a.v).slice(0, 5);
    const max = scored.length ? scored[0].v : 1;
    return scored.map(({ x, v }) => {
        const m = skillMapCache.get(String(x.beatmap_id));
        return { id: String(x.beatmap_id), setId: String(m.beatmapset_id), title: m.title, version: m.version, stars: starsOf(x), mods, s: p.mina || !(axis === 'acc' || axis === 'length') ? v / max : v };
    });
}
function closeSkillRadarDetail() {
    const m = document.getElementById('sr-modal');
    if (m) m.style.display = 'none';
}

/* PP 查詢, 雙人對比: both players on one radar, with its own mode tabs. */
let skillRadarCompare = null; // { a, b, mode }
async function loadCompareRadar(a, b, mode = 0) {
    const box = document.getElementById('pp-compare-radar');
    if (!box) return;
    skillRadarCompare = { a, b, mode };
    const tabs = OSU_MODE_LABELS.map((label, i) => `<button type="button" class="osu-mode-tab${i === mode ? ' active' : ''}" onclick="loadCompareRadar(skillRadarCompare.a, skillRadarCompare.b, ${i})">${escHtml(label)}</button>`).join('');
    box.hidden = false;
    box.innerHTML = `<h4 class="pp-compare-topplays-title">${escHtml(t('sr_title'))}</h4><div class="osu-mode-tabs">${tabs}</div><p class="home-sub">${escHtml(t('sr_loading'))}</p>`;
    const stale = () => !skillRadarCompare || skillRadarCompare.mode !== mode || skillRadarCompare.a !== a;
    let pa, pb;
    try {
        [pa, pb] = await Promise.all([computeSkillProfile(a.id, mode, stale, 'abs'), computeSkillProfile(b.id, mode, stale, 'abs')]);
    } catch (e) {
        if (stale()) return;
        console.error('Compare radar failed:', e);
        box.innerHTML = `<h4 class="pp-compare-topplays-title">${escHtml(t('sr_title'))}</h4><div class="osu-mode-tabs">${tabs}</div>` + loadFailRetryHtml(`loadCompareRadar(skillRadarCompare.a, skillRadarCompare.b, ${mode})`);
        return;
    }
    if (stale()) return;
    skillRadarCompare.pa = pa; skillRadarCompare.pb = pb;
    renderCompareRadarBox();
}
function renderCompareRadarBox() {
    const box = document.getElementById('pp-compare-radar');
    if (!box || !skillRadarCompare || !('pa' in skillRadarCompare)) return;
    const { a, b, mode, pa, pb } = skillRadarCompare;
    const tabs = OSU_MODE_LABELS.map((label, i) => `<button type="button" class="osu-mode-tab${i === mode ? ' active' : ''}" onclick="loadCompareRadar(skillRadarCompare.a, skillRadarCompare.b, ${i})">${escHtml(label)}</button>`).join('');
    // mania: two players can rate different key counts (4K's skillsets vs 7K's): B follows A's axes
    const pbA = pa && pb && pb.axes.map((ax) => ax[0]).join() !== pa.axes.map((ax) => ax[0]).join()
        ? { ...pb, axes: pa.axes.map((ax) => pb.axes.find((x) => x[0] === ax[0]) || [ax[0], 0, '—', null]) } : pb;
    const both = [pa, pbA].filter(Boolean);
    const names = [pa && a.username, pb && b.username].filter(Boolean);
    box.innerHTML = `<h4 class="pp-compare-topplays-title">${escHtml(t('sr_title'))}</h4><div class="osu-mode-tabs">${tabs}</div>`
        + (both.length
            ? `<p class="sr-legend">${pa ? `<span class="is-a">${escHtml(a.username)}</span>` : ''}${pb ? `<span class="is-b">${escHtml(b.username)}</span>` : ''}</p>
               <div class="sr-wrap">${skillRadarSvg(both)}${pa && pb ? skillRadarHeadToHead(pa, pbA, a.username, b.username) : skillRadarDetails(both, names)}</div>`
            : `<p class="home-sub">${escHtml(t('recs_none_plays'))}</p>`);
}

/* After a language switch (js/main.js refreshDynamicContent): the radars in
   the new language, from what was already computed. */
function refreshSkillRadarLocalized() {
    const box = document.getElementById('lookup-radar');
    if (box && !box.hidden && skillRadarLast !== undefined) renderSkillRadarBox(skillRadarLast);
    const m = document.getElementById('sr-modal');
    if (m && m.style.display !== 'none') openSkillRadarDetail();
    renderCompareRadarBox();
}

/* ?radarcard=<osu! name or id>&m=<0-3>[&lang=xx][&bare]: the skill radar as one 1200x675 card, the shape of a
   Discord embed image. With &bare the page shows only the card: what the Discord bot's /radar screenshots
   (worker/radar-card-png.js), once #sr-card is marked data-ready. */
async function openRadarCardFromUrl() {
    const q = new URLSearchParams(location.search);
    const who = (q.get('radarcard') || '').trim();
    if (!who || who.length > 32) return;
    const mode = Math.min(3, Math.max(0, parseInt(q.get('m'), 10) || 0));
    const lang = q.get('lang');
    if (lang && typeof SUPPORTED_LANGS !== 'undefined' && SUPPORTED_LANGS.includes(lang) && lang !== siteLang) applyLang(lang);
    if (q.has('bare')) document.documentElement.classList.add('radar-only');
    const card = document.createElement('div');
    card.id = 'sr-card';
    card.className = 'sr-card';
    card.innerHTML = `<p class="sr-card-wait">${escHtml(t('sr_title'))}…</p>`;
    document.body.appendChild(card);
    const getUser = async (w) => (await osuFetch(`u=${encodeURIComponent(w)}&type=${/^\d+$/.test(w) ? 'id' : 'string'}&m=${mode}`))[0];
    try {
        const vs = (q.get('vs') || '').trim().slice(0, 32);
        const [u, ub] = await Promise.all([getUser(who), vs ? getUser(vs) : null]);
        if (!u || (vs && !ub)) { const e = new Error('no such player'); e.who = !u ? who : vs; throw e; }
        const [p, pb] = await Promise.all([computeSkillProfile(u.user_id, mode, undefined, ub ? 'abs' : 'peer'), ub ? computeSkillProfile(ub.user_id, mode, undefined, 'abs') : null]);
        if (!p || (ub && !pb)) { const e = new Error('no top plays'); e.who = !p ? u.username : ub.username; throw e; }
        const practice = q.get('practice');
        if (pb) card.innerHTML = srCardVsHtml(p, u, pb, ub);
        else if (practice !== null) {
            const { weak } = srStrengths(p);
            const axis = p.axes.some((a) => a[0] === practice) ? practice : weak[0] || [...p.axes].sort((a, b) => a[1] - b[1])[0][0];
            card.innerHTML = srCardPracticeHtml(p, u, axis, await srFindPractice(p, axis));
        } else card.innerHTML = srCardHtml(p, u, q.get('style') || 'b');
        if (!pb) card.classList.add('is-b'); // two players keep pink and blue
        card.style.setProperty('--tier', srTitle(p).color);
        await Promise.race([Promise.all([...card.querySelectorAll('img')].map((img) => (img.complete ? 0 : new Promise((r) => { img.onload = r; img.onerror = r; })))), new Promise((r) => setTimeout(r, 5000))]);
        card.dataset.ready = '1';
    } catch (e) {
        console.error('Radar card from URL failed:', e);
        card.innerHTML = `<p class="sr-card-wait">${escHtml(e && e.who ? `${e.message === 'no top plays' ? t('sr_card_noplays') : t('sr_card_nouser')}: ${e.who}` : t('updates_load_fail'))}</p>`;
        card.dataset.ready = 'error';
    }
}
/* The card's head (player, flag, pp, rank tier, mode), shared by every card. */
function srCardHead(p, u, right) {
    const rn = Number(u.pp_rank) || 0;
    const tier = rn ? SR_RANK_TIERS.find(([max]) => rn <= max)[1] : '';
    const cc = /^[A-Z]{2}$/.test(u.country || '') ? u.country : '';
    return `<img src="https://a.ppy.sh/${Number(u.user_id)}" alt="" width="64" height="64">
        <div><h1>${cc ? `<img class="sr-card-flag" src="https://flagcdn.com/h40/${cc.toLowerCase()}.png" alt="${cc}" height="22">` : ''}${escHtml(u.username)}</h1>
            <p><b class="sr-card-pp">${Math.round(Number(u.pp_raw) || 0).toLocaleString('en-US')}<small>pp</small></b>${rn ? `<b class="sr-card-rank rt-${tier}">#${rn.toLocaleString('en-US')}</b>` : ''}${Number(u.pp_country_rank) ? `<span class="sr-card-crank">${escHtml(cc)} #${Number(u.pp_country_rank).toLocaleString('en-US')}</span>` : ''}</p></div>
        ${right || ''}`;
}
const srCardMode = (p, sub) => `<div class="sr-card-mode">${typeof modeIconSvg === 'function' ? modeIconSvg(OSU_MODE_NAMES[p.mode]) : ''}<span>${escHtml(OSU_MODE_LABELS[p.mode] || '')}${p.mina ? ` ${p.mina.keys}K` : ''}</span><small>${escHtml(sub)}</small></div>`;

/* Two players (the bot's /skill compare): both radars on one, each skill side by side, who leads how many. */
function srCardVsHtml(pa, ua, pb, ub) {
    const axes = pa.axes;
    const bOf = (k, i) => (pb.axes.find((x) => x[0] === k) || pb.axes[i] || [k, 0])[1];
    const pbA = { ...pb, axes: axes.map((ax, i) => [ax[0], bOf(ax[0], i), '', null]) };
    let wa = 0, wb = 0;
    const rows = axes.map(([k, v], i) => {
        const b = bOf(k, i);
        if (v > b + 0.005) wa++; else if (b > v + 0.005) wb++;
        return `<li><span class="sr-card-name">${escHtml(t(`sr_${k}`))}</span>
            <b class="${v > b + 0.005 ? 'is-win' : ''}">${Math.round(v * 100)}</b>
            <span class="sr-vs-bars"><i class="is-a"><em style="width:${(v * 100).toFixed(1)}%"></em></i><i class="is-b"><em style="width:${(b * 100).toFixed(1)}%"></em></i></span>
            <b class="is-bb${b > v + 0.005 ? ' is-win' : ''}">${Math.round(b * 100)}</b></li>`;
    }).join('');
    const who = (u, cls) => { const cc = /^[A-Z]{2}$/.test(u.country || '') ? u.country : ''; return `<div class="sr-vs-who ${cls}"><img src="https://a.ppy.sh/${Number(u.user_id)}" alt="" width="56" height="56"><div><h1>${cc ? `<img class="sr-card-flag" src="https://flagcdn.com/h40/${cc.toLowerCase()}.png" alt="${cc}" height="20">` : ''}${escHtml(u.username)}</h1><p><b class="sr-card-pp">${Math.round(Number(u.pp_raw) || 0).toLocaleString('en-US')}<small>pp</small></b>${Number(u.pp_rank) ? `<b class="sr-card-rank rt-${SR_RANK_TIERS.find(([m]) => Number(u.pp_rank) <= m)[1]}">#${Number(u.pp_rank).toLocaleString('en-US')}</b>` : ''}</p></div></div>`; };
    return `<header class="sr-card-head sr-vs-head">${who(ua, 'is-a')}<span class="sr-vs-score"><span><b class="is-a">${wa}</b> : <b class="is-b">${wb}</b></span><small>${escHtml(t('sr_vs_lead'))}</small></span>${who(ub, 'is-b')}${srCardMode(pa, t('sr_title'))}</header>
        <div class="sr-card-body">
            <div class="sr-card-left">${skillRadarSvg([pa, pbA])}</div>
            <div class="sr-card-right"><ol class="sr-card-rows sr-vs-rows">${rows}</ol></div>
        </div>
        <footer class="sr-card-foot">${escHtml(pa.mina ? t('sr_mina_note', { k: pa.mina.keys, n: pa.mina.plays }) : t('sr_card_foot', { n: pa.plays }))}<span>Hanabi · osu.hanabirn.xyz</span></footer>`;
}

/* 練弱項 as a card (the bot's button): the skill, the player's score in it and five maps that train it. */
function srCardPracticeHtml(p, u, axis, items) {
    const ax = p.axes.find((a) => a[0] === axis);
    const list = (items || []).map((x, i) => `<li data-bid="${escHtml(x.id)}" data-sid="${escHtml(x.setId)}" style="--cover:url('https://assets.ppy.sh/beatmaps/${escHtml(x.setId)}/covers/card@2x.jpg')">
        <span class="sr-pr-n">${i + 1}</span>
        <span class="sr-pr-map"><b>${escHtml(x.title)}</b><small>[${escHtml(x.version)}] · ${Number(x.stars).toFixed(2)}★</small></span>
        <span class="sr-pr-v"><b>${Math.round(x.s * 100)}</b><small>${escHtml(t(`sr_${axis}`))}</small></span></li>`).join('');
    return `<header class="sr-card-head">${srCardHead(p, u, srCardMode(p, t('sr_practice')))}</header>
        <p class="sr-card-honor"><span class="sr-card-tier">${escHtml(t('sr_practice'))}</span>${escHtml(t(`sr_${axis}`))} · ${Math.round((ax ? ax[1] : 0) * 100)}<small class="sr-pr-help">${escHtml(t(`sr_h_${axis}`))}</small></p>
        ${list ? `<ol class="sr-pr-list">${list}</ol>` : `<p class="sr-card-wait">${escHtml(t('sr_practice_none'))}</p>`}
        <footer class="sr-card-foot">${escHtml(srPracticeHint(p))}<span>Hanabi · osu.hanabirn.xyz</span></footer>`;
}

/* ?skill=<name>&m=<0-3>: open the player in PP 查詢 at that mode with 詳細分析 open (the bot's link). */
async function openSkillFromUrl() {
    const q = new URLSearchParams(location.search);
    const who = (q.get('skill') || '').trim();
    if (!who || who.length > 32 || q.has('radarcard')) return;
    const mode = Math.min(3, Math.max(0, parseInt(q.get('m'), 10) || 0));
    history.replaceState(null, '', location.pathname);
    try {
        if (typeof switchTab === 'function') switchTab('lookup');
        const input = document.getElementById('visitor-lookup-input');
        if (!input) return;
        input.value = who;
        lookupVisitorProfile();
        for (let i = 0; i < 60 && !(typeof visitorLookupUserId !== 'undefined' && visitorLookupUserId); i++) await new Promise((r) => setTimeout(r, 500));
        if (mode) switchVisitorRecentMode(mode, document.querySelector(`#visitor-recent-mode-tabs .osu-mode-tab:nth-child(${mode + 1})`));
        for (let i = 0; i < 120 && !(skillRadarLast && skillRadarLast.mode === mode); i++) await new Promise((r) => setTimeout(r, 500));
        if (skillRadarLast) openSkillRadarDetail();
    } catch (e) { console.warn('skill link:', e); }
}
window.addEventListener('load', () => setTimeout(openSkillFromUrl, 400));

/* The card's title (style b, after Bathbot's /card, written anew): a tier from the mean of the skills
   (mania: MinaCalc overall / 35), how the player uses mods, and their strongest skills. */
const SR_TIERS = [[0.2, 1], [0.35, 2], [0.5, 3], [0.6, 4], [0.7, 5], [0.8, 6], [0.9, 7], [9, 8]];
const SR_TIER_COLORS = ['', '#8fa3b8', '#6cc6a0', '#5fb3ff', '#9a7dff', '#ff7ac0', '#ff9a5c', '#ffcf4d', '#ff5c7a'];
const srCap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
function srTitle(p) {
    const lvl = p.mina ? p.mina.overall / 35 : p.axes.reduce((t, a) => t + a[1], 0) / p.axes.length;
    const tier = SR_TIERS.find(([x]) => lvl < x)[1];
    const ms = p.modShare || {};
    const style = (ms.NM || 0) >= 0.7 ? 'nm' : (ms.DT || 0) >= 0.5 ? 'dt' : (ms.HR || 0) >= 0.5 ? 'hr' : (ms.HD || 0) >= 0.5 ? 'hd' : (ms.NM || 0) < 0.1 ? 'mods' : 'mix';
    const top = [...p.axes].sort((a, b) => b[1] - a[1]);
    const skills = top[1] && top[0][1] - top[1][1] < 0.06 ? [top[0][0], top[1][0]] : [top[0][0]];
    return { tier, color: SR_TIER_COLORS[tier], text: srCap(t('sr_title_fmt', { style: t(`sr_style_${style}`), skill: skills.map((k) => t(`sr_${k}`)).join('・') })) };
}
/* Global rank tiers, coloured like osu!'s own tier badges (our own gradients): top 100 lustrous ... iron. */
const SR_RANK_TIERS = [[100, 'lustrous'], [1000, 'radiant'], [5000, 'rhodium'], [20000, 'platinum'], [50000, 'gold'], [150000, 'silver'], [500000, 'bronze'], [Infinity, 'iron']];
function srCardHtml(p, u, style) {
    const { strong, weak } = srStrengths(p);
    const names = (ks) => ks.map((k) => escHtml(t(`sr_${k}`))).join(' · ');
    const rows = p.axes.map(([k, v, text, , d]) => `<li>
        <span class="sr-card-name">${escHtml(t(`sr_${k}`))}</span>
        <span class="sr-card-bar"><em style="width:${(v * 100).toFixed(1)}%"></em>${d ? `<u style="left:${(d.ceil * 100).toFixed(1)}%"></u>` : ''}</span>
        <b>${Math.round(v * 100)}</b>
        <small>${d ? `${escHtml(t('sr_ceil'))} ${Math.round(d.ceil * 100)}` : ''}</small>
        <span class="sr-card-raw">${escHtml(srText(text))}${d && d.n < SR_FEW ? ` · ${escHtml(t('sr_few'))}` : ''}</span>
    </li>`).join('');
    const mods = Object.entries(p.modShare || {}).sort((a, b) => b[1] - a[1]).slice(0, 5)
        .map(([k, v]) => `<span><b>${escHtml(k === 'NM' ? t('sr_nm') : k)}</b> ${Math.round(v * 100)}%</span>`).join('');
    return `<header class="sr-card-head">${srCardHead(p, u, srCardMode(p, t('sr_title')))}</header>${style === 'b' ? (() => { const ti = srTitle(p); return `<p class="sr-card-honor"><span class="sr-card-tier">${escHtml(t(`sr_tier_${ti.tier}`))}</span>${escHtml(ti.text)}</p>`; })() : ''}
        <div class="sr-card-body">
            <div class="sr-card-left">${skillRadarSvg([p])}
                <p class="sr-card-sum">${strong.length ? `<span class="is-strong">${escHtml(t('sr_strong'))} <b>${names(strong)}</b></span>` : ''}${weak.length ? `<span class="is-weak">${escHtml(t('sr_weak'))} <b>${names(weak)}</b></span>` : ''}</p>
            </div>
            <div class="sr-card-right">
                ${p.mina ? `<p class="sr-card-mina">${escHtml(t('sr_overall'))} <b>${p.mina.overall.toFixed(2)}</b></p>` : ''}
                <ol class="sr-card-rows">${rows}</ol>
                <p class="sr-card-mods"><span>${escHtml(t('sr_mods'))}</span>${mods}</p>
            </div>
        </div>
        <footer class="sr-card-foot">${escHtml(p.mina ? t('sr_mina_note', { k: p.mina.keys, n: p.mina.plays }) : t('sr_card_foot', { n: p.plays }))}<span>Hanabi · osu.hanabirn.xyz</span></footer>`;
}
window.addEventListener('load', () => setTimeout(openRadarCardFromUrl, 0));
