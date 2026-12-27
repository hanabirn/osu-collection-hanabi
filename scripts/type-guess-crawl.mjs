#!/usr/bin/env node
/* The program's own types for osu!taiko and osu!catch maps on 探索 › 圖的類型 (owner 2026-12-27: players voted on only
 * 200 / 67 sets), on GitHub Actions (.github/workflows/type-guess-crawl.yml):
 *   1. every LIST_DAYS days: osu!'s own search lists every ranked / loved set of the two modes, most played first;
 *   2. each difficulty from MIN_STARS up not measured yet is downloaded (osu.ppy.sh/osu/<id>, one a second), measured
 *      (js/type-guess/taiko-catch.js) and thrown away; the numbers in KEYS stay in the state (R2 map-guess:all);
 *   3. RULES turn the numbers into types; per mode a lean copy goes to R2 (map-guess:<mode>, gzip JSON), streamed by
 *      worker/catalog-data.js (?guess=<mode>). A changed rule only needs step 3.
 * Env as scripts/map-types-crawl.mjs. --budget <requests> --minutes <n> */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { gzipSync, gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { measure, parse } from './map-types/judge.mjs';
import { notifyOwner } from './owner-notify.mjs';

const require = createRequire(import.meta.url);
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const BUDGET = Number(arg('--budget', 5000)), RUN_MS = Number(arg('--minutes', 85)) * 60000;
const LIST_DAYS = 3, MIN_STARS = 2, MODES = [1, 2], NAME = { 1: 'taiko', 2: 'catcher' };
const BUCKET = 'osu-catalog', WRANGLER = 'wrangler@4.139.0', STATE = 'map-guess:all';
const STATUS = { ranked: 0, approved: 0, loved: 1 };
const now = () => Math.floor(Date.now() / 1000);
export const emptyState = () => ({ v: 1, listed: 0, sets: {} });

/* sets[id] = { t, a, c, st, p, f, r, d: [[beatmap id, version, stars, mode, null (to do) | 0 (unreadable) | [numbers in KEYS order], tries]] } */
export function addSet(st, s) {
    const own = (s.beatmaps || []).filter((b) => MODES.includes(b.mode_int) && !b.convert && b.difficulty_rating >= MIN_STARS);
    if (!own.length || STATUS[s.status] === undefined) return;
    const old = new Map(((st.sets[s.id] || {}).d || []).map((d) => [d[0], d]));
    st.sets[s.id] = { t: s.title, a: s.artist, c: s.creator, st: STATUS[s.status], p: s.play_count || 0, f: s.favourite_count || 0, r: s.ranked_date ? Math.floor(Date.parse(s.ranked_date) / 1000) : 0,
        d: own.map((b) => { const o = old.get(b.id), sr = Math.round(b.difficulty_rating * 100) / 100; return [b.id, b.version, sr, b.mode_int, o ? o[4] : null, o ? o[5] || 0 : 0]; }) };
}
export function measureText(text, mode, stars) {
    const f = measure[NAME[mode]](parse(text), stars);
    return f ? measure.KEYS[mode].map((k) => Math.round((f[k] || 0) * 1000) / 1000) : 0;
}
export const guessOf = (mode, nums) => (Array.isArray(nums) ? measure.guess(mode, Object.fromEntries(measure.KEYS[mode].map((k, i) => [k, nums[i]]))) : []);
/* as map-types:<mode>, but a difficulty's last column is only the types: [set index, beatmap id, version, stars, [tag index …]] */
export function lean(st, mode) {
    const tags = Object.keys(measure.RULES[mode]), s = [], d = [];
    let all = 0, left = 0;
    for (const [id, o] of Object.entries(st.sets)) {
        let si = -1;
        for (const [bid, ver, stars, m, nums] of o.d) {
            if (m !== mode) continue;
            all++;
            if (nums === null) { left++; continue; }
            const g = guessOf(mode, nums);
            if (!g.length) continue;
            if (si < 0) si = s.push([Number(id), o.t, o.a === o.t ? 0 : o.a, o.c, o.st, o.p, o.f, o.r || 0]) - 1;
            d.push([si, bid, ver, stars, g.map((x) => tags.indexOf(x))]);
        }
    }
    return { v: 1, at: now(), mode, all, left, tags, s, d };
}

/* The run itself. io: { api(path) → JSON, osu(id) → text | null (gone) }, both at their own pace; stop() → out of time */
export async function crawl(st, io, stop) {
    let pages = 0, done = 0, bad = 0, row = 0;
    if (now() - st.listed > LIST_DAYS * 86400) {
        let whole = true;
        for (const m of MODES) for (const s of ['ranked', 'loved']) {
            let cursor = null;
            do {
                if (stop()) { whole = false; break; }
                const p = new URLSearchParams({ m: String(m), s, sort: 'plays_desc' });
                if (cursor) p.set('cursor_string', cursor);
                const r = await io.api(`/beatmapsets/search?${p}`);
                pages++;
                for (const x of r.beatmapsets || []) addSet(st, x);
                cursor = (r.beatmapsets || []).length ? r.cursor_string || null : null;
            } while (cursor);
        }
        if (whole) st.listed = now();
    }
    // the most played set first; taiko and catch take turns, catch having far fewer
    const q = MODES.map((m) => Object.values(st.sets).flatMap((o) => o.d.filter((d) => d[3] === m && d[4] === null).map((d) => [o.p, d])).sort((a, b) => b[0] - a[0]).map((x) => x[1]));
    for (let i = 0; (i < q[0].length || i < q[1].length) && !stop() && row < 20; i++) for (const list of q) {
        const d = list[i];
        if (!d || stop()) continue;
        try {
            const text = await io.osu(d[0]);
            row = 0;
            try { d[4] = text ? measureText(text, d[3], d[2]) : 0; } catch (e) { console.log(`map ${d[0]}: ${e.message}`); d[4] = 0; }
            if (d[4] === 0) bad++;
            done++;
        } catch (e) { row++; d[5] = (d[5] || 0) + 1; if (d[5] >= 4) { d[4] = 0; bad++; } console.log(`map ${d[0]}: ${e.message}`); }
    }
    return { pages, done, bad, cut: row >= 20 };
}

async function main() {
    const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'OSU_CLIENT_ID', 'OSU_CLIENT_SECRET'].filter((k) => !process.env[k]);
    if (missing.length) throw new Error(`missing secrets: ${missing.join(', ')}`);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'type-guess-')), file = (key) => path.join(dir, encodeURIComponent(key));
    const wrangler = (args) => execFileSync('npx', ['--yes', WRANGLER, 'r2', 'object', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
    const put = (key, value) => { fs.writeFileSync(file(key), gzipSync(JSON.stringify(value))); wrangler(['put', `${BUCKET}/${key}`, '--remote', '--file', file(key), '--ct', 'application/octet-stream']); return fs.statSync(file(key)).size; };
    let st = emptyState();
    try { wrangler(['get', `${BUCKET}/${STATE}`, '--remote', '--file', file(STATE)]); st = JSON.parse(gunzipSync(fs.readFileSync(file(STATE))).toString('utf8')); } catch (err) {
        const out = `${err.stdout || ''}${err.stderr || ''}${err.message}`;
        if (!/does not exist|not found|NoSuchKey/i.test(out)) throw new Error(`reading the state failed: ${out.slice(-300)}`);
    }
    const before = Object.keys(st.sets).length, t0 = Date.now();
    let used = 0, last = 0, token = null;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const get = async (url, headers) => {
        for (let attempt = 0; ; attempt++) {
            const wait = last + 1000 - Date.now();
            if (wait > 0) await sleep(wait);
            last = Date.now(); used++;
            const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
            if ((r.status === 429 || r.status >= 500) && attempt < 2) { await sleep(20000); continue; }
            return r;
        }
    };
    const io = {
        api: async (p) => {
            token = token || await require('../netlify/functions/_osu-auth.js').getOsuToken();
            const r = await get(`https://osu.ppy.sh/api/v2${p}`, { Authorization: `Bearer ${token}`, Accept: 'application/json', 'x-api-version': '20240529' });
            if (!r.ok) throw new Error(`osu! ${p.split('?')[0]} ${r.status}`);
            return r.json();
        },
        osu: async (id) => {
            const r = await get(`https://osu.ppy.sh/osu/${id}`, { 'User-Agent': 'hanabi-type-guess' });
            if (r.status === 404) return null;
            const t = r.ok ? await r.text() : '';
            if (!t.includes('[HitObjects]')) throw new Error(`no file (${r.status})`);
            return t;
        },
    };
    const wasLeft = MODES.reduce((n, m) => n + lean(st, m).left, 0) || (st.listed ? 0 : 1);
    const r = await crawl(st, io, () => used >= BUDGET || Date.now() - t0 > RUN_MS);
    if (Object.keys(st.sets).length < before) throw new Error('the state shrank, not uploading');
    const L = MODES.map((m) => lean(st, m)), sizes = [put(STATE, st), ...L.map((x) => put(`map-guess:${x.mode}`, x))];
    const line = L.map((x) => `${x.mode === 1 ? 'taiko' : 'catch'} ${x.all - x.left}/${x.all}, typed ${x.d.length} (${x.s.length} sets)`).join('; ');
    console.log(`listed ${r.pages} pages, measured ${r.done} (${r.bad} unreadable), ${used} requests; ${line}; bytes ${sizes.join(' ')}`);
    const left = L.reduce((n, x) => n + x.left, 0);
    // told while the first fill goes on and once when it is complete; afterwards only the new maps are added, quietly
    if (r.cut) await notifyOwner('⚠️ taiko／catch 類型估計：osu! 一直沒有回應，這次先停，下次會再繼續。');
    else if (wasLeft > 200 && r.done) await notifyOwner(`🤖 taiko／catch 類型估計：這次量了 ${r.done} 張，還剩 ${left} 張。目前頁面上有 taiko ${L[0].s.length} 組、catch ${L[1].s.length} 組${left ? '' : '，全部量完了'}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(`::error::${e.stack || e.message}`); process.exit(1); });
