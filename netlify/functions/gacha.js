/* 🎰 每日轉蛋 (owner 2026-12-27): coins, turns and what came out, one file an osu! account in R2.
     GET                       { n: coins, day, own: [[set, mode, tier, day], …] }, nothing is written
     POST { a: 'day' }         a visit: DAILY coins once a UTC day (they pile up, no limit); the same answer + gift
     POST { a: 'turn', k, c }  one turn for COST: the tier is drawn here, never by the page. c: six [set, mode], the map
                               the page would put in a capsule of each tier (js/gacha.js); k: this turn's own key, so a
                               repeat after a lost answer is neither paid nor drawn twice
   Sign-in needed for all of it. Kept in R2 (KV allows 1,000 writes a day for the whole site). */
const crypto = require('crypto');
const { getEnv } = require('./_cf-env');
const { verifyAuthToken } = require('./_auth-token');

const DAILY = 50, COST = 10;
const RATE = [45, 27, 16, 8, 3, 1]; // 一般 銅 銀 金 鑽石 彩虹, in %
const BACK = [0, 0, 0, 10, 30, 100]; // coins a good one gives back: 2.7 a turn on average
const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (statusCode, body) => ({ statusCode, headers: HEADERS, body: JSON.stringify(body) });
const today = () => Math.floor(Date.now() / 864e5); // UTC days, the day osu!'s own daily challenge uses

function draw(x = crypto.randomInt(100)) {
    let r = 0;
    while (r < RATE.length - 1 && (x -= RATE[r]) >= 0) r++;
    return r;
}

exports.handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: HEADERS, body: '' };
    const env = getEnv(), bucket = env && env.R2_CATALOG;
    if (!bucket) return reply(503, { error: 'no storage' });
    const auth = event.headers.authorization || event.headers.Authorization || '';
    const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
    if (!user || !/^\d+$/.test(user.id)) return reply(401, { error: 'sign in' });
    const key = `gacha/u/${user.id}.json`;
    try {
        let body = null;
        if (event.httpMethod === 'POST') {
            try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'bad json' }); }
            const turn = body && body.a === 'turn' && Array.isArray(body.c) && body.c.length === RATE.length && body.c.every((x) => Array.isArray(x) && Number.isInteger(x[0]) && x[0] > 0 && x[0] < 1e9 && [0, 1, 2, 3].includes(x[1])) && /^[\w-]{8,40}$/.test(body.k);
            if (!turn && !(body && body.a === 'day')) return reply(400, { error: 'bad request' });
        } else if (event.httpMethod !== 'GET') return reply(405, { error: 'Method not allowed' });

        // two tabs at the same moment: written only over what was read, else read again
        for (let attempt = 0; attempt < 5; attempt++) {
            const o = await bucket.get(key), u = o ? await o.json() : { n: 0, day: 0, own: [] }, now = today();
            const full = (more) => reply(200, { n: u.n, day: u.day, own: u.own, ...more });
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
exports._test = { draw, RATE, BACK, DAILY, COST };
