/* 🎬 automatic recording (as Bathbot's "Render status"): the public message the bot answers 🎬 with,
   edited as the recorder on GitHub Actions moves on, and the call that starts that recorder.

   The steps: score (waiting for a GitHub machine) → replay → render (with %) → upload → done.
   The status lives in KV `render-status:{id}` (apart from the job, so the recorder's updates never
   overwrite an upload the visitor's own browser started). Used by discord-interactions.js startRender
   and worker/replay-video.js. */
const { t, runWithLocale, setLocale } = require('./_discord-i18n');

const STEPS = ['score', 'replay', 'render', 'upload'];
const REPO = 'hanabirn/osu-collection-hanabi';
const WORKFLOW = 'render.yml';
const statusKey = (id) => `render-status:${id}`;
// a Discord user's recording skin (/render-skin), in R2_SKIN_BACKUPS; customMetadata.name is its name
const skinKey = (userId) => `discord-render/${userId}.osk`;
const MAX_SKIN = 50 * 1024 * 1024;

// the message (embed + the "record it yourself" link) for a status; t() in the job's language
function statusMessage(st, id, origin, lang) {
    const build = () => {
        const p = st || { step: 'score' };
        const at = p.step === 'done' ? STEPS.length : Math.max(0, STEPS.indexOf(p.step));
        const lines = STEPS.map((s, i) => {
            const icon = i < at ? '✅' : i === at ? (p.error ? '❌' : '🔄') : '▫️';
            let txt = t(`rs_${s}`);
            if (i === at && !p.error) {
                if (s === 'score') txt += ` — ${t('rs_wait')}`;
                if (s === 'render' && p.pct != null) txt += ` ${Math.round(p.pct * 100)}%`;
            }
            return `${icon} ${txt}`;
        });
        // the skin it is recorded with (set when the job started; older statuses have none)
        if (p.skin !== undefined) lines.push('', p.skin ? t('rs_skin', { n: p.skin }) : t('rs_skin_default'));
        if (p.step === 'done') lines.push('', `🎬 ${t('rs_done')}`);
        if (p.error) lines.push('', `❌ ${t('rs_failed', { e: String(p.error).slice(0, 200) })}`);
        const embed = { title: t('rs_title'), description: lines.join('\n'), color: p.error ? 0xef4444 : p.step === 'done' ? 0x22c55e : 0xf472b6 };
        // the visitor's own browser can still record it (their skin), until the video is there
        const components = p.step === 'done' ? [] : [{ type: 1, components: [{ type: 2, style: 5, label: t('rs_self'), url: `${origin}/?render=${id}` }] }];
        return { content: '', embeds: [embed], components, allowed_mentions: { parse: [] } };
    };
    if (!lang) return build();
    return runWithLocale(() => { setLocale(lang); return build(); });
}

// asks GitHub Actions to record job {id} (.github/workflows/render.yml); true when GitHub took it
async function dispatchRecorder(token, id) {
    try {
        const res = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'hanabi-bot', 'Content-Type': 'application/json' },
            body: JSON.stringify({ ref: 'main', inputs: { job: id } }),
        });
        if (!res.ok) console.log('render dispatch:', res.status, (await res.text().catch(() => '')).slice(0, 200));
        return res.ok;
    } catch (e) {
        console.log('render dispatch:', e && e.message);
        return false;
    }
}

module.exports = { STEPS, REPO, WORKFLOW, statusKey, skinKey, MAX_SKIN, statusMessage, dispatchRecorder };
