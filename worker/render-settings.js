/* The settings the automatic 🎬 recorder (scripts/render-job.mjs) records someone's replays with:
   a skin per mode, the view (遊戲畫面 / 自訂) and the custom HUD layouts. On the website they are
   synced from the visitor's own browser (js/replay/render-sync.js, signed in with osu!); in
   Discord, /render-skin sets a skin (netlify/functions/discord-interactions.js).

   R2_SKIN_BACKUPS, one folder per owner: render/osu-{osu id}/ (the website) or render/dc-{discord id}/
   (/render-skin):
     set.json         { at, modes: { "0".."3": { sha, name, size, at } | { none: true, at } },
                        prefs?, layouts?: { "0".."3": string } }  (prefs and layouts from the website only)
     skin-{sha}.osk   each skin once, however many modes use it
   A recording uses, per mode, whichever owner changed it last (the osu! account /link names, and
   the Discord user who pressed 🎬); "none" is the default skin, chosen on purpose.

   The website's API (/.netlify/functions/render-settings, signed in: Authorization Bearer <site token>):
     GET                     { set, have: [sha…] }
     PUT  ?sha=<64 hex>      the raw .osk (at most MAX_SKIN), kept once
     POST { modes, prefs, layouts }   the new set; skins nothing uses any more are deleted
     DELETE                  everything of this owner */
const { verifyAuthToken } = require('../netlify/functions/_auth-token');

const MAX_SKIN = 100 * 1024 * 1024;
const MAX_LAYOUT = 200 * 1024;
const MODES = ['0', '1', '2', '3'];
const PREF_KEYS = { hud: 's', music: 'n', fx: 'n', cursorScale: 'n', meterScale: 'n', scroll: 'n', dim: 'n', ignoreMapSkin: 'b', bgVideo: 'b', cmpSound: 's', bgBlur: 'n', parallax: 'b', border: 'b', board: 'b', comboBurst: 'b' };

const dir = (owner) => `render/${owner}/`;
const skinPath = (owner, sha) => `${dir(owner)}skin-${sha}.osk`;
const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function readSet(bucket, owner) {
    try { const o = await bucket.get(`${dir(owner)}set.json`); return o ? await o.json() : null; } catch { return null; }
}
async function writeSet(bucket, owner, set) {
    await bucket.put(`${dir(owner)}set.json`, JSON.stringify(set), { httpMetadata: { contentType: 'application/json' } });
}
async function listShas(bucket, owner) {
    const out = [];
    let cursor;
    do {
        const l = await bucket.list({ prefix: `${dir(owner)}skin-`, cursor });
        for (const o of l.objects) { const m = /skin-([a-f0-9]{64})\.osk$/.exec(o.key); if (m) out.push(m[1]); }
        cursor = l.truncated ? l.cursor : null;
    } while (cursor);
    return out;
}
// deletes the skins the set no longer names
async function prune(bucket, owner, set) {
    const used = new Set(MODES.map((m) => set.modes && set.modes[m] && set.modes[m].sha).filter(Boolean));
    for (const sha of await listShas(bucket, owner)) if (!used.has(sha)) await bucket.delete(skinPath(owner, sha)).catch(() => {});
}

// only known settings, in range: the recorder puts them into its browser
function cleanPrefs(p) {
    if (!p || typeof p !== 'object') return undefined;
    const out = {};
    for (const [k, type] of Object.entries(PREF_KEYS)) {
        const v = p[k];
        if (type === 'n' && typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1000) out[k] = v;
        if (type === 'b' && typeof v === 'boolean') out[k] = v;
        if (type === 's' && typeof v === 'string' && v.length <= 20) out[k] = v;
    }
    if (out.hud !== 'game') out.hud = 'custom';
    return out;
}
function cleanLayouts(l) {
    if (!l || typeof l !== 'object') return undefined;
    const out = {};
    for (const m of MODES) if (typeof l[m] === 'string' && l[m].length <= MAX_LAYOUT) { try { JSON.parse(l[m]); out[m] = l[m]; } catch { /* skip */ } }
    return out;
}

// the website's API
async function serveRenderSettings(request, env) {
    const bucket = env.R2_SKIN_BACKUPS;
    if (!bucket) return json(503, { error: 'Storage unavailable' });
    const auth = /^Bearer (.+)$/.exec(request.headers.get('authorization') || '');
    const user = auth ? verifyAuthToken(auth[1]) : null;
    if (!user) return json(401, { error: 'Sign in with osu! first' });
    const owner = `osu-${user.id}`;
    const url = new URL(request.url);

    if (request.method === 'GET') return json(200, { set: await readSet(bucket, owner), have: await listShas(bucket, owner) });

    if (request.method === 'PUT') {
        const sha = url.searchParams.get('sha') || '';
        if (!/^[a-f0-9]{64}$/.test(sha)) return json(400, { error: 'Bad sha' });
        const len = Number(request.headers.get('content-length') || 0);
        if (!len) return json(411, { error: 'Length required' });
        if (len > MAX_SKIN) return json(413, { error: 'Too big', max: MAX_SKIN });
        if ((await listShas(bucket, owner)).length >= 8 && !(await bucket.head(skinPath(owner, sha)))) return json(429, { error: 'Too many skins' });
        await bucket.put(skinPath(owner, sha), request.body, { httpMetadata: { contentType: 'application/zip' } });
        return json(200, { ok: true });
    }

    if (request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== 'object') return json(400, { error: 'Bad body' });
        const now = Date.now();
        const old = (await readSet(bucket, owner)) || { modes: {} };
        const have = new Set(await listShas(bucket, owner));
        const modes = {};
        for (const m of MODES) {
            const v = body.modes && body.modes[m];
            if (v && v.sha) {
                if (!/^[a-f0-9]{64}$/.test(v.sha) || !have.has(v.sha)) return json(400, { error: `Skin for mode ${m} not uploaded` });
                const same = old.modes[m] && old.modes[m].sha === v.sha;
                modes[m] = { sha: v.sha, name: String(v.name || 'skin').slice(0, 80), size: Number(v.size) || 0, at: same ? old.modes[m].at : now };
            } else {
                modes[m] = { none: true, at: old.modes[m] && old.modes[m].none ? old.modes[m].at : now };
            }
        }
        const set = { at: now, modes, prefs: cleanPrefs(body.prefs), layouts: cleanLayouts(body.layouts) };
        await writeSet(bucket, owner, set);
        await prune(bucket, owner, set);
        return json(200, { ok: true, set });
    }

    if (request.method === 'DELETE') {
        let cursor;
        do {
            const l = await bucket.list({ prefix: dir(owner), cursor });
            for (const o of l.objects) await bucket.delete(o.key).catch(() => {});
            cursor = l.truncated ? l.cursor : null;
        } while (cursor);
        return json(200, { ok: true });
    }
    return json(405, { error: 'Method not allowed' });
}

/* What a recording uses for mode m: from the owners given (later changes win, per mode).
   -> { skin: { owner, sha, name } | null, from: 'site' | 'discord' | null } */
function pickSkin(sets, m) {
    let best = null;
    for (const [owner, set] of sets) {
        const v = set && set.modes && set.modes[m];
        if (v && (!best || v.at > best.v.at)) best = { owner, v };
    }
    if (!best || best.v.none) return { skin: null, from: best ? (best.owner.startsWith('dc-') ? 'discord' : 'site') : null };
    return { skin: { owner: best.owner, sha: best.v.sha, name: best.v.name, size: best.v.size || 0 }, from: best.owner.startsWith('dc-') ? 'discord' : 'site' };
}
// the owners a render job (or a Discord user) reads: the linked osu! account's, then the Discord user's
async function ownerSets(bucket, osuId, discordId) {
    const owners = [osuId ? `osu-${osuId}` : null, discordId ? `dc-${discordId}` : null].filter(Boolean);
    return Promise.all(owners.map(async (o) => [o, await readSet(bucket, o)]));
}

module.exports = { serveRenderSettings, readSet, writeSet, prune, pickSkin, ownerSets, skinPath, dir, MAX_SKIN, MODES };
