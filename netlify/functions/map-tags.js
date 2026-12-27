/* ===== Maps by osu!'s user tags (API v2), for 探索 › 圖的類型 (owner 2026-12-24) =====
   osu!(lazer) players vote tags on a map after a C or better (skillset/streams, jumps/wide,
   tech/wiggles, …; list and meanings: osu! wiki Beatmap/Beatmap_tags). osu!'s own search filters
   on a beatmap's top tags exactly (osu-web BeatmapsetSearch addTagsFilter), so one search a tag
   gives that tag's maps.

   GET ?list=1                          every tag: [{ id, name, description, ruleset_id }]
   GET ?tag=<name>&m=0..3[&sort=plays_desc|favourites_desc|ranked_desc|rating_desc]
       [&stars=4-6][&s=leaderboard|ranked|loved|any][&cursor=<cursor_string>]
                                        { total, cursor, sets: [{ id, title, artist, creator, status, plays,
                                          favs, cover, diffs: [{ id, version, stars, mode, tags: [id…] }] }] }
   GET ?set=<set id>                    { diffs: { <beatmap id>: [[tag name, votes] …] } }, most votes first (js/type-vote.js)
   (No "all counts" call: one call may make at most 50 requests on the free Workers plan, with 10 ms
   of CPU; a page asks for each tag on its own, and each answer is cached.)

   Shared app token (OSU_CLIENT_ID / OSU_CLIENT_SECRET) as osu-beatmapset.js. Answers are public
   (Cache-Control public): the Worker keeps them at its edge (worker/index.js). Under an hour, so the
   response KV (1,000 writes a day) is not used (worker/response-cache.js KV_MIN_AGE). */
const { getOsuToken } = require('./_osu-auth');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
const API = 'https://osu.ppy.sh/api/v2';
const SORTS = new Set(['plays_desc', 'favourites_desc', 'ranked_desc', 'rating_desc', 'difficulty_asc', 'difficulty_desc']);
const STATUSES = new Set(['leaderboard', 'ranked', 'loved', 'any']);
const TAG_RE = /^[A-Za-z0-9 +/'.-]{1,48}$/;

const reply = (status, body, maxAge = 0) => ({
    statusCode: status,
    headers: { ...HEADERS, 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' },
    body: JSON.stringify(body),
});

async function api(path) {
    const token = await getOsuToken();
    const res = await fetch(API + path, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'x-api-version': '20240529' } });
    if (!res.ok) throw new Error(`osu! ${path.split('?')[0]} failed (${res.status})`);
    return res.json();
}

let tagList = null; // per isolate; the list changes rarely
async function tags() {
    if (!tagList) {
        const d = await api('/tags');
        tagList = (d.tags || d || []).map((t) => ({ id: t.id, name: t.name, description: t.description || '', ruleset_id: t.ruleset_id ?? null }));
    }
    return tagList;
}

function searchPath(tag, m, qs) {
    let q = `tag="${tag}"`;
    const st = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(qs.stars || '');
    if (st) q += ` stars>=${st[1]} stars<=${st[2]}`;
    const p = new URLSearchParams({ q, m: String(m) });
    if (SORTS.has(qs.sort)) p.set('sort', qs.sort);
    if (STATUSES.has(qs.s)) p.set('s', qs.s);
    if (qs.cursor && qs.cursor.length < 400) p.set('cursor_string', qs.cursor);
    return `/beatmapsets/search?${p}`;
}

const slimSet = (s) => ({
    id: s.id, title: s.title, artist: s.artist, creator: s.creator, status: s.status,
    plays: s.play_count, favs: s.favourite_count,
    cover: (s.covers && (s.covers['card@2x'] || s.covers.card)) || '',
    diffs: (s.beatmaps || []).map((b) => ({ id: b.id, version: b.version, stars: b.difficulty_rating, mode: b.mode_int, tags: b.top_tag_ids || [] })),
});

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
    const qs = event.queryStringParameters || {};
    try {
        if (qs.set !== undefined) {
            if (!/^[1-9]\d{0,9}$/.test(qs.set)) return reply(400, { error: 'bad set' });
            const [list, s] = await Promise.all([tags(), api(`/beatmapsets/${qs.set}`)]);
            const name = new Map(list.map((x) => [x.id, x.name.trim()]));
            return reply(200, { diffs: Object.fromEntries((s.beatmaps || []).filter((b) => (b.top_tag_ids || []).length)
                .map((b) => [b.id, b.top_tag_ids.filter((x) => name.has(x.tag_id)).map((x) => [name.get(x.tag_id), x.count]).sort((x, y) => y[1] - x[1])])) }, 3500);
        }
        if (qs.list) return reply(200, { tags: await tags() }, 86400);

        const m = Number(qs.m);
        if (![0, 1, 2, 3].includes(m)) return reply(400, { error: 'm must be 0-3' });

        const tag = String(qs.tag || '');
        if (!TAG_RE.test(tag)) return reply(400, { error: 'missing or invalid tag' });
        const d = await api(searchPath(tag, m, qs));
        return reply(200, { total: d.total ?? null, cursor: d.cursor_string || null, sets: (d.beatmapsets || []).map(slimSet) }, 1800);
    } catch (err) {
        return reply(502, { error: err.message });
    }
};
