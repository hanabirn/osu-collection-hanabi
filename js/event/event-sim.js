/* ===== 🎬 模擬比賽過程 (owner 2026-12-12) =====
   The owner watches the whole of Season 1 play out on the event page: sign-up, each round opening,
   the round being scored, the leaderboard filling up, the end. Everything here is made up and stays in
   this browser tab: the clock is a slider, the pool is assets/event-sim/pool.json (separate draws, no map
   of the real pool), the players and their scores come from a fixed random seed. Nothing is sent to the
   server; signing up and handing in are refused. js/event/event-page.js asks window.eventSim.answer()
   instead of the server while the simulation is on. */
(function () {
    const START = Date.UTC(2026, 11, 18), ROUNDS = 7, DAYS = 3, DAY = 86400000;
    const MODES = ['standard', 'taiko', 'catch', 'mania'];
    const roundStart = (r) => START + (r - 1) * DAYS * DAY;
    const roundEnd = (r) => roundStart(r + 1) - 1;
    const SCORED_AFTER = 40 * 60000; // the hourly scoring job has run this long after a round closes
    const END = roundEnd(ROUNDS);

    // a small seeded random number generator, so every visit shows the same made-up season
    function rng(seed) {
        let h = 2166136261;
        for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
        return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    const NAMES = ['Aozora', 'Hoshimi', 'Kumo_chan', 'Ren4k', 'Sakura_Mochi', 'Tsukiyo', 'Yuzu', 'Mikan', 'Nekomata', 'Hikari',
        'Akane', 'Shirokuma', 'Kitsune77', 'Momiji', 'Sora_Kaze', 'Raiu', 'Fuyuki', 'Natsume', 'Kaede', 'Hotaru',
        'Ginga', 'Usagi', 'Haruka', 'Minato', 'Kirin', 'Amagumo', 'Tanuki', 'Suzume', 'Kohaku', 'Ruri',
        'Midori', 'Asahi', 'Yoru', 'Kagami', 'Shion', 'Tsubame', 'Nagi', 'Ibuki', 'Sango', 'Kurage'];
    const CCS = ['TW', 'TW', 'TW', 'JP', 'KR', 'US', 'DE', 'FR', 'BR', 'PH', 'ID', 'MY', 'TH', 'VN', 'CA', 'AU', 'PL', 'HK', 'SG', 'GB'];
    const MULT = { NM: 1, HD: 1.06, HR: 1.1, DT: 1.2, FM: 1.1, RC: 1, LN: 1, HB: 1, SV: 1 };

    // made-up players: 1–3 modes each, A or B by a made-up rank, a skill that decides their scores
    const players = NAMES.map((name, i) => {
        const r = rng('player|' + i);
        const modes = {};
        const n = 1 + Math.floor(r() * 3);
        const order = MODES.slice().sort(() => r() - 0.5);
        for (const m of order.slice(0, n)) {
            const groupA = r() < 0.55;
            const small = m === 'taiko' || m === 'catch';
            const rank = groupA ? Math.round((small ? 40 : 300) + r() * (small ? 950 : 9500)) : Math.round((small ? 1000 : 10000) + r() * (small ? 60000 : 400000));
            modes[m] = { group: groupA ? 'A' : 'B', rank, at: START - Math.round((2 + r() * 8) * DAY) };
        }
        return { id: String(990000001 + i), username: name, cc: CCS[Math.floor(r() * CCS.length)], modes, skill: 0.5 + r() * 0.45, keen: i % 8 === 3 ? 1.01 : 0.55 + r() * 0.45 }; // every 8th plays every map: the full-attendance list has someone
    });
    let owner = null; // the signed-in owner joins every mode in group A

    let pool = null;
    async function ready() {
        if (!pool) pool = await (await fetch('assets/event-sim/pool.json')).json();
        return pool;
    }
    const picksOf = (mode, group) => (pool.rounds[mode] && pool.rounds[mode][group]) || [];
    const everyone = () => (owner ? [...players, owner] : players);

    // one player's play of one map: when, and how well (null: did not play it)
    function play(p, mode, round, k, slot) {
        const r = rng(`${p.id}|${mode}|${round}|${k}`);
        if (r() > p.keen) return null;
        const at = roundStart(round) + Math.round((0.05 + r() * 0.9) * DAYS * DAY);
        const acc = Math.min(100, 88 + p.skill * 10 + (r() - 0.5) * 4);
        const fc = r() < p.skill * 0.6;
        const mods = slot === 'FM' ? (r() < 0.5 ? ['HD'] : ['HR']) : ['NM', 'RC', 'LN', 'HB', 'SV'].includes(slot) ? [] : [slot];
        const mult = slot === 'FM' ? (mods[0] === 'HD' ? 1.06 : 1.1) : MULT[slot] || 1;
        const score = Math.round((fc ? 1 : 0.45 + r() * 0.45) * 700000 * Math.pow(acc / 100, 5) * (0.9 + p.skill * 0.25) + 300000 * Math.pow(acc / 100, 8)) * mult;
        return { at, score: Math.round(score), accuracy: Math.round(acc * 100) / 100, maxCombo: Math.round(300 + r() * 900), mods, client: r() < 0.7 ? 'stable' : 'lazer', fc };
    }
    const roundAt = (t) => { if (t < START) return null; const r = Math.floor((t - START) / (DAYS * DAY)) + 1; return r <= ROUNDS ? r : null; };
    const scoredRounds = (t) => { let c = 0; for (let r = 1; r <= ROUNDS; r++) if (t > roundEnd(r) + SCORED_AFTER) c = r; return c; };
    // a group with under 3 players at the start plays in the other one (like the real event)
    function mergedInto(mode, t) {
        const n = { A: 0, B: 0 };
        for (const p of everyone()) if (p.modes[mode]) n[p.modes[mode].group]++;
        const out = { A: 'A', B: 'B' };
        if (t >= START) { if (n.A < 3) out.A = 'B'; else if (n.B < 3) out.B = 'A'; }
        return out;
    }

    function results(mode, group, t) {
        const open = roundAt(t);
        const opened = t < START ? 0 : open || ROUNDS;
        const closed = scoredRounds(t);
        const merged = mergedInto(mode, t);
        const picks = picksOf(mode, group);
        const rows = [];
        for (const p of everyone()) {
            const reg = p.modes[mode];
            if (!reg || merged[reg.group] !== group) continue;
            const rounds = [];
            for (let r = 1; r <= closed; r++) {
                const maps = (picks[r - 1] || []).map((pk, k) => { const x = play(p, mode, r, k, pk.slot); return x ? { score: x.score, accuracy: x.accuracy, maxCombo: x.maxCombo, mods: x.mods, client: x.client } : null; });
                rounds.push({ maps, sum: maps.reduce((a, m) => a + (m ? m.score : 0), 0), played: maps.filter(Boolean).length });
            }
            rows.push({ id: p.id, username: p.username, cc: p.cc, rank: reg.rank, rounds, total: rounds.reduce((a, r) => a + r.sum, 0) });
        }
        rows.sort((a, b) => b.total - a.total);
        return { season: 'sim', sim: true, test: false, start: START, rounds: ROUNDS, roundDays: DAYS, now: open, mergedInto: merged, pool: picks.slice(0, opened), closed, scoredAt: closed ? t : null, standings: rows };
    }
    function roster(t) {
        const out = {};
        for (const p of everyone()) {
            const modes = {};
            for (const [m, reg] of Object.entries(p.modes)) if (reg.at <= t) modes[m] = reg;
            if (Object.keys(modes).length) out[p.id] = { username: p.username, cc: p.cc, modes };
        }
        return out;
    }
    function mine(t) {
        if (!owner) return null;
        const subs = [];
        for (const mode of MODES) {
            const picks = picksOf(mode, 'A');
            for (let r = 1; r <= ROUNDS; r++) (picks[r - 1] || []).forEach((pk, k) => {
                const x = play(owner, mode, r, k, pk.slot);
                if (!x || x.at > t) return;
                subs.push({ replayMd5: `sim-${mode}-${r}-${k}`, beatmapMd5: '', beatmapId: pk.id, mode, group: 'A', round: r, slot: pk.slot, mods: x.mods, client: x.client,
                    gameScore: Math.round(x.score * 0.95), playedAt: x.at, submittedAt: x.at + 60000,
                    // the hourly job scores a hand-in within the hour
                    eventScore: t > x.at + 3600000 ? x.score : undefined });
            });
        }
        return { id: owner.id, username: owner.username, cc: owner.cc, modes: owner.modes, alts: owner.alts || {}, subs };
    }

    const refused = (zh) => Object.assign(new Error(zh ? '模擬模式不會真的報名或交成績（都是假的資料）' : 'The simulation does not sign up or hand in anything (it is all made up)'), { status: 400 });
    window.eventSim = {
        START, ROUNDS, DAYS, END, roundStart, roundEnd, SCORED_AFTER, ready,
        setOwner(u) { owner = u ? { id: String(u.id), get username() { return typeof u.username === 'function' ? u.username() : u.username || 'owner'; }, cc: 'TW', modes: Object.fromEntries(MODES.map((m) => [m, { group: 'A', rank: 5000, at: START - 5 * DAY }])), skill: 0.7, keen: 0.85 } : null; },
        // what the server would answer at time t
        async answer(path, opts, t, zh) {
            await ready();
            const [name, query = ''] = path.split('?');
            const q = new URLSearchParams(query);
            // 私服帳號 binding, made up (nothing is sent): any name verifies, so the owner can see each step
            const alt = name === 'event-register' && opts && opts.method === 'POST' && (() => { try { return JSON.parse(opts.body).alt; } catch { return null; } })();
            if (alt) {
                owner.alts = owner.alts || {};
                if (alt.action === 'code') return { code: 'hanabi-1a2b3c4d' };
                if (alt.action === 'remove') delete owner.alts[alt.server];
                if (alt.action === 'verify') owner.alts[alt.server] = { id: '1', name: String(alt.name || '').trim() || 'Player', at: t };
                return { ok: true, alts: { ...owner.alts } };
            }
            if (opts && opts.method && opts.method !== 'GET') throw refused(zh);
            if (name === 'event-results') return results(MODES.includes(q.get('mode')) ? q.get('mode') : 'standard', q.get('group') === 'B' ? 'B' : 'A', t);
            if (name === 'event-register' && q.has('ranks')) return { ranks: Object.fromEntries(MODES.map((m) => [m, { rank: 5000, group: 'A' }])) };
            if (name === 'event-register') return { season: 'sim', start: START, roster: roster(t) };
            if (name === 'event-submit' && q.has('me')) return { season: 'sim', round: roundAt(t), me: mine(t) };
            throw refused(zh);
        },
    };
})();
