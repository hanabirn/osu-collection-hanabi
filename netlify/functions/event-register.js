/* Server event (伺服器活動): sign up for one or more modes, and the list of
   who is in.

   POST  Authorization: Bearer <osu! sign-in token>, body { modes: [...] }
         ('standard' | 'taiko' | 'catch' | 'mania'). The group comes from the
         player's global rank in that mode right now, from the osu! API:
           osu! / mania   1–4 digits (#1–9,999)  -> A, otherwise B
           taiko / catch  1–3 digits (#1–999)    -> A, otherwise B
         (no rank yet -> B). A mode already signed up for keeps its group:
         the rank at sign-up is what counts. Answers { ok, me }.
   GET   the roster: { season, start, roster: { <id>: { username, cc, modes } } }.
         Anyone can read it (names, flags, ranks are public on osu! anyway).
   GET   ?ranks with the token: the signed-in player's rank in each mode now
         and the group it would give, { ranks: { <mode>: { rank, group } } },
         so the page shows the group before they sign up (rank null: osu!
         has no rank for them in that mode, e.g. never played it ranked).

   The roster (<season>/roster.json) is a summary for the page; each
   player's own file is the record. If two sign-ups ever land at the same
   moment and one is missing from the roster, scripts/event-score.mjs
   rebuilds it from the player files. Merging a group of fewer than 3 into
   the other happens when results are worked out, not here. */
const { verifyAuthToken } = require('./_auth-token');
const { getOsuToken } = require('./_osu-auth');
const { getEventStore } = require('./_blobs-store');
const { seasonFor } = require('./_event-core');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (statusCode, data) => ({ statusCode, headers: HEADERS, body: JSON.stringify(data) });
const API_MODE = { standard: 'osu', taiko: 'taiko', catch: 'fruits', mania: 'mania' };
const A_BELOW = { standard: 10000, mania: 10000, taiko: 1000, catch: 1000 };
const groupOf = (mode, rank) => (rank && rank < A_BELOW[mode] ? 'A' : 'B');

async function osuUser(id, mode) {
    const token = await getOsuToken();
    const res = await fetch(`https://osu.ppy.sh/api/v2/users/${encodeURIComponent(id)}/${API_MODE[mode]}?key=id`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`osu! user ${res.status}`);
    return res.json();
}

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: { ...HEADERS, 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }, body: '' };
    const store = getEventStore();
    try {
        const auth = event.headers.authorization || event.headers.Authorization || '';
        const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
        const SEASON = seasonFor(event, user); // ?test: the owner's test round
        if (!SEASON) return reply(403, { error: '測試回合只有站長能用', error_en: 'The test round is for the owner only' });
        const playerKey = (id) => `${SEASON.id}/players/${id}.json`;
        const rosterKey = () => `${SEASON.id}/roster.json`;
        if (event.httpMethod === 'GET' && (event.queryStringParameters || {}).ranks !== undefined) {
            if (!user) return reply(401, { error: '請先用 osu! 帳號登入（登入過期的話請重新登入）', error_en: 'Please sign in with your osu! account (sign in again if it expired)' });
            const ranks = {};
            await Promise.all(Object.keys(API_MODE).map(async (mode) => {
                try {
                    const u = await osuUser(user.id, mode);
                    const rank = (u.statistics && u.statistics.global_rank) || null;
                    ranks[mode] = { rank, group: groupOf(mode, rank) };
                } catch { ranks[mode] = { rank: null, group: null, failed: true }; }
            }));
            return reply(200, { ranks });
        }
        if (event.httpMethod === 'GET') {
            const roster = (await store.get(rosterKey(), { type: 'json' })) || {};
            return reply(200, { season: SEASON.id, start: SEASON.start, roster });
        }
        if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
        if (!user) return reply(401, { error: '請先用 osu! 帳號登入（登入過期的話請重新登入）', error_en: 'Please sign in with your osu! account (sign in again if it expired)' });
        // sign-up closes when round 1 opens (owner's decision 2026-12-10)
        if (!SEASON.test && Date.now() >= SEASON.start) return reply(409, { error: '報名已經截止了（活動開始時截止）', error_en: 'Sign-up has closed (it closes when the event starts)' });

        let body;
        try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Bad request' }); }
        const modes = [...new Set((Array.isArray(body.modes) ? body.modes : []).filter((m) => API_MODE[m]))];
        if (!modes.length) return reply(400, { error: '請至少選一個模式', error_en: 'Pick at least one mode' });

        const me = (await store.get(playerKey(user.id), { type: 'json' })) || { id: String(user.id), username: user.username, modes: {}, subs: [] };
        let cc = me.cc || '';
        // the owner's test round: the owner picks the group (and may switch), to try both groups' pools
        const pickGroup = (mode) => (SEASON.test && body.groups && ['A', 'B'].includes(body.groups[mode]) ? body.groups[mode] : null);
        for (const mode of modes) {
            if (me.modes[mode] && pickGroup(mode)) { me.modes[mode].group = pickGroup(mode); continue; }
            if (me.modes[mode]) continue; // signed up already: keeps its group
            const u = pickGroup(mode) ? await osuUser(user.id, mode).catch(() => ({})) : await osuUser(user.id, mode); // test round with a picked group: a failed rank lookup does not stop it
            const rank = (u.statistics && u.statistics.global_rank) || null;
            cc = (u.country_code || cc || '').toLowerCase();
            me.modes[mode] = { group: pickGroup(mode) || groupOf(mode, rank), rank, at: Date.now() };
            me.username = u.username || me.username;
        }
        me.cc = cc;
        await store.setJSON(playerKey(user.id), me);

        const roster = (await store.get(rosterKey(), { type: 'json' })) || {};
        roster[me.id] = { username: me.username, cc: me.cc, modes: me.modes };
        await store.setJSON(rosterKey(), roster);
        return reply(200, { ok: true, me: { id: me.id, username: me.username, cc: me.cc, modes: me.modes } });
    } catch (err) {
        console.error('[event-register]', err);
        return reply(500, { error: '伺服器出錯了，請稍後再試', error_en: 'Server error, please try again later' });
    }
};
