/* 每日轉蛋's server rules, against a made-up bucket: node scripts/gacha-test.cjs */
process.env.OSU_AUTH_SECRET = 'test';
const F = '../netlify/functions/', { signAuthToken } = require(F + '_auth-token'), { runWithEnv } = require(F + '_cf-env'), { handler, _test: G } = require(F + 'gacha');
const mem = new Map(); let tag = 0, clash = 0, day = 20000;
const bucket = {
    async get(k) { const v = mem.get(k); return v ? { etag: v[0], json: async () => JSON.parse(v[1]), text: async () => v[1] } : null; },
    async put(k, v, { onlyIf }) { const h = mem.get(k); if (clash > 0) { clash--; if (h) h[0] = `x${++tag}`; else return null; } if (onlyIf.etagMatches ? !h || h[0] !== onlyIf.etagMatches : h) return null; mem.set(k, [`${++tag}`, v]); return {}; },
};
Date.now = ((real) => () => day * 864e5 + (real() % 1000))(Date.now);
const call = async (id, body, method = 'POST', qs = {}) => { const r = await runWithEnv({ R2_CATALOG: bucket }, null, () => handler({ httpMethod: method, queryStringParameters: qs, headers: id ? { authorization: `Bearer ${signAuthToken({ id })}` } : {}, body: body && JSON.stringify(body) })); return { c: r.statusCode, ...JSON.parse(r.body) }; };
let bad = 0; const ok = (what, x) => { console.log(x ? 'ok  ' : 'FAIL', what); if (!x) bad++; };
const turn = (id, s, k = `key-${s}-xxxx`) => call(id, { a: 'turn', k, c: Array.from({ length: 6 }, () => [s, 0]) });
(async () => {
    ok('no sign-in: 401', (await call(null, { a: 'day' })).c === 401 && (await call(null, null, 'GET')).c === 401);
    let a = await call('1', null, 'GET'); ok('a look writes nothing', a.n === 0 && a.due && !mem.size);
    a = await call('1', { a: 'day' }); ok('first visit +50', a.n === 50 && a.gift === 50);
    a = await call('1', { a: 'day' }); ok('once a day', a.n === 50 && a.gift === 0);
    day++; a = await call('1', { a: 'day' }); ok('piles up over days', a.n === 100);
    day += 3; a = await call('1', { a: 'day' }); ok('only days visited count', a.n === 150);
    a = await turn('1', 11); ok('a turn costs 10, gives back by tier', a.c === 200 && a.n === 140 + G.BACK[a.r]);
    const b = await turn('1', 11); ok('the same key again: same answer, not paid twice', b.r === a.r && b.n === a.n);
    ok('a map already on the shelf: refused, free', (await turn('1', 11, 'another-key')).c === 409 && (await call('1', null, 'GET')).n === a.n);
    ok('someone else has their own purse', (await call('2', null, 'GET')).n === 0);
    clash = 2; const c = await turn('1', 12); ok('two tabs at once: tried again, both kept', c.c === 200 && (await call('1', null, 'GET')).own.length === 2);
    a = await turn('3', 21); ok('a turn also brings the day\'s coins', a.c === 200 && a.gift === 50 && a.n === 40 + G.BACK[a.r]);
    let n = 100; while ((a = await turn('3', n++)).c === 200); ok('no coins: 402, nothing taken', a.c === 402 && a.n >= 0 && a.n < 10);
    for (const x of [{ a: 'turn' }, { a: 'turn', k: 'key-key-1', c: [[5, 0]] }, { a: 'turn', k: 'key-key-1', c: Array(6).fill(['5', 0]) }, { a: 'turn', k: 'key-key-1', c: Array(6).fill([5, 7]) }, { a: 'give' }, null]) ok(`refused: ${JSON.stringify(x)}`, (await call('1', x || undefined)).c === 400);
    { const c = [31, 32, 33, 34, 35, 36].map((s) => [s, 1]), r = await call('1', { a: 'turn', k: 'six-maps', c }), l = (await call('1', null, 'GET')).own.at(-1); ok('the map of the drawn tier is kept', l[0] === 31 + r.r && l[2] === r.r); }
    { // votes
        const S = 900, vote = (id, t) => call(id, { a: 'vote', s: S, t }), pool = () => call(null, null, 'GET', { pool: '1' });
        ok('vote on a map one never turned out: refused', (await vote('1', 3)).c === 403);
        for (let i = 100; i < 112; i++) await turn(`${i}`, S);
        for (let i = 100; i < 104; i++) await vote(`${i}`, 5);
        let v = await call('100', null, 'GET', { s: `${S}` }); ok('four votes: no tier yet', v.n === 4 && v.tier === null && v.mine === 5 && !(await pool())[S]);
        v = await vote('104', 0); ok('five: rainbow waits for ten, one careless vote moves nothing', v.tier === 4 && `${(await pool())[S]}` === '4,5');
        for (let i = 105; i < 110; i++) v = await vote(`${i}`, 5); ok('ten: rainbow', v.n === 10 && v.tier === 5 && (await pool())[S][0] === 5);
        v = await vote('104', 5); ok('a vote can be changed, not added', v.n === 10);
        for (let i = 100; i < 106; i++) v = await vote(`${i}`, null); ok('taken back: out of the pool', v.n === 4 && v.tier === null && !(await pool())[S]);
        ok('no such tier: refused', (await vote('100', 6)).c === 400 && (await vote('100', '5')).c === 400 && (await call(null, { a: 'vote', s: S, t: 1 })).c === 401);
    }
    { // the room
        const U = '777', buy = (i, d = {}) => call(U, { a: 'buy', i, d }), deck = (d) => call(U, { a: 'deck', d }); let v = await call(U, { a: 'day' });
        ok('room: starts empty, with the price list', !v.items.length && v.shop.plant[1] === 40 && v.n === 50);
        v = await buy('plant', { left: 'plant' }); ok('bought and standing', v.n === 10 && `${v.items}` === 'plant' && v.deck.left === 'plant');
        v = await buy('plant', { mid: 'plant' }); ok('a repeat costs nothing', v.n === 10 && v.items.length === 1 && v.deck.mid === 'plant');
        ok('too dear: refused, nothing taken', (await buy('disco', { top: 'disco' })).c === 402 && (await call(U, { a: 'day' })).n === 10);
        v = await deck({ left: 'plant', mid: 'plant', top: 'disco', wall: 'plant', room: 'plain', x: 1 }); ok('only what is owned, in its kind of place, once', JSON.stringify(v.deck) === '{"room":"plain","left":"plant"}');
        ok('unknown item, no sign-in: refused', (await buy('toString')).c === 400 && (await call(null, { a: 'deck', d: {} })).c === 401);
    }
    const hit = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 1000; i++) hit[G.draw(i)]++; ok(`rates exact: ${hit}`, `${hit.map((n) => n / 10)}` === `${G.RATE}` && hit.reduce((a, n) => a + n) === 1000);
    console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
})();
