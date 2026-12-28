/* 🎰 每日轉蛋 (owner 2026-12-27): coins, turns and what came out, one file an osu! account in R2.
     GET                       { n: coins, day, own: [[set, mode, tier, day], …] }, nothing is written
     POST { a: 'day' }         a visit: DAILY coins once a UTC day (they pile up, no limit); the same answer + gift
     POST { a: 'turn', k, c }  one turn for COST: the tier is drawn here, never by the page. c: six [set, mode], the map
                               the page would put in a capsule of each tier (js/gacha.js); k: this turn's own key, so a
                               repeat after a lost answer is neither paid nor drawn twice
   Votes (owner 2026-12-27): who turned a map out says which tier it deserves; from 5 votes the middle one is its
   tier (rainbow needs 10, until then diamond) and it joins that tier's pool.
     POST { a: 'vote', s, t }  t: 0-5, or null to take it back → { n: votes, tier, mine }
     GET  ?s=<set>             the same, for a map on one's shelf
   The room (owner 2026-12-27): things bought with coins stand around the machine.
     POST { a: 'buy', i, d }   buys item i once (a repeat costs nothing) and keeps d, the room as it stands
     POST { a: 'deck', d }     { slot: item }; both answer like 'day'
     GET  ?pool=1              { set: [tier, votes] } of every map with a tier; no sign-in
   Sign-in needed for the rest. Kept in R2 (KV allows 1,000 writes a day for the whole site). */
const crypto = require('crypto');
const { getEnv } = require('./_cf-env');
const { verifyAuthToken } = require('./_auth-token');

const DAILY = 50, COST = 10;
const RATE = [47, 28, 16, 7, 1.7, 0.3]; // 一般 銅 銀 金 鑽石 彩虹, in % (owner 2026-12-27; before: 45 27 16 8 3 1)
const BACK = [0, 0, 0, 10, 30, 100]; // coins a good one gives back: 1.5 a turn on average
// 🛋️ the visitor's room (js/gacha-room.js): kind and price of everything; plain is free
const SHOP = {
    plain: ['room', 0], arcade: ['room', 150], washitsu: ['room', 200], sakura: ['room', 250], candy: ['room', 250], city: ['room', 300], cabin: ['room', 300],
    aquarium: ['room', 350], space: ['room', 400],
    rugpink: ['rug', 30], rugcheck: ['rug', 40], rugvinyl: ['rug', 50], rugcircle: ['rug', 60], rugpaw: ['rug', 60], rugrainbow: ['rug', 70], rugstar: ['rug', 80],
    plant: ['prop', 40], cactus: ['prop', 45], balls: ['prop', 50], lamp: ['prop', 60], beanbag: ['prop', 60], fruits: ['prop', 80], snowman: ['prop', 90],
    speaker: ['prop', 100], tablet: ['prop', 110], keys: ['prop', 120], guitar: ['prop', 120], popcorn: ['prop', 140], drum: ['prop', 150], turntable: ['prop', 170],
    vending: ['prop', 180], fishtank: ['prop', 190], rocket: ['prop', 200], piano: ['prop', 220], cabinet: ['prop', 250],
    clock: ['wall', 60], darts: ['wall', 70], neonstar: ['wall', 80], neonnote: ['wall', 80], neonrainbow: ['wall', 90], poster: ['wall', 100], records: ['wall', 110],
    neonname: ['wall', 120], moon: ['wall', 150], equalizer: ['wall', 160],
    bunting: ['top', 50], fairy: ['top', 60], balloons: ['top', 70], clouds: ['top', 80], stars: ['top', 90], cranes: ['top', 100], lantern: ['top', 120],
    petals: ['top', 150], snow: ['top', 150], disco: ['top', 200],
};
const SLOT = { room: 'room', rug: 'rug', left: 'prop', mid: 'prop', wall: 'wall', top: 'top' };
const known = (id) => typeof id === 'string' && Object.hasOwn(SHOP, id);
// { slot: item }: only what is owned, each thing in one place
function deckOf(d, items) {
    const out = {};
    for (const s of Object.keys(SLOT)) { const id = d && d[s]; if (known(id) && SHOP[id][0] === SLOT[s] && (!SHOP[id][1] || items.includes(id)) && !Object.values(out).includes(id)) out[s] = id; }
    return out;
}
const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (statusCode, body) => ({ statusCode, headers: HEADERS, body: JSON.stringify(body) });
const NEED = 5, NEED_TOP = 10, POOL = 'gacha/pool.json';
function tierOf(v) { // the middle vote (the lower of two), so a few careless ones move nothing
    const l = Object.values(v).sort((a, b) => a - b);
    if (l.length < NEED) return null;
    const m = l[(l.length - 1) >> 1];
    return m === 5 && l.length < NEED_TOP ? 4 : m;
}
const today = () => Math.floor(Date.now() / 864e5); // UTC days, the day osu!'s own daily challenge uses

function draw(x = crypto.randomInt(1000)) { // tenths of a %, whole numbers
    let r = 0;
    while (r < RATE.length - 1 && (x -= Math.round(RATE[r] * 10)) >= 0) r++;
    return r;
}

// read, change, write only over what was read; change() answers false for "nothing to write"
async function update(bucket, key, empty, change) {
    for (let attempt = 0; attempt < 6; attempt++) {
        const o = await bucket.get(key), d = o ? await o.json() : empty;
        if (change(d) === false) return d;
        if (await bucket.put(key, JSON.stringify(d), { onlyIf: o ? { etagMatches: o.etag } : new Headers({ 'If-None-Match': '*' }) })) return d;
    }
    throw new Error('busy');
}
async function votes(bucket, user, set, t) {
    const key = `gacha/m/${set}.json`, said = (d) => reply(200, { n: Object.keys(d.v).length, tier: tierOf(d.v), mine: d.v[user.id] ?? null, need: NEED });
    if (t === undefined) { const o = await bucket.get(key); return said(o ? await o.json() : { v: {} }); }
    const u = await bucket.get(`gacha/u/${user.id}.json`);
    if (!u || !(await u.json()).own.some((e) => e[0] === set)) return reply(403, { error: 'not yours' }); // only who turned it out
    const d = await update(bucket, key, { v: {} }, (x) => { if ((x.v[user.id] ?? null) === t) return false; if (t === null) delete x.v[user.id]; else x.v[user.id] = t; });
    const n = Object.keys(d.v).length, tier = tierOf(d.v);
    await update(bucket, POOL, {}, (p) => { const had = p[set]; if (tier === null ? !had : had && had[0] === tier && had[1] === n) return false; if (tier === null) delete p[set]; else p[set] = [tier, n]; });
    return said(d);
}

const stateOf = (u) => ({ n: u.n, day: u.day, own: u.own, items: u.items || [], deck: u.deck || {}, shop: SHOP });
async function roomJob(bucket, key, body) {
    let poor = false;
    const u = await update(bucket, key, { n: 0, day: 0, own: [] }, (x) => {
        poor = false; const items = x.items || [], before = JSON.stringify(x);
        if (body.a === 'buy' && SHOP[body.i][1] && !items.includes(body.i)) { if (x.n < SHOP[body.i][1]) { poor = true; return false; } x.n -= SHOP[body.i][1]; x.items = [...items, body.i]; }
        x.deck = deckOf(body.d, x.items || []);
        return JSON.stringify(x) !== before;
    });
    return poor ? reply(402, { error: 'coins', n: u.n }) : reply(200, stateOf(u));
}

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
    const env = getEnv(), bucket = env && env.R2_CATALOG;
    if (!bucket) return reply(503, { error: 'no storage' });
    const qs = event.queryStringParameters || {};
    if (event.httpMethod === 'GET' && qs.pool) { const o = await bucket.get(POOL); return { statusCode: 200, headers: { ...HEADERS, 'Cache-Control': 'public, max-age=120' }, body: o ? await o.text() : '{}' }; }
    const auth = event.headers.authorization || event.headers.Authorization || '';
    const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
    if (!user || !/^\d+$/.test(user.id)) return reply(401, { error: 'sign in' });
    const key = `gacha/u/${user.id}.json`;
    try {
        let body = null;
        if (event.httpMethod === 'POST') {
            try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'bad json' }); }
            const turn = body && body.a === 'turn' && Array.isArray(body.c) && body.c.length === RATE.length && body.c.every((x) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] > 0 && x[0] < 1e9 && [0, 1, 2, 3].includes(x[1])) && /^[\w-]{8,40}$/.test(body.k);
            if (body && body.a === 'vote') return Number.isInteger(body.s) && body.s > 0 && (body.t === null || [0, 1, 2, 3, 4, 5].includes(body.t)) ? await votes(bucket, user, body.s, body.t) : reply(400, { error: 'bad request' });
            if (body && (body.a === 'deck' || (body.a === 'buy' && known(body.i)))) return await roomJob(bucket, key, body);
            if (!turn && !(body && body.a === 'day')) return reply(400, { error: 'bad request' });
        } else if (event.httpMethod !== 'GET') return reply(405, { error: 'Method not allowed' });
        else if (/^[1-9]\d{0,8}$/.test(qs.s || '')) return await votes(bucket, user, Number(qs.s));

        // two tabs at the same moment: written only over what was read, else read again
        for (let attempt = 0; attempt < 5; attempt++) {
            const o = await bucket.get(key), u = o ? await o.json() : { n: 0, day: 0, own: [] }, now = today();
            const full = (more) => reply(200, { ...stateOf(u), ...more });
            if (!body) return full({ due: u.day < now });
            let gift = 0, r = null;
            if (u.day < now) { gift = DAILY; u.n += DAILY; u.day = now; }
            if (body.a === 'turn') {
                if (u.last && u.last[0] === body.k) return reply(200, { n: u.n, r: u.last[1], gift: 0, back: BACK[u.last[1]] });
                if (u.own.some((e) => body.c.some((x) => x[0] === e[0]))) return reply(409, { error: 'have' });
                if (u.n < COST) return reply(402, { error: 'coins', n: u.n });
                r = draw();
                u.n += BACK[r] - COST;
                u.own.push([body.c[r][0], body.c[r][1], r, now]);
                u.last = [body.k, r];
            } else if (!gift) return full({ gift });
            const done = await bucket.put(key, JSON.stringify(u), { onlyIf: o ? { etagMatches: o.etag } : new Headers({ 'If-None-Match': '*' }) });
            if (done) return r === null ? full({ gift }) : reply(200, { n: u.n, r, gift, back: BACK[r] });
        }
        return reply(409, { error: 'busy' });
    } catch (err) {
        console.error('gacha:', err && err.message);
        return reply(502, { error: 'failed' });
    }
};
exports._test = { deckOf, SHOP, draw, tierOf, RATE, BACK, DAILY, COST };
