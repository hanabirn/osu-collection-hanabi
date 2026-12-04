/* GET /.netlify/functions/strain-chart?b=<beatmap id>&m=<0-3>&mods=HDDT&end=0.45
   The difficulty-over-time chart the Discord bot puts under a score embed
   (embed image; Discord fetches it itself, so the bot's answer isn't slowed).
   rosu-pp's strains for the map with those mods, drawn as a PNG by
   _strain-chart-draw.js. `end` (0–1): a failed play stopped there; the rest
   is dimmed. Cached for a week (worker/index.js keeps it at the edge). */
const rosu = require('rosu-pp-js');
const { fetchOsuFile } = require('./_osu-file');
const { drawChart } = require('./_strain-chart-draw');

const COL = {
    aim: [34, 211, 238], speed: [244, 114, 182], flashlight: [250, 204, 21],
    color: [244, 114, 182], rhythm: [45, 212, 191], stamina: [251, 146, 60],
    movement: [34, 211, 238], strains: [244, 114, 182],
};
const SERIES = [
    [['aim', 'Aim'], ['speed', 'Speed'], ['flashlight', 'Flashlight']],
    [['color', 'Color'], ['rhythm', 'Rhythm'], ['stamina', 'Stamina']],
    [['movement', 'Movement']],
    [['strains', 'Strain']],
];

const err = (code, msg) => ({ statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: msg }) });

exports.handler = async (event) => {
    const qs = event.queryStringParameters || {};
    const id = String(qs.b || '');
    const mode = Number(qs.m || 0);
    const mods = String(qs.mods || '').toUpperCase();
    const end = qs.end != null && qs.end !== '' ? Number(qs.end) : null;
    if (!/^\d{1,10}$/.test(id) || ![0, 1, 2, 3].includes(mode) || !/^[A-Z0-9]{0,40}$/.test(mods) || (end != null && !(end >= 0 && end <= 1))) return err(400, 'bad query');

    let text;
    try { text = await fetchOsuFile(id); } catch { text = null; }
    if (!text) return err(404, 'map not found');

    const toFree = [];
    try {
        const map = new rosu.Beatmap(text); toFree.push(map);
        if (map.mode !== mode) map.convert(mode, mods);
        const st = new rosu.Difficulty({ mods, lazer: false }).strains(map);
        toFree.push(st);
        const series = SERIES[mode]
            .filter(([k]) => st[k] && st[k].length && (k !== 'flashlight' || /FL/.test(mods)))
            .map(([k, name]) => ({ name, color: COL[k], values: Array.from(st[k]) }));
        if (!series.length) return err(422, 'no strains');
        const png = await drawChart({ series, sectionMs: st.sectionLength || 400, end });
        return { statusCode: 200, headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=604800, immutable' }, body: png };
    } catch (e) {
        console.error('strain-chart', e && (e.stack || e));
        return err(500, 'chart failed');
    } finally {
        for (const o of toFree) { try { o.free(); } catch { /* freed */ } }
    }
};
