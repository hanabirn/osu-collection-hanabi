/* The skill radar's peer tables, measured on GitHub Actions (.github/workflows/radar-cal.yml; owner 2026-12-25:
   keep going while the owner's computer is off). Each sampled player (scripts/radar-cal/roster.json) is read by
   the site's own js/skill-radar.js in a headless Chrome, both ways of counting plays (整體 / 近期, SR_WEIGHTS),
   from the top SR_TOP_N plays. The rows (raw axis values per player) are kept in R2 (osu-catalog/radar-cal:rows)
   between runs; _event-test's sample scripts turn them into SR_PEER_SAMPLE / SR_PEER_SAMPLE_RECENT.

   No request goes to the live site: a small server here serves the checked-out site and answers the radar's
   lookups itself — osu (best plays: netlify/functions/osu.js with the osu! API v2 secrets; a beatmap's details:
   kept answers in R2 radar-cal:maps, else osu! API v2 turned into API v1's shape), osu-file and skill-attrs (the
   functions themselves). Progress goes to the owner by Discord DM (scripts/owner-notify.mjs).
   env: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, OSU_CLIENT_ID, OSU_CLIENT_SECRET; MAX_MIN (default 330). */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { notifyOwner } from './owner-notify.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-cal-'));
const MAX_MS = (Number(process.env.MAX_MIN) || 330) * 60e3;
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 60e3).toFixed(1)}m]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MODE = ['osu!', 'taiko', 'catch', 'mania'];

// ---- R2 state ----
const BUCKET = 'osu-catalog';
const wrangler = (args) => execFileSync('npx', ['--yes', 'wrangler@4.139.0', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
function r2Get(key) {
    const f = path.join(WORK, key.replace(/\W/g, '_'));
    try { wrangler(['r2', 'object', 'get', `${BUCKET}/${key}`, '--remote', '--file', f]); return JSON.parse(zlib.gunzipSync(fs.readFileSync(f))); } catch (e) {
        if (/not found|does not exist|404/i.test(String(e.stderr || e.message))) return null;
        throw e;
    }
}
function r2Put(key, value) {
    const f = path.join(WORK, key.replace(/\W/g, '_') + '.put');
    fs.writeFileSync(f, zlib.gzipSync(JSON.stringify(value)));
    wrangler(['r2', 'object', 'put', `${BUCKET}/${key}`, '--remote', '--file', f, '--ct', 'application/octet-stream']);
}

// ---- osu! API v2 (a beatmap's details in API v1's shape, as osu.js?b= answers) ----
const { getOsuToken } = require(path.join(ROOT, 'netlify/functions/_osu-auth.js'));
const STATUS = { graveyard: -2, wip: -1, pending: 0, ranked: 1, approved: 2, qualified: 3, loved: 4 };
async function v2Beatmap(id) {
    const r = await fetch(`https://osu.ppy.sh/api/v2/beatmaps/${id}`, { headers: { Authorization: `Bearer ${await getOsuToken()}`, Accept: 'application/json' } });
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(`v2 beatmap ${r.status}`);
    const b = await r.json(), s = b.beatmapset || {};
    const str = (x) => (x === null || x === undefined ? null : String(x));
    return [{
        beatmapset_id: str(b.beatmapset_id), beatmap_id: str(b.id), approved: str(STATUS[b.status] ?? 0), total_length: str(b.total_length), hit_length: str(b.hit_length),
        version: b.version, file_md5: b.checksum, diff_size: str(b.cs), diff_overall: str(b.accuracy), diff_approach: str(b.ar), diff_drain: str(b.drain), mode: str(b.mode_int),
        count_normal: str(b.count_circles), count_slider: str(b.count_sliders), count_spinner: str(b.count_spinners), artist: s.artist, title: s.title, creator: s.creator,
        creator_id: str(s.user_id), bpm: str(b.bpm), max_combo: str(b.max_combo), difficultyrating: str(b.difficulty_rating),
    }];
}

// ---- the local server ----
const osuFn = require(path.join(ROOT, 'netlify/functions/osu.js')).handler;
const local = { 'skill-attrs': require(path.join(ROOT, 'netlify/functions/skill-attrs.js')).handler, 'osu-file': require(path.join(ROOT, 'netlify/functions/osu-file.js')).handler };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
let maps = {}, mapsNew = 0, v2Count = 0;
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const fn = /^\/\.netlify\/functions\/([\w-]+)/.exec(u.pathname);
    try {
        if (fn && fn[1] === 'osu') {
            const keys = [...u.searchParams.keys()].join();
            const b = u.searchParams.get('b');
            if (keys === 'b' && /^\d+$/.test(b)) {
                if (!maps[b]) { maps[b] = await v2Beatmap(b); mapsNew++; v2Count++; }
                return send(res, 200, JSON.stringify(maps[b]));
            }
            const r = await osuFn({ httpMethod: 'GET', queryStringParameters: Object.fromEntries(u.searchParams) });
            return send(res, r.statusCode, r.body);
        }
        if (fn && local[fn[1]]) {
            const r = await local[fn[1]]({ httpMethod: req.method, queryStringParameters: Object.fromEntries(u.searchParams) });
            res.writeHead(r.statusCode, r.headers); return res.end(r.body);
        }
        if (fn) return send(res, 404, '{"error":"not served by the calibration"}');
        let f = path.join(ROOT, decodeURIComponent(u.pathname));
        if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
        if (!f.startsWith(ROOT) || !fs.existsSync(f)) return send(res, 404, 'not found', 'text/plain');
        res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        fs.createReadStream(f).pipe(res);
    } catch (e) { send(res, 500, JSON.stringify({ error: e.message })); }
});

// ---- Chrome ----
const chrome = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome');
let ws, nextId = 1;
const pending = new Map();
const cdp = (method, params = {}) => new Promise((ok, no) => { const id = nextId++; pending.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => {
    const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
};
// in the page: profiles of `list`, 3 at a time, both ways, into window.__rows
const RUNNER = `window.__runCal = async (list) => {
    window.__rows = []; window.__err = 0; window.__busy = true; let i = 0;
    const axOf = (q) => Object.fromEntries(q.axes.map((a) => [a[0], a[4] ? [a[4].avg, a[4].n] : null]));
    const work = async () => { while (i < list.length && !window.__stop) { const p = list[i++];
        try {
            const pr = await computeSkillProfile(String(p.id), p.m, () => false, 'abs', 'all');
            const pq = pr && await computeSkillProfile(String(p.id), p.m, () => false, 'abs', 'recent');
            window.__rows.push(pr ? { id: p.id, m: p.m, pp: p.pp, est: pr.ppEst, keys: pr.mina ? pr.mina.keys : 0, plays: pr.plays, n: SR_TOP_N, ax: axOf(pr),
                estR: pq ? pq.ppEst : null, keysR: pq && pq.mina ? pq.mina.keys : 0, axR: pq ? axOf(pq) : null } : { id: p.id, m: p.m, none: 1 });
            skillRadarCache.clear();
        } catch (e) { window.__err++; window.__lastErr = String(e && e.message || e); } } };
    await Promise.all([work(), work(), work()]); window.__busy = false; }; 'ok'`;

async function main() {
    const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/radar-cal/roster.json')));
    const all = []; // the modes interleaved, so a partial table is balanced
    const q = [0, 1, 2, 3].map((m) => (roster[m] || []).map((p) => ({ ...p, m })));
    while (q.some((a) => a.length)) for (const m of [3, 0, 3, 1, 3, 2]) if (q[m].length) all.push(q[m].shift());
    let rows = r2Get('radar-cal:rows') || [];
    maps = r2Get('radar-cal:maps') || {};
    const done = new Set(rows.map((r) => `${r.m}:${r.id}`));
    const todo = all.filter((p) => !done.has(`${p.m}:${p.id}`));
    log(`rows ${rows.length}, maps kept ${Object.keys(maps).length}, to do ${todo.length} of ${all.length}`);
    if (!todo.length) { log('all done'); return; }

    // the adapter against kept API v1 answers, before trusting it
    const sample = Object.keys(maps).filter((k) => maps[k] && maps[k][0]).slice(0, 20);
    let diff = 0;
    for (const k of sample) {
        const a = maps[k][0], b = (await v2Beatmap(k))[0] || {};
        for (const f of ['difficultyrating', 'max_combo', 'hit_length', 'total_length', 'diff_size', 'diff_overall', 'diff_approach', 'count_normal', 'count_slider', 'count_spinner', 'bpm', 'mode', 'beatmapset_id']) {
            const x = Number(a[f]), y = Number(b[f]);
            if (!(Math.abs(x - y) <= Math.max(0.01, Math.abs(x) * 0.001))) { diff++; log(`adapter: map ${k} ${f} v1 ${a[f]} v2 ${b[f]}`); }
        }
    }
    log(`adapter check: ${sample.length} maps, ${diff} differences`);

    await new Promise((r) => server.listen(8080, '127.0.0.1', r));
    const PORT = 9400 + Math.floor(Math.random() * 400);
    const proc = spawn(chrome, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(WORK, 'profile')}`, '--no-first-run', '--no-default-browser-check',
        '--window-size=1280,800', ...(process.platform === 'linux' ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : []), 'about:blank'], { stdio: 'ignore' });
    let target;
    for (let i = 0; i < 150 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up */ } }
    if (!target) throw new Error('Chrome did not start');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.no(new Error(d.error.message)) : p.ok(d.result); } };
    await cdp('Runtime.enable');
    await cdp('Page.navigate', { url: 'http://127.0.0.1:8080/' });
    for (let i = 0; i < 120; i++) { await sleep(1000); if (await evaluate(`typeof computeSkillProfile === 'function' && typeof SR_WEIGHTS === 'object'`).catch(() => false)) break; }
    await sleep(3000); // the site's offline cache may reload the page once
    for (let i = 0; i < 60; i++) { if (await evaluate(`typeof computeSkillProfile === 'function'`).catch(() => false)) break; await sleep(1000); }
    log('page ready, top', await evaluate('SR_TOP_N'));
    await evaluate(RUNNER);

    const total = all.length;
    let saved = rows.length, told = rows.length, lastSave = Date.now();
    const save = () => { r2Put('radar-cal:rows', rows); if (mapsNew) { r2Put('radar-cal:maps', maps); mapsNew = 0; } saved = rows.length; lastSave = Date.now(); log(`saved ${rows.length} rows, ${Object.keys(maps).length} maps`); };
    const eta = (n) => { const per = (Date.now() - T0) / Math.max(1, n); return Math.round(((total - rows.length) * per) / 60e3); };
    const startRows = rows.length;
    evaluate(`window.__runCal(${JSON.stringify(todo)})`).catch((e) => log('runner:', e.message));
    await sleep(5000);
    for (;;) {
        await sleep(30000);
        const got = await evaluate('(() => { const r = window.__rows; window.__rows = []; return { r, busy: window.__busy, err: window.__err, last: window.__lastErr || "" }; })()');
        rows = rows.concat(got.r.filter((x) => !x.none));
        for (const x of got.r.filter((x) => x.none)) rows.push(x); // no plays: don't ask again
        const out = Date.now() - T0 > MAX_MS;
        if (out) await evaluate('window.__stop = true');
        if (rows.length - saved >= 25 || Date.now() - lastSave > 10 * 60e3 || !got.busy || out) save();
        if (rows.length - told >= 100) { told = rows.length; await notifyOwner(`📡 雷達校正：${rows.length}／${total} 人（這次 +${rows.length - startRows}），大約還要 ${eta(rows.length - startRows)} 分鐘`); }
        if (!got.busy || out) {
            const left = total - rows.length;
            log(`stopped: rows ${rows.length}/${total}, errors ${got.err} ${got.last}, v2 lookups ${v2Count}`);
            await notifyOwner(left <= 0 ? `✅ 雷達校正完成：${total} 人都算好了，接下來我會重建比較名單。` : `⏸️ 雷達校正這一輪先停：${rows.length}／${total} 人，下一輪（6 小時內）會接著跑${got.err ? `（${got.err} 人出錯，下輪重試）` : ''}`);
            break;
        }
    }
    try { ws.close(); } catch { /* gone */ }
    try { proc.kill('SIGKILL'); } catch { /* gone */ }
    server.close();
}

main().then(() => process.exit(0)).catch(async (e) => { log('failed:', e.stack || e.message); await notifyOwner(`⚠️ 雷達校正出錯：${String(e.message).slice(0, 300)}`); process.exit(1); });
