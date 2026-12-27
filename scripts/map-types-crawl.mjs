#!/usr/bin/env node
/* 探索 › 圖的類型 index, built on GitHub Actions (.github/workflows/map-types-crawl.yml), as the
 * catalog's (scripts/catalog-crawl.mjs). Owner 2026-12-24: per-difficulty types with no cost per
 * visit, so the page does no osu! calls at all: it reads one file per mode and filters, sorts and
 * pages in the browser.
 *
 * osu!(lazer) players vote tags on a beatmap (skillset/jumps, style/chordjack …; osu! wiki
 * Beatmap/Beatmap_tags). osu!'s search finds the sets a tag is on but not which difficulty;
 * /beatmapsets/{id} says it: beatmaps[].top_tag_ids = [{ tag_id, count }], count = votes. So:
 *   1. one search per tag (all pages, 50 sets a page) finds the tagged sets and their play and
 *      favourite counts; at most once a day (SEARCH_EVERY_H);
 *   2. each set not looked up yet, then the longest unchecked ones, is looked up for its
 *      difficulties' tags, until the run's request budget (--budget, default 2400) is spent;
 *   3. per mode a lean copy goes to R2 (map-types:<mode>, gzip JSON), streamed to the browser
 *      untouched by worker/catalog-data.js (?types=<mode>). The state (map-types:all) keeps
 *      everything for the next run.
 * About one request a second (osu!'s API page asks for no more than 60 a minute).
 *
 * Env: CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID (wrangler, R2), OSU_CLIENT_ID +
 * OSU_CLIENT_SECRET (osu! API).
 *   node scripts/map-types-crawl.mjs                  # real bucket
 *   node scripts/map-types-crawl.mjs --local          # wrangler's local R2
 *   node scripts/map-types-crawl.mjs --out <dir> --via-site --budget 300
 *       no secrets: search through the live site's map-tags function and look sets up on
 *       osu!'s public set pages; writes the files to <dir> (a preview with a little data) */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { notifyOwner } from './owner-notify.mjs';
import { gzipSync, gunzipSync } from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const LOCAL = process.argv.includes('--local');
const VIA_SITE = process.argv.includes('--via-site');
const OUT = arg('--out', null);
const BUDGET = Number(arg('--budget', 2400));
const GAP_MS = Number(arg('--gap', 1000));
const PREFER = arg('--prefer', null); // a mode whose sets are looked up first (a preview with some of each)
// tags the page never shows (who mapped it for what, hitsound notes …) stay out of the per-mode files
const HIDDEN = /^(meta|context|additions)\/|^expression\/(?!simple$|difficulty spike$)/;
const RUN_MS = Number(arg('--minutes', 75)) * 60000;
const SEARCH_EVERY_H = 20;
const BUCKET = 'osu-catalog';
const WRANGLER = 'wrangler@4.139.0';
const STATE_KEY = 'map-types:all';
const modeKey = (m) => `map-types:${m}`;
const API = 'https://osu.ppy.sh/api/v2';
const SITE = 'https://osu.hanabirn.xyz/.netlify/functions/map-tags';
const STATUS = { ranked: 0, approved: 0, loved: 1, qualified: 2 };

function fail(msg) { console.error(`::error::${msg}`); process.exit(1); }
if (!OUT && !LOCAL) {
    const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'OSU_CLIENT_ID', 'OSU_CLIENT_SECRET'].filter((k) => !process.env[k]);
    if (missing.length) fail(`missing secrets: ${missing.join(', ')}`);
}

const workDir = OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'map-types-'));
fs.mkdirSync(workDir, { recursive: true });
const fileFor = (key) => path.join(workDir, encodeURIComponent(key));
function wrangler(args) {
    return execFileSync('npx', ['--yes', WRANGLER, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
}
function download(key) {
    if (OUT) return fs.existsSync(fileFor(key));
    try { wrangler(['r2', 'object', 'get', `${BUCKET}/${key}`, LOCAL ? '--local' : '--remote', '--file', fileFor(key)]); return true; } catch (err) {
        const out = `${err.stdout || ''}${err.stderr || ''}`;
        if (/does not exist|not found|NoSuchKey/i.test(out)) return false;
        throw new Error(`downloading ${key} failed: ${out.trim().split('\n').slice(-3).join(' | ')}`);
    }
}
function upload(key, ct) {
    if (OUT) return;
    wrangler(['r2', 'object', 'put', `${BUCKET}/${key}`, LOCAL ? '--local' : '--remote', '--file', fileFor(key), '--ct', ct]);
}

// ---- osu! ----
const started = Date.now();
let used = 0;
let last = 0;
async function polite() {
    const wait = last + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    used++;
}
let token = null;
async function api(p) {
    if (!token) { token = await require('../netlify/functions/_osu-auth.js').getOsuToken(); }
    for (let attempt = 0; ; attempt++) {
        await polite();
        const res = await fetch(API + p, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'x-api-version': '20240529' } });
        if (res.status === 429 && attempt < 3) { await new Promise((r) => setTimeout(r, 30000)); continue; }
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`osu! ${p.split('?')[0]} ${res.status}`);
        return res.json();
    }
}
async function tagList() {
    if (VIA_SITE) return (await (await fetch(`${SITE}?list=1`)).json()).tags;
    const d = await api('/tags');
    return (d.tags || []).map((t) => ({ id: t.id, name: t.name, ruleset_id: t.ruleset_id ?? null }));
}
async function searchPage(tag, m, cursor) {
    if (VIA_SITE) {
        await polite();
        const p = new URLSearchParams({ tag: tag.trim(), m: String(m), sort: 'plays_desc' });
        if (cursor) p.set('cursor', cursor);
        const d = await (await fetch(`${SITE}?${p}`)).json();
        return { cursor: d.cursor, sets: (d.sets || []).map((s) => ({ id: s.id, title: s.title, artist: s.artist, creator: s.creator, status: s.status, play_count: s.plays, favourite_count: s.favs, ranked_date: null, beatmaps: s.diffs.map((b) => ({ mode_int: b.mode })) })) };
    }
    const p = new URLSearchParams({ q: `tag="${tag}"`, m: String(m), sort: 'plays_desc' });
    if (cursor) p.set('cursor_string', cursor);
    const d = await api(`/beatmapsets/search?${p}`);
    return { cursor: d.cursor_string || null, sets: d.beatmapsets || [] };
}
async function lookUp(id) {
    if (VIA_SITE) {
        await polite();
        const h = await (await fetch(`https://osu.ppy.sh/beatmapsets/${id}`, { headers: { 'User-Agent': 'Mozilla/5.0' } })).text();
        const m = /<script id="json-beatmapset" type="application\/json">([\s\S]*?)<\/script>/.exec(h);
        return m ? JSON.parse(m[1]) : null;
    }
    return api(`/beatmapsets/${id}`);
}

// ---- state ----
// sets[id] = { t, a, c, st, p, f, r (ranked unix s), ck (checked unix s, 0 = never),
//              d: [[beatmap id, version, stars, mode, [tag id, votes, tag id, votes …]] …] }
const now = () => Math.floor(Date.now() / 1000);
function loadState() {
    if (!download(STATE_KEY)) return { v: 1, searched: 0, tags: [], sets: {} };
    return JSON.parse(gunzipSync(fs.readFileSync(fileFor(STATE_KEY))).toString('utf8'));
}
function meta(st, s) {
    const o = st.sets[s.id] || (st.sets[s.id] = { ck: 0, d: [] });
    o.t = s.title; o.a = s.artist; o.c = s.creator;
    o.st = STATUS[s.status] ?? 0;
    o.p = s.play_count || 0; o.f = s.favourite_count || 0;
    if (s.ranked_date) o.r = Math.floor(Date.parse(s.ranked_date) / 1000);
    for (const b of s.beatmaps || []) o.m = (o.m || 0) | (1 << (b.mode_int ?? b.mode ?? 0));
    return o;
}

async function main() {
    console.log(`map types crawl (${OUT ? `files in ${OUT}${VIA_SITE ? ', via the site' : ''}` : LOCAL ? 'local R2' : 'remote R2'}), budget ${BUDGET}`);
    const st = loadState();
    const before = Object.keys(st.sets).length;
    const wasLeft = !before || Object.values(st.sets).some((o) => !o.ck);
    const outOfTime = () => used >= BUDGET || Date.now() - started > RUN_MS;

    // 1. searches (at most once a day; the preview searches one page a tag)
    let pages = 0;
    if (now() - st.searched > SEARCH_EVERY_H * 3600) {
        const tags = await tagList();
        st.tags = tags.map((t) => [t.id, t.name.trim(), t.ruleset_id]);
        const jobs = [];
        for (const t of tags) for (const m of [0, 1, 2, 3]) if (t.ruleset_id === null || t.ruleset_id === m) jobs.push([t.name, m]);
        let done = true;
        for (const [name, m] of jobs) {
            let cursor = null;
            do {
                if (outOfTime()) { done = false; break; }
                const r = await searchPage(name, m, cursor);
                pages++;
                for (const s of r.sets) meta(st, s);
                cursor = VIA_SITE ? null : r.cursor;
            } while (cursor);
            if (!done) break;
        }
        if (done) st.searched = now();
        console.log(`searched ${pages} pages, ${jobs.length} tag × mode, ${done ? 'complete' : 'cut short by the budget'}`);
    }

    // 2. look sets up: never-checked first (most played first), then the longest unchecked
    const pref = (o) => (PREFER !== null && (o.m >> Number(PREFER)) & 1 ? 0 : 1);
    const order = Object.entries(st.sets).sort(([, x], [, y]) => (x.ck - y.ck) || (pref(x) - pref(y)) || (y.p - x.p));
    let looked = 0, gone = 0;
    for (const [id, o] of order) {
        if (outOfTime()) break;
        if (o.ck && now() - o.ck < 3 * 86400) break; // everything is fresh enough
        let s;
        try { s = await lookUp(id); } catch (e) { console.log(`set ${id}: ${e.message}`); continue; }
        looked++;
        if (!s) { delete st.sets[id]; gone++; continue; }
        meta(st, s);
        o.ck = now();
        o.d = (s.beatmaps || []).filter((b) => (b.top_tag_ids || []).length).map((b) => [
            b.id, b.version, Math.round(b.difficulty_rating * 100) / 100, b.mode_int,
            (b.top_tag_ids || []).flatMap((x) => [x.tag_id, x.count]),
        ]);
    }
    const unchecked = Object.values(st.sets).filter((o) => !o.ck).length;
    console.log(`looked up ${looked} sets (${gone} gone), ${unchecked} still to do, ${used} requests`);

    // 3. state + one lean file per mode
    fs.writeFileSync(fileFor(STATE_KEY), gzipSync(JSON.stringify(st)));
    const names = new Map(st.tags.map(([id, name]) => [id, name]));
    const sizes = [];
    for (const m of [0, 1, 2, 3]) {
        // columns: s = sets [id, title, artist, creator, status, plays, favs, ranked],
        // d = difficulties [set index, beatmap id, version, stars, [tag index, votes …]]
        const tagIx = new Map();
        const tags = [];
        const sets = [];
        const diffs = [];
        for (const [id, o] of Object.entries(st.sets)) {
            const own = o.d.filter((b) => b[3] === m);
            if (!own.length) continue;
            const si = sets.push([Number(id), o.t, o.a === o.t ? 0 : o.a, o.c, o.st, o.p, o.f, o.r || 0]) - 1;
            for (const [bid, ver, stars, , tv] of own) {
                const out = [];
                for (let i = 0; i < tv.length; i += 2) {
                    const name = names.get(tv[i]);
                    if (!name || HIDDEN.test(name)) continue;
                    if (!tagIx.has(name)) tagIx.set(name, tags.push(name) - 1);
                    out.push(tagIx.get(name), tv[i + 1]);
                }
                if (out.length) diffs.push([si, bid, ver, stars, out]);
            }
        }
        const lean = { v: 1, at: now(), mode: m, done: unchecked === 0, left: unchecked, all: Object.keys(st.sets).length, tags, s: sets, d: diffs };
        const buf = gzipSync(JSON.stringify(lean));
        fs.writeFileSync(fileFor(modeKey(m)), buf);
        sizes.push(`${m}: ${sets.length} sets, ${diffs.length} diffs, ${buf.length} bytes`);
    }
    console.log(sizes.join('\n'));

    if (Object.keys(st.sets).length < before * 0.9) fail(`state shrank from ${before} to ${Object.keys(st.sets).length} sets, not uploading`);
    upload(STATE_KEY, 'application/octet-stream');
    for (const m of [0, 1, 2, 3]) upload(modeKey(m), 'application/octet-stream');
    const summary = `### Map types crawl\n- sets: ${before} → ${Object.keys(st.sets).length}, looked up ${looked}, still to do ${unchecked}\n- search pages ${pages}, requests ${used}\n- ${sizes.join('\n- ')}`;
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
    // the owner hears how far it is (Discord DM, worker/owner-notify.js; owner 2026-12-25), while sets are
    // left to do and once when the last is done; a run that only refreshes says nothing (owner 2026-12-27)
    if (!LOCAL && !OUT && (unchecked > 100 || (wasLeft && looked > 100))) {
        const total = Object.keys(st.sets).length;
        await notifyOwner(`🗂️ 圖的類型抓取：這次查了 ${looked} 組，${total} 組裡還剩 ${unchecked} 組${unchecked === 0 ? '，全部查完了' : ''}`);
    }
}

main().catch((e) => fail(e.stack || e.message));
