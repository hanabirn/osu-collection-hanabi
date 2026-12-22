/* Server event (伺服器活動): the players' feedback form after a season (owner 2026-12-22).

   Who: a player who signed up (owner 2026-12-22: also those who never handed in a score). Their player file
   holds a mode, or a mode they left after the start (gone), or a hand-in.
   When: the owner opens it (POST { open: true }) once the Grand Finals are scored and the winners are
   settled; it can't be opened before results/prizes.json says the season is over (the test round may).
   Answers can be changed until the owner closes the form.

   GET  with the token   { open, eligible, mine, owner }    mine: the player's own answers, to edit
   GET  ?status          { open }                           no sign-in: whether the page shows the tab
   POST with the token   { answers, anon }                  save (or replace) the player's answers; the
                         owner gets a Discord DM for a new one. anon: the owner sees the answers, not the name.
   owner only:
   GET  ?all             { open, answers: [...], eligible: n }   every answer (anonymous ones without a name)
   POST { open: bool }   open or close the form
   POST { pm: { text: [lines], dry } }   a reminder (owner 2026-12-22): one week after the form first opened, an osu!
                         message from the owner's account to every signed-up player who has NOT answered yet
                         (the test round: any time); dry: only the names and when it may be sent.
                         (dry: only the names); each line under ~150 characters (IRC's 512 bytes).

   Kept in the event store: <season>/feedback/open.json, <season>/feedback/answers/<osu id>.json. */
const { verifyAuthToken } = require('./_auth-token');
const { getEventStore } = require('./_blobs-store');
const { seasonFor } = require('./_event-core');
const { getEnv } = require('./_cf-env');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (statusCode, data) => ({ statusCode, headers: HEADERS, body: JSON.stringify(data) });
const OWNER_OSU_ID = process.env.CHAT_OWNER_OSU_ID || '26696007';
const SITE = 'https://osu.hanabirn.xyz';

// the form's questions: what each answer may be (the page has the words)
const ONE = { rounds: ['0', '1-2', '3-4', '5-6', '7'], how: ['discord', 'site', 'friend', 'osupm', 'other'], via: ['site', 'bot', 'app', 'mixed'], len: ['short', 'ok', 'long'], hidden: ['like', 'same', 'live'], next: ['yes', 'maybe', 'no'] };
const MANY = { modes: ['standard', 'taiko', 'catch', 'mania'], why: ['time', 'forgot', 'hard', 'easy', 'maps', 'submit', 'behind', 'other'], want: ['7k', 'more', 'fewer', 'maps', 'team', '1v1', 'theme', 'prizes', 'other'] };
const RATE = ['fun', 'diff', 'maps', 'submit', 'formula', 'groups', 'page'];
const TEXT = { whyOther: 120, howOther: 120, wantOther: 120, fav: 200, bugs: 1500, words: 1500 };
const NEEDED = ['modes', 'rounds', 'fun', 'next'];

function clean(a) {
    if (!a || typeof a !== 'object') return null;
    const out = {};
    for (const [k, list] of Object.entries(ONE)) if (list.includes(a[k])) out[k] = a[k];
    for (const [k, list] of Object.entries(MANY)) if (Array.isArray(a[k])) out[k] = [...new Set(a[k].filter((x) => list.includes(x)))];
    for (const k of RATE) { const n = Number(a[k]); if (Number.isInteger(n) && n >= 1 && n <= 5) out[k] = n; }
    for (const [k, max] of Object.entries(TEXT)) { const s = String(a[k] || '').trim().slice(0, max); if (s) out[k] = s; }
    if (!out.why || !out.why.includes('other')) delete out.whyOther;
    if (out.how !== 'other') delete out.howOther;
    if (!out.want || !out.want.includes('other')) delete out.wantOther;
    const missing = NEEDED.filter((k) => out[k] == null || (Array.isArray(out[k]) && !out[k].length));
    return { out, missing };
}

async function dmOwner(text) {
    const env = getEnv() || {};
    const token = env.DISCORD_BOT_TOKEN || process.env.DISCORD_BOT_TOKEN;
    const owner = env.DISCORD_OWNER_ID || process.env.DISCORD_OWNER_ID;
    if (!token || !owner) return;
    try {
        const ch = await fetch('https://discord.com/api/v10/users/@me/channels', { method: 'POST', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ recipient_id: owner }) }).then((r) => (r.ok ? r.json() : null));
        if (ch && ch.id) await fetch(`https://discord.com/api/v10/channels/${ch.id}/messages`, { method: 'POST', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text.slice(0, 1900), allowed_mentions: { parse: [] } }) });
    } catch (err) { console.error('[event-feedback] DM', err); }
}

// players who may answer: signed up (a mode now or left after the start, or a hand-in)
const WEEK = 7 * 24 * 3600 * 1000;
const signedUp = (me) => !!(me && ((me.modes && Object.keys(me.modes).length) || (me.gone && Object.keys(me.gone).length) || (me.subs || []).length));
async function eligibleList(store, SEASON) {
    const roster = (await store.get(`${SEASON.id}/roster.json`, { type: 'json' }).catch(() => null)) || {};
    const ids = Object.keys(roster);
    const files = await Promise.all(ids.map((id) => store.get(`${SEASON.id}/players/${id}.json`, { type: 'json' }).catch(() => null)));
    return ids.map((id, i) => ({ id, username: (files[i] && files[i].username) || roster[id].username, subs: ((files[i] && files[i].subs) || []).length }))
        .filter((p, i) => signedUp(files[i]) && p.username);
}

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: { ...HEADERS, 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }, body: '' };
    const store = getEventStore();
    await require('./_event-core').loadSeasonStart(store);
    const qs = event.queryStringParameters || {};
    const auth = (event.headers && (event.headers.authorization || event.headers.Authorization)) || '';
    const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
    const SEASON = seasonFor(event, user, { read: event.httpMethod === 'GET' });
    if (!SEASON) return reply(403, require('./_event-core').NO_TEST());
    const owner = !!(user && String(user.id) === String(OWNER_OSU_ID));
    const openKey = `${SEASON.id}/feedback/open.json`;
    const ansKey = (id) => `${SEASON.id}/feedback/answers/${id}.json`;
    try {
        const openState = (await store.get(openKey, { type: 'json' }).catch(() => null)) || { open: false };
        if (event.httpMethod === 'GET') {
            if (qs.status !== undefined && !user) return reply(200, { open: !!openState.open });
            if (!user) return reply(401, { error: '請先用 osu! 登入', error_en: 'Sign in with osu! first' });
            if (qs.all !== undefined) {
                if (!owner) return reply(403, { error: '只有站長看得到', error_en: 'Owner only' });
                const { blobs } = await store.list({ prefix: `${SEASON.id}/feedback/answers/` });
                const all = (await Promise.all(blobs.map((b) => store.get(b.key, { type: 'json' }).catch(() => null)))).filter(Boolean)
                    .map((x) => (x.anon ? { anon: true, at: x.at, updated: x.updated, answers: x.answers } : x))
                    .sort((a, b) => (b.updated || b.at) - (a.updated || a.at));
                const eligible = await eligibleList(store, SEASON);
                const pm = await store.get(`${SEASON.id}/feedback/pm.json`, { type: 'json' }).catch(() => null);
                return reply(200, { open: !!openState.open, openedAt: openState.at || null, answers: all, eligible: eligible.length, pm: pm ? { at: pm.at, n: (pm.to || []).length } : null });
            }
            const [me, mine] = await Promise.all([
                store.get(`${SEASON.id}/players/${user.id}.json`, { type: 'json' }).catch(() => null),
                store.get(ansKey(user.id), { type: 'json' }).catch(() => null),
            ]);
            return reply(200, { open: !!openState.open, eligible: signedUp(me), mine: mine ? { answers: mine.answers, anon: !!mine.anon, updated: mine.updated || mine.at } : null, owner });
        }
        if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
        if (!user) return reply(401, { error: '請先用 osu! 登入', error_en: 'Sign in with osu! first' });
        let body;
        try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Bad request' }); }

        if (typeof body.open === 'boolean') {
            if (!owner) return reply(403, { error: '只有站長可以開放', error_en: 'Owner only' });
            if (body.open && !SEASON.test) {
                const prizes = await store.get(`${SEASON.id}/results/prizes.json`, { type: 'json' }).catch(() => null);
                if (!prizes || !prizes.over) return reply(400, { error: '總決賽算完分之後才能開放', error_en: 'It opens once the Grand Finals are scored' });
            }
            const next = { open: body.open, at: body.open ? (openState.at || Date.now()) : openState.at || null, closedAt: body.open ? null : Date.now() };
            await store.setJSON(openKey, next);
            return reply(200, next);
        }
        if (body.pm) {
            if (!owner) return reply(403, { error: '只有站長可以傳訊息', error_en: 'Owner only' });
            const lines = [].concat(body.pm.text || []).map((x) => String(x).trim()).filter(Boolean);
            if (lines.some((x) => new TextEncoder().encode(x).length > 440)) return reply(400, { error: '有一行太長了', error_en: 'A line is too long' });
            // only those who have not answered (anonymous answers are filed by id too)
            const { blobs } = await store.list({ prefix: `${SEASON.id}/feedback/answers/` });
            const answered = new Set(blobs.map((b) => b.key.split('/').pop().replace(/\.json$/, '')));
            const to = (await eligibleList(store, SEASON)).filter((p) => !answered.has(String(p.id))).map((p) => p.username).filter((n) => String(n).toLowerCase() !== 'hanabi_rn');
            const sendAfter = openState.at ? openState.at + WEEK : null;
            if (body.pm.dry) return reply(200, { to, answered: answered.size, sendAfter: SEASON.test ? null : sendAfter });
            if (!SEASON.test && (!sendAfter || Date.now() < sendAfter)) return reply(400, { error: '表單開放滿一週後才能寄提醒', error_en: 'The reminder can be sent one week after the form opened' });
            if (!to.length) return reply(400, { error: '大家都填了，沒有要寄的人', error_en: 'Everyone has answered' });
            if (!lines.length) return reply(400, { error: '訊息是空的', error_en: 'The message is empty' });
            const { sendOsuMessages } = require('./_osu-irc');
            const r = await sendOsuMessages(to.map((name) => ({ to: name, text: lines })));
            await store.setJSON(`${SEASON.id}/feedback/pm.json`, { at: Date.now(), to, sent: r.sent || [], offline: r.offline || [], error: r.error || null });
            return reply(r.error ? 502 : 200, { to, sent: r.sent, offline: r.offline || [], error: r.error || null });
        }

        // a player's answers
        if (!openState.open) return reply(400, { error: '回饋表單現在沒有開放', error_en: 'The feedback form is not open' });
        const me = await store.get(`${SEASON.id}/players/${user.id}.json`, { type: 'json' }).catch(() => null);
        if (!signedUp(me)) return reply(403, { error: '只有報名活動的玩家可以填', error_en: 'Only players who signed up can answer' });
        const c = clean(body.answers);
        if (!c) return reply(400, { error: 'Bad request' });
        if (c.missing.length) return reply(400, { error: '還有必填的題目沒填', error_en: 'Some required questions are not answered', missing: c.missing });
        const old = await store.get(ansKey(user.id), { type: 'json' }).catch(() => null);
        const rec = { id: String(user.id), username: user.username, anon: !!body.anon, answers: c.out, at: (old && old.at) || Date.now(), updated: Date.now() };
        if (rec.anon) delete rec.username;
        await store.setJSON(ansKey(user.id), rec);
        if (!old) {
            const a = c.out;
            await dmOwner(`📝 活動回饋（${SEASON.test ? '測試回合' : SEASON.id}）：${rec.anon ? '匿名' : rec.username}\n整體 ${a.fun}/5 · 第二期：${{ yes: '一定會', maybe: '看時間', no: '不會' }[a.next]}${a.words ? `\n「${a.words.slice(0, 300)}」` : ''}\n${SITE}/?evtab=feedback#event`);
        }
        return reply(200, { ok: true, mine: { answers: rec.answers, anon: rec.anon, updated: rec.updated } });
    } catch (err) {
        console.error('[event-feedback]', err);
        return reply(500, { error: '出錯了，請稍後再試', error_en: 'Something went wrong; try again later' });
    }
};
