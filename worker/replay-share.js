/* Shared replay links (owner 2026-12-18): the replay player's 🔗 分享 uploads the replay, a frame of the play
   and the map's details; the link /r/{id} shows a preview (title + picture) where it is pasted, as in Discord,
   and opens the replay in the site's player.

   POST /.netlify/functions/replay-share   { osr: base64, thumb: base64 JPEG | null, meta }  → { id, url }
   GET  /r/{id}        a page with Open Graph tags; a browser is sent on to /?r={id} (the player)
   GET  /r/{id}.osr    the replay file     GET /r/{id}.jpg   the frame     GET /r/{id}.mp4   the video, if one was added
   A video (owner 2026-12-18: a link that plays inside Discord, as the bot's videos do; Discord shows a player only
   for an .mp4, never an embedded page from a site like ours): the sharer's browser records it (player.js
   renderVideo) and uploads it in parts with the key the POST answered with:
   POST ?action=vstart&id&key · PUT ?action=vpart&id&key&n · POST ?action=vcomplete&id&key { parts }
   · PUT ?action=vthumb&id&key (the picture without the play button)
   Kept in R2 osu-replays under share/, deleted 30 days after the last share (lifecycle rule expire-share-30d,
   owner 2026-12-18; sharing the same replay again stores it again, so its 30 days start over). The id is a hash of the replay itself, so the same replay keeps
   one link. Only real .osr files are kept (the header is checked), at most 4 MB, a frame at most 600 KB. */
const SHARE_RE = /^\/r\/([0-9a-f]{24})(\.osr|\.jpg|\.mp4)?$/;
const V = () => require('./replay-video');
const VPART = 16 * 1024 * 1024, VPARTS = 8; // at most 128 MB (the recording aims at about 90 MB)
const MAX_OSR = 4 * 1024 * 1024;
const MAX_THUMB = 600 * 1024;

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fromB64 = (s) => { const bin = atob(s); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b; };

// an .osr's header: mode 0-3, a version number, then the beatmap's md5 as an osu! string (0x0b, length 32)
function looksLikeOsr(b) {
    if (b.length < 64 || b[0] > 3) return false;
    const version = b[1] | (b[2] << 8) | (b[3] << 16) | (b[4] << 24);
    if (version < 20000000 || version > 40000000) return false;
    if (b[5] !== 0x0b || b[6] !== 32) return false;
    for (let i = 7; i < 39; i++) { const c = b[i]; if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) return false; }
    return true;
}

function cleanMeta(m) {
    const s = (v, n) => String(v == null ? '' : v).slice(0, n);
    const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
    return {
        title: s(m.title, 120), artist: s(m.artist, 80), version: s(m.version, 80), player: s(m.player, 40), mods: s(m.mods, 30),
        mode: num(m.mode), acc: num(m.acc), stars: num(m.stars), setId: Number(m.setId) || 0, combo: num(m.combo),
        counts: s(m.counts, 120), lang: s(m.lang, 8),
    };
}

// as the bot's videos: "[6.16 ⭐] PLAYER | Artist - Title [Diff] +MODS 98.22%"
function titleOf(m) {
    if (!m.title) return 'osu! replay';
    return `${m.stars ? `[${Number(m.stars).toFixed(2)} ⭐] ` : ''}${m.player || ''} | ${m.artist ? `${m.artist} - ` : ''}${m.title} [${m.version || ''}]${m.mods ? ` +${m.mods}` : ''}${Number.isFinite(m.acc) ? ` ${(m.acc * 100).toFixed(2)}%` : ''}`;
}

const MODE_NAME = ['osu!', 'osu!taiko', 'osu!catch', 'osu!mania'];

const matchShare = (pathname) => SHARE_RE.test(pathname);

async function serveShare(request, env, url) {
    const m = SHARE_RE.exec(url.pathname);
    if (!m || !env.R2_REPLAYS) return new Response('not found', { status: 404 });
    const id = m[1];
    if (m[2] === '.mp4') return V().serveR2(request, env, `share/${id}.mp4`, 'video/mp4', 86400);
    if (m[2] === '.osr' || m[2] === '.jpg') {
        const obj = await env.R2_REPLAYS.get(`share/${id}${m[2]}`);
        if (!obj) return new Response('not found', { status: 404 });
        return new Response(obj.body, { status: 200, headers: {
            'Content-Type': m[2] === '.jpg' ? 'image/jpeg' : 'application/x-osu-replay',
            'Cache-Control': 'public, max-age=604800, immutable',
            'Access-Control-Allow-Origin': '*',
        } });
    }
    const metaObj = await env.R2_REPLAYS.get(`share/${id}.json`);
    if (!metaObj) {
        const gone = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hanabi</title></head><body style="background:#1a1020;color:#eee;font:16px system-ui;padding:32px;line-height:1.7"><p>這個重播連結已經過期（分享的重播保留 30 天）。<br>This shared replay has expired (shared replays are kept for 30 days).</p><p><a style="color:#f472b6" href="/?replay">Hanabi replay player</a></p></body></html>`;
        return new Response(gone, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    const meta = await metaObj.json().catch(() => ({}));
    const t = Math.max(0, Math.floor(Number(url.searchParams.get('t')) || 0));
    const target = `/?r=${id}${t ? `&t=${t}` : ''}`;
    const title = titleOf(meta);
    const desc = [MODE_NAME[meta.mode] || '', meta.counts || '', Number.isFinite(meta.combo) && meta.combo ? `${meta.combo}x` : '', '▶ Hanabi replay player'].filter(Boolean).join(' · ');
    const vid = meta.video ? await env.R2_REPLAYS.head(`share/${id}.mp4`).catch(() => null) : null;
    const video = `${url.origin}/r/${id}.mp4`;
    const vTags = vid ? `\n<meta property="og:video" content="${esc(video)}">\n<meta property="og:video:url" content="${esc(video)}">\n<meta property="og:video:secure_url" content="${esc(video)}">\n<meta property="og:video:type" content="video/mp4">\n<meta property="og:video:width" content="${Number(meta.video.w) || 1280}">\n<meta property="og:video:height" content="${Number(meta.video.h) || 720}">` : '';
    const image = meta.thumb ? `${url.origin}/r/${id}.jpg` : meta.setId ? `https://assets.ppy.sh/beatmaps/${meta.setId}/covers/card@2x.jpg` : `${url.origin}/assets/icons/icon-512.png`;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:site_name" content="Hanabi">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="${vid ? 'video.other' : 'website'}">
<meta property="og:url" content="${esc(`${url.origin}/r/${id}`)}">
<meta property="og:image" content="${esc(image)}">${meta.thumb ? '\n<meta property="og:image:width" content="1280">\n<meta property="og:image:height" content="720">' : ''}
<meta name="twitter:card" content="summary_large_image">${vTags}
<meta name="theme-color" content="#f472b6">
<meta http-equiv="refresh" content="0;url=${esc(target)}">
<script>location.replace(${JSON.stringify(target)})</script>
</head><body style="background:#1a1020;color:#eee;font:16px system-ui;padding:24px"><a style="color:#f472b6" href="${esc(target)}">${esc(title)}</a></body></html>`;
    return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

async function serveShareApi(request, env, url) {
    if (!env.R2_REPLAYS) return json(503, { error: 'Storage unavailable' });
    const action = url.searchParams.get('action');
    if (action) return videoApi(request, env, url, action);
    if (request.method !== 'POST') return json(405, { error: 'POST only' });
    if (Number(request.headers.get('content-length') || 0) > 6 * 1024 * 1024) return json(413, { error: 'Too large' });
    const body = await request.json().catch(() => null);
    if (!body || typeof body.osr !== 'string') return json(400, { error: 'No replay' });
    let osr, thumb = null;
    try { osr = fromB64(body.osr); } catch { return json(400, { error: 'Bad replay' }); }
    if (osr.length > MAX_OSR || !looksLikeOsr(osr)) return json(400, { error: 'Not an osu! replay' });
    if (typeof body.thumb === 'string' && body.thumb) {
        try { thumb = fromB64(body.thumb); } catch { thumb = null; }
        if (thumb && (thumb.length > MAX_THUMB || thumb[0] !== 0xff || thumb[1] !== 0xd8)) thumb = null;
    }
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', osr));
    const id = [...hash.slice(0, 12)].map((x) => x.toString(16).padStart(2, '0')).join('');
    // a key only this sharer gets: adding the video needs it
    const key = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const meta = { ...cleanMeta(body.meta || {}), thumb: !!thumb, at: Date.now(), key };
    const had = await env.R2_REPLAYS.head(`share/${id}.osr`).catch(() => null);
    // a video from an earlier share of this replay stays (while R2 still has it)
    if (had) {
        const prev = await (await env.R2_REPLAYS.get(`share/${id}.json`).catch(() => null))?.json().catch(() => null);
        if (prev && prev.video && (await env.R2_REPLAYS.head(`share/${id}.mp4`).catch(() => null))) meta.video = prev.video;
    }
    await env.R2_REPLAYS.put(`share/${id}.osr`, osr, { httpMetadata: { contentType: 'application/x-osu-replay' } });
    // a later share of the same replay may bring a better frame: picture and details follow the latest
    if (thumb) await env.R2_REPLAYS.put(`share/${id}.jpg`, thumb, { httpMetadata: { contentType: 'image/jpeg' } });
    else if (had) {
        // keep the earlier picture, and give it 30 days more too
        const old = await env.R2_REPLAYS.get(`share/${id}.jpg`).catch(() => null);
        if (old) await env.R2_REPLAYS.put(`share/${id}.jpg`, await old.arrayBuffer(), { httpMetadata: { contentType: 'image/jpeg' } });
        meta.thumb = !!old;
    }
    await env.R2_REPLAYS.put(`share/${id}.json`, JSON.stringify(meta), { httpMetadata: { contentType: 'application/json' } });
    return json(200, { id, url: `${url.protocol}//${url.host}/r/${id}`, key, video: !!meta.video });
}

async function videoApi(request, env, url, action) {
    const id = String(url.searchParams.get('id') || '');
    if (!/^[0-9a-f]{24}$/.test(id)) return json(400, { error: 'Bad id' });
    const metaObj = await env.R2_REPLAYS.get(`share/${id}.json`);
    const meta = metaObj ? await metaObj.json().catch(() => null) : null;
    if (!meta || !meta.key || meta.key !== url.searchParams.get('key')) return json(403, { error: 'Not yours' });
    const save = () => env.R2_REPLAYS.put(`share/${id}.json`, JSON.stringify(meta), { httpMetadata: { contentType: 'application/json' } });
    const vkey = `share/${id}.mp4`;
    if (action === 'vstart' && request.method === 'POST') {
        const up = await env.R2_REPLAYS.createMultipartUpload(vkey, { httpMetadata: { contentType: 'video/mp4' } });
        meta.vup = up.uploadId;
        await save();
        return json(200, { ok: true });
    }
    // the picture without the play button (Discord draws its own on a video)
    if (action === 'vthumb' && request.method === 'PUT') {
        const pic = new Uint8Array(await request.arrayBuffer());
        if (pic.length > MAX_THUMB || pic[0] !== 0xff || pic[1] !== 0xd8) return json(400, { error: 'Bad picture' });
        await env.R2_REPLAYS.put(`share/${id}.jpg`, pic, { httpMetadata: { contentType: 'image/jpeg' } });
        if (!meta.thumb) { meta.thumb = true; await save(); }
        return json(200, { ok: true });
    }
    if (action === 'vpart' && request.method === 'PUT') {
        const n = Number(url.searchParams.get('n'));
        if (!meta.vup || !Number.isInteger(n) || n < 1 || n > VPARTS) return json(400, { error: 'Bad part' });
        const len = Number(request.headers.get('content-length') || 0);
        if (!len || len > VPART) return json(413, { error: 'Part too large' });
        const part = await env.R2_REPLAYS.resumeMultipartUpload(vkey, meta.vup).uploadPart(n, request.body);
        return json(200, { partNumber: part.partNumber, etag: part.etag });
    }
    if (action === 'vcomplete' && request.method === 'POST') {
        if (!meta.vup) return json(400, { error: 'Not started' });
        const data = await request.json().catch(() => null);
        const parts = data && Array.isArray(data.parts) ? data.parts.filter((p) => Number.isInteger(p.partNumber) && typeof p.etag === 'string').slice(0, VPARTS) : [];
        if (!parts.length) return json(400, { error: 'No parts' });
        await env.R2_REPLAYS.resumeMultipartUpload(vkey, meta.vup).complete(parts);
        const size = await V().videoSize(env, id, vkey);
        meta.video = { w: (size && size.w) || 1280, h: (size && size.h) || 720, at: Date.now() };
        delete meta.vup;
        await save();
        return json(200, { ok: true, video: `${url.protocol}//${url.host}/r/${id}.mp4` });
    }
    return json(405, { error: 'Bad action' });
}

module.exports = { matchShare, serveShare, serveShareApi, looksLikeOsr };
