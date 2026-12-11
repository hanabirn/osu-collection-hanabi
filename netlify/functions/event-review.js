/* Server event (伺服器活動): the owner's review (站長檢查). Owner only: the
   osu! account in CHAT_OWNER_OSU_ID, as for chat moderation and 建議&改進.

   GET               { subs, flaggedAt, review }: every replay handed in, with its
                     official score from the scoring job (results/subs.json,
                     written by scripts/event-score.mjs), and the owner's decisions.
   GET  ?osr=<md5>&id=<osu id>   { osr: <base64> }: the replay file, to watch it
                     in the site's replay player.
   POST { replayMd5, decision: 'ok' | 'reject' | null, note }   a replay: counts
                     after all (ok), never counts (reject), or undecided again.
   POST { player, dq: true | false, note }   a player: disqualified from the
                     season (left out of every leaderboard) or not.

   Decisions live in <season>/review.json. The scoring job reads them, so the
   leaderboard changes at its next run (hourly), not at once. */
const { verifyAuthToken } = require('./_auth-token');
const { getEventStore } = require('./_blobs-store');
const { seasonFor } = require('./_event-core');

const HEADERS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (statusCode, data) => ({ statusCode, headers: HEADERS, body: JSON.stringify(data) });
const OWNER_OSU_ID = process.env.CHAT_OWNER_OSU_ID || '26696007';

exports.handler = async (event) => {
    await require('./_event-core').loadSeasonStart(getEventStore()); // the voted start day (s1/start.json)
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: { ...HEADERS, 'Access-Control-Allow-Headers': 'Authorization, Content-Type' }, body: '' };
    const auth = event.headers.authorization || event.headers.Authorization || '';
    const user = verifyAuthToken(auth.startsWith('Bearer ') ? auth.slice(7) : null);
    if (!user || String(user.id) !== String(OWNER_OSU_ID)) return reply(403, { error: '只有站長可以看', error_en: 'Owner only' });
    const store = getEventStore();
    const SEASON = seasonFor(event, user); // ?test: the test round's replays
    const reviewKey = () => `${SEASON.id}/review.json`;
    try {
        const q = event.queryStringParameters || {};
        if (event.httpMethod === 'GET' && q.osr) {
            if (!/^[0-9a-f]{32}$/.test(q.osr) || !/^\d+$/.test(q.id || '')) return reply(400, { error: 'Bad request' });
            const bytes = await store.get(`${SEASON.id}/replays/${q.id}/${q.osr}.osr`, { type: 'arrayBuffer' });
            if (!bytes) return reply(404, { error: '找不到這份重播', error_en: 'Replay not found' });
            return reply(200, { osr: Buffer.from(bytes).toString('base64') });
        }
        if (event.httpMethod === 'GET') {
            const [subs, review, prizes] = await Promise.all([
                store.get(`${SEASON.id}/results/subs.json`, { type: 'json' }),
                store.get(reviewKey(), { type: 'json' }),
                store.get(`${SEASON.id}/results/prizes.json`, { type: 'json' }).catch(() => null),
            ]);
            return reply(200, { subs: (subs && subs.subs) || [], scoredAt: (subs && subs.at) || null, review: review || { replays: {}, players: {} }, prizes: prizes || null });
        }
        if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });

        let body;
        try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'Bad request' }); }
        const review = (await store.get(reviewKey(), { type: 'json' })) || { replays: {}, players: {} };
        const note = String(body.note || '').slice(0, 300);
        if (body.replayMd5) {
            if (!/^[0-9a-f]{32}$/.test(body.replayMd5) || ![null, 'ok', 'reject'].includes(body.decision ?? null)) return reply(400, { error: 'Bad request' });
            if (body.decision) review.replays[body.replayMd5] = { decision: body.decision, note, at: Date.now() };
            else delete review.replays[body.replayMd5];
        } else if (body.player) {
            if (!/^\d+$/.test(String(body.player))) return reply(400, { error: 'Bad request' });
            if (body.dq) review.players[body.player] = { dq: true, note, at: Date.now() };
            else delete review.players[body.player];
        } else return reply(400, { error: 'Bad request' });
        await store.setJSON(reviewKey(), review);
        return reply(200, { ok: true, review });
    } catch (err) {
        console.error('[event-review]', err);
        return reply(500, { error: '伺服器出錯了，請稍後再試', error_en: 'Server error, please try again later' });
    }
};
