/* /skill: the card into the bot's Discord message, and the GitHub Actions fallback (owner 2026-12-24, C1).
   Used by discord-interactions.js (a card Cloudflare's browser drew) and worker/skill-card-job.js (a card
   GitHub drew: .github/workflows/skill-card.yml, scripts/skill-card-job.mjs). Call inside runWithLocale. */
const { t } = require('./_discord-i18n');
const RS = require('./_render-status');

const CARD_WORKFLOW = 'skill-card.yml';
const cardJobKey = (id) => `card-job:${id}`;
const CARD_JOB_TTL = 3600; // the interaction's token lasts 15 minutes; the job is of no use after
const hookOf = (app, token) => `https://discord.com/api/v10/webhooks/${app}/${token}/messages/@original`;

// the card page's address (as worker/skill-card-png.js asks Cloudflare's browser for)
const cardPage = (p) => `/?radarcard=${encodeURIComponent(p.u)}&m=${p.m}${p.vs ? `&vs=${encodeURIComponent(p.vs)}` : ''}`
    + `${p.practice !== null && p.practice !== undefined ? `&practice=${encodeURIComponent(p.practice)}` : ''}&bare&lang=${encodeURIComponent(p.lang || 'en')}`;

const say = (hook, content, components) => fetch(hook, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, ...(components ? { components } : {}), allowed_mentions: { parse: [] } }) }).catch(() => null);

/* r: { png, maps } or { error }. p: { u, vs, m, practice, name } */
async function postSkillCard(hook, origin, p, r) {
    if (r.error === 'not_configured') return say(hook, t('skill_unavailable'));
    if (r.error === 'timeout') {
        // the maps it read are cached now: a second try is quick
        return say(hook, t('skill_timeout'), [{ type: 1, components: [{ type: 2, style: 1, label: t('btn_skill_retry'), custom_id: `skr|${p.m}|${p.u}|${p.vs || ''}|${p.practice === null ? '-' : 'p'}` }] }]);
    }
    if (r.error) return say(hook, r.error === 'failed' ? t('skill_fail') : `⚠️ ${r.error}`);
    const practice = p.practice !== null;
    const rows = practice
        ? (r.maps.length ? [{ type: 1, components: r.maps.slice(0, 5).map((x, i) => ({ type: 2, style: 5, label: `${i + 1}`, url: `https://osu.ppy.sh/b/${x.id}` })) }] : [])
        : [{ type: 1, components: [
            { type: 2, style: 1, label: t('btn_skill_practice'), custom_id: `skp|${p.m}|${p.u}` },
            { type: 2, style: 5, label: t('btn_skill_site'), url: `${origin}/?skill=${encodeURIComponent(p.name || p.u)}&m=${p.m}` },
        ] }];
    const form = new FormData();
    form.append('payload_json', JSON.stringify({
        content: '',
        // the picture as a plain attachment, not inside an embed: Discord shows it larger (an embed's image was small and blurry)
        embeds: [],
        attachments: [{ id: 0, filename: 'skill.png' }],
        components: rows,
        allowed_mentions: { parse: [] },
    }));
    form.append('files[0]', new Blob([r.png], { type: 'image/png' }), 'skill.png');
    return fetch(hook, { method: 'PATCH', body: form });
}

/* Hands the card to GitHub Actions: a card job in KV (what to draw, where the answer goes), then the workflow
   with only its id. true when GitHub took it; the message then says it is being drawn (~1 minute). */
async function startCardJob(env, interaction, origin, p, locale) {
    const token = env && (env.GH_DISPATCH_TOKEN || process.env.GH_DISPATCH_TOKEN);
    const kv = env && env.KV_RESP_CACHE;
    if (!token || !kv) return false;
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const job = { p, page: cardPage(p), app: interaction.application_id, token: interaction.token, origin, locale, at: Date.now() };
    try { await kv.put(cardJobKey(id), JSON.stringify(job), { expirationTtl: CARD_JOB_TTL }); } catch { return false; }
    try {
        const res = await fetch(`https://api.github.com/repos/${RS.REPO}/actions/workflows/${CARD_WORKFLOW}/dispatches`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'hanabi-bot', 'Content-Type': 'application/json' },
            body: JSON.stringify({ ref: 'main', inputs: { job: id } }),
        });
        if (!res.ok) { console.log('card dispatch:', res.status, (await res.text().catch(() => '')).slice(0, 200)); return false; }
    } catch (e) { console.log('card dispatch:', e && e.message); return false; }
    await say(hookOf(job.app, job.token), t('skill_drawing_gh'));
    return true;
}

module.exports = { CARD_WORKFLOW, cardJobKey, cardPage, hookOf, postSkillCard, startCardJob };
