/* Visitors say what type a difficulty is (owner 2026-12-26): the bar in the map window (js/type-vote.js).
     GET  ?b=<beatmap id>            what the votes come to (_type-votes.js tally); with a sign-in also `mine`
     POST { b, tags: [types] }       the signed-in player's whole answer for that difficulty; [] takes it back
   One answer an osu! account and difficulty. Who voted what is never sent out. */
const { getEnv } = require('./_cf-env');
const { verifyAuthToken } = require('./_auth-token');
const { getOsuToken } = require('./_osu-auth');
const { TYPES } = require('./_type-ask');
const V = require('./_type-votes');

const KNOWN = { 0: new Set(TYPES.map(([k]) => k)), 1: new Set(V.TAIKO_TYPES), 2: new Set(V.CATCH_TYPES), 3: new Set(V.MANIA_TYPES) }; // by mode
const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Content-Type': 'application/json', Vary: 'Authorization' };
const reply = (statusCode, body, cache = 'no-store') => ({ statusCode, headers: { ...HEADERS, 'Cache-Control': cache }, body: JSON.stringify(body) });

// the analysis and the owner's answers, kept a few minutes in this isolate
const kept = {};
async function shared(bucket, key) {
    const k = kept[key];
    if (k && Date.now() - k.at < 3 * 60e3) return k.value;
    const o = await bucket.get(key);
    const value = o ? await o.json() : null;
    kept[key] = { at: Date.now(), value };
    return value;
}
async function result(bucket, id, map, me) {
    const [check, state] = await Promise.all([shared(bucket, V.CHECK), shared(bucket, 'typeask/state.json')]);
    return V.tally(map || { id }, check, state && state.maps && state.maps[id], me);
}

// the difficulty itself, asked of osu! once, at its first vote: API v2 twice, then v1 (the owner's first real vote was
// lost here: osu! answered HTTP 525, no TLS handshake, for some 4 seconds, 2026-12-26)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function viaV2(id) {
    const r = await fetch(`https://osu.ppy.sh/api/v2/beatmaps/${id}`, { headers: { Authorization: `Bearer ${await getOsuToken()}`, Accept: 'application/json' } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`osu! v2 ${r.status}`);
    const b = await r.json(), s = b.beatmapset || {};
    if (!KNOWN[b.mode_int] || b.convert) return null;
    return { id: b.id, set: b.beatmapset_id, title: s.title, artist: s.artist, mapper: s.creator, name: b.version, sr: b.difficulty_rating, len: b.total_length, bpm: Math.round(b.bpm || 0), cs: b.cs, ar: b.ar, m: b.mode_int, v: {} };
}
async function viaV1(id) {
    const r = await fetch(`https://osu.ppy.sh/api/get_beatmaps?k=${process.env.OSU_API_KEY}&b=${id}`);
    if (!r.ok) throw new Error(`osu! v1 ${r.status}`);
    const b = (await r.json())[0];
    if (!b || !KNOWN[b.mode]) return null;
    return { id: Number(b.beatmap_id), set: Number(b.beatmapset_id), title: b.title, artist: b.artist, mapper: b.creator, name: b.version, sr: Number(b.difficultyrating), len: Number(b.total_length), bpm: Math.round(Number(b.bpm) || 0), cs: Number(b.diff_size), ar: Number(b.diff_approach), m: Number(b.mode), v: {} };
}
async function lookUp(id) {
    let last;
    for (const [pause, ask] of [[0, viaV2], [500, viaV2], [0, viaV1], [1000, viaV1]]) {
        if (pause) await wait(pause);
        try { return await ask(id); } catch (err) { last = err; console.error('type-vote lookup:', err && err.message); }
    }
    throw last;
}

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
    const env = getEnv(), bucket = env && env.R2_CATALOG;
    if (!bucket) return reply(503, { error: 'no storage' });
    const auth = event.headers.authorization || event.headers.Authorization || '';
    const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
    try {
        if (event.httpMethod === 'GET') {
            const id = String((event.queryStringParameters || {}).b || '');
            if (!/^[1-9]\d{0,9}$/.test(id)) return reply(400, { error: 'bad id' });
            const o = await bucket.get(`${V.PREFIX}${id}.json`);
            return reply(200, await result(bucket, id, o ? await o.json() : null, user && user.id), auth ? 'no-store' : 'public, max-age=60');
        }
        if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
        if (!user) return reply(401, { error: 'sign in' });
        let body;
        try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'bad json' }); }
        const id = String(body.b || '');
        if (!/^[1-9]\d{0,9}$/.test(id) || !Array.isArray(body.tags)) return reply(400, { error: 'bad request' });
        const tags = [...new Set(body.tags)];
        if (tags.length > V.MAX_PICKS || tags.some((x) => !Object.values(KNOWN).some((k) => k.has(x)))) return reply(400, { error: 'bad types' });
        const key = `${V.PREFIX}${id}.json`;
        // two people voting on one difficulty at the same moment: written only over what was read, else read again
        for (let attempt = 0; attempt < 5; attempt++) {
            const o = await bucket.get(key);
            if (!o && !tags.length) return reply(200, await result(bucket, id, null, user.id)); // nothing to take back
            const map = o ? await o.json() : await lookUp(id);
            if (!map) return reply(404, { error: 'no such difficulty' });
            if (tags.some((x) => !KNOWN[map.m || 0].has(x))) return reply(400, { error: 'bad types' });
            if (tags.length) map.v[user.id] = tags; else delete map.v[user.id];
            const done = await bucket.put(key, JSON.stringify(map), { onlyIf: o ? { etagMatches: o.etag } : new Headers({ 'If-None-Match': '*' }) });
            if (done) return reply(200, await result(bucket, id, map, user.id));
        }
        return reply(409, { error: 'busy, try again' });
    } catch (err) {
        console.error('type-vote:', err && err.message);
        return reply(502, { error: 'failed' });
    }
};
