/* The Discord bot on osu! private servers (owner 2026-12-11): Akatsuki and Mamestagram.
   Each server's answers are turned into the shape osu! API v2 gives (user, score), so the bot's
   embeds, pp maths (_score-calc.js) and buttons work unchanged. Read-only public APIs, no key.

     type: 'vanilla' | 'relax' | 'autopilot'
       Akatsuki     ?rx=0 / 1 / 2 with mode 0–3; user stats[0 | 1 | 2]
       Mamestagram  bancho.py modes: vanilla 0–3, Relax 4–6 (osu!, taiko, catch), Autopilot 8 (osu! only)

   A score's id is "<server key>:<id>" (ak:123, ms:456) so a button or a render job knows where it lives. */

const UA = { 'User-Agent': 'Hanabi (osu! community site)', Accept: 'application/json' };
const MODE_INT = { osu: 0, taiko: 1, fruits: 2, mania: 3 };
const MODE_KEY = ['std', 'taiko', 'ctb', 'mania'];
const TYPES = ['vanilla', 'relax', 'autopilot'];

async function getJSON(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
        const res = await fetch(url, { headers: UA, signal: ctl.signal });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
        return await res.json();
    } finally { clearTimeout(timer); }
}

// stable's mod bits -> acronyms (NC without DT, PF without SD; key-count mods left out)
const BITS = [['NF', 1], ['EZ', 2], ['TD', 4], ['HD', 8], ['HR', 16], ['SD', 32], ['DT', 64], ['RX', 128], ['HT', 256], ['NC', 512], ['FL', 1024], ['AT', 2048],
    ['SO', 4096], ['AP', 8192], ['PF', 16384], ['FI', 1048576], ['MR', 1073741824], ['V2', 536870912]];
function modAcronyms(bits) {
    const n = Number(bits) || 0;
    const out = BITS.filter(([, b]) => (n & b) !== 0).map(([a]) => a);
    const drop = new Set();
    if (out.includes('NC')) drop.add('DT');
    if (out.includes('PF')) drop.add('SD');
    return out.filter((a) => !drop.has(a));
}
// the grade as osu! API v2 writes it
const grade = (g) => ({ SSH: 'XH', SS: 'X' }[String(g || '').toUpperCase()] || String(g || 'F').toUpperCase());
const iso = (t) => (t && !/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? `${t}Z` : t); // Mamestagram writes UTC without the Z

// "Artist - Title [Version]" (Akatsuki gives only this) -> its parts
function splitSongName(s) {
    const m = String(s || '').match(/^(.*?) - (.*) \[([^\]]*)\]$/);
    return m ? { artist: m[1], title: m[2], version: m[3] } : { artist: '', title: String(s || ''), version: '' };
}
const covers = (setId) => (setId ? {
    list: `https://assets.ppy.sh/beatmaps/${setId}/covers/list.jpg`,
    'list@2x': `https://assets.ppy.sh/beatmaps/${setId}/covers/list@2x.jpg`,
    card: `https://assets.ppy.sh/beatmaps/${setId}/covers/card.jpg`,
} : {});
const STATUS = { '-2': 'graveyard', '-1': 'wip', 0: 'pending', 1: 'ranked', 2: 'ranked', 3: 'approved', 4: 'qualified', 5: 'loved' };

const SERVERS = {
    akatsuki: {
        key: 'ak',
        label: 'Akatsuki',
        site: 'https://akatsuki.gg',
        profileUrl: (id, mode, type) => `https://akatsuki.gg/u/${id}?mode=${MODE_INT[mode] ?? 0}&rx=${TYPES.indexOf(type)}`,
        avatar: (id) => `https://a.akatsuki.gg/${id}`,
        modes: () => ['osu', 'taiko', 'fruits', 'mania'], // all three types, though Relax mania and Autopilot outside osu! are empty
        async user(name, mode = 'osu', type = 'vanilla') {
            const by = /^\d+$/.test(String(name)) ? `id=${name}` : `name=${encodeURIComponent(name)}`;
            const j = await getJSON(`https://akatsuki.gg/api/v1/users/full?${by}`);
            if (!j || j.code !== 200 || !j.id) return null;
            const s = ((j.stats || [])[TYPES.indexOf(type)] || {})[MODE_KEY[MODE_INT[mode] ?? 0]] || {};
            const g = s.grades || {};
            return {
                id: j.id, username: j.username, country_code: String(j.country || '').toUpperCase(), avatar_url: this.avatar(j.id),
                statistics: {
                    pp: s.pp, global_rank: s.global_leaderboard_rank || null, country_rank: s.country_leaderboard_rank || null,
                    hit_accuracy: s.accuracy, play_count: s.playcount, maximum_combo: s.max_combo, play_time: s.playtime,
                    level: s.level != null ? { current: Math.floor(s.level) } : null,
                    grade_counts: { ss: g.x_count || 0, ssh: g.xh_count || 0, s: g.s_count || 0, sh: g.sh_count || 0, a: g.a_count || 0 },
                },
            };
        },
        async scores(userId, kind, mode = 'osu', type = 'vanilla', limit = 50) {
            const rx = TYPES.indexOf(type);
            const j = await getJSON(`https://akatsuki.gg/api/v1/users/scores/${kind === 'best' ? 'best' : 'recent'}?id=${userId}&mode=${MODE_INT[mode] ?? 0}&rx=${rx}&l=${Math.min(100, limit)}`);
            return ((j && j.scores) || []).map((x) => {
                const b = x.beatmap || {};
                const name = splitSongName(b.song_name);
                const m = ['osu', 'taiko', 'fruits', 'mania'][x.play_mode] || mode;
                return {
                    id: `ak:${x.id}`, server: 'akatsuki', type, mode: m, mode_int: MODE_INT[m],
                    score: x.score, total_score: x.score, pp: x.pp, accuracy: (Number(x.accuracy) || 0) / 100,
                    max_combo: x.max_combo, perfect: !!x.full_combo, rank: grade(x.rank),
                    passed: Number(x.completed) >= 2, // Ripple: 0/1 failed or quit, 2 passed, 3 personal best
                    mods: modAcronyms(x.mods), modsBits: Number(x.mods) || 0,
                    statistics: { count_geki: x.count_geki, count_300: x.count_300, count_katu: x.count_katu, count_100: x.count_100, count_50: x.count_50, count_miss: x.count_miss },
                    ended_at: iso(x.time), created_at: iso(x.time), has_replay: Number(x.completed) >= 2, // a failed play keeps no replay
                    beatmap: {
                        id: b.beatmap_id, checksum: b.beatmap_md5 || x.beatmap_md5, version: name.version,
                        difficulty_rating: b.difficulty2 ? b.difficulty2[MODE_KEY[MODE_INT[m]]] || b.difficulty : b.difficulty,
                        total_length: b.hit_length, max_combo: b.max_combo, ar: b.ar, accuracy: b.od, status: STATUS[b.ranked] || '',
                        url: b.beatmap_id ? `https://osu.ppy.sh/b/${b.beatmap_id}` : undefined, beatmapset_id: b.beatmapset_id,
                    },
                    beatmapset: { id: b.beatmapset_id, artist: name.artist, title: name.title, covers: covers(b.beatmapset_id), status: STATUS[b.ranked] || '' },
                };
            });
        },
        replayUrl: (id) => `https://akatsuki.gg/web/replays/${id}`,
    },
    mamestagram: {
        key: 'ms',
        label: 'Mamestagram',
        site: 'https://web.mamesosu.net',
        profileUrl: (id, mode) => `https://web.mamesosu.net/profile/${id}/${['osu', 'taiko', 'catch', 'mania'][MODE_INT[mode] ?? 0]}`,
        avatar: (id) => `https://a.mamesosu.net/${id}`,
        // bancho.py's mode numbers; null: that type doesn't exist for the mode
        modeNo(mode, type) {
            const m = MODE_INT[mode] ?? 0;
            if (type === 'relax') return m === 3 ? null : m + 4;
            if (type === 'autopilot') return m === 0 ? 8 : null;
            return m;
        },
        async user(name, mode = 'osu', type = 'vanilla') {
            const by = /^\d+$/.test(String(name)) ? `id=${name}` : `name=${encodeURIComponent(name)}`;
            const j = await getJSON(`https://api.mamesosu.net/v1/get_player_info?scope=all&${by}`);
            const i = j && j.player && j.player.info;
            if (!i || !i.id) return null;
            const no = this.modeNo(mode, type);
            const s = (no != null && j.player.stats && j.player.stats[String(no)]) || {};
            return {
                id: i.id, username: i.name, country_code: String(i.country || '').toUpperCase(), avatar_url: this.avatar(i.id),
                statistics: {
                    pp: s.pp, global_rank: s.global_rank_pp || null, country_rank: s.country_rank_pp || null,
                    hit_accuracy: s.acc, play_count: s.plays, maximum_combo: s.max_combo, play_time: s.playtime, level: null,
                    grade_counts: { ss: s.x_count || 0, ssh: s.xh_count || 0, s: s.s_count || 0, sh: s.sh_count || 0, a: s.a_count || 0 },
                },
            };
        },
        async scores(userId, kind, mode = 'osu', type = 'vanilla', limit = 50) {
            const no = this.modeNo(mode, type);
            if (no == null) return [];
            const j = await getJSON(`https://api.mamesosu.net/v1/get_player_scores?scope=${kind === 'best' ? 'best' : 'recent'}&id=${userId}&mode=${no}&limit=${Math.min(100, limit)}&include_failed=true`);
            return ((j && j.scores) || []).map((x) => {
                const b = x.beatmap || {};
                return {
                    id: `ms:${x.id}`, server: 'mamestagram', type, mode, mode_int: MODE_INT[mode],
                    score: x.score, total_score: x.score, pp: x.pp, accuracy: (Number(x.acc) || 0) / 100,
                    max_combo: x.max_combo, perfect: !!x.perfect, rank: grade(x.grade),
                    passed: Number(x.status) !== 0 && String(x.grade).toUpperCase() !== 'F', // bancho.py: 0 failed, 1 submitted, 2 best
                    mods: modAcronyms(x.mods), modsBits: Number(x.mods) || 0,
                    statistics: { count_geki: x.ngeki, count_300: x.n300, count_katu: x.nkatu, count_100: x.n100, count_50: x.n50, count_miss: x.nmiss },
                    ended_at: iso(x.play_time), created_at: iso(x.play_time), has_replay: Number(x.status) !== 0,
                    beatmap: {
                        id: b.id, checksum: b.md5, version: b.version, difficulty_rating: b.diff, total_length: b.total_length, max_combo: b.max_combo,
                        bpm: b.bpm, cs: b.cs, ar: b.ar, accuracy: b.od, drain: b.hp, status: STATUS[b.status] || '',
                        url: b.id ? `https://osu.ppy.sh/b/${b.id}` : undefined, beatmapset_id: b.set_id,
                    },
                    beatmapset: { id: b.set_id, artist: b.artist, title: b.title, creator: b.creator, covers: covers(b.set_id), status: STATUS[b.status] || '' },
                };
            });
        },
        replayUrl: (id) => `https://api.mamesosu.net/v1/get_replay?id=${id}`,
    },
};
const BY_KEY = Object.fromEntries(Object.entries(SERVERS).map(([name, s]) => [s.key, name]));

// "ak:123" -> { server: 'akatsuki', id: '123' }; null for an official osu! score id
function privScoreId(id) {
    const m = String(id || '').match(/^(ak|ms):(\d{1,12})$/);
    return m ? { server: BY_KEY[m[1]], id: m[2] } : null;
}

/* Fill a private score's map from osu! API v2 when the bot has a token (creator, status, ranked date,
   exact numbers): private servers use the official maps, by the same id. Without one, what the server gave stays. */
async function withOfficialMap(score, token) {
    if (!token || !score.beatmap || !score.beatmap.id) return score;
    try {
        const r = await fetch(`https://osu.ppy.sh/api/v2/beatmaps/${score.beatmap.id}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
        if (!r.ok) return score;
        const b = await r.json();
        const { beatmapset: set, ...bm } = b;
        return { ...score, beatmap: { ...score.beatmap, ...bm }, beatmapset: { ...score.beatmapset, ...(set || {}) } };
    } catch { return score; }
}

// the same for a list, one osu! call per 50 maps (/beatmaps?ids[]=…)
async function withOfficialMaps(scores, token) {
    const ids = [...new Set(scores.map((s) => s.beatmap && s.beatmap.id).filter(Boolean))];
    if (!token || !ids.length) return scores;
    const byId = new Map();
    try {
        for (let i = 0; i < ids.length; i += 50) {
            const q = ids.slice(i, i + 50).map((id) => `ids[]=${id}`).join('&');
            const r = await fetch(`https://osu.ppy.sh/api/v2/beatmaps?${q}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
            if (!r.ok) break;
            for (const b of (await r.json()).beatmaps || []) byId.set(b.id, b);
        }
    } catch { /* what the server gave stays */ }
    return scores.map((s) => {
        const b = s.beatmap && byId.get(Number(s.beatmap.id));
        if (!b) return s;
        const { beatmapset: set, ...bm } = b;
        return { ...s, beatmap: { ...s.beatmap, ...bm }, beatmapset: { ...s.beatmapset, ...(set || {}) } };
    });
}

module.exports = { SERVERS, TYPES, modAcronyms, privScoreId, withOfficialMap, withOfficialMaps };
