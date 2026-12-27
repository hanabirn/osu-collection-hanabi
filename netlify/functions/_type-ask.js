/* ===== The bot asks the owner what kind of map a difficulty is (owner 2026-12-26) =====
   js/map-analyze.js guesses a map's types from an autoplay run and is unsure about some. Once a day the
   bot sends the owner PER_DAY difficulties nobody has voted on yet (4.5–6★, the owner's range); the owner plays
   them and ticks the types in the message's menu. The guess is shown only after the answer. The answer stands
   on the site until the public votes count (_type-votes.js).

   R2 osu-catalog:
     typeask/queue.json   { made, maps: [{ id, set, title, artist, mapper, name, sr, len, bpm, cs, ar, ask, p, guess, votes }] }
                          made offline from the model; replaced by hand, no deploy needed
     typeask/state.json   { day, maps: { <id>: { at, ans: [types] | null, skip, done, free } } }
                          free: nobody had voted when it was asked; voted: somebody had, so it was passed over
                          ans: [] = none of them; a type not ticked counts as "no"
   Buttons (custom_id ta|<what>|<beatmap id>): s the menu, n none of them, k skip, x another map, e change the answer.
   Only DISCORD_OWNER_ID gets the messages and may press. Chinese only: nobody else sees them. */
const { getCatalogStore } = require('./_blobs-store');
const L = require('./_discord-lib');
const { getOsuToken } = require('./_osu-auth');

const PER_DAY = 3;
const MAX_OPEN = 6; // with this many unanswered, no new ones: they would only pile up
const HOUR_UTC = 0; // with the :20 run: 00:20 UTC = 17:20 on the owner's clock (UTC-7)
const QUEUE = 'typeask/queue.json', STATE = 'typeask/state.json';
const COLOR = 0xf472b6, DONE = 0x4ade80, GREY = 0x6b7280;

// the types the model knows, as they are asked (Discord: 25 options at most, 100 letters a line)
const TYPES = [
    ['skillset/jumps', '跳圖', '音符間距很遠，要大幅移動去點'],
    ['jumps/cross-screen', '跨畫面跳', '間距非常大，常從畫面一邊跳到另一邊'],
    ['jumps/squares', '方形跳', '常出現正方形的排列'],
    ['skillset/streams', '串圖', '連續 9 個以上的快速音符'],
    ['streams/bursts', '短串（burst）', '5～9 個一組的快速音符'],
    ['streams/cutstreams', '斷串', '串裡有幾個音符間距特別大'],
    ['streams/spaced streams', '寬串', '間距很大、音符不重疊的串'],
    ['streams/stamina', '耐力串', '長時間的密集節奏'],
    ['streams/speed', '高速串', '在高 BPM 下一直打'],
    ['skillset/alt', '交替（alt）', '節奏讓你左右交替點，但不算串'],
    ['skillset/precision', '精準', '圈很小，要瞄得很準'],
    ['skillset/tech', '科技圖', '考不常見的技巧'],
    ['tech/slider tech', '滑條技巧', 'kick 滑條、形狀複雜的滑條'],
    ['sliders/high sv', '高速滑條', '很多速度很快的滑條'],
    ['sliders/complex sv', '滑條變速', '滑條一下快一下慢，變化很大'],
    ['sliders/complex slidershapes', '複雜滑條形狀', '各式各樣的滑條造型'],
    ['style/symmetrical', '對稱', '常左右、上下或對角對稱地擺'],
    ['style/grid snap', '格線排列', '音符整齊地對在格線上'],
    ['gimmick/circle only', '只有圓圈', '幾乎沒有滑條'],
    ['gimmick/slider only', '只有滑條', '幾乎沒有單獨的圓圈'],
];
const NAME = Object.fromEntries(TYPES.map(([k, n]) => [k, n]));
const names = (list) => (list || []).map((k) => NAME[k]).filter(Boolean).map((n) => `\`${n}\``).join(' ');

const esc = (s) => String(s || '').replace(/([*_`~|\\[\]])/g, '\\$1');
const btn = (label, what, id, style = 2, emoji) => ({ type: 2, style, label, custom_id: `ta|${what}|${id}`, ...(emoji ? { emoji: { name: emoji } } : {}) });

function base(m) {
    return {
        author: { name: '這張是什麼類型？' },
        title: `${m.artist} - ${m.title} [${m.name}]`.slice(0, 250),
        url: `https://osu.ppy.sh/b/${m.id}`,
        image: { url: `https://assets.ppy.sh/beatmaps/${m.set}/covers/cover@2x.jpg` },
    };
}
const facts = (m) => `⭐ **${m.sr.toFixed(2)}★**　⏱ ${Math.floor(m.len / 60)}:${String(m.len % 60).padStart(2, '0')}　🎵 ${m.bpm} BPM　CS ${m.cs}　AR ${m.ar}\n作者 ${esc(m.mapper)}`;

function askMessage(m, before) {
    return {
        embeds: [{ ...base(m), color: COLOR, description: `${facts(m)}\n\n打完後在下面的選單勾類型，可以勾好幾個。**沒勾的會當作「不是」。**` }],
        components: [
            { type: 1, components: [{ type: 3, custom_id: `ta|s|${m.id}`, placeholder: '選這張圖的類型（可複選）', min_values: 1, max_values: TYPES.length,
                options: TYPES.map(([value, label, description]) => ({ value, label, description, ...(before && before.includes(value) ? { default: true } : {}) })) }] },
            { type: 1, components: [btn('都不是', 'n', m.id), btn('換一張', 'x', m.id, 2, '🔄'), btn('跳過', 'k', m.id), { type: 2, style: 5, label: '在 osu! 官網打開', url: `https://osu.ppy.sh/b/${m.id}` }] },
        ],
    };
}

function doneMessage(m, s, total) {
    const same = m.guess.filter((k) => s.ans.includes(k)).length;
    const lines = [facts(m), '', `✅ **你的答案**　${names(s.ans) || '都不是'}`, `🤖 **程式猜的**　${names(m.guess) || '判斷不出來'}`,
        ...(m.votes && m.votes.length ? [`🗳️ **osu! 玩家投的**　${m.votes.map(([n, v]) => `${n} ${v}`).join('、')}`] : [])];
    if (m.guess.length) lines.push('', `程式猜 ${m.guess.length} 個，和你一樣的有 ${same} 個。`);
    if (s.free && s.ans.length) lines.push('', '這張還沒有人投票，網站會先用你的答案；等有類型滿 10 票，就改用大家的。');
    return { embeds: [{ ...base(m), author: { name: '記下來了，謝謝！' }, color: DONE, description: lines.join('\n'), footer: { text: `目前已回答 ${total} 張` } }],
        components: [{ type: 1, components: [btn('改答案', 'e', m.id, 2, '✏️')] }] };
}
const skippedMessage = (m) => ({ embeds: [{ ...base(m), image: undefined, thumbnail: { url: `https://assets.ppy.sh/beatmaps/${m.set}/covers/list@2x.jpg` }, author: { name: '已跳過' }, color: GREY, description: facts(m) }], components: [{ type: 1, components: [btn('還是要回答', 'e', m.id)] }] });

const read = async (store) => { const s = (await store.get(STATE, { type: 'json' })) || {}; s.maps = s.maps || {}; return s; };
/* Has anyone voted, on osu! or on this site? osu! not answering counts as "no": the queue is made of unvoted ones. */
async function hasVotes(store, m, ms) {
    const [site, set] = await Promise.all([
        store.get(`typevote/m/${m.id}.json`, { type: 'json' }).catch(() => null),
        (async () => {
            const r = await fetch(`https://osu.ppy.sh/api/v2/beatmapsets/${m.set}`, { headers: { Authorization: `Bearer ${await getOsuToken()}`, Accept: 'application/json' }, signal: AbortSignal.timeout(ms) });
            return r.ok ? r.json() : null;
        })().catch(() => null),
    ]);
    const b = set && (set.beatmaps || []).find((x) => x.id === m.id);
    return !!(site && Object.keys(site.v || {}).length) || !!(b && (b.top_tag_ids || []).length);
}
/* The next difficulty nobody voted on, put down in state as asked; at most `tries` are looked up. */
async function next(store, queue, state, now, tries = 8, ms = 4000) {
    for (const m of queue.maps) {
        if (state.maps[m.id]) continue;
        if (!tries--) return null;
        if (await hasVotes(store, m, ms)) { state.maps[m.id] = { at: now, ans: null, skip: true, voted: true }; continue; }
        state.maps[m.id] = { at: now, ans: null, free: true };
        return m;
    }
    return null;
}
const answered = (state) => Object.values(state.maps).filter((x) => x.ans).length;
const open = (state) => Object.values(state.maps).filter((x) => !x.ans && !x.skip).length;

/* The daily messages; called at :20 and :50 by the Worker's cron (worker/index.js). */
async function sendDaily(env, now = new Date()) {
    if (now.getUTCHours() !== HOUR_UTC) return 'not now';
    const owner = env.DISCORD_OWNER_ID, token = env.DISCORD_BOT_TOKEN;
    if (!owner || !token) return 'not configured';
    const store = getCatalogStore(), day = now.toISOString().slice(0, 10);
    const [queue, state] = await Promise.all([store.get(QUEUE, { type: 'json' }), read(store)]);
    if (!queue || state.day === day) return queue ? 'already sent today' : 'no queue';
    const n = Math.min(PER_DAY, MAX_OPEN - open(state));
    state.day = day;
    const picks = [];
    for (let i = 0; i < n; i++) { const m = await next(store, queue, state, now.toISOString()); if (!m) break; picks.push(m); }
    await store.setJSON(STATE, state); // before sending: a second run can't send them again
    if (!picks.length) return n > 0 ? 'queue empty' : `${open(state)} unanswered, none sent`;
    const api = (p, body) => fetch(`https://discord.com/api/v10${p}`, { method: 'POST', headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const failed = [];
    const ch = await api('/users/@me/channels', { recipient_id: owner });
    const channel = ch.ok ? (await ch.json()).id : null;
    for (const m of picks) {
        const r = channel ? await api(`/channels/${channel}/messages`, { ...askMessage(m), allowed_mentions: { parse: [] } }) : { ok: false, status: ch.status };
        if (!r.ok) { console.error('type ask', m.id, r.status); failed.push(m.id); }
    }
    if (failed.length) { // not delivered: they stay in the queue for another day
        const s = await read(store);
        for (const id of failed) if (s.maps[id] && !s.maps[id].ans) delete s.maps[id];
        await store.setJSON(STATE, s);
    }
    return `sent ${picks.length - failed.length}`;
}

/* A press in one of those messages (discord-interactions.js). */
async function press(interaction, customId) {
    const [, what, id] = customId.split('|');
    if (!process.env.DISCORD_OWNER_ID || L.invokerId(interaction) !== process.env.DISCORD_OWNER_ID || !/^\d{1,10}$/.test(id || '')) return L.json({ type: L.R.DEFERRED_UPDATE });
    const store = getCatalogStore();
    const [queue, state] = await Promise.all([store.get(QUEUE, { type: 'json' }), read(store)]);
    const m = queue && queue.maps.find((x) => String(x.id) === id);
    if (!m) return L.ephemeral('這張圖已經不在題庫裡了。');
    const show = (msg) => L.json({ type: L.R.UPDATE_MESSAGE, data: { ...msg, allowed_mentions: { parse: [] } } });
    const now = new Date().toISOString(), s = state.maps[id] || { at: now, ans: null };
    if (what === 'e') return show(askMessage(m, s.ans));
    if (what === 's' || what === 'n') {
        const picked = what === 'n' ? [] : ((interaction.data && interaction.data.values) || []).filter((v) => NAME[v]);
        if (what === 's' && !picked.length) return L.json({ type: L.R.DEFERRED_UPDATE });
        state.maps[id] = { at: s.at, ans: picked, done: now, ...(s.free ? { free: true } : {}) };
        await store.setJSON(STATE, state);
        return show(doneMessage(m, state.maps[id], answered(state)));
    }
    if (what === 'k' || what === 'x') {
        // changing one's mind about changing an answer keeps the answer
        if (s.ans) return show(doneMessage(m, s, answered(state)));
        state.maps[id] = { at: s.at, ans: null, skip: true, done: now, ...(s.free ? { free: true } : {}) };
        const other = what === 'x' ? await next(store, queue, state, now, 2, 900) : null; // Discord waits 3 s for an answer
        await store.setJSON(STATE, state);
        return show(other ? askMessage(other) : skippedMessage(m));
    }
    return L.json({ type: L.R.DEFERRED_UPDATE });
}

module.exports = { sendDaily, press, askMessage, doneMessage, skippedMessage, TYPES };
