/* Server event (伺服器活動): the official 活動分數.

   node scripts/event-score.mjs [--local] [--test]

   The Worker only checks and keeps uploaded replays (10 ms of CPU a request
   is far too little to judge one; see netlify/functions/_event-core.js).
   This runs in Node (GitHub Actions, hourly) with the site's own replay
   engine (js/replay/*) and js/event/event-score.js, the same code the
   visitor's browser used to show the score right after uploading:

   1. reads <season>/roster.json and each player's file from the R2 bucket
      osu-event (--local: wrangler's local copy, for testing);
   2. scores every replay not scored yet (kept in <season>/results/scored.json,
      so a replay is judged once), with the exact map version: the .osu is
      downloaded from osu.ppy.sh and must have the md5 the replay names;
   3. writes <season>/results/me/<osuId>.json (a player's own official
      scores, for their page) and <season>/results/standings.json: per mode and group, each
      player's best 活動分數 on every map of every round, round sums and
      the total (the owner's review.json applied: rejected replays and
      disqualified players left out); <season>/results/subs.json, every replay
      for the owner's review page; plus <season>/results/flags.json, the replays whose judging
      differs from the game's own by more than 2 % (owner checks those).

   Nothing here is public by itself: event-results.js shows a round only
   once it has closed.

   Env (not --local): CLOUDFLARE_API_TOKEN (R2 edit), CLOUDFLARE_ACCOUNT_ID. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = require('../netlify/functions/_event-core.js');
const { MODES } = core;
// --test: the owner's test round (test/ in the bucket) instead of season 1
const SEASON = process.argv.includes('--test') ? core.TEST_SEASON : core.SEASON;
const playGroup = (mode, group, roster) => core.playGroup(mode, group, roster, Date.now(), SEASON);

const BUCKET = 'osu-event';
const WRANGLER = 'wrangler@4.162.0';
const LOCAL = process.argv.includes('--local');
const FLAG_ABOVE = 0.02;
// the judging's version: a replay scored by an older one is scored again (2: mania uses ScoreV2's windows, 2026-12-11;
// 3: each replay judged by its own game's rules and settled to the game's own counts, js/event/game-judge.js, 2026-12-17)
const ENGINE = 11; // 11: taiko and catch scored as osu!lazer (Taiko/CatchScoreProcessor = stable ScoreV2), owner 2026-12-21. 10: mania scored as osu!lazer (150,000 combo + 850,000 × accuracy^(2+2·accuracy)), owner 2026-12-20. 9: osu!lazer sliders: ticks and the end wait for the head to be judged (a missed head: after its 50 window), a head hit checks the parts already due (SliderInputManager.PostProcessHeadJudgement) (2026-12-19); 8: 8: stable / lazer Classic note lock: a press on a circle does nothing while the slider before it still runs and ends before the circle (lazer LegacyHitPolicy, 2026-12-19);  7: osu!lazer std sliders: a head hit starts tracking in the expanded follow area, an end is hit if tracked anywhere in its last 36 ms (2026-12-19);  6: ScoreV2 taiko drum rolls and swells not fully hit are 300s, stable mania long notes released late or with a missed head (2026-12-18);  5: stable ScoreV2 mania tails after a missed head (2026-12-18); 4: zero-length taiko rolls
const UA = 'Mozilla/5.0 (compatible; HanabiOsuSite/1.0; +https://osu.hanabirn.xyz/)';

if (!LOCAL) {
    const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'].filter((k) => !process.env[k]);
    if (missing.length) { console.error(`::error::missing secrets: ${missing.join(', ')}`); process.exit(1); }
}

/* ---------- R2 through wrangler (as scripts/catalog-crawl.mjs) ---------- */
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'event-score-'));
const fileFor = (key) => path.join(work, encodeURIComponent(key));
// Cloudflare sometimes answers 5xx for a moment (12-22 01:19 UTC: 503 on a put failed the whole run):
// such an error is tried again, up to 3 tries in all; any other error (a missing key) throws at once.
const TRANSIENT = /\b5\d\d\b|Service Unavailable|Bad Gateway|Gateway Time-?out|Internal Server Error|ETIMEDOUT|ECONNRESET|EAI_AGAIN|fetch failed|socket hang up/i;
function wrangler(args) {
    for (let attempt = 1; ; attempt++) {
        try {
            return execFileSync('npx', ['--yes', WRANGLER, ...args], {
                cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32',
            });
        } catch (err) {
            const out = `${err.stdout || ''}${err.stderr || ''}`;
            if (attempt >= 3 || /does not exist|not found|NoSuchKey/i.test(out) || !TRANSIENT.test(out)) throw err;
            console.log(`  R2 ${args[2]} ${args[3]}: Cloudflare error, trying again (${attempt}/2)`);
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt * 5000);
        }
    }
}
function getBytes(key) {
    try {
        wrangler(['r2', 'object', 'get', `${BUCKET}/${SEASON.id}/${key}`, LOCAL ? '--local' : '--remote', '--file', fileFor(key)]);
        return fs.readFileSync(fileFor(key));
    } catch (err) {
        const out = `${err.stdout || ''}${err.stderr || ''}`;
        if (/does not exist|not found|NoSuchKey/i.test(out)) return null;
        throw new Error(`downloading ${key} failed: ${out.trim().split('\n').slice(-3).join(' | ')}`);
    }
}
const getJSON = (key) => { const b = getBytes(key); return b ? JSON.parse(b.toString('utf8')) : null; };
function putJSON(key, value) {
    fs.writeFileSync(fileFor(key), JSON.stringify(value));
    wrangler(['r2', 'object', 'put', `${BUCKET}/${SEASON.id}/${key}`, LOCAL ? '--local' : '--remote', '--file', fileFor(key), '--ct', 'application/json']);
}

// the voted start day (owner 2026-12-11; s1/start.json, written by netlify/functions/_event-vote.js)
if (!SEASON.test) { const st = getJSON('start.json'); if (st && st.start) core.setSeasonStart(st.start); }

/* ---------- the site's replay engine, as in the browser ---------- */
globalThis.window = globalThis;
for (const f of ['js/replay/lzma.js', 'js/replay/curves.js', 'js/replay/formats.js', 'js/replay/std.js', 'js/replay/taiko.js', 'js/replay/catch.js', 'js/replay/mania.js', 'js/event/game-judge.js', 'js/event/event-score.js']) {
    vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f });
}

const osuFiles = new Map();
async function osuFile(beatmapId, md5) {
    if (osuFiles.has(md5)) return osuFiles.get(md5);
    for (const wait of [0, 800, 2500]) {
        if (wait) await new Promise((r) => setTimeout(r, wait));
        try {
            const res = await fetch(`https://osu.ppy.sh/osu/${beatmapId}`, { headers: { 'User-Agent': UA } });
            const buf = Buffer.from(await res.arrayBuffer());
            if (!res.ok || !buf.includes('[HitObjects]')) continue;
            const got = createHash('md5').update(buf).digest('hex');
            if (got !== md5) throw new Error(`map ${beatmapId} changed since the pool was frozen (${got} ≠ ${md5})`);
            const map = window.replayFormats.parseOsuFile(buf.toString('utf8'));
            osuFiles.set(md5, map);
            return map;
        } catch (err) { if (/changed since/.test(err.message)) throw err; }
    }
    throw new Error(`could not download map ${beatmapId}`);
}

// the mods a replay was played with as shown: the header's (sub.mods) and lazer's own with no stable bit (owner 2026-12-19)
const STABLE_MODS = new Set(['NF', 'EZ', 'TD', 'HD', 'HR', 'SD', 'DT', 'RX', 'HT', 'NC', 'FL', 'AT', 'SO', 'AP', 'PF', 'FI', 'MR', 'SV2', 'CN', 'TP', 'K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9', 'RD', 'CP']);
const lazerOnlyMods = (replay) => ((replay.lazer && replay.lazer.mods) || []).map((m) => m.acronym).filter((a) => a && !STABLE_MODS.has(a));
const modsShown = (sub, s) => [...(sub.mods || []), ...((s && s.lazerMods) || []).filter((a) => !(sub.mods || []).includes(a))];

/* ---------- score what is new ---------- */
const pool = getJSON('pool.json');
if (!pool) { console.log('no pool.json yet: nothing to do'); process.exit(0); }
const roster = getJSON('roster.json') || {};
// the owner's decisions (event-review.js): a rejected replay never counts, a disqualified player is left out
const review = getJSON('review.json') || { replays: {}, players: {} };
const rejected = (md5) => review.replays[md5] && review.replays[md5].decision === 'reject';
const scored = getJSON('results/scored.json') || {};
const players = {};
let fresh = 0;
const touched = new Set(); // players with a newly scored replay: their own score file is rewritten
for (const id of Object.keys(roster)) {
    const p = getJSON(`players/${id}.json`);
    if (!p) continue;
    players[id] = p;
    for (const sub of p.subs || []) {
        if (scored[sub.replayMd5] && (scored[sub.replayMd5].engine || 1) >= ENGINE) continue;
        try {
            const bytes = getBytes(`replays/${id}/${sub.replayMd5}.osr`);
            if (!bytes) throw new Error('replay file missing');
            const replay = window.replayFormats.parseOsr(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
            const map = await osuFile(sub.beatmapId, sub.beatmapMd5);
            const r = window.eventScore.eventScoreOf(map, replay, sub.slot);
            scored[sub.replayMd5] = {
                score: r.score, accuracy: r.accuracy, maxCombo: r.maxCombo, counts: r.counts, mismatch: r.mismatch,
                gameScore: replay.score, gameMaxCombo: replay.maxCombo, at: Date.now(), engine: ENGINE,
                // osu!lazer's own mods with no stable bit (CL…): the replay header can't name them, its lazer part does
                ...(lazerOnlyMods(replay).length ? { lazerMods: lazerOnlyMods(replay) } : {}),
            };
            fresh++;
            touched.add(id);
            console.log(`${p.username} ${sub.mode} r${sub.round} ${sub.slot}: ${r.score} (game ${replay.score}, judged ${(r.mismatch * 100).toFixed(1)}% differently)`);
        } catch (err) {
            // kept as an error, so it is not retried every hour; the owner sees it in flags.json
            scored[sub.replayMd5] = { error: String(err.message || err), at: Date.now(), engine: ENGINE };
            console.log(`${p.username} ${sub.replayMd5}: ${err.message}`);
        }
    }
}

/* ---------- standings: best per map, round sums, total ---------- */
/* The owner plays as a tester (owner 2026-12-19): their scores are shown, but they take no place in the ranking
   (the page numbers the others only) and are in none of the prize lists. */
const TESTER = (id) => String(id) === String(core.OWNER_OSU_ID());
const standings = {}, flags = [];
for (const mode of MODES) {
    standings[mode] = {};
    for (const group of ['A', 'B']) {
        const picksByRound = (pool.rounds[mode] && pool.rounds[mode][group]) || [];
        const rows = [];
        for (const [id, p] of Object.entries(players)) {
            const reg = p.modes && p.modes[mode];
            if (!reg || playGroup(mode, reg.group, roster) !== group) continue; // merged groups rank together
            if (review.players[id] && review.players[id].dq) continue;
            const rounds = picksByRound.map((picks, ri) => {
                const maps = picks.map((pk) => {
                    let best = null;
                    for (const sub of p.subs || []) {
                        if (sub.round !== ri + 1 || sub.beatmapMd5 !== pk.md5 || sub.mode !== mode || rejected(sub.replayMd5)) continue;
                        const s = scored[sub.replayMd5];
                        if (s && !s.error && (!best || s.score > best.score)) best = { score: s.score, accuracy: s.accuracy, maxCombo: s.maxCombo, mods: modsShown(sub, s), client: sub.client, replayMd5: sub.replayMd5 };
                    }
                    return best;
                });
                return { maps, sum: maps.reduce((a, m) => a + (m ? m.score : 0), 0), played: maps.filter(Boolean).length };
            });
            rows.push({ id, username: p.username, cc: p.cc, rank: reg.rank, signedGroup: reg.group, rounds, total: rounds.reduce((a, r) => a + r.sum, 0), ...(TESTER(id) ? { tester: true } : {}) });
        }
        rows.sort((a, b) => b.total - a.total);
        standings[mode][group] = rows;
    }
}
// every replay, for the owner's review page (owner only, event-review.js): official score, the map,
// whether it is flagged (error, or judged > 2 % differently from the game) and whether it is the best on its map
const bestOf = new Set();
for (const byGroup of Object.values(standings)) for (const rows of Object.values(byGroup)) for (const row of rows) for (const r of row.rounds) for (const m of r.maps) if (m) bestOf.add(m.replayMd5);
const pickOf = {};
for (const [mode, byGroup] of Object.entries(pool.rounds)) for (const rounds of Object.values(byGroup)) for (const picks of rounds) for (const pk of picks) pickOf[pk.md5] = pk;
const subs = [];
for (const [id, p] of Object.entries(players)) {
    for (const sub of p.subs || []) {
        const s = scored[sub.replayMd5] || {};
        const pk = pickOf[sub.beatmapMd5] || {};
        const flagged = !!(s.error || s.mismatch > FLAG_ABOVE);
        const row = { id, username: p.username, cc: p.cc, ...sub, ...s, mods: modsShown(sub, s), title: pk.title, version: pk.version, setId: pk.setId, stars: pk.stars, flagged, best: bestOf.has(sub.replayMd5) };
        subs.push(row);
        if (flagged) flags.push(row);
    }
}

// each player's own official scores, for their page (event-submit.js GET ?me), small and private
for (const id of touched) {
    const mine = {};
    for (const sub of players[id].subs || []) { const s = scored[sub.replayMd5]; if (s && !s.error) mine[sub.replayMd5] = s.score; }
    putJSON(`results/me/${id}.json`, mine);
}
putJSON('results/scored.json', scored);
putJSON('results/standings.json', { season: SEASON.id, at: Date.now(), standings });
putJSON('results/flags.json', { at: Date.now(), flags });
putJSON('results/subs.json', { at: Date.now(), subs });
/* the prize draws' lists, for the owner's review page (owner 2026-12-11: made by the scoring, not by hand).
   Champion: first by total in each group of each mode (after the Grand Finals; before that, whoever leads now).
   Full attendance: in at least one mode, every map of every round so far has a counted score.
   Taking part: at least one counted score. Champions are left out of both draws; disqualified players aren't in the
   standings at all, and rejected replays don't count. */
{
    const DAYMS = 86400000;
    const open = Math.max(0, Math.min(SEASON.rounds, Math.floor((Date.now() - SEASON.start) / (SEASON.roundDays * DAYMS)) + 1));
    const over = Date.now() >= SEASON.start + SEASON.rounds * SEASON.roundDays * DAYMS;
    const champions = [], champ = new Set(), full = new Map(), part = new Map();
    const who = (row) => ({ id: row.id, username: row.username, cc: row.cc });
    for (const [mode, byGroup] of Object.entries(standings)) for (const [group, rows] of Object.entries(byGroup)) {
        const ranked = rows.filter((row) => !row.tester);
        if (ranked[0] && ranked[0].total > 0) { champions.push({ ...who(ranked[0]), mode, group, total: ranked[0].total }); champ.add(ranked[0].id); }
        for (const row of ranked) {
            const shown = row.rounds.slice(0, open);
            const maps = row.rounds.reduce((a, r) => a + r.played, 0);
            if (maps) { const x = part.get(row.id) || { ...who(row), maps: 0, modes: [] }; x.maps += maps; x.modes.push(mode); part.set(row.id, x); }
            if (open && shown.length === open && shown.every((r) => r.maps.length && r.played === r.maps.length)) {
                const x = full.get(row.id) || { ...who(row), modes: [] }; x.modes.push(mode); full.set(row.id, x);
            }
        }
    }
    const list = (m) => [...m.values()].filter((x) => !champ.has(x.id)).sort((a, b) => String(a.username).localeCompare(String(b.username)));
    putJSON('results/prizes.json', { at: Date.now(), open, over, champions, full: list(full), part: list(part) });
}
// a small "the scoring ran" note for the hourly health check (netlify/functions/event-health.js)
putJSON('results/heartbeat.json', { at: Date.now(), subs: subs.length, flagged: flags.length, pending: flags.filter((r) => !review.replays[r.replayMd5]).length });
console.log(`scored ${fresh} new replay(s); ${flags.length} flagged for the owner`);
fs.rmSync(work, { recursive: true, force: true });
