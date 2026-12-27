/* ===== 這張是什麼類型？ — the type votes in the map window (owner 2026-12-26: a bar under the difficulties, any
   signed-in osu! account may vote, a type counts from 10 votes, careless votes are looked for) =====
   js/beatmap-drawer.js calls loadTypeVote(beatmapId, mode) for the picked difficulty. osu! only: the autoplay
   analysis that checks the votes reads no other mode yet. Server: netlify/functions/type-vote.js.
   A press on a chip votes or takes the vote back; the whole answer is sent half a second later. */
const TV_GROUPS = [
    ['mt_g_skill', '#f472b6', ['skillset/jumps', 'skillset/streams', 'skillset/alt', 'skillset/tech', 'skillset/precision']],
    ['mt_g_jumps', '#fb923c', ['jumps/cross-screen', 'jumps/squares']],
    ['mt_g_streams', '#a5b4fc', ['streams/bursts', 'streams/cutstreams', 'streams/spaced streams', 'streams/stamina', 'streams/speed']],
    ['mt_g_sliders', '#2dd4bf', ['tech/slider tech', 'sliders/high sv', 'sliders/complex sv', 'sliders/complex slidershapes']],
    ['mt_g_style', '#facc15', ['style/symmetrical', 'style/grid snap']],
    ['mt_g_gimmick', '#c4b5fd', ['gimmick/circle only', 'gimmick/slider only']],
];
const TV_COLOUR = Object.fromEntries(TV_GROUPS.flatMap(([, c, l]) => l.map((x) => [x, c])));
// names that only make sense under their group on 圖的類型, and types that page leaves out
const TV_OWN = new Set(['streams/speed', 'sliders/high sv', 'sliders/complex sv', 'style/symmetrical', 'style/grid snap']);
const tvSlug = (type) => type.replace(/[^A-Za-z0-9]+/g, '_').toLowerCase();
const tvName = (type) => t(`${TV_OWN.has(type) ? 'tv_t_' : 'mt_t_'}${tvSlug(type)}`);
const tvDesc = (type) => t(`${type.startsWith('style/') ? 'tv_d_' : 'mt_d_'}${tvSlug(type)}`);

const tv = { id: 0, data: null, open: false, timer: 0, req: 0 };
const tvToken = () => (typeof getOsuAuthToken === 'function' ? getOsuAuthToken() : null);
const tvHeaders = () => { const k = tvToken(); return k ? { Authorization: `Bearer ${k}` } : {}; };

async function loadTypeVote(beatmapId, mode) {
    const req = ++tv.req;
    Object.assign(tv, { id: beatmapId, data: null, open: false });
    const box = document.getElementById('bm-types');
    if (!box) return;
    box.hidden = Number(mode) !== 0;
    if (box.hidden) return;
    drawTypeVote();
    try {
        const r = await fetch(`/.netlify/functions/type-vote?b=${beatmapId}`, { headers: tvHeaders(), cache: tvToken() ? 'no-store' : 'default' }); // signed in: never the answer kept from before
        if (!r.ok) throw new Error(r.status);
        const d = await r.json();
        if (req === tv.req) { tv.data = d; drawTypeVote(); }
    } catch {
        if (req === tv.req) box.hidden = true; // no server for it (a plain static copy): the window is as before
    }
}

function tvChip(type) {
    const d = tv.data, n = d.votes[type] || 0, mine = (d.mine || []).includes(type), ok = d.ok.includes(type), off = d.no.includes(type);
    const why = off ? t('tv_off') : ok ? t(d.owner ? 'tv_owner' : 'tv_counts', { n: d.min }) : t('tv_few', { n: d.min });
    return `<button type="button" class="tv-chip${mine ? ' is-mine' : ''}${ok ? ' is-ok' : ''}${off ? ' is-off' : ''}" style="--tv:${TV_COLOUR[type]}" aria-pressed="${mine}" data-type="${escHtml(type)}" title="${escHtml(`${tvDesc(type)}\n${why}`)}">${escHtml(tvName(type))}${n ? `<b>${n}</b>` : ''}</button>`;
}

function drawTypeVote() {
    const box = document.getElementById('bm-types'), d = tv.data;
    if (!box) return;
    if (!d) { box.innerHTML = `<strong>${escHtml(t('tv_title'))}</strong><span class="tv-note">…</span>`; return; }
    const shown = [...new Set([...d.ok, ...Object.keys(d.votes), ...(d.mine || [])])].filter((x) => TV_COLOUR[x])
        .sort((a, b) => d.ok.includes(b) - d.ok.includes(a) || (d.votes[b] || 0) - (d.votes[a] || 0));
    const login = `<a class="tv-chip tv-more" href="/.netlify/functions/osu-login">${escHtml(t('tv_login'))}</a>`;
    const more = `<button type="button" class="tv-chip tv-more" data-more aria-expanded="${tv.open}">＋ ${escHtml(t('tv_add'))}</button>`;
    box.innerHTML = `<strong>${escHtml(t('tv_title'))}</strong>
        <div class="tv-chips">${shown.slice(0, 7).map(tvChip).join('')}${tvToken() ? more : login}</div>
        <span class="tv-note">${escHtml(shown.length ? t('tv_few', { n: d.min }) : t('tv_none'))}</span>
        ${tv.open ? `<div class="tv-panel" role="group" aria-label="${escHtml(t('tv_pick', { n: d.max }))}"><p>${escHtml(t('tv_pick', { n: d.max }))}</p>
            ${TV_GROUPS.map(([g, , list]) => `<div class="tv-group"><span>${escHtml(t(g))}</span><div class="tv-chips">${list.map(tvChip).join('')}</div></div>`).join('')}</div>` : ''}`;
}

function tvToggle(type) {
    const d = tv.data;
    if (!d) return;
    if (!tvToken()) { showShareToast(t('tv_login_first')); return; }
    const mine = new Set(d.mine || []), has = mine.has(type);
    if (!has && mine.size >= d.max) { showShareToast(t('tv_max', { n: d.max })); return; }
    if (has) mine.delete(type); else mine.add(type);
    if (!d.no.includes(type)) { d.votes[type] = Math.max(0, (d.votes[type] || 0) + (has ? -1 : 1)); if (!d.votes[type]) delete d.votes[type]; }
    d.mine = [...mine];
    drawTypeVote();
    // sent for this difficulty even if another is opened meanwhile
    const id = tv.id;
    clearTimeout(tv.timer);
    if (tv.pending && tv.pending.id !== id) tvSend();
    tv.pending = { id, tags: d.mine };
    tv.timer = setTimeout(tvSend, 500);
}

async function tvSend() {
    const p = tv.pending;
    if (!p) return;
    tv.pending = null;
    const send = () => fetch('/.netlify/functions/type-vote', { method: 'POST', keepalive: true, headers: { ...tvHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ b: p.id, tags: p.tags }) });
    try {
        let r = await send().catch(() => null);
        // once more before giving up, unless another press is already on its way
        if ((!r || r.status >= 500 || r.status === 409) && !tv.pending) { await new Promise((ok) => setTimeout(ok, 1200)); if (!tv.pending) r = await send(); }
        if (!r) return;
        if (r.status === 401) throw new Error('login');
        if (!r.ok) throw new Error(r.status);
        const d = await r.json();
        if (tv.id === p.id && !tv.pending) { tv.data = d; drawTypeVote(); }
    } catch (e) {
        showShareToast(t(e.message === 'login' ? 'tv_login_first' : 'tv_fail'));
        if (tv.id === p.id && !tv.pending) loadTypeVote(p.id, 0);
    }
}

document.addEventListener('click', (e) => {
    const box = document.getElementById('bm-types');
    if (!box || box.hidden) return;
    const b = e.target.closest('#bm-types button');
    if (b) {
        if ('more' in b.dataset) { tv.open = !tv.open; drawTypeVote(); } else tvToggle(b.dataset.type);
    } else if (tv.open && !e.target.closest('.tv-panel')) { tv.open = false; drawTypeVote(); }
});
window.addEventListener('pagehide', tvSend);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tv.open) { tv.open = false; drawTypeVote(); e.stopImmediatePropagation(); } }, true);
