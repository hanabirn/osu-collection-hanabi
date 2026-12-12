/* Server event (伺服器活動): hand in a replay, and read back your own.

   POST  Authorization: Bearer <osu! sign-in token>, body: the .osr as base64
         text (Content-Type text/plain; plain text keeps the Worker from
         copying the bytes one by one). Checks what is cheap to check, keeps
         the file, and lists it under the player. Answers { ok, sub } or
         { error } (Chinese, shown to the player as is).
   GET   ?me, with the token: the player's own record (no files), each
         replay with its official eventScore once the scoring job has run.

   The official 活動分數 is not worked out here (see _event-core.js): the
   page shows the browser's own calculation, and scripts/event-score.mjs
   re-scores every kept replay before the results are shown. */
const { verifyAuthToken } = require('./_auth-token');
const { getEventStore } = require('./_blobs-store');
const { seasonFor, TEST_SEASON, MODES, playGroup, MAX_OSR_BYTES, SCORE_V2, roundAt, roundWindow, seasonOver, parseOsrHeader, modNames, modProblem } = require('./_event-core');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const MAX_SUBS_PER_ROUND = 150; // per player and mode: plenty for retries, not a dump
const reply = (statusCode, data) => ({ statusCode, headers: HEADERS, body: JSON.stringify(data) });


/* Each hand-in's outcome, counted per hour (<season>/stats/<YYYY-MM-DDTHH>.json: { ok, fail: { reason: n } }),
   for the hourly health check (event-health.js): many people failing on the same thing is usually a bug. */
exports.handler = async (event) => {
    await require('./_event-core').loadSeasonStart(getEventStore()); // the voted start day (s1/start.json)
    const res = await handle(event);
    if (event.httpMethod === 'POST' && res.statusCode !== 401) {
        try {
            const auth = event.headers.authorization || event.headers.Authorization || '';
            const SEASON = seasonFor(event, verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null));
            if (SEASON) {
                const store = getEventStore();
                const key = `${SEASON.id}/stats/${new Date().toISOString().slice(0, 13)}.json`;
                const st = (await store.get(key, { type: 'json' })) || { ok: 0, fail: {} };
                if (res.statusCode < 300) st.ok++;
                else { let why = `HTTP ${res.statusCode}`; try { why = `${res.statusCode} ${String(JSON.parse(res.body).error || '').slice(0, 70)}`; } catch { /* keep */ } st.fail[why] = (st.fail[why] || 0) + 1; }
                await store.setJSON(key, st);
            }
        } catch (err) { console.error('[event-submit] stats', err); }
    }
    return res;
};
async function handle(event) {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: { ...HEADERS, 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }, body: '' };
    const auth = event.headers.authorization || event.headers.Authorization || '';
    // the Discord bot's /submit (discord-interactions.js) calls this function directly with viaDiscord: there is no
    // sign-in, the player is the one named in the replay (signed up). Only code can set it, not an HTTP request.
    const viaDiscord = event.viaDiscord === true;
    let user = viaDiscord ? null : verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
    if (!user && !viaDiscord) return reply(401, { error: '請先用 osu! 帳號登入（登入過期的話請重新登入）', error_en: 'Please sign in with your osu! account (sign in again if it expired)' });
    const store = getEventStore();
    // ?test: the test / practice round (from the bot: the owner always, anyone while practice is open; owner 2026-12-12)
    const wantTest = !!(event.queryStringParameters && event.queryStringParameters.test !== undefined);
    const SEASON = viaDiscord ? (!wantTest ? seasonFor({}, null) : event.discordOwner || require('./_event-core').practiceOpen() ? TEST_SEASON : null) : seasonFor(event, user);
    if (!SEASON) return reply(403, require('./_event-core').NO_TEST());
    const playerKey = (id) => `${SEASON.id}/players/${id}.json`;

    try {
        if (event.httpMethod === 'GET' && event.queryStringParameters && event.queryStringParameters.osr) {
            // one of the player's own replays (only their own), so the page can show its formula (owner 2026-12-12)
            const md5 = String(event.queryStringParameters.osr);
            if (!/^[0-9a-f]{32}$/.test(md5)) return reply(400, { error: 'Bad request' });
            const raw = await store.get(`${SEASON.id}/replays/${user.id}/${md5}.osr`, { type: 'arrayBuffer' });
            if (!raw) return reply(404, { error: '找不到這份重播', error_en: 'Replay not found' });
            return reply(200, { osr: Buffer.from(raw).toString('base64') });
        }
        if (event.httpMethod === 'GET') {
            const [me, official] = await Promise.all([
                store.get(playerKey(user.id), { type: 'json' }),
                store.get(`${SEASON.id}/results/me/${user.id}.json`, { type: 'json' }),
            ]);
            const out = me || { id: String(user.id), username: user.username, modes: {}, subs: [] };
            // the official 活動分數 of each replay, once scripts/event-score.mjs has scored it
            for (const sub of out.subs || []) if (official && official[sub.replayMd5] != null) sub.eventScore = official[sub.replayMd5];
            return reply(200, { season: SEASON.id, round: roundAt(Date.now(), SEASON), me: out });
        }
        if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });

        // the file
        const text = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('latin1') : event.body || '';
        if (!text || text.length > (MAX_OSR_BYTES * 4) / 3 + 8) return reply(413, { error: '檔案太大或是空的', error_en: 'The file is too big or empty' });
        const bytes = new Uint8Array(Buffer.from(text.trim(), 'base64'));
        let h;
        try { h = parseOsrHeader(bytes); } catch { return reply(400, { error: '這不是 osu! 的重播檔（.osr），或檔案壞掉了', error_en: 'This is not an osu! replay (.osr), or the file is damaged' }); }
        const mode = MODES[h.mode];

        // who
        if (viaDiscord) {
            const roster = (await store.get(`${SEASON.id}/roster.json`, { type: 'json' })) || {};
            // the osu! name, or a private-server name the player bound (event-register.js, body.alt)
            const id = Object.keys(roster).find((k) => [roster[k].username, ...Object.values(roster[k].alts || {})].some((n) => String(n || '').toLowerCase() === h.player.toLowerCase()));
            if (!id) return reply(403, SEASON.test
                ? { error: `重播裡的玩家 ${h.player} 還沒在網站的練習回合報名（活動頁上方的「🧪 練習回合」）`, error_en: `The player in this replay, ${h.player}, has not signed up for the practice round on the website ("🧪 Practice round" at the top of the event page)` }
                : { error: `重播裡的玩家 ${h.player} 還沒在網站上報名`, error_en: `The player in this replay, ${h.player}, has not signed up on the website` });
            user = { id, username: roster[id].username };
        }
        const me = await store.get(playerKey(user.id), { type: 'json' });
        const names = [user.username, ...Object.values((me && me.alts) || {}).map((a) => a.name)].map((n) => String(n || '').toLowerCase());
        if (!names.includes(h.player.toLowerCase())) {
            return reply(403, { error: `這份重播是 ${h.player} 打的，只能交自己的重播`, error_en: `This replay was played by ${h.player}: you can only hand in your own. Playing on Akatsuki or Mamestagram under another name? Bind that name under How it works · Sign up` });
        }

        // when: a round must be open now, and the replay played inside it
        const round = roundAt(Date.now(), SEASON);
        if (!round) {
            const md = (ms) => { const x = new Date(ms); return `${x.getUTCMonth() + 1}/${x.getUTCDate()}`; };
            if (Date.now() < SEASON.start) return reply(409, { error: `活動還沒開始：第一輪在 ${md(SEASON.start)} 00:00 UTC 開始`, error_en: `The event hasn't started yet: round 1 opens on ${md(SEASON.start)} at 00:00 UTC` });
            if (seasonOver(Date.now(), SEASON)) return reply(409, { error: '這一期活動已經結束，不再收成績了，謝謝參加！', error_en: 'This season of the event is over and no more scores are taken. Thanks for playing!' });
            return reply(409, { error: '現在沒有開放中的回合', error_en: 'No round is open right now' });
        }
        const win = roundWindow(round, SEASON);
        if (!(h.playedAt >= win.from && h.playedAt <= win.to)) {
            return reply(422, { error: '這局不是在這一輪的時間內打的（看重播檔裡記錄的時間）', error_en: 'This play was not made during this round (by the time saved in the replay)' });
        }

        // which map: the player's own mode and group, this round
        const signed = me && me.modes && me.modes[mode] && me.modes[mode].group;
        if (!signed) return reply(403, { error: `你還沒報名 ${['osu!', 'Taiko', 'Catch', 'Mania'][h.mode]} 模式`, error_en: `You have not signed up for ${['osu!', 'Taiko', 'Catch', 'Mania'][h.mode]}` });
        const [pool, roster] = await Promise.all([
            store.get(`${SEASON.id}/pool.json`, { type: 'json' }),
            store.get(`${SEASON.id}/roster.json`, { type: 'json' }),
        ]);
        const group = playGroup(mode, signed, roster, Date.now(), SEASON); // a group under 3 players plays the other's pool
        if (!pool) return reply(503, { error: '圖池還沒準備好，請稍後再試', error_en: 'The pool is not ready yet, please try again later' });
        const pick = (pool.maps[h.beatmapMd5] || []).find((x) => x.mode === mode && x.group === group && x.round === round);
        if (!pick) return reply(422, { error: '這張圖不在你這一組這一輪的圖池裡（也可能是譜面更新過，請重新下載）', error_en: 'This map is not in your group\u0027s pool for this round (or the map was updated: download it again)' });

        // mods
        // NF is optional (owner 2026-12-11): it scores ×1.00 and only keeps a play from failing
        if (!h.lazer && !(h.mods & SCORE_V2)) return reply(422, { error: 'osu!stable 要開 ScoreV2', error_en: 'ScoreV2 is required on osu!stable' });
        const why = modProblem(pick.slot, h.mode, h.mods);
        if (why) return reply(422, { error: why.zh, error_en: why.en });

        // keep it (the same replay twice is fine: nothing changes)
        const subs = me.subs || [];
        const dup = subs.find((s) => s.replayMd5 === h.replayMd5);
        if (dup) return reply(200, { ok: true, again: true, sub: dup });
        if (subs.filter((s) => s.round === round && s.mode === mode).length >= MAX_SUBS_PER_ROUND) {
            return reply(429, { error: '這一輪交太多次了', error_en: 'Too many replays handed in this round' });
        }
        await store.set(`${SEASON.id}/replays/${user.id}/${h.replayMd5}.osr`, bytes);
        const sub = {
            replayMd5: h.replayMd5, beatmapMd5: h.beatmapMd5, beatmapId: pick.beatmapId,
            mode, group, round, slot: pick.slot, mods: modNames(h.mods), client: h.lazer ? 'lazer' : 'stable',
            gameScore: h.score, playedAt: h.playedAt, submittedAt: Date.now(),
        };
        me.username = user.username;
        me.subs = [...subs, sub];
        await store.setJSON(playerKey(user.id), me);
        return reply(200, { ok: true, sub });
    } catch (err) {
        console.error('[event-submit]', err);
        return reply(500, { error: '伺服器出錯了，請稍後再試', error_en: 'Server error, please try again later' });
    }
}
