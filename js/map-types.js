/* ===== 探索 › 圖的類型 (owner 2026-12-24, layout B) =====
   Maps by type: the tags osu!(lazer) players vote for after a C or better (skillset/streams,
   jumps/wide, style/chordjack …; osu! wiki Beatmap/Beatmap_tags), per difficulty.

   The data is made ahead (owner 2026-12-24: no cost per visit): scripts/map-types-crawl.mjs on
   GitHub Actions looks up which difficulty has which tags and how many players voted it, and
   writes one file per mode, streamed by worker/catalog-data.js (?types=<mode>). The page reads
   that file once and filters, sorts and pages here, so a visit asks osu! nothing.

   Mode buttons, then the mode's groups (技能, 跳, 串 …), then the group's tags with how many sets
   each has, then 16 map cards a page (4 × 4; the catalog's cards: add, copy, download, preview,
   drawer). A card names its difficulties that have the tag, most votes first; the star filter
   and the star sorts look at those difficulties only. A difficulty with one vote is shown faded.
   Taiko and catch have few tags (200 / 67 sets voted on), so the program's own types (scripts/type-guess-crawl.mjs,
   ?guess=<mode>) follow the voted maps, marked as estimates (votes 0); 只看玩家投的 leaves them out.

   Texts: nav_map_types, mt_* in js/i18n (a tag's name mt_t_<slug>, its meaning mt_d_<slug>, a
   mode's own meaning mt_d_<slug>_m<mode>). */
const MT_DATA = '/.netlify/functions/catalog-data?types=';
const MT_GUESS = '/.netlify/functions/catalog-data?guess=';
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
const MT_STARS = ['', '0-2', '2-3', '3-4', '4-5', '5-6', '6-7', '7-99'];
const MT_SORTS = [['votes', 'mt_sort_votes'], ['plays', 'mt_sort_plays'], ['favs', 'mt_sort_favs'], ['ranked', 'mt_sort_ranked'], ['stars_asc', 'mt_sort_stars_asc'], ['stars_desc', 'mt_sort_stars_desc']];

const mt = { mode: 0, group: 0, tag: 'skillset/jumps', sort: 'votes', stars: '', page: 0, loaded: false, votedOnly: false };
const mtIndex = {}; // mode -> Promise of { done, at, byTag: Map(tag -> [{ s: set row, d: [[beatmap id, version, stars, votes] …] }]) }

const mtSlug = (tag) => tag.replace(/[^A-Za-z0-9]+/g, '_').replace(/_+$/, '').toLowerCase();
const mtName = (tag) => t(`mt_t_${mtSlug(tag)}`);
function mtDesc(tag, mode) {
    const own = `mt_d_${mtSlug(tag)}_m${mode}`;
    const s = t(own);
    return s !== own ? s : t(`mt_d_${mtSlug(tag)}`);
}

// the file: { tags: [name], s: [[id, title, artist (0 = title), creator, status, plays, favs, ranked]],
//             d: [[set index, beatmap id, version, stars, [tag index, votes …]]] }
function mtLoad(mode) {
    if (!mtIndex[mode]) {
        mtIndex[mode] = fetch(MT_DATA + mode).then((r) => {
            if (r.status === 404) return { missing: true, byTag: new Map() };
            if (!r.ok) throw new Error(String(r.status));
            return r.json();
        }).then((j) => {
            // the voted types and, for taiko and catch, the program's (none of them built yet: as before)
            const g = mode === 1 || mode === 2 ? fetch(MT_GUESS + mode).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
            return Promise.all([j, g]);
        }).then(([j, g]) => {
            if (j.missing) return j;
            const byTag = new Map();
            const perSet = new Map(); // `${tag}|${set id}` -> entry
            const add = (tag, r, bid, ver, stars, votes) => {
                const k = `${tag}|${r[0]}`;
                let e = perSet.get(k);
                if (!e) {
                    e = { s: { id: r[0], title: r[1], artist: r[2] === 0 ? r[1] : r[2], creator: r[3], status: ['ranked', 'loved', 'qualified'][r[4]] || 'ranked', plays: r[5], favs: r[6], ranked: r[7] }, d: [] };
                    perSet.set(k, e);
                    if (!byTag.has(tag)) byTag.set(tag, []);
                    byTag.get(tag).push(e);
                }
                e.d.push([bid, ver, stars, votes]);
            };
            const voted = new Set(); // difficulties players have said enough about: no estimate beside their votes
            for (const [si, bid, ver, stars, tv] of j.d) {
                for (let i = 0; i < tv.length; i += 2) { add(j.tags[tv[i]], j.s[si], bid, ver, stars, tv[i + 1]); if (tv[i + 1] >= 3 && !/^expression\//.test(j.tags[tv[i]])) voted.add(bid); }
            }
            const own = new Set(j.d.flatMap(([, bid, , , tv]) => tv.filter((_, i) => i % 2 === 0).map((x) => `${j.tags[x]}|${bid}`)));
            for (const [si, bid, ver, stars, list] of g ? g.d : []) {
                if (!voted.has(bid)) for (const x of list) if (!own.has(`${g.tags[x]}|${bid}`)) add(g.tags[x], g.s[si], bid, ver, stars, 0);
            }
            for (const list of byTag.values()) for (const e of list) e.d.sort((a, b) => b[3] - a[3] || b[2] - a[2]);
            return { done: j.done, at: j.at, left: j.left, all: j.all, byTag, guess: g && { all: g.all, left: g.left } };
        }).catch(() => { delete mtIndex[mode]; return { error: true, byTag: new Map() }; });
    }
    return mtIndex[mode];
}

function ensureMapTypesLoaded() {
    if (!mt.loaded) { mt.loaded = true; mt.tag = MT_GROUPS[mt.mode][0][1][0]; }
    renderMapTypes();
}

function mtPick(kind, v) {
    if (kind === 'mode') { mt.mode = v; mt.group = 0; mt.tag = MT_GROUPS[v][0][1][0]; }
    if (kind === 'group') { mt.group = v; mt.tag = MT_GROUPS[mt.mode][v][1][0]; }
    if (kind === 'tag') mt.tag = v;
    if (kind === 'sort') mt.sort = v;
    if (kind === 'stars') mt.stars = v;
    if (kind === 'voted') mt.votedOnly = !mt.votedOnly;
    mt.page = 0;
    renderMapTypes();
}

// the tag's sets after the star filter, each with only its difficulties in range, sorted
function mtList(idx) {
    const [lo, hi] = mt.stars ? mt.stars.split('-').map(Number) : [0, Infinity];
    const out = [];
    for (const e of idx.byTag.get(mt.tag) || []) {
        const d = mt.stars || mt.votedOnly ? e.d.filter((x) => x[2] >= lo && x[2] < hi && (x[3] || !mt.votedOnly)) : e.d;
        if (d.length) out.push({ s: e.s, d });
    }
    const by = {
        votes: (a, b) => b.d[0][3] - a.d[0][3] || b.s.plays - a.s.plays,
        plays: (a, b) => b.s.plays - a.s.plays,
        favs: (a, b) => b.s.favs - a.s.favs,
        ranked: (a, b) => b.s.ranked - a.s.ranked,
        stars_asc: (a, b) => Math.min(...a.d.map((x) => x[2])) - Math.min(...b.d.map((x) => x[2])),
        stars_desc: (a, b) => Math.max(...b.d.map((x) => x[2])) - Math.max(...a.d.map((x) => x[2])),
    }[mt.sort] || ((a, b) => b.s.plays - a.s.plays);
    return out.sort(by);
}

async function renderMapTypes() {
    const root = document.getElementById('mt-root');
    if (!root) return;
    const groups = MT_GROUPS[mt.mode];
    const mode = mt.mode;
    root.innerHTML = `
        <div class="mt-row mt-modes">${MT_MODES.map(([m, key, label]) => `<button class="mt-pill${m === mt.mode ? ' is-on' : ''}" onclick="mtPick('mode',${m})">${modeIconSvg(key)}<span>${label}</span></button>`).join('')}</div>
        <div class="mt-row mt-groups">${groups.map(([k], i) => `<button class="mt-pill mt-pill--group${i === mt.group ? ' is-on' : ''}" onclick="mtPick('group',${i})">${escHtml(t(k))}</button>`).join('')}</div>
        <div class="mt-row mt-tags" id="mt-tags"></div>
        <p class="mt-few" id="mt-note" hidden></p>
        <div class="mt-head">
            <div class="mt-head-text"><div class="mt-title" id="mt-title">${escHtml(mtName(mt.tag))}</div><div class="mt-desc">${escHtml(mtDesc(mt.tag, mt.mode))}</div></div>
            <div class="mt-tools">
                <button class="mt-pill" id="mt-voted" hidden onclick="mtPick('voted')" aria-pressed="${mt.votedOnly}">${escHtml(t('mt_voted_only'))}</button>
                <select onchange="mtPick('stars',this.value)" aria-label="★">${MT_STARS.map((s) => `<option value="${s}"${s === mt.stars ? ' selected' : ''}>${s ? (s === '7-99' ? '7★+' : `${s.replace('-', '–')}★`) : escHtml(t('mt_stars_all'))}</option>`).join('')}</select>
                <select onchange="mtPick('sort',this.value)">${MT_SORTS.map(([v, k]) => `<option value="${v}"${v === mt.sort ? ' selected' : ''}>${escHtml(t(k))}</option>`).join('')}</select>
            </div>
        </div>
        <div id="mt-list" class="osu-collection mt-list"><p class="osu-empty">…</p></div>
        <div id="mt-pages" class="osu-pagination"></div>`;
    renderMapTypesChips(null);
    const idx = await mtLoad(mode);
    if (mode !== mt.mode || !document.getElementById('mt-list')) return;
    renderMapTypesChips(idx);
    const note = document.getElementById('mt-note');
    // 圖池擴建中 (owner 2026-12-25: say so plainly while the crawler is still filling it), with how far it is
    const notes = [];
    if (idx.missing || idx.done === false) {
        const all = Number(idx.all) || 0, left = Math.max(0, Number(idx.left) || 0);
        const msg = all > 0 && left > 0
            ? t('mt_building_n', { done: (all - left).toLocaleString(), all: all.toLocaleString(), pct: Math.floor(((all - left) / all) * 100) })
            : t('mt_building');
        notes.push(`<span class="mt-building">🚧 ${escHtml(msg)}</span>`);
    }
    if (idx.guess) {
        const { all, left } = idx.guess;
        notes.push(`<span>🤖 ${escHtml(t('mt_guess_note'))}${left > all * 0.01 ? ` ${escHtml(t('mt_guess_n', { done: (all - left).toLocaleString(), all: all.toLocaleString() }))}` : ''}</span>`);
        const b = document.getElementById('mt-voted');
        b.hidden = false; b.classList.toggle('is-on', mt.votedOnly);
    } else if (mode === 1 || mode === 2) notes.push(`<span>${escHtml(t('mt_few'))}</span>`);
    note.innerHTML = notes.join('');
    note.hidden = !notes.length;
    renderMapTypesList(idx);
}

function renderMapTypesChips(idx) {
    const el = document.getElementById('mt-tags');
    if (!el) return;
    el.innerHTML = MT_GROUPS[mt.mode][mt.group][1].map((tg) => {
        const n = idx ? (idx.byTag.get(tg) || []).filter((e) => !mt.votedOnly || !idx.guess || e.d[0][3]).length : null;
        return `<button class="mt-pill${tg === mt.tag ? ' is-on' : ''}${n === 0 ? ' is-empty' : ''}" onclick="mtPick('tag',${escHtml(JSON.stringify(tg))})" title="${escHtml(mtDesc(tg, mt.mode))}">${escHtml(mtName(tg))}<span class="mt-n">${n == null ? '' : n.toLocaleString()}</span></button>`;
    }).join('');
}

function renderMapTypesList(idx) {
    const listEl = document.getElementById('mt-list');
    const pageEl = document.getElementById('mt-pages');
    if (!listEl) return;
    if (!idx.guess) mt.votedOnly = false;
    const list = idx.error ? [] : mtList(idx);
    document.getElementById('mt-title').innerHTML = `${escHtml(mtName(mt.tag))}<span class="mt-total">${escHtml(t('mt_sets', { n: list.length.toLocaleString() }))}</span>`;
    const pages = Math.max(1, Math.ceil(list.length / MT_PAGE));
    mt.page = Math.min(mt.page, pages - 1);
    const items = list.slice(mt.page * MT_PAGE, (mt.page + 1) * MT_PAGE);
    if (!items.length) {
        listEl.innerHTML = `<p class="osu-empty">${escHtml(t(idx.error ? 'mt_error' : 'mt_empty'))}</p>`;
        pageEl.innerHTML = '';
        return;
    }
    const have = new Set(OSU_MODES.flatMap((m) => (getOsuCollection()[m] || []).map((s) => s.beatmapset_id)));
    listEl.innerHTML = items.map((e) => mtCardHtml(e, have)).join('');
    if (pages <= 1) { pageEl.innerHTML = ''; return; }
    const p = mt.page;
    pageEl.innerHTML = `<button class="osu-page-btn" onclick="mtGo(0)" ${p === 0 ? 'disabled' : ''}>«</button>`
        + `<button class="osu-page-btn" onclick="mtGo(${p - 1})" ${p === 0 ? 'disabled' : ''}>‹</button>`
        + buildPaginationPageButtons(p, pages, (i) => `mtGo(${i})`)
        + `<button class="osu-page-btn" onclick="mtGo(${p + 1})" ${p >= pages - 1 ? 'disabled' : ''}>›</button>`
        + `<button class="osu-page-btn" onclick="mtGo(${pages - 1})" ${p >= pages - 1 ? 'disabled' : ''}>»</button>`;
}
async function mtGo(p) {
    mt.page = Math.max(0, p);
    renderMapTypesList(await mtLoad(mt.mode));
    document.getElementById('mt-root')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

function mtCardHtml({ s, d }, have) {
    const inCol = have.has(s.id);
    const cover = `https://assets.ppy.sh/beatmaps/${s.id}/covers/card@2x.jpg`;
    const [, ver, stars, votes] = d[0];
    const all = d.map(([, v, st, n]) => `${st.toFixed(2)}★ ${v} · ${n ? t('mt_votes', { n }) : t('tv_guess')}`).join('\n');
    return `
    <div class="osu-card" data-set-id="${s.id}" onclick="openBeatmapDrawer(${s.id})">
        <div class="osu-card-bg" style="background-image:url('${cover}')"></div>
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
            <div class="catalog-card-meta mt-card-diff${votes === 1 ? ' is-weak' : ''}" title="${escHtml(votes ? all : `${all}\n${t('tv_guess_tip')}`)}"><span class="mt-ver">${stars.toFixed(2)}★ ${escHtml(ver)}</span><span${votes ? '' : ' class="mt-guess"'}>${votes ? escHtml(t('mt_votes', { n: votes })) : `🤖 ${escHtml(t('tv_guess'))}`}</span>${d.length > 1 ? `<span>+${d.length - 1}</span>` : ''}<span>▶ ${(s.plays || 0).toLocaleString()}</span></div>
        </div>
    </div>`;
}
async function mtAdd(setId, event) { await addSetFromCardButton(setId, event); renderMapTypesList(await mtLoad(mt.mode)); }

// a language switch (js/main.js refreshDynamicContent)
function refreshMapTypesLocalized() { if (mt.loaded && document.getElementById('mt-root')) renderMapTypes(); }
