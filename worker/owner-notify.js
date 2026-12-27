/* The bot's private message to the site owner from a GitHub Actions job (owner 2026-12-25): the radar
 * calibration (.github/workflows/radar-cal.yml) and the map-types crawler report how far they are.
 *   POST /owner-notify  body: JSON { text }  → a DM to DISCORD_OWNER_ID
 * Only those workflow files on main may send (GitHub's OIDC token, audience hanabi-notify): no password. */
const { isWorkflow } = require('./replay-video');

const AUD = 'hanabi-notify';
const WORKFLOWS = ['radar-cal.yml', 'map-types-crawl.yml', 'type-vote-check.yml', 'type-guess-crawl.yml'];
const matchOwnerNotify = (pathname) => pathname === '/owner-notify';
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function serveOwnerNotify(request, env) {
    if (request.method !== 'POST') return json(405, { error: 'POST only' });
    let ok = false;
    for (const w of WORKFLOWS) if (!ok) ok = await isWorkflow(request, AUD, w);
    if (!ok) return json(403, { error: 'only the site\'s own jobs' });
    const body = await request.json().catch(() => ({}));
    const text = String(body.text || '').trim().slice(0, 1800);
    const owner = env.DISCORD_OWNER_ID, token = env.DISCORD_BOT_TOKEN;
    if (!text) return json(400, { error: 'no text' });
    if (!owner || !token) return json(503, { error: 'bot not set up' });
    const api = (p, init) => fetch(`https://discord.com/api/v10${p}`, { ...init, headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' } });
    const ch = await api('/users/@me/channels', { method: 'POST', body: JSON.stringify({ recipient_id: owner }) });
    if (!ch.ok) return json(502, { error: `discord ${ch.status}` });
    const { id } = await ch.json();
    const r = await api(`/channels/${id}/messages`, { method: 'POST', body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } }) });
    return r.ok ? json(200, { ok: true }) : json(502, { error: `discord ${r.status}` });
}

module.exports = { matchOwnerNotify, serveOwnerNotify };
