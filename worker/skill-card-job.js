/* /skill cards drawn on GitHub Actions (owner 2026-12-24, plan C1; see netlify/functions/_skill-card-post.js).
 *   GET  /skill-card-job?job=<id>  → { page }: the card page to draw (only to .github/workflows/skill-card.yml)
 *   POST /skill-card-job?job=<id>  body: the PNG (X-Skill-Maps: id:set,…) or JSON { error }
 *        → the bot's Discord message is edited with it; the job is then gone.
 * The workflow proves itself with GitHub's OIDC token (audience hanabi-card, this repo, the file on main):
 * no password anywhere. */
const { isWorkflow } = require('./replay-video');
const SC = require('../netlify/functions/_skill-card-post');
const { runWithLocale, setLocale } = require('../netlify/functions/_discord-i18n');

const ID_RE = /^[a-f0-9]{32}$/;
const matchSkillCardJob = (pathname) => pathname === '/skill-card-job';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function serveSkillCardJob(request, env, url) {
    const id = url.searchParams.get('job') || '';
    if (!ID_RE.test(id) || !env.KV_RESP_CACHE) return json(400, { error: 'bad job' });
    if (!(await isWorkflow(request, 'hanabi-card', SC.CARD_WORKFLOW))) return json(403, { error: 'only the card workflow' });
    let job = null;
    try { job = await env.KV_RESP_CACHE.get(SC.cardJobKey(id), 'json'); } catch { /* none */ }
    if (!job) return json(404, { error: 'no such job (or too old)' });
    if (request.method === 'GET') return json(200, { page: job.page });
    if (request.method !== 'POST') return json(405, { error: 'GET or POST' });
    let r;
    if ((request.headers.get('content-type') || '').startsWith('image/png')) {
        const png = await request.arrayBuffer();
        if (png.byteLength < 1000 || png.byteLength > 8 << 20) return json(400, { error: 'bad picture' });
        const maps = String(request.headers.get('x-skill-maps') || '').split(',').filter((x) => /^\d+:\d+$/.test(x)).map((x) => { const [mid, setId] = x.split(':'); return { id: mid, setId }; });
        r = { png, maps };
    } else {
        const body = await request.json().catch(() => ({}));
        r = { error: String(body.error || 'failed').slice(0, 300) };
    }
    try { await env.KV_RESP_CACHE.delete(SC.cardJobKey(id)); } catch { /* it expires anyway */ }
    const res = await runWithLocale(() => { setLocale(job.locale || 'en'); return SC.postSkillCard(SC.hookOf(job.app, job.token), job.origin, job.p, r); });
    if (res && !res.ok) console.error('skill card (GitHub) to Discord:', res.status, (await res.text().catch(() => '')).slice(0, 200));
    return json(200, { ok: true });
}

module.exports = { matchSkillCardJob, serveSkillCardJob };
