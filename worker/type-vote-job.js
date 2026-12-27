/* The vote check on GitHub Actions (.github/workflows/type-vote-check.yml, scripts/type-vote-check.mjs) reads the
 * type votes and hands its findings back here.
 *   GET  /type-vote-job[?cursor=]  → { maps: [vote files, PAGE at a time], cursor, check }  (check on the first page)
 *   POST /type-vote-job  { check }
 * Only that workflow file on main may (GitHub's OIDC token, audience hanabi-types): no password. */
const { isWorkflow } = require('./replay-video');
const { PREFIX, CHECK } = require('../netlify/functions/_type-votes');

const PAGE = 40;
const matchTypeVoteJob = (pathname) => pathname === '/type-vote-job';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function serveTypeVoteJob(request, env, url) {
    if (!(await isWorkflow(request, 'hanabi-types', 'type-vote-check.yml'))) return json(403, { error: 'only the check workflow' });
    const R2 = env.R2_CATALOG;
    if (request.method === 'GET') {
        const cursor = url.searchParams.get('cursor') || undefined;
        const page = await R2.list({ prefix: PREFIX, limit: PAGE, cursor });
        const read = async (key) => { const o = await R2.get(key); return o ? o.text() : 'null'; };
        const [check, ...maps] = await Promise.all([cursor ? 'null' : read(CHECK), ...page.objects.map((o) => read(o.key))]);
        // put together as text: nothing is parsed here (10 ms of CPU a request)
        return new Response(`{"cursor":${JSON.stringify(page.truncated ? page.cursor : null)},"check":${check},"maps":[${maps.join(',')}]}`, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    if (request.method !== 'POST') return json(405, { error: 'GET or POST' });
    const body = await request.json().catch(() => null);
    if (!body || !body.check || typeof body.check.maps !== 'object' || !Array.isArray(body.check.users)) return json(400, { error: 'bad body' });
    await R2.put(CHECK, JSON.stringify(body.check));
    return json(200, { ok: true });
}

module.exports = { matchTypeVoteJob, serveTypeVoteJob };
