/* The demo maps for the skin preview (js/skin-preview.js), which draws a skin
   over the site owner's own replays of these maps: their .osu files, and
   their backgrounds (so a preview looks like the game). osu! serves neither
   with CORS, so the page asks here. Only these four maps; kept a week.
   GET ?mode=osu|taiko|fruits|mania            the .osu file
   GET ?mode=osu|taiko|fruits|mania&bg=1       the map's full-size background */
const MAPS = {
    osu: { id: 2064113, set: 985041 },
    taiko: { id: 4568679, set: 2165690 },
    fruits: { id: 1874085, set: 897035 },
    mania: { id: 5332767, set: 2433731 },
};
const H = { 'Access-Control-Allow-Origin': '*' };
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; HanabiOsuSite/1.0; +https://osu.hanabirn.xyz/)' };
const fail = () => ({ statusCode: 502, headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'map' }) });

exports.handler = async (event) => {
    const qs = event.queryStringParameters || {};
    const m = MAPS[qs.mode];
    if (!m) return { statusCode: 400, headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'mode' }) };
    try {
        if (qs.bg) {
            const res = await fetch(`https://assets.ppy.sh/beatmaps/${m.set}/covers/fullsize.jpg`, { headers: UA });
            if (!res.ok) return fail();
            const bytes = Buffer.from(await res.arrayBuffer());
            return { statusCode: 200, headers: { ...H, 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800' }, body: bytes.toString('base64'), isBase64Encoded: true };
        }
        const res = await fetch(`https://osu.ppy.sh/osu/${m.id}`, { headers: UA });
        const text = await res.text();
        if (!res.ok || !text.includes('[HitObjects]')) return fail();
        return { statusCode: 200, headers: { ...H, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=604800' }, body: text };
    } catch {
        return fail();
    }
};
