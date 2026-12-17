/* GET /.netlify/functions/osu-file?b=<beatmap id>
   The beatmap's current .osu from osu.ppy.sh and its md5, for the replay player and the event page's own
   score check. The set downloaded from osu.direct can hold an older version of a difficulty that was updated
   since (2026-12-17: a friend's SS catch replay judged with the old map showed 136 misses), so the browser
   uses this file when its md5 is the one the replay names, and the mirror's otherwise.
   Answer: { md5, text }. Bytes are hashed as osu! sends them (no text decoding first). */
const crypto = require('crypto');

const UA = 'Mozilla/5.0 (compatible; HanabiOsuSite/1.0; +https://osu.hanabirn.xyz/)';
const PAUSES = [0, 400, 1000]; // osu! sometimes answers with an error page; see _osu-file.js

const json = (code, body, cache = 'no-store') => ({
    statusCode: code,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*' },
    body: JSON.stringify(body),
});

exports.handler = async (event) => {
    const id = String((event.queryStringParameters || {}).b || '');
    if (!/^\d{1,10}$/.test(id)) return json(400, { error: 'bad query' });
    for (const ms of PAUSES) {
        if (ms) await new Promise((r) => setTimeout(r, ms));
        try {
            const res = await fetch(`https://osu.ppy.sh/osu/${id}`, { headers: { 'User-Agent': UA } });
            if (res.status === 404) return json(404, { error: 'map not found' }, 'public, max-age=600');
            if (!res.ok) continue;
            const bytes = Buffer.from(await res.arrayBuffer());
            const text = bytes.toString('utf8');
            if (!text.includes('[HitObjects]')) continue;
            const md5 = crypto.createHash('md5').update(bytes).digest('hex');
            // a map can be updated again, so not cached for long
            return json(200, { md5, text }, 'public, max-age=3600');
        } catch { /* network trouble: try again */ }
    }
    return json(502, { error: 'osu! did not answer' });
};
