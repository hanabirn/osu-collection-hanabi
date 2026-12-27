/* Publishes (or republishes, overwriting) the caller's Beatmap collection to
   the public gallery — see js/public-collections.js. One entry per osu! user
   id; id/username always come from the verified auth token (_auth-token.js),
   never from the request body, so a caller can't publish under someone
   else's name no matter what they put in the body. */
const { getCollectionsStore, getDiscordBotStore } = require('./_blobs-store');
const { verifyAuthToken } = require('./_auth-token');
const { setLocale, t } = require('./_discord-i18n');
const { sanitizeOsuSet } = require('./_osu-set-sanitize');
const { normalizeCategoryIds } = require('./_category-id');

const OSU_MODES = ['standard', 'taiko', 'catch', 'mania'];

/* Fire a "new collection published" embed into the Discord channel the bot
   watches. Best-effort only: guarded by a short timeout and always caught by
   the caller, so a Discord outage / permission change can never fail or
   noticeably slow a publish. Inert unless both env vars are set.
   It's a channel broadcast (no per-user locale), so the language comes from
   DISCORD_ANNOUNCE_LOCALE (a Discord locale code like zh-TW / en-US / ja),
   default zh-TW. */
async function announceNewCollection(entry, categoryNames, origin) {
    const token = process.env.DISCORD_BOT_TOKEN;
    const channelId = process.env.DISCORD_GALLERY_CHANNEL_ID;
    if (!token || !channelId) return;

    setLocale(process.env.DISCORD_ANNOUNCE_LOCALE || 'zh-TW');

    const bits = [t('n_sets', { n: entry.totalSets })];
    if (entry.maxRating) bits.push(t('sr_max', { x: Number(entry.maxRating).toFixed(2) }));
    if (entry.avgRating) bits.push(t('sr_avg', { x: Number(entry.avgRating).toFixed(2) }));

    const embed = {
        title: t('announce_title', { name: entry.username || ('#' + entry.id) }),
        url: `${origin}/c/${entry.id}`,
        description: bits.join(' · '),
        color: 0xff66aa,
        image: { url: `${origin}/.netlify/functions/og-collection?id=${entry.id}` },
        footer: { text: t('site_footer') },
        timestamp: entry.updatedAt,
    };
    if (categoryNames && categoryNames.length) {
        embed.fields = [{
            name: t('f_categories', { n: categoryNames.length }),
            value: categoryNames.join(', ').slice(0, 1024),
        }];
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
        await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
            method: 'POST',
            headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ embeds: [embed], allowed_mentions: { parse: [] } }),
            signal: ctrl.signal,
        });
    } finally {
        clearTimeout(timer);
    }
}

/* DM everyone who ran /follow on this publisher. Best-effort, time-boxed:
   `followers:<osuId>` (array of Discord user ids) is maintained by the bot's
   /follow /unfollow. One extra blob read on a publish with no followers. */
async function dmFollowers(entry, origin) {
    const token = process.env.DISCORD_BOT_TOKEN;
    if (!token) return;
    const followers = await getDiscordBotStore().get(`followers:${entry.id}`, { type: 'json' }).catch(() => null);
    if (!Array.isArray(followers) || !followers.length) return;

    setLocale(process.env.DISCORD_ANNOUNCE_LOCALE || 'zh-TW');
    const body = t('follow_dm', {
        name: entry.username || ('#' + entry.id),
        sets: entry.totalSets || 0,
        url: `${origin}/c/${entry.id}`,
    });

    const deadline = Date.now() + 4000;
    for (const uid of followers.slice(0, 25)) {
        if (Date.now() > deadline) break;
        try {
            const dc = await fetch('https://discord.com/api/v10/users/@me/channels', {
                method: 'POST',
                headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ recipient_id: uid }),
            });
            if (!dc.ok) continue;
            const chan = await dc.json();
            await fetch(`https://discord.com/api/v10/channels/${chan.id}/messages`, {
                method: 'POST',
                headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: body, allowed_mentions: { parse: [] } }),
            });
        } catch { /* one failed DM shouldn't stop the rest */ }
    }
}
const MAX_SETS = 10000; // was 3,000: a collection that grew past it silently stopped updating in the gallery (2026-12-27)
const MAX_CATEGORIES = 100;
// Netlify's synchronous-function request body ceiling is ~6 MB; keep well
// under it. 1.5 MB was too tight — a power user's ~1.4k-set collection
// (lean shape, but the JSON key names repeat per beatmap) plus its
// categoryMembers can run 2-3 MB.
const MAX_BODY_BYTES = 5 * 1024 * 1024;
// The full index array is read/written on every publish and every gallery
// list request, so each entry's `tags` is capped well below MAX_CATEGORIES
// to keep that array cheap regardless of how many categories a publisher has.
const MAX_INDEX_TAGS = 12;

exports.handler = async (event) => {
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json',
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    const authHeader = event.headers.authorization || event.headers.Authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const user = verifyAuthToken(token);
    if (!user) {
        return { statusCode: 401, headers, body: JSON.stringify({ error: 'Invalid or expired login, please log in again' }) };
    }

    if (!event.body || Buffer.byteLength(event.body) > MAX_BODY_BYTES) {
        return { statusCode: 413, headers, body: JSON.stringify({ error: 'Collection too large' }) };
    }

    let body;
    try {
        body = JSON.parse(event.body);
    } catch {
        return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid JSON' }) };
    }

    const proto = event.headers['x-forwarded-proto'] || 'https';
    const host = event.headers.host || 'osu.hanabirn.xyz';
    return publishCollection(user, body, { origin: `${proto}://${host}`, headers });
};

/* The publish itself, shared by the button (above) and by the cloud sync
   (refreshPublished below). auto: an update the visitor didn't press for —
   no channel announcement and no follower DMs, or every added map would
   ping people. */
async function publishCollection(user, body, { origin, headers = { 'Content-Type': 'application/json' }, auto = false } = {}) {
    const rawCollection = body && body.collection;
    if (!rawCollection || !OSU_MODES.every(m => Array.isArray(rawCollection[m]))) {
        return { statusCode: 422, headers, body: JSON.stringify({ error: 'Invalid collection format' }) };
    }
    const rawCount = OSU_MODES.reduce((n, m) => n + rawCollection[m].length, 0);
    if (rawCount > MAX_SETS * 2) {
        return { statusCode: 413, headers, body: JSON.stringify({ error: `Collection exceeds the ${MAX_SETS}-beatmap limit` }) };
    }

    /* Everything stored is rebuilt by sanitizeOsuSet (see _osu-set-sanitize.js):
       this collection is served to everyone who opens or imports it, and the
       text fields used to be stored exactly as sent. Malformed sets are
       dropped rather than failing the whole publish. */
    const collection = {};
    const seen = new Set();
    let maxRating = 0;
    let ratingSum = 0;
    let ratingCount = 0;
    // Difficulties per whole-star band (1★..10★), for the gallery card's
    // bar chart; same banding as js/osu.js computeDiffSpread().
    const diffSpread = new Array(10).fill(0);
    for (const mode of OSU_MODES) {
        collection[mode] = [];
        for (const raw of rawCollection[mode]) {
            const set = sanitizeOsuSet(raw);
            if (!set) continue;
            collection[mode].push(set);
            seen.add(set.beatmapset_id);
            for (const bm of set.beatmaps) {
                if (typeof bm.difficulty_rating === 'number') {
                    if (bm.difficulty_rating > maxRating) maxRating = bm.difficulty_rating;
                    ratingSum += bm.difficulty_rating;
                    ratingCount++;
                    if (bm.difficulty_rating > 0) diffSpread[Math.min(10, Math.max(1, Math.floor(bm.difficulty_rating))) - 1]++;
                }
            }
        }
    }
    // Same "average across every difficulty in the collection" definition
    // js/osu.js's own personal-collection stat tile uses, so 平均星數 means
    // the same thing everywhere on the site.
    const avgRating = ratingCount ? ratingSum / ratingCount : 0;
    if (seen.size === 0) {
        return { statusCode: 422, headers, body: JSON.stringify({ error: 'Collection is empty' }) };
    }
    if (seen.size > MAX_SETS) {
        return { statusCode: 413, headers, body: JSON.stringify({ error: `Collection exceeds the ${MAX_SETS}-beatmap limit` }) };
    }

    /* Categories are optional and browse/filter-only on the gallery side —
       never merged into a downloader's own categories (see
       js/public-collections.js's importPublicCollectionData, which only
       ever touches `collection`). Validated loosely and cross-checked
       against `seen` so a publisher can't smuggle arbitrary junk into
       categoryMembers under the guise of beatmapset ids. */
    let categories = [];
    let categoryMembers = {};
    if (body.categories !== undefined || body.categoryMembers !== undefined) {
        if (!Array.isArray(body.categories) || typeof body.categoryMembers !== 'object' || body.categoryMembers === null || Array.isArray(body.categoryMembers)) {
            return { statusCode: 422, headers, body: JSON.stringify({ error: 'Invalid categories format' }) };
        }
        if (body.categories.length > MAX_CATEGORIES) {
            return { statusCode: 413, headers, body: JSON.stringify({ error: `Exceeds the ${MAX_CATEGORIES}-category limit` }) };
        }
        for (const cat of body.categories) {
            if (!cat || typeof cat.id !== 'string' || typeof cat.name !== 'string' || !cat.id || !cat.name.trim()) {
                return { statusCode: 422, headers, body: JSON.stringify({ error: 'Invalid categories format' }) };
            }
        }
        // Names show up as gallery tags and in the Discord announcement.
        // Ids are rendered into other visitors' HTML: anything that isn't a
        // plain token is swapped for a fresh one (see _category-id.js).
        const normalized = normalizeCategoryIds(
            body.categories.map(c => ({ id: c.id, name: c.name.trim().slice(0, 60) })),
            body.categoryMembers,
        );
        categories = normalized.categories;
        for (const [categoryId, memberIds] of Object.entries(normalized.categoryMembers)) {
            categoryMembers[categoryId] = memberIds.filter(id => seen.has(id));
        }
    }

    // Purely cosmetic (a flag badge on the gallery card) so it's validated
    // and defaulted rather than rejected outright — a malformed value just
    // means no flag shows, not a failed publish.
    const country = typeof body.country === 'string' && /^[A-Za-z]{2}$/.test(body.country) ? body.country.toUpperCase() : null;

    try {
        const store = getCollectionsStore();
        const updatedAt = new Date().toISOString();

        await store.setJSON(`full:${user.id}`, {
            id: user.id,
            username: user.username,
            collection,
            categories,
            categoryMembers,
            updatedAt,
        });

        const index = (await store.get('index', { type: 'json' })) || [];
        const existing = index.find(entry => entry.id === user.id);
        const filtered = index.filter(entry => entry.id !== user.id);
        // Tags are just the publisher's own category names, filtered to ones
        // that actually have beatmaps in them (an empty category tells a
        // gallery visitor nothing) and capped/deduped for the index's sake.
        const tags = [...new Set(
            categories
                .filter(c => (categoryMembers[c.id] || []).length > 0)
                .map(c => c.name.trim())
                .filter(Boolean)
        )].slice(0, MAX_INDEX_TAGS);
        filtered.push({
            id: user.id,
            username: user.username,
            totalSets: seen.size,
            maxRating,
            avgRating,
            diffSpread,
            updatedAt,
            tags,
            country,
            // Likes belong to the collection slot, not any one publish —
            // carry the count forward across republishes instead of
            // resetting it, since collections-like.js maintains it separately.
            likeCount: (existing && existing.likeCount) || 0,
        });
        await store.setJSON('index', filtered);

        const newEntry = filtered[filtered.length - 1];

        // First publish -> the channel announcement (republishes must not spam it).
        if (!existing && !auto) {
            try { await announceNewCollection(newEntry, tags, origin); }
            catch { /* Discord is best-effort; never fail a publish over it */ }
        }
        // Every publish -> DM the people who /follow'd this publisher.
        if (!auto) {
            try { await dmFollowers(newEntry, origin); }
            catch { /* best-effort */ }
        }

        return { statusCode: 200, headers, body: JSON.stringify({ ok: true, updatedAt }) };
    } catch (err) {
        return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
    }
}

/* Called by collection-sync.js after a signed-in visitor's collection was
   saved to the cloud: if they have a collection in the gallery, it is
   replaced with the new one, so the gallery never shows an old copy and
   nobody has to press 更新收藏. Visitors who never published stay
   unpublished. Returns the new updatedAt, or null when nothing was done. */
async function refreshPublished(user, data, origin) {
    const index = (await getCollectionsStore().get('index', { type: 'json' })) || [];
    const entry = index.find((e) => e.id === user.id);
    if (!entry) return null;
    const categories = (data.categories || []).filter((c) => c && c.name && c.name.trim()).slice(0, MAX_CATEGORIES);
    const res = await publishCollection(user, {
        collection: data.collection,
        categories,
        categoryMembers: data.categoryMembers || {},
        country: entry.country,
    }, { origin, auto: true });
    if (res.statusCode !== 200) return null;
    return JSON.parse(res.body).updatedAt;
}
exports.refreshPublished = refreshPublished;
