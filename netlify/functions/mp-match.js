/* MP 分析 (js/mp-analysis.js): a multiplayer match from osu! API v2
   (/matches/{id}), every page of its events, boiled down to what the page
   draws: the match, its players, and each map played with everyone's score.
   GET ?id=<match id or an osu.ppy.sh/community/matches/… link>
   → { id, name, start, end, live,
       users: { id: { name, country, countryName, avatar, team?: { name, short, flag } } },
       games: [{ id, start, end, mode, mods, scoring, teamType,
                 map: { id, set, title, artist, version, creator, stars },
                 scores: [{ user, score, acc, combo, miss, mods, team, pass }] }] } */
const { getOsuToken } = require('./_osu-auth');

const H = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
const reply = (status, body, cache = 'no-store') => ({ statusCode: status, headers: { ...H, 'Cache-Control': cache }, body: JSON.stringify(body) });
const MAX_PAGES = 15; // 100 events a page: far more than any match has

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: H, body: '' };
    const raw = String((event.queryStringParameters || {}).id || '');
    const m = /(?:matches|mp)\/(\d+)/.exec(raw) || /^(\d{3,12})$/.exec(raw.trim());
    if (!m) return reply(400, { error: 'id' });
    const id = m[1];
    try {
        const token = await getOsuToken();
        const get = async (qs) => {
            const r = await fetch(`https://osu.ppy.sh/api/v2/matches/${id}${qs}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
            if (r.status === 404) return null;
            if (!r.ok) throw new Error(`osu ${r.status}`);
            return r.json();
        };
        let page = await get('?limit=100');
        if (!page) return reply(404, { error: 'not_found' });
        const head = page.match;
        const users = new Map();
        const events = [];
        const take = (p) => {
            for (const u of p.users || []) users.set(u.id, { name: u.username, country: u.country_code || (u.country && u.country.code) || '', countryName: (u.country && u.country.name) || '', avatar: u.avatar_url || '' });
            // only events older than what we have (pages overlap at their edges)
            const oldest = events.length ? events[0].id : Infinity;
            events.unshift(...(p.events || []).filter((e) => e.id < oldest));
        };
        take(page);
        // older events: page backwards until the first one
        for (let i = 0; i < MAX_PAGES && events.length && events[0].id > page.first_event_id; i++) {
            page = await get(`?limit=100&before=${events[0].id}`);
            if (!page || !(page.events || []).length) break;
            take(page);
        }
        // each player's osu! team (its name and logo): the user lookup has it,
        // the match doesn't. Only a nicety for the side names, so a failure is fine.
        try {
            const ids = [...users.keys()];
            for (let i = 0; i < ids.length && i < 200; i += 50) {
                const qs = ids.slice(i, i + 50).map((x) => `ids[]=${x}`).join('&');
                const r = await fetch(`https://osu.ppy.sh/api/v2/users?${qs}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
                if (!r.ok) break;
                for (const u of (await r.json()).users || []) {
                    const tm = u.team;
                    if (tm && tm.name && users.has(u.id)) users.get(u.id).team = { name: tm.name, short: tm.short_name || '', flag: tm.flag_url || '' };
                }
            }
        } catch { /* side names fall back to the title and avatars */ }
        const seen = new Set();
        const games = [];
        for (const e of events) {
            const g = e.game;
            if (!g || seen.has(g.id) || !g.end_time) continue; // a map still being played is left out
            seen.add(g.id);
            const bm = g.beatmap || {};
            const set = bm.beatmapset || {};
            games.push({
                id: g.id, start: g.start_time, end: g.end_time, mode: g.mode, mods: g.mods || [], scoring: g.scoring_type, teamType: g.team_type,
                map: { id: g.beatmap_id, set: set.id || bm.beatmapset_id || null, title: set.title || '', artist: set.artist || '', version: bm.version || '', creator: set.creator || '', stars: bm.difficulty_rating || null },
                scores: (g.scores || []).map((s) => ({
                    // lazer-era scores: total_score (legacy_total_score for stable plays); mods as { acronym }
                    user: s.user_id, score: s.total_score ?? s.legacy_total_score ?? s.score ?? 0, acc: s.accuracy, combo: s.max_combo,
                    miss: (s.statistics && (s.statistics.miss ?? s.statistics.count_miss)) || 0,
                    mods: (s.mods || []).map((x) => (typeof x === 'string' ? x : x.acronym)).filter(Boolean), team: (s.match && s.match.team) || 'none', pass: s.match ? s.match.pass !== false && s.passed !== false : s.passed !== false,
                })),
            });
        }
        const out = {
            id: Number(id), name: head.name, start: head.start_time, end: head.end_time, live: !head.end_time,
            users: Object.fromEntries(users), games,
        };
        // a finished match never changes
        return reply(200, out, head.end_time ? 'public, max-age=86400' : 'public, max-age=30');
    } catch (e) {
        return reply(502, { error: 'upstream', detail: String(e.message || e) });
    }
};
