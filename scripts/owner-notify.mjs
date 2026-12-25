/* A private message to the site owner from the Discord bot, sent by a GitHub Actions job on main
   (worker/owner-notify.js checks the job's OIDC token, audience hanabi-notify).
   node scripts/owner-notify.mjs "text"   ·   import { notifyOwner } from './owner-notify.mjs' */
const SITE = (process.env.SITE || 'https://osu.hanabirn.xyz').replace(/\/$/, '');

export async function notifyOwner(text) {
    const u = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, tk = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
    if (!u || !tk) { console.log('[notify, not on GitHub]', text); return false; }
    try {
        const tok = (await (await fetch(`${u}&audience=hanabi-notify`, { headers: { Authorization: `Bearer ${tk}` } })).json()).value;
        const r = await fetch(`${SITE}/owner-notify`, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
        if (!r.ok) console.log('notify failed:', r.status, (await r.text().catch(() => '')).slice(0, 200));
        return r.ok;
    } catch (e) { console.log('notify failed:', e.message); return false; }
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('owner-notify.mjs')) {
    const text = process.argv.slice(2).join(' ').trim();
    if (text) await notifyOwner(text);
}
