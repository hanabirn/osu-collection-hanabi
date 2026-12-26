/* Looks for careless votes among the visitors' type votes (owner 2026-12-26), on GitHub Actions every 6 hours.
   Every voted difficulty is run through the autoplay analysis once (scripts/map-types/judge.mjs); then
     - votes the map rules out are not counted (the site does that from `no`);
     - someone with BAD_MIN such votes that are BAD_SHARE of all their votes is left out altogether;
     - a type the analysis finds very unlikely (`low`) but that ASK_FROM people voted is put to the owner: a Discord
       question when the difficulty is in the owner's range, else named in the bot's message.
   Votes come from and go back to worker/type-vote-job.js. node scripts/type-vote-check.mjs <file.json> tries it on a
   file { maps, check } instead and prints the answer. */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { judge, model } from './map-types/judge.mjs';
import { notifyOwner } from './owner-notify.mjs';

const SITE = (process.env.SITE || 'https://osu.hanabirn.xyz').replace(/\/$/, '');
const BAD_MIN = 3, BAD_SHARE = 0.3, ASK_FROM = 5, RANGE = [4.5, 6];
const MAX_NEW = 400; // new difficulties a run, one download a second
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const NAME = { 'skillset/jumps': '跳圖', 'skillset/streams': '串圖', 'skillset/alt': '交替', 'skillset/precision': '精準', 'skillset/tech': '科技圖', 'jumps/cross-screen': '跨畫面跳', 'jumps/squares': '方形跳', 'streams/bursts': '短串', 'streams/cutstreams': '斷串', 'streams/spaced streams': '寬串', 'streams/stamina': '耐力串', 'streams/speed': '高速串', 'tech/slider tech': '滑條技巧', 'sliders/high sv': '高速滑條', 'sliders/complex sv': '滑條變速', 'sliders/complex slidershapes': '複雜滑條形狀', 'style/symmetrical': '對稱', 'style/grid snap': '格線排列', 'gimmick/circle only': '只有圓圈', 'gimmick/slider only': '只有滑條' };

/* maps: the vote files; old: the last check; getOsu(id) → .osu text or null. → { check, ask, tell, fresh } */
export async function checkVotes(maps, old, getOsu) {
    const keep = old && old.model === model.version ? old : { maps: {}, told: [] };
    const check = { at: new Date().toISOString(), model: model.version, maps: {}, users: [], told: keep.told || [] };
    let fresh = 0;
    for (const m of maps) {
        if (keep.maps[m.id]) { check.maps[m.id] = keep.maps[m.id]; continue; }
        if (fresh >= MAX_NEW || !Object.keys(m.v).length) continue;
        const text = await getOsu(m.id);
        fresh++;
        let j = null;
        try { j = text && judge(text, m.sr); } catch (e) { console.log('cannot read', m.id, e.message); }
        if (j) check.maps[m.id] = j;
    }
    const users = {};
    for (const m of maps) {
        const no = new Set(check.maps[m.id] ? check.maps[m.id].no : []);
        for (const [uid, list] of Object.entries(m.v)) { const u = (users[uid] = users[uid] || [0, 0]); u[1] += list.length; u[0] += list.filter((x) => no.has(x)).length; }
    }
    check.users = Object.keys(users).filter((u) => users[u][0] >= BAD_MIN && users[u][0] / users[u][1] >= BAD_SHARE);
    const aside = new Set(check.users), told = new Set(check.told), ask = [], tell = [];
    for (const m of maps) {
        const c = check.maps[m.id];
        if (!c || told.has(m.id)) continue;
        const n = {};
        for (const [uid, list] of Object.entries(m.v)) if (!aside.has(uid)) for (const x of list) n[x] = (n[x] || 0) + 1;
        const odd = c.low.filter((x) => n[x] >= ASK_FROM);
        if (!odd.length) continue;
        check.told.push(m.id);
        const { v, ...facts } = m;
        if (m.sr >= RANGE[0] && m.sr <= RANGE[1]) ask.push({ ...facts, ask: odd[0], p: 0, guess: c.guess, votes: Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([x, k]) => [NAME[x], k]), from: '訪客' });
        else tell.push(`${m.artist} - ${m.title} [${m.name}] ${Number(m.sr).toFixed(2)}★：${odd.map((x) => `${NAME[x]} ${n[x]} 票`).join('、')} <https://osu.ppy.sh/b/${m.id}>`);
    }
    return { check, ask, tell, fresh };
}

async function main() {
    const file = process.argv[2];
    const getOsu = async (id) => {
        await sleep(1000);
        const r = await fetch(`https://osu.ppy.sh/osu/${id}`, { headers: { 'User-Agent': 'type-vote-check' } });
        const t = r.ok ? await r.text() : '';
        return t.includes('[HitObjects]') ? t : null;
    };
    if (file) { const d = JSON.parse(readFileSync(file, 'utf8')); console.log(JSON.stringify(await checkVotes(d.maps, d.check, getOsu), null, 1)); return; }
    const token = async () => (await (await fetch(`${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=hanabi-types`, { headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } })).json()).value;
    const call = async (q, init = {}) => {
        const r = await fetch(`${SITE}/type-vote-job${q}`, { ...init, headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' } });
        if (!r.ok) throw new Error(`site ${r.status} ${(await r.text()).slice(0, 200)}`);
        return r.json();
    };
    const maps = [];
    let old = null, cursor = null;
    do { const p = await call(cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''); if (!cursor) old = p.check; maps.push(...p.maps.filter(Boolean)); cursor = p.cursor; } while (cursor);
    const r = await checkVotes(maps, old, getOsu);
    console.log(`voted difficulties ${maps.length}, newly analysed ${r.fresh}, people left out ${r.check.users.length}, to the owner ${r.ask.length + r.tell.length}`);
    if (!maps.length) return;
    await call('', { method: 'POST', body: JSON.stringify({ check: r.check, ask: r.ask }) });
    const newOut = r.check.users.filter((u) => !((old && old.users) || []).includes(u)).length, lines = [];
    if (newOut) lines.push(`有 ${newOut} 個帳號常投譜面根本不可能的類型，他們的票先不算。`);
    if (r.ask.length) lines.push(`有 ${r.ask.length} 張圖的投票跟 autoplay 分析差很多，已經排進每天的提問，請你判斷。`);
    if (r.tell.length) lines.push(`這些圖的投票也很可疑，但不在 4.5～6★，先不算數：`, ...r.tell.slice(0, 8).map((x) => `• ${x}`));
    if (lines.length) await notifyOwner(`🗳️ 類型投票檢查\n${lines.join('\n')}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
