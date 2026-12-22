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
const SR_WORKERS = 4;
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
    let sec = '', mode = 0, keys = 0;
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
        }
    }
    if (mode !== 3 || !keys || byTime.size < 2) return null;
    const times = [...byTime.keys()].sort((a, b) => a - b);
    return { keys, notes: times.map((t) => byTime.get(t) >>> 0), times: times.map((t) => t / 1000) };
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
    return `${p.beatmap_id}:${srRate(mods)}:${(parseFloat(calcOsuAccuracy(p, 3)) / 100).toFixed(4)}`;
};
async function srFetchMania(plays, stale) {
    const keys = [...new Set(plays.map(srManiaKey))].filter((k) => !skillManiaCache.has(k));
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
                    texts.set(id, srManiaRows((await r.json()).text));
                }
                const rows = texts.get(id);
                const ssr = rows ? srMinaRun(M, rows, Number(rate), Number(goal)) : null;
                skillManiaCache.set(k, ssr ? { keys: rows.keys, ssr } : null);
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
        acc: parseFloat(calcOsuAccuracy(p, mode)),
        od: num(a && a.od, srEffOd(parseFloat(m.diff_overall) || 0, mods, rate)),
        ar: num(a && a.ar, srEffAr(parseFloat(m.diff_approach) || 0, mods, rate)),
        cs: num(a && a.cs, parseFloat(m.diff_size) || 0),
        len: hit, combo: Number(p.maxcombo) || 0, bpm: (parseFloat(m.bpm) || 0) * rate, density: objects / Math.max(1, hit),
        hd: mods.includes('HD') ? 1 : 0, fl: mods.includes('FL') ? 1 : 0,
        aim: num(a && a.aim), speed: num(a && a.speed), reading: num(a && a.reading), atw: num(a && a.aimTopWeightedSliderFactor),
        sdc: num(a && a.speedDifficultStrainCount), stamina: num(a && a.stamina), color: num(a && a.color), rhythm: num(a && a.rhythm),
        hyper: mv ? mv.hyper : NaN, dash: mv ? mv.dash : NaN, mps: mv ? mv.movesPerSec : NaN,
    };
    // modes whose own numbers this play lacks (no skill-attrs answer) keep NaN, so it is left out of those axes
    if (!a && mode !== 3) for (const k of ['aim', 'speed', 'reading', 'atw', 'sdc', 'stamina', 'color', 'rhythm']) f[k] = NaN;
    return f;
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

    const rows = [];
    plays.forEach((p, idx) => {
        const m = skillMapCache.get(String(p.beatmap_id));
        if (!m) return;
        const mods = decodeOsuMods(p.enabled_mods);
        const a = skillAttrCache.get(`${p.beatmap_id}:${srModKey(mods)}:${mode}`) || null;
        const mv = mode === 2 ? skillMoveCache.get(`${p.beatmap_id}:${Number(p.enabled_mods) & SR_CATCH_BITS}`) || null : null;
        const mina = mode === 3 ? skillManiaCache.get(srManiaKey(p)) || null : null;
        rows.push({ w: Math.pow(0.95, idx), f: srFeatures(p, m, a, mv, mode), mods, pp: Number(p.pp) || 0, mina,
            map: { id: String(p.beatmap_id), setId: String(m.beatmapset_id || ''), title: m.title || '', version: m.version || '' } });
    });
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
                const vals = used.map((r) => r.mina.ssr[j + 1]);
                const rating = srAggregate(vals);
                if (!(rating > 0.5)) return; // 7K has no Technical
                const best = used.reduce((b, r) => (r.mina.ssr[j + 1] > b.mina.ssr[j + 1] ? r : b));
                axes.push([srMinaName(k, keys), clamp01(rating / 35), rating.toFixed(2), { ...best.map, mods: best.mods, pp: best.pp }]);
            });
            const overall = axes.reduce((t, ax) => t + Number(ax[2]), 0) / axes.length;
            mina = { keys, plays: used.length, overall };
            const modShare = srModShare(rows);
            const profile = { mode, plays: plays.length, axes, modShare, mina };
            if (keep) skillRadarCache.set(key, profile);
            return profile;
        }
    }
    const axes = SR_AXES[mode].map((ax) => {
        let s = 0, w = 0, best = null;
        for (const r of rows) {
            const v = ax.val(r.f);
            if (!Number.isFinite(v)) continue;
            s += r.w * v; w += r.w;
            if (!best || v > best.v) best = { v, r };
        }
        const score = w ? clamp01(ax.norm(s / w)) : 0;
        return [ax.k, score, () => ax.text(V), best ? { ...best.r.map, mods: best.r.mods, pp: best.r.pp } : null];
    });
    const profile = { mode, plays: plays.length, axes, modShare: srModShare(rows) };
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

/* 詳細分析: the radar large, and per skill its score, the raw numbers, what it measures and the top
   play that shows it most (opens the beatmap); the mods the top plays are set with under it. */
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
    const name = typeof visitorLookupUsername === 'string' ? visitorLookupUsername : '';
    const rows = p.axes.map(([k, v, text, rep]) => `
        <li class="sr-row">
            <span class="sr-row-name"><b>${escHtml(t(`sr_${k}`))}</b><small>${escHtml(t(`sr_h_${k}`))}</small></span>
            <span class="sr-row-score"><b>${Math.round(v * 100)}</b><i><em style="width:${(v * 100).toFixed(1)}%"></em></i></span>
            <span class="sr-row-raw">${escHtml(srText(text))}</span>
            ${rep ? `<button type="button" class="sr-row-rep" style="--cover:url('https://assets.ppy.sh/beatmaps/${escHtml(rep.setId)}/covers/card@2x.jpg')" onclick="closeSkillRadarDetail(); openBeatmapDrawer(${Number(rep.setId) || 0})" title="${escHtml(`${rep.title} [${rep.version}]`)}"><small>${escHtml(t('sr_rep'))}</small><b>${escHtml(rep.title)}</b><span>[${escHtml(rep.version)}]${rep.mods.filter((x) => x !== 'NF').length ? ` +${escHtml(rep.mods.filter((x) => x !== 'NF').join(''))}` : ''} · ${Math.round(rep.pp)}pp</span></button>` : '<span></span>'}
        </li>`).join('');
    const mods = Object.entries(p.modShare || {}).sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `<span class="sr-mod"><b>${escHtml(k === 'NM' ? t('sr_nm') : k)}</b>${Math.round(v * 100)}%</span>`).join('');
    m.innerHTML = `<div class="pp-calc-modal sr-modal" role="dialog" aria-modal="true" aria-labelledby="sr-modal-title">
        <button class="pp-calc-close" aria-label="${escHtml(t('close_label'))}" onclick="closeSkillRadarDetail()">${icon('x')}</button>
        <h3 class="pp-calc-title" id="sr-modal-title">${escHtml(t('sr_title'))}${name.trim() ? ` · ${escHtml(name.trim())}` : ''} · ${escHtml(OSU_MODE_LABELS[p.mode] || '')}${p.mina ? ` ${p.mina.keys}K` : ''}</h3>
        <div class="sr-modal-body">
            <div class="sr-modal-left">${skillRadarSvg([p])}${srStrengthsHtml(p)}
                <div class="sr-mods"><span class="sr-mods-h">${escHtml(t('sr_mods'))}</span>${mods}</div>
                ${p.mina ? `<p class="sr-mina"><span>${escHtml(t('sr_overall'))}</span><b>${p.mina.overall.toFixed(2)}</b></p>` : ''}
                <p class="sr-note">${escHtml(t('sr_sub', { n: p.plays }))}${p.mina ? ` ${escHtml(t('sr_mina_note', { k: p.mina.keys, n: p.mina.plays }))}` : ''}</p>
            </div>
            <ol class="sr-rows">${rows}</ol>
        </div>
    </div>`;
    m.style.display = 'flex';
    const c = m.querySelector('.pp-calc-close');
    if (c) c.focus();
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
