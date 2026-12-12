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
const { SERVERS } = require('./_private-servers');
const crypto = require('crypto');

/* A private-server name (owner 2026-12-11): a player who plays on Akatsuki or Mamestagram binds that name, so
   replays played there (which carry that name) count as theirs. Proof: the code below, put on their userpage
   on that server. The code is the same every time for one player and server, so nothing is stored for it. */
const altCode = (userId, server) => 'hanabi-' + crypto.createHmac('sha256', process.env.OSU_AUTH_SECRET || 'dev').update(`alt:${userId}:${server}`).digest('hex').slice(0, 8);
const altNames = (alts) => Object.fromEntries(Object.entries(alts || {}).map(([k, v]) => [k, v.name]));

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
    await require('./_event-core').loadSeasonStart(getEventStore()); // the voted start day (s1/start.json)
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: { ...HEADERS, 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }, body: '' };
    const store = getEventStore();
    try {
        const auth = event.headers.authorization || event.headers.Authorization || '';
        const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
        const SEASON = seasonFor(event, user, { read: event.httpMethod === 'GET' }); // ?test: the test / practice round (anyone may read its roster)
        if (!SEASON) return reply(403, require('./_event-core').NO_TEST());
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
        let body;
        try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Bad request' }); }
        if (body.alt) return await bindAlt(store, SEASON, user, body.alt, playerKey(user.id), rosterKey());
        if (body.withdraw) return await withdraw(store, SEASON, user, body.withdraw, playerKey(user.id), rosterKey());
        // sign-up stays open until round 1 ends (owner 2026-12-12; it closed at the start before). Late players are grouped by
        // their rank then and miss nothing of round 1; the group merge counts only those in before the start (_event-core playGroup)
        if (!SEASON.test && Date.now() > require('./_event-core').roundWindow(1, SEASON).to) return reply(409, { error: '報名已經截止了（第一輪結束時截止）', error_en: 'Sign-up has closed (it closes when round 1 ends)' });

        const modes = [...new Set((Array.isArray(body.modes) ? body.modes : []).filter((m) => API_MODE[m]))];
        if (!modes.length) return reply(400, { error: '請至少選一個模式', error_en: 'Pick at least one mode' });

        const me = (await store.get(playerKey(user.id), { type: 'json' })) || { id: String(user.id), username: user.username, modes: {}, subs: [] };
        let cc = me.cc || '';
        // the owner's test round: the owner picks the group (and may switch), to try both groups' pools
        const pickGroup = (mode) => (SEASON.test && String(user.id) === require('./_event-core').OWNER_OSU_ID() && body.groups && ['A', 'B'].includes(body.groups[mode]) ? body.groups[mode] : null);
        for (const mode of modes) {
            if (me.modes[mode] && pickGroup(mode)) { me.modes[mode].group = pickGroup(mode); continue; }
            if (me.modes[mode]) continue; // signed up already: keeps its group
            // back after withdrawing during the season: the same group and sign-up time as before (no group shopping)
            if (me.gone && me.gone[mode]) { me.modes[mode] = { ...me.gone[mode] }; delete me.modes[mode].out; delete me.gone[mode]; continue; }
            const u = pickGroup(mode) ? await osuUser(user.id, mode).catch(() => ({})) : await osuUser(user.id, mode); // test round with a picked group: a failed rank lookup does not stop it
            const rank = (u.statistics && u.statistics.global_rank) || null;
            cc = (u.country_code || cc || '').toLowerCase();
            me.modes[mode] = { group: pickGroup(mode) || groupOf(mode, rank), rank, at: Date.now() };
            me.username = u.username || me.username;
        }
        me.cc = cc;
        await store.setJSON(playerKey(user.id), me);

        const roster = (await store.get(rosterKey(), { type: 'json' })) || {};
        roster[me.id] = rosterEntry(me);
        await store.setJSON(rosterKey(), roster);
        return reply(200, { ok: true, me: { id: me.id, username: me.username, cc: me.cc, modes: me.modes, alts: me.alts || {} } });
    } catch (err) {
        console.error('[event-register]', err);
        return reply(500, { error: '伺服器出錯了，請稍後再試', error_en: 'Server error, please try again later' });
    }
};

const rosterEntry = (me) => ({ username: me.username, cc: me.cc, modes: me.modes, ...(me.gone && Object.keys(me.gone).length ? { gone: me.gone } : {}), ...(me.alts && Object.keys(me.alts).length ? { alts: altNames(me.alts) } : {}) });

/* 取消報名 (owner 2026-12-12): body.withdraw = [modes]. Before the start (and in the test / practice round) the
   sign-up is simply removed. Once the season has started it moves to me.gone / roster gone: the leaderboard,
   hand-ins and the roster page leave it out like any mode never signed up for, but the group merge (settled at the
   start, _event-core playGroup) still counts it, and signing up again (only while sign-up is open) restores the
   same group. Replays already handed in stay kept but no longer show on the leaderboard. */
async function withdraw(store, SEASON, user, list, playerKey, rosterKey) {
    const modes = [...new Set((Array.isArray(list) ? list : []).filter((m) => API_MODE[m]))];
    const me = await store.get(playerKey, { type: 'json' });
    if (!me || !modes.length || !modes.every((m) => me.modes && me.modes[m])) return reply(400, { error: '你沒有報名這個模式', error_en: 'You are not signed up for this mode' });
    const started = !SEASON.test && Date.now() >= SEASON.start;
    for (const m of modes) {
        if (started) me.gone = { ...(me.gone || {}), [m]: { ...me.modes[m], out: Date.now() } };
        delete me.modes[m];
    }
    await store.setJSON(playerKey, me);
    const roster = (await store.get(rosterKey, { type: 'json' })) || {};
    if (Object.keys(me.modes).length || (me.gone && Object.keys(me.gone).length)) roster[me.id] = rosterEntry(me);
    else delete roster[me.id];
    await store.setJSON(rosterKey, roster);
    return reply(200, { ok: true, me: { id: me.id, username: me.username, cc: me.cc, modes: me.modes, alts: me.alts || {} } });
}

/* body.alt = { server, action: 'code' | 'verify' | 'remove', name }. Open the whole season (a player may start
   playing on a private server later), but only for someone who has signed up. */
async function bindAlt(store, SEASON, user, alt, playerKey, rosterKey) {
    const srv = SERVERS[alt.server];
    if (!srv) return reply(400, { error: 'Bad request' });
    const me = await store.get(playerKey, { type: 'json' });
    if (!me || !Object.keys(me.modes || {}).length) return reply(403, { error: '請先報名再綁定私服帳號', error_en: 'Sign up first, then bind a private-server account' });
    const code = altCode(user.id, alt.server);
    if (alt.action === 'code') return reply(200, { code });
    const roster = (await store.get(rosterKey, { type: 'json' })) || {};
    const save = async () => {
        await store.setJSON(playerKey, me);
        roster[me.id] = { ...(roster[me.id] || { username: me.username, cc: me.cc, modes: me.modes }), alts: altNames(me.alts) };
        if (!Object.keys(me.alts).length) delete roster[me.id].alts;
        await store.setJSON(rosterKey, roster);
        return reply(200, { ok: true, alts: me.alts });
    };
    if (alt.action === 'remove') { me.alts = { ...(me.alts || {}) }; delete me.alts[alt.server]; return save(); }
    if (alt.action !== 'verify') return reply(400, { error: 'Bad request' });
    const name = String(alt.name || '').trim().slice(0, 32);
    if (!name) return reply(400, { error: '請輸入私服上的名字', error_en: 'Enter your name on the private server' });
    const same = () => reply(409, { error: '這個名字和你的 osu! 名字一樣，不用綁定：用這個名字打的重播本來就能交', error_en: 'This is the same as your osu! name: replays with it already count, nothing to bind' });
    if (name.toLowerCase() === String(me.username || '').toLowerCase()) return same();
    let u;
    try { u = await srv.user(name); } catch (err) {
        console.error('[event-register] private server', alt.server, err.message);
        return reply(502, { error: `現在連不上 ${srv.label}，請稍後再試`, error_en: `${srv.label} can't be reached right now, please try again later` });
    }
    if (!u) return reply(404, { error: `${srv.label} 上找不到 ${name}`, error_en: `No player called ${name} on ${srv.label}` });
    const low = u.name.toLowerCase();
    if (low === String(me.username || '').toLowerCase()) return same();
    const taken = Object.entries(roster).find(([id, r]) => id !== String(me.id) && (String(r.username || '').toLowerCase() === low || Object.values(r.alts || {}).some((n) => String(n).toLowerCase() === low)));
    if (taken) return reply(409, { error: `${u.name} 已經是另一位報名玩家的名字，不能綁定。如果這是你的帳號，請找站長`, error_en: `${u.name} is already another signed-up player's name. If it is yours, contact the owner` });
    let page;
    try { page = await srv.userpage(u); } catch {
        return reply(502, { error: `現在連不上 ${srv.label}，請稍後再試`, error_en: `${srv.label} can't be reached right now, please try again later` });
    }
    if (!String(page).toLowerCase().includes(code)) {
        return reply(422, { error: `在 ${u.name} 的 ${srv.label} 個人頁（userpage）上找不到驗證碼 ${code}。存檔後再按一次驗證`, error_en: `The code ${code} is not on ${u.name}'s ${srv.label} userpage. Save it there, then verify again` });
    }
    me.alts = { ...(me.alts || {}), [alt.server]: { id: u.id, name: u.name, at: Date.now() } };
    return save();
}
