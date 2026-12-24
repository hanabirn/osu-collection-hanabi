/* ===== 探索 › 圖的類型 (owner 2026-12-24, layout B) =====
   Maps by type: the tags osu!(lazer) players vote for after a C or better (skillset/streams,
   jumps/wide, style/chordjack …; osu! wiki Beatmap/Beatmap_tags). osu!'s search filters on a
   beatmap's top tags, so netlify/functions/map-tags.js answers one tag's maps (and the tag list).

   Mode buttons, then the mode's groups (技能, 跳, 串 …), then the group's tags with how many sets
   each has, then 16 map cards a page (4 × 4) (the catalog's cards: add, copy, download, preview, drawer).
   osu! and mania have plenty of tagged maps; taiko and catch have few (2026-12-24: at most 30 and
   11 sets a tag), so those show a note; the site's own estimate for them comes later.

   Texts: nav_map_types, mt_* in js/i18n (a tag's name mt_t_<slug>, its meaning mt_d_<slug>, a
   mode's own meaning mt_d_<slug>_m<mode>). */
const MT_API = '/.netlify/functions/map-tags';
const MT_PAGE = 16; // 4 × 4, as the catalog
// per mode: [group label key, [tag names]] (names as osu! spells them, trimmed)
const MT_GROUPS = {
    0: [
        ['mt_g_skill', ['skillset/jumps', 'skillset/streams', 'skillset/alt', 'skillset/tech', 'skillset/precision', 'skillset/reading', 'skillset/gimmick']],
        ['mt_g_jumps', ['jumps/sharp', 'jumps/wide', 'jumps/linear', 'jumps/cross-screen', 'jumps/stamina', 'jumps/back and forth', 'jumps/triangles', 'jumps/squares', 'jumps/stars', 'jumps/freeform']],
        ['mt_g_streams', ['streams/bursts', 'streams/flow aim', 'streams/stamina', 'streams/spaced streams', 'streams/cutstreams', 'streams/speed', 'streams/doubles', 'streams/quads']],
        ['mt_g_tech', ['tech/aim control', 'tech/finger control', 'tech/slider tech']],
        ['mt_g_reading', ['reading/overlaps', 'reading/visually dense', 'reading/perfect stacks']],
        ['mt_g_sliders', ['sliders/complex slidershapes', 'sliders/complex sv', 'sliders/high sv', 'sliders/low sv']],
        ['mt_g_gimmick', ['gimmick/2B', 'gimmick/circle only', 'gimmick/ninja spinners', 'gimmick/playfield constraint', 'gimmick/memory', 'gimmick/storyboard', 'gimmick/video', 'gimmick/slider only', 'gimmick/aspire']],
        ['mt_g_other', ['expression/simple', 'expression/difficulty spike']],
    ],
    1: [
        ['mt_g_skill', ['skillset/streams', 'skillset/tech', 'skillset/reading', 'tech/complex snap']],
        ['mt_g_streams', ['streams/speed', 'streams/stamina', 'streams/bursts']],
        ['mt_g_style', ['style/double bpm', 'style/mono-heavy', 'style/finisher-heavy', 'style/tnt', 'sliders/complex sv']],
        ['mt_g_other', ['expression/simple', 'expression/difficulty spike']],
    ],
    2: [
        ['mt_g_skill', ['tech/jump', 'skillset/streams', 'skillset/precision', 'skillset/reading', 'skillset/tech']],
        ['mt_g_tech', ['tech/wiggles', 'tech/flow', 'tech/antiflow', 'tech/hyperwalks']],
        ['mt_g_gimmick', ['gimmick/no hyperdashes', 'gimmick/long sliders']],
        ['mt_g_other', ['expression/simple', 'expression/difficulty spike']],
    ],
    3: [
        ['mt_g_skill', ['skillset/streams', 'skillset/speedjack', 'skillset/wristjack', 'skillset/tech', 'skillset/reading', 'tech/complex snap']],
        ['mt_g_rice', ['style/jumpstream', 'style/handstream', 'style/chordstream', 'style/quadstream', 'style/chordjack', 'style/longjack', 'style/mixed rice', 'style/dump']],
        ['mt_g_ln', ['style/LN coordination', 'style/LN density', 'style/LN mixed', 'style/LN release', 'gimmick/LN inverse', 'style/generic hybrid', 'tech/technical hybrid']],
        ['mt_g_streams', ['streams/stamina', 'streams/speed', 'streams/bursts', 'streams/doubles', 'streams/quads']],
        ['mt_g_sv', ['sliders/complex sv', 'sliders/low sv', 'sliders/high sv']],
        ['mt_g_gimmick', ['gimmick/2B', 'gimmick/delay', 'gimmick/memory', 'gimmick/storyboard', 'gimmick/video']],
        ['mt_g_other', ['expression/simple', 'expression/difficulty spike']],
    ],
};
const MT_MODES = [[0, 'standard', 'osu!'], [1, 'taiko', 'osu!taiko'], [2, 'catch', 'osu!catch'], [3, 'mania', 'osu!mania']];
const MT_STARS = ['', '0-2', '2-3', '3-4', '4-5', '5-6', '6-7', '7-20'];
const MT_SORTS = [['plays_desc', 'mt_sort_plays'], ['favourites_desc', 'mt_sort_favs'], ['ranked_desc', 'mt_sort_ranked'], ['rating_desc', 'mt_sort_rating']];

const mt = { mode: 0, group: 0, tag: 'skillset/jumps', sort: 'plays_desc', stars: '', page: 0, loaded: false };
const mtLists = new Map(); // query -> { sets, cursor, total, error, busy }
const mtCounts = new Map(); // `${mode}:${tag}` -> total | null
let mtNames = null; // trimmed tag name -> osu!'s spelling (one has a trailing space)

const mtSlug = (tag) => tag.replace(/[^A-Za-z0-9]+/g, '_').replace(/_+$/, '').toLowerCase();
const mtName = (tag) => t(`mt_t_${mtSlug(tag)}`);
function mtDesc(tag, mode) {
    const own = `mt_d_${mtSlug(tag)}_m${mode}`;
    const s = t(own);
    return s !== own ? s : t(`mt_d_${mtSlug(tag)}`);
}
async function mtTagName(tag) {
    if (!mtNames) {
        mtNames = fetch(`${MT_API}?list=1`).then((r) => r.json()).then((d) => new Map((d.tags || []).map((x) => [x.name.trim(), x.name]))).catch(() => new Map());
    }
    return (await mtNames).get(tag) || tag;
}

function ensureMapTypesLoaded() {
    if (!mt.loaded) { mt.loaded = true; mt.tag = MT_GROUPS[mt.mode][0][1][0]; }
    renderMapTypes();
}

async function mtFetch(q, more) {
    let L = mtLists.get(q.key);
    if (!L) { L = { sets: [], cursor: null, total: null, error: false, busy: null, done: false }; mtLists.set(q.key, L); }
    if (L.busy) return L.busy;
    if (L.done && !more) return L;
    if (L.total !== null && (!more || !L.cursor)) return L;
    L.busy = (async () => {
        try {
            const p = new URLSearchParams({ m: String(q.mode), tag: await mtTagName(q.tag), sort: q.sort });
            if (q.stars) p.set('stars', q.stars);
            if (more && L.cursor) p.set('cursor', L.cursor);
            const d = await (await fetch(`${MT_API}?${p}`)).json();
            if (d.error) throw new Error(d.error);
            L.sets.push(...(d.sets || []));
            L.total = d.total ?? L.sets.length;
            L.cursor = d.cursor || null;
            L.done = !L.cursor;
            L.error = false;
            if (!q.stars) mtCounts.set(`${q.mode}:${q.tag}`, L.total);
        } catch { L.error = true; if (L.total === null) L.total = 0; }
        L.busy = null;
        return L;
    })();
    return L.busy;
}
const mtQuery = (tag = mt.tag) => ({ mode: mt.mode, tag, sort: mt.sort, stars: mt.stars, key: `${mt.mode}|${tag}|${mt.sort}|${mt.stars}` });

// how many sets each of the group's tags has (each answer is cached at the edge)
async function mtLoadCounts() {
    const tags = MT_GROUPS[mt.mode][mt.group][1].filter((tg) => !mtCounts.has(`${mt.mode}:${tg}`));
    const mode = mt.mode;
    await Promise.all(tags.map(async (tg) => {
        const q = { mode, tag: tg, sort: 'plays_desc', stars: '', key: `${mode}|${tg}|plays_desc|` };
        const L = await mtFetch(q);
        mtCounts.set(`${mode}:${tg}`, L.error ? null : L.total);
    }));
    if (mode === mt.mode) renderMapTypesChips();
}

function mtPick(kind, v) {
    if (kind === 'mode') { mt.mode = v; mt.group = 0; mt.tag = MT_GROUPS[v][0][1][0]; }
    if (kind === 'group') { mt.group = v; mt.tag = MT_GROUPS[mt.mode][v][1][0]; }
    if (kind === 'tag') mt.tag = v;
    if (kind === 'sort') mt.sort = v;
    if (kind === 'stars') mt.stars = v;
    mt.page = 0;
    renderMapTypes();
}

function renderMapTypes() {
    const root = document.getElementById('mt-root');
    if (!root) return;
    const groups = MT_GROUPS[mt.mode];
    root.innerHTML = `
        <div class="mt-row mt-modes">${MT_MODES.map(([m, key, label]) => `<button class="mt-pill${m === mt.mode ? ' is-on' : ''}" onclick="mtPick('mode',${m})">${modeIconSvg(key)}<span>${label}</span></button>`).join('')}</div>
        <div class="mt-row mt-groups">${groups.map(([k], i) => `<button class="mt-pill mt-pill--group${i === mt.group ? ' is-on' : ''}" onclick="mtPick('group',${i})">${escHtml(t(k))}</button>`).join('')}</div>
        <div class="mt-row mt-tags" id="mt-tags"></div>
        ${mt.mode === 1 || mt.mode === 2 ? `<p class="mt-few">${escHtml(t('mt_few'))}</p>` : ''}
        <div class="mt-head">
            <div class="mt-head-text"><div class="mt-title" id="mt-title"></div><div class="mt-desc">${escHtml(mtDesc(mt.tag, mt.mode))}</div></div>
            <div class="mt-tools">
                <select onchange="mtPick('stars',this.value)" aria-label="★">${MT_STARS.map((s) => `<option value="${s}"${s === mt.stars ? ' selected' : ''}>${s ? (s === '7-20' ? '7★+' : `${s.replace('-', '–')}★`) : escHtml(t('mt_stars_all'))}</option>`).join('')}</select>
                <select onchange="mtPick('sort',this.value)">${MT_SORTS.map(([v, k]) => `<option value="${v}"${v === mt.sort ? ' selected' : ''}>${escHtml(t(k))}</option>`).join('')}</select>
            </div>
        </div>
        <div id="mt-list" class="osu-collection mt-list"></div>
        <div id="mt-pages" class="osu-pagination"></div>`;
    renderMapTypesChips();
    mtLoadCounts();
    renderMapTypesList();
}

function renderMapTypesChips() {
    const el = document.getElementById('mt-tags');
    if (!el) return;
    const tags = MT_GROUPS[mt.mode][mt.group][1];
    el.innerHTML = tags.map((tg) => {
        const n = mtCounts.get(`${mt.mode}:${tg}`);
        return `<button class="mt-pill${tg === mt.tag ? ' is-on' : ''}${n === 0 ? ' is-empty' : ''}" onclick="mtPick('tag',${escHtml(JSON.stringify(tg))})" title="${escHtml(mtDesc(tg, mt.mode))}">${escHtml(mtName(tg))}<span class="mt-n">${n == null ? '' : n.toLocaleString()}</span></button>`;
    }).join('');
}

async function renderMapTypesList() {
    const listEl = document.getElementById('mt-list');
    const pageEl = document.getElementById('mt-pages');
    const titleEl = document.getElementById('mt-title');
    if (!listEl) return;
    const q = mtQuery();
    const page = mt.page;
    const name = escHtml(mtName(mt.tag));
    titleEl.innerHTML = name;
    listEl.innerHTML = `<p class="osu-empty">${escHtml(t('loading') !== 'loading' ? t('loading') : '…')}</p>`;
    let L = await mtFetch(q);
    while (!L.error && L.sets.length < (page + 1) * MT_PAGE && L.cursor) L = await mtFetch(q, true);
    if (q.key !== mtQuery().key || page !== mt.page) return; // the visitor moved on
    titleEl.innerHTML = `${name}<span class="mt-total">${escHtml(t('mt_sets', { n: (L.total || 0).toLocaleString() }))}</span>`;
    const items = L.sets.slice(page * MT_PAGE, (page + 1) * MT_PAGE);
    if (!items.length) {
        listEl.innerHTML = `<p class="osu-empty">${escHtml(t(L.error ? 'mt_error' : 'mt_empty'))}</p>`;
        pageEl.innerHTML = '';
        return;
    }
    const have = new Set(OSU_MODES.flatMap((m) => (getOsuCollection()[m] || []).map((s) => s.beatmapset_id)));
    listEl.innerHTML = items.map((s) => mtCardHtml(s, have)).join('');
    // osu! answers 50 sets at a time, each after the last (a cursor), so a far page can't be
    // jumped to: the bar lists the full pages fetched so far, then "…" while osu! has more,
    // and › fetches on. The title already says how many sets there are in all.
    const more = !!L.cursor;
    const shown = Math.max(1, more ? Math.floor(L.sets.length / MT_PAGE) : Math.ceil(L.sets.length / MT_PAGE), page + 1);
    if (shown <= 1 && !more) { pageEl.innerHTML = ''; return; }
    pageEl.innerHTML = `<button class="osu-page-btn" onclick="mtGo(${page - 1})" ${page === 0 ? 'disabled' : ''}>‹</button>`
        + buildPaginationPageButtons(page, shown, (i) => `mtGo(${i})`)
        + (more ? '<span class="osu-page-ellipsis">…</span>' : '')
        + `<button class="osu-page-btn" onclick="mtGo(${page + 1})" ${page >= shown - 1 && !more ? 'disabled' : ''}>›</button>`;
}
function mtGo(p) { mt.page = Math.max(0, p); renderMapTypesList(); document.getElementById('mt-root')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }

function mtCardHtml(s, have) {
    const own = s.diffs.filter((d) => d.mode === mt.mode);
    const sr = (own.length ? own : s.diffs).map((d) => d.stars);
    const lo = Math.min(...sr), hi = Math.max(...sr);
    const stars = sr.length ? (lo === hi ? lo.toFixed(2) : `${lo.toFixed(2)}–${hi.toFixed(2)}`) : '';
    const inCol = have.has(s.id);
    const cover = s.cover || `https://assets.ppy.sh/beatmaps/${s.id}/covers/card@2x.jpg`;
    return `
    <div class="osu-card" data-set-id="${s.id}" onclick="openBeatmapDrawer(${s.id})">
        <div class="osu-card-bg" style="background-image:url('${escHtml(cover)}')"></div>
        <div class="osu-card-overlay"></div>
        <button class="card-add-btn${inCol ? ' in-collection' : ''}" ${inCol ? 'disabled' : `onclick="mtAdd(${s.id}, event)"`} title="${inCol ? t('farm_in_collection') : t('farm_add_btn_title')}">${icon(inCol ? 'check' : 'plus')}</button>
        <button class="osu-copy-btn" onclick="copyBeatmapId(${s.id}, event)" title="${t('mappools_copy_id')}">${icon('copy')}</button>
        <button class="osu-download-btn" onclick="downloadBeatmapset(${s.id}, event)" title="${t('osu_download_btn_title')}">${icon('download')}</button>
        <button class="osu-play-btn" onclick="playOsuPreview(${s.id}, event)" title="${t('mappools_preview')}">${playBtnIcon()}</button>
        ${typeof catalogStatusBadge === 'function' ? catalogStatusBadge(s.status) : ''}
        <div class="osu-card-info">
            <div class="osu-card-title">${escHtml(s.title || '')}</div>
            <div class="osu-card-artist">${escHtml(s.artist || '')}</div>
            <div class="osu-card-mapper">${t('mapped_by', { n: escHtml(s.creator || '') })}</div>
            <div class="catalog-card-meta">${stars ? `<span>${stars}★ · ${own.length || s.diffs.length} ${escHtml(t('drawer_diffs'))}</span>` : ''}<span>▶ ${(s.plays || 0).toLocaleString()}</span></div>
        </div>
    </div>`;
}
async function mtAdd(setId, event) { await addSetFromCardButton(setId, event); renderMapTypesList(); }

// a language switch (js/main.js refreshDynamicContent)
function refreshMapTypesLocalized() { if (mt.loaded && document.getElementById('mt-root')) renderMapTypes(); }
