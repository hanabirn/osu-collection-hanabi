/* The start-day vote (owner 2026-12-11). The poll is a message in "Have Fun !" #announcement with the reactions
   1️⃣ 12/18, 2️⃣ 12/20, 3️⃣ 12/22, 4️⃣ 12/24 (START_VOTE in _event-core.js). From 12/14 12:00 UTC the 5-minute cron
   (worker/index.js) runs this until it is done:
     1. counts each reaction's people, leaving out bots and the poll's author (they put all four reactions on as buttons);
     2. most votes wins; a tie goes to the later day (owner);
     3. keeps the pick in the event bucket as s1/start.json: every event function and the scoring read it, so the
        page's dates, the rounds and the sign-up deadline follow and the "being voted on" notice goes away;
     4. DMs the owner, then posts the result in #announcement.
   A step that fails is tried again 5 minutes later; the file says what is done. */
const { getEnv } = require('./_cf-env');
const { getEventStore } = require('./_blobs-store');
const { START_VOTE } = require('./_event-core');

const API = 'https://discord.com/api/v10';
const SITE = 'https://osu.hanabirn.xyz';
const KEY = 's1/start.json';
const ROLE = '1579598476831101091'; // @Osu Event Receiver, pinged as the poll did (owner 2026-12-11)
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_ZH = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
const md = (ms) => { const d = new Date(ms); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };

function discord(token) {
    return async (path, init = {}) => {
        const r = await fetch(API + path, { ...init, headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
        if (!r.ok) throw new Error(`Discord ${path.split('?')[0]} ${r.status}: ${(await r.text()).slice(0, 200)}`);
        return r.status === 204 ? null : r.json();
    };
}

// people per option, without bots and the poll's author
async function count(api) {
    const msg = await api(`/channels/${START_VOTE.channel}/messages/${START_VOTE.message}`);
    const author = msg.author && msg.author.id;
    const votes = [];
    for (const e of START_VOTE.emojis) {
        const seen = new Set();
        let after = '';
        for (;;) { // 100 people a page
            const page = await api(`/channels/${START_VOTE.channel}/messages/${START_VOTE.message}/reactions/${encodeURIComponent(e)}?limit=100${after ? `&after=${after}` : ''}`);
            for (const u of page) if (!u.bot && u.id !== author) seen.add(u.id);
            if (page.length < 100) break;
            after = page[page.length - 1].id;
        }
        votes.push(seen.size);
    }
    return votes;
}

// the most votes; on a tie the later day (owner 2026-12-11)
function pick(votes) {
    let best = 0;
    votes.forEach((v, i) => { if (v >= votes[best]) best = i; });
    return best;
}

function announcement(votes, best) {
    const start = START_VOTE.days[best];
    const d = new Date(start);
    const tie = votes.filter((v) => v === votes[best]).length > 1;
    const list = START_VOTE.days.map((ms, i) => `${START_VOTE.emojis[i]} ${md(ms)} — **${votes[i]}**`).join(' · ');
    return [
        `<@&${ROLE}>`,
        `📢 **The vote is in: the HAVE FUN !! osu! event (Season 1) starts on ${md(start)} (${DAYS_EN[d.getUTCDay()]}), 00:00 UTC!**`,
        `📢 **投票結果：HAVE FUN !! osu! 活動第一期在 ${md(start)}（${DAYS_ZH[d.getUTCDay()]}）00:00 UTC 開始！**`,
        '',
        list,
        tie ? 'It was a tie, so the later day wins. · 平手，所以選比較晚的那天。' : '',
        '',
        `Sign up on the website until round 1 ends, ${md(start + 3 * 86400000 - 1)} 23:59 UTC (no need to be in this server): <${SITE}/#event>`,
        `在網站報名，到第一輪結束（${md(start + 3 * 86400000 - 1)} 23:59 UTC）為止（不用加入伺服器也能參加）：<${SITE}/#event>`,
    ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
}

async function runVote(now = Date.now()) {
    if (now < START_VOTE.endsAt) return { skip: 'vote still open' };
    if (now > START_VOTE.endsAt + 3 * 86400000) return { skip: 'too late' }; // stops trying after 3 days
    const env = getEnv() || {};
    const token = env.DISCORD_BOT_TOKEN || process.env.DISCORD_BOT_TOKEN;
    if (!token) return { error: 'no bot token' };
    const api = discord(token);
    const store = getEventStore();
    let done = null;
    try { done = await store.get(KEY, { type: 'json' }); } catch { done = null; }
    if (done && done.posted && done.dm) return { skip: 'done', start: done.start };
    if (!done || !done.start) {
        const votes = await count(api);
        const best = pick(votes);
        done = { start: START_VOTE.days[best], votes, pickedAt: now, posted: false, dm: false };
        await store.setJSON(KEY, done);
    }
    const best = START_VOTE.days.indexOf(done.start);
    if (!done.dm) {
        const owner = env.DISCORD_OWNER_ID || process.env.DISCORD_OWNER_ID;
        if (owner) {
            const ch = await api('/users/@me/channels', { method: 'POST', body: JSON.stringify({ recipient_id: owner }) });
            await api(`/channels/${ch.id}/messages`, { method: 'POST', body: JSON.stringify({ content: `🗳️ 投票結束：活動第一期在 ${md(done.start)} 00:00 UTC 開始（${done.votes.map((v, i) => `${md(START_VOTE.days[i])} ${v} 票`).join('、')}）。網站的日期已經自動改好，bot 接著把結果貼到 #announcement（貼不上的話 5 分鐘後再試）。`, allowed_mentions: { parse: [] } }) });
        }
        done.dm = true;
        await store.setJSON(KEY, done);
    }
    if (!done.posted) {
        await api(`/channels/${START_VOTE.channel}/messages`, { method: 'POST', body: JSON.stringify({ content: announcement(done.votes, best), allowed_mentions: { roles: [ROLE] } }) });
        done.posted = true;
        await store.setJSON(KEY, done);
    }
    return { start: new Date(done.start).toISOString(), votes: done.votes };
}

module.exports = { runVote, count, pick, announcement };
