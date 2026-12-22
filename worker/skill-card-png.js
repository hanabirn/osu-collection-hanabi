/* The Discord bot's /skill cards as PNG, like score-card-png.js: Cloudflare Browser Rendering opens the site's
 * card-only page (/?radarcard=<player>&m=<0-3>[&vs=<player>][&practice=<skill>]&bare&lang=xx, js/skill-radar.js)
 * and captures it once #sr-card is marked data-ready. The page works the radar out itself (rosu-pp, MinaCalc,
 * Sunny) from the player's top plays, which can take a while for a player nobody has looked at: the maps it
 * reads stay cached for a week, so a second try is quick.
 *
 * Uses the snapshot endpoint (picture and HTML in one call): 練弱項's maps are read from the HTML
 * (data-bid / data-sid) so the bot can link them, and a card the page marked data-ready="error" comes back as
 * its message instead of a picture.
 *
 * GET /skill-card.png?u=<player>&m=<0-3>[&vs=][&practice=][&lang=] answers the PNG (for checking by hand).
 * Needs CF_ACCOUNT_ID and CF_BROWSER_TOKEN, as the score card. */

const LANGS = new Set(['zh', 'zh-Hans', 'en', 'ja', 'ko', 'ru', 'fr', 'es', 'de', 'pl']);
const NAME_RE = /^[A-Za-z0-9 _\-[\]]{1,32}$/;

const matchSkillCardPng = (pathname) => pathname === '/skill-card.png';

function skillCardParams(q) {
    const u = String(q.u || '').trim(), vs = String(q.vs || '').trim();
    if (!NAME_RE.test(u) || (vs && !NAME_RE.test(vs))) return null;
    const m = Math.min(3, Math.max(0, parseInt(q.m, 10) || 0));
    const practice = q.practice === undefined || q.practice === null ? null : String(q.practice).replace(/[^a-z]/g, '').slice(0, 20);
    return { u, vs, m, practice, lang: LANGS.has(q.lang) ? q.lang : 'en' };
}

/* → { png: ArrayBuffer, maps: [{ id, setId }] } or { error: 'not_configured' | 'timeout' | 'failed' | text } */
async function renderSkillCard(env, origin, p, waitMs = 23000) {
    if (!env.CF_ACCOUNT_ID || !env.CF_BROWSER_TOKEN) return { error: 'not_configured' };
    const page = `${origin}/?radarcard=${encodeURIComponent(p.u)}&m=${p.m}${p.vs ? `&vs=${encodeURIComponent(p.vs)}` : ''}`
        + `${p.practice !== null ? `&practice=${encodeURIComponent(p.practice)}` : ''}&bare&lang=${encodeURIComponent(p.lang)}`;
    const body = JSON.stringify({
        url: page,
        viewport: { width: 1200, height: 675, deviceScaleFactor: 2 }, // 2400×1350: sharp when Discord scales it down (owner 2026-12-22: it was blurry)
        gotoOptions: { waitUntil: 'domcontentloaded', timeout: 12000 },
        waitForSelector: { selector: '#sr-card[data-ready]', timeout: waitMs },
        screenshotOptions: { type: 'png', clip: { x: 0, y: 0, width: 1200, height: 675 } },
    });
    const shoot = (product) => fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/${product}/snapshot`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.CF_BROWSER_TOKEN}`, 'Content-Type': 'application/json' },
        body,
    });
    let res = await shoot('browser-rendering');
    if (res.status === 404) res = await shoot('browser-run');
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.success || !data.result) {
        const detail = JSON.stringify(data && data.errors || '').slice(0, 300);
        console.error('skill card render failed:', res.status, detail);
        return { error: /timeout|waiting for selector/i.test(detail) ? 'timeout' : 'failed' };
    }
    const html = String(data.result.content || '');
    const errCard = /id="sr-card"[^>]*data-ready="error"/.test(html) || /data-ready="error"[^>]*id="sr-card"/.test(html);
    if (errCard) {
        const m = /<p class="sr-card-wait">([^<]*)<\/p>/.exec(html);
        return { error: m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'") : 'failed' };
    }
    const maps = [...html.matchAll(/data-bid="(\d+)" data-sid="(\d+)"/g)].map((x) => ({ id: x[1], setId: x[2] }));
    const b64 = String(data.result.screenshot || '');
    if (!b64) return { error: 'failed' };
    const bin = atob(b64);
    const png = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) png[i] = bin.charCodeAt(i);
    return { png: png.buffer, maps };
}

/* GET /skill-card.png: from the edge cache, else drawn (the browser may wait up to 50 s here). The drawing
   runs under waitUntil so it finishes and is cached even when the caller gives up first: the bot asks
   through env.SELF, stops waiting after ~25 s and offers "Try again", which then finds the card here.
   練弱項 picks maps at random, so its card is kept only 10 minutes (long enough for that retry). The
   maps of a 練弱項 card come in the X-Skill-Maps header (id:set,…). */
async function serveSkillCardPng(request, env, url, ctx) {
    const p = skillCardParams(Object.fromEntries(url.searchParams));
    const json = (status, error) => new Response(JSON.stringify({ error }), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (!p) return json(400, 'bad player name');
    const cache = caches.default;
    const key = new Request(`${url.origin}/skill-card.png?v=2&u=${encodeURIComponent(p.u.toLowerCase())}&m=${p.m}&vs=${encodeURIComponent(p.vs.toLowerCase())}&practice=${p.practice === null ? '-' : encodeURIComponent(p.practice)}&lang=${p.lang}`);
    try { const hit = await cache.match(key); if (hit) return hit; } catch { /* only a speed-up */ }
    const work = (async () => {
        const r = await renderSkillCard(env, url.origin, p, 50000);
        if (r.error) return json(r.error === 'not_configured' ? 503 : r.error === 'timeout' || r.error === 'failed' ? 502 : 422, r.error);
        const out = new Response(r.png, { headers: {
            'Content-Type': 'image/png',
            'Cache-Control': `public, max-age=${p.practice === null ? 3600 : 600}`,
            'Access-Control-Allow-Origin': '*',
            'X-Skill-Maps': r.maps.map((x) => `${x.id}:${x.setId}`).join(','),
        } });
        try { await cache.put(key, out.clone()); } catch { /* only a speed-up */ }
        return out;
    })();
    if (ctx && ctx.waitUntil) ctx.waitUntil(work.catch(() => null));
    return work;
}

module.exports = { matchSkillCardPng, serveSkillCardPng, renderSkillCard, skillCardParams };
