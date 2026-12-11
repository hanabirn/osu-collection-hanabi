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
const { SEASON, MODES, playGroup, roundAt, roundWindow } = require('./_event-core');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' };
const reply = (statusCode, data) => ({ statusCode, headers: HEADERS, body: JSON.stringify(data) });

exports.handler = async (event) => {
    if (event.httpMethod !== 'GET') return reply(405, { error: 'Method not allowed' });
    const qs = event.queryStringParameters || {};
    const mode = MODES.includes(qs.mode) ? qs.mode : 'standard';
    const group = qs.group === 'B' ? 'B' : 'A';
    try {
        const store = getEventStore();
        const now = Date.now();
        const open = roundAt(now);
        // rounds that have opened so far (all of them once the season is over)
        const opened = now < SEASON.start ? 0 : open || SEASON.rounds;
        const [pool, res, roster] = await Promise.all([
            store.get(`${SEASON.id}/pool.json`, { type: 'json' }),
            store.get(`${SEASON.id}/results/standings.json`, { type: 'json' }),
            store.get(`${SEASON.id}/roster.json`, { type: 'json' }),
        ]);
        // a group merged into the other (under 3 players at the start) shows nothing of its own
        const mergedInto = { A: playGroup(mode, 'A', roster, now), B: playGroup(mode, 'B', roster, now) };
        const picks = (pool && pool.rounds[mode] && pool.rounds[mode][group]) || [];
        const shown = picks.slice(0, opened).map((round) => round.map(({ md5, ...p }) => p));

        let closed = 0;
        for (let r = 1; r <= SEASON.rounds; r++) if (res && res.at > roundWindow(r).to) closed = r;
        const rows = (res && res.standings[mode] && res.standings[mode][group]) || [];
        const standings = rows.map((row) => {
            const rounds = row.rounds.slice(0, closed);
            return { id: row.id, username: row.username, cc: row.cc, rank: row.rank, rounds, total: rounds.reduce((a, r) => a + r.sum, 0) };
        }).sort((a, b) => b.total - a.total);

        return reply(200, {
            season: SEASON.id, start: SEASON.start, rounds: SEASON.rounds, roundDays: SEASON.roundDays,
            now: open, mergedInto, pool: shown, closed, scoredAt: res ? res.at : null, standings,
        });
    } catch (err) {
        console.error('[event-results]', err);
        return reply(500, { error: 'server error' });
    }
};
