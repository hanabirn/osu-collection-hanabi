/* The demo maps' .osu files for the skin preview (js/skin-preview.js), which
   draws a skin over the site owner's own replays of these maps. osu! serves
   .osu files without CORS, so the page asks here. Only these four maps, and
   kept a week at the edge. GET ?mode=osu|taiko|fruits|mania */
const MAPS = { osu: 2064113, taiko: 4568679, fruits: 1874085, mania: 5332767 };
const H = { 'Access-Control-Allow-Origin': '*' };

exports.handler = async (event) => {
    const mode = (event.queryStringParameters || {}).mode;
    const id = MAPS[mode];
    if (!id) return { statusCode: 400, headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'mode' }) };
    try {
        const res = await fetch(`https://osu.ppy.sh/osu/${id}`, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HanabiOsuSite/1.0; +https://osu.hanabirn.xyz/)' } });
        const text = await res.text();
        if (!res.ok || !text.includes('[HitObjects]')) return { statusCode: 502, headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'map' }) };
        return { statusCode: 200, headers: { ...H, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=604800' }, body: text };
    } catch {
        return { statusCode: 502, headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'map' }) };
    }
};
