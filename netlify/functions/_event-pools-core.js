/* Map pools for the Discord server osu! event (伺服器活動).

   The event draws one map per slot (NM/HD/HR/DT/FM, mania RC×2/LN/HB/SV) for
   each of 7 rounds, per mode and rank group, from past tournament pools:
     - osu! wiki tournaments with a known rank range (EVENT_WIKI below, parsed
       with the World Cup crawler's own parser),
     - the site's community / wybin pools whose name gives a digit tier,
     - the official World Cups, only as a fallback (they are very hard).

   Rank groups (decided with the owner 2026-12-10):
     std / mania : A = 1–4 digit, B = 5–7 digit
     taiko / catch: A = 1–3 digit, B = 4–7 digit (most players there are 4-digit)
   Round 1 is 熱身輪 (Warm-up): Qualifiers, Round of 64/128, Swiss and group
   stages all land there.

   Storage: the osu-wc-mappools store, under its own `event:` keys, so no new
   KV namespace is needed. */
const crypto = require('crypto');
const { getOsuToken } = require('./_osu-auth');
const { getWcMappoolsStore, getCommunityMappoolsStore } = require('./_blobs-store');
const EXTRA_POOLS = require('./_event-extra-pools');
const { parseMappools, parseHeader, DATASET_KEY: WC_DATASET_KEY, BEATMAP_CACHE_KEY: WC_CACHE_KEY } = require('./_wc-mappools-core');

const STATE_KEY = 'event:state';
const POOLS_KEY = 'event:wiki-pools';
const CACHE_KEY = 'event:beatmaps';
const WIKI_BASE = 'https://raw.githubusercontent.com/ppy/osu-wiki/master/wiki/Tournaments';
const UA = 'osu-collection-hanabi/1.0 (+https://github.com/hanabirn/osu-collection-hanabi)';
const RESOLVE_CHUNK = 50;
// The free Workers plan allows 50 outside requests per call: stay well under it.
const MAX_PAGES_PER_RUN = 15;
const MAX_LOOKUPS_PER_RUN = 25;
const PARSE_VERSION = 1;

/* Tournaments found by scanning every osu! wiki tournament page (2026-12-10)
   for a mappool and a stated rank range. Mania 7K-only events are left out
   (the event is 4K). Add new ones here by hand. */
const EVENT_WIKI = [
    { folder: '4CWC/2021', mode: 'catch', lo: 1000, hi: 9999 },
    { folder: '4CWC/2022', mode: 'catch', lo: 1000, hi: 9999 },
    { folder: '4DPT/2024', mode: 'catch', lo: 1000, hi: 5000 },
    { folder: 'CFC/CFIC_2', mode: 'catch', lo: 1000, hi: 3000 },
    { folder: 'CFC/CFIC_3', mode: 'catch', lo: 900, hi: 2999 },
    { folder: 'o!cCC/1', mode: 'catch', lo: 1, hi: 1000 },
    { folder: '4DM/1', mode: 'mania', lo: 1000, hi: 9999 },
    { folder: '4DM/2', mode: 'mania', lo: 1000, hi: 9999 },
    { folder: '4DM/3', mode: 'mania', lo: 1000, hi: 9999 },
    { folder: '4DM/4', mode: 'mania', lo: 1000, hi: 9999 },
    { folder: '4DM/2023', mode: 'mania', lo: 1000, hi: 9999 },
    { folder: '4DM/2024', mode: 'mania', lo: 1000, hi: 9999 },
    { folder: 'MBS/1', mode: 'mania', lo: 10000, hi: 50000 },
    { folder: 'MBS/2', mode: 'mania', lo: 10000, hi: 40000 },
    { folder: 'TMC/1st', mode: 'mania', lo: 2000, hi: 20000 },
    { folder: '112/Summer_2019', mode: 'standard', lo: 1, hi: 15000 },
    { folder: '3WC/2021', mode: 'standard', lo: 100, hi: 999 },
    { folder: '3WC/2025', mode: 'standard', lo: 100, hi: 999 },
    { folder: '3WC/2026', mode: 'standard', lo: 100, hi: 999 },
    { folder: '4WC/2024', mode: 'standard', lo: 1000, hi: 9999 },
    { folder: '4WC/2025', mode: 'standard', lo: 1000, hi: 9999 },
    { folder: 'AESS/1', mode: 'standard', lo: 10000, hi: 40000 },
    { folder: 'CH/CHS_1', mode: 'standard', lo: 1, hi: 2500 },
    { folder: 'CH/CHT_1', mode: 'standard', lo: 1, hi: 1100 },
    { folder: 'Donut_Cup/1', mode: 'standard', lo: 1000, hi: 100000 },
    { folder: 'GST/1', mode: 'standard', lo: 1000, hi: 99999 },
    { folder: 'GST/2', mode: 'standard', lo: 1000, hi: 99999 },
    { folder: 'HOT/1', mode: 'standard', lo: 1000, hi: 10000 },
    { folder: 'IDC/2020', mode: 'standard', lo: 1, hi: 5000 },
    { folder: 'NT/NSST_2019', mode: 'standard', lo: 1, hi: 4999 },
    { folder: 'NT/NWT_2019', mode: 'standard', lo: 10000, hi: 35000 },
    { folder: 'UCUP/2022', mode: 'standard', lo: 5000, hi: 30000 },
    { folder: 'WGMRT/1', mode: 'standard', lo: 1000, hi: 50000 },
    { folder: 'o!ET/2021', mode: 'standard', lo: 1, hi: 2500 },
    { folder: '3TWC/1', mode: 'taiko', lo: 100, hi: 999 },
    { folder: '3TWC/2026', mode: 'taiko', lo: 100, hi: 999 },
    { folder: 'GTS/AGTS_2019', mode: 'taiko', lo: 500, hi: 3500 },
    { folder: 'GTS/AGTS_2020', mode: 'taiko', lo: 500, hi: 3500 },
    { folder: 'GTS/AGTS_2021', mode: 'taiko', lo: 1000, hi: 3500 },
    { folder: 'GTS/AGTS_2022', mode: 'taiko', lo: 500, hi: 1500 },
    { folder: 'GTS/IGTS_2019', mode: 'taiko', lo: 3500, hi: 10000 },
    { folder: 'GTS/IGTS_2020', mode: 'taiko', lo: 3500, hi: 10000 },
    { folder: 'GTS/IGTS_2021', mode: 'taiko', lo: 3500, hi: 10000 },
    { folder: 'GTS/IGTS_2022', mode: 'taiko', lo: 4500, hi: 11000 },
    { folder: 'GTS/RGTS_2021', mode: 'taiko', lo: 1000, hi: 4500 },
    { folder: 'GTS/RGTS_2022', mode: 'taiko', lo: 1500, hi: 4500 },
    { folder: 'TSC/2020', mode: 'taiko', lo: 1, hi: 192 },
    { folder: 'TSC/2020_Winter', mode: 'taiko', lo: 1, hi: 128 },
    { folder: 'Taiko_Frontier/BKTF_1', mode: 'taiko', lo: 500, hi: 1500 },
    { folder: 'oPHN/2022_taiko', mode: 'taiko', lo: 1000, hi: 10000 },
    { folder: 'oPHN/2024_taiko', mode: 'taiko', lo: 500, hi: 10000 },
];

const MODES = ['standard', 'taiko', 'catch', 'mania'];
const SLOTS = { standard: ['NM', 'HD', 'HR', 'DT', 'FM'], taiko: ['NM', 'HD', 'HR', 'DT', 'FM'], catch: ['NM', 'HD', 'HR', 'DT', 'FM'], mania: ['RC', 'LN', 'HB', 'SV'] };
// Rank that splits group A from group B, per mode.
const GROUP_BOUND = { standard: 10000, mania: 10000, taiko: 1000, catch: 1000 };
// Highest digit count that still belongs to group A.
const GROUP_A_DIGITS = { standard: 4, mania: 4, taiko: 3, catch: 3 };
const API_MODE = { osu: 'standard', taiko: 'taiko', fruits: 'catch', mania: 'mania' };

/* A tournament's rank range → group: where the middle of the range (on a log
   scale) falls, so 500–3500 taiko counts as 4-digit and 1–15000 std as A. */
function groupOfRange(mode, lo, hi) {
    return Math.sqrt(Math.max(1, lo) * hi) < GROUP_BOUND[mode] ? 'A' : 'B';
}

// "4 Digit …" in a community / wybin tournament name.
function groupOfName(mode, name) {
    const m = /\b([1-7])\s*-?\s*digit/i.exec(name || '');
    if (!m) return null;
    return Number(m[1]) <= GROUP_A_DIGITS[mode] ? 'A' : 'B';
}

// Round name → 1..7 (1 = 熱身輪 … 7 = 總決賽), or 0 when it doesn't fit.
function roundIndex(name) {
    const s = String(name || '').toLowerCase();
    if (/grand/.test(s)) return 7;
    if (/semi|demi/.test(s)) return 5;
    if (/quarter|quart/.test(s)) return 4;
    if (/final/.test(s)) return 6;
    if (/(round of|ro)\s*16|8[eè]mes|top\s*16/.test(s)) return 3;
    if (/(round of|ro)\s*(32|24)|16[eè]mes|top\s*32/.test(s)) return 2;
    if (/(round of|ro)\s*(64|128)|qualif|swiss|group|tryout/.test(s)) return 1;
    return 0;
}

// Bracket label → event slot, or null (tiebreakers and odd brackets are skipped).
function slotOf(label, mode) {
    const s = String(label || '').toLowerCase().trim();
    if (mode === 'mania') {
        if (/^(rc|rice)/.test(s)) return 'RC';
        if (/^(ln|long)/.test(s)) return 'LN';
        if (/^(hb|hybrid)/.test(s)) return 'HB';
        if (/^(sv|speed|slider)/.test(s)) return 'SV';
        return null;
    }
    if (/^(no ?mod|nm)/.test(s)) return 'NM';
    if (/^(hidden|hd)/.test(s)) return 'HD';
    if (/^(hard|hr)/.test(s)) return 'HR';
    if (/^(double|dt)/.test(s)) return 'DT';
    if (/^(free|fm|mixed)/.test(s)) return 'FM';
    return null;
}

function freshState() {
    return { parseVersion: PARSE_VERSION, pageHashes: {}, resolveQueue: [], lastRunAt: null, lastError: null };
}

function shrink(b) {
    const set = b.beatmapset || {};
    return {
        setId: b.beatmapset_id || set.id || null,
        mode: API_MODE[b.mode] || b.mode || null,
        artist: set.artist || '',
        title: set.title || '',
        creator: set.creator || '',
        version: b.version || '',
        stars: typeof b.difficulty_rating === 'number' ? b.difficulty_rating : null,
        cs: typeof b.cs === 'number' ? b.cs : null,
        length: typeof b.total_length === 'number' ? b.total_length : null,
        status: b.status || '',
    };
}

/* Fetch changed wiki pages, then look up star ratings for maps not seen yet.
   Safe to call often: unchanged pages are skipped by hash. */
async function runEventCrawl(budgetMs) {
    const start = Date.now();
    const store = getWcMappoolsStore();
    const state = (await store.get(STATE_KEY, { type: 'json' })) || freshState();
    if (state.parseVersion !== PARSE_VERSION) Object.assign(state, freshState());
    let pools = (await store.get(POOLS_KEY, { type: 'json' })) || [];
    const cache = (await store.get(CACHE_KEY, { type: 'json' })) || {};
    const queued = new Set(state.resolveQueue);
    let parsed = 0;
    let resolved = 0;
    let error = null;

    try {
        const stale = Date.now() - (state.lastSweepAt || 0) > 7 * 86400000;
        if (stale) state.swept = {};
        state.swept ||= {};
        const todo = EVENT_WIKI.filter((t) => !state.swept[t.folder]).slice(0, MAX_PAGES_PER_RUN);
        for (let i = 0; i < todo.length && Date.now() - start < budgetMs * 0.5; i += 8) {
            const chunk = todo.slice(i, i + 8);
            const pages = await Promise.all(chunk.map(async (t) => {
                try {
                    const res = await fetch(`${WIKI_BASE}/${t.folder}/en.md`, { headers: { 'User-Agent': UA } });
                    return res.ok ? { t, md: await res.text() } : { t };
                } catch (e) {
                    return { t };
                }
            }));
            for (const { t, md } of pages) {
                state.swept[t.folder] = true;
                if (!md) continue;
                const hash = crypto.createHash('sha1').update(md).digest('hex');
                if (state.pageHashes[t.folder] === hash) continue;
                state.pageHashes[t.folder] = hash;
                const rounds = parseMappools(md);
                pools = pools.filter((p) => p.folder !== t.folder);
                if (!rounds.length) continue;
                pools.push({ folder: t.folder, mode: t.mode, lo: t.lo, hi: t.hi, label: parseHeader(md).label || t.folder, rounds });
                parsed++;
                for (const r of rounds) for (const b of r.brackets) for (const m of b.maps) {
                    if (!cache[m.beatmapId] && !queued.has(m.beatmapId)) { state.resolveQueue.push(m.beatmapId); queued.add(m.beatmapId); }
                }
            }
        }
        if (stale) state.lastSweepAt = Date.now();

        if (state.resolveQueue.length) {
            const token = await getOsuToken();
            let lookups = 0;
            while (state.resolveQueue.length && Date.now() - start < budgetMs && lookups++ < MAX_LOOKUPS_PER_RUN) {
                const batch = state.resolveQueue.slice(0, RESOLVE_CHUNK);
                const res = await fetch(`https://osu.ppy.sh/api/v2/beatmaps?${batch.map((id) => `ids[]=${id}`).join('&')}`, {
                    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
                });
                if (!res.ok) throw new Error(`beatmaps lookup failed: ${res.status}`);
                const got = (await res.json()).beatmaps || [];
                const ids = new Set(got.map((b) => b.id));
                for (const b of got) cache[b.id] = shrink(b);
                for (const id of batch) if (!ids.has(id)) cache[id] = { unresolvable: true };
                state.resolveQueue = state.resolveQueue.slice(batch.length);
                resolved += batch.length;
            }
        }
    } catch (err) {
        error = err.message;
    }

    state.lastRunAt = Date.now();
    state.lastError = error;
    await store.setJSON(STATE_KEY, state);
    await store.setJSON(POOLS_KEY, pools);
    await store.setJSON(CACHE_KEY, cache);
    return { parsed, resolved, queueLeft: state.resolveQueue.length, tournaments: pools.length, error };
}

/* Every drawable map, as buckets[mode][group][round][slot] = [{ id, setId, stars, src, wc }].
   A map is listed once per bucket (the same map in two tournaments counts once). */
async function buildBuckets() {
    const wcStore = getWcMappoolsStore();
    const [wikiPools, eventCache, wcPools, wcCache] = await Promise.all([
        wcStore.get(POOLS_KEY, { type: 'json' }).then((v) => v || []),
        wcStore.get(CACHE_KEY, { type: 'json' }).then((v) => v || {}),
        wcStore.get(WC_DATASET_KEY, { type: 'json' }).then((v) => v || []),
        wcStore.get(WC_CACHE_KEY, { type: 'json' }).then((v) => v || {}),
    ]);
    const buckets = {};
    const seen = new Set();
    const tournaments = {};
    const add = (mode, group, round, slot, m, src, wc) => {
        const key = `${mode}|${group}|${round}|${slot}|${m.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        ((((buckets[mode] ||= {})[group] ||= {})[round] ||= {})[slot] ||= []).push({ ...m, src, wc });
        if (!wc) ((tournaments[mode] ||= {})[group] ||= new Set()).add(src);
    };
    const walk = (rounds, mode, group, src, wc, info) => {
        for (const r of rounds || []) {
            const round = roundIndex(r.name);
            if (!round) continue;
            for (const b of r.brackets || []) {
                for (const mp of b.maps || []) {
                    const c = info(mp) || {};
                    if (c.unresolvable) continue;
                    const raw = c.mode || mp.mode || mode;
                    const mmode = API_MODE[raw] || raw;
                    if (mmode !== mode) continue;
                    if (mode === 'mania' && c.cs != null && c.cs !== 4) continue; // 4K only
                    const slot = slotOf(b.label, mode);
                    if (!slot) continue;
                    add(mode, group, round, slot, {
                        id: mp.beatmapId, setId: c.setId || mp.setId || null, stars: c.stars ?? mp.stars ?? null,
                        artist: c.artist || mp.artist || '', title: c.title || mp.title || '', version: c.version || mp.version || '',
                    }, src, wc);
                }
            }
        }
    };

    for (const p of wikiPools) walk(p.rounds, p.mode, groupOfRange(p.mode, p.lo, p.hi), p.label, false, (mp) => eventCache[mp.beatmapId]);
    // pools read by hand from organisers' sheets (stars stored with them)
    for (const p of EXTRA_POOLS) walk(p.rounds, p.mode, groupOfRange(p.mode, p.lo, p.hi), p.label, false, (mp) => mp);

    // Community / wybin pools: only those whose name gives a digit tier.
    const cStore = getCommunityMappoolsStore();
    const index = (await cStore.get('index', { type: 'json' })) || [];
    const cCache = (await cStore.get('beatmaps:cache', { type: 'json' })) || {};
    const picked = index.filter((e) => MODES.includes(e.mode) && groupOfName(e.mode, e.tournamentName));
    const docs = await Promise.all(picked.map((e) => cStore.get(`pool:${e.id}`, { type: 'json' }).catch(() => null)));
    picked.forEach((e, i) => {
        const doc = docs[i];
        if (doc) walk(doc.rounds, e.mode, groupOfName(e.mode, e.tournamentName), e.tournamentName, false, (mp) => cCache[mp.beatmapId] || mp);
    });

    // Official World Cups (2018+), group A fallback only.
    const WC_MODE = { OWC: 'standard', TWC: 'taiko', CWC: 'catch', MWC: 'mania' };
    for (const p of wcPools) {
        if (p.year < 2018 || (p.key === 'MWC' && p.variant !== '4K')) continue;
        walk(p.rounds, WC_MODE[p.key], 'A', p.label, true, (mp) => wcCache[mp.beatmapId]);
    }
    return { buckets, tournaments };
}

function quantiles(xs) {
    const v = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
    if (!v.length) return null;
    const q = (p) => Math.round(v[Math.min(v.length - 1, Math.floor(p * (v.length - 1) + 0.5))] * 100) / 100;
    return [q(0), q(0.25), q(0.5), q(0.75), q(1)];
}

// Counts and star spread per slot: what the owner reviews before setting star caps.
async function buildSummary() {
    const { buckets, tournaments } = await buildBuckets();
    const out = {};
    for (const mode of MODES) {
        for (const group of ['A', 'B']) {
            const g = { tournaments: [...((tournaments[mode] || {})[group] || [])].sort(), rounds: {} };
            for (let r = 1; r <= 7; r++) {
                const row = {};
                for (const slot of SLOTS[mode]) {
                    const list = (((buckets[mode] || {})[group] || {})[r] || {})[slot] || [];
                    const own = list.filter((m) => !m.wc);
                    const wc = list.filter((m) => m.wc);
                    row[slot] = { own: own.length, wc: wc.length, stars: quantiles(own.map((m) => m.stars)), wcStars: quantiles(wc.map((m) => m.stars)), noStars: own.filter((m) => m.stars == null).length };
                }
                g.rounds[r] = row;
            }
            (out[mode] ||= {})[group] = g;
        }
    }
    return out;
}

/* ---------- drawing a round ---------- */

/* NM centre star rating of the warm-up round and of the grand final, per mode
   and group (approved by the owner 2026-12-10); rounds in between step evenly.
   Mania centres are for RC. Each slot draws from centre ± STAR_WINDOW. */
const STAR_CENTRES = {
    standard: { A: [5.6, 7.0], B: [4.6, 5.9] },
    taiko: { A: [5.4, 6.8], B: [4.0, 5.4] },
    catch: { A: [5.0, 6.8], B: [4.0, 5.6] },
    mania: { A: [3.6, 5.4], B: [2.6, 4.0] },
};
const STAR_WINDOW = 0.5;
const MIN_CHOICES = 3;

// The maps of one round, in play order. Warm-up has no FM (pools rarely have one): two NM instead.
function roundSlots(mode, round) {
    if (mode === 'mania') return ['RC', 'RC', 'LN', 'HB', 'SV'];
    return round === 1 ? ['NM', 'NM', 'HD', 'HR', 'DT'] : ['NM', 'HD', 'HR', 'DT', 'FM'];
}

function centreOf(mode, group, round) {
    const [a, b] = STAR_CENTRES[mode][group];
    return a + ((b - a) * (round - 1)) / 6;
}

function median(xs) {
    const v = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
}

/* How far a slot's listed (no-mod) stars sit from NM / RC in the same mode
   and group, e.g. DT maps list ~1.6★ lower because the speed-up isn't in the
   number. Measured from that group's own maps, falling back to group A's. */
function slotOffsets(buckets, mode) {
    const base = mode === 'mania' ? 'RC' : 'NM';
    const out = {};
    for (const group of ['A', 'B']) {
        out[group] = {};
        const all = (slot, g) => Object.values((buckets[mode] || {})[g] || {}).flatMap((r) => (r[slot] || []).filter((m) => !m.wc).map((m) => m.stars));
        for (const slot of SLOTS[mode]) {
            let d = null;
            for (const g of [group, 'A']) {
                const ms = median(all(slot, g));
                const mb = median(all(base, g));
                if (ms != null && mb != null && all(slot, g).length >= 5) { d = ms - mb; break; }
            }
            out[group][slot] = slot === base ? 0 : Math.round((d || 0) * 100) / 100;
        }
    }
    return out;
}

// Small seeded random (mulberry32 on a string hash) so a draw can be replayed from its seed.
function rng(seed) {
    let h = 1779033703 ^ String(seed).length;
    for (const ch of String(seed)) { h = Math.imul(h ^ ch.charCodeAt(0), 3432918353); h = (h << 13) | (h >>> 19); }
    let a = h >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/* Candidates for one slot, widening until there are MIN_CHOICES inside the
   star window (owner 2026-12-19: a round takes its own round's maps — Round of 32 for 32 強 and so on — and
   when that isn't enough it only borrows from EARLIER, easier rounds, never later ones):
   this round of the same group → each earlier round of it → if still short, the maps of those rounds whose
   stars are nearest the window (a slot's own rounds beat the star window) → the other group (this round, then
   earlier) → the World Cups (this round, then earlier) → only then later rounds, so a slot is never empty.
   Returns { maps, from }. */
function candidatesFor(buckets, mode, group, round, slot, lo, hi, used) {
    const inWin = (m) => typeof m.stars === 'number' && m.stars >= lo && m.stars <= hi && !used.has(m.id);
    const get = (g, r) => ((((buckets[mode] || {})[g] || {})[r] || {})[slot] || []);
    const other = group === 'A' ? 'B' : 'A';
    const steps = [
        { from: 'round', list: () => get(group, round).filter((m) => !m.wc) },
    ];
    for (let r = round - 1; r >= 1; r--) steps.push({ from: 'earlier', list: () => get(group, r).filter((m) => !m.wc) });
    const mid = (lo + hi) / 2;
    steps.push({ from: 'nearest', any: true, list: () => {
        const own = [];
        for (let r = round; r >= 1; r--) own.push(...get(group, r).filter((m) => !m.wc && typeof m.stars === 'number' && !used.has(m.id)));
        return own.sort((a, b) => Math.abs(a.stars - mid) - Math.abs(b.stars - mid));
    } });
    for (let r = round; r >= 1; r--) steps.push({ from: 'other-group', list: () => get(other, r).filter((m) => !m.wc) });
    for (let r = round; r >= 1; r--) steps.push({ from: 'world-cup', list: () => [...get(group, r), ...get(other, r)].filter((m) => m.wc) });
    for (let r = round + 1; r <= 7; r++) steps.push({ from: 'later', list: () => [...get(group, r), ...get(other, r)] });
    const seen = new Set();
    const maps = [];
    let from = 'round';
    for (const st of steps) {
        for (const m of st.list()) {
            if (maps.length >= MIN_CHOICES && st.any) break;
            if ((st.any || inWin(m)) && !seen.has(m.id)) { seen.add(m.id); maps.push(m); }
        }
        from = st.from;
        if (maps.length >= MIN_CHOICES) break;
    }
    return { maps, from };
}

/* Draw all 7 rounds for one mode and group. Maps are never repeated across
   rounds. Each pick reports where it came from and how many maps it was
   drawn among, for the owner's review page. */
function drawEvent(buckets, mode, group, seed, keep = null) {
    const offsets = slotOffsets(buckets, mode)[group];
    const rand = rng(`${seed}|${mode}|${group}`);
    const used = new Set();
    const rounds = [];
    // keep: rounds already played stay as they are ({ <round>: [map, …] }); their maps count as used
    for (const maps of Object.values(keep || {})) for (const m of maps) if (m) used.add(m.id);
    for (let round = 1; round <= 7; round++) {
        const centre = centreOf(mode, group, round);
        if (keep && keep[round]) { rounds.push({ round, centre: Math.round(centre * 100) / 100, kept: true, picks: keep[round].map((m, i) => ({ slot: roundSlots(mode, round)[i], map: m, from: 'kept', choices: 1 })) }); continue; }
        const picks = roundSlots(mode, round).map((slot) => {
            const c = centre + offsets[slot];
            let lo; let hi; let maps = []; let from = 'none';
            // Nothing at all inside ± STAR_WINDOW anywhere: widen a little at a time (at most ± 1.5★).
            for (let w = STAR_WINDOW; w <= 1.5 && !maps.length; w += 0.25) {
                lo = Math.round((c - w) * 100) / 100;
                hi = Math.round((c + w) * 100) / 100;
                ({ maps, from } = candidatesFor(buckets, mode, group, round, slot, lo, hi, used));
            }
            if (!maps.length) return { slot, window: [lo, hi], map: null, from: 'none', choices: 0 };
            const m = maps[Math.floor(rand() * maps.length)];
            used.add(m.id);
            return { slot, window: [lo, hi], map: m, from, choices: maps.length };
        });
        rounds.push({ round, centre: Math.round(centre * 100) / 100, picks });
    }
    return { mode, group, offsets, rounds };
}

module.exports = { runEventCrawl, buildBuckets, buildSummary, drawEvent, roundSlots, centreOf, STAR_CENTRES, roundIndex, slotOf, groupOfRange, groupOfName, EVENT_WIKI, STATE_KEY };
