/* Server event (伺服器活動): what the event page shows everyone.

   GET ?mode=standard|taiko|catch|mania&group=A|B
   -> { season, start, rounds, roundDays, now: <open round or null>,
        mergedInto: { A, B } (the group each one plays in: differs when merged),
        pool: [ [pick × 5] for each round that has opened ],
        closed: <rounds whose results are out>, scoredAt,
        standings: [ { id, username, cc, rank, rounds: [ { sum, maps } ] (closed rounds only), total } ] }

   Nothing leaks early: a round's maps appear when it opens, and its scores
   only once it has closed AND the scoring job (scripts/event-score.mjs) has
   run after that, so the last uploads are in. Until then the page says the
   round is being worked out. Each pick carries what the page needs (no md5). */
const { getEventStore } = require('./_blobs-store');
const { seasonFor, MODES, playGroup, roundAt, roundWindow } = require('./_event-core');
const { verifyAuthToken } = require('./_auth-token');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' };
const reply = (statusCode, data) => ({ statusCode, headers: HEADERS, body: JSON.stringify(data) });

exports.handler = async (event) => {
    await require('./_event-core').loadSeasonStart(getEventStore()); // the voted start day (s1/start.json)
    if (event.httpMethod !== 'GET') return reply(405, { error: 'Method not allowed' });
    const qs = event.queryStringParameters || {};
    const mode = MODES.includes(qs.mode) ? qs.mode : 'standard';
    const group = qs.group === 'B' ? 'B' : 'A';
    // ?test: the owner's test round, with the owner's token
    const auth = (event.headers && (event.headers.authorization || event.headers.Authorization)) || '';
    const SEASON = seasonFor(event, qs.test !== undefined ? verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null) : null, { read: true });
    if (!SEASON) return reply(403, require('./_event-core').NO_TEST());
    try {
        const store = getEventStore();
        const now = Date.now();
        const open = roundAt(now, SEASON);
        // rounds that have opened so far (all of them once the season is over)
        const opened = now < SEASON.start ? 0 : open || SEASON.rounds;
        const [pool, res, roster] = await Promise.all([
            store.get(`${SEASON.id}/pool.json`, { type: 'json' }),
            store.get(`${SEASON.id}/results/standings.json`, { type: 'json' }),
            store.get(`${SEASON.id}/roster.json`, { type: 'json' }),
        ]);
        // a group merged into the other (under 3 players at the start) shows nothing of its own
        const mergedInto = { A: playGroup(mode, 'A', roster, now, SEASON), B: playGroup(mode, 'B', roster, now, SEASON) };
        const picks = (pool && pool.rounds[mode] && pool.rounds[mode][group]) || [];
        // md5 too: the desktop app matches the replays osu! saves (they name the map only by md5) to hand them in itself
        /* ?preview with the owner's token (owner 2026-12-21: to check the later pools for removed audio, maps that are
           too hard…): every round's maps. Only the owner's own request; the Worker never caches a request that carries
           Authorization, and the reply says no-store. */
        const viewer = qs.preview !== undefined && !SEASON.test ? verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null) : null;
        const preview = !!(viewer && String(viewer.id) === require('./_event-core').OWNER_OSU_ID());
        const shown = preview ? picks : picks.slice(0, opened);

        let closed = 0;
        for (let r = 1; r <= SEASON.rounds; r++) if (res && res.at > roundWindow(r, SEASON).to) closed = r;
        if (SEASON.test && res) closed = SEASON.rounds; // the test round shows its scores right away
        const rows = (res && res.standings[mode] && res.standings[mode][group]) || [];
        const standings = rows.map((row) => {
            const rounds = row.rounds.slice(0, closed);
            return { id: row.id, username: row.username, cc: row.cc, rank: row.rank, rounds, total: rounds.reduce((a, r) => a + r.sum, 0), ...(row.tester ? { tester: true } : {}) };
        }).sort((a, b) => b.total - a.total);

        const out = reply(200, {
            season: SEASON.id, test: !!SEASON.test, practice: require('./_event-core').practiceOpen(), practiceEnds: SEASON.test && require('./_event-core').practiceOpen() ? require('./_event-core').SEASON.start : null, practiceTbd: SEASON.test && !require('./_event-core').startDecided(), start: SEASON.start, startVote: !SEASON.test && !require('./_event-core').startDecided() ? { endsAt: require('./_event-core').START_VOTE.endsAt, days: require('./_event-core').START_VOTE.days } : null, rounds: SEASON.rounds, roundDays: SEASON.roundDays,
            now: open, mergedInto, pool: shown, closed, ended: now < SEASON.start ? 0 : open ? open - 1 : SEASON.rounds, scoredAt: res ? res.at : null, standings, ...(preview ? { preview: true } : {}),
        });
        if (preview) out.headers = { ...HEADERS, 'Cache-Control': 'no-store, private' };
        return out;
    } catch (err) {
        console.error('[event-results]', err);
        return reply(500, { error: 'server error' });
    }
};
