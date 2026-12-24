/* Server event health check (伺服器活動監控), owner 2026-12-11.

   Run once an hour by the Worker's 5-minute schedule (worker/index.js), from a day before the season
   starts to two days after it ends. Looks for what would go wrong without anyone noticing:
     - the pool is missing, or this round's maps are missing for a mode / group
     - the scoring job (GitHub Actions, scripts/event-score.mjs) has not run for a while
       (its results/heartbeat.json is old: GitHub sometimes skips scheduled runs)
     - hand-ins failing: server errors, or many players refused for the same reason
       (counted by event-submit.js per hour in stats/<hour>.json)
     - new flagged replays waiting in 站長檢查
   Problems go to the owner as a Discord DM (the bot's DM, like discord-servers.js), each one again at
   most every 6 hours while it lasts, plus a note when it is gone. Nothing is sent when all is well.

   GET with the owner's token: the same report as JSON, nothing sent (?test for the test round;
   &notify to send the DM now, to try it). */
const { verifyAuthToken } = require('./_auth-token');
const { getEventStore } = require('./_blobs-store');
const { getEnv } = require('./_cf-env');
const { SEASON, TEST_SEASON, OWNER_OSU_ID, MODES, roundAt, roundWindow } = require('./_event-core');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (statusCode, data) => ({ statusCode, headers: HEADERS, body: JSON.stringify(data) });
const HOUR = 3600000, DAY = 86400000;
const REPEAT = 6 * HOUR; // a problem that lasts is said again this often
const STALE = 2.5 * HOUR; // the scoring runs hourly
const SITE = 'https://osu.hanabirn.xyz';

async function notifyOwner(text) {
    const env = getEnv() || {};
    const token = env.DISCORD_BOT_TOKEN || process.env.DISCORD_BOT_TOKEN;
    const owner = env.DISCORD_OWNER_ID || process.env.DISCORD_OWNER_ID;
    if (!token || !owner) return false;
    const ch = await fetch('https://discord.com/api/v10/users/@me/channels', {
        method: 'POST', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient_id: owner }),
    }).then((r) => (r.ok ? r.json() : null));
    if (!ch || !ch.id) return false;
    const r = await fetch(`https://discord.com/api/v10/channels/${ch.id}/messages`, {
        method: 'POST', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }),
    });
    return r.ok;
}

const ago = (ms) => (ms < HOUR ? `${Math.round(ms / 60000)} 分鐘` : `${(ms / HOUR).toFixed(1)} 小時`);

// what is wrong now: [{ key, text }] (key: the same problem keeps its key from hour to hour)
async function check(season, now = Date.now()) {
    const store = getEventStore();
    const out = [];
    const end = season.start + season.rounds * season.roundDays * DAY;
    const round = roundAt(now, season);

    const pool = await store.get(`${season.id}/pool.json`, { type: 'json' }).catch(() => null);
    if (!pool) out.push({ key: 'pool', text: `圖池檔（${season.id}/pool.json）不見了或讀不到：開賽後圖池會出不來` });
    else if (round) {
        const miss = [];
        for (const m of MODES) for (const g of ['A', 'B']) {
            const picks = pool.rounds && pool.rounds[m] && pool.rounds[m][g] && pool.rounds[m][g][round - 1];
            if (!picks || !picks.length) miss.push(`${m} ${g}`);
        }
        if (miss.length) out.push({ key: `pool-r${round}`, text: `第 ${round} 輪開了，但這些模式／組別沒有圖：${miss.join('、')}` });
    }

    // scoring: only matters once a round has opened (and for a day after the end, for the last results)
    if (now >= season.start && now <= end + DAY) {
        const hb = await store.get(`${season.id}/results/heartbeat.json`, { type: 'json' }).catch(() => null);
        const last = hb ? hb.at : 0;
        if (now - last > STALE) out.push({ key: 'scoring', text: last ? `算分已經 ${ago(now - last)}沒有跑了（GitHub Actions 的 Event score；備援也沒叫起來，請到 GitHub 手動按 Run workflow，或檢查 GH_DISPATCH_TOKEN 是否過期）` : '算分還沒跑過（GitHub Actions 的 Event score）' });
        if (hb && hb.pending) out.push({ key: `pending-${hb.pending}`, text: `站長檢查有 ${hb.pending} 份被標記的重播等你看：${SITE}/#event`, soft: true });
    }

    // hand-ins in the last two hours
    const hours = [now - HOUR, now].map((t) => new Date(t).toISOString().slice(0, 13));
    let ok = 0; const fail = {};
    for (const h of hours) {
        const st = await store.get(`${season.id}/stats/${h}.json`, { type: 'json' }).catch(() => null);
        if (!st) continue;
        ok += st.ok || 0;
        for (const [k, n] of Object.entries(st.fail || {})) fail[k] = (fail[k] || 0) + n;
    }
    const failed = Object.values(fail).reduce((a, b) => a + b, 0);
    const server = Object.entries(fail).filter(([k]) => /^5/.test(k)).reduce((a, [, n]) => a + n, 0);
    if (server) out.push({ key: 'submit-5xx', text: `最近兩小時交成績有 ${server} 次伺服器錯誤（500）：可能有 bug` });
    for (const [k, n] of Object.entries(fail)) {
        if (/^5/.test(k)) continue;
        if (n >= 5 && n >= (ok + failed) * 0.4) out.push({ key: `submit-${k}`, text: `最近兩小時有 ${n} 次交成績被拒絕，原因都是「${k.replace(/^\d+ /, '')}」（成功 ${ok} 次）：可能是 bug，或圖池的圖被更新了` });
    }
    return { season: season.id, round, now, problems: out, submits: { ok, fail } };
}

/* Backup for the scoring job: GitHub skips scheduled runs when it is busy (on 2026-12-11 none of the hourly runs
   came). When the newest results are older than KICK_AFTER, ask GitHub to run the workflow now (workflow_dispatch,
   a fine-grained token with Actions read/write on this repo only, in the Worker secret GH_DISPATCH_TOKEN, made
   by the owner). At most once in KICK_EVERY. While the season or the test round is on. */
const KICK_AFTER = 75 * 60000, KICK_EVERY = 50 * 60000;
const REPO = 'hanabirn/osu-collection-hanabi', WORKFLOW = 'event-score.yml';
async function kickScoring(now = Date.now()) {
    await require('./_event-core').loadSeasonStart(getEventStore()); // the voted start day (s1/start.json)
    const env = getEnv() || {};
    const token = env.GH_DISPATCH_TOKEN || process.env.GH_DISPATCH_TOKEN;
    if (!token) return { kicked: false, why: 'no token' };
    const on = (x) => now >= x.start && now <= x.start + x.rounds * x.roundDays * DAY + DAY;
    if (!on(SEASON) && !on(TEST_SEASON)) return { kicked: false, why: 'nothing running' };
    const store = getEventStore();
    const hb = await Promise.all([SEASON, TEST_SEASON].filter(on).map((x) => store.get(`${x.id}/results/heartbeat.json`, { type: 'json' }).catch(() => null)));
    const last = Math.max(0, ...hb.map((h) => (h && h.at) || 0));
    if (now - last < KICK_AFTER) return { kicked: false, why: 'fresh', last };
    const k = (await store.get('health-kick.json', { type: 'json' }).catch(() => null)) || {};
    if (k.at && now - k.at < KICK_EVERY) return { kicked: false, why: 'kicked recently', last };
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'hanabi-worker', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'main' }),
    });
    await store.setJSON('health-kick.json', { at: now, status: r.status });
    if (!r.ok) console.error('[event-health] dispatch', r.status, await r.text().catch(() => ''));
    return { kicked: r.ok, status: r.status, last };
}

/* The moment a round ends (owner 2026-12-24: the standings stayed on the round before for up to an hour,
   as GitHub starts its scheduled runs late): the Worker's 5-minute tick asks GitHub to score when a round
   has ended (up to 6 hours ago) and the last scoring ran before its end; one ask a round (round-kick.json
   keeps which rounds were asked). The scores are read after the end, so the standings come ~5 minutes
   after the pool changes. */
async function kickRoundEnd(now = Date.now()) {
    const store = getEventStore();
    await require('./_event-core').loadSeasonStart(store);
    const ended = [];
    for (const x of [SEASON, TEST_SEASON]) for (let r = 1; r <= x.rounds; r++) {
        const to = roundWindow(r, x).to;
        if (!(now > to && now - to < 6 * 3600000)) continue;
        const hb = await store.get(`${x.id}/results/heartbeat.json`, { type: 'json' }).catch(() => null);
        if (!(hb && hb.at > to)) ended.push(`${x.id}:${r}`); // scored after the end already: nothing to ask
    }
    if (!ended.length) return { kicked: false, why: 'no round waiting for its scores' };
    const env = getEnv() || {};
    const token = env.GH_DISPATCH_TOKEN || process.env.GH_DISPATCH_TOKEN;
    if (!token) return { kicked: false, why: 'no token' };
    const k =(await store.get('round-kick.json', { type: 'json' }).catch(() => null)) || {};
    const asked = new Set(k.rounds || []);
    const todo = ended.filter((x) => !asked.has(x));
    if (!todo.length) return { kicked: false, why: 'asked already', rounds: ended };
    const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'hanabi-worker', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'main' }),
    });
    if (!r.ok) { console.error('[event-health] round-end dispatch', r.status, await r.text().catch(() => '')); return { kicked: false, status: r.status, rounds: todo }; }
    await store.setJSON('round-kick.json', { rounds: [...asked, ...todo].slice(-40), at: now });
    return { kicked: true, rounds: todo };
}

// the hourly run: tell the owner what is new (or back again after REPEAT), and what has cleared
async function runHealth(now = Date.now(), season = SEASON) {
    await require('./_event-core').loadSeasonStart(getEventStore()); // the voted start day (s1/start.json)
    const end = season.start + season.rounds * season.roundDays * DAY;
    if (now < season.start - DAY || now > end + 2 * DAY) return { skipped: 'outside the season' };
    const store = getEventStore();
    const report = await check(season, now);
    const stateKey = `${season.id}/health-state.json`;
    const state = (await store.get(stateKey, { type: 'json' }).catch(() => null)) || { sent: {} };
    const now2 = report.problems.map((p) => p.key);
    const say = report.problems.filter((p) => !state.sent[p.key] || now - state.sent[p.key] > REPEAT);
    const cleared = Object.keys(state.sent).filter((k) => !now2.includes(k) && !/^pending-/.test(k));
    const lines = [];
    if (say.length) lines.push(`⚠️ 伺服器活動監控（${season.id}${report.round ? `，第 ${report.round} 輪` : ''}）`, ...say.map((p) => `• ${p.text}`));
    if (cleared.length) lines.push(`✅ 已恢復：${cleared.map((k) => ({ scoring: '算分', pool: '圖池', 'submit-5xx': '交成績的伺服器錯誤' }[k] || k)).join('、')}`);
    if (lines.length) await notifyOwner(lines.join('\n'));
    const sent = {};
    for (const p of report.problems) sent[p.key] = say.includes(p) ? now : state.sent[p.key];
    await store.setJSON(stateKey, { at: now, sent });
    return { said: say.length, cleared: cleared.length, problems: now2 };
}

exports.runHealth = runHealth;
exports.kickScoring = kickScoring;
exports.kickRoundEnd = kickRoundEnd;
exports.handler = async (event) => {
    const auth = event.headers.authorization || event.headers.Authorization || '';
    const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
    if (!user || String(user.id) !== OWNER_OSU_ID()) return reply(403, { error: '只有站長能看', error_en: 'Owner only' });
    const q = event.queryStringParameters || {};
    try {
        const season = q.test !== undefined ? TEST_SEASON : SEASON;
        if (q.run !== undefined) return reply(200, await runHealth(Date.now(), season)); // the hourly run, by hand
        if (q.kick !== undefined) return reply(200, await kickScoring()); // the scoring backup, by hand
        const report = await check(season);
        if (q.notify !== undefined) report.dm = await notifyOwner(report.problems.length ? `🧪 監控測試\n${report.problems.map((p) => `• ${p.text}`).join('\n')}` : '🧪 監控測試：目前一切正常');
        return reply(200, report);
    } catch (err) {
        console.error('[event-health]', err);
        return reply(500, { error: String(err.message || err) });
    }
};
