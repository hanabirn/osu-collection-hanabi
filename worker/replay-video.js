/* 重播影片：Discord 機器人的 🎬 Render。
   流程：機器人在 KV 建一筆工作（render-job:{id}，見 discord-interactions.js
   startRender）→ 請求者打開 /?render={id}，瀏覽器把重播錄成 mp4
   （js/replay/player.js renderVideo）→ 分段上傳到 R2 osu-replays 的
   video/{id}.mp4 → 完成時機器人把影片網址貼回原頻道，Discord 會直接播放。
   影片 30 天後由 R2 lifecycle（prefix video/）自動刪除。

   /.netlify/functions/replay-render?job=ID                 GET   工作內容
                                    &action=start           POST  開始分段上傳
                                    &action=part&n=1        PUT   一段（原始位元組）
                                    &action=complete        POST  {parts, meta} 完成並貼到 Discord
   /video/{id}.mp4                                          GET   影片（支援 Range） */

const ID_RE = /^[a-f0-9]{32}$/;
const VIDEO_RE = /^\/video\/([a-f0-9]{32})\.mp4$/;
const MAX_PART = 64 * 1024 * 1024;     // Workers 的請求本文上限之內
const MAX_PARTS = 64;                  // 錄影機一段 16MB：最多約 1GB（6 Mbps 下 5 分半的影片就超過 12 段，2026-12-13 「Bad part」）
const JOB_TTL = 24 * 3600;
const PAGE_RE = /^[/]v[/]([a-f0-9]{32})[/]?$/;
const THUMB_RE = /^[/]video[/]([a-f0-9]{32})[.]jpg$/;
const MAX_THUMB = 2 * 1024 * 1024;

const json = (status, body) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});

const jobKey = (id) => `render-job:${id}`;
const RS = require('../netlify/functions/_render-status');
const RSET = require('./render-settings');

/* The automatic recorder (.github/workflows/render.yml on main) proves itself with GitHub's own OIDC
   token (RS256, checked against GitHub's published keys): no password to keep anywhere. */
const OIDC_ISS = 'https://token.actions.githubusercontent.com';
const OIDC_AUD = 'hanabi-render';
let jwks = null, jwksAt = 0;
const b64u = (x) => Uint8Array.from(atob(x.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((x.length + 3) % 4)), (c) => c.charCodeAt(0));
async function githubKey(kid, fresh) {
    if (fresh || !jwks || Date.now() - jwksAt > 3600e3) {
        const r = await fetch(`${OIDC_ISS}/.well-known/jwks`);
        if (r.ok) { jwks = (await r.json()).keys || []; jwksAt = Date.now(); }
    }
    return (jwks || []).find((k) => k.kid === kid) || null;
}
/* a request from this repo's workflow file (on main), by its OIDC token for the audience: the recorder,
   and the /skill card (worker/skill-card-job.js) */
async function isWorkflow(request, aud, workflow) {
    try {
        const h = request.headers.get('authorization') || '';
        const parts = h.startsWith('Bearer ') ? h.slice(7).split('.') : [];
        if (parts.length !== 3) return false;
        const dec = (x) => JSON.parse(new TextDecoder().decode(b64u(x)));
        const head = dec(parts[0]), pl = dec(parts[1]);
        if (head.alg !== 'RS256' || pl.iss !== OIDC_ISS || pl.aud !== aud || pl.repository !== RS.REPO) return false;
        if (pl.workflow_ref !== `${RS.REPO}/.github/workflows/${workflow}@refs/heads/main`) return false;
        if (!pl.exp || pl.exp * 1000 < Date.now()) return false;
        const jwk = (await githubKey(head.kid)) || (await githubKey(head.kid, true));
        if (!jwk) return false;
        const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
        return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    } catch { return false; }
}
const isRecorder = (request) => isWorkflow(request, OIDC_AUD, RS.WORKFLOW);

// the status message: its id (asked once, while the interaction's token lasts), then edited with the bot token
async function readStatus(env, id) { try { return await env.KV_RESP_CACHE.get(RS.statusKey(id), 'json'); } catch { return null; } }
const saveStatus = (env, id, st) => env.KV_RESP_CACHE.put(RS.statusKey(id), JSON.stringify(st), { expirationTtl: JOB_TTL });
const tokenFresh = (job) => job.appId && job.token && Date.now() - job.created < 14.5 * 60 * 1000;
async function editStatus(env, job, id, st, origin) {
    const body = JSON.stringify(RS.statusMessage(st, id, origin, job.lang));
    if (!st.msg && tokenFresh(job)) {
        const r = await fetch(`https://discord.com/api/v10/webhooks/${job.appId}/${job.token}/messages/@original`).catch(() => null);
        if (r && r.ok) { st.msg = (await r.json()).id; await saveStatus(env, id, st); }
    }
    if (st.msg && env.DISCORD_BOT_TOKEN && job.channelId) {
        const r = await fetch(`https://discord.com/api/v10/channels/${job.channelId}/messages/${st.msg}`, {
            method: 'PATCH', headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' }, body,
        }).catch(() => null);
        if (r && r.ok) return true;
    }
    // where the bot isn't in the server (a user-installed app): the interaction's own message, while its token lasts
    if (tokenFresh(job)) {
        const r = await fetch(`https://discord.com/api/v10/webhooks/${job.appId}/${job.token}/messages/@original`, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body,
        }).catch(() => null);
        return !!(r && r.ok);
    }
    return false;
}
async function readJob(env, id) {
    if (!ID_RE.test(id || '') || !env.KV_RESP_CACHE) return null;
    try { return await env.KV_RESP_CACHE.get(jobKey(id), 'json'); } catch { return null; }
}
const saveJob = (env, id, job) => env.KV_RESP_CACHE.put(jobKey(id), JSON.stringify(job), { expirationTtl: JOB_TTL });

function matchVideoPage(pathname) {
    const m = PAGE_RE.exec(pathname);
    return m ? m[1] : null;
}

/* /v/{id}: a page for the video with Open Graph video tags (as o!rdr's links
   have), so Discord shows it as a video embed with the map's cover, rather
   than the small player it gives a bare .mp4 link. In a browser it is just
   the video. */
// as o!rdr's: "[6.16 ⭐] PLAYER | Artist - Title [Diff] +MODS 72.55%"
function titleOf(meta) {
    return meta.title
        ? `${meta.stars ? `[${Number(meta.stars).toFixed(2)} ⭐] ` : ''}${meta.player || ''}${meta.playerB ? ` 🆚 ${meta.playerB}` : ''} | ${meta.artist ? `${meta.artist} - ` : ''}${meta.title} [${meta.version || ''}]${meta.mods ? ` +${meta.mods}` : ''}${Number.isFinite(meta.acc) ? ` ${(meta.acc * 100).toFixed(2)}%` : ''}${meta.playerB && Number.isFinite(meta.accB) ? ` / ${(meta.accB * 100).toFixed(2)}%` : ''}`
        : 'osu! replay';
}

// the video's own size, from its header (the moov box sits at the start: fastStart)
async function videoSize(env, id, key = `video/${id}.mp4`) {
    try {
        const o = await env.R2_REPLAYS.get(key, { range: { offset: 0, length: 65536 } });
        const b = new Uint8Array(await o.arrayBuffer());
        for (let i = 0; i + 92 < b.length; i++) {
            if (b[i] !== 0x74 || b[i + 1] !== 0x6b || b[i + 2] !== 0x68 || b[i + 3] !== 0x64) continue; // 'tkhd'
            const v = new DataView(b.buffer, b.byteOffset + i);
            const w = v.getUint32(80) / 65536, h = v.getUint32(84) / 65536;
            if (w > 0 && h > 0) return { w: Math.round(w), h: Math.round(h) };
        }
    } catch { /* unknown */ }
    return null;
}

async function serveVideoPage(request, env, url) {
    const id = matchVideoPage(url.pathname);
    const head = id && env.R2_REPLAYS ? await env.R2_REPLAYS.head(`video/${id}.mp4`) : null;
    if (!head) return new Response('not found', { status: 404 });
    // the meta sits in R2 next to the video (written before the link is posted, and R2
    // reads are at once consistent; KV could still answer with the old job)
    let meta = {};
    try { const o = await env.R2_REPLAYS.get(`video/${id}.json`); if (o) meta = await o.json(); } catch { /* none */ }
    if (!meta.title) { const job = await readJob(env, id); meta = (job && job.meta) || {}; }
    const thumb = await env.R2_REPLAYS.head(`video/${id}.jpg`).catch(() => null);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const video = `${url.origin}/video/${id}.mp4`;
    const title = titleOf(meta);
    const vw = Number(meta.w) || 1280, vh = Number(meta.h) || 720;
    const desc = 'Hanabi';
    const image = thumb ? `${url.origin}/video/${id}.jpg` : meta.setId ? `https://assets.ppy.sh/beatmaps/${Number(meta.setId)}/covers/card@2x.jpg` : `${url.origin}/assets/icons/icon-512.png`;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:site_name" content="Hanabi">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="video.other">
<meta property="og:url" content="${esc(`${url.origin}/v/${id}`)}">
<meta property="og:image" content="${esc(image)}">${thumb ? '\n<meta property="og:image:width" content="1280">\n<meta property="og:image:height" content="720">' : ''}
<meta property="og:video" content="${esc(video)}">
<meta property="og:video:url" content="${esc(video)}">
<meta property="og:video:secure_url" content="${esc(video)}">
<meta property="og:video:type" content="video/mp4">
<meta property="og:video:width" content="${vw}">
<meta property="og:video:height" content="${vh}">
<meta name="theme-color" content="#f472b6">
<style>html,body{margin:0;height:100%;background:#000}video{width:100%;height:100%}</style>
</head><body><video src="${esc(video)}" controls autoplay playsinline></video></body></html>`;
    return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}

function matchThumb(pathname) {
    const m = THUMB_RE.exec(pathname);
    return m ? m[1] : null;
}

// /video/{id}.jpg: the frame of play the link preview shows
async function serveThumb(request, env, url) {
    const id = matchThumb(url.pathname);
    const obj = id && env.R2_REPLAYS ? await env.R2_REPLAYS.get(`video/${id}.jpg`) : null;
    if (!obj) return new Response('not found', { status: 404 });
    return new Response(obj.body, { status: 200, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*' } });
}

function matchVideo(pathname) {
    const m = VIDEO_RE.exec(pathname);
    return m ? m[1] : null;
}

async function serveVideo(request, env, url) {
    const id = matchVideo(url.pathname);
    if (!id || !env.R2_REPLAYS) return new Response('not found', { status: 404 });
    return serveR2(request, env, `video/${id}.mp4`, 'video/mp4', 86400);
}

/* 使用手冊的影片教學 (js/howto-video.js): one clip per feature, kept in R2 under
   howto/<lang>/ (uploaded with the site, never expires).
   /howto-video/<lang>/<name>.mp4 | .jpg | index.json */
const HOWTO_RE = /^\/howto-video\/([a-z]{2}(?:-[A-Za-z]{2,4})?)\/([a-z0-9-]+\.(mp4|jpg|json))$/;
const HOWTO_TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg', json: 'application/json' };
const matchHowto = (pathname) => HOWTO_RE.test(pathname);
async function serveHowto(request, env, url) {
    const m = HOWTO_RE.exec(url.pathname);
    if (!m || !env.R2_REPLAYS) return new Response('not found', { status: 404 });
    return serveR2(request, env, `howto/${m[1]}/${m[2]}`, HOWTO_TYPES[m[3]], m[3] === 'json' ? 600 : 604800);
}

// an R2 object, with byte ranges (a video's player seeks with them)
async function serveR2(request, env, key, type, maxAge) {
    const range = request.headers.get('range');
    let r2Range;
    if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
        if (m) {
            if (m[1] === '' && m[2] !== '') r2Range = { suffix: Number(m[2]) };
            else if (m[1] !== '') r2Range = m[2] === '' ? { offset: Number(m[1]) } : { offset: Number(m[1]), length: Number(m[2]) - Number(m[1]) + 1 };
        }
    }
    const obj = request.method === 'HEAD' ? await env.R2_REPLAYS.head(key) : await env.R2_REPLAYS.get(key, r2Range ? { range: r2Range } : undefined);
    if (!obj) return new Response('not found', { status: 404 });
    const headers = new Headers({
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Cache-Control': `public, max-age=${maxAge}`,
        'Access-Control-Allow-Origin': '*',
    });
    const size = obj.size;
    if (request.method === 'HEAD') { headers.set('Content-Length', String(size)); return new Response(null, { status: 200, headers }); }
    if (r2Range && obj.range) {
        const start = obj.range.offset != null ? obj.range.offset : size - obj.range.suffix;
        const len = obj.range.length != null ? obj.range.length : size - start;
        headers.set('Content-Range', `bytes ${start}-${start + len - 1}/${size}`);
        headers.set('Content-Length', String(len));
        return new Response(obj.body, { status: 206, headers });
    }
    headers.set('Content-Length', String(size));
    return new Response(obj.body, { status: 200, headers });
}

// the message that brings the video into the channel the button was pressed in
/* Only the first finished recording is posted (2026-12-13: the automatic recorder and the presser's own
   browser finished together and both posted). The job lives in KV, which another edge can read up to a minute
   late, so the claim is an R2 object (R2 is strongly consistent), put only if it isn't there yet. */
async function claimPost(env, id) {
    const key = `video/${id}.posted`;
    try { if (await env.R2_REPLAYS.head(key)) return false; } catch { /* go on */ }
    try { return (await env.R2_REPLAYS.put(key, String(Date.now()), { onlyIf: new Headers({ 'If-None-Match': '*' }) })) !== null; } catch { return true; }
}

async function postToDiscord(env, job, pageUrl, replyTo) {
    // the /v/ page: Discord turns its Open Graph tags into a video embed (map,
    // player and mods in its title), larger than the player a bare .mp4 gets
    const msg = { content: `${pageUrl} 🎬 <@${job.userId}>`, allowed_mentions: { users: [String(job.userId)], replied_user: false } };
    const body = JSON.stringify(msg);
    // the bot's own message in the channel (works however long the render took); with the automatic
    // recorder, a reply to its "Render status" message (as Bathbot's)
    if (env.DISCORD_BOT_TOKEN && job.channelId) {
        const res = await fetch(`https://discord.com/api/v10/channels/${job.channelId}/messages`, {
            method: 'POST',
            headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
            body: replyTo ? JSON.stringify({ ...msg, message_reference: { message_id: replyTo, fail_if_not_exists: false } }) : body,
        }).catch(() => null);
        if (res && res.ok) {
            const m = await res.json().catch(() => ({}));
            return { at: `https://discord.com/api/v10/channels/${job.channelId}/messages/${m.id}`, headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}` } };
        }
    }
    // where the bot isn't in the server (a user-installed app): a follow-up to the
    // interaction, while its token lasts (15 minutes)
    if (job.appId && job.token && Date.now() - job.created < 14.5 * 60 * 1000) {
        const hook = `https://discord.com/api/v10/webhooks/${job.appId}/${job.token}`;
        const res = await fetch(`${hook}?wait=true`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
        }).catch(() => null);
        if (res && res.ok) {
            const m = await res.json().catch(() => ({}));
            return { at: `${hook}/messages/${m.id}`, headers: {} };
        }
    }
    return null;
}

/* The preview's safety net (2026-12-17): Discord makes the video preview once, when the link is posted, and
   leaves only the bare link when it can't read the video in time (seen with a 147 MB one). About 20 s later
   the message is read again; with no preview, it gets a card of its own: the title, a frame of the play
   (or the map's cover) and the link to the video page. */
async function ensurePreview(where, pageUrl, meta, image) {
    await new Promise((ok) => setTimeout(ok, 20000));
    const r = await fetch(where.at, { headers: where.headers }).catch(() => null);
    if (!r || !r.ok) return 'unread';
    const m = await r.json().catch(() => null);
    if (!m || (m.embeds && m.embeds.length)) return 'has preview';
    const card = { title: titleOf(meta).slice(0, 256), url: pageUrl, color: 0xf472b6, image: { url: image }, footer: { text: 'Hanabi · ▶ osu! replay' } };
    const e = await fetch(where.at, {
        method: 'PATCH', headers: { ...where.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ embeds: [card] }),
    }).catch(() => null);
    return e && e.ok ? 'card added' : `card failed ${e && e.status}`;
}

async function serveRenderApi(request, env, url, ctx) {
    const id = url.searchParams.get('job') || '';
    const action = url.searchParams.get('action') || '';
    const job = await readJob(env, id);
    if (!job) return json(404, { error: 'No such render (links last a day)' });
    const key = `video/${id}.mp4`;
    const origin = `${url.protocol}//${url.host}`;

    if (request.method === 'GET' && !action) {
        return json(200, { scoreId: job.scoreId, scoreIdB: job.scoreIdB || null, mode: job.mode, status: job.status, video: job.status === 'done' ? `${origin}/video/${id}.mp4` : null });
    }
    if (!env.R2_REPLAYS) return json(503, { error: 'Storage unavailable' });
    if (job.status === 'done') return json(409, { error: 'Already rendered', video: `${origin}/video/${id}.mp4` });
    // the automatic recorder and the visitor's own browser may both be at it: each has its own upload
    const recorder = await isRecorder(request);
    const who = recorder ? 'gha' : 'web';
    job.uploads = job.uploads || {};
    const uploadId = job.uploads[who] || (who === 'web' ? job.uploadId : null);

    // the presser's recording skin (/render-skin, discord-interactions.js), for the recorder only
    // settings: the view and the custom HUD layouts synced from the website (render-settings.js), before the page opens
    // also for the presser's own browser (js/replay/render-job.js): the 自訂 view is recorded there, with the layouts
    // synced for Discord rather than whatever that browser holds (owner 2026-12-18: the synced layout wasn't used)
    if (action === 'settings' && request.method === 'GET') {
        const set = env.R2_SKIN_BACKUPS && job.osuId ? await RSET.readSet(env.R2_SKIN_BACKUPS, `osu-${job.osuId}`) : null;
        return json(200, { prefs: (set && set.prefs) || null, layouts: (set && set.layouts) || null, at: (set && set.at) || null });
    }
    // skin&mode=N: the skin for the replay's mode (the website's or /render-skin's, whichever changed last)
    // also for the presser's own browser (owner 2026-12-18: record with the synced skin there too); &info=1: only its
    // name and size, so a browser that already has it doesn't download it again
    if (action === 'skin' && request.method === 'GET') {
        const m = String(url.searchParams.get('mode') || '');
        if (!env.R2_SKIN_BACKUPS || !RSET.MODES.includes(m)) return new Response(null, { status: 204 });
        const { skin } = RSET.pickSkin(await RSET.ownerSets(env.R2_SKIN_BACKUPS, job.osuId, job.userId), m);
        if (url.searchParams.get('info')) return skin ? json(200, { name: skin.name || '', size: skin.size || 0, sha: skin.sha }) : new Response(null, { status: 204 });
        const obj = skin ? await env.R2_SKIN_BACKUPS.get(RSET.skinPath(skin.owner, skin.sha)) : null;
        if (!obj) return new Response(null, { status: 204 });
        return new Response(obj.body, { headers: { 'Content-Type': 'application/zip', 'Content-Length': String(obj.size), 'X-Skin-Name': encodeURIComponent(skin.name || '') } });
    }
    // the recorder's progress → the status message
    if (action === 'progress' && request.method === 'POST') {
        if (!recorder) return json(403, { error: 'Recorder only' });
        const d = await request.json().catch(() => ({}));
        const st = (await readStatus(env, id)) || {};
        if (st.step === 'done') return json(200, { ok: true });
        const pct = typeof d.pct === 'number' ? Math.max(0, Math.min(1, d.pct)) : null;
        // method A: up to 4 machines record a piece each (scripts/render-job.mjs PART/PARTS): the step never goes
        // back, and the % is the pieces' average
        const parts = Number.isInteger(d.parts) && d.parts > 1 && d.parts <= 8 && Number.isInteger(d.part) && d.part >= 0 && d.part < d.parts ? d.parts : 0;
        const was = RS.STEPS.indexOf(st.step);
        const want = RS.STEPS.includes(d.step) ? d.step : st.step || 'score';
        st.step = parts && was > RS.STEPS.indexOf(want) ? st.step : want;
        if (parts && st.step === 'render') {
            st.pp = { ...(st.pp || {}), [d.part]: pct || 0 };
            let sum = 0; for (let k = 0; k < parts; k++) sum += st.pp[k] || 0;
            st.pct = sum / parts;
        } else st.pct = pct;
        st.error = d.error ? String(d.error).slice(0, 200) : null;
        if (typeof d.skin === 'string') st.skin = d.skin.slice(0, 80); // the recorder says which skin it used
        st.at = Date.now();
        await saveStatus(env, id, st);
        await editStatus(env, job, id, st, origin);
        return json(200, { ok: true });
    }

    if (action === 'start' && request.method === 'POST') {
        // each its own multipart upload (they never mix: only the one completed first becomes the video)
        const up = await env.R2_REPLAYS.createMultipartUpload(key, { httpMetadata: { contentType: 'video/mp4' } });
        job.uploads[who] = up.uploadId;
        job.status = 'uploading';
        await saveJob(env, id, job);
        return json(200, { ok: true });
    }
    if (action === 'part' && request.method === 'PUT') {
        const n = Number(url.searchParams.get('n'));
        if (!uploadId || !Number.isInteger(n) || n < 1 || n > MAX_PARTS) return json(400, { error: 'Bad part' });
        const len = Number(request.headers.get('content-length') || 0);
        if (!len || len > MAX_PART) return json(413, { error: 'Part too large' });
        const up = env.R2_REPLAYS.resumeMultipartUpload(key, uploadId);
        const part = await up.uploadPart(n, request.body);
        return json(200, { partNumber: part.partNumber, etag: part.etag });
    }
    if (action === 'thumb' && request.method === 'PUT') {
        const len = Number(request.headers.get('content-length') || 0);
        if (!len || len > MAX_THUMB) return json(413, { error: 'Picture too large' });
        await env.R2_REPLAYS.put(`video/${id}.jpg`, request.body, { httpMetadata: { contentType: 'image/jpeg' } });
        return json(200, { ok: true });
    }
    if (action === 'complete' && request.method === 'POST') {
        if (!uploadId) return json(400, { error: 'Not started' });
        const data = await request.json().catch(() => null);
        const parts = data && Array.isArray(data.parts) ? data.parts.filter((p) => Number.isInteger(p.partNumber) && typeof p.etag === 'string').slice(0, MAX_PARTS) : [];
        if (!parts.length) return json(400, { error: 'No parts' });
        const up = env.R2_REPLAYS.resumeMultipartUpload(key, uploadId);
        // the other one may have finished meanwhile: then this one is dropped
        const again = await readJob(env, id);
        if (again && again.status === 'done') { await up.abort().catch(() => {}); return json(409, { error: 'Already rendered', video: `${origin}/video/${id}.mp4` }); }
        await up.complete(parts);
        const videoUrl = `${origin}/video/${id}.mp4`;
        // the other one finished first (KV above may not show it yet): its video is posted, not this one
        if (!(await claimPost(env, id))) return json(409, { error: 'Already rendered', video: videoUrl });
        job.status = 'done';
        delete job.uploadId; delete job.uploads;
        const m0 = (data && data.meta) || {};
        // kept for the /v/{id} page's preview
        const size = await videoSize(env, id);
        job.meta = { ...(size || {}), playerB: String(m0.playerB || '').slice(0, 40), accB: Number(m0.accB), artist: String(m0.artist || '').slice(0, 80), stars: Number(m0.stars) || 0, title: String(m0.title || '').slice(0, 120), version: String(m0.version || '').slice(0, 80), player: String(m0.player || '').slice(0, 40), mods: String(m0.mods || '').slice(0, 30), acc: Number(m0.acc), setId: Number(m0.setId) || 0 };
        // before the link goes out: Discord reads the page the moment it is posted
        try { await env.R2_REPLAYS.put(`video/${id}.json`, JSON.stringify(job.meta), { httpMetadata: { contentType: 'application/json' } }); } catch { /* the page falls back to the job */ }
        await saveJob(env, id, job);
        // the status message says it is done, and the video is posted as a reply to it
        let st = job.auto ? await readStatus(env, id) : null;
        if (st) { st = { ...st, step: 'done', pct: null, error: null, at: Date.now() }; await saveStatus(env, id, st); await editStatus(env, job, id, st, origin); }
        const pageUrl = `${origin}/v/${id}`;
        const posted = await postToDiscord(env, job, pageUrl, st && st.msg);
        if (posted && ctx && ctx.waitUntil) {
            const thumb = await env.R2_REPLAYS.head(`video/${id}.jpg`).catch(() => null);
            const image = thumb ? `${origin}/video/${id}.jpg` : job.meta.setId ? `https://assets.ppy.sh/beatmaps/${job.meta.setId}/covers/card@2x.jpg` : `${origin}/assets/icons/icon-512.png`;
            ctx.waitUntil(ensurePreview(posted, pageUrl, job.meta, image).then((s) => console.log('影片預覽:', id, s)).catch((err) => console.error('影片預覽檢查失敗:', err?.stack || err)));
        }
        delete job.token; // not needed any more
        await saveJob(env, id, job);
        return json(200, { video: videoUrl, posted: !!posted });
    }
    return json(400, { error: 'Unknown action' });
}

module.exports = { isWorkflow, matchHowto, serveHowto, matchVideo, serveVideo, matchVideoPage, serveVideoPage, matchThumb, serveThumb, serveRenderApi, jobKey, JOB_TTL, serveR2, videoSize };
