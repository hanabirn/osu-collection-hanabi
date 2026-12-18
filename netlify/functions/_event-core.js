/* Server event (伺服器活動): season settings, the .osr header, and where
   things are kept. Shared by event-submit.js (the Worker) and
   scripts/event-score.mjs (the scoring job).

   Why the Worker only checks and stores: Cloudflare's free plan gives a
   request 10 ms of CPU, and re-judging a replay (LZMA-decoding its input and
   judging every object) takes far longer. Results are only shown when the
   next round opens anyway, so the official 活動分數 is worked out by
   scripts/event-score.mjs in Node (GitHub Actions) with the site's own
   replay engine. The visitor's browser shows the same number right away.

   Kept in the R2 bucket osu-event (store name 'osu-event'):
     <season>/pool.json                     the drawn maps, frozen by the job:
                                            { maps: { <beatmap md5>: { mode, group, round, slot, beatmapId } } }
     <season>/players/<osuId>.json          { id, username, modes: { <mode>: { group } }, subs: [ … ] }
     <season>/replays/<osuId>/<replayMd5>.osr   the uploaded file, unchanged
     <season>/results/<mode>-<group>-r<round>.json   official scores, written by the job */

// Season 1 starts Friday 2026-12-18 00:00 UTC (owner's decision,
// 2026-12-10; first planned for 12-16): 7 rounds of 3 days, the last closes
// 2027-01-07 23:59 UTC. Sign-up closes when it starts (owner, 2026-12-10).
// The Worker variable EVENT_START (ms since 1970, UTC) overrides it, which
// is how a local test (wrangler dev --var) opens a round today.
/* The start day is voted on (owner 2026-12-11): the poll in "Have Fun !" #announcement (1️⃣ 12/18, 2️⃣ 12/20, 3️⃣ 12/22,
   4️⃣ 12/24), read by the bot at 12/14 12:00 UTC (netlify/functions/_event-vote.js): most votes wins, a tie goes to the
   later day. The pick is kept in the event bucket as s1/start.json; each event function loads it first (loadSeasonStart).
   Until then the start is 12/18 and the page says the date is not decided (startVote in event-results). */
const START_VOTE = {
    endsAt: Date.UTC(2026, 11, 14, 12),
    days: [Date.UTC(2026, 11, 18), Date.UTC(2026, 11, 20), Date.UTC(2026, 11, 22), Date.UTC(2026, 11, 24)],
    emojis: ['1️⃣', '2️⃣', '3️⃣', '4️⃣'],
    channel: '1541939776071143577', // #announcement
    message: '1581021003708891208', // the poll
};
let pickedStart = null; // ms, from s1/start.json
let pickedAt = 0;
function setSeasonStart(ms) { if (Number(ms) > 0) pickedStart = Number(ms); }
// the vote's pick, read at most once a minute per Worker instance (a missing file: still undecided)
async function loadSeasonStart(store) {
    if (pickedStart || Date.now() - pickedAt < 60000) return pickedStart;
    pickedAt = Date.now();
    try { const j = await store.get('s1/start.json', { type: 'json' }); if (j && j.start) setSeasonStart(j.start); } catch { /* keep 12/18 */ }
    return pickedStart;
}
const startDecided = () => !!(pickedStart || Number(process.env.EVENT_START));
const SEASON = {
    id: 's1',
    get start() { return Number(process.env.EVENT_START) || pickedStart || Date.UTC(2026, 11, 18); },
    rounds: 7,
    roundDays: 3,
    seed: 'hanabi-2026',
    // modes whose two groups are never merged this season, whatever the count at the start (owner 2026-12-18: taiko
    // group A had 2 at the start, a third player signed up just after; it plays its own pool. Catch may join later)
    keepApart: ['taiko'],
};

const MODES = ['standard', 'taiko', 'catch', 'mania']; // .osr mode byte 0..3
const MAX_OSR_BYTES = 4 * 1024 * 1024;
const SCORE_V2 = 536870912;
const NF = 1;

// round r (1-based) runs roundDays days; null before the start and after the last
/* The owner's test round (owner's request 2026-12-10): the same rules on a
   pool of its own (drawn apart from the real one, so the owner learns no
   real map early), open now, one long round. Every event function takes it
   with ?test, for the owner only; its data lives under test/ and never
   touches season 1. Sign-up never closes, groups are never merged. */
const OWNER_OSU_ID = () => String(process.env.CHAT_OWNER_OSU_ID || '26696007');
const TEST_SEASON = {
    id: 'test',
    test: true,
    get start() { return Number(process.env.EVENT_TEST_START) || Date.UTC(2026, 11, 10); },
    rounds: 1,
    roundDays: 60,
};
/* 練習回合 (owner 2026-12-12): until the real event starts the test round is open to everyone, so players can try
   signing up and handing in and see how a play becomes an event score before it counts. Afterwards it is the
   owner's again. Its data stays under test/ (the owner's own test plays were cleared when it opened). */
function practiceOpen(now = Date.now()) { return now < SEASON.start; }
// which season a request is for: ?test -> the test / practice round: the owner always, a signed-in player while
// practice is open (anyone at all for reading, with read: true); null otherwise
function seasonFor(event, user, { read = false } = {}) {
    const q = (event && event.queryStringParameters) || {};
    if (q.test === undefined) return SEASON;
    if (user && String(user.id) === OWNER_OSU_ID()) return TEST_SEASON;
    return practiceOpen() && (user || read) ? TEST_SEASON : null;
}
const NO_TEST = () => (practiceOpen()
    ? { error: '請先用 osu! 帳號登入', error_en: 'Please sign in with your osu! account' }
    : { error: '練習回合已經結束了：正式活動開始了', error_en: 'The practice round is over: the real event has started' });

function roundAt(t, season = SEASON) {
    if (t < season.start) return null;
    const r = Math.floor((t - season.start) / (season.roundDays * 86400000)) + 1;
    return r <= season.rounds ? r : null;
}
// after the last round (submitting is over: /submit says so, /help no longer lists it)
function seasonOver(t, season = SEASON) { return t >= season.start + season.rounds * season.roundDays * 86400000; }
function roundWindow(r, season = SEASON) {
    const from = season.start + (r - 1) * season.roundDays * 86400000;
    return { from, to: from + season.roundDays * 86400000 - 1 };
}

/* The .osr header only (no LZMA: that is the costly part). Same fields as
   js/replay/formats.js parseOsr(). bytes: Uint8Array. */
function parseOsrHeader(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let p = 0;
    const need = (n) => { if (p + n > bytes.length) throw new Error('osr: too short'); };
    const u8 = () => { need(1); return bytes[p++]; };
    const u16 = () => { need(2); const v = view.getUint16(p, true); p += 2; return v; };
    const i32 = () => { need(4); const v = view.getInt32(p, true); p += 4; return v; };
    const i64 = () => { need(8); const v = view.getBigInt64(p, true); p += 8; return v; };
    const uleb = () => { let r = 0, s = 0, b; do { b = u8(); r |= (b & 0x7f) << s; s += 7; } while (b & 0x80 && s < 35); return r; };
    const str = () => {
        const flag = u8();
        if (flag === 0x00) return '';
        if (flag !== 0x0b) throw new Error('osr: bad string');
        const n = uleb();
        need(n);
        const s = new TextDecoder().decode(bytes.subarray(p, p + n));
        p += n;
        return s;
    };
    const r = {};
    r.mode = u8();
    r.version = i32();
    r.beatmapMd5 = str();
    r.player = str();
    r.replayMd5 = str();
    r.n300 = u16(); r.n100 = u16(); r.n50 = u16();
    r.nGeki = u16(); r.nKatu = u16(); r.nMiss = u16();
    r.score = i32();
    r.maxCombo = u16();
    r.perfect = u8() === 1;
    r.mods = i32() >>> 0;
    str(); // life bar
    r.playedAt = Number((i64() - 621355968000000000n) / 10000n);
    const len = i32();
    if (len <= 0 || p + len > bytes.length) throw new Error('osr: no replay data');
    r.lazer = r.version >= 30000000;
    if (!(r.mode >= 0 && r.mode <= 3) || !/^[0-9a-f]{32}$/.test(r.beatmapMd5) || !/^[0-9a-f]{32}$/.test(r.replayMd5)) throw new Error('osr: bad header');
    return r;
}

const MOD_BITS = { NF: 1, EZ: 2, TD: 4, HD: 8, HR: 16, SD: 32, DT: 64, RX: 128, HT: 256, NC: 512, FL: 1024, AT: 2048, SO: 4096, AP: 8192, PF: 16384, FI: 1048576, MR: 1073741824 };
function modNames(bits) {
    const out = [];
    for (const [k, b] of Object.entries(MOD_BITS)) if (bits & b) out.push(k);
    return out;
}

/* Does the replay's mods fit the slot? NF may be on or off (owner 2026-12-11; event-submit.js);
   ScoreV2 is required on stable (checked separately). NC counts as DT and PF as SD.
   Mania may add MR, FI, FL, HD and nothing else. FM: one of HD, HR, HDHR,
   FL, EZ, EZFL. Returns null when fine, else the reason shown to the player,
   { zh, en } (season 1 is in Chinese and English). */
const FM_OK = [['HD'], ['HR'], ['HD', 'HR'], ['FL'], ['EZ'], ['EZ', 'FL']];
const SLOT_MODS = { NM: [], HD: ['HD'], HR: ['HR'], DT: ['DT'] };
const NEVER = ['RX', 'AT', 'AP', 'SO', 'HT', 'TD'];
function modProblem(slot, mode, bits) {
    let core = modNames(bits).filter((m) => m !== 'NF' && m !== 'SD' && m !== 'PF');
    core = core.map((m) => (m === 'NC' ? 'DT' : m)).filter((m, i, a) => a.indexOf(m) === i);
    const bad = core.filter((m) => NEVER.includes(m));
    if (bad.length) return { zh: `不能開 ${bad.join('、')}`, en: `${bad.join(', ')} is not allowed` };
    const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
    const name = (a) => a.join('') || '不開 mod';
    const nameEn = (a) => a.join('') || 'no mod';
    if (mode === 3) {
        core = core.filter((m) => !['MR', 'FI', 'FL', 'HD'].includes(m));
        return core.length ? { zh: `Mania 不能開 ${core.join('、')}`, en: `${core.join(', ')} is not allowed in Mania` } : null;
    }
    // catch: HD may be added on an HR or DT map (owner 2026-12-11; no bonus for it, js/event/event-score.js)
    if (mode === 2 && (slot === 'HR' || slot === 'DT')) core = core.filter((m) => m !== 'HD');
    if (slot === 'FM') return FM_OK.some((x) => same(x, core)) ? null : { zh: `FM 要選 HD、HR、HDHR、FL、EZ、EZFL 其中一種（這局是 ${name(core)}）`, en: `FM needs one of HD, HR, HDHR, FL, EZ, EZFL (this play: ${nameEn(core)})` };
    const want = SLOT_MODS[slot];
    if (!want) return null; // TB and anything new: not limited here
    if (same(want, core)) return null;
    return want.length
        ? { zh: `${slot} 格要開 ${name(want)}（這局是 ${name(core)}）`, en: `${slot} needs ${nameEn(want)} (this play: ${nameEn(core)})` }
        : { zh: `${slot} 格不能開 mod（這局開了 ${name(core)}）`, en: `${slot} takes no mod (this play: ${nameEn(core)})` };
}

/* A group with fewer than 3 players is merged into the other one (owner's
   decision 2026-12-10). The two groups play different pools, so this is
   settled once, when round 1 opens, from who had signed up before then:
   the small group's players play the other group's pool all season and are
   ranked with it (counting only those in before the start: sign-up stays open through round 1, and later players follow the merge). If both groups are under 3, everyone goes to the bigger one
   (A on a tie). Before the start nothing is merged.
   roster: { <id>: { modes: { <mode>: { group, at } } } } (roster.json). */
const MIN_GROUP = 3;
function playGroup(mode, group, roster, now = Date.now(), season = SEASON) {
    if (now < season.start || season.test) return group;
    if ((season.keepApart || []).includes(mode)) return group;
    const n = { A: 0, B: 0 };
    for (const p of Object.values(roster || {})) {
        // a sign-up withdrawn after the start still counts (p.gone, event-register.js): the merge is settled at the start
        const m = (p.modes && p.modes[mode]) || (p.gone && p.gone[mode]);
        if (m && m.at < season.start && n[m.group] != null) n[m.group]++;
    }
    if (n.A < MIN_GROUP && n.B < MIN_GROUP) return n.A >= n.B ? 'A' : 'B';
    if (n.A < MIN_GROUP) return 'B';
    if (n.B < MIN_GROUP) return 'A';
    return group;
}

module.exports = { SEASON, TEST_SEASON, START_VOTE, setSeasonStart, loadSeasonStart, startDecided, OWNER_OSU_ID, seasonFor, practiceOpen, NO_TEST, MODES, MIN_GROUP, playGroup, MAX_OSR_BYTES, SCORE_V2, NF, roundAt, roundWindow, seasonOver, parseOsrHeader, modNames, modProblem };
