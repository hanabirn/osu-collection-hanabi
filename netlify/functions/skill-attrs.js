/* 技能雷達 (js/skill-radar.js): one beatmap's difficulty broken into skills, worked out with
   rosu-pp (the pp-update build the site already uses) for the mode and mods a top play was set with.
   The official API gives these parts for osu! only (taiko and catch get just a star rating), so
   every mode is read here the same way.

   GET ?id=<beatmap id>&mods=HDDT&m=0|1|2|3
   → { mode, stars, ar, od, cs, hp, rate, ...the mode's own skill numbers, sustain?, patterns? }
     osu!   aim, speed, reading, flashlight, sliderFactor, aim/speed difficult strain counts,
            speedNoteCount, readingDifficultNoteCount, circles, sliders
     taiko  stamina, rhythm, color, reading, monoStaminaFactor, consistencyFactor, mechanicalDifficulty
     catch  fruits, droplets, tinyDroplets, sustain (how evenly hard the song is, 0-1)
     mania  objects, sustain; patterns (_patterns.js) for native mania and taiko maps
   An osu! map asked for in another mode is converted, as osu! does. A map of another mode asked for in
   a mode it can't convert to is 404. Kept a week at the edge (only a rosu-pp update changes it). */
const rosu = require('rosu-pp-js');
const { analyzePatterns } = require('./_patterns');
const { fetchOsuFile } = require('./_osu-file');

const CORS_HEADERS = { 'Access-Control-Allow-Origin': '*' };
const json = (code, body, cache = 'no-store') => ({
    statusCode: code,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': cache },
    body: JSON.stringify(body),
});
const FIELDS = {
    0: ['aim', 'speed', 'reading', 'flashlight', 'sliderFactor', 'aimTopWeightedSliderFactor', 'speedTopWeightedSliderFactor', 'aimDifficultStrainCount', 'speedDifficultStrainCount',
        'aimDifficultSliderCount', 'speedNoteCount', 'readingDifficultNoteCount', 'nCircles', 'nSliders', 'nSpinners'],
    1: ['stamina', 'rhythm', 'color', 'reading', 'monoStaminaFactor', 'consistencyFactor', 'mechanicalDifficulty'],
    2: ['nFruits', 'nDroplets', 'nTinyDroplets'],
    3: ['nObjects'],
};
const round = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : undefined);

/* How evenly hard the song is: the mean of the non-empty strain sections over the peak (a short
   burst in an easy song gives little, a long hard stretch a lot). */
function sustainOf(arr) {
    const s = Array.from(arr || []).filter((x) => x > 0);
    if (s.length < 4) return undefined;
    const max = Math.max(...s);
    return s.reduce((t, x) => t + x, 0) / s.length / max;
}

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: CORS_HEADERS, body: '' };
    const qs = event.queryStringParameters || {};
    const id = String(qs.id || '');
    const mode = Number(qs.m);
    if (!/^\d{1,12}$/.test(id) || ![0, 1, 2, 3].includes(mode)) return json(400, { error: 'bad query' });
    const mods = /^[A-Za-z]{0,24}$/.test(qs.mods || '') ? String(qs.mods || '').toUpperCase() : '';
    const keep = [];
    try {
        const text = await fetchOsuFile(id);
        if (!text) return json(404, { error: 'beatmap not found' });
        const map = new rosu.Beatmap(text); keep.push(map);
        const native = map.mode;
        if (native !== mode) {
            if (native !== 0) return json(404, { error: 'cannot convert' }, 'public, max-age=604800');
            map.convert(mode, mods);
        }
        const diff = new rosu.Difficulty({ mods }); keep.push(diff);
        const a = diff.calculate(map); keep.push(a);
        const b = new rosu.BeatmapAttributesBuilder({ map, mods }).build(); keep.push(b);
        const out = { mode, stars: round(a.stars), ar: round(b.ar), od: round(b.od), cs: round(b.cs), hp: round(b.hp), rate: round(b.clockRate) };
        for (const f of FIELDS[mode]) out[f] = round(a[f]);
        if (mode === 2 || mode === 3) {
            const st = diff.strains(map); keep.push(st);
            out.sustain = round(sustainOf(mode === 2 ? st.movement : st.strains));
        }
        if (native === mode && (mode === 1 || mode === 3)) {
            try { out.patterns = analyzePatterns(text); } catch { /* no patterns */ }
            if (out.patterns) delete out.patterns.timeline;
        }
        return json(200, out, 'public, max-age=604800');
    } catch (err) {
        return json(500, { error: err.message });
    } finally {
        for (const o of keep) { try { o.free(); } catch { /* already gone */ } }
    }
};
