/* The pictures of the Discord bot's /top and /profile (netlify/functions/_bot-cards.js; drawn by js/bot-card.js):
 *   POST /bot-card/draw?job=          Cloudflare Browser Rendering opens /bot-card?job=<job> and waits until it is done;
 *                                     when it can't, GitHub Actions does (.github/workflows/bot-card.yml)
 *   GET  /bot-card/job?job=           what to draw (never the Discord token)
 *   GET  /bot-card/scores?job=&o=0|100  the player's best scores, passed through from osu! unread
 *   GET  /bot-card/img?job=&k=avatar|cover  the player's own pictures, from this origin (a canvas can't read them otherwise)
 *   POST /bot-card/put?job=&f=<name>  one finished picture (only the names the job lists)
 *   POST /bot-card/done?job=[&last=1] edit the Discord message
 *   POST /bot-card/end?job=  ·  GET /bot-card/state?job=   the page has ended: GitHub's machine waits for this
 *   POST /bot-card/claim?ticket=      GitHub's workflow (its OIDC token) changes its ticket, once, for the job id
 *   GET  /bot-card/p/<name>.webp      the pictures, for Discord
 * The job id, 128 random bits, is the only key; a job is refused after 15 minutes (as long as Discord's token). */
const B = require('../netlify/functions/_bot-cards');
const video = require('./replay-video');
const { getOsuToken } = require('../netlify/functions/_osu-auth');
const { runWithEnv } = require('../netlify/functions/_cf-env');
const { runWithLocale, setLocale } = require('../netlify/functions/_discord-i18n');

const matchBotCards = (pathname) => pathname.startsWith('/bot-card/');
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const JOB_MS = 15 * 60 * 1000, MAX_PIC = 900 * 1024;
const IMG_HOST = /(^|\.)(ppy\.sh|akatsuki\.gg|mamesosu\.net)$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Cloudflare said no: the next cards go straight to GitHub for a while, without asking it (and waiting) again
let busyUntil = 0;

async function browse(env, page) {
    if (!env.CF_ACCOUNT_ID || !env.CF_BROWSER_TOKEN || Date.now() < busyUntil) return false;
    const body = JSON.stringify({
        url: page, viewport: { width: 800, height: 600 },
        gotoOptions: { waitUntil: 'domcontentloaded', timeout: 12000 },
        waitForSelector: { selector: '#bot-card[data-ready]', timeout: 40000 },
    });
    const ask = (product) => fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/${product}/content`, {
        method: 'POST', headers: { Authorization: `Bearer ${env.CF_BROWSER_TOKEN}`, 'Content-Type': 'application/json' }, body,
    });
    for (let i = 0; ; i++) {
        let r = await ask('browser-rendering');
        if (r.status === 404) r = await ask('browser-run');
        if (r.ok) { await r.arrayBuffer().catch(() => null); return true; }
        const why = (await r.text().catch(() => '')).slice(0, 300);
        console.error('bot card browser:', r.status, why);
        // too many in a short time (not the day's minutes, whose wait is hours): once more
        const wait = Number(r.headers.get('retry-after')) || 10;
        if (r.status !== 429 || i > 0 || wait > 15) { if (r.status === 429) busyUntil = Date.now() + 10 * 60 * 1000; return false; }
        await sleep(wait * 1000);
    }
}

async function serveBotCards(request, env, url, ctx) {
    const what = url.pathname.slice('/bot-card/'.length);
    const r2 = env.R2_REPLAYS;
    if (!r2) return json(503, { error: 'no storage' });

    if (what.startsWith('p/')) {
        const name = what.slice(2).replace(/\.webp$/, '');
        const obj = B.FILE.test(name) ? await r2.get(B.picKey(name)) : null;
        if (!obj) return json(404, { error: 'not found' });
        return new Response(obj.body, { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff' } });
    }

    if (what === 'claim' && request.method === 'POST') {
        const ticket = url.searchParams.get('ticket') || '';
        if (!B.JOB_ID.test(ticket)) return json(400, { error: 'bad ticket' });
        if (!(await video.isWorkflow(request, 'hanabi-card', B.CARD_WORKFLOW))) return json(403, { error: 'only the card workflow' });
        const o = await r2.get(B.ticketKey(ticket));
        const c = o ? await o.json() : null;
        const j = c ? await r2.get(B.jobKey(c.job)) : null;
        if (!j) return json(404, { error: 'no such ticket' });
        await r2.delete(B.ticketKey(ticket));
        const { page } = await j.json();
        return json(200, { job: c.job, cjk: page.kind === 'profile' && /^(zh|ja|ko)/.test(page.lang) });
    }

    const id = url.searchParams.get('job') || '';
    if (!B.JOB_ID.test(id)) return json(400, { error: 'bad job' });
    const obj = await r2.get(B.jobKey(id));
    const job = obj ? await obj.json() : null;
    if (!job || Date.now() - job.at > JOB_MS) return json(404, { error: 'no such job' });
    const spoken = (fn) => runWithEnv(env, ctx, () => runWithLocale(() => { setLocale(job.locale || 'en'); return fn(); }));
    const finish = (last) => spoken(() => B.finishJob(env, job, last));

    if (request.method === 'GET') {
        if (what === 'job') return json(200, job.page);
        if (what === 'state') return json(200, { state: (await r2.head(B.endKey(id))) ? 'ended' : 'drawing' });
        if (what === 'scores' && job.osuUser) {
            const token = await runWithEnv(env, ctx, () => getOsuToken());
            const o = url.searchParams.get('o') === '100' ? 100 : 0;
            const r = await fetch(`https://osu.ppy.sh/api/v2/users/${job.osuUser}/scores/best?mode=${job.mode}&limit=100&offset=${o}`, { headers: { Authorization: `Bearer ${token}`, 'x-api-version': '20240529' } });
            return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
        }
        if (what === 'img') {
            let src = null;
            try { src = new URL((job.img || {})[url.searchParams.get('k')] || ''); } catch { /* none */ }
            if (!src || src.protocol !== 'https:' || !IMG_HOST.test(src.hostname)) return json(404, { error: 'no picture' });
            const r = await fetch(src, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HanabiOsuSite/1.0; +https://osu.hanabirn.xyz/)' } });
            const type = r.headers.get('content-type') || '';
            if (!r.ok || !type.startsWith('image/')) return json(404, { error: 'no picture' });
            return new Response(r.body, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
        }
        return json(404, { error: 'not found' });
    }
    if (request.method !== 'POST') return json(405, { error: 'GET or POST' });

    if (what === 'put') {
        const f = url.searchParams.get('f') || '';
        if (!B.FILE.test(f) || !(job.names || []).includes(f)) return json(403, { error: 'not in this job' });
        if (Number(request.headers.get('content-length')) > MAX_PIC) return json(413, { error: 'too large' });
        const pic = await request.arrayBuffer();
        const h = new Uint8Array(pic.slice(0, 12)), tag = (a) => String.fromCharCode(...h.slice(a, a + 4));
        if (pic.byteLength > MAX_PIC || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return json(400, { error: 'not a WebP' });
        await r2.put(B.picKey(f), pic, { httpMetadata: { contentType: 'image/webp' } });
        return json(200, { ok: true });
    }
    if (what === 'done') { await finish(url.searchParams.get('last') === '1'); return json(200, { ok: true }); }
    if (what === 'end') { await r2.put(B.endKey(id), '1'); return json(200, { ok: true }); }
    if (what === 'draw') {
        const work = (async () => { if (await browse(env, `${job.origin}/bot-card?job=${id}`)) return; if (!(await spoken(() => B.drawOnGithub(env, id, job)))) await finish(true); })().catch((e) => console.error('bot card:', e && (e.stack || e)));
        if (ctx && ctx.waitUntil) ctx.waitUntil(work);
        await work;
        return json(200, { ok: true });
    }
    return json(404, { error: 'not found' });
}

module.exports = { matchBotCards, serveBotCards };
