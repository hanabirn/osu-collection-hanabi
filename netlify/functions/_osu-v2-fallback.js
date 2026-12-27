/* What osu.js answers when osu! API v1 refuses (HTTP 429: osu! counts requests per IP, and Workers share theirs):
   the same question asked of API v2 (counted per site key), turned into v1's field names so the pages need no change.
   Each function gives v1's array, [] when osu! has no such thing, or throws. */
const { getOsuToken } = require('./_osu-auth');

const MODES = ['osu', 'taiko', 'fruits', 'mania'];
const API = 'https://osu.ppy.sh/api/v2/';
const str = (v) => (v == null ? null : String(v));
const flag = (v) => (v ? '1' : '0');
const v1Date = (iso) => { const d = new Date(iso || NaN); return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 19).replace('T', ' '); };
const modeName = (m) => MODES[Number(m) || 0] || 'osu';

async function ask(path) {
    const r = await fetch(API + path, { headers: { Authorization: `Bearer ${await getOsuToken()}`, Accept: 'application/json', 'x-api-version': '20240529' } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`v2 ${path.split('/')[0]} ${r.status}`);
    return r.json();
}

// the players' votes, 0 to 10, as v1's average
function ratingOf(ratings) {
    const n = (ratings || []).reduce((a, x) => a + x, 0);
    return n ? String(Number((ratings.reduce((a, x, i) => a + x * i, 0) / n).toFixed(5))) : '0';
}

function beatmapToV1(b, s) {
    const other = (u, a) => (u && u !== a ? u : null);
    return {
        beatmapset_id: str(b.beatmapset_id), beatmap_id: str(b.id), approved: str(b.ranked),
        total_length: str(b.total_length), hit_length: str(b.hit_length), version: b.version, file_md5: b.checksum || null,
        diff_size: str(b.cs), diff_overall: str(b.accuracy), diff_approach: str(b.ar), diff_drain: str(b.drain), mode: str(b.mode_int),
        count_normal: str(b.count_circles), count_slider: str(b.count_sliders), count_spinner: str(b.count_spinners),
        submit_date: v1Date(s.submitted_date), approved_date: v1Date(s.ranked_date), last_update: v1Date(s.last_updated || b.last_updated),
        artist: s.artist, artist_unicode: other(s.artist_unicode, s.artist), title: s.title, title_unicode: other(s.title_unicode, s.title),
        creator: s.creator, creator_id: str(s.user_id), bpm: str(b.bpm || s.bpm), source: s.source || '', tags: s.tags || '',
        genre_id: str((s.genre && s.genre.id) || s.genre_id || 0), language_id: str((s.language && s.language.id) || s.language_id || 0),
        favourite_count: str(s.favourite_count || 0), rating: ratingOf(s.ratings), storyboard: flag(s.storyboard), video: flag(s.video),
        download_unavailable: flag(s.availability && s.availability.download_disabled), audio_unavailable: '0',
        playcount: str(b.playcount || 0), passcount: str(b.passcount || 0), packs: (s.pack_tags || []).join(',') || null, max_combo: str(b.max_combo),
        diff_aim: null, diff_speed: null, difficultyrating: str(b.difficulty_rating),
    };
}

/* s: a set; b: one difficulty; h: one difficulty by its file's MD5 */
async function beatmaps({ s, b, h }) {
    if (h || b) {
        if (h ? !/^[0-9a-f]{32}$/i.test(h) : !/^\d+$/.test(b)) throw new Error('v2: not an id');
        const m = await ask(h ? `beatmaps/lookup?checksum=${h}` : `beatmaps/${b}`);
        return m && m.beatmapset && (!s || String(m.beatmapset_id) === String(s)) ? [beatmapToV1(m, m.beatmapset)] : [];
    }
    if (!/^\d+$/.test(s || '')) throw new Error('v2: not an id');
    const set = await ask(`beatmapsets/${s}`);
    return set ? (set.beatmaps || []).filter((m) => !m.deleted_at).map((m) => beatmapToV1(m, set)) : [];
}

/* a mapper's own ranked, approved and loved sets (all the import uses), newest first */
async function mapper(who, isName) {
    let id = who;
    if (isName || !/^\d+$/.test(who)) {
        const u = await ask(`users/${encodeURIComponent('@' + who)}/osu`);
        if (!u) return [];
        id = u.id;
    }
    const lists = await Promise.all(['ranked', 'loved'].map((type) => ask(`users/${id}/beatmapsets/${type}?limit=100`)));
    const seen = new Set();
    return lists.flatMap((l) => l || []).flatMap((set) => (set.beatmaps || []).map((m) => beatmapToV1(m, set)))
        .filter((m) => !seen.has(m.beatmap_id) && seen.add(m.beatmap_id));
}

function userToV1(u) {
    const st = u.statistics || {}, g = st.grade_counts || {}, lv = st.level || {};
    return {
        user_id: str(u.id), username: u.username, join_date: v1Date(u.join_date),
        count300: str(st.count_300), count100: str(st.count_100), count50: str(st.count_50),
        playcount: str(st.play_count), ranked_score: str(st.ranked_score), total_score: str(st.total_score), pp_rank: str(st.global_rank || 0),
        level: str((lv.current || 0) + (lv.progress || 0) / 100), pp_raw: str(st.pp || 0), accuracy: str(st.hit_accuracy || 0),
        count_rank_ss: str(g.ss), count_rank_ssh: str(g.ssh), count_rank_s: str(g.s), count_rank_sh: str(g.sh), count_rank_a: str(g.a),
        country: u.country_code || (u.country && u.country.code) || null, total_seconds_played: str(st.play_time || 0), pp_country_rank: str(st.country_rank || 0), events: [],
    };
}
async function user(who, isName, mode) {
    const u = await ask(`users/${isName ? encodeURIComponent('@' + who) : encodeURIComponent(who)}/${modeName(mode)}`);
    return u ? [userToV1(u)] : [];
}

/* toV1: osu.js v2ToV1. legacy_only: v1 knows stable scores only, and the board must not change with the way it was asked */
const named = (sc, toV1, m, b) => ({ ...toV1(sc, m), beatmap_id: String(b), username: (sc.user && sc.user.username) || '' });
async function board(b, mode, limit, toV1) {
    if (!/^\d+$/.test(b)) throw new Error('v2: not an id');
    const m = Number(mode) || 0, r = await ask(`beatmaps/${b}/scores?legacy_only=1&mode=${modeName(m)}&limit=${limit}`);
    return ((r && r.scores) || []).slice(0, limit).map((sc) => named(sc, toV1, m, b));
}
/* mods (v1's number): the player's score with exactly these; else the best one */
async function userScore(b, who, mode, toV1, mods) {
    if (!/^\d+$/.test(b) || !/^\d+$/.test(who)) throw new Error('v2: not an id');
    const m = Number(mode) || 0;
    if (mods != null) {
        const all = await ask(`beatmaps/${b}/scores/users/${who}/all?legacy_only=1&ruleset=${modeName(m)}&mode=${modeName(m)}`);
        return ((all && all.scores) || []).map((sc) => named(sc, toV1, m, b)).filter((x) => x.enabled_mods === String(Number(mods)))
            .sort((x, y) => y.score - x.score).slice(0, 1);
    }
    const r = await ask(`beatmaps/${b}/scores/users/${who}?legacy_only=1&mode=${modeName(m)}`);
    return r && r.score ? [named(r.score, toV1, m, b)] : [];
}

module.exports = { beatmaps, mapper, user, board, userScore, beatmapToV1, userToV1 };
