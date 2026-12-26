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
   curve run past the data). Fewer than 5 near players' worth: the absolute scale (ax.norm).
   863 players measured 2026-12-26 (rankings, country rankings, random accounts, the event's sign-ups; top 100
   plays, scripts/radar-cal-job.mjs, tables by _event-test/sample-all.cjs): osu! 169, taiko 144, catch 151,
   mania 4K 266 and 7K 74 with at least 20 plays of that key count. Other key counts: the absolute scale.
   雙人對比 keeps the absolute scale, so two players of different levels can be told apart (scale 'abs'). */
const SR_PEER_SAMPLE = {"0":{"k":["jump","slider","burst","stamina","read","precision","acc"],"p":[[3.118,1.29,2.86,1.76,0.323,0.619,4.02,0.339],[3.643,1.81,1.77,2.53,0.864,2.22,4.26,0.688],[3.987,3.06,1.47,2.85,1.18,1.62,4.26,0.807],[3.978,2.75,1.39,3.07,1.18,2.31,4.7,0.85],[3.96,2.57,1.35,3.22,1.6,2.45,4.2,0.787],[3.951,2.67,2.15,2.8,0.806,1.73,4.27,0.813],[3.832,2.2,1.76,2.61,0.867,1.08,4.95,0.834],[3.366,1.71,1.49,1.88,0.605,0.939,4.55,0.652],[3.483,2.32,1.56,2.09,0.607,1.04,4.07,0.429],[3.872,2.25,1.71,2.51,0.831,2.38,4.22,0.8],[4.065,3.42,1.61,3.14,2.12,1.57,5.03,0.861],[3.662,1.91,1.58,2.37,0.839,2.18,4,0.705],[3.386,1.68,1.8,1.57,0.316,1.57,4.8,0.617],[3.968,2.87,1.81,2.77,1.26,1.34,5.19,0.85],[4.054,2.84,2.14,2.96,1.57,2.65,4.88,0.821],[3.964,2.75,1.79,2.24,0.748,2.1,4.61,0.873],[3.915,2.91,1.63,2.55,1.03,1.42,4.21,0.803],[3.636,2.33,1.1,1.99,0.49,0.901,3.97,0.757],[2.066,2.39,2.99,1.35,0.373,0.888,4.02,0.0471],[3.989,3.09,1.85,2.99,1.48,1.67,4.03,0.732],[3.269,1.44,2.56,1.77,0.422,1.87,3.98,0.631],[2.837,0.728,2.88,0.861,0.141,0.543,4.14,0.565],[3.619,2.1,1.4,2.17,0.607,1.49,3.98,0.656],[3.664,2.36,1.3,2.11,0.512,0.895,4.22,0.723],[3.964,2.8,1.22,3,1.4,2.27,4.42,0.81],[3.37,2.27,1.58,1.8,0.439,0.865,4.05,0.326],[3.685,2.37,1.25,2.09,0.625,0.981,4.07,0.769],[3.904,3,1.7,2.38,0.864,1.63,4.07,0.764],[4.09,3.28,1.31,3.07,1.87,1.56,4.51,0.857],[3.853,2.66,1.81,2.35,0.985,1.33,4.29,0.751],[1.472,0.848,2.43,0.785,0.101,0.718,5.08,0],[1.799,0.366,1.7,0.754,0.138,0.655,4.25,0.134],[1.934,0.304,2.72,0.671,0.0968,0.547,null,0.139],[1.945,0.768,2.47,0.887,0.149,0.632,4.65,0.0524],[2.215,0.589,2.7,1.13,0.259,0.722,4.04,0.0233],[2.021,0.744,1.93,0.687,0.0941,0.647,4.55,0.118],[2.39,0.533,3,1.37,0.243,0.517,3.96,0.0118],[2.353,0.694,2.75,0.926,0.151,0.614,4.32,0.11],[2.511,0.519,3.04,1.04,0.163,0.594,3.97,0.156],[2.62,0.711,2.89,1.16,0.228,0.867,3.89,0.402],[2.729,0.676,2.94,0.934,0.169,0.539,4.33,0.451],[2.798,1.14,2.84,1.51,0.254,0.612,4.14,0.141],[2.856,0.829,3.56,1.27,0.241,0.56,4.1,0.423],[2.986,2.26,1.8,1.62,0.258,0.638,4.11,0.145],[3.13,1.44,2.13,1.67,0.337,1.33,4.05,0.407],[3.169,1.57,2.26,1.95,0.446,0.787,4.25,0.0951],[3.194,0.998,3.08,1.53,0.311,0.674,4.02,0.445],[3.29,1.7,2.19,1.66,0.253,0.744,4.13,0.566],[3.404,2.41,1.67,2.17,0.581,0.992,4.02,0.263],[3.42,1.9,1.62,1.73,0.319,0.817,4.03,0.54],[4.05,3.08,1.49,3.19,1.26,2.27,4.14,0.833],[4.064,3.41,0.99,3.32,2.36,1.26,4.79,0.84],[4.072,3.19,1.17,3.69,2.13,1.59,4.26,0.826],[4.075,3.35,1.74,2.62,1.11,2.3,4.21,0.845],[4.077,3.21,1.41,3.35,1.93,2.32,5.09,0.854],[4.082,3.05,1.92,2.98,0.807,2.43,4.11,0.874],[4.09,3.3,0.827,3.58,2.36,2.58,4.68,0.854],[4.109,3.21,1.42,3.46,1.88,2.06,4.46,0.819],[4.113,3.41,1.04,3.62,2.49,2.32,4.77,0.843],[4.117,2.95,2.34,2.58,0.638,2.65,4.07,0.877],[4.135,3.17,1.42,3.85,2.07,2.24,4.09,0.834],[4.135,3.3,1.34,3.89,2.31,1.68,4.71,0.819],[4.144,3.75,1.3,3.34,2.28,2.57,5.33,0.869],[4.148,3.14,1.49,3.9,2.49,1.51,4.48,0.795],[4.151,2.59,1.94,5.05,2.53,1.83,3.94,0.629],[4.158,3.59,1.86,3.03,1.35,2.31,4.74,0.816],[4.149,3.56,0.868,3.58,2.54,1.49,5.01,0.863],[4.169,3.04,1.28,4.52,2.25,2.49,3.97,0.813],[4.173,3.24,3.17,3.11,1.05,3,4.33,0.698],[4.218,3.67,1.89,3.66,2.44,2.44,4.82,0.849],[4.219,3.21,2.4,4.63,2.34,2.85,3.97,0.608],[4.228,3.41,2.62,2.79,0.748,2.72,4.06,0.818],[4.254,3.11,1.45,4.75,2.53,1.97,4.22,0.854],[4.262,3.36,1.71,4.87,2.64,2.35,4.03,0.76],[4.292,3.75,2.34,3.55,1.21,3.25,4.04,0.809],[4.295,3.78,1.49,4.04,2.43,2.71,4.67,0.891],[4.298,3.44,1.52,4.59,2.43,2.51,4.31,0.86],[4.314,4.51,0.948,3.74,2.78,1.86,5.47,0.884],[4.318,3.78,2.45,2.88,1.12,4.17,5.1,0.727],[4.324,3.05,1.87,5.09,2.74,2.54,3.98,0.869],[4.336,3.88,1.92,4.38,2.43,3.11,4.23,0.864],[4.382,3.78,1.25,5.43,3.04,2.65,4.16,0.8],[4.385,4.12,1.02,5.23,3.31,3.33,4.1,0.783],[4.415,4.14,1.69,5.03,2.43,3.62,4.07,0.804],[4.48,3.73,2.79,5.38,2.95,3.44,4.26,0.786],[3.87,2.76,1.54,2.76,1.19,2.42,4.26,0.737],[2.381,0.807,3.25,0.859,0.136,0.709,4.08,0.331],[2.494,0.867,2.54,1.15,0.169,0.793,4.33,0.15],[2.932,1.67,2.67,2.01,0.524,0.906,4.04,0.185],[3.215,1.54,1.82,1.59,0.24,0.78,4.14,0.482],[3.978,3.04,1.45,3.11,1.43,1.51,4.26,0.773],[4.028,2.89,1.2,3.26,1.93,1.82,4.5,0.833],[4.069,3.42,1.5,2.35,0.841,1.76,4.68,0.863],[4.088,3.31,1.13,3.34,2.05,2.2,4.77,0.839],[4.125,3.65,1.69,3,0.844,2.76,4.29,0.757],[4.132,3.44,1.47,3.69,2.23,2.3,4.34,0.827],[4.159,3.47,1.42,3.67,2.3,1.9,4.43,0.82],[4.161,3.41,1.26,3.23,2.19,2.72,5.07,0.858],[4.189,4.21,0.846,3.41,2.49,1.6,5.44,0.849],[4.241,4.4,0.508,3.5,2.6,2.66,5.56,0.868],[4.312,3.58,3.12,2.74,0.821,3.39,4.42,0.864],[3.264,2.26,1.7,1.99,0.45,0.968,4.11,0.161],[3.386,2.04,2.05,1.64,0.36,0.988,4.02,0.358],[4.041,2.87,2.11,2.28,0.573,2.22,3.89,0.873],[4.06,3.25,2.08,3.15,1.27,2.57,4.19,0.774],[4.102,3.57,0.696,3.26,2.24,2.55,5.09,0.867],[4.11,3.5,0.77,3.31,2.24,2.42,5.08,0.866],[4.198,3.24,1.21,4.37,2.12,2.72,4,0.829],[4.214,4.31,1.22,3.44,2.37,1.86,5.81,0.805],[4.262,3.54,1.25,4.57,2.87,1.88,4.3,0.845],[4.283,3.43,3.05,3.19,1.35,3.08,4.67,0.861],[4.36,3.62,2.98,2.88,0.889,3.53,4.33,0.852],[4.503,4.46,2.67,3.58,1.63,4.12,4.5,0.879],[3.697,2.89,1.17,2.08,0.504,0.963,4.39,0.739],[3.762,2.34,1.4,2.53,0.741,2.09,4.03,0.769],[4.055,2.86,1.77,3.62,1.97,2.24,4.34,0.851],[1.856,0.315,2.73,0.771,0.146,0.654,null,0.245],[1.857,0.801,2.08,0.877,0.327,0.588,4.07,0.121],[1.813,0.512,1.74,0.873,0.231,0.641,3.97,0.0346],[1.909,0.0556,2.44,0.615,0.0926,0.405,null,0.429],[2.075,null,2.56,0.66,0.0811,0.452,4.55,0.071],[2.055,0.352,2.17,0.763,0.134,0.516,3.87,0.0887],[2.297,0.483,2.58,1.15,0.22,0.675,3.93,0.0547],[2.265,0.689,2.43,0.932,0.148,0.631,4.61,0.0705],[2.172,0.638,2.39,0.977,0.179,0.681,3.91,0.0274],[2.337,0.648,3.35,1.59,0.308,0.68,3.97,0.248],[2.449,0.578,3.02,0.984,0.175,0.684,4.21,0.247],[2.513,1.12,2.53,1.04,0.199,0.594,4.05,0.403],[2.471,0.823,2.92,0.978,0.154,0.514,4.17,0.0957],[2.453,0.763,2.85,0.933,0.166,0.872,3.98,0.199],[2.395,0.38,2.32,1.04,0.182,0.8,4.19,0.285],[2.365,2.01,3.86,1.66,0.332,0.839,4.1,0.0975],[2.366,0.913,2.77,1.27,0.195,0.591,4.11,0.069],[2.606,0.987,2.58,1.15,0.204,0.648,3.94,0.0563],[2.606,0.738,2.84,1.31,0.25,0.533,4.02,0.135],[2.72,1.42,2.76,1.27,0.336,0.588,4.06,0.0807],[2.135,0.546,7.41,0.848,0.156,0.706,4.15,0.0442],[2.266,0.706,2.32,1.09,0.218,0.644,4.48,0.00948],[2.435,0.711,2.7,0.924,0.158,0.601,4.31,0.368],[2.37,0.924,2.09,0.96,0.192,0.805,4.32,0.174],[2.559,0.879,2.75,1.43,0.263,0.655,4.16,0.0172],[2.611,1.01,2.63,1.12,0.186,0.928,4.35,0.371],[2.587,1.09,2.38,0.951,0.14,0.591,4.72,0.114],[2.656,1.03,3.91,0.932,0.12,1.06,4.26,0.352],[2.637,1.08,2.84,1.18,0.207,0.565,3.91,0.0657],[2.725,1.02,3.01,1.23,0.203,0.544,4.04,0.291],[2.737,1.08,2.65,1.42,0.311,0.601,4.4,0.0849],[2.675,1.05,2.8,1.25,0.21,0.548,4.24,0.132],[2.783,0.706,2.75,1.29,0.252,0.611,3.91,0.128],[2.619,0.513,3.09,1.42,0.249,0.501,4.25,0.0681],[2.501,0.862,2.85,1.37,0.358,0.654,4.12,0.0364],[2.669,1.06,2.8,1.21,0.222,0.601,4.39,0.357],[2.534,1.43,2.52,0.996,0.168,0.643,4.16,0.296],[2.724,1.21,2.4,1.18,0.226,0.702,4.13,0.237],[2.66,1.04,3.26,1.41,0.256,0.52,4.72,0.0585],[3.196,1.6,2.86,1.77,0.303,0.707,4.04,0.51],[3.25,1.82,2.38,1.58,0.271,0.973,4.29,0.408],[3.274,1.55,2.3,1.56,0.271,0.723,4.29,0.583],[3.246,1.97,1.95,1.71,0.361,0.784,4.14,0.42],[3.247,1.73,2.67,1.77,0.495,0.796,4.26,0.353],[3.24,1.46,2.19,1.39,0.262,0.87,5.45,0.498],[1.906,0.544,2.33,1.22,0.256,0.679,4.96,0],[2.234,1.23,2.82,1.36,0.459,0.744,4.06,0.0442],[2.153,0.654,2.49,0.93,0.174,0.704,4.36,0.0072],[2.142,0.116,2,0.793,0.139,0.712,null,0.479],[2.097,0.61,2.58,0.972,0.154,0.555,3.99,0.0544],[2.412,1.21,2.61,1.03,0.174,0.637,4.24,0.105],[2.088,1.74,3.08,1.46,0.398,0.8,4,0.047],[1.934,0.898,1.79,0.783,0.12,0.512,null,0.258]]},"1":{"k":["stamina","colour","rhythm","read","acc","length"],"p":[[4.117,4.18,1.91,1.49,0.723,0.751,0.467],[3.735,2.72,1.19,1.04,0.47,0.666,0.392],[3.822,3.18,1.34,1.12,0.696,0.667,0.257],[4.133,3.57,1.73,1.35,1.41,0.89,0.533],[3.793,2.95,1.27,1.2,0.341,0.638,0.217],[2.465,0.966,0.496,0.0998,0.0002,0.333,0.0882],[3.858,2.99,1.29,1.09,0.608,0.739,0.369],[4.26,4.67,2.15,1.73,0.809,0.847,0.661],[2.741,1.67,0.773,0.448,0.0005,0.0908,0.125],[3.98,3.13,1.48,1.07,1.4,0.834,0.326],[3.542,2.36,1.07,0.857,0.0187,0.533,0.198],[3.736,2.47,1.15,0.895,0.75,0.678,0.253],[3.68,2.72,1.16,0.998,0.779,0.59,0.234],[4.112,3.71,1.68,1.68,1.81,0.619,0.477],[2.991,1.13,0.495,0.179,0.0187,0.418,0.0633],[3.177,1.55,0.725,0.329,0.244,0.447,0.0746],[3.253,1.69,0.785,0.387,null,0.432,0.118],[3.269,1.48,0.705,0.387,0.0002,0.521,0.21],[3.262,1.69,0.808,0.409,0.0311,0.502,0.128],[3.287,1.76,0.861,0.454,0.0187,0.484,0.166],[3.296,1.39,0.704,0.218,null,0.673,0.187],[3.325,1.72,0.775,0.39,0.202,0.593,0.192],[3.362,1.56,0.662,0.227,0.0357,0.697,0.0818],[3.409,1.92,0.848,0.42,0.362,0.604,0.182],[3.429,2.09,0.967,0.665,0.14,0.501,0.216],[3.466,1.94,0.885,0.495,1.38,0.614,0.199],[3.483,2.29,0.999,0.81,0.144,0.38,0.158],[3.51,2.02,0.935,0.634,0.343,0.637,0.139],[3.533,2.11,0.975,0.551,0.244,0.662,0.229],[3.542,2.42,1.11,0.988,0.115,0.429,0.356],[3.588,2.19,0.999,0.836,0.00116,0.577,0.173],[3.587,2.26,1.1,0.758,0.00621,0.653,0.267],[3.618,2.69,1.17,1.04,0.107,0.428,0.243],[3.648,2.54,1.13,1.01,0.245,0.581,0.346],[3.657,2.8,1.27,1.13,0.164,0.431,0.312],[3.686,2.66,1.12,0.902,0.186,0.639,0.248],[3.72,2.88,1.39,0.911,0.0532,0.637,0.2],[3.739,3.04,1.28,1.07,0.258,0.562,0.272],[3.748,2.92,1.31,1.21,0.363,0.594,0.323],[3.763,2.54,1.17,0.863,0.566,0.745,0.34],[3.777,3.22,1.5,1.23,0.346,0.508,0.322],[3.781,3.08,1.36,1.18,0.35,0.559,0.225],[3.785,3.06,1.25,1.17,0.112,0.637,0.328],[3.844,2.78,1.18,0.957,0.694,0.758,0.325],[3.851,3.35,1.4,1.31,0.121,0.602,0.49],[3.893,3.54,1.48,1.36,0.172,0.62,0.657],[3.897,3.22,1.29,1.32,0.796,0.76,0.423],[3.905,3.49,1.57,1.27,0.29,0.696,0.268],[3.914,2.88,1.29,1.03,1.79,0.312,0.224],[3.927,3.61,1.68,1.26,0.0777,0.627,0.591],[3.939,3.65,1.63,1.27,0.529,0.624,0.395],[3.967,3.71,1.63,1.68,0.242,0.633,0.551],[3.974,3.7,1.6,1.61,0.434,0.704,0.45],[3.975,3.67,1.71,1.46,0.501,0.726,0.391],[3.986,3.59,1.83,1.2,0.0716,0.734,0.649],[4.009,3.47,1.46,1.42,1.06,0.826,0.55],[4.014,3.78,1.7,1.36,0.803,0.752,0.371],[4.031,4.03,1.78,1.29,0.549,0.739,0.364],[4.031,3.67,1.62,1.69,0.547,0.763,0.725],[4.055,3.66,1.78,1.4,1.25,0.807,0.689],[4.065,3.96,1.79,1.81,0.363,0.736,0.502],[4.068,4.03,1.97,1.22,1.17,0.782,0.51],[4.076,4.2,1.92,1.27,0.609,0.775,0.333],[4.091,4.27,1.93,1.67,0.504,0.63,0.539],[4.102,3.81,1.68,1.49,1.18,0.85,0.676],[4.108,3.87,1.83,1.92,0.475,0.804,0.686],[4.117,4.28,1.7,1.71,0.882,0.625,0.221],[4.12,3.14,1.52,0.992,1.83,0.877,0.629],[4.123,4.07,1.94,1.63,0.46,0.802,0.786],[4.154,4.13,1.91,1.96,0.634,0.758,0.52],[4.166,3.92,1.85,1.67,1.64,0.678,0.496],[4.186,4.25,1.98,1.55,0.681,0.844,0.739],[4.189,4.43,2.15,1.59,0.624,0.8,0.608],[4.203,4.43,1.91,1.7,0.939,0.852,0.665],[4.213,4.41,2.03,1.67,0.832,0.852,0.605],[4.218,4.28,1.83,1.59,0.928,0.922,0.599],[4.248,4.5,2.2,1.49,1.14,0.88,0.694],[4.255,4.62,2.13,2.07,0.785,0.793,0.591],[4.27,4.78,2.29,1.39,0.768,0.874,0.684],[4.29,4.79,2.12,1.56,1.01,0.891,0.593],[4.299,4.71,2.06,1.83,1.45,0.798,0.565],[4.308,4.5,2.02,1.69,2.07,0.812,0.521],[4.328,4.49,1.97,2.56,1.02,0.878,0.647],[3.367,2.19,0.992,0.629,0.003,0.357,0.117],[3.575,2.53,1.13,1,0.22,0.472,0.193],[3.67,3.57,1.37,1.33,0.656,0.621,0.238],[3.69,2.71,1.18,0.962,0.0548,0.627,0.217],[3.706,2.92,1.27,1.11,0.0708,0.55,0.22],[3.726,2.85,1.22,1.03,0.48,0.586,0.307],[3.787,3.17,1.42,1.22,0.0956,0.458,0.327],[3.796,3.2,1.39,1.01,0.0496,0.659,0.235],[3.802,3.13,1.33,1.15,0.732,0.618,0.487],[3.852,3.28,1.37,1.18,0.0997,0.696,0.484],[3.881,3.41,1.34,1.28,0.582,0.672,0.489],[3.886,3.14,1.29,1.23,1.11,0.725,0.337],[3.923,3.54,1.51,1.23,0.0847,0.718,0.547],[3.926,3.62,1.63,1.28,0.199,0.692,0.409],[3.951,3.72,1.48,1.41,0.523,0.701,0.38],[3.958,3.7,1.75,1.34,0.857,0.69,0.343],[3.981,3.37,1.47,1.31,1.29,0.784,0.445],[3.992,4.01,1.63,1.5,0.601,0.621,0.24],[3.997,2.99,1.24,1.2,1.28,0.855,0.595],[4.019,3.78,1.75,1.35,0.217,0.81,0.498],[4.036,3.75,1.68,1.63,0.655,0.791,0.615],[4.05,3.73,1.61,1.38,1.17,0.857,0.585],[4.07,3.98,1.77,1.31,1.21,0.767,0.334],[3.809,3.09,1.35,1.1,0.0439,0.701,0.383],[3.817,3.64,1.51,1.11,0.953,0.461,0.0815],[3.832,2.97,1.27,1.19,0.243,0.737,0.257],[3.842,3.36,1.5,1.06,0.248,0.643,0.338],[3.856,3.48,1.47,1.28,0.301,0.557,0.575],[3.868,3.23,1.4,1.19,0.162,0.727,0.419],[3.884,3.32,1.41,1.34,0.56,0.695,0.594],[3.933,3.5,1.57,1.43,0.261,0.69,0.541],[3.945,3.56,1.58,1.41,0.416,0.688,0.416],[3.946,3.74,1.63,1.31,0.502,0.701,0.29],[4.041,3.98,1.91,1.22,0.454,0.775,0.507],[4.132,4.16,1.91,1.66,0.858,0.751,0.668],[3.845,3.44,1.43,1.27,0.0473,0.678,0.45],[3.877,3.44,1.49,1.34,0.327,0.632,0.273],[1.816,1.48,0.588,0.26,null,0,0.0505],[1.91,0.927,0.431,0.0799,null,0.165,0.214],[2.262,1.3,0.63,0.302,0.0004,0.0751,0.192],[2.167,0.657,0.292,0.0677,null,0.117,0.0838],[2.232,0.855,0.43,0.111,null,0.166,0.175],[2.206,0.894,0.436,0.148,null,0.0378,0.162],[2.254,1.53,0.67,0.45,null,0.0193,0.207],[2.16,0.795,0.318,0.145,0.138,0.0661,0.0874],[2.941,1.06,0.472,0.291,0.529,0.333,0.13],[2.963,0.91,0.385,0.105,0.186,0.449,0.0396],[2.891,0.929,0.465,0.108,0.000142,0.438,0.121],[2.941,1.08,0.48,0.21,0.0015,0.351,0.131],[2.943,0.915,0.469,0.122,null,0.465,0.163],[2.963,1.66,0.77,0.432,null,0.157,0.122],[2.951,1.23,0.607,0.216,null,0.299,0.123],[2.902,1.56,0.753,0.345,0.0388,0.119,0.151],[2.922,0.907,0.417,0.11,0.124,0.447,0.161],[2.943,1.48,0.721,0.355,null,0.244,0.139],[1.803,0.858,0.356,0.0831,null,0.0523,0.101],[2.208,0.883,0.455,0.126,null,0.0705,0.1],[1.909,0.827,0.473,0.0857,null,0.21,0.0353],[1.918,0.942,0.468,0.15,null,0.206,0.192],[1.624,0.795,0.403,0.0699,0.0001,0.0164,0.0658],[1.901,0.937,0.468,0.185,null,0.178,0.14]]},"2":{"k":["move","hyper","dash","pace","precision","read","acc","length"],"p":[[4.162,7.39,0.357,0.167,6.94,4.22,0.794,0.985,0.561],[3.698,5.01,0.299,0.183,5.4,4.07,0.652,0.825,0.107],[2.891,2.11,0.0804,0.145,2.82,3.2,0.271,0.832,0.0998],[3.971,6.07,0.345,0.203,6.16,4.39,0.725,0.937,0.241],[3.571,4.35,0.272,0.217,4.44,4.07,0.535,0.793,0.0488],[3.502,4.27,0.245,0.167,5.09,4.02,0.594,0.705,0.0573],[2.993,2.82,0.162,0.157,3.5,3.59,0.431,0.475,0.0676],[3.279,3.16,0.128,0.161,4,3.56,0.359,0.887,0.115],[3.76,5.35,0.314,0.149,5.83,4.08,0.667,0.833,0.219],[3.302,3.91,0.153,0.147,3.6,3.98,0.676,0.696,0.144],[3.553,4.25,0.277,0.202,4.93,3.99,0.592,0.818,0.0277],[2.968,2.33,0.0242,0.238,3.02,3.75,0.317,0.828,0.0423],[2.902,2.15,0.101,0.148,3.01,3.34,0.362,0.626,0.0462],[2.903,1.95,0.00322,0.0133,2.51,3.82,0.259,0.943,0.22],[3.068,2.74,0.12,0.158,3.59,3.49,0.334,0.675,0.0266],[3.131,2.8,0.101,0.187,3.34,4.05,0.411,0.762,0.0353],[3.142,2.76,0.0975,0.178,3.35,4.04,0.438,0.744,0.0106],[3.294,3.28,0.151,0.186,4.21,3.92,0.466,0.627,0.0641],[3.231,2.93,0.098,0.153,4.38,3.28,0.491,0.869,0.0196],[3.237,3.11,0.0996,0.192,3.73,3.57,0.373,0.86,0.0744],[3.248,2.82,0.00297,0.0689,2.81,3.98,0.447,0.982,0.385],[3.312,3.18,0.112,0.165,4.04,3.62,0.361,0.935,0.119],[3.303,3.31,0.014,0.104,2.89,4.04,0.522,0.917,0.261],[3.375,4.06,0.191,0.16,4.55,4.08,0.571,0.707,0.13],[3.369,3.07,0.0599,0.206,3.3,3,0.25,0.77,0.0752],[3.367,3.55,0.148,0.223,3.75,3.89,0.472,0.836,0.036],[3.405,3.97,0.0673,0.206,3.9,3.56,0.249,0.773,0.051],[3.403,3.41,0.124,0.177,3.96,3.97,0.454,0.954,0.127],[3.428,3.85,0.0584,0.226,3.59,3.72,0.362,0.783,0.0259],[3.446,3.75,0.185,0.182,4.56,3.91,0.535,0.774,0.0503],[3.483,3.88,0.153,0.167,4.41,3.96,0.577,0.872,0.112],[3.489,3.95,0.184,0.167,4.55,3.98,0.546,0.843,0.0816],[3.5,4.02,0.212,0.187,4.72,3.97,0.599,0.844,0.045],[3.532,4.07,0.192,0.171,4.63,3.88,0.577,0.894,0.114],[3.542,4.03,0.192,0.16,4.57,4.04,0.734,0.804,0.0831],[3.54,3.67,0.133,0.16,3.67,4.06,0.69,1,0.223],[3.551,3.78,0.152,0.241,3.79,3.89,0.349,0.867,0.0092],[3.565,4.11,0.2,0.193,4.71,3.94,0.556,0.944,0.105],[3.59,4.34,0.243,0.165,4.69,4.07,0.657,0.838,0.104],[3.595,4.26,0.194,0.185,4.93,3.87,0.604,0.909,0.184],[3.598,4.45,0.248,0.177,4.88,4.04,0.607,0.834,0.0942],[3.63,3.26,0.258,0.135,3.72,3.76,0.561,0.953,0.156],[3.606,4.36,0.305,0.21,4.55,4.18,0.555,0.879,0.0494],[3.618,4.45,0.0372,0.227,3.86,null,0.0314,0.887,0.0264],[3.641,4.64,0.247,0.148,5.04,3.98,0.629,0.862,0.167],[3.653,4.59,0.271,0.181,4.98,4.11,0.609,0.888,0.0889],[3.663,4.59,0.242,0.157,5.01,3.99,0.619,0.906,0.16],[3.677,4.71,0.26,0.17,5.17,3.98,0.619,0.879,0.126],[3.697,4.86,0.0352,0.248,4.29,null,0.0858,0.88,0.0514],[3.734,5.07,0.273,0.133,5.45,3.95,0.651,0.851,0.185],[3.751,5.01,0.257,0.152,5.13,4.05,0.723,0.905,0.147],[3.76,5.37,0.291,0.164,5.67,4.42,0.805,0.818,0.203],[3.806,5.53,0.333,0.145,5.84,4.11,0.68,0.88,0.148],[3.822,5.45,0.253,0.124,5.27,4.06,0.686,0.911,0.374],[3.825,5.51,0.289,0.14,5.74,4.15,0.703,0.896,0.191],[3.832,5.51,0.298,0.137,5.69,4.09,0.693,0.921,0.16],[3.837,5.58,0.336,0.137,5.88,4.11,0.682,0.866,0.148],[3.843,5.74,0.349,0.143,6.1,4.16,0.711,0.832,0.126],[3.869,5.46,0.28,0.133,5.4,4.1,0.83,0.885,0.275],[3.876,5.99,0.365,0.138,6.42,4.56,0.78,0.807,0.142],[3.882,5.88,0.352,0.166,5.98,4.21,0.704,0.895,0.214],[3.894,5.82,0.314,0.139,6.01,4.13,0.709,0.889,0.261],[3.897,5.76,0.287,0.184,6.25,4.91,0.902,0.906,0.133],[3.902,5.96,0.321,0.129,6.14,4.18,0.719,0.922,0.237],[3.917,5.86,0.328,0.133,6.2,4.18,0.818,0.927,0.204],[3.918,5.92,0.279,0.111,5.87,4.18,0.717,0.948,0.383],[3.932,6.08,0.308,0.117,6.34,4.15,0.731,0.935,0.304],[3.938,5.94,0.339,0.145,6.06,4.3,0.73,0.938,0.147],[3.945,5.95,0.33,0.136,6.23,4.17,0.716,0.945,0.21],[3.954,5.9,0.304,0.119,6.02,4.13,0.712,0.99,0.552],[3.956,6.02,0.311,0.11,6.17,4.16,0.755,0.95,0.388],[3.959,6.14,0.313,0.119,6.42,4.32,0.757,0.94,0.317],[3.969,6.11,0.251,0.184,7.31,4.29,0.917,0.916,0.18],[3.98,5.73,0.303,0.145,6,4.12,0.851,0.999,0.29],[3.987,6.42,0.37,0.109,6.63,4.28,0.755,0.957,0.263],[3.996,6.39,0.322,0.107,6.26,4.17,0.733,0.961,0.318],[4.008,6.59,0.36,0.104,6.77,4.23,0.76,0.937,0.278],[4.023,6.79,0.395,0.126,6.94,4.23,0.749,0.939,0.281],[4.029,6.47,0.324,0.11,6.43,4.23,0.782,0.979,0.455],[4.049,6.78,0.341,0.108,6.64,4.38,0.752,0.98,0.522],[4.074,6.67,0.318,0.107,6.47,4.18,0.761,0.97,0.492],[4.087,6.75,0.317,0.115,6.53,4.45,0.88,0.964,0.392],[4.097,6.87,0.319,0.144,6.8,4.65,0.85,0.955,0.318],[4.111,6.98,0.326,0.113,6.81,4.54,0.795,0.973,0.475],[4.121,6.91,0.315,0.102,6.72,4.16,0.867,0.968,0.462],[4.126,7.44,0.379,0.131,7.31,5.27,0.857,0.949,0.259],[4.145,7.32,0.363,0.0903,7.17,4.3,0.909,0.959,0.399],[4.163,7.21,0.367,0.0853,6.97,4.3,0.915,0.984,0.519],[4.167,7.73,0.363,0.139,8.19,4.46,0.907,0.907,0.219],[4.203,7.68,0.373,0.0743,7.46,4.31,0.81,0.975,0.504],[4.214,7.72,0.346,0.0857,7.3,4.47,0.812,0.987,0.586],[4.226,7.87,0.345,0.0968,7.53,4.95,0.836,0.971,0.6],[4.24,7.96,0.38,0.118,7.84,4.86,0.872,0.97,0.412],[4.253,8.09,0.382,0.085,7.52,4.46,0.823,0.984,0.546],[4.26,8.24,0.384,0.111,8.47,4.69,0.949,0.933,0.359],[4.277,8.36,0.38,0.119,8.22,4.39,0.906,0.958,0.483],[4.29,8.41,0.379,0.119,7.9,4.73,0.852,0.985,0.576],[4.3,8.39,0.373,0.12,7.84,4.83,0.846,0.987,0.615],[4.305,8.08,0.377,0.155,7.51,4.48,0.953,0.989,0.54],[4.326,8.63,0.385,0.109,7.86,4.72,0.855,0.985,0.638],[4.339,8.88,0.416,0.14,8.6,5.06,0.898,0.982,0.436],[4.353,8.72,0.375,0.125,8.07,5.06,0.853,0.989,0.684],[4.391,8.9,0.385,0.142,8.22,5.16,1,0.991,0.654],[3.466,4.37,0.138,0.238,3.62,3.81,0.487,0.744,0.0226],[3.581,4.19,0.221,0.171,4.82,4,0.586,0.943,0.114],[3.627,4.6,0.253,0.141,5.12,3.91,0.608,0.848,0.119],[3.679,5.39,0.0336,0.241,4.59,null,0.0422,0.859,0.00823],[3.776,4.96,0.268,0.157,5,4.1,0.765,0.912,0.19],[3.785,5.21,0.267,0.164,5.45,4.02,0.658,0.948,0.361],[3.82,5.47,0.358,0.124,6.07,4.21,0.761,0.916,0.107],[3.907,5.99,0.349,0.127,6.25,4.36,0.77,0.881,0.199],[4.099,6.71,0.342,0.108,6.52,4.16,0.901,0.966,0.522],[4.192,7.28,0.336,0.106,6.83,4.4,0.93,0.974,0.601],[3.713,5.59,0.362,0.112,5.82,4.56,0.776,0.836,0.0997],[3.729,5.06,0.273,0.152,5.53,4.05,0.656,0.875,0.144],[3.801,6.1,0.356,0.147,6.52,4.65,0.783,0.783,0.088],[4.042,6.91,0.354,0.109,6.72,4.27,0.809,0.937,0.354],[4.057,6.44,0.321,0.117,6.62,4.71,0.932,1,0.285],[4.176,7.48,0.332,0.111,7.12,4.53,0.879,0.971,0.429],[3.743,5.78,0.318,0.0858,5.72,4.16,0.696,0.921,0.165],[1.556,1.02,null,null,1.37,3.04,null,0.154,0.0393],[1.476,1.06,null,null,1.36,3.09,null,0.0947,0.147],[1.621,1.46,null,0.0923,2.1,3.23,null,0.673,0.0397],[2.34,1.57,null,0.00683,2.2,3.19,0.143,0.72,0.121],[2.317,1.53,null,0.0127,2.23,3.31,0.19,0.704,0.0437],[2.288,1.61,0.0633,0.147,2.19,3.61,0.204,0.267,0.0664],[2.447,1.48,null,null,2.51,3.62,0.293,0.677,0.0249],[2.397,1.51,null,null,2,3.71,0.285,0.732,0.00698],[2.478,2.2,0.00638,0.102,2.32,4.29,0.299,0.755,0.155],[2.327,1.16,null,0.114,1.72,3.29,0.0381,0.898,0.0335],[2.445,1.9,0.0586,0.142,2.69,3.62,0.303,0.432,0.0681],[2.492,1.59,null,null,2.29,2.99,null,0.971,0.0881],[2.422,1.53,null,0.0146,1.81,3.76,0.209,0.652,0.201],[2.5,1.9,0.0398,0.162,2.54,3.2,0.286,0.726,0.0944],[2.483,1.94,0.0783,0.0559,2.5,3.64,0.309,0.606,0.0745],[2.395,1.4,null,0.00331,1.68,3.7,0.168,0.729,0.207],[2.472,2.18,0.0663,0.147,2.62,3.91,0.325,0.424,0.194],[2.426,1.77,0.103,0.119,2.2,3.99,0.358,0.641,0.0774],[2.439,1.67,null,0.142,2.7,3,0.351,0.719,0],[2.466,2.13,0.0511,0.142,2.56,4.11,0.342,0.684,0.0837],[2.436,1.37,null,0.0536,1.87,3.73,0.205,0.711,0.0547],[2.792,2.51,0.108,0.139,3.16,3.59,0.368,0.286,0.054],[2.78,1.97,0.0911,0.151,2.69,3.51,0.323,0.606,0.0857],[2.771,1.74,null,0.0273,2.19,3.77,0.236,0.872,0.224],[2.867,1.8,0.0664,0.121,2.43,3.35,0.262,0.895,0.0735],[2.846,3.59,0.158,0.155,4.11,3.91,0.745,0.362,0.16],[2.762,1.63,0.028,0.145,2.15,3.52,0.227,0.776,0.0806],[2.787,1.58,null,0.0031,2.24,3.7,0.263,0.984,0.123],[2.871,1.86,0.0107,0.0525,2.13,3.85,0.331,0.886,0.221],[1.749,1.46,null,null,2.22,3,null,0.457,0.0925],[1.746,2.44,0.34,0.0954,3.07,3.6,0.8,0.423,0.0645]]},"3":{"k":["stream@7","chordstream@7","bracketing@7","stamina@7","ln@7","jackspeed@7","chordjack@7","stream@4","jumpstream@4","handstream@4","stamina@4","ln@4","jackspeed@4","chordjack@4","technical@4"],"p":[[3.802,19.6,20.9,26.5,25.7,0,14.9,21.7,null,null,null,null,null,null,null,null],[2.914,null,null,null,null,null,null,null,13,13,8.27,13.9,0.369,8.42,9.12,14.5],[4.104,null,null,null,null,null,null,null,29.3,30.3,28.9,31,8.34,22.7,28.4,30.8],[4.014,null,null,null,null,null,null,null,27.4,29.2,28.3,29.9,6.96,21.2,25.8,29.7],[3.935,null,null,null,null,null,null,null,26.9,28.8,28.4,28.9,5.96,20.3,24.9,28],[4.115,null,null,null,null,null,null,null,28.9,28.5,25.9,30.6,8.07,19,24,30.6],[4.17,null,null,null,null,null,null,null,30.2,31,29.9,32.1,8.43,20.9,27.6,31.8],[4.062,null,null,null,null,null,null,null,28.2,28.6,26.6,30,8.01,21.6,25.9,29.9],[4.112,null,null,null,null,null,null,null,30.3,32.8,32.4,33.1,8.54,24.2,31.6,32.6],[4.126,null,null,null,null,null,null,null,29.5,28.9,26.5,31.3,8.18,18.4,24,31.2],[3.909,null,null,null,null,null,null,null,24.5,25.9,23.8,26.6,6.58,17.2,21.4,26.2],[3.76,null,null,null,null,null,null,null,21.3,23,20.4,23.6,3.64,15.8,19.6,23.3],[3.972,null,null,null,null,null,null,null,25,26.5,24.3,27.1,6.84,18.9,23,27],[4.171,null,null,null,null,null,null,null,30,30.9,29.5,32.3,8.29,20.4,28.5,32],[4.369,28.5,29.1,38,38,9.72,16.4,27.8,null,null,null,null,null,null,null,null],[4.066,null,null,null,null,null,null,null,28.5,28.8,26.3,30.3,8.02,20.5,24.7,30.1],[4.075,null,null,null,null,null,null,null,28,27.2,25.5,30.2,7.86,17.9,22.9,30.1],[3.948,null,null,null,null,null,null,null,25,24.7,22.1,26.5,6.54,15.7,19.6,26.4],[3.824,null,null,null,null,null,null,null,22.1,23.1,20.5,24.4,6.09,15.2,18.6,24.2],[4.03,null,null,null,null,null,null,null,27.1,26.4,24.8,29,7.51,16.1,21.4,28.9],[3.982,null,null,null,null,null,null,null,25.3,26.1,24,27.2,6.59,17.8,21.9,27],[4.058,null,null,null,null,null,null,null,27.7,27.5,25.6,29.8,7.81,17.3,22.5,29.6],[4.064,null,null,null,null,null,null,null,28.4,28.4,26,29.8,8.26,20.9,27,29.8],[4.141,null,null,null,null,null,null,null,29.5,28.8,26.4,31.3,8.4,18.7,24.3,31.2],[3.966,null,null,null,null,null,null,null,25.7,26.7,24.2,27.5,7.12,18.9,23.6,27.4],[3.673,null,null,null,null,null,null,null,19.9,22.1,19.2,21.9,2.79,14.6,17.3,22],[3.506,null,null,null,null,null,null,null,19.5,20.8,19.2,20.9,0.743,13.4,16.9,21.2],[3.633,null,null,null,null,null,null,null,20.9,22.6,20.1,22.3,0.187,14.4,17.2,22.6],[3.708,null,null,null,null,null,null,null,23.9,25.6,24.7,25.3,0.0184,16.7,20.4,25.5],[3.672,null,null,null,null,null,null,null,22.7,24.2,22.8,24.2,2.14,15.7,20.5,24.3],[3.78,null,null,null,null,null,null,null,24.8,26.6,24.7,26.2,0.517,17.5,23.3,25.7],[3.824,null,null,null,null,null,null,null,23.5,25.2,22.2,25.2,6.46,16.9,20.3,25.1],[3.806,null,null,null,null,null,null,null,23.1,25.8,23.1,25.7,1.14,18.6,23.5,25.3],[3.729,null,null,null,null,null,null,null,23.7,24.5,22.3,25.1,3.4,17.1,22.8,24.8],[3.873,null,null,null,null,null,null,null,25,26.6,24.7,27,6.47,18.2,22.9,26.8],[3.857,null,null,null,null,null,null,null,24.7,26.7,25.6,26.7,1.12,19.6,26.2,26.1],[3.888,null,null,null,null,null,null,null,24.5,26.6,22.9,26.5,6.34,18.6,23,26.1],[3.926,null,null,null,null,null,null,null,27.4,27.2,25.2,29.2,6.52,20.5,25.8,29.1],[3.846,null,null,null,null,null,null,null,25.5,27.6,25.9,27.6,4.41,19.3,26.1,27.3],[3.906,null,null,null,null,null,null,null,27,27.9,26.9,28.7,6.85,19.6,25.5,28.4],[3.932,null,null,null,null,null,null,null,26.1,28.5,27.2,28.3,4.91,20.5,25.7,28],[3.94,null,null,null,null,null,null,null,28.9,28.1,26.5,31.6,7.99,19.8,25.3,31.4],[3.953,null,null,null,null,null,null,null,25.4,26.9,24.6,27.3,6.65,18,22.1,27],[3.949,null,null,null,null,null,null,null,25.6,25.8,24.3,27.2,7.34,17.1,21.6,27.1],[3.955,null,null,null,null,null,null,null,26.2,27,25.2,27.8,6.66,19.8,23.4,27.6],[3.961,null,null,null,null,null,null,null,27.3,27,25,29.1,7.45,18.9,24.8,28.9],[3.966,null,null,null,null,null,null,null,26.4,27.6,24.9,28.4,7.21,20.1,25.1,28],[3.985,null,null,null,null,null,null,null,29.1,28.4,27.3,31.3,8.06,18.7,23.4,31.1],[3.994,null,null,null,null,null,null,null,26.9,28.2,25.7,28.9,7.06,19.7,23.6,28.6],[3.986,null,null,null,null,null,null,null,26.8,28.3,25.8,28.7,6.66,19.7,24.8,28.1],[4.003,null,null,null,null,null,null,null,27.1,28.5,26.8,29.3,6.76,22,28.5,28.8],[4.006,null,null,null,null,null,null,null,27.5,28,26.6,29.3,7.92,19.5,23.6,29.2],[3.979,null,null,null,null,null,null,null,27.3,28.3,27.4,29.4,6.89,20,24.8,29],[4.005,null,null,null,null,null,null,null,27.9,29.3,28,29.8,6.69,21.7,27.1,29.6],[4.029,null,null,null,null,null,null,null,27.7,29.5,28.3,29.9,7.35,21,26.9,29.5],[4.007,null,null,null,null,null,null,null,27.7,30.6,30.4,30.7,6.09,23.3,29.1,29],[4.025,null,null,null,null,null,null,null,28.5,30,29.6,30.9,5.63,23.1,29.3,29.9],[4.035,null,null,null,null,null,null,null,28.3,31,31.3,31,6.72,23.1,29.3,30.3],[4.063,null,null,null,null,null,null,null,28.1,27.7,25.1,30,7.77,18.6,23.3,29.9],[3.849,null,null,null,null,null,null,null,25,26.6,23.8,27.1,5.53,19.3,22,26.8],[4.065,null,null,null,null,null,null,null,28.7,29.5,28.1,30.9,7.59,20.9,26.2,30.7],[4.069,null,null,null,null,null,null,null,29.3,30.4,29,31.1,8.34,21.2,27.4,30.7],[4.08,null,null,null,null,null,null,null,28.9,29.1,27.4,30.6,8.27,18.9,24.4,30.5],[4.09,null,null,null,null,null,null,null,29.4,29.2,28.2,31.3,8.08,20.2,24.6,31.1],[4.083,null,null,null,null,null,null,null,28.6,28.4,27,30.5,7.92,19.7,24,30.5],[4.092,null,null,null,null,null,null,null,29.1,29.5,27.6,30.7,8.29,20.1,24.8,30.4],[4.1,null,null,null,null,null,null,null,29.3,28.9,27.2,31.1,8.41,18.5,24.4,31],[4.11,null,null,null,null,null,null,null,28.8,29.4,27.5,30.3,8.07,21.1,26.3,30.2],[3.873,null,null,null,null,null,null,null,26.1,26.2,23.6,27.8,6.43,18.5,23.5,27.4],[4.11,null,null,null,null,null,null,null,29.6,29.6,27.9,31.4,8.42,20.7,25.9,31.3],[4.112,null,null,null,null,null,null,null,29.4,29.9,28.5,31.7,8.03,23,29.9,31.4],[4.116,null,null,null,null,null,null,null,29.5,31.8,30.7,32,8.49,20.9,27.4,31.1],[4.121,null,null,null,null,null,null,null,29.9,30.1,28.5,31.5,8.48,19.5,25.1,31.4],[4.129,null,null,null,null,null,null,null,29.9,29.2,27.6,31.6,8.49,19.2,24.8,31.5],[4.054,null,null,null,null,null,null,null,28.4,29.1,27.5,30.1,7.82,20,24.3,29.8],[4.132,null,null,null,null,null,null,null,29.8,30.3,28.1,31.5,8.61,24,29.7,31.3],[4.133,null,null,null,null,null,null,null,29.6,29.2,28.1,31.3,8.46,19.7,25.4,31.2],[4.138,null,null,null,null,null,null,null,30,32.9,32.5,32.9,8.68,24.1,31.8,32],[4.142,null,null,null,null,null,null,null,29.9,30.5,29.5,31.7,8.33,20.5,26.6,31.4],[4.059,null,null,null,null,null,null,null,28.7,28.5,25.8,30.7,7.87,19,23.9,30.5],[4.152,null,null,null,null,null,null,null,30.3,30.8,29.6,32.1,8.42,22.2,28,31.9],[4.154,null,null,null,null,null,null,null,31.3,33.8,33.1,34.4,8.34,26.9,32.6,33.4],[4.157,null,null,null,null,null,null,null,30.2,30.5,28.7,31.9,8.54,19,25.3,31.8],[4.102,null,null,null,null,null,null,null,29.5,29.2,27.7,31.4,8.39,19.6,24.7,31.3],[4.167,null,null,null,null,null,null,null,30.3,31.7,30.9,32.3,8.48,20.7,26.5,31.9],[4.168,null,null,null,null,null,null,null,30.3,30.4,29.6,32.2,8.53,20.1,26,32],[4.171,null,null,null,null,null,null,null,31.8,32,31.4,33.5,8.92,22.2,27.9,33.3],[4.172,null,null,null,null,null,null,null,29.9,31,31.2,32.1,8.61,22,28.9,31.7],[4.176,null,null,null,null,null,null,null,30.3,30.9,30.2,32.2,8.75,23.8,29.3,31.9],[4.169,26.2,27.2,36.3,35.3,7.72,16.4,29.9,null,null,null,null,null,null,null,null],[4.188,null,null,null,null,null,null,null,30.3,32.2,31.2,33.4,8.76,25.2,32,33],[4.163,27.4,25.5,33.3,32.1,6.74,15.1,28.9,null,null,null,null,null,null,null,null],[4.182,26.8,27,36,36.1,9.06,15.1,27.6,null,null,null,null,null,null,null,null],[4.194,26.5,25.2,32.3,31.5,8.44,14.8,28,null,null,null,null,null,null,null,null],[4.18,null,null,null,null,null,null,null,30.6,30.2,28.9,32.5,8.61,19.7,26,32.4],[4.212,null,null,null,null,null,null,null,32.7,34.1,33.3,35.8,9.38,24.3,32.2,35],[4.212,null,null,null,null,null,null,null,32.4,32.7,31.7,34.6,9.02,23.2,31.8,34.5],[4.2,27.5,29.5,37.5,37,7,16.5,26.5,null,null,null,null,null,null,null,null],[4.185,24.6,25.4,33.7,33,6.91,14.8,28,null,null,null,null,null,null,null,null],[4.227,null,null,null,null,null,null,null,31.7,31.5,30.2,34,8.9,21.4,29.1,33.8],[4.226,25.7,27.3,34,33.6,8.58,14.8,27.1,null,null,null,null,null,null,null,null],[4.224,26.3,25.7,32.8,32,8.34,14.1,23.6,null,null,null,null,null,null,null,null],[4.245,null,null,null,null,null,null,null,32.9,34.7,34.4,35.8,9.12,27.3,34.1,35.3],[4.261,27.3,28.2,37.1,36.5,9.18,16.3,28.1,null,null,null,null,null,null,null,null],[4.269,null,null,null,null,null,null,null,34,36,35.8,37.3,9.74,29.1,35.4,36.4],[4.27,28.2,27.5,35.8,35.5,9.14,16,29.6,null,null,null,null,null,null,null,null],[4.285,28.3,27.9,36.2,35.6,9.2,15.6,24.8,null,null,null,null,null,null,null,null],[4.301,28.5,28.2,36.9,36.8,9.53,16.3,29.8,null,null,null,null,null,null,null,null],[4.323,28.2,29,37.8,37.4,9.72,16.9,30.5,null,null,null,null,null,null,null,null],[4.341,30.8,30.5,39.1,38.8,9.35,17.6,30.3,null,null,null,null,null,null,null,null],[4.377,29.2,30.2,39.2,39,10.7,17.2,26.8,null,null,null,null,null,null,null,null],[4.383,29.4,30.2,39.2,38.9,9.91,17.3,28.9,null,null,null,null,null,null,null,null],[4.385,31.1,31,39.4,39.2,10.2,17.6,32.3,null,null,null,null,null,null,null,null],[4.41,32.3,32,40.1,39.8,10.5,18.7,33.9,null,null,null,null,null,null,null,null],[4.419,32.3,31.8,40.2,39.9,10,18.6,33.9,null,null,null,null,null,null,null,null],[4.434,29.7,31.1,39.8,39.6,9.78,17.3,27.1,null,null,null,null,null,null,null,null],[2.679,null,null,null,null,null,null,null,10.7,11.4,5.54,11.3,1.27,6.08,6.89,11.9],[2.347,null,null,null,null,null,null,null,7.78,7.89,4.13,8.38,0.39,3.85,4.75,8.74],[2.435,null,null,null,null,null,null,null,8.6,9.22,4.49,9.41,0.323,4.69,5.58,9.43],[2.57,null,null,null,null,null,null,null,11.3,11.3,6.26,12,0.968,5.54,7.26,12.2],[2.267,null,null,null,null,null,null,null,6.82,7.36,3.67,7.26,0.567,3.62,4.21,7.8],[2.406,null,null,null,null,null,null,null,9.79,10,4.95,10.1,0.789,5.62,6.06,10.8],[2.454,null,null,null,null,null,null,null,9.58,9.48,5.29,10.4,0.725,5.41,5.91,10.6],[2.512,null,null,null,null,null,null,null,9.16,9.42,4.93,9.5,1.27,6.15,5.65,10],[2.687,null,null,null,null,null,null,null,13.2,12.8,8.03,14,1.01,7.55,8.35,14.3],[2.646,null,null,null,null,null,null,null,9.58,10.2,7.49,10.3,0.0838,5.72,6.38,10.9],[2.705,null,null,null,null,null,null,null,9.54,9.95,6.17,10.7,0.13,8.45,6.46,11.2],[2.565,null,null,null,null,null,null,null,13.8,14,11.5,15.4,0.677,8.01,10.1,15.8],[2.679,null,null,null,null,null,null,null,12.5,14.3,12.2,14.5,0.336,8.89,11.4,15],[2.65,null,null,null,null,null,null,null,10.1,10.9,6.25,10.6,0.379,7.56,6.56,11.6],[2.979,null,null,null,null,null,null,null,12.7,13.4,9.25,13.9,0.561,10.5,9.68,14.6],[2.894,null,null,null,null,null,null,null,16,17.6,15.5,17.7,1.73,10.5,13.2,17.7],[2.838,null,null,null,null,null,null,null,11.7,12.9,8.86,13.3,0.321,9.82,9.39,14],[3.09,null,null,null,null,null,null,null,15.4,15.8,12.9,16.7,1.55,9.19,10.9,17.3],[3.218,null,null,null,null,null,null,null,16.7,17.4,15,18.4,2.5,11.1,12.4,18.9],[3.101,null,null,null,null,null,null,null,14.9,15.1,11.4,15.7,0.236,9.39,10.6,16.4],[3.112,null,null,null,null,null,null,null,15.3,16.2,13.5,16.3,0.118,10.3,11.8,17.3],[3.231,null,null,null,null,null,null,null,15.9,16.6,12.9,16.8,0.383,14,11.8,17.5],[3.207,null,null,null,null,null,null,null,16.4,16.7,14.3,17.3,0.395,10.5,12,17.8],[3.208,null,null,null,null,null,null,null,16.4,17.7,14.5,17.6,0,11.7,13.4,18.3],[3.285,null,null,null,null,null,null,null,19.6,20.1,17.2,20,0.0228,12,15.7,20.4],[3.322,null,null,null,null,null,null,null,17.3,17.7,15.2,18.4,1.18,12,13.4,18.7],[3.387,null,null,null,null,null,null,null,19.5,21,19.2,21.3,0.169,15.3,16.9,21.3],[3.288,null,null,null,null,null,null,null,15.3,17.2,14.6,16.9,0,11.7,13.2,17.4],[3.343,null,null,null,null,null,null,null,18,19.5,16.9,21,2.88,14.8,18.6,21.2],[3.243,null,null,null,null,null,null,null,16.4,16.9,14.3,17.5,0.102,10.6,11.9,18.2],[3.318,null,null,null,null,null,null,null,17.2,18.1,15.2,19,2.08,11.3,13.9,19.5],[3.428,null,null,null,null,null,null,null,18.6,19.6,16.3,19.7,0.422,12.3,14.3,19.9],[3.297,null,null,null,null,null,null,null,18.5,19.7,17.3,20.3,0.127,14.1,18.8,20.7],[3.394,null,null,null,null,null,null,null,18.3,19,17.4,19.3,0.732,12.2,15.4,19.6],[3.268,null,null,null,null,null,null,null,16.2,17.2,14.7,17.1,0,11,12.3,17.8],[3.53,null,null,null,null,null,null,null,19.6,22,19,21.7,2.5,14.3,17.3,22],[3.464,null,null,null,null,null,null,null,19.2,20.1,17.8,21.5,0.0833,14.4,18.4,21.7],[3.6,null,null,null,null,null,null,null,20.2,22,20.1,21.8,0.164,14.2,16.5,22.1],[3.534,null,null,null,null,null,null,null,18.8,20.7,17.9,20.7,0.00196,13.3,16.3,20.6],[3.47,null,null,null,null,null,null,null,17.7,19.9,17.4,19.7,0.0703,12.5,15.2,19.9],[3.462,null,null,null,null,null,null,null,18.5,20.1,17.8,19.8,1.1,12.8,15.8,20.2],[3.567,null,null,null,null,null,null,null,19.8,21.4,18.7,21.4,0.0113,15,18.1,21.6],[3.48,null,null,null,null,null,null,null,17.8,19.9,16.9,19.9,0.194,12.9,15.4,20],[3.522,null,null,null,null,null,null,null,19,20.9,18.2,21.1,0.373,14.7,19,21.4],[3.528,null,null,null,null,null,null,null,22.1,22.2,19.9,22.9,1.24,13.4,16.6,23.1],[3.576,null,null,null,null,null,null,null,19,21.7,19.1,21.4,1.16,13.9,17.2,21.5],[3.551,null,null,null,null,null,null,null,20.2,21.9,19.6,22,0.116,14.3,19.7,22.1],[3.736,null,null,null,null,null,null,null,22.2,25,23.5,24.8,2.67,17,20.3,24.4],[3.654,null,null,null,null,null,null,null,21.8,23.3,21.7,23.3,0.244,15.4,18.1,23.4],[3.772,null,null,null,null,null,null,null,23.3,25.2,24,25.2,5.08,17.4,22.6,24.8],[3.73,null,null,null,null,null,null,null,23,25.1,23.1,24.8,1.04,16.8,21.1,24.8],[3.642,null,null,null,null,null,null,null,21.9,23.8,22.9,23.8,0.0837,15,19.5,23.1],[3.622,null,null,null,null,null,null,null,20.4,21.9,19.2,21.2,0.0404,13.9,16.6,21.7],[3.666,null,null,null,null,null,null,null,20.7,22.3,20.7,22.5,0.783,15.3,19.9,22.6],[3.651,null,null,null,null,null,null,null,21.1,23,20.7,23.5,1.73,15.8,18.7,23.6],[3.704,null,null,null,null,null,null,null,21.3,23.6,21.7,23.4,5.65,16,22.4,23.3],[3.674,16.7,18.4,22.6,21.6,0.051,12.5,17.9,null,null,null,null,null,null,null,null],[3.712,null,null,null,null,null,null,null,22.5,24.2,22.5,24.1,0.532,16.9,19.5,24.5],[3.76,null,null,null,null,null,null,null,22.6,25.8,22.8,25.5,3.62,16.9,22,24.7],[3.767,null,null,null,null,null,null,null,22.8,25.1,21.6,24.9,3.07,17.4,23.1,24.7],[3.896,null,null,null,null,null,null,null,25.6,26.7,24.5,27.8,6.73,18.6,22.4,27.4],[3.81,null,null,null,null,null,null,null,23.4,25.6,23.6,25.7,2.22,17.5,23.1,25.7],[3.829,null,null,null,null,null,null,null,24.3,27.1,24.7,26.8,6.14,18.8,26.4,25.9],[3.951,null,null,null,null,null,null,null,27.1,29.4,28.9,30.1,4.89,21.4,27.6,29.2],[3.831,null,null,null,null,null,null,null,25.6,27.8,26.1,27.5,3.15,19.3,26,27],[2.534,null,null,null,null,null,null,null,9.32,10,5.47,10.2,0.262,5.68,6.37,10.6],[2.486,null,null,null,null,null,null,null,11.5,12.6,11.1,12.8,0.0171,6.46,8.21,13.1],[2.473,null,null,null,null,null,null,null,9,9.22,4.83,9.71,0.507,6.01,5.77,10.2],[2.522,null,null,null,null,null,null,null,10.1,10.9,7.02,11.2,0.173,5.47,6.93,11.7],[2.499,null,null,null,null,null,null,null,9.93,9.5,5.06,10.5,0.073,5.44,5.88,10.9],[2.603,null,null,null,null,null,null,null,10.3,10.1,5.88,10.8,0.568,7.31,6.21,11.4],[2.6,null,null,null,null,null,null,null,11.3,11.7,6.07,11.4,0.0646,5.75,7.44,12.2],[2.536,null,null,null,null,null,null,null,11.6,11.7,5.9,11.7,0.444,6.09,6.86,12.4],[2.573,null,null,null,null,null,null,null,10.1,10.7,6.04,11.1,1.26,5.28,6.73,11.5],[2.665,null,null,null,null,null,null,null,13.3,13.2,8.21,13.6,0.752,7.2,8.5,14.3],[2.598,null,null,null,null,null,null,null,10,10.9,5.8,10.3,0.0683,5.53,6.95,11.2],[2.659,null,null,null,null,null,null,null,9.28,10,5,9.71,0.347,4.98,6.22,10.3],[2.779,null,null,null,null,null,null,null,12.7,13,10.8,13.8,0.444,7.82,9.02,14.3],[2.711,null,null,null,null,null,null,null,11.4,12.4,8.67,12.5,0.228,6.37,7.87,12.9],[2.785,null,null,null,null,null,null,null,13.4,13.2,8.13,14.1,0.597,7.7,9.07,14.6],[2.819,null,null,null,null,null,null,null,15,14.4,9.94,15.3,0.66,8.1,9.54,15.8],[2.473,null,null,null,null,null,null,null,8.42,8.47,4.5,9.1,0,5.52,5.34,9.6],[2.907,null,null,null,null,null,null,null,12.3,13.1,9.64,12.8,0.0896,8.76,8.82,13.7],[2.825,null,null,null,null,null,null,null,13.9,14.4,11.1,15,0.395,8.33,9.99,15.4],[2.712,null,null,null,null,null,null,null,11.2,12.1,7.74,12.2,0.606,6.02,7.4,12.3],[2.72,null,null,null,null,null,null,null,12.7,13,8.18,13.3,0.408,6.49,8.61,13.4],[2.886,null,null,null,null,null,null,null,14.6,15,12.1,15.6,0.482,8.69,10.7,15.9],[2.855,null,null,null,null,null,null,null,12.4,12.8,8.54,13.4,0.392,7.3,8.61,13.8],[3.985,null,null,null,null,null,null,null,26.6,27.4,25,28.6,6.67,20,24.5,28.5],[2.913,null,null,null,null,null,null,null,13.1,14.3,11,14.6,0.0201,9.36,10.1,15.1],[3.263,null,null,null,null,null,null,null,17.9,18.5,16.3,19.1,0.598,11.4,13.9,19.5],[3.736,null,null,null,null,null,null,null,22.1,24.4,22.5,24.3,1.95,16.6,19.4,24.3],[3.382,null,null,null,null,null,null,null,18.1,18.7,16.2,19,0.162,11.1,13.7,19.6],[3.433,null,null,null,null,null,null,null,18.2,18.7,15.6,18.5,0.244,12,14.2,19.4],[3.968,null,null,null,null,null,null,null,26.5,27.8,25.6,28.5,6.92,20.3,25.9,28],[3.255,null,null,null,null,null,null,null,16.3,17.4,15,17.3,0.441,10.3,12,17.7],[2.586,null,null,null,null,null,null,null,8.52,8.89,5.73,9.2,0.361,5,5.35,9.87],[3.068,null,null,null,null,null,null,null,15.9,15.7,12.4,17.1,1.65,9.05,10.8,17.5],[3.648,null,null,null,null,null,null,null,21.5,23.6,22.2,23.3,0.854,15.3,18.6,23.5],[3,null,null,null,null,null,null,null,13.5,14,10.3,14.5,0,9.42,9.43,15],[3.409,null,null,null,null,null,null,null,17.1,19.1,16.4,18.9,0.0312,12.6,14.7,19.1],[3.435,null,null,null,null,null,null,null,18.2,19.4,17.3,19.3,0.205,12.4,15.1,19.8],[3.677,null,null,null,null,null,null,null,21.9,23.7,21.7,23.7,1.08,16.9,19.9,24],[3.29,15,16.4,17.5,16.6,0.566,8.37,9.91,null,null,null,null,null,null,null,null],[3.711,null,null,null,null,null,null,null,22.6,24.4,22.1,24.3,4.63,16.1,22.1,24.4],[4.066,null,null,null,null,null,null,null,28.8,31.8,32.3,31.9,7.15,24,30.1,30.5],[4.173,null,null,null,null,null,null,null,31.1,32.9,31.5,33.3,9.33,23.8,30.3,32.7],[3.095,12.1,13.3,13.4,12.5,0.419,7.55,7.87,null,null,null,null,null,null,null,null],[3.164,12.7,13.8,13.8,13.2,0.279,9.36,8.14,null,null,null,null,null,null,null,null],[4.19,null,null,null,null,null,null,null,30.4,30.1,29.3,32.2,8.57,20,26.3,32.2],[3.565,17.8,19.7,22.3,21.1,0.472,11.1,14.8,null,null,null,null,null,null,null,null],[3.74,null,null,null,null,null,null,null,20.6,23.3,20.9,23.2,2.8,16.6,21.7,23.3],[3.734,null,null,null,null,null,null,null,23.4,24.8,23.7,24.7,0.888,16.9,19.9,24.7],[3.607,null,null,null,null,null,null,null,20.2,22.8,20.8,22.3,0.22,14.4,17.5,22.1],[3.872,null,null,null,null,null,null,null,23.6,25.6,23.8,25.8,6.22,19.2,25.3,25.3],[3.641,null,null,null,null,null,null,null,21.5,22.7,21.1,22.8,0.021,15.4,16.9,22.9],[4.199,null,null,null,null,null,null,null,31.6,31.5,30.4,33.8,8.94,21.7,29.1,33.7],[3.977,null,null,null,null,null,null,null,26.4,28.8,27.7,29.6,4.71,22.5,28.8,28.4],[3.748,null,null,null,null,null,null,null,23.4,25.5,23.8,25.4,4.97,16.4,20.2,25.1],[4.03,null,null,null,null,null,null,null,27.8,29.1,27.6,30.1,7.35,21.1,26.1,29.9],[3.606,15.9,17.3,21.3,20.2,1.91,11.2,16,null,null,null,null,null,null,null,null],[3.407,16.3,17.5,19,18.2,0.231,10.5,11,null,null,null,null,null,null,null,null],[3.86,21.7,23.4,29.3,28.6,2.36,16.3,22.8,null,null,null,null,null,null,null,null],[3.947,null,null,null,null,null,null,null,26.1,27.4,26,28.2,6.84,18.1,23.5,27.9],[3.873,19.9,21.7,27.2,26.5,2.08,14,23.4,null,null,null,null,null,null,null,null],[3.76,19.4,20.8,24.5,23.5,1.54,14.6,15.9,null,null,null,null,null,null,null,null],[3.774,19.8,21.2,25.9,25,0.0498,16.5,17.7,null,null,null,null,null,null,null,null],[3.831,null,null,null,null,null,null,null,24.3,26.9,24.9,26.6,1.12,18.6,22.5,26.4],[3.798,null,null,null,null,null,null,null,23.6,26.1,23.1,25.9,4.02,18.4,22.5,25.8],[3.934,null,null,null,null,null,null,null,24.8,25.7,23.2,26.6,6.32,18.8,23.2,26.5],[3.867,21.6,23.4,28.9,27.9,4.58,13.6,23.4,null,null,null,null,null,null,null,null],[3.885,null,null,null,null,null,null,null,25.1,28.2,26.7,27.9,5.75,20.3,25.3,27.2],[3.764,19.9,21.5,26.1,24.9,1.43,13.7,20.8,null,null,null,null,null,null,null,null],[4.164,null,null,null,null,null,null,null,31.5,34.5,33.6,34.7,9.29,26,33.4,34.3],[4.052,null,null,null,null,null,null,null,28.8,28.6,27,30.9,8.11,19.6,25.1,30.8],[4.093,null,null,null,null,null,null,null,29.2,31,29.1,31.3,7.64,22.5,29.3,30.6],[4.023,null,null,null,null,null,null,null,28,29.2,27.2,29.7,7.05,20.8,25.9,29.5],[4.178,null,null,null,null,null,null,null,30.1,30,29.2,31.9,8.67,19.3,26.4,31.8],[2.521,null,null,null,null,null,null,null,11.7,12.9,9.89,12.6,0.467,6.79,8.68,13.2],[2.641,null,null,null,null,null,null,null,10.2,10.8,6.18,11.1,0.0772,6.05,6.81,11.7],[2.69,null,null,null,null,null,null,null,12.4,13.6,10.8,13.8,0.821,7.4,9.08,14.4],[2.825,null,null,null,null,null,null,null,12.7,13,7.86,13.7,0.147,9.16,8.85,14.1],[2.972,null,null,null,null,null,null,null,12.8,13.9,10.2,13.6,0.96,7.52,9.08,14.1],[2.797,null,null,null,null,null,null,null,12.1,12.6,7.8,12.7,0.0549,9.65,8.18,13.7],[3.114,null,null,null,null,null,null,null,17.5,16.7,13.9,18.8,1.39,11.2,13.8,19.3],[3.202,null,null,null,null,null,null,null,17,18.1,14.7,18.1,0.822,9.75,13.1,18.4],[3.388,null,null,null,null,null,null,null,20.1,20.4,18.2,20.2,1.13,11.8,15.4,20.5],[3.312,null,null,null,null,null,null,null,18.1,19.3,16.5,19,0.174,11.9,14.3,19.2],[3.358,null,null,null,null,null,null,null,17.3,18.4,15.8,18.6,0,12.9,15.2,18.9],[3.401,null,null,null,null,null,null,null,17.6,19.4,16.5,19.8,0.0145,12.1,14.5,20],[3.517,null,null,null,null,null,null,null,19.3,21.2,18.6,21.7,0.5,13.8,18.2,21.4],[3.416,null,null,null,null,null,null,null,19.2,19.3,16.3,19.9,0.282,14.6,18.3,19.9],[3.704,null,null,null,null,null,null,null,21.1,22.8,20.1,22.7,0.00703,16.7,21.7,22.8],[3.607,null,null,null,null,null,null,null,21.1,22.9,21.1,23.2,0.515,15.3,21.6,23.1],[3.74,null,null,null,null,null,null,null,22.8,23.8,21.3,24.3,5.56,15.2,19.3,24.2],[3.838,null,null,null,null,null,null,null,24.6,26.9,24.1,26.5,5.1,19.3,24.5,26.2],[2.547,null,null,null,null,null,null,null,9.59,8.85,5.05,9.86,0.189,7.14,5.69,10.6],[2.494,null,null,null,null,null,null,null,10.1,11.2,5.67,11,0.0575,6.03,7.08,11.5],[2.686,null,null,null,null,null,null,null,12.6,12.8,8.25,13.9,0.292,7.27,8.42,14.3],[2.64,null,null,null,null,null,null,null,9.29,9.61,5.08,9.93,0.327,5.93,6.12,10.3],[2.645,null,null,null,null,null,null,null,11.8,10.8,6.95,12.1,0.296,9.24,7.45,13.1],[2.48,null,null,null,null,null,null,null,10.5,11.4,7.61,11.5,0.402,5.53,6.98,11.5],[2.69,null,null,null,null,null,null,null,10.1,10.5,5.63,11,0.0188,5.83,6.73,11.4],[3.208,null,null,null,null,null,null,null,16.4,17.4,14.6,17.7,0.0659,10.3,13.3,18.1],[3.64,null,null,null,null,null,null,null,21.4,23,21.3,23.9,1.09,16.4,21.8,23.3],[3.793,null,null,null,null,null,null,null,22.6,24,22.2,24.6,5.52,16.8,22.1,24.6],[3.763,22.4,24,31.1,31.1,3.33,13.4,23.6,null,null,null,null,null,null,null,null],[2.823,null,null,null,null,null,null,null,11.7,12.3,6.34,12.3,0.691,6.91,7.79,12.9],[2.822,null,null,null,null,null,null,null,10.7,11.5,8.05,11.6,1.02,8.66,7.44,12.1],[2.617,null,null,null,null,null,null,null,9.86,10.9,5.97,10.6,0.136,6.25,6.82,11.1],[2.798,null,null,null,null,null,null,null,11.4,12.5,8.96,12.4,1.09,8.74,8.04,12.9],[2.898,null,null,null,null,null,null,null,13.9,14.2,8.67,14.2,0.754,7.51,9.42,14.7],[3.175,null,null,null,null,null,null,null,17.1,19,16.2,19.2,0.367,11.4,15,19.8],[3.011,null,null,null,null,null,null,null,15.5,15.9,13,15.7,0.0127,9.75,12.1,16.5],[3.108,null,null,null,null,null,null,null,16.8,16.7,13,17.7,1.25,10.3,12,18],[3.123,null,null,null,null,null,null,null,17,16.6,12.8,18.5,2.06,9.87,12,19],[3.226,null,null,null,null,null,null,null,15.7,16.5,13.5,17.2,0.58,12.2,11.7,17.5],[3.136,null,null,null,null,null,null,null,16.1,16.4,12.3,16.6,0.964,9.37,11.4,17.1],[3.402,null,null,null,null,null,null,null,17.1,18.9,16,19.2,0.539,12,13.8,19.4],[2.874,null,null,null,null,null,null,null,16,15.6,10.8,16.3,0.582,8.43,10.7,17],[2.795,null,null,null,null,null,null,null,11.6,12.7,6.59,12.4,0.157,8.98,7.98,12.8],[3.456,null,null,null,null,null,null,null,20.9,22.6,20.4,21.9,0,13.8,17.3,22.2],[2.898,null,null,null,null,null,null,null,12.7,13.3,8.26,13.5,0.696,7.45,8.94,14.1],[3.908,null,null,null,null,null,null,null,26.7,28.9,26,30,4.74,20.8,28.6,29.3],[2.648,7.34,8.13,7.65,7.3,0.657,5.59,4.55,null,null,null,null,null,null,null,null],[2.813,13.4,14.5,15.5,15.1,1.06,8.1,8.99,null,null,null,null,null,null,null,null],[3.061,12,13.1,14,13.5,0.346,7,8.06,null,null,null,null,null,null,null,null],[3.539,17.6,19.3,20.9,20.2,0.309,10.5,12,null,null,null,null,null,null,null,null],[3.533,18.4,20.1,25.3,25,0.418,11.5,22.7,null,null,null,null,null,null,null,null],[3.658,19.1,20.6,24.4,23.8,1.7,11,14.9,null,null,null,null,null,null,null,null],[3.671,18,19.4,22.2,21.7,0.0381,14.1,13.9,null,null,null,null,null,null,null,null],[3.613,16.1,17.9,21.2,20.4,0.568,11.9,17.1,null,null,null,null,null,null,null,null],[3.523,15.4,16.7,20.4,19,0.575,11.5,15.5,null,null,null,null,null,null,null,null],[3.433,15.4,16.6,17.9,17.1,0.876,11,10.8,null,null,null,null,null,null,null,null],[3.868,21.5,23.3,28.2,27.7,1.02,13.7,20,null,null,null,null,null,null,null,null],[3.854,21.4,23.5,28.9,27.6,0.353,13,23.6,null,null,null,null,null,null,null,null],[3.859,21.5,23.1,28.5,27.1,2.85,13.3,24.8,null,null,null,null,null,null,null,null],[3.885,22,23.6,28.4,27.3,3.6,14.1,17.7,null,null,null,null,null,null,null,null],[3.894,23.2,24.7,31,30.1,2.42,13.7,19,null,null,null,null,null,null,null,null],[3.932,23,24.7,28.9,27.9,3.49,15.5,18.4,null,null,null,null,null,null,null,null],[3.934,22.6,24.4,29.9,29.3,2.04,14.1,19.3,null,null,null,null,null,null,null,null],[3.905,22.2,24.3,29.5,27.9,1.65,18.5,19.5,null,null,null,null,null,null,null,null],[3.884,22.2,23.6,28.1,27.3,5.26,13.5,20.7,null,null,null,null,null,null,null,null],[3.815,19.8,21.7,26.3,25.7,6.62,12.5,18.1,null,null,null,null,null,null,null,null],[4.21,25.6,25.8,33.8,33.5,8.35,14.5,25.4,null,null,null,null,null,null,null,null],[3.271,null,null,null,null,null,null,null,15.8,16.5,13.4,17,0.549,11.3,12.4,17.5],[2.92,10,11,11.3,10.8,0.428,8.05,6.51,null,null,null,null,null,null,null,null],[3.375,16.5,17.3,19.9,19.3,0.487,11.2,11.7,null,null,null,null,null,null,null,null],[3.369,15.3,16.4,17.6,16.9,0.0589,9.52,10.3,null,null,null,null,null,null,null,null],[3.189,11.9,13.2,14.5,14.1,0,8.05,8.22,null,null,null,null,null,null,null,null],[3.127,11.3,12.3,12,11.5,0.0784,10.3,7.26,null,null,null,null,null,null,null,null],[3.241,13.6,14.6,15.5,14.5,0.0512,9.79,9.2,null,null,null,null,null,null,null,null],[3.431,16.5,17.8,19.5,18.9,0.928,9.4,11.5,null,null,null,null,null,null,null,null],[2.855,null,null,null,null,null,null,null,14.7,15.3,12.6,15.8,0.0218,10.8,11.5,16.4],[3.472,15.9,17.4,19.9,18.7,0,11.5,12,null,null,null,null,null,null,null,null],[3.397,14,15.4,16.9,15.9,0.349,12,10.4,null,null,null,null,null,null,null,null],[4.355,29.1,30.1,39.2,39,9.55,17.3,32.3,null,null,null,null,null,null,null,null],[4.13,23.8,24.7,32,31.8,6.39,14.2,27.6,null,null,null,null,null,null,null,null],[3.343,14.2,15.5,17,15.9,1.14,10.6,9.73,null,null,null,null,null,null,null,null],[3.327,14.8,15.9,17,16.1,0.244,10.1,9.74,null,null,null,null,null,null,null,null],[3.16,12.6,13.3,14.7,13.8,0.243,11,8.71,null,null,null,null,null,null,null,null],[3.29,14.9,16.1,17.3,16.5,0.456,8.81,10.1,null,null,null,null,null,null,null,null],[3.475,17,18.5,20.9,20.1,0.778,9.58,12.7,null,null,null,null,null,null,null,null],[4.192,26.1,27,35.5,34.9,7.93,15.4,28.5,null,null,null,null,null,null,null,null]]}};
// the same, from the same players' plays weighted as 近期實力 (SR_WEIGHTS.recent)
const SR_PEER_SAMPLE_RECENT = {"0":{"k":["jump","slider","burst","stamina","read","precision","acc"],"p":[[3.118,1.4,2.66,1.79,0.341,0.63,4.06,0.291],[3.643,1.89,1.89,2.62,0.824,2.22,4.69,0.666],[3.987,3.06,1.44,2.84,1.16,1.56,4.25,0.81],[3.978,2.77,1.4,3.07,1.19,2.31,4.71,0.849],[3.96,2.62,1.23,3.17,1.59,2.44,4.36,0.792],[3.951,2.71,2.16,2.81,0.842,1.74,4.18,0.812],[3.832,2.25,1.51,2.8,1.2,0.804,5.3,0.825],[3.366,1.63,1.51,1.93,0.648,1.09,4.59,0.648],[3.483,2.44,1.47,2.11,0.579,1.04,4.06,0.411],[3.872,2.33,1.51,2.51,0.934,2.36,4.15,0.798],[4.065,3.45,1.63,3.18,2.16,1.53,5.03,0.861],[3.662,1.85,1.59,2.46,1.02,2.24,4,0.696],[3.386,1.68,1.84,1.59,0.326,1.62,4.79,0.636],[3.968,2.87,2.06,2.74,1.21,1.28,5.26,0.85],[4.054,2.97,1.95,2.96,1.59,2.66,5.05,0.825],[3.964,2.73,1.81,2.22,0.754,2.09,4.66,0.875],[3.915,2.92,1.71,2.6,1.1,1.49,4.16,0.794],[3.636,2.4,1.06,2.03,0.512,0.901,3.97,0.753],[2.066,2.29,3.03,1.33,0.342,0.949,4.01,0.0338],[3.989,3.1,1.74,3.04,1.54,1.63,4.04,0.734],[3.269,1.3,2.53,1.74,0.405,1.83,4.01,0.627],[2.837,0.645,2.99,0.88,0.125,0.464,4.24,0.557],[3.619,2.21,1.41,2.09,0.555,1.77,4,0.619],[3.664,2.35,1.32,1.98,0.46,0.806,4.42,0.751],[3.964,2.81,1.19,3,1.42,2.3,4.42,0.81],[3.37,2.21,1.65,1.82,0.433,0.866,4.05,0.327],[3.685,2.37,1.28,2.09,0.608,0.984,4.04,0.769],[3.904,3.01,1.7,2.38,0.864,1.61,4.08,0.763],[4.09,3.28,1.29,3.08,1.88,1.55,4.52,0.858],[3.853,2.64,1.85,2.37,0.97,1.33,4.3,0.752],[1.472,0.85,2.06,0.849,0.118,0.582,5.08,0],[1.799,0.367,2.74,0.83,0.144,0.562,4.63,0.0509],[1.934,0.599,2.11,0.774,0.12,0.648,3.99,0.14],[1.945,0.761,2.17,0.915,0.153,0.646,4.69,0.0556],[2.215,0.885,2.29,1.15,0.23,0.846,4.11,0.0177],[2.021,0.764,1.98,0.718,0.0976,0.662,4.5,0.135],[2.39,0.703,2.8,1.43,0.25,0.534,4.01,0.00313],[2.353,0.819,2.75,0.939,0.159,0.608,4.44,0.125],[2.511,0.477,2.92,1.03,0.168,0.593,3.96,0.127],[2.62,0.674,2.79,1.23,0.257,0.801,3.92,0.345],[2.729,0.682,2.92,0.946,0.171,0.527,4.37,0.436],[2.798,1.11,2.6,1.6,0.27,0.569,4.12,0.113],[2.856,0.894,3.28,1.28,0.25,0.56,4.1,0.399],[2.986,2.08,1.86,1.61,0.255,0.672,4.19,0.167],[3.13,1.33,2.25,1.77,0.393,1.6,4.08,0.274],[3.169,1.69,2.21,1.91,0.405,0.823,4.09,0.13],[3.194,0.999,3.26,1.54,0.311,0.684,4.02,0.417],[3.29,1.69,2.11,1.62,0.288,0.764,4.14,0.595],[3.404,2.43,1.66,2.19,0.612,1.02,4.01,0.252],[3.42,2.12,1.75,1.7,0.297,0.765,3.97,0.465],[4.05,3.1,1.66,3.17,1.13,2.31,4.1,0.832],[4.064,3.49,0.803,3.37,2.47,1.18,4.84,0.84],[4.072,3.22,1.3,3.69,2.11,1.57,4.28,0.833],[4.075,3.34,1.62,2.81,1.35,2.19,4.24,0.837],[4.077,3.23,1.4,3.35,1.95,2.32,5.11,0.858],[4.082,3.19,1.99,2.96,0.702,2.45,4.04,0.862],[4.09,3.27,0.902,3.61,2.36,2.56,4.63,0.85],[4.109,3.19,1.46,3.56,1.9,2.13,4.41,0.818],[4.113,3.42,1.07,3.64,2.51,2.31,4.72,0.84],[4.117,2.87,2.48,2.61,0.651,2.7,4.11,0.868],[4.135,3.11,1.5,4.05,2.27,2.12,4.04,0.819],[4.135,3.23,1.51,3.93,2.27,1.72,4.74,0.81],[4.144,3.96,1.53,3.24,2.14,2.69,5.48,0.863],[4.148,3.23,1.52,4.02,2.61,1.6,4.22,0.781],[4.151,2.64,1.92,5.1,2.56,1.85,3.94,0.615],[4.158,3.7,1.74,3.05,1.37,2.28,4.8,0.815],[4.149,3.71,0.712,3.54,2.65,1.37,4.87,0.865],[4.169,3.08,1.24,4.55,2.31,2.5,3.97,0.81],[4.173,3.2,3.3,3.01,1,3.05,4.33,0.687],[4.218,3.71,1.79,3.71,2.49,2.57,4.88,0.848],[4.219,3.14,2.48,4.69,2.35,2.86,3.97,0.598],[4.228,3.4,2.62,2.77,0.743,2.71,3.99,0.82],[4.254,3.21,1.39,4.87,2.74,1.95,4.04,0.812],[4.262,3.49,1.74,4.81,2.65,2.4,4.04,0.758],[4.292,3.67,2.61,3.25,1.05,3.28,4.02,0.804],[4.295,4.16,1.24,4.03,2.8,2.38,4.97,0.889],[4.298,3.43,1.7,4.64,2.59,2.41,4.32,0.861],[4.314,4.57,0.96,3.75,2.8,1.92,5.51,0.881],[4.318,3.59,2.6,2.92,1.27,4.47,5.59,0.696],[4.324,3.03,1.85,5.11,2.8,2.54,3.97,0.871],[4.336,3.93,1.9,4.44,2.54,3.11,4.23,0.859],[4.382,3.83,1.25,5.42,3.04,2.66,4.19,0.803],[4.385,4.18,0.965,5.27,3.39,3.38,4.11,0.785],[4.415,4.26,1.6,5.06,2.42,3.68,4.07,0.81],[4.48,3.72,2.73,5.65,3.1,3.36,4.18,0.774],[3.87,2.69,1.68,2.76,1.18,2.47,4.2,0.728],[2.381,0.771,2.9,1.04,0.142,0.623,4.07,0.242],[2.494,0.725,3.1,1.15,0.192,0.675,4.14,0.131],[2.932,2.15,1.39,1.63,0.323,0.963,3.87,0.151],[3.215,1.46,1.85,1.6,0.235,0.793,4.1,0.512],[3.978,3.07,1.44,3.11,1.4,1.5,4.26,0.771],[4.028,3.09,1.08,3.3,2.01,2.15,4.5,0.832],[4.069,3.26,1.64,2.34,0.852,1.83,4.53,0.866],[4.088,3.22,1.24,3.34,2.04,2.28,4.77,0.841],[4.125,3.69,1.65,2.9,0.775,2.79,4.36,0.766],[4.132,3.38,1.76,3.71,2.28,2.22,4.42,0.824],[4.159,3.45,1.58,3.76,2.06,2.1,4.27,0.813],[4.161,3.55,1.01,3.29,2.38,2.78,4.99,0.857],[4.189,4.27,0.852,3.41,2.47,1.64,5.52,0.846],[4.241,4.45,0.512,3.48,2.58,2.73,5.6,0.868],[4.312,3.32,3.26,2.73,0.785,3.39,4.46,0.886],[3.264,2.2,1.47,1.92,0.398,1.06,4.14,0.175],[3.386,2.05,2.03,1.65,0.367,0.976,4.02,0.342],[4.041,2.83,2.14,2.3,0.695,2.24,3.87,0.879],[4.06,3.24,2.18,3.17,1.32,2.59,4.21,0.761],[4.102,3.56,0.761,3.27,2.16,2.54,5.08,0.859],[4.11,3.53,0.832,3.29,2.2,2.44,5.07,0.867],[4.198,3.26,1.19,4.42,2.25,2.75,4.03,0.815],[4.214,4.34,1.22,3.43,2.35,1.86,5.86,0.803],[4.262,3.51,1.35,4.72,2.99,1.85,4.16,0.833],[4.283,3.58,2.85,3.31,1.36,3.15,4.33,0.831],[4.36,3.58,3,2.88,0.88,3.52,4.33,0.836],[4.503,4.57,2.65,3.57,1.59,4.14,4.49,0.877],[3.697,2.72,1.22,2.24,0.592,1.09,4.02,0.679],[3.762,2.28,1.53,2.6,0.788,2.19,4.06,0.751],[4.055,2.84,1.81,3.63,1.96,2.22,4.36,0.848],[1.856,0.44,2.62,0.903,0.179,0.768,null,0.0434],[1.857,0.61,2.1,0.82,0.251,0.556,4.04,0.141],[1.813,0.576,1.79,0.935,0.277,0.642,3.95,0.0307],[1.909,0.0556,2.44,0.615,0.0925,0.405,null,0.43],[2.075,0.433,2.97,0.79,0.126,0.502,4.58,0.102],[2.055,0.577,2.28,0.783,0.132,0.623,4.33,0.113],[2.297,0.489,2.86,1.29,0.23,0.638,3.93,0.0299],[2.265,0.537,2.35,0.998,0.176,0.683,4.24,0.0651],[2.172,0.638,2.39,0.977,0.181,0.68,3.91,0.0273],[2.337,0.655,4.37,1.37,0.282,0.609,4,0.0352],[2.449,0.587,3.25,1.13,0.174,0.421,4.01,0.0681],[2.513,1.32,2.39,1.24,0.243,0.601,3.99,0.388],[2.471,1.25,2.7,1.04,0.167,0.588,4.14,0.11],[2.453,0.763,2.99,0.95,0.168,0.897,3.97,0.218],[2.395,0.364,2.44,1,0.178,0.8,4.21,0.288],[2.365,2.02,4.03,1.72,0.346,0.864,4.1,0.104],[2.366,0.909,2.67,1.2,0.186,0.571,4.1,0.059],[2.606,0.961,2.62,1.2,0.208,0.627,3.93,0.0373],[2.606,0.623,2.81,1.3,0.247,0.522,4,0.146],[2.72,1.43,2.75,1.27,0.335,0.587,4.06,0.0817],[2.135,0.539,5.83,0.866,0.17,0.695,4.08,0.0451],[2.266,0.716,2.33,1.1,0.22,0.655,4.48,0.00919],[2.435,0.788,2.21,1.04,0.173,0.596,4.25,0.266],[2.37,0.943,2.05,0.992,0.19,0.905,4.3,0.188],[2.559,0.859,2.68,1.41,0.259,0.645,4.16,0.0203],[2.611,0.948,2.56,1.22,0.233,0.779,4.22,0.391],[2.587,1.1,2.44,0.977,0.151,0.589,4.71,0.108],[2.656,1.04,3.61,1,0.129,1.03,5.2,0.316],[2.637,1.09,2.85,1.18,0.207,0.563,3.91,0.0653],[2.725,0.985,2.94,1.42,0.247,0.518,4,0.268],[2.737,1.12,2.56,1.52,0.327,0.612,4.37,0.0707],[2.675,1.08,2.89,1.34,0.223,0.503,4.05,0.112],[2.783,0.712,2.77,1.3,0.252,0.618,3.91,0.128],[2.619,0.536,3.2,1.53,0.268,0.483,4.31,0.041],[2.501,0.875,2.84,1.39,0.364,0.645,4.11,0.0361],[2.669,0.898,2.49,1.25,0.244,0.548,4.39,0.389],[2.534,1.58,2.32,1.14,0.194,0.677,4.17,0.113],[2.724,1.2,2.39,1.18,0.226,0.702,4.13,0.237],[2.66,1.02,3.25,1.41,0.258,0.524,4.7,0.059],[3.196,2.06,2.16,1.74,0.307,0.853,3.97,0.433],[3.25,1.79,2.87,1.55,0.248,1.02,4.24,0.441],[3.274,1.49,2.22,1.51,0.268,0.788,4.27,0.597],[3.246,2.08,2.11,1.77,0.382,0.824,4.07,0.445],[3.247,1.72,2.63,1.82,0.525,0.851,4.25,0.325],[3.24,1.46,2.2,1.4,0.263,0.877,5.47,0.493],[1.906,0.571,2.33,1.24,0.262,0.676,4.85,0],[2.234,1.34,2.24,1.45,0.58,0.64,4.04,0.0551],[2.153,0.655,2.51,0.931,0.174,0.703,4.36,0.00701],[2.142,0.116,2.01,0.763,0.131,0.683,4,0.449],[2.097,0.354,2.07,0.963,0.149,0.464,4,0.0768],[2.412,1.21,2.61,1.03,0.174,0.637,4.24,0.105],[2.088,1.74,3.08,1.46,0.398,0.8,4,0.0469],[1.934,0.711,1.91,0.763,0.118,0.506,4,0.138]]},"1":{"k":["stamina","colour","rhythm","read","acc","length"],"p":[[4.117,4.21,1.91,1.47,0.757,0.756,0.449],[3.735,2.75,1.19,1.05,0.425,0.671,0.369],[3.822,3.18,1.34,1.13,0.682,0.667,0.249],[4.133,3.51,1.71,1.36,1.42,0.897,0.544],[3.793,2.97,1.27,1.2,0.345,0.637,0.212],[2.465,1,0.516,0.112,0.0002,0.356,0.0661],[3.858,3,1.3,1.09,0.594,0.741,0.375],[4.26,4.72,2.18,1.69,0.783,0.855,0.691],[2.741,1.81,0.83,0.479,0.0005,0.089,0.121],[3.98,3.09,1.41,1.11,1.43,0.845,0.297],[3.542,2.37,1.08,0.867,0.0189,0.53,0.195],[3.736,2.52,1.15,0.919,0.766,0.666,0.219],[3.68,2.73,1.17,1.01,0.769,0.588,0.235],[4.112,3.7,1.67,1.69,1.82,0.619,0.471],[2.991,1.22,0.552,0.244,0.0223,0.322,0.0601],[3.177,1.75,0.82,0.375,0.244,0.414,0.0583],[3.253,1.71,0.767,0.364,null,0.486,0.178],[3.269,1.81,0.857,0.484,0.0002,0.428,0.207],[3.262,1.75,0.831,0.434,0.03,0.483,0.14],[3.287,1.8,0.881,0.469,0.0187,0.468,0.169],[3.296,1.41,0.694,0.228,0.0829,0.678,0.205],[3.325,1.86,0.846,0.395,0.201,0.609,0.151],[3.362,1.58,0.678,0.262,0.089,0.668,0.104],[3.409,1.92,0.855,0.436,0.362,0.611,0.184],[3.429,2.13,1.02,0.676,0.107,0.501,0.193],[3.466,2.09,0.962,0.5,2.23,0.63,0.132],[3.483,2.37,1.03,0.886,0.128,0.389,0.147],[3.51,1.99,0.926,0.611,0.353,0.647,0.119],[3.533,2.11,0.986,0.558,0.249,0.669,0.197],[3.542,2.42,1.1,0.967,0.112,0.414,0.322],[3.588,2.49,1.12,0.942,0.14,0.541,0.21],[3.587,2.27,1.1,0.779,0.02,0.638,0.252],[3.618,2.78,1.2,1.08,0.107,0.436,0.242],[3.648,2.53,1.14,1,0.248,0.577,0.343],[3.657,2.87,1.31,1.12,0.176,0.413,0.29],[3.686,3.11,1.35,1.11,0.0625,0.627,0.316],[3.72,2.91,1.35,0.982,0.295,0.597,0.201],[3.739,3.07,1.31,1.09,0.0691,0.605,0.286],[3.748,2.92,1.31,1.2,0.358,0.593,0.321],[3.763,2.59,1.22,0.824,0.572,0.746,0.313],[3.777,3.24,1.53,1.26,0.366,0.521,0.34],[3.781,3.11,1.37,1.18,0.381,0.579,0.236],[3.785,3.09,1.25,1.2,0.125,0.622,0.291],[3.844,2.74,1.19,0.921,0.688,0.744,0.361],[3.851,3.38,1.44,1.4,0.319,0.588,0.53],[3.893,3.52,1.48,1.37,0.165,0.618,0.648],[3.897,3.27,1.32,1.24,1.15,0.711,0.297],[3.905,3.49,1.54,1.31,0.219,0.692,0.293],[3.914,2.9,1.28,1.06,1.83,0.319,0.201],[3.927,3.6,1.67,1.28,0.0835,0.634,0.596],[3.939,3.73,1.58,1.33,0.647,0.573,0.318],[3.967,3.76,1.76,1.61,0.201,0.638,0.521],[3.974,3.71,1.64,1.67,0.402,0.701,0.429],[3.975,3.67,1.68,1.53,0.58,0.723,0.329],[3.986,3.61,1.92,1.18,0.0652,0.75,0.689],[4.009,3.52,1.53,1.56,1.28,0.802,0.514],[4.014,3.75,1.69,1.33,0.798,0.76,0.393],[4.031,4.05,1.72,1.33,0.574,0.741,0.339],[4.031,3.65,1.64,1.99,0.509,0.743,0.658],[4.055,3.72,1.8,1.41,1.22,0.801,0.688],[4.065,3.99,1.79,1.89,0.378,0.739,0.508],[4.068,4.02,1.94,1.24,1.12,0.777,0.511],[4.076,4.23,1.91,1.3,0.637,0.772,0.312],[4.091,4.29,1.91,1.68,0.567,0.619,0.529],[4.102,3.48,1.59,1.63,1.52,0.859,0.556],[4.108,3.87,1.76,2.08,0.552,0.783,0.669],[4.117,4.27,1.72,1.77,0.882,0.626,0.232],[4.12,3.13,1.53,0.987,1.89,0.876,0.604],[4.123,4.05,1.95,1.77,0.409,0.801,0.754],[4.154,4.1,1.91,2.12,0.641,0.773,0.506],[4.166,3.89,1.84,1.67,1.67,0.676,0.494],[4.186,4.25,1.98,1.57,0.749,0.847,0.71],[4.189,4.47,2.17,1.55,0.646,0.803,0.61],[4.203,4.48,1.94,1.7,0.766,0.851,0.673],[4.213,4.36,1.99,1.83,0.96,0.844,0.517],[4.218,4.3,1.98,1.67,0.8,0.92,0.603],[4.248,4.49,2.19,1.5,1.15,0.886,0.684],[4.255,4.63,2.15,2.07,0.803,0.789,0.59],[4.27,4.77,2.31,1.38,0.776,0.88,0.671],[4.29,4.83,2.18,1.59,1.04,0.884,0.573],[4.299,4.72,2.06,1.86,1.41,0.806,0.57],[4.308,4.44,1.94,1.8,2.28,0.808,0.47],[4.328,4.48,1.95,2.59,1.03,0.877,0.651],[3.367,2.2,0.997,0.636,0.00291,0.351,0.119],[3.575,2.58,1.14,1.05,0.35,0.482,0.196],[3.67,3.19,1.22,1.18,0.583,0.468,0.18],[3.69,2.8,1.19,0.98,0.0409,0.631,0.2],[3.706,2.94,1.28,1.12,0.0718,0.549,0.227],[3.726,2.66,1.17,1.02,0.596,0.622,0.429],[3.787,3.19,1.43,1.19,0.0798,0.502,0.34],[3.796,3.21,1.4,1.01,0.0478,0.648,0.247],[3.802,3.14,1.33,1.16,0.725,0.613,0.475],[3.852,3.31,1.39,1.22,0.171,0.677,0.458],[3.881,3.43,1.35,1.29,0.444,0.673,0.512],[3.886,3.21,1.32,1.23,1.02,0.727,0.372],[3.923,3.55,1.58,1.23,0.115,0.698,0.468],[3.926,3.67,1.6,1.36,0.155,0.69,0.367],[3.951,3.81,1.61,1.47,0.465,0.671,0.377],[3.958,3.71,1.74,1.34,0.917,0.691,0.324],[3.981,3.72,1.57,1.28,1.17,0.762,0.343],[3.992,3.99,1.61,1.5,0.566,0.611,0.221],[3.997,2.77,1.3,1.12,1.39,0.893,0.449],[4.019,3.84,1.8,1.32,0.169,0.801,0.514],[4.036,3.9,1.71,1.77,0.547,0.761,0.484],[4.05,3.68,1.65,1.34,1.17,0.88,0.604],[4.07,3.99,1.76,1.3,1.18,0.768,0.317],[3.809,3.17,1.39,1.09,0.0409,0.681,0.378],[3.817,3.56,1.48,1.15,0.606,0.449,0.0676],[3.832,3.03,1.28,1.21,0.282,0.748,0.195],[3.842,3.35,1.49,1.06,0.238,0.644,0.335],[3.856,3.45,1.46,1.29,0.493,0.559,0.588],[3.868,3.24,1.41,1.19,0.158,0.727,0.397],[3.884,3.47,1.53,1.27,0.231,0.639,0.383],[3.933,3.57,1.67,1.43,0.251,0.663,0.449],[3.945,3.62,1.59,1.41,0.438,0.67,0.409],[3.946,3.68,1.59,1.3,0.611,0.703,0.291],[4.041,3.98,1.93,1.24,0.288,0.777,0.579],[4.132,4.15,1.9,1.73,0.855,0.746,0.661],[3.845,3.33,1.42,1.24,0.119,0.657,0.419],[3.877,3.45,1.49,1.34,0.337,0.631,0.262],[1.816,1.54,0.613,0.274,null,0,0.058],[1.91,0.922,0.432,0.0792,null,0.184,0.221],[2.262,1.33,0.647,0.301,0.0004,0.0638,0.183],[2.167,0.694,0.319,0.0765,null,0.107,0.096],[2.232,0.893,0.414,0.117,null,0.152,0.156],[2.206,1.01,0.477,0.177,null,0.042,0.172],[2.254,1.51,0.61,0.374,null,0.0503,0.177],[2.16,0.7,0.36,0.0777,0.204,0.000577,0.0012],[2.941,1.21,0.518,0.347,0.577,0.306,0.113],[2.963,0.9,0.392,0.149,0.787,0.498,0.05],[2.891,0.925,0.471,0.12,0.000142,0.475,0.135],[2.941,1.08,0.481,0.21,0.0015,0.353,0.132],[2.943,0.954,0.485,0.134,null,0.427,0.171],[2.963,1.75,0.811,0.466,null,0.171,0.127],[2.951,1.36,0.664,0.257,null,0.268,0.121],[2.902,1.56,0.748,0.342,0.0289,0.109,0.147],[2.922,0.994,0.46,0.148,0.124,0.445,0.154],[2.943,1.72,0.841,0.407,null,0.132,0.16],[1.803,0.897,0.355,0.146,null,0.192,0.15],[2.208,0.856,0.406,0.113,null,0.0219,0.0655],[1.909,0.827,0.473,0.0857,null,0.21,0.0354],[1.918,0.945,0.469,0.151,null,0.204,0.197],[1.624,0.757,0.39,0.0593,0.0001,0.0176,0.0403],[1.901,0.92,0.46,0.171,null,0.184,0.139]]},"2":{"k":["move","hyper","dash","pace","precision","read","acc","length"],"p":[[4.162,7.48,0.361,0.178,6.98,4.23,0.79,0.984,0.553],[3.698,5.09,0.295,0.173,5.47,4.06,0.657,0.818,0.127],[2.891,2.26,0.0804,0.145,3.01,3.15,0.268,0.816,0.0889],[3.971,6.17,0.345,0.196,6.26,4.36,0.737,0.935,0.26],[3.571,4.52,0.301,0.205,4.79,4.08,0.575,0.76,0.0573],[3.502,4.31,0.249,0.166,5.13,4.04,0.597,0.708,0.0628],[2.993,2.89,0.164,0.159,3.6,3.62,0.434,0.489,0.0608],[3.279,3.19,0.133,0.161,4.06,3.57,0.369,0.886,0.114],[3.76,5.47,0.326,0.145,5.97,4.08,0.677,0.843,0.235],[3.302,4.04,0.16,0.148,3.67,4,0.703,0.696,0.162],[3.553,4.26,0.279,0.201,4.94,3.99,0.592,0.819,0.0282],[2.968,2.68,0.0226,0.252,3,3.78,0.342,0.721,0.0366],[2.902,2.19,0.101,0.149,3,3.37,0.354,0.583,0.0455],[2.903,1.95,0.00322,0.0118,2.55,3.78,0.258,0.947,0.229],[3.068,2.74,0.12,0.158,3.59,3.49,0.334,0.675,0.0266],[3.131,2.8,0.101,0.187,3.34,4.05,0.412,0.761,0.0354],[3.142,2.81,0.126,0.192,3.45,3.98,0.433,0.734,0.0183],[3.294,3.66,0.163,0.178,5.34,3.85,0.479,0.672,0.0862],[3.231,2.93,0.0957,0.152,4.37,3.28,0.492,0.87,0.0207],[3.237,3.09,0.102,0.189,3.74,3.56,0.373,0.862,0.0724],[3.248,2.81,0.00304,0.072,2.83,3.96,0.449,0.983,0.387],[3.312,3.18,0.125,0.162,4.13,3.61,0.374,0.93,0.112],[3.303,3.37,0.016,0.116,2.84,4.02,0.525,0.902,0.244],[3.375,4.24,0.19,0.163,4.73,3.9,0.577,0.744,0.135],[3.369,3.09,0.0589,0.216,3.3,3,0.25,0.768,0.0724],[3.367,3.53,0.156,0.211,3.81,3.82,0.475,0.854,0.0414],[3.405,4.06,0.0679,0.207,3.96,3.44,0.246,0.758,0.0415],[3.403,3.47,0.123,0.194,4.11,3.97,0.46,0.956,0.129],[3.428,3.87,0.067,0.224,3.61,3.8,0.352,0.778,0.0297],[3.446,3.96,0.208,0.184,4.81,3.95,0.562,0.752,0.0516],[3.483,3.94,0.153,0.163,4.31,4.12,0.614,0.844,0.0985],[3.489,3.99,0.182,0.165,4.59,3.98,0.549,0.833,0.0931],[3.5,4.01,0.157,0.155,3.85,4.1,0.595,0.921,0.182],[3.532,4.14,0.199,0.168,4.71,3.9,0.583,0.903,0.117],[3.542,4.08,0.197,0.161,4.57,4.08,0.737,0.781,0.0774],[3.54,3.68,0.137,0.163,3.71,4.06,0.691,1,0.204],[3.551,3.8,0.152,0.245,3.77,3.89,0.35,0.855,0.00889],[3.565,4.15,0.202,0.196,4.76,3.96,0.567,0.947,0.113],[3.59,4.15,0.263,0.149,4.48,3.99,0.685,0.818,0.188],[3.595,4.28,0.185,0.19,4.97,3.87,0.618,0.912,0.208],[3.598,4.68,0.269,0.168,5.01,4.05,0.624,0.808,0.0898],[3.63,3.84,0.242,0.144,4.07,3.91,0.578,0.95,0.172],[3.606,4.43,0.31,0.206,4.69,4.17,0.557,0.865,0.0509],[3.618,4.61,0.0384,0.228,4,null,0.0292,0.867,0.0185],[3.641,4.95,0.308,0.141,6.24,4.08,0.664,0.784,0.0936],[3.653,4.6,0.272,0.176,4.99,4.07,0.607,0.891,0.0966],[3.663,4.69,0.247,0.147,5.1,4.02,0.626,0.905,0.183],[3.677,4.82,0.265,0.165,5.27,4,0.623,0.866,0.13],[3.697,4.89,0.0361,0.245,4.3,null,0.0856,0.858,0.0436],[3.734,4.95,0.252,0.144,5.41,3.95,0.639,0.869,0.188],[3.751,5,0.248,0.16,5.02,4.05,0.75,0.9,0.14],[3.76,5.45,0.297,0.167,5.71,4.53,0.829,0.803,0.201],[3.806,5.47,0.33,0.159,5.91,4.13,0.675,0.869,0.14],[3.822,5.5,0.264,0.14,5.45,4.14,0.685,0.883,0.324],[3.825,5.66,0.304,0.14,6.01,4.14,0.712,0.887,0.261],[3.832,5.56,0.305,0.136,5.75,4.11,0.693,0.913,0.163],[3.837,5.7,0.348,0.132,5.94,4.13,0.689,0.868,0.174],[3.843,5.92,0.379,0.148,6.35,4.28,0.719,0.807,0.0873],[3.869,5.46,0.306,0.156,5.49,4.15,0.828,0.874,0.246],[3.876,6.29,0.391,0.109,6.98,4.3,0.759,0.802,0.15],[3.882,5.96,0.358,0.141,6.16,4.21,0.714,0.893,0.244],[3.894,5.84,0.318,0.141,6.14,4.13,0.704,0.905,0.313],[3.897,5.81,0.269,0.187,6.61,4.65,0.915,0.881,0.109],[3.902,6.26,0.349,0.133,6.31,4.29,0.744,0.91,0.212],[3.917,6.03,0.357,0.129,6.17,4.27,0.853,0.923,0.164],[3.918,6.01,0.289,0.105,6,4.14,0.707,0.948,0.305],[3.932,6.21,0.314,0.11,6.51,4.22,0.733,0.92,0.333],[3.938,6.13,0.359,0.151,6.17,4.35,0.732,0.948,0.145],[3.945,5.96,0.331,0.134,6.25,4.17,0.715,0.944,0.21],[3.954,5.91,0.305,0.119,6,4.12,0.712,0.989,0.558],[3.956,6.07,0.308,0.111,6.16,4.16,0.756,0.947,0.426],[3.959,6.25,0.312,0.123,6.5,4.27,0.748,0.937,0.432],[3.969,6.18,0.268,0.183,7.28,4.36,0.907,0.922,0.214],[3.98,6.19,0.339,0.124,6.62,4.07,0.871,1,0.372],[3.987,6.56,0.377,0.105,6.71,4.29,0.764,0.955,0.281],[3.996,6.47,0.343,0.102,6.42,4.22,0.734,0.949,0.249],[4.008,6.77,0.373,0.0967,6.95,4.21,0.767,0.935,0.283],[4.023,6.89,0.395,0.113,7.05,4.21,0.754,0.939,0.305],[4.029,6.55,0.341,0.0883,6.54,4.21,0.79,0.977,0.472],[4.049,6.66,0.352,0.0922,6.4,4.17,0.73,0.984,0.609],[4.074,6.76,0.333,0.0927,6.56,4.23,0.767,0.969,0.506],[4.087,6.81,0.34,0.0972,6.84,4.27,0.832,0.979,0.41],[4.097,6.78,0.33,0.149,6.75,4.63,0.841,0.951,0.3],[4.111,7.14,0.359,0.104,7.09,4.47,0.796,0.974,0.45],[4.121,7,0.32,0.1,6.82,4.17,0.877,0.97,0.435],[4.126,7.43,0.379,0.137,7.32,5.3,0.857,0.946,0.262],[4.145,7.36,0.365,0.0851,7.26,4.27,0.922,0.959,0.445],[4.163,7.22,0.365,0.0901,6.96,4.28,0.919,0.986,0.523],[4.167,7.91,0.383,0.146,8.41,4.48,0.918,0.905,0.207],[4.203,7.86,0.384,0.0726,7.72,4.33,0.818,0.976,0.49],[4.214,7.7,0.349,0.0831,7.31,4.45,0.811,0.987,0.601],[4.226,7.97,0.372,0.0898,7.71,4.89,0.839,0.969,0.577],[4.24,7.97,0.374,0.121,7.81,4.87,0.872,0.969,0.475],[4.253,8.18,0.385,0.0792,7.7,4.48,0.828,0.983,0.586],[4.26,8.26,0.386,0.108,8.59,4.65,0.97,0.923,0.332],[4.277,8.36,0.382,0.122,8.3,4.4,0.907,0.953,0.478],[4.29,8.44,0.384,0.125,7.91,4.75,0.856,0.983,0.568],[4.3,8.41,0.384,0.126,7.84,4.8,0.846,0.986,0.616],[4.305,8.31,0.391,0.173,7.58,4.55,0.95,0.985,0.609],[4.326,8.71,0.396,0.112,7.89,4.77,0.854,0.983,0.632],[4.339,9.02,0.427,0.138,8.69,5.07,0.894,0.983,0.446],[4.353,8.83,0.413,0.128,8.35,5.02,0.851,0.989,0.653],[4.391,8.92,0.393,0.143,8.28,5.22,1,0.991,0.653],[3.466,4.36,0.146,0.238,3.64,3.82,0.499,0.737,0.0236],[3.581,4.28,0.234,0.166,4.93,3.95,0.592,0.959,0.144],[3.627,4.64,0.257,0.139,5.16,3.91,0.611,0.847,0.122],[3.679,5.46,0.0388,0.237,4.71,4,0.0704,0.854,0.0159],[3.776,4.86,0.249,0.166,4.85,4.05,0.774,0.939,0.198],[3.785,5.16,0.268,0.161,5.44,4.02,0.656,0.945,0.373],[3.82,5.46,0.346,0.135,5.94,4.19,0.746,0.908,0.127],[3.907,6.03,0.346,0.117,6.39,4.27,0.759,0.892,0.234],[4.099,6.64,0.338,0.11,6.53,4.17,0.899,0.962,0.502],[4.192,7.43,0.376,0.0938,7.17,4.33,0.944,0.975,0.563],[3.713,5.21,0.312,0.169,5.58,4.28,0.735,0.793,0.0751],[3.729,5.11,0.274,0.149,5.45,4.03,0.658,0.886,0.167],[3.801,6.18,0.356,0.155,6.57,4.71,0.792,0.758,0.0875],[4.042,6.93,0.356,0.107,6.74,4.25,0.809,0.934,0.346],[4.057,6.34,0.329,0.13,6.45,4.8,0.948,1,0.271],[4.176,7.56,0.348,0.0932,7.42,4.38,0.838,0.989,0.523],[3.743,4.9,0.262,0.132,5.14,4.08,0.634,0.929,0.143],[1.556,1.13,null,null,1.52,3.04,null,0.127,0.0599],[1.476,1.1,null,null,1.37,3.17,null,0.0618,0.165],[1.621,1.45,null,0.0923,2.1,3.21,null,0.686,0.0384],[2.34,1.72,null,0.0428,2.48,3.26,0.218,0.503,0.148],[2.317,1.56,null,0.0437,2.27,3.36,0.254,0.576,0.056],[2.288,1.57,0.0633,0.146,2.34,3.13,0.204,0.538,0.0252],[2.447,1.48,null,null,2.51,3.62,0.292,0.677,0.0249],[2.397,1.66,null,0.125,2.43,3.68,0.344,0.407,0.00407],[2.478,2.09,0.00553,0.0834,2.29,4.05,0.325,0.647,0.135],[2.327,1.06,null,0.114,1.44,3.19,0.0381,0.956,0.0314],[2.445,1.9,0.0604,0.142,2.7,3.6,0.306,0.436,0.063],[2.492,1.43,null,0.111,2.43,2.95,0.341,0.994,0.0454],[2.422,1.8,null,0.0173,2.47,3.77,0.156,0.379,0.183],[2.5,2.03,0.0508,0.141,2.68,3.39,0.281,0.476,0.112],[2.483,1.94,0.0784,0.0559,2.5,3.64,0.309,0.606,0.0745],[2.395,1.46,null,0.0301,1.7,3.79,0.23,0.702,0.215],[2.472,2.17,0.0671,0.13,2.64,4.01,0.295,0.41,0.156],[2.426,2.1,0.111,0.131,2.66,3.59,0.328,0.406,0.0752],[2.439,1.67,0.087,0.172,2.63,3.28,0.356,0.381,0.0127],[2.466,2.57,0.0479,0.121,3.01,4.14,0.454,0.411,0.0784],[2.436,1.29,null,0.0468,1.68,3.76,0.204,0.653,0.0243],[2.792,2.43,0.101,0.151,3.17,3.56,0.305,0.364,0.0433],[2.78,1.81,0.0911,0.138,2.58,3.3,0.347,0.745,0.117],[2.771,1.82,0.00212,0.0279,2.24,3.81,0.26,0.838,0.208],[2.867,1.92,0.0677,0.134,2.65,3.33,0.267,0.741,0.0825],[2.846,2.93,0.137,0.144,3.45,3.75,0.679,0.541,0.135],[2.762,1.71,0.028,0.144,2.39,3.41,0.206,0.805,0.0758],[2.787,1.61,null,0.0106,2.39,3.66,0.274,0.994,0.0972],[2.871,2,0.0512,0.0673,2.19,3.81,0.32,0.854,0.244],[1.749,1.56,null,null,2.23,3,null,0.871,0.122],[1.746,1.87,0.34,0.095,2.7,3.62,0.8,0.639,0.0829]]},"3":{"k":["stream@7","chordstream@7","bracketing@7","stamina@7","ln@7","jackspeed@7","chordjack@7","stream@4","jumpstream@4","handstream@4","stamina@4","ln@4","jackspeed@4","chordjack@4","technical@4"],"p":[[3.802,19.6,20.9,26.5,25.7,0,14.9,21.7,null,null,null,null,null,null,null,null],[2.773,null,null,null,null,null,null,null,12.9,12.6,8.26,13.6,0,7.9,8.9,14.2],[4.09,null,null,null,null,null,null,null,29.3,29.2,27.8,30.9,8.34,20.9,26,30.7],[4.014,null,null,null,null,null,null,null,27.4,29.2,28.3,29.9,6.96,21.2,25.8,29.7],[3.865,null,null,null,null,null,null,null,26.3,27.8,27.4,28.3,4.28,19.4,24.2,27.3],[4.042,null,null,null,null,null,null,null,28.6,27.6,24.6,30.2,7.89,17.4,22.8,30.2],[4.108,null,null,null,null,null,null,null,29.6,29.5,28,31.4,8.13,19.7,25.9,31.2],[3.973,null,null,null,null,null,null,null,27.3,27.6,24.9,29.1,6.8,21.6,25.1,28.9],[4.063,null,null,null,null,null,null,null,29.9,32.3,31.8,32.9,8.01,23.8,30.8,32.4],[4.125,null,null,null,null,null,null,null,29.5,28.8,26.5,31.3,8.18,18.3,24,31.2],[3.737,null,null,null,null,null,null,null,22.1,22.3,19,23.9,5.36,13.2,16.9,23.8],[3.719,null,null,null,null,null,null,null,21.3,22.7,19.3,23.5,3.64,15.7,19.3,23.3],[3.972,null,null,null,null,null,null,null,25,26.5,24.3,27.1,6.84,18.9,23,27],[4.133,null,null,null,null,null,null,null,29.4,29,27,31.9,7.82,19,26.5,31.7],[4.368,28.5,29.1,38,38,9.72,15.9,23.9,null,null,null,null,null,null,null,null],[4.064,null,null,null,null,null,null,null,28.5,28.6,26.3,30.3,7.99,20.4,24.6,30.1],[4.071,null,null,null,null,null,null,null,27.9,27.2,25.5,30.2,7.86,17.4,22.9,30.1],[3.948,null,null,null,null,null,null,null,25,24.7,22.1,26.5,6.54,15.7,19.6,26.4],[3.735,null,null,null,null,null,null,null,21.6,22.7,19.7,23.8,5.85,14.4,18.2,23.5],[4.03,null,null,null,null,null,null,null,27.1,26.4,24.8,29,7.51,16.1,21.4,28.9],[3.938,null,null,null,null,null,null,null,24.7,23.8,21.7,26.4,6.41,15.2,19.1,26.3],[4.056,null,null,null,null,null,null,null,27.7,27.5,25.6,29.8,7.81,17.3,22.5,29.6],[4.062,null,null,null,null,null,null,null,28.4,28.4,26,29.8,8.26,20.4,26.4,29.8],[4.141,null,null,null,null,null,null,null,29.5,28.8,26.4,31.3,8.4,18.7,24.3,31.2],[3.966,null,null,null,null,null,null,null,25.7,26.7,24.2,27.5,7.12,18.9,23.6,27.4],[3.673,null,null,null,null,null,null,null,19.9,22.1,19.2,21.9,2.79,14.6,17.3,22],[3.506,null,null,null,null,null,null,null,19.5,20.8,19.2,20.9,0.743,13.4,16.9,21.2],[3.633,null,null,null,null,null,null,null,20.9,22.6,20.1,22.3,0.187,14.4,17.2,22.6],[3.708,null,null,null,null,null,null,null,23.9,25.6,24.7,25.3,0.0184,16.7,20.4,25.5],[3.672,null,null,null,null,null,null,null,22.7,24.2,22.8,24.2,2.14,15.7,20.5,24.3],[3.78,null,null,null,null,null,null,null,24.8,26.6,24.7,26.2,0.517,17.5,23.3,25.7],[3.824,null,null,null,null,null,null,null,23.5,25.2,22.2,25.2,6.46,16.9,20.3,25.1],[3.802,null,null,null,null,null,null,null,23,25.6,22.8,25.5,1.03,18.6,23.5,25.1],[3.729,null,null,null,null,null,null,null,23.7,24.5,22.3,25.1,3.4,17.1,22.8,24.8],[3.873,null,null,null,null,null,null,null,25,26.6,24.7,27,6.47,18.2,22.9,26.8],[3.618,null,null,null,null,null,null,null,21.7,23.3,23.1,24.6,0,19.1,24.8,23.3],[3.888,null,null,null,null,null,null,null,24.5,26.6,22.9,26.5,6.34,18.6,23,26.1],[3.824,null,null,null,null,null,null,null,27.4,26.1,24.5,29.2,6.3,19.1,22.8,29.1],[3.846,null,null,null,null,null,null,null,25.5,27.6,25.9,27.6,4.41,19.3,26.1,27.3],[3.872,null,null,null,null,null,null,null,26.5,27.7,26.5,28,6.34,18.9,24.7,27.4],[3.93,null,null,null,null,null,null,null,25.9,28.5,27.2,28.2,4.9,20.5,25.6,27.9],[3.94,null,null,null,null,null,null,null,28.9,28.1,26.5,31.6,7.99,19.8,25.3,31.4],[3.751,null,null,null,null,null,null,null,23,22.9,20,25.2,5.89,16.1,18,25],[3.949,null,null,null,null,null,null,null,25.6,25.8,24.3,27.2,7.34,17.1,21.6,27.1],[3.955,null,null,null,null,null,null,null,26.2,27,25.2,27.8,6.66,19.8,23.4,27.6],[3.855,null,null,null,null,null,null,null,26.6,26.3,23.8,28.5,6.89,17.7,24.3,28.4],[3.966,null,null,null,null,null,null,null,26.4,27.6,24.9,28.4,7.21,20.1,25.1,28],[3.948,null,null,null,null,null,null,null,28,26.4,24.8,30.4,7.8,17.5,22.1,30.3],[3.959,null,null,null,null,null,null,null,26.8,27.6,24.7,28.8,6.85,19.6,23.4,28.5],[3.986,null,null,null,null,null,null,null,26.8,28.3,25.8,28.7,6.66,19.7,24.8,28.1],[3.99,null,null,null,null,null,null,null,27,27.9,26.1,28.9,6.75,21.7,27.4,28.8],[4.006,null,null,null,null,null,null,null,27.5,28,26.6,29.3,7.92,19.5,23.6,29.2],[3.977,null,null,null,null,null,null,null,26.9,28,27.3,29.2,6.89,20,24.8,28.8],[3.95,null,null,null,null,null,null,null,27.7,28.2,27,29.6,6.11,21.3,25.5,29.2],[3.844,null,null,null,null,null,null,null,26.7,26.5,23,28.7,6.63,18.3,22.6,28.6],[4.004,null,null,null,null,null,null,null,27.7,30.6,30.4,30.7,6.09,23.3,29.3,29],[4.021,null,null,null,null,null,null,null,28.9,30.5,30,31.3,6.23,22.9,29,30.1],[4.042,null,null,null,null,null,null,null,29,31.8,31.6,31.6,6.79,23.2,30,30.6],[4.062,null,null,null,null,null,null,null,28.1,27.7,25.1,30,7.77,18.6,23.3,29.9],[4.031,21.4,22.3,28.7,28.1,7.42,13.1,24.1,null,null,null,null,null,null,null,null],[3.985,null,null,null,null,null,null,null,27.8,27.9,26.3,30.5,6.64,19.1,24.7,30.3],[3.907,null,null,null,null,null,null,null,28.1,27.2,25.4,29.8,7.97,17.3,22.8,29.6],[4.073,null,null,null,null,null,null,null,28.9,28.7,26.9,30.6,8.26,18.1,23.8,30.5],[4.09,null,null,null,null,null,null,null,29.4,29.2,28.2,31.3,8.08,20.2,24.6,31.1],[4.083,null,null,null,null,null,null,null,28.6,28.4,27,30.5,7.92,19.7,24,30.5],[4.092,null,null,null,null,null,null,null,29.1,29.5,27.6,30.7,8.29,20,24.7,30.4],[4.1,null,null,null,null,null,null,null,29.3,28.9,27.2,31.1,8.41,18.5,24.4,31],[4.106,null,null,null,null,null,null,null,28.8,29.4,27.5,30.3,8.06,20.5,26.2,30.2],[4.086,24.7,25.6,32.6,31.9,6.86,14.2,27.6,null,null,null,null,null,null,null,null],[4.11,null,null,null,null,null,null,null,29.6,29.6,27.9,31.4,8.42,20.7,25.9,31.3],[4.075,null,null,null,null,null,null,null,29.1,29.2,27.4,31.5,7.5,22.6,29.9,31.2],[3.898,null,null,null,null,null,null,null,27.9,27.8,25.1,29.2,7.15,18.3,23.3,29.1],[4.073,null,null,null,null,null,null,null,29.5,28.4,25.6,31,8.04,17.9,23.4,30.9],[4.129,null,null,null,null,null,null,null,29.9,29.2,27.6,31.6,8.49,19.2,24.8,31.5],[4.036,null,null,null,null,null,null,null,28.1,28.6,27.1,29.8,7.72,20,24.1,29.7],[4.132,null,null,null,null,null,null,null,29.8,30.3,28.1,31.5,8.61,24,29.8,31.3],[4.116,null,null,null,null,null,null,null,29.5,28.6,26.8,31.2,8.36,19.1,24.8,31.1],[4.138,null,null,null,null,null,null,null,30,33,32.6,33,8.68,24.1,31.8,32],[4.142,null,null,null,null,null,null,null,29.9,30.5,29.5,31.7,8.33,20.5,26.6,31.4],[3.993,null,null,null,null,null,null,null,28.5,27.7,24.6,30.4,7.77,17.1,22.9,30.3],[4.106,null,null,null,null,null,null,null,29.7,29.7,28.9,31.7,8.2,21.7,27.1,31.5],[4.145,null,null,null,null,null,null,null,31.6,33.8,33.1,34.4,8.1,27.1,33,33.6],[4.157,null,null,null,null,null,null,null,30.2,30.5,28.7,31.9,8.54,19,25.3,31.8],[4.066,null,null,null,null,null,null,null,29.3,28.6,26.2,31.2,7.98,18.4,24.4,31.1],[4.167,null,null,null,null,null,null,null,30.3,31.7,30.9,32.3,8.48,20.7,26.5,31.9],[4.166,null,null,null,null,null,null,null,30.3,30.1,28.9,32.1,8.51,20.1,25.9,31.9],[4.167,null,null,null,null,null,null,null,31.8,31.8,31.4,33.5,8.89,22.2,27.8,33.3],[4.107,null,null,null,null,null,null,null,29.5,29.7,28.4,31.3,8.31,19.4,26.9,31.2],[4.171,null,null,null,null,null,null,null,30.3,30.9,30.1,32.1,8.74,23.7,29.2,31.9],[4.177,26.3,27.5,36.9,36,8.33,16.9,30.1,null,null,null,null,null,null,null,null],[4.188,null,null,null,null,null,null,null,30.3,32.2,31.2,33.4,8.76,25.2,32,33],[4.01,27.4,24.3,31.8,30.2,5.86,14.4,27,null,null,null,null,null,null,null,null],[4.15,26.8,27,36,36.1,8.76,15,27.9,null,null,null,null,null,null,null,null],[4.193,26.5,25.2,32.3,31.5,8.44,14.8,28,null,null,null,null,null,null,null,null],[4.176,null,null,null,null,null,null,null,30.6,30.2,28.9,32.5,8.61,19.7,26,32.3],[4.205,null,null,null,null,null,null,null,32.7,33.8,33.3,35.6,9.28,24.1,31.7,35],[4.211,null,null,null,null,null,null,null,32.3,32.6,31.7,34.4,8.91,23.2,31.7,34.4],[4.205,27.8,29.8,37.9,37.5,7,16.9,26.8,null,null,null,null,null,null,null,null],[4.165,24.5,25.1,33.5,32.8,6.84,14.1,24.6,null,null,null,null,null,null,null,null],[4.227,null,null,null,null,null,null,null,31.7,31.5,30.2,34,8.9,21.4,29.1,33.8],[4.227,25.7,27.3,34,33.6,8.62,14.8,27.1,null,null,null,null,null,null,null,null],[4.208,26.3,25.6,32.7,31.9,8.34,14,23.6,null,null,null,null,null,null,null,null],[4.182,null,null,null,null,null,null,null,32.1,32.8,32.2,34.9,8.88,25.5,31.8,34.5],[4.234,27,27.7,36.5,35.9,8.94,15.8,25.8,null,null,null,null,null,null,null,null],[4.268,null,null,null,null,null,null,null,34,36,35.8,37.3,9.74,29.1,35.4,36.4],[4.27,28.2,27.5,35.8,35.5,9.14,16,29.6,null,null,null,null,null,null,null,null],[4.284,28.3,27.9,36.2,35.6,9.2,15.5,23.2,null,null,null,null,null,null,null,null],[4.299,28.5,28.2,36.9,36.8,9.53,16.3,29.7,null,null,null,null,null,null,null,null],[4.316,28.2,28.7,37.3,37,9.68,16.1,28.9,null,null,null,null,null,null,null,null],[4.34,30.8,30.5,39,38.7,9.35,17.6,30.3,null,null,null,null,null,null,null,null],[4.365,29.1,30,38.9,38.7,10.4,17,26.5,null,null,null,null,null,null,null,null],[4.376,29.3,30.1,38.8,38.6,9.91,17.1,28.9,null,null,null,null,null,null,null,null],[4.385,31.1,31,39.4,39.2,10.2,17.6,32.3,null,null,null,null,null,null,null,null],[4.41,32.3,32,40.1,39.8,10.5,18.7,33.9,null,null,null,null,null,null,null,null],[4.419,32.3,31.8,40.2,39.9,10,18.6,33.9,null,null,null,null,null,null,null,null],[4.407,29.5,30.5,39,38.7,8.99,16.6,25.3,null,null,null,null,null,null,null,null],[1.164,null,null,null,null,null,null,null,4.05,3.58,2.1,4.13,0.212,1.65,1.87,4.29],[2.679,null,null,null,null,null,null,null,10.7,11.4,5.54,11.3,1.27,6.08,6.89,11.9],[2.72,null,null,null,null,null,null,null,11.3,11.6,7.61,12.3,0.52,6.5,7.78,12.6],[2.677,null,null,null,null,null,null,null,14.1,13.9,10.4,14.2,0.392,7.45,9.03,14.7],[2.347,null,null,null,null,null,null,null,7.78,7.89,4.13,8.38,0.39,3.85,4.75,8.74],[2.724,null,null,null,null,null,null,null,14.7,15,9.9,15.8,0.804,8.98,10.8,16.4],[2.53,null,null,null,null,null,null,null,8.63,9.26,4.51,9.41,1.2,4.79,5.67,9.43],[2.57,null,null,null,null,null,null,null,11.3,11.3,6.26,12,0.968,5.54,7.26,12.2],[2.376,null,null,null,null,null,null,null,7.21,7.7,3.96,7.75,0.614,4.15,4.69,8.2],[2.538,null,null,null,null,null,null,null,10,10.2,5.21,10.6,0.794,5.68,6.25,11],[2.454,null,null,null,null,null,null,null,9.58,9.48,5.29,10.4,0.725,5.41,5.91,10.6],[2.869,null,null,null,null,null,null,null,14.7,15.5,12.4,15.5,0.617,8.69,10.8,16.1],[2.584,null,null,null,null,null,null,null,9.21,9.46,4.98,9.66,1.29,6.15,5.77,10.1],[2.686,null,null,null,null,null,null,null,13.2,12.8,8.03,14,1.01,7.55,8.35,14.3],[2.676,null,null,null,null,null,null,null,9.6,10.2,7.49,10.3,0.0877,5.91,6.43,10.9],[2.705,null,null,null,null,null,null,null,9.54,9.95,6.17,10.7,0.13,8.45,6.46,11.2],[2.793,null,null,null,null,null,null,null,14.5,14.7,12,15.7,0.771,8.2,10.7,16.2],[2.726,null,null,null,null,null,null,null,12.5,14.3,12.2,14.5,0.891,8.89,11.4,15],[2.811,null,null,null,null,null,null,null,14,13.7,9.12,14.9,0.132,7.98,9.51,15.5],[2.713,null,null,null,null,null,null,null,10.3,11.2,6.25,10.6,0.561,7.56,6.71,11.7],[2.979,null,null,null,null,null,null,null,12.7,13.4,9.25,13.9,0.561,10.5,9.68,14.6],[3.025,null,null,null,null,null,null,null,16,17.6,15.5,18.2,2.76,10.5,13.3,18.3],[2.894,null,null,null,null,null,null,null,11.7,12.9,9.02,13.3,0.574,9.82,9.39,14],[3.147,null,null,null,null,null,null,null,15.8,16,13.4,17.7,2.34,9.58,11.4,18],[3.253,null,null,null,null,null,null,null,17.3,18.1,15.6,18.6,2.54,11.3,13,19],[3.127,null,null,null,null,null,null,null,15,15.2,12.2,15.8,0.327,9.48,10.6,16.5],[3.181,null,null,null,null,null,null,null,15.4,16.2,13.6,16.3,1.06,10.3,11.8,17.3],[3.231,null,null,null,null,null,null,null,15.9,16.6,12.9,16.8,0.383,14,11.8,17.5],[3.22,null,null,null,null,null,null,null,16.5,16.8,14.6,17.6,0.546,10.5,12,18.1],[3.208,null,null,null,null,null,null,null,16.4,17.7,14.5,17.6,0,11.7,13.4,18.3],[3.39,null,null,null,null,null,null,null,20.1,20.4,18,20.6,0.51,12.1,16.1,20.9],[3.322,null,null,null,null,null,null,null,17.3,17.7,15.2,18.4,1.27,12,13.4,18.7],[3.36,null,null,null,null,null,null,null,19.5,21,19.2,21.3,0,15.3,16.9,21.3],[3.293,null,null,null,null,null,null,null,15.3,17.3,14.8,17,0,11.7,13.3,17.5],[3.27,null,null,null,null,null,null,null,18,19.5,16.8,20.9,1.23,14.1,18.6,21],[3.254,null,null,null,null,null,null,null,18.2,18.1,15.2,19.3,0.128,11.1,13.6,19.9],[3.173,null,null,null,null,null,null,null,16.3,16.6,13.8,17.5,0.02,9.6,11.7,18.2],[3.321,null,null,null,null,null,null,null,17.4,18.2,15.2,19.1,2.24,11.4,13.9,19.6],[3.435,null,null,null,null,null,null,null,19,19.7,16.5,20,1.93,12.3,14.3,20.3],[3.3,null,null,null,null,null,null,null,18.5,19.7,17.3,20.3,0.349,14.1,18.8,20.7],[3.186,null,null,null,null,null,null,null,16.9,18,16.5,18.2,0.225,11,13.3,18.5],[3.291,null,null,null,null,null,null,null,16.6,17.6,15.2,17.5,0.04,11.5,12.7,18.1],[3.53,null,null,null,null,null,null,null,19.6,22,19,21.7,2.58,14.3,17.3,22],[3.504,null,null,null,null,null,null,null,20.3,20.9,18.7,22.1,1.43,14.4,18.8,22.2],[3.606,null,null,null,null,null,null,null,20.6,22.2,20.3,21.9,0.528,14.7,16.7,22.2],[3.536,null,null,null,null,null,null,null,18.9,20.7,17.9,20.7,0.00196,13.3,16.3,20.7],[3.496,null,null,null,null,null,null,null,18,20.1,17.9,19.8,0.139,12.8,15.5,20.1],[3.463,null,null,null,null,null,null,null,18.5,20.1,17.8,19.8,1.17,12.8,15.8,20.3],[3.565,null,null,null,null,null,null,null,19.8,21.4,18.7,21.4,0.0113,15,18.1,21.6],[3.488,null,null,null,null,null,null,null,18.1,19.9,17.1,19.9,0.9,12.9,15.4,20],[3.534,null,null,null,null,null,null,null,19.5,21.1,18.5,21.3,0.728,14.7,19,21.6],[3.528,null,null,null,null,null,null,null,22.1,22.2,19.9,22.9,1.24,13.4,16.6,23.1],[3.579,null,null,null,null,null,null,null,19.2,21.7,19.2,21.5,1.33,13.9,17.2,21.6],[3.551,null,null,null,null,null,null,null,20.2,21.9,19.6,22,0.116,14.3,19.7,22.1],[3.737,null,null,null,null,null,null,null,22.3,25,23.5,24.9,2.8,17,20.3,24.5],[3.654,null,null,null,null,null,null,null,21.8,23.3,21.7,23.3,0.244,15.4,18.1,23.4],[3.773,null,null,null,null,null,null,null,23.4,25.2,24,25.3,5.13,17.4,22.6,24.8],[3.733,null,null,null,null,null,null,null,23.3,25.2,23.1,24.9,1.34,16.8,21.4,24.9],[3.647,null,null,null,null,null,null,null,22.6,23.9,22.9,24,0.912,15.1,19.6,23.7],[3.623,null,null,null,null,null,null,null,20.4,21.9,19.2,21.3,0.105,14,16.6,21.8],[3.643,null,null,null,null,null,null,null,20,22.1,20.5,22,0.713,15.3,19.7,22],[3.659,null,null,null,null,null,null,null,21.5,23,20.8,23.8,2.17,15.8,18.7,23.8],[3.704,null,null,null,null,null,null,null,21.3,23.6,21.7,23.4,5.65,16,22.4,23.3],[3.699,17.2,18.8,22.6,21.7,0.051,12.6,17.9,null,null,null,null,null,null,null,null],[3.712,null,null,null,null,null,null,null,22.5,24.2,22.5,24.1,0.532,16.9,19.5,24.5],[3.76,null,null,null,null,null,null,null,22.6,25.8,22.8,25.5,3.62,16.9,22,24.7],[3.772,null,null,null,null,null,null,null,23.1,25.2,22.1,25.4,3.19,17.4,23.3,25],[3.898,null,null,null,null,null,null,null,25.9,26.9,25.4,28.1,6.77,18.8,23.1,27.7],[3.632,null,null,null,null,null,null,null,21.9,23.7,21.2,24.1,0.33,15.7,21.2,23.9],[3.829,null,null,null,null,null,null,null,24.3,27.1,24.7,26.8,6.14,18.8,26.4,25.9],[3.951,null,null,null,null,null,null,null,27.1,29.4,28.9,30.1,4.89,21.4,27.6,29.2],[3.834,null,null,null,null,null,null,null,25.6,28,26.1,27.7,3.26,19.3,26,27],[2.536,null,null,null,null,null,null,null,9.32,10,5.47,10.2,0.466,5.68,6.37,10.6],[2.557,null,null,null,null,null,null,null,11.5,12.6,11.1,12.8,0.0897,6.46,8.21,13.1],[2.564,null,null,null,null,null,null,null,9.26,9.53,4.98,10,0.979,6.19,5.92,10.5],[2.589,null,null,null,null,null,null,null,10.3,11.1,7.02,11.4,0.484,5.75,7.17,11.9],[2.499,null,null,null,null,null,null,null,9.93,9.5,5.06,10.5,0.073,5.44,5.88,10.9],[2.602,null,null,null,null,null,null,null,10.3,10.1,5.88,10.8,0.66,7.31,6.21,11.4],[2.608,null,null,null,null,null,null,null,11.3,11.7,6.07,11.4,0.0745,5.75,7.44,12.2],[2.574,null,null,null,null,null,null,null,11.6,11.7,6.32,11.7,0.675,6.15,6.87,12.4],[2.622,null,null,null,null,null,null,null,11.1,11.3,6.82,12.3,0.244,13.6,7.58,13],[2.573,null,null,null,null,null,null,null,10.1,10.7,6.04,11.1,1.36,5.28,6.73,11.5],[2.665,null,null,null,null,null,null,null,13.3,13.2,8.21,13.6,0.752,7.2,8.5,14.3],[2.595,null,null,null,null,null,null,null,10,10.9,5.8,10.3,0.0683,5.53,6.95,11.2],[2.709,null,null,null,null,null,null,null,9.45,10.2,5.5,9.83,1.55,5.58,6.36,10.4],[2.801,null,null,null,null,null,null,null,12.8,13.1,11,13.9,0.894,7.87,9.11,14.4],[2.711,null,null,null,null,null,null,null,11.4,12.4,8.67,12.5,0.228,6.37,7.87,12.9],[2.787,null,null,null,null,null,null,null,13.4,13.2,8.13,14.1,1.22,7.7,9.07,14.6],[2.617,null,null,null,null,null,null,null,9.82,10.4,5.2,10.5,0.918,5.54,6.56,11],[2.828,null,null,null,null,null,null,null,15,14.4,9.94,15.3,0.66,8.1,9.54,15.8],[2.494,null,null,null,null,null,null,null,8.42,8.47,4.53,9.1,0.267,5.52,5.37,9.6],[2.907,null,null,null,null,null,null,null,12.3,13.1,9.64,12.8,0.0896,8.76,8.82,13.7],[2.825,null,null,null,null,null,null,null,13.9,14.4,11.1,15,0.395,8.33,9.99,15.4],[2.767,null,null,null,null,null,null,null,11.4,12.2,8.07,12.4,1.13,6.11,7.61,12.4],[2.852,null,null,null,null,null,null,null,12.9,13.3,9.31,13.7,1.82,6.79,8.79,13.8],[2.886,null,null,null,null,null,null,null,14.6,15,12.1,15.6,0.482,8.69,10.7,15.9],[2.87,null,null,null,null,null,null,null,12.4,12.8,8.73,13.4,1.06,7.31,8.61,13.8],[3.985,null,null,null,null,null,null,null,26.6,27.4,25,28.6,6.67,20,24.5,28.5],[2.923,null,null,null,null,null,null,null,13.2,14.3,11,14.6,0.0201,10.5,10.1,15.1],[3.263,null,null,null,null,null,null,null,17.9,18.5,16.3,19.1,0.598,11.4,13.9,19.5],[3.737,null,null,null,null,null,null,null,22.1,24.4,22.5,24.3,1.95,16.6,19.4,24.3],[3.389,null,null,null,null,null,null,null,18.2,18.8,16.2,19.1,0.302,11.1,13.7,19.7],[3.434,null,null,null,null,null,null,null,18.2,18.7,15.7,18.5,0.248,12,14.2,19.4],[3.962,null,null,null,null,null,null,null,26.5,27.7,25.2,28.4,6.92,20.3,25.9,28],[3.261,null,null,null,null,null,null,null,16.5,17.5,15.4,17.4,0.48,10.5,12.1,17.9],[2.586,null,null,null,null,null,null,null,8.52,8.89,5.73,9.2,0.422,5,5.35,9.87],[3.073,null,null,null,null,null,null,null,15.9,15.7,12.4,17.1,2.11,9.05,10.8,17.5],[3.648,null,null,null,null,null,null,null,21.5,23.6,22.2,23.3,0.854,15.3,18.6,23.5],[3.003,null,null,null,null,null,null,null,13.5,14,10.3,14.5,0.138,9.42,9.43,15],[3.415,null,null,null,null,null,null,null,17.3,19.1,16.5,18.9,0.0312,12.8,14.8,19.2],[3.436,null,null,null,null,null,null,null,18.2,19.4,17.3,19.4,0.228,12.4,15.1,19.9],[3.677,null,null,null,null,null,null,null,21.9,23.7,21.7,23.7,1.08,16.9,19.9,24],[3.367,15.7,17.3,18.1,17.5,1.49,8.95,10.3,null,null,null,null,null,null,null,null],[3.715,null,null,null,null,null,null,null,22.9,24.7,22.9,24.7,5.09,16.2,22.1,24.6],[4.036,null,null,null,null,null,null,null,28.6,30.9,31.9,31.4,7.15,22.7,29,30.3],[4.098,null,null,null,null,null,null,null,30.3,31.8,29.5,32.8,8.93,21.7,27.6,32],[3.384,17.5,19.5,22.9,21.8,0,9.88,13.7,null,null,null,null,null,null,null,null],[3.144,12.3,13.5,13.5,12.8,0.803,9.87,7.96,null,null,null,null,null,null,null,null],[3.196,12.8,14,13.9,13.4,0.533,10.5,8.18,null,null,null,null,null,null,null,null],[4.181,null,null,null,null,null,null,null,30.3,29.7,28.8,32,8.57,19.3,25.9,32],[3.633,18.8,20.1,22.9,21.8,1.91,11.5,15.4,null,null,null,null,null,null,null,null],[3.74,null,null,null,null,null,null,null,20.6,23.3,20.9,23.2,2.8,16.6,21.7,23.3],[3.734,null,null,null,null,null,null,null,23.4,24.8,23.7,24.7,0.888,16.9,19.9,24.7],[3.607,null,null,null,null,null,null,null,20.2,22.8,20.8,22.3,0.22,14.4,17.5,22.1],[3.872,null,null,null,null,null,null,null,23.6,25.6,23.8,25.8,6.22,19.2,25.3,25.3],[3.641,null,null,null,null,null,null,null,21.5,22.7,21.1,22.8,0.021,15.4,16.9,22.9],[4.198,null,null,null,null,null,null,null,31.6,31.1,29.9,33.8,8.88,21.7,28.7,33.6],[3.98,null,null,null,null,null,null,null,26.4,28.8,27.7,29.6,4.75,22.5,28.8,28.4],[3.748,null,null,null,null,null,null,null,23.5,25.5,23.8,25.4,5.06,16.4,20.2,25.1],[3.945,null,null,null,null,null,null,null,26.8,26.2,25.6,28.9,6.09,18.7,25,28.7],[3.621,16.1,17.5,21.4,20.3,2.06,11.2,16,null,null,null,null,null,null,null,null],[3.433,16.4,17.7,19.4,18.6,0.231,10.5,11.2,null,null,null,null,null,null,null,null],[3.867,21.8,23.7,29.6,29,2.72,16.3,22.8,null,null,null,null,null,null,null,null],[3.947,null,null,null,null,null,null,null,26.1,27.4,26,28.2,6.84,18.1,23.5,27.9],[3.875,20.2,22,27.3,26.7,2.37,14.3,23.4,null,null,null,null,null,null,null,null],[3.76,19.4,20.8,24.5,23.5,1.54,14.6,15.9,null,null,null,null,null,null,null,null],[3.778,19.9,21.3,25.9,25.1,0.0498,16.5,17.7,null,null,null,null,null,null,null,null],[3.831,null,null,null,null,null,null,null,24.3,26.9,24.9,26.6,1.12,18.6,22.5,26.4],[3.798,null,null,null,null,null,null,null,23.6,26.1,23.1,25.9,4.02,18.4,22.5,25.8],[3.933,null,null,null,null,null,null,null,24.8,25.6,23,26.6,6.32,18.8,23.2,26.5],[3.866,21.9,23.6,29,27.9,5.33,13.6,23.4,null,null,null,null,null,null,null,null],[3.885,null,null,null,null,null,null,null,25.1,28.2,26.7,27.9,5.75,20.3,25.3,27.2],[3.76,19.9,21.5,26.1,24.9,1.57,13.6,20.8,null,null,null,null,null,null,null,null],[4.164,null,null,null,null,null,null,null,31.5,34.5,33.6,34.7,9.29,26,33.4,34.3],[4.052,null,null,null,null,null,null,null,28.8,28.6,27,30.9,8.11,19.6,25.1,30.8],[4.096,null,null,null,null,null,null,null,29.8,31.4,30.4,32,7.9,22.3,29.3,31.3],[3.917,null,null,null,null,null,null,null,27.8,28.1,24.2,29.5,6.44,19.3,23.9,29.3],[4.188,null,null,null,null,null,null,null,30.7,30.5,29.4,32.6,8.77,20,26.7,32.6],[1.662,null,null,null,null,null,null,null,5.58,6.03,2.9,6.01,0.781,2.6,3.32,6.26],[2.704,null,null,null,null,null,null,null,12.2,13.3,10.8,13.8,0.691,7.69,9.15,14.4],[2.462,null,null,null,null,null,null,null,11,11.2,9.01,12.3,0.134,6.01,7.28,12.6],[2.641,null,null,null,null,null,null,null,10.2,10.8,6.18,11.1,0.0772,6.05,6.81,11.7],[2.919,null,null,null,null,null,null,null,12.8,13.8,11.3,14.3,1.72,7.58,9.31,14.7],[2.978,null,null,null,null,null,null,null,13.7,14.5,10.3,15.2,1.55,10.4,10.1,15.6],[2.925,null,null,null,null,null,null,null,13.3,13.6,9.08,14.3,0.859,9.27,9.08,14.6],[3.009,null,null,null,null,null,null,null,13.1,14,10.6,13.8,0.96,8.46,9.28,14.4],[2.837,null,null,null,null,null,null,null,14.3,14.5,9.64,15.6,0.553,8.49,9.91,15.8],[2.884,null,null,null,null,null,null,null,12.2,12.7,8.41,12.9,0.312,9.65,8.23,13.8],[3.114,null,null,null,null,null,null,null,17.5,16.7,13.9,18.8,1.39,11.2,13.8,19.3],[3.268,null,null,null,null,null,null,null,17.5,18.1,15,18.5,1.98,10,13.2,18.9],[3.388,null,null,null,null,null,null,null,20.1,20.4,18.2,20.2,1.13,11.8,15.4,20.5],[3.362,null,null,null,null,null,null,null,18.3,19.4,16.6,19.2,0.456,11.9,14.3,19.4],[3.231,null,null,null,null,null,null,null,16.9,18,15.7,18.4,0,11.7,15.6,18.6],[3.232,null,null,null,null,null,null,null,17.4,18.4,16.3,18.6,0.815,11.9,14.3,19.3],[3.476,null,null,null,null,null,null,null,20.1,21.3,18,21.6,0.221,14.2,18.5,21.3],[3.45,null,null,null,null,null,null,null,19.2,19.3,16.3,19.9,0.282,15.2,18.9,19.9],[3.704,null,null,null,null,null,null,null,21.1,22.8,20.1,22.7,0.00703,16.7,21.7,22.8],[3.623,null,null,null,null,null,null,null,22.3,23.4,22.4,24,0.7,15.5,22.6,23.8],[3.75,null,null,null,null,null,null,null,22.9,24.3,21.9,24.8,5.67,15.6,19.8,24.7],[3.833,null,null,null,null,null,null,null,24.6,26.9,24.1,26.5,5.1,19.2,24.5,26.1],[2.597,null,null,null,null,null,null,null,9.59,8.9,5.05,9.87,0.208,7.14,5.79,10.6],[2.494,null,null,null,null,null,null,null,10.1,11.2,5.67,11,0.0575,6.03,7.08,11.5],[2.768,null,null,null,null,null,null,null,13.1,13.1,8.56,14.2,1.09,7.37,8.67,14.5],[2.64,null,null,null,null,null,null,null,9.29,9.61,5.08,9.93,0.327,5.93,6.12,10.3],[2.894,null,null,null,null,null,null,null,13.8,14.2,11.7,15.4,0.935,8.55,10.2,15.7],[2.651,null,null,null,null,null,null,null,11.8,10.8,6.95,12.1,0.447,9.24,7.45,13.1],[2.567,null,null,null,null,null,null,null,10.6,11.6,7.8,11.7,1.25,5.68,7.18,11.7],[2.818,null,null,null,null,null,null,null,11,11.7,7.76,11.8,0.0335,6.33,7.52,12.3],[3.277,null,null,null,null,null,null,null,16.6,17.1,14.1,17.7,0.706,10.1,12.1,18.3],[3.646,null,null,null,null,null,null,null,21.9,23.2,21.9,24,1.19,16.4,21.8,23.4],[3.727,null,null,null,null,null,null,null,21.3,23.9,21.7,23.9,2.7,16.6,21.6,24.1],[3.879,23.2,24.6,31.9,31.8,4.58,13.9,23.8,null,null,null,null,null,null,null,null],[3.874,22.3,24.3,30,29.3,0,15.6,21.3,null,null,null,null,null,null,null,null],[2.823,null,null,null,null,null,null,null,11.7,12.3,6.34,12.3,0.691,6.91,7.79,12.9],[2.734,null,null,null,null,null,null,null,10.3,11.2,8.05,11.2,0.728,6.78,7.22,11.7],[2.669,null,null,null,null,null,null,null,10.1,11,5.98,10.8,0.964,6.28,6.93,11.3],[2.787,null,null,null,null,null,null,null,11.4,12.5,8.96,12.4,1.09,6.5,8.04,12.8],[3.017,null,null,null,null,null,null,null,15.9,15.1,11.3,16.2,1.78,8.85,10.3,16.9],[2.899,null,null,null,null,null,null,null,13.9,14.2,8.69,14.2,0.754,7.51,9.42,14.7],[3.175,null,null,null,null,null,null,null,17.1,19,16.2,19.2,0.367,11.4,15,19.8],[3.205,null,null,null,null,null,null,null,16.1,16.7,13.8,16.6,0.473,12.1,13.2,17.2],[3.208,null,null,null,null,null,null,null,17.8,17.7,14.4,18.7,1.45,10.8,12.7,19.1],[3.195,null,null,null,null,null,null,null,17.5,17,14.2,19.2,2.09,10.5,12.3,19.6],[3.231,null,null,null,null,null,null,null,15.8,16.6,13.7,17.2,0.632,12.2,11.7,17.5],[3.136,null,null,null,null,null,null,null,16.1,16.4,12.3,16.6,0.964,9.37,11.4,17.1],[3.454,null,null,null,null,null,null,null,18.1,19.4,17.5,19.7,0.575,12.4,14.7,20],[2.874,null,null,null,null,null,null,null,16,15.6,10.8,16.3,0.582,8.43,10.7,17],[2.854,null,null,null,null,null,null,null,11.7,12.8,7.17,12.6,0.425,9.7,8.11,13.1],[3.555,null,null,null,null,null,null,null,22.1,22.9,20.5,22.5,0.173,14.5,17.4,22.5],[2.898,null,null,null,null,null,null,null,12.7,13.3,8.26,13.5,0.696,7.45,8.94,14.1],[3.058,null,null,null,null,null,null,null,13.8,14.8,12.3,15.1,2.3,8.39,10.1,15.6],[3.966,null,null,null,null,null,null,null,26.8,28.9,26.7,30.3,6.06,20.8,28.6,29.8],[2.648,7.34,8.13,7.65,7.3,0.657,5.59,4.55,null,null,null,null,null,null,null,null],[2.813,13.4,14.5,15.5,15.1,1.06,8.1,8.99,null,null,null,null,null,null,null,null],[2.819,12.2,13.3,13.6,13,0.617,7.05,7.78,null,null,null,null,null,null,null,null],[3.187,12.3,13.4,14,13.5,1.46,11.3,8.16,null,null,null,null,null,null,null,null],[3.544,17.9,19.4,21,20.4,0.437,11.2,12.1,null,null,null,null,null,null,null,null],[3.581,19.1,20.6,25.3,25,0.426,11.5,22.7,null,null,null,null,null,null,null,null],[3.679,19.3,20.8,24.9,24.4,2.26,11.6,15.6,null,null,null,null,null,null,null,null],[3.671,18,19.4,22.2,21.7,0.0381,14.1,13.9,null,null,null,null,null,null,null,null],[3.669,16.5,18.2,21.8,21.1,1.89,11.9,17.7,null,null,null,null,null,null,null,null],[3.558,15.8,17.3,20.6,19.3,1.31,11.5,15.5,null,null,null,null,null,null,null,null],[3.443,15.4,16.6,18,17.2,1.06,11,10.8,null,null,null,null,null,null,null,null],[3.873,21.6,23.3,28.3,27.8,1.17,13.8,20,null,null,null,null,null,null,null,null],[3.891,22.5,24.3,30.1,29.1,0.634,13.5,23.6,null,null,null,null,null,null,null,null],[3.885,21.7,23.4,28.7,27.3,4.35,13.3,24.8,null,null,null,null,null,null,null,null],[3.885,22,23.6,28.4,27.3,3.6,14.1,17.7,null,null,null,null,null,null,null,null],[3.898,23.4,24.9,31.4,30.5,3.23,13.8,19,null,null,null,null,null,null,null,null],[3.933,23,24.7,28.9,27.9,3.49,15.5,18.4,null,null,null,null,null,null,null,null],[3.934,22.6,24.4,29.9,29.3,2.04,14.1,19.3,null,null,null,null,null,null,null,null],[3.905,22.2,24.3,29.5,27.9,1.65,18.5,19.5,null,null,null,null,null,null,null,null],[3.888,22.3,23.6,28.2,27.4,5.33,13.6,20.7,null,null,null,null,null,null,null,null],[3.825,19.9,21.9,26.3,25.7,7,12.8,18.1,null,null,null,null,null,null,null,null],[4.228,25.7,26.2,34,34.1,8.78,14.3,27,null,null,null,null,null,null,null,null],[3.271,null,null,null,null,null,null,null,15.8,16.5,13.4,17,0.549,11.3,12.4,17.5],[2.92,10,11,11.3,10.8,0.428,8.05,6.51,null,null,null,null,null,null,null,null],[3.375,16.5,17.3,19.9,19.3,0.487,11.2,11.7,null,null,null,null,null,null,null,null],[3.409,15.5,16.6,17.8,17.2,1.19,10.9,10.4,null,null,null,null,null,null,null,null],[3.261,12.5,13.8,14.8,14.3,0.372,9.33,8.48,null,null,null,null,null,null,null,null],[3.136,11.3,12.3,12,11.5,0.0784,10.8,7.28,null,null,null,null,null,null,null,null],[3.314,14,15,16,15,0.288,10.2,9.48,null,null,null,null,null,null,null,null],[3.431,16.5,17.8,19.5,18.9,0.928,9.4,11.5,null,null,null,null,null,null,null,null],[2.855,null,null,null,null,null,null,null,14.7,15.3,12.6,15.8,0.0218,10.8,11.5,16.4],[3.578,17,18.5,21.1,20.2,0.755,11.8,12.7,null,null,null,null,null,null,null,null],[3.435,14.1,15.5,17,16,1.22,12.6,10.4,null,null,null,null,null,null,null,null],[4.371,30.1,30.8,39.8,39.6,10.1,18,34.2,null,null,null,null,null,null,null,null],[3.99,22.3,23.3,29.7,29.9,5.31,13.2,27,null,null,null,null,null,null,null,null],[3.343,14.2,15.5,17,15.9,1.14,10.6,9.73,null,null,null,null,null,null,null,null],[3.344,14.9,16.1,17.2,16.3,0.586,10.1,9.92,null,null,null,null,null,null,null,null],[3.173,12.6,13.3,14.7,13.8,0.568,11,8.71,null,null,null,null,null,null,null,null],[3.37,15.7,17.1,18.4,17.8,0.456,8.82,10.8,null,null,null,null,null,null,null,null],[3.557,18.2,19.6,22.6,21.8,1.89,11,13.7,null,null,null,null,null,null,null,null],[4.225,26.8,27.6,36.2,35.7,8.1,16.5,29.8,null,null,null,null,null,null,null,null]]}};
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
const srSubText = (p) => (p.byPeers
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
    let byPeers = false; // false when too few sampled players are near: the absolute scale, and the text says so
    const peer = (k, abs) => { const f = scale === 'peer' && srPeerNorm(mode, k, ppEst, wm); if (f) byPeers = true; return f || abs; };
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
            const profile = { mode, plays: plays.length, axes, modShare: srModShare(rows), mina, band: srStarBand(rows), pmods: srPracticeMods(rows, mode), userId, raw: plays, ppEst, byPeers, scale, wm };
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
    const profile = { mode, plays: plays.length, axes, modShare: srModShare(rows), band: srStarBand(rows), pmods: srPracticeMods(rows, mode), userId, raw: plays, ppEst, byPeers, scale, wm };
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
