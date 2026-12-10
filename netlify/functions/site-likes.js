/* Site-wide "like this site" counter. Since 2026-12 a like needs osu! sign-in
   and counts once per osu! account (Bearer token, verified like
   collections-like.js), so the number shows how many players like the site
   rather than how many browsers clicked.

   Blobs (site-stats store):
     likers      the old anonymous likes (hashed IPs, before 2026-12). Frozen:
                 kept as the starting count, never added to or removed from.
     osuLikers   osu! user ids (strings) who like the site now.
   Total = likers.length + osuLikers.length.

     GET                     -> { likes, liked? }   (liked only with a token)
     POST { liked: bool }    -> { likes, liked }    (401 without a valid token)
*/
const { getSiteStatsStore } = require('./_blobs-store');
const { verifyAuthToken } = require('./_auth-token');

const LEGACY_KEY = 'likers';
const OSU_KEY = 'osuLikers';

exports.handler = async (event) => {
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json',
    };
    const reply = (code, body) => ({ statusCode: code, headers, body: JSON.stringify(body) });

    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

    let store;
    try {
        store = getSiteStatsStore();
    } catch (err) {
        return reply(500, { error: err.message });
    }

    const h = event.headers || {};
    const authHeader = h.authorization || h.Authorization || '';
    const user = authHeader.startsWith('Bearer ') ? verifyAuthToken(authHeader.slice(7)) : null;

    try {
        const legacy = (await store.get(LEGACY_KEY, { type: 'json' })) || [];
        const osuLikers = (await store.get(OSU_KEY, { type: 'json' })) || [];
        const total = (list) => legacy.length + list.length;

        if (event.httpMethod === 'GET') {
            const out = { likes: total(osuLikers) };
            if (user) out.liked = osuLikers.includes(String(user.id));
            return reply(200, out);
        }

        if (event.httpMethod === 'POST') {
            if (!user) return reply(401, { error: 'login required', likes: total(osuLikers) });
            let wantLiked = true;
            try {
                const body = JSON.parse(event.body || '{}');
                if (body && body.liked === false) wantLiked = false;
            } catch { /* no/!json body -> a like */ }
            const id = String(user.id);
            const has = osuLikers.includes(id);
            let next = osuLikers;
            if (wantLiked && !has) next = [...osuLikers, id];
            else if (!wantLiked && has) next = osuLikers.filter(x => x !== id);
            if (next !== osuLikers) await store.setJSON(OSU_KEY, next);
            return reply(200, { likes: total(next), liked: wantLiked });
        }

        return reply(405, { error: 'Method not allowed' });
    } catch (err) {
        return reply(500, { error: err.message });
    }
};
