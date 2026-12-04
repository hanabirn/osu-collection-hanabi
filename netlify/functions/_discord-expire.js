/* The buttons under a score (🖼 Score card, ➕ Add to my collection, 🎬 Render,
   🆚 Compare) stop working a while after the message was sent, as on other bots.

   - remember(): when a reply with those buttons is posted, its interaction token
     goes into KV under btnexp:<due time>.
   - expireDue(): every 5 minutes (worker/index.js) the replies that are due get
     their buttons greyed out through that token (Discord keeps a token for
     15 minutes, so LIMIT plus the 5-minute wait has to stay under that).
   - isExpired() / disabledRows(): a press on an old message (one the timer missed)
     greys them out then. Link buttons (Open on the site) keep working. */
const LIMIT = 10 * 60 * 1000;
const PREFIX = 'btnexp:';
const EXPIRING = /^(card|fav|rend|vs)\|/;

const hasExpiring = (rows) => (rows || []).some((r) => (r.components || []).some((c) => c.custom_id && EXPIRING.test(c.custom_id)));

async function remember(kv, interaction, rows) {
    if (!kv || !interaction || !interaction.token || !hasExpiring(rows)) return;
    const due = Date.now() + LIMIT;
    const key = `${PREFIX}${String(due).padStart(15, '0')}:${Math.random().toString(36).slice(2, 10)}`;
    try { await kv.put(key, JSON.stringify({ app: interaction.application_id, token: interaction.token }), { expirationTtl: 3600 }); } catch { /* the press check still works */ }
}

// the same rows with every button and menu switched off, except links
function disabledRows(rows) {
    return (rows || []).map((r) => ({ ...r, components: (r.components || []).map((c) => (c.type === 2 && c.style === 5 ? c : { ...c, disabled: true })) }));
}

function isExpired(message, customId) {
    if (!message || !EXPIRING.test(customId || '')) return false;
    const at = Date.parse(message.edited_timestamp || message.timestamp || '');
    return Number.isFinite(at) && Date.now() - at > LIMIT;
}

async function expireDue(env) {
    const kv = env && env.KV_RESP_CACHE;
    if (!kv) return 'no kv';
    const now = Date.now();
    const list = await kv.list({ prefix: PREFIX, limit: 200 });
    let done = 0;
    for (const k of list.keys) {
        const due = Number(k.name.slice(PREFIX.length, PREFIX.length + 15));
        if (due > now) break; // the keys are in time order
        const job = await kv.get(k.name, 'json').catch(() => null);
        if (job && job.app && job.token) {
            const hook = `https://discord.com/api/v10/webhooks/${job.app}/${job.token}/messages/@original`;
            try {
                const r = await fetch(hook);
                if (r.ok) {
                    const msg = await r.json();
                    if (hasExpiring(msg.components)) {
                        await fetch(hook, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ components: disabledRows(msg.components), allowed_mentions: { parse: [] } }) });
                        done++;
                    }
                }
            } catch { /* the token may be gone: nothing more to do */ }
        }
        await kv.delete(k.name).catch(() => {});
    }
    return `greyed ${done}`;
}

module.exports = { LIMIT, remember, disabledRows, isExpired, expireDue };
