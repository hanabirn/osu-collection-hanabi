/* Server event (伺服器活動): the prize draw and the winners' messages (owner 2026-12-14).
   GET                       { full: [...], part: [...], notified }   public: who was drawn (shown on 🎁 抽獎名單).
   POST { kind: 'full'|'part' }   owner only: draws one more winner of 全勤獎 (3) / 參加獎 (1) at random, on the server,
                             from the scoring's own lists (results/prizes.json: champions are already left out). One prize
                             per person: someone drawn for 全勤獎 is not drawn again for 參加獎. Saved in <season>/draw.json.
   POST { notify: true }     owner only: tells every winner (champions + drawn) once: an osu! private message to all
                             (Bancho IRC, _osu-irc.js) and a Discord DM to those who linked their osu! account with /link.
   POST { testPm: true }    owner only: a test osu! message to the owner's own account (checks the IRC secrets).
   POST { pmGroup: { mode, group, text: [lines], dry, only: [usernames] } }  owner only: an osu! message from the owner's account to every
                            player signed up in that mode and group (owner 2026-12-18: tell taiko group A it plays its own pool);
                            dry: only the names. Each line under ~150 characters (IRC's 512 bytes; Chinese is 3 bytes a character).
   POST { reset: true }      owner only, test round only: clears the draw.
   The page animates the wheel (A, owner 2026-12-14) to the winner the server picked. */
const crypto = require('crypto');
const { verifyAuthToken } = require('./_auth-token');
const { getEventStore, getDiscordBotStore } = require('./_blobs-store');
const { seasonFor } = require('./_event-core');
const { sendOsuMessages } = require('./_osu-irc');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (statusCode, data) => ({ statusCode, headers: HEADERS, body: JSON.stringify(data) });
const OWNER_OSU_ID = process.env.CHAT_OWNER_OSU_ID || '26696007';
const NEED = { full: 3, part: 1 };
const MODE = { standard: 'osu!', taiko: 'Taiko', catch: 'Catch', mania: 'Mania' };
const SITE = 'https://osu.hanabirn.xyz';

/* No draw when the list is no longer than the prizes (owner 2026-12-14): 全勤獎 with 3 or fewer on the list, everyone on
   it wins; 參加獎 likewise when at most 1 is left after the 全勤獎 winners. They are filled in here, marked auto. */
function autoFill(draw, prizes) {
    if (!prizes || !prizes.over) return draw;
    const pick = (x) => ({ id: x.id, username: x.username, cc: x.cc, auto: true });
    const full = draw.full.length ? draw.full : (prizes.full || []).length <= NEED.full ? (prizes.full || []).map(pick) : [];
    const taken = new Set(full.map((x) => String(x.id)));
    const left = (prizes.part || []).filter((x) => !taken.has(String(x.id)));
    const part = draw.part.length ? draw.part : full.length >= Math.min(NEED.full, (prizes.full || []).length) && left.length <= NEED.part ? left.map(pick) : [];
    return { ...draw, full, part };
}
const CLAIM = 'Hanabi (hanabihanabi)';

function prizeText(w) {
    if (w.prize === 'champion') {
        const m = MODE[w.mode] || w.mode;
        return {
            osu: [`Congratulations! You are a Hanabi Season 1 champion (${m}, group ${w.group}). To claim your prize, message ${CLAIM} on Discord. ${SITE}`, `恭喜！你是 Hanabi Season 1 ${m} 組別 ${w.group} 的冠軍，請在 Discord 找 ${CLAIM} 兌換獎品。`],
            dc: `🏆 **Congratulations!** You are a **Hanabi Season 1 champion** (${m}, group ${w.group}).\n恭喜！你是 Hanabi Season 1 ${m} 組別 ${w.group} 的冠軍！\nTo claim your prize, message **${CLAIM}** on Discord. 兌換獎品請在 Discord 找 **${CLAIM}**。\n${SITE}`,
        };
    }
    const en = w.prize === 'full' ? 'the full attendance draw' : 'the taking-part draw';
    const zh = w.prize === 'full' ? '全勤獎' : '參加獎';
    return {
        osu: [`Congratulations! You won ${en} of Hanabi Season 1: 1 month of osu!supporter. To claim it, message ${CLAIM} on Discord. ${SITE}`, `恭喜！你抽中了 Hanabi Season 1 的${zh}（osu!supporter 1 個月），請在 Discord 找 ${CLAIM} 兌換。`],
        dc: `🎉 **Congratulations!** You won **${en}** of Hanabi Season 1: 1 month of osu!supporter.\n恭喜！你抽中了 Hanabi Season 1 的**${zh}**（osu!supporter 1 個月）！\nTo claim it, message **${CLAIM}** on Discord. 兌換請在 Discord 找 **${CLAIM}**。\n${SITE}`,
    };
}

async function discordDm(token, userId, content) {
    const api = (path, init) => fetch(`https://discord.com/api/v10${path}`, { ...init, headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' } });
    const ch = await api('/users/@me/channels', { method: 'POST', body: JSON.stringify({ recipient_id: userId }) });
    if (!ch.ok) return false;
    const { id } = await ch.json();
    const r = await api(`/channels/${id}/messages`, { method: 'POST', body: JSON.stringify({ content }) });
    return r.ok;
}

exports.handler = async (event) => {
    await require('./_event-core').loadSeasonStart(getEventStore());
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: { ...HEADERS, 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }, body: '' };
    const auth = event.headers.authorization || event.headers.Authorization || '';
    const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
    const SEASON = seasonFor(event, user, { read: event.httpMethod === 'GET' });
    if (!SEASON) return reply(403, require('./_event-core').NO_TEST());
    const store = getEventStore();
    const key = `${SEASON.id}/draw.json`;
    try {
        const prizesP = store.get(`${SEASON.id}/results/prizes.json`, { type: 'json' }).catch(() => null);
        let draw = (await store.get(key, { type: 'json' })) || { full: [], part: [], notified: null };
        draw = autoFill(draw, await prizesP);
        if (event.httpMethod === 'GET') return reply(200, { now: Date.now(), full: draw.full, part: draw.part, notified: draw.notified ? { at: draw.notified.at } : null });
        if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
        if (!user || String(user.id) !== String(OWNER_OSU_ID)) return reply(403, { error: '只有站長可以抽獎', error_en: 'Owner only' });
        let body;
        try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Bad request' }); }

        if (body.testPm) {
            const r = await sendOsuMessages([{ to: user.username, text: 'Hanabi: test message for the event winners (osu! messages work). 測試訊息：活動得獎通知可以送出。' }]);
            return reply(r.sent[0] ? 200 : 502, { ok: !!r.sent[0], error: r.error || null });
        }
        if (body.pmGroup) {
            const { mode, group, text, dry, only } = body.pmGroup;
            // only: usernames to keep (owner 2026-12-19: just the players whose replaced-map scores stopped counting)
            const keep = Array.isArray(only) && only.length ? new Set(only.map((x) => String(x).toLowerCase())) : null;
            const lines = [].concat(text || []).map((x) => String(x).trim()).filter(Boolean);
            if (!['standard', 'taiko', 'catch', 'mania'].includes(mode) || !['A', 'B'].includes(group) || (!dry && !lines.length)) return reply(400, { error: 'Bad request' });
            if (lines.some((x) => new TextEncoder().encode(x).length > 440)) return reply(400, { error: '有一行太長了', error_en: 'A line is too long' });
            const roster = (await store.get(`${SEASON.id}/roster.json`, { type: 'json' }).catch(() => null)) || {};
            const to = Object.values(roster).filter((p) => p.modes && p.modes[mode] && p.modes[mode].group === group && p.username).map((p) => p.username).filter((u) => !keep || keep.has(u.toLowerCase()));
            if (dry) return reply(200, { to });
            const r = await sendOsuMessages(to.map((name) => ({ to: name, text: lines })));
            return reply(r.error ? 502 : 200, { to, sent: r.sent, offline: r.offline || [], error: r.error || null });
        }
        if (body.reset) {
            if (!SEASON.test) return reply(400, { error: '正式活動的抽獎結果不能清掉', error_en: 'Only the test round can be reset' });
            await store.setJSON(key, { full: [], part: [], notified: null });
            return reply(200, { full: [], part: [], notified: null });
        }

        const prizes = await prizesP;
        if (!prizes || (!prizes.over && !SEASON.test)) return reply(400, { error: '總決賽結束、最後一次算分之後才能抽獎', error_en: 'The draw opens after the Grand Finals are scored' });

        if (body.kind) {
            const kind = body.kind;
            if (!NEED[kind]) return reply(400, { error: 'Bad request' });
            if (draw[kind].some((x) => x.auto)) return reply(400, { error: '名單人數不超過名額，不用抽，全部得獎', error_en: 'No draw needed: everyone on the list wins' });
            if (draw[kind].length >= NEED[kind]) return reply(400, { error: '這個獎已經抽完了', error_en: 'This draw is complete' });
            const taken = new Set([...draw.full, ...draw.part].map((x) => String(x.id)));
            const pool = (prizes[kind] || []).filter((x) => !taken.has(String(x.id)));
            if (!pool.length) return reply(400, { error: '名單裡沒有可以抽的人了', error_en: 'Nobody left to draw' });
            const w = pool[crypto.randomInt(pool.length)];
            draw[kind].push({ id: w.id, username: w.username, cc: w.cc, at: Date.now() });
            await store.setJSON(key, draw);
            return reply(200, { winner: w, pool: pool.map((x) => ({ id: x.id, username: x.username })), full: draw.full, part: draw.part });
        }

        if (body.notify) {
            const winners = [
                ...(prizes.champions || []).map((c) => ({ ...c, prize: 'champion' })),
                ...draw.full.map((x) => ({ ...x, prize: 'full' })),
                ...draw.part.map((x) => ({ ...x, prize: 'part' })),
            ];
            const done = (draw.notified && draw.notified.sent) || {};
            const todo = winners.filter((w) => !done[`${w.prize}|${w.mode || ''}|${w.id}`]);
            // Discord: the /link map, osu! id -> Discord user
            const linkByOsu = {};
            try {
                const dstore = getDiscordBotStore();
                const { blobs } = await dstore.list();
                const keys = blobs.map((b) => b.key).filter((k) => k.startsWith('link:'));
                const links = await Promise.all(keys.map((k) => dstore.get(k, { type: 'json' }).catch(() => null)));
                keys.forEach((k, i) => { if (links[i] && links[i].osuUserId) linkByOsu[String(links[i].osuUserId)] = k.slice(5); });
            } catch (err) { console.error('[event-draw] links', err); }
            const token = process.env.DISCORD_BOT_TOKEN;
            const osuRes = await sendOsuMessages(todo.map((w) => ({ to: w.username, text: prizeText(w).osu })));
            const results = [];
            for (let i = 0; i < todo.length; i++) {
                const w = todo[i];
                const dcId = linkByOsu[String(w.id)];
                let dc = null;
                if (dcId && token) { try { dc = await discordDm(token, dcId, prizeText(w).dc); } catch { dc = false; } }
                const osu = !!(osuRes.sent && osuRes.sent[i]);
                if (osu || dc) done[`${w.prize}|${w.mode || ''}|${w.id}`] = { osu, dc, at: Date.now() };
                results.push({ username: w.username, prize: w.prize, mode: w.mode || null, osu, discord: dc });
            }
            draw.notified = { at: Date.now(), sent: done };
            await store.setJSON(key, draw);
            return reply(200, { results, osuError: osuRes.error || null, already: winners.length - todo.length });
        }
        return reply(400, { error: 'Bad request' });
    } catch (err) {
        console.error('[event-draw]', err);
        return reply(500, { error: 'server error' });
    }
};
