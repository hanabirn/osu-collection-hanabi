/* ===== 這張是什麼類型？ — the type votes in the map window (owner 2026-12-26: a bar under the difficulties, any
   signed-in osu! account may vote, a type counts from 10 votes, careless votes are looked for) =====
   js/beatmap-drawer.js calls loadTypeVote(beatmapId, mode, stars) for the picked difficulty. The votes are
   checked by the same analysis (js/type-guess) in all four modes. Server: netlify/functions/type-vote.js.
   While no type counts here, what players voted on osu! itself is shown (map-tags?set=); a difficulty nobody
   voted on there either gets the analysis' own answer, marked as an estimate (js/type-guess/worker.js).
   A press on a chip votes or takes the vote back; the whole answer is sent half a second later. */
const TV_GROUPS = { 0: [
    ['mt_g_skill', '#f472b6', ['skillset/jumps', 'skillset/streams', 'skillset/alt', 'skillset/tech', 'skillset/precision']],
    ['mt_g_jumps', '#fb923c', ['jumps/cross-screen', 'jumps/squares']],
    ['mt_g_streams', '#a5b4fc', ['streams/bursts', 'streams/cutstreams', 'streams/spaced streams', 'streams/stamina', 'streams/speed']],
    ['mt_g_sliders', '#2dd4bf', ['tech/slider tech', 'sliders/high sv', 'sliders/complex sv', 'sliders/complex slidershapes']],
    ['mt_g_style', '#facc15', ['style/symmetrical', 'style/grid snap']],
    ['mt_g_gimmick', '#c4b5fd', ['gimmick/circle only', 'gimmick/slider only']],
], 1: [
    ['mt_g_skill', '#f472b6', ['skillset/streams', 'skillset/tech', 'skillset/reading', 'tech/complex snap']],
    ['mt_g_streams', '#a5b4fc', ['streams/speed', 'streams/stamina', 'streams/bursts']],
    ['mt_g_style', '#facc15', ['style/double bpm', 'style/mono-heavy', 'style/finisher-heavy', 'style/tnt']],
    ['mt_g_sv', '#c4b5fd', ['sliders/complex sv']],
], 2: [
    ['mt_g_skill', '#f472b6', ['tech/jump', 'skillset/streams', 'skillset/precision', 'skillset/reading', 'skillset/tech']],
    ['mt_g_tech', '#2dd4bf', ['tech/wiggles', 'tech/flow', 'tech/antiflow', 'tech/hyperwalks']],
    ['mt_g_gimmick', '#c4b5fd', ['gimmick/no hyperdashes', 'gimmick/long sliders']],
], 3: [
    ['mt_g_skill', '#f472b6', ['skillset/streams', 'skillset/speedjack', 'skillset/wristjack', 'skillset/tech', 'skillset/reading']],
    ['mt_g_rice', '#fb923c', ['style/jumpstream', 'style/handstream', 'style/chordstream', 'style/chordjack', 'style/longjack', 'style/mixed rice', 'style/dump']],
    ['mt_g_streams', '#a5b4fc', ['streams/stamina', 'streams/speed', 'streams/bursts']],
    ['mt_g_ln', '#2dd4bf', ['style/LN coordination', 'style/LN density', 'style/LN mixed', 'style/LN release', 'gimmick/LN inverse', 'style/generic hybrid', 'tech/technical hybrid']],
    ['mt_g_sv', '#c4b5fd', ['sliders/complex sv', 'sliders/low sv']],
] };
const TV_COLOUR = Object.fromEntries([0, 1, 2, 3].map((m) => [m, Object.fromEntries(TV_GROUPS[m].flatMap(([, c, l]) => l.map((x) => [x, c])))]));
// names that only make sense under their group on 圖的類型, and types that page leaves out
const TV_OWN = new Set(['streams/speed', 'sliders/high sv', 'sliders/complex sv', 'style/symmetrical', 'style/grid snap']);
const tvSlug = (type) => type.replace(/[^A-Za-z0-9]+/g, '_').toLowerCase();
const tvName = (type) => t(`${tv.mode === 0 && TV_OWN.has(type) ? 'tv_t_' : 'mt_t_'}${tvSlug(type)}`);
const tvDesc = (type) => (tv.mode === 0 && type.startsWith('style/') ? t(`tv_d_${tvSlug(type)}`) : mtDesc(type, tv.mode)); // js/map-types.js

const tv = { id: 0, mode: 0, stars: 0, guess: [], osu: [], data: null, open: false, timer: 0, req: 0 };
const tvToken = () => (typeof getOsuAuthToken === 'function' ? getOsuAuthToken() : null);
const tvHeaders = () => { const k = tvToken(); return k ? { Authorization: `Bearer ${k}` } : {}; };

// osu!'s own votes, a set at a time: { beatmap id: [[type, votes] …] }. A type needs 3, and 30 % of the most voted one's
const tvOsuSets = new Map();
async function tvOsuVotes(req) {
    const { id, mode } = tv, set = beatmapDrawerSetId;
    if (!tvOsuSets.has(set)) tvOsuSets.set(set, fetch(`/.netlify/functions/map-tags?set=${set}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => d.diffs));
    let list = [];
    try { list = ((await tvOsuSets.get(set)) || {})[id] || []; } catch { tvOsuSets.delete(set); }
    if (req !== tv.req) return;
    const known = list.filter(([x]) => TV_COLOUR[mode][x]);
    tv.osu = known.filter(([, n]) => n >= Math.max(3, known[0][1] * 0.3)).slice(0, 5);
    if (tv.osu.length) drawTypeVote(); else tvEstimate();
}

// the program's own answer, worked out in a worker; one a difficulty and visit
const tvGuesses = new Map();
let tvWorker = null;
function tvEstimate() {
    const { id, mode, stars } = tv;
    if (tvGuesses.has(id)) { tv.guess = tvGuesses.get(id); drawTypeVote(); return; }
    try {
        if (!tvWorker) {
            tvWorker = new Worker('js/type-guess/worker.js');
            tvWorker.onmessage = ({ data }) => {
                if (data.guess.length) tvGuesses.set(data.id, data.guess);
                if (data.id === tv.id && tv.data) { tv.guess = data.guess; drawTypeVote(); }
            };
        }
        tvWorker.postMessage({ id, mode, stars });
    } catch { /* no workers here: no estimate */ }
}

async function loadTypeVote(beatmapId, mode, stars) {
    const req = ++tv.req;
    Object.assign(tv, { id: beatmapId, mode: Number(mode), stars: Number(stars) || 0, guess: [], osu: [], data: null, open: false });
    const box = document.getElementById('bm-types');
    if (!box) return;
    box.hidden = !TV_GROUPS[tv.mode];
    if (box.hidden) return;
    drawTypeVote();
    try {
        const r = await fetch(`/.netlify/functions/type-vote?b=${beatmapId}`, { headers: tvHeaders(), cache: tvToken() ? 'no-store' : 'default' }); // signed in: never the answer kept from before
        if (!r.ok) throw new Error(r.status);
        const d = await r.json();
        if (req !== tv.req) return;
        tv.data = d;
        drawTypeVote();
        if (!d.ok.length) tvOsuVotes(req);
    } catch {
        if (req === tv.req) box.hidden = true; // no server for it (a plain static copy): the window is as before
    }
}

// from: 'osu' (voted on osu!, count = votes there) or 'guess' (the program); else this site's own votes
function tvChip(type, from, count) {
    const d = tv.data, n = d.votes[type] || 0, mine = (d.mine || []).includes(type), ok = d.ok.includes(type), off = d.no.includes(type);
    const why = from ? t(`tv_${from}_tip`) : off ? t('tv_off') : ok ? t(d.owner ? 'tv_owner' : 'tv_counts', { n: d.min }) : t('tv_few', { n: d.min });
    return `<button type="button" class="tv-chip${from ? ` is-${from}` : ''}${mine ? ' is-mine' : ''}${ok ? ' is-ok' : ''}${off ? ' is-off' : ''}" style="--tv:${TV_COLOUR[tv.mode][type]}" aria-pressed="${mine}" data-type="${escHtml(type)}" title="${escHtml(`${tvDesc(type)}\n${why}`)}">${escHtml(tvName(type))}${count || n ? `<b>${count || n}</b>` : ''}</button>`;
}

function drawTypeVote() {
    const box = document.getElementById('bm-types'), d = tv.data;
    if (!box) return;
    if (!d) { box.innerHTML = `<strong>${escHtml(t('tv_title'))}</strong><span class="tv-note">…</span>`; return; }
    const shown = [...new Set([...d.ok, ...Object.keys(d.votes), ...(d.mine || [])])].filter((x) => TV_COLOUR[tv.mode][x])
        .sort((a, b) => d.ok.includes(b) - d.ok.includes(a) || (d.votes[b] || 0) - (d.votes[a] || 0));
    const from = tv.osu.length ? 'osu' : 'guess';
    const other = d.ok.length ? [] : (tv.osu.length ? tv.osu : tv.guess.map((x) => [x])).filter(([x]) => !shown.includes(x)).slice(0, 4);
    const login = `<a class="tv-chip tv-more" href="/.netlify/functions/osu-login">${escHtml(t('tv_login'))}</a>`;
    const more = `<button type="button" class="tv-chip tv-more" data-more aria-expanded="${tv.open}">＋ ${escHtml(t('tv_add'))}</button>`;
    box.innerHTML = `<strong>${escHtml(t('tv_title'))}</strong>
        <div class="tv-chips">${shown.slice(0, 7).map((x) => tvChip(x)).join('')}${other.length ? `<span class="tv-other"><small title="${escHtml(t(`tv_${from}_tip`))}">${from === 'guess' ? '🤖 ' : ''}${escHtml(t(`tv_${from}`))}</small>${other.map(([x, n]) => tvChip(x, from, n)).join('')}</span>` : ''}${tvToken() ? more : login}</div>
        <span class="tv-note">${escHtml(shown.length || tv.osu.length ? t('tv_few', { n: d.min }) : t('tv_none'))}</span>
        ${tv.open ? `<div class="tv-panel" role="group" aria-label="${escHtml(t('tv_pick', { n: d.max }))}"><p>${escHtml(t('tv_pick', { n: d.max }))}</p>
            ${TV_GROUPS[tv.mode].map(([g, , list]) => `<div class="tv-group"><span>${escHtml(t(g))}</span><div class="tv-chips">${list.map((x) => tvChip(x)).join('')}</div></div>`).join('')}</div>` : ''}`;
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
        if (tv.id === p.id && !tv.pending) loadTypeVote(p.id, tv.mode, tv.stars);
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
