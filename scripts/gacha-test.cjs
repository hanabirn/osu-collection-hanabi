/* 每日轉蛋's server rules, against a made-up bucket: node scripts/gacha-test.cjs */
process.env.OSU_AUTH_SECRET = 'test';
const F = '../netlify/functions/', { signAuthToken } = require(F + '_auth-token'), { runWithEnv } = require(F + '_cf-env'), { handler, _test: G } = require(F + 'gacha');
const mem = new Map(); let tag = 0, clash = 0, day = 20000;
const bucket = {
    async get(k) { const v = mem.get(k); return v ? { etag: v[0], json: async () => JSON.parse(v[1]) } : null; },
    async put(k, v, { onlyIf }) { const h = mem.get(k); if (clash > 0) { clash--; if (h) h[0] = `x${++tag}`; else return null; } if (onlyIf.etagMatches ? !h || h[0] !== onlyIf.etagMatches : h) return null; mem.set(k, [`${++tag}`, v]); return {}; },
};
Date.now = ((real) => () => day * 864e5 + (real() % 1000))(Date.now);
const call = async (id, body, method = 'POST') => { const r = await runWithEnv({ R2_CATALOG: bucket }, null, () => handler({ httpMethod: method, headers: id ? { authorization: `Bearer ${signAuthToken({ id })}` } : {}, body: body && JSON.stringify(body) })); return { c: r.statusCode, ...JSON.parse(r.body) }; };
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
    const hit = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 100; i++) hit[G.draw(i)]++; ok(`rates exact: ${hit}`, `${hit}` === `${G.RATE}`);
    console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
})();
