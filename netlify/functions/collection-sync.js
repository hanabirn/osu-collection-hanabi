/* 收藏雲端同步 (js/collection-sync.js): a signed-in visitor's whole collection
   — the maps of every mode, favourites, categories and their maps, notes,
   動態分類 —
   kept against their osu! account, so any device they sign in on gets it.

   Who: the signed token from osu-callback.js (_auth-token.js), as Bearer.
   Where: the user-backups bucket (osu-skin-backups, R2), key
   collections/<osu id>.json.gz, gzip'd JSON { data, rev, updatedAt }.

   GET                       → { data, rev, updatedAt } | 404 { none: true }
   PUT { data, baseRev }     → { rev, updatedAt, published? }
                               published: the visitor's gallery copy was
                               updated too (only if they had published)
                               409 { conflict, data, rev, updatedAt } when the
                               cloud moved on since baseRev (the page merges and
                               sends again)
   DELETE                    → { ok } (stop syncing: the cloud copy is removed) */
const { getSkinBackupsStore } = require('./_blobs-store');
const { verifyAuthToken } = require('./_auth-token');
const { setJSONGz, getJSONGz } = require('./_blob-json');
const { sanitizeOsuSet } = require('./_osu-set-sanitize');
const { refreshPublished } = require('./collections-publish');

const H = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const reply = (statusCode, body) => ({ statusCode, headers: H, body: JSON.stringify(body) });
const MODES = ['standard', 'taiko', 'catch', 'mania'];
const MAX_BODY = 12 * 1024 * 1024; // a collection of ~10,000 sets is ~8 MB as JSON
const MAX_SETS = 20000;
const key = (id) => `collections/${id}.json.gz`;

// only the shapes the page keeps; anything else in a request is dropped
function clean(raw) {
    if (!raw || typeof raw !== 'object' || !raw.collection || typeof raw.collection !== 'object') return null;
    if (!MODES.some((m) => Array.isArray(raw.collection[m]))) return null; // not a collection: never replace the saved one with nothing
    const collection = {};
    let n = 0;
    for (const m of MODES) {
        const list = Array.isArray(raw.collection[m]) ? raw.collection[m] : [];
        collection[m] = [];
        for (const s of list) {
            if (n >= MAX_SETS) break;
            const c = sanitizeOsuSet(s);
            if (c) { collection[m].push(c); n++; }
        }
    }
    const ids = (a) => [...new Set((Array.isArray(a) ? a : []).map(Number).filter((x) => Number.isInteger(x) && x > 0))];
    const categories = (Array.isArray(raw.categories) ? raw.categories : [])
        .filter((c) => c && typeof c.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(c.id) && typeof c.name === 'string')
        .slice(0, 500).map((c) => ({ id: c.id, name: c.name.slice(0, 100) }));
    const catIds = new Set(categories.map((c) => c.id));
    const categoryMembers = {};
    for (const [k, v] of Object.entries(raw.categoryMembers && typeof raw.categoryMembers === 'object' ? raw.categoryMembers : {})) if (catIds.has(k)) categoryMembers[k] = ids(v);
    const notes = {};
    for (const [k, v] of Object.entries(raw.notes && typeof raw.notes === 'object' ? raw.notes : {})) {
        if (/^\d{1,12}$/.test(k) && typeof v === 'string') notes[k] = v.slice(0, 2000);
    }
    // 動態分類 (catalog rules, js/catalog.js): kept as the page wrote them, within reason
    const smart = {};
    const rs = raw.smartCategories;
    if (rs && typeof rs === 'object' && !Array.isArray(rs) && JSON.stringify(rs).length < 200000) for (const [k, v] of Object.entries(rs)) if (catIds.has(k) && v && typeof v === 'object') smart[k] = v;
    // pinned categories (the collection page's left column)
    const pins = [...new Set((Array.isArray(raw.pins) ? raw.pins : []).map(String))].filter((id) => catIds.has(id)).slice(0, 500);
    return { collection, favorites: ids(raw.favorites), categories, categoryMembers, notes, smartCategories: smart, pins };
}

exports.handler = async (event) => {
    const auth = String((event.headers && (event.headers.authorization || event.headers.Authorization)) || '').replace(/^Bearer\s+/i, '');
    const user = verifyAuthToken(auth);
    if (!user) return reply(401, { error: 'login' });
    const store = getSkinBackupsStore();
    const current = await getJSONGz(store, key(user.id)).catch(() => null);

    if (event.httpMethod === 'GET') return current ? reply(200, current) : reply(404, { none: true });

    if (event.httpMethod === 'DELETE') {
        await store.delete(key(user.id));
        return reply(200, { ok: true });
    }

    if (event.httpMethod === 'PUT') {
        if ((event.body || '').length > MAX_BODY) return reply(413, { error: 'too_big' });
        let body;
        try { body = JSON.parse(event.body || '{}'); } catch { return reply(400, { error: 'json' }); }
        const data = clean(body.data);
        if (!data) return reply(400, { error: 'shape' });
        const baseRev = Number(body.baseRev) || 0;
        if (current && current.rev !== baseRev) return reply(409, { conflict: true, ...current });
        const next = { data, rev: (current ? current.rev : 0) + 1, updatedAt: new Date().toISOString() };
        await setJSONGz(store, key(user.id), next);
        // the gallery copy follows the collection (collections-publish.js)
        let published = null;
        try {
            const h = event.headers || {};
            published = await refreshPublished(user, data, `${h['x-forwarded-proto'] || 'https'}://${h.host || 'osu.hanabirn.xyz'}`);
        } catch (e) { console.error('gallery refresh failed', e); }
        return reply(200, { rev: next.rev, updatedAt: next.updatedAt, ...(published ? { published } : {}) });
    }
    return reply(405, { error: 'method' });
};
