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
    sub.forEach((r, i) => { const k = Math.pow(0.95, i); s += k * val(r); w += k; });
    return w ? s / w : NaN;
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
        rows.push({ play: p, w: Math.pow(0.95, idx), f: srFeatures(p, m, a, mv, mode), mods, pp: Number(p.pp) || 0, mina, t: Number.isFinite(t) ? t : 0,
            map: { id: String(p.beatmap_id), setId: String(m.beatmapset_id || ''), title: m.title || '', version: m.version || '', stars: Number(m.difficultyrating) || 0 } });
    });
    return rows;
}

/* Throws when osu! can't be reached (nothing is remembered, so trying again
   works); null only when the player really has no plays in this mode.
   stale(): nobody wants this any more, stop asking osu! (returns undefined). */
async function computeSkillProfile(userId, mode, stale) {
    const key = `${userId}:${mode}`;
    if (skillRadarCache.has(key)) return skillRadarCache.get(key);
    const plays = await osuFetch(`best=${encodeURIComponent(userId)}&limit=50&m=${mode}`);
    if (!Array.isArray(plays) || !plays.length) { skillRadarCache.set(key, null); return null; }
    if (stale && stale()) return undefined;
    const [mapsFailed, attrsFailed, movesFailed, minaFailed] = await Promise.all([
        srFetchMaps([...new Set(plays.map((p) => String(p.beatmap_id)))], stale),
        srFetchAttrs(plays, mode, stale),
        mode === 2 ? srFetchCatchMoves(plays, stale) : 0,
        mode === 3 ? srFetchMania(plays, stale).catch((e) => { console.warn('MinaCalc:', e); return 1; }) : 0,
    ]);
    if (stale && stale()) return undefined;
    // drawn from fewer maps than it should be: shown, but not kept, so the next look completes it
    const keep = !mapsFailed && !attrsFailed && !movesFailed && !minaFailed;

    const rows = srRows(plays, mode);
    if (!rows.length) { if (keep) skillRadarCache.set(key, null); return null; }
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
        const used = rows.filter((r) => r.mina && r.mina.keys === keys);
        if (used.length) {
            const axes = [];
            SR_MINA_SETS.forEach((k, j) => {
                const val = (r) => (r.mina && r.mina.keys === keys ? r.mina.ssr[j + 1] : NaN);
                const d = srAxisDetail(used, val, (sub) => srAggregate(sub.map(val)), (v) => v / 35);
                if (!(d.avg > 0.5)) return; // 7K has no Technical
                axes.push([srMinaName(k, keys), clamp01(d.avg / 35), d.avg.toFixed(2), d.top[0] || null, d]);
            });
            const overall = axes.reduce((t, ax) => t + Number(ax[2]), 0) / axes.length;
            // MinaCalc reads long notes as taps (Etterna has no LN rating): LN is its own axis, from Sunny's star
            // rating (js/mania-sunny.js, which reads LN bodies and releases) of the play at its rate, times how much
            // of the map is long notes (none up to 20%, full from 60%), the strongest plays counting most (0.9^i
            // over the top 15). Its row opens to the four kinds of LN map and releases, the same way.
            const sun = (r) => (r.mina && r.mina.keys === keys && r.mina.sunny ? r.mina.sunny : null);
            const lnVal = (r) => { const z = sun(r); return z ? z.sr * clamp01((z.share - 0.2) / 0.4) : NaN; };
            const lnAgg = (sub) => { const v = sub.map(lnVal).filter(Number.isFinite).sort((a, b) => b - a).slice(0, 15); let s = 0, w = 0; v.forEach((x, i) => { s += x * 0.9 ** i; w += 0.9 ** i; }); return w ? s / w : NaN; };
            const dl = srAxisDetail(used, lnVal, lnAgg, (v) => v / SR_LN_FULL);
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
                axes.splice(Math.min(axes.length, 4), 0, ['ln', clamp01(dl.avg / SR_LN_FULL), `${dl.avg.toFixed(2)}★ · LN ${Math.round(lnShare * 100)}%`, dl.top[0] || null, dl]);
            }
            mina = { keys, plays: used.length, overall };
            const profile = { mode, plays: plays.length, axes, modShare: srModShare(rows), mina, band: srStarBand(rows), pmods: srPracticeMods(rows, mode), userId, raw: plays };
            if (keep) skillRadarCache.set(key, profile);
            return profile;
        }
    }
    const axes = SR_AXES[mode].map((ax) => {
        const val = (r) => ax.val(r.f);
        const d = srAxisDetail(rows, val, srWeighted(val), ax.norm);
        return [ax.k, d.n ? clamp01(ax.norm(d.avg)) : 0, () => ax.text(V), d.top[0] || null, d];
    });
    const profile = { mode, plays: plays.length, axes, modShare: srModShare(rows), band: srStarBand(rows), pmods: srPracticeMods(rows, mode), userId, raw: plays };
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
function renderSkillRadarBox(p) {
    const box = document.getElementById('lookup-radar');
    if (!box) return;
    box.innerHTML = p
        ? `<h3 class="home-h" title="${escHtml(t('sr_sub', { n: p.plays }))}">${escHtml(t('sr_title'))} <span class="sr-info" aria-hidden="true">ⓘ</span></h3>
           <div class="sr-wrap">${skillRadarSvg([p])}${srStrengthsHtml(p)}</div>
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
            <div class="sr-modal-left">${skillRadarSvg([p])}${srStrengthsHtml(p)}
                ${p.mina ? `<p class="sr-mina"><span>${escHtml(t('sr_overall'))}</span><b>${p.mina.overall.toFixed(2)}</b></p>` : ''}
                <div class="sr-mods"><span class="sr-mods-h">${escHtml(t('sr_mods'))}</span>${mods}</div>
                <p class="sr-note">${escHtml(t('sr_sub', { n: p.plays }))}${p.mina ? ` ${escHtml(t('sr_mina_note', { k: p.mina.keys, n: p.mina.plays }))}` : ''}</p>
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
        [pa, pb] = await Promise.all([computeSkillProfile(a.id, mode, stale), computeSkillProfile(b.id, mode, stale)]);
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
        const [p, pb] = await Promise.all([computeSkillProfile(u.user_id, mode), ub ? computeSkillProfile(ub.user_id, mode) : null]);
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
