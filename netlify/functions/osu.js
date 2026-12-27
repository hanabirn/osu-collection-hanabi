const V2 = require('./_osu-v2-fallback');

/* osu! API v1 從 Cloudflare Workers 打過去會被 429 限流（實測約 3/10），
   原因是 Workers 的對外 IP 是共用的，osu! 以 IP 計算配額。Netlify 上
   沒遇到是因為它的 CDN 會快取函式回應，真正打到上游的次數少得多。
   這裡退避重試：429 是暫時性的，隔幾百毫秒再試多半就過了。 */
async function apiFetch(url, label, delays = [400, 1200, 2500]) {
    let res;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
        res = await fetch(url);
        if (res.status !== 429) return res;
        if (attempt < delays.length) {
            await new Promise((r) => setTimeout(r, delays[attempt]));
        }
    }
    console.error(`osu! API v1 ${label}: 重試 ${delays.length} 次後仍為 429`);
    return res;
}

/* osu! API v1 失敗時回的是 HTML 錯誤頁，不是 JSON。原本各分支直接
   res.json()，於是任何上游問題都變成看不懂的
   "Unexpected token '<'" —— 看不出是金鑰失效、被速率限制，還是被擋。
   這裡集中檢查狀態碼與內容型別，並把實情記進 log。 */
async function readApiJson(res, label) {
    const body = await res.text();
    if (!res.ok || body.trimStart().startsWith('<')) {
        console.error(
            `osu! API v1 ${label} 失敗: HTTP ${res.status} ${res.headers.get('content-type') ?? ''} ` +
                body.slice(0, 200).replace(/\s+/g, ' '),
        );
        throw new Error(`osu! API v1 ${label} 失敗 (HTTP ${res.status})`);
    }
    return JSON.parse(body);
}

/* v1 first; refused twice (or anything but an answer), the same question goes to API v2 (_osu-v2-fallback.js: 2 of 10
   map windows failed on 429 even after all the retries, 2026-12-26). v2 failing too: v1's longer retries, as before. */
async function v1OrV2(url, label, viaV2) {
    try { return await readApiJson(await apiFetch(url, label, [400]), label); }
    catch {
        try { return await viaV2(); }
        catch (err) { console.error(`osu! API v2 for ${label}, back to v1:`, err && err.message); }
    }
    return readApiJson(await apiFetch(url, label, [1200, 2500]), label);
}

/* 最佳成績與最近遊玩改用 osu! API v2：v1 只有 stable 的成績與 stable pp，lazer 的
   成績根本不在清單裡（玩家反映「顯示的不是最高的」）。v2 的清單跟 osu! 官網一樣
   （含 lazer 成績、官方 pp）。這裡把 v2 的成績轉成 v1 的欄位，網頁那邊（js/osu.js、
   skill-radar.js、clear-progress.js）不用改；v2 失敗時退回 v1。 */
const MODE_V2 = ['osu', 'taiko', 'fruits', 'mania'];
const MOD_BITS = { NF: 1, EZ: 2, TD: 4, HD: 8, HR: 16, SD: 32, DT: 64, RX: 128, HT: 256, NC: 576, FL: 1024, AT: 2048, SO: 4096, AP: 8192, PF: 16416,
    '4K': 32768, '5K': 65536, '6K': 131072, '7K': 262144, '8K': 524288, FI: 1048576, RD: 2097152, CN: 4194304, TP: 8388608, '9K': 16777216, CP: 33554432,
    '1K': 67108864, '3K': 134217728, '2K': 268435456, SV2: 536870912, MR: 1073741824 };
const v1Date = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 19).replace('T', ' '); };
function v2ToV1(sc, mode) {
    const st = sc.statistics || {};
    const n = (k) => st[k] || 0;
    // the judgement counts in v1's names, per mode
    const c = mode === 2 ? { geki: 0, katu: n('small_tick_miss'), c300: n('great'), c100: n('large_tick_hit'), c50: n('small_tick_hit'), miss: n('miss') + n('large_tick_miss') }
        : mode === 3 ? { geki: n('perfect'), katu: n('good'), c300: n('great'), c100: n('ok'), c50: n('meh'), miss: n('miss') }
            : { geki: 0, katu: 0, c300: n('great'), c100: n('ok'), c50: n('meh'), miss: n('miss') };
    const mods = (sc.mods || []).map((m) => (typeof m === 'string' ? m : m && m.acronym));
    const bits = mods.reduce((b, m) => b | (MOD_BITS[m] || 0), 0);
    return {
        beatmap_id: String(sc.beatmap_id || (sc.beatmap && sc.beatmap.id) || ''),
        score_id: String(sc.legacy_score_id || sc.id || ''),
        score: String(sc.legacy_total_score || sc.total_score || 0),
        maxcombo: String(sc.max_combo || 0),
        count50: String(c.c50), count100: String(c.c100), count300: String(c.c300), countmiss: String(c.miss), countkatu: String(c.katu), countgeki: String(c.geki),
        perfect: (sc.legacy_perfect != null ? sc.legacy_perfect : sc.is_perfect_combo) ? '1' : '0',
        enabled_mods: String(bits),
        user_id: String(sc.user_id || ''),
        date: v1Date(sc.ended_at || sc.created_at),
        rank: sc.passed === false ? 'F' : sc.rank,
        pp: sc.pp != null ? String(sc.pp) : null,
        replay_available: sc.has_replay ? '1' : '0',
        // from v2 only: the score's own accuracy and whether it was set on lazer
        accuracy: sc.accuracy, lazer: !sc.legacy_score_id,
    };
}
async function v2Scores(type, user, userType, mode, limit) {
    const { getOsuToken } = require('./_osu-auth');
    const token = await getOsuToken();
    const h = { Authorization: `Bearer ${token}`, Accept: 'application/json', 'x-api-version': '20240529' };
    const m = MODE_V2[Number(mode) || 0] || 'osu';
    let id = user;
    if (userType === 'string' || !/^\d+$/.test(String(user))) {
        const r = await fetch(`https://osu.ppy.sh/api/v2/users/${encodeURIComponent('@' + user)}/${m}`, { headers: h });
        if (!r.ok) throw new Error(`v2 user ${r.status}`);
        id = (await r.json()).id;
    }
    const q = new URLSearchParams({ mode: m, limit: String(Math.min(100, Math.max(1, Number(limit) || 10))) });
    if (type === 'recent') q.set('include_fails', '1');
    const r = await fetch(`https://osu.ppy.sh/api/v2/users/${id}/scores/${type}?${q}`, { headers: h });
    if (!r.ok) throw new Error(`v2 scores ${r.status}`);
    return (await r.json()).map((sc) => v2ToV1(sc, Number(mode) || 0));
}

/* How long each kind of answer may be reused (worker/index.js keeps any answer
   that says public, max-age; before this, nothing here was cached, so every
   mode switch on the 玩家 page sent dozens of lookups to osu! from the workers'
   shared IP and got rate limited: lists came back empty, the radar blank and
   adding a map failed). A beatmap's details hardly change; a player's best
   scores and profile can wait two minutes; recent plays half a minute. */
const MAX_AGE = { recent: 30, best: 120, user: 120, mapper: 600, score: 60, board: 300, beatmaps: 3600, empty: 300 };

exports.handler = async (event) => {
    const API_KEY = process.env.OSU_API_KEY;
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json',
    };
    const ok = (data, age) => ({
        statusCode: 200,
        headers: { ...headers, 'Cache-Control': `public, max-age=${Array.isArray(data) && !data.length ? Math.min(age, MAX_AGE.empty) : age}` },
        body: JSON.stringify(data),
    });

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }

    try {
        const qs = event.queryStringParameters || {};
        const params = new URLSearchParams({ k: API_KEY });

        if (qs.recent) {
            try { return ok(await v2Scores('recent', qs.recent, qs.recent_type, qs.m, qs.limit || '10'), MAX_AGE.recent); }
            catch (err) { console.error('osu! API v2 recent, falling back to v1:', err && err.message); }
            params.set('u', qs.recent);
            params.set('type', qs.recent_type === 'string' ? 'string' : 'id');
            params.set('limit', qs.limit || '10');
            if (qs.m !== undefined) params.set('m', qs.m);
            const res = await apiFetch(`https://osu.ppy.sh/api/get_user_recent?${params.toString()}`, 'get_user_recent');
            const data = await readApiJson(res, 'get_user_recent');
            return ok(data, MAX_AGE.recent);
        }

        if (qs.best) {
            try { return ok(await v2Scores('best', qs.best, qs.best_type, qs.m, qs.limit || '10'), MAX_AGE.best); }
            catch (err) { console.error('osu! API v2 best, falling back to v1:', err && err.message); }
            params.set('u', qs.best);
            params.set('type', qs.best_type === 'string' ? 'string' : 'id');
            params.set('limit', qs.limit || '10');
            if (qs.m !== undefined) params.set('m', qs.m);
            const res = await apiFetch(`https://osu.ppy.sh/api/get_user_best?${params.toString()}`, 'get_user_best');
            const data = await readApiJson(res, 'get_user_best');
            return ok(data, MAX_AGE.best);
        }

        if (qs.u) {
            params.set('u', qs.u);
            params.set('type', qs.type === 'string' ? 'string' : 'id');
            if (qs.m !== undefined) params.set('m', qs.m);
            const data = await v1OrV2(`https://osu.ppy.sh/api/get_user?${params.toString()}`, 'get_user', () => V2.user(qs.u, qs.type === 'string', qs.m));
            return ok(data, MAX_AGE.user);
        }

        if (qs.mapper) {
            // API v2 first: v1 stops at 500 difficulties, graveyard and guest ones among them, so it can leave most
            // of a mapper's sets out (Blue Dragon: all 66 ranked or loved ones, 2026-12-26). v1 only when v2 fails.
            try { return ok(await V2.mapper(qs.mapper, qs.mapper_type === 'string'), MAX_AGE.mapper); }
            catch (err) { console.error('osu! API v2 mapper, falling back to v1:', err && err.message); }
            params.set('u', qs.mapper);
            params.set('type', qs.mapper_type === 'string' ? 'string' : 'id');
            if (qs.m !== undefined) params.set('m', qs.m);
            const res = await apiFetch(`https://osu.ppy.sh/api/get_beatmaps?${params.toString()}`, 'get_beatmaps');
            const data = await readApiJson(res, 'get_beatmaps');
            return ok(data, MAX_AGE.mapper);
        }

        if (qs.scoreBeatmap) {
            // get_scores' own `u` filters to just that player's score(s) on
            // this one beatmap — exactly "did this user play this map, and
            // with what rank/miss count" (see checkCollectionPlayedStatus()).
            params.set('b', qs.scoreBeatmap);
            if (qs.scoreUser) {
                params.set('u', qs.scoreUser);
                params.set('type', qs.scoreUserType === 'string' ? 'string' : 'id');
            }
            if (qs.m !== undefined) params.set('m', qs.m);
            // with these mods only (技能雷達's history looks up an old best score osu!track recorded, by its mods)
            if (qs.scoreUser && /^\d{1,10}$/.test(String(qs.scoreMods || ''))) params.set('mods', qs.scoreMods);
            // One player's score, or (no scoreUser) the map's leaderboard top
            // N for the beatmap details drawer — capped at 50.
            const lbLimit = Math.min(50, Math.max(1, parseInt(qs.limit, 10) || 1));
            params.set('limit', qs.scoreUser ? '1' : String(lbLimit));
            const data = await v1OrV2(`https://osu.ppy.sh/api/get_scores?${params.toString()}`, 'get_scores', () => {
                if (qs.scoreUserType === 'string') throw new Error('only v1 can');
                return qs.scoreUser ? V2.userScore(qs.scoreBeatmap, qs.scoreUser, qs.m, v2ToV1, params.get('mods')) : V2.board(qs.scoreBeatmap, qs.m, lbLimit, v2ToV1);
            });
            return ok(data, qs.scoreMods !== undefined && qs.scoreUser ? MAX_AGE.beatmaps : qs.scoreUser ? MAX_AGE.score : MAX_AGE.board);
        }

        if (qs.b) params.set('b', qs.b);
        if (qs.s) params.set('s', qs.s);
        // h=<md5>: look a beatmap up by its file hash — used when importing an
        // in-game collection.db (js/osu.js importOsuGameCollection), whose
        // entries are MD5 hashes rather than ids.
        if (qs.h) params.set('h', qs.h);

        const data = await v1OrV2(`https://osu.ppy.sh/api/get_beatmaps?${params.toString()}`, 'get_beatmaps', () => V2.beatmaps(qs));
        return ok(data, MAX_AGE.beatmaps);
    } catch (err) {
        return { statusCode: 500, headers: { ...headers, 'Cache-Control': 'no-store' }, body: JSON.stringify({ error: err.message }) };
    }
};
