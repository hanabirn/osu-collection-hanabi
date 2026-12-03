/* ===== 世界盃圖池 tab: browse the official osu! World Cup mappools =====
   OWC / TWC / MWC 4K+7K / CWC, every year. Backed by this site's own index
   (netlify/functions/wc-mappools-list.js, fed by the wc-mappool-crawl-cron.js
   background crawler that parses the ppy/osu-wiki markdown). Pick a
   tournament + year -> pool grouped by round and mod bracket, each map a
   playable card. "把這一輪 / 整屆加入收藏" reuses the same
   applyImportedCollections() tail as the 曲庫分類 facet button.

   Reuses osu.js globals: escHtml, icon, playOsuPreview, copyBeatmapId,
   downloadBeatmapset, addOsuBeatmap, applyImportedCollections,
   showShareToast, getOsuCollection, OSU_MODES. */
const MAPPOOL_TOURNEYS = [
    { key: 'OWC', variant: '', mode: 'standard' },
    { key: 'TWC', variant: '', mode: 'taiko' },
    { key: 'CWC', variant: '', mode: 'catch' },
    { key: 'MWC', variant: '4K', mode: 'mania' },
    { key: 'MWC', variant: '7K', mode: 'mania' },
];

let mappoolsLoaded = false;
let mappoolIndex = null;   // { editions:[{key,variant,year,label,folder,roundCount,mapCount}], coverage, lastRunAt }
let mappoolData = null;    // last-rendered edition payload
let mappoolCur = { key: '', variant: '', folder: '', year: 0 };

function ensureMappoolsLoaded() {
    if (!mappoolsLoaded) loadMappoolIndex();
}

function mappoolTourneyShort(key, variant) {
    return variant ? `${key} ${variant}` : key;
}

function mappoolEditionsFor(key, variant) {
    if (!mappoolIndex) return [];
    return (mappoolIndex.editions || [])
        .filter((e) => e.key === key && (e.variant || '') === (variant || ''))
        .sort((a, b) => a.year - b.year || String(a.folder).localeCompare(String(b.folder)));
}

/* Short label for an edition chip: just the year for most. The three
   pre-2013 OWCs were numbered, and #1/#2 were both in 2011, so those show
   "2011 #1" / "2011 #2" / "2012 #3" — year first (keeps the strip in
   chronological order), ordinal to tell the two 2011s apart. */
function mappoolEditionShort(e) {
    const tok = (e.label || '').trim().split(/\s+/).pop() || '';
    if (/^20\d{2}$/.test(tok)) return tok;
    if (tok.charAt(0) === '#') return `${e.year} ${tok}`;
    return String(e.year);
}

async function loadMappoolIndex() {
    mappoolsLoaded = true;
    const roundsEl = document.getElementById('mappool-rounds');
    if (roundsEl) roundsEl.innerHTML = `<p class="osu-empty">${t('gallery_loading')}</p>`;
    try {
        const res = await fetch('/.netlify/functions/wc-mappools-list');
        if (!res.ok) throw new Error('bad response');
        mappoolIndex = await res.json();
    } catch (e) {
        console.error('Mappool index failed:', e);
        if (roundsEl) roundsEl.innerHTML = `<p class="osu-empty">${t('mappools_load_fail')}</p>`;
        return;
    }
    renderMappoolTourneyTabs();
    renderMappoolCoverage();

    const first = MAPPOOL_TOURNEYS.find((tr) => mappoolEditionsFor(tr.key, tr.variant).length);
    if (first) {
        const eds = mappoolEditionsFor(first.key, first.variant);
        selectMappool(eds[eds.length - 1]);
    } else if (roundsEl) {
        roundsEl.innerHTML = `<p class="osu-empty">${t('mappools_empty')}</p>`;
    }
}

function renderMappoolTourneyTabs() {
    const el = document.getElementById('mappool-tourney-tabs');
    if (!el) return;
    el.innerHTML = MAPPOOL_TOURNEYS.map((tr) => {
        const has = mappoolEditionsFor(tr.key, tr.variant).length;
        const active = mappoolCur.key === tr.key && mappoolCur.variant === (tr.variant || '');
        const ico = typeof modeIconSvg === 'function' ? modeIconSvg(tr.mode) : '';
        return `<button class="osu-mode-tab${active ? ' active' : ''}" ${has ? '' : 'disabled'} onclick="switchMappoolTourney('${tr.key}','${tr.variant}')">${ico} ${mappoolTourneyShort(tr.key, tr.variant)}</button>`;
    }).join('');
}

function renderMappoolEditionStrip() {
    const el = document.getElementById('mappool-edition-strip');
    if (!el) return;
    const eds = mappoolEditionsFor(mappoolCur.key, mappoolCur.variant);
    el.innerHTML = eds.slice().reverse().map((e) => {
        const active = e.folder === mappoolCur.folder;
        return `<button role="tab" aria-selected="${active}" class="mappool-edition-chip${active ? ' active' : ''}" onclick="switchMappoolEdition('${escHtml(e.folder)}')">${escHtml(mappoolEditionShort(e))}</button>`;
    }).join('');
    const cur = el.querySelector('.mappool-edition-chip.active');
    if (cur) cur.scrollIntoView({ inline: 'center', block: 'nearest' });
}

function switchMappoolTourney(key, variant) {
    const eds = mappoolEditionsFor(key, variant);
    if (eds.length) selectMappool(eds[eds.length - 1]);
}

function switchMappoolEdition(folder) {
    const e = mappoolIndex && (mappoolIndex.editions || []).find((x) => x.folder === folder);
    if (e) selectMappool(e);
}

function selectMappool(e) {
    if (!e) return;
    mappoolCur = { key: e.key, variant: e.variant || '', folder: e.folder, year: e.year };
    renderMappoolTourneyTabs();
    renderMappoolEditionStrip();
    loadMappool();
}

async function loadMappool() {
    const roundsEl = document.getElementById('mappool-rounds');
    const addBtn = document.getElementById('mappool-add-event-btn');
    if (addBtn) addBtn.disabled = true;
    if (roundsEl) roundsEl.innerHTML = `<p class="osu-empty">${t('gallery_loading')}</p>`;
    try {
        const res = await fetch(`/.netlify/functions/wc-mappools-list?folder=${encodeURIComponent(mappoolCur.folder)}`);
        if (!res.ok) throw new Error('bad response');
        mappoolData = await res.json();
        mappoolRoundShown = 0;
        renderMappool();
    } catch (e) {
        console.error('Mappool load failed:', e);
        if (roundsEl) roundsEl.innerHTML = `<p class="osu-empty">${t('mappools_load_fail')}</p>`;
    }
}

function mappoolModeApi(m) {
    return (m === 'taiko' || m === 'fruits' || m === 'mania') ? m : 'osu';
}

/* Tournament-style mod badge for a bracket label — the 2-letter hexagon
   icons pools use (NM / HD / HR / DT / FM / TB), plus the osu!mania-only
   ones. `slug` -> a css/osu.css `.mod-badge--<slug>` colour class.
   Keyed by the wiki's full bracket names (the WC crawler emits those) AND
   by the short acronyms (the community-pool editor uses those). */
const MOD_BADGE = {
    'No Mod': { ab: 'NM', slug: 'nm' },
    'Hidden': { ab: 'HD', slug: 'hd' },
    'Hard Rock': { ab: 'HR', slug: 'hr' },
    'Double Time': { ab: 'DT', slug: 'dt' },
    'Nightcore': { ab: 'NC', slug: 'dt' },
    'Free Mod': { ab: 'FM', slug: 'fm' },
    'Tiebreaker': { ab: 'TB', slug: 'tb' },
    'Rice': { ab: 'RC', slug: 'rc' },
    'Long Note': { ab: 'LN', slug: 'ln' },
    'Hybrid': { ab: 'HB', slug: 'hb' },
    'SV': { ab: 'SV', slug: 'sv' },
    'Extreme': { ab: 'EX', slug: 'ex' },
    'Mixed Mod': { ab: 'MM', slug: 'mm' },
    'NM': { ab: 'NM', slug: 'nm' },
    'HD': { ab: 'HD', slug: 'hd' },
    'HR': { ab: 'HR', slug: 'hr' },
    'DT': { ab: 'DT', slug: 'dt' },
    'NC': { ab: 'NC', slug: 'dt' },
    'FM': { ab: 'FM', slug: 'fm' },
    'TB': { ab: 'TB', slug: 'tb' },
    'RC': { ab: 'RC', slug: 'rc' },
    'LN': { ab: 'LN', slug: 'ln' },
    'HB': { ab: 'HB', slug: 'hb' },
    'MM': { ab: 'MM', slug: 'mm' },
    'MIXEDMOD': { ab: 'MM', slug: 'mm' },
    'EZ': { ab: 'EZ', slug: 'nm' },
    'FL': { ab: 'FL', slug: 'tb' },
    'HT': { ab: 'HT', slug: 'dt' },
};

function mappoolBracketHead(label) {
    const b = MOD_BADGE[label] || MOD_BADGE[String(label).trim().toUpperCase()];
    const badge = b
        ? `<span class="mod-badge mod-badge--${b.slug}" aria-hidden="true">${b.ab}</span>`
        : '';
    // Don't repeat the acronym as text when the badge already is it (the
    // community editor labels brackets "NM", the WC wiki "No Mod").
    const text = b && b.ab === String(label).trim().toUpperCase() ? '' : `<span>${escHtml(label)}</span>`;
    return `<div class="mappool-bracket-label">${badge}${text}</div>`;
}

/* slot: "NM1", "HD2", "TB"… — set for the World Cup's strips (their cover is
   the wide slimcover, sharp at that shape); the community pools keep cards */
function renderMappoolCard(mp, inCollection, slot) {
    const setId = mp.setId;
    const cover = `https://assets.ppy.sh/beatmaps/${setId}/covers/${slot ? 'slimcover@2x' : 'card@2x'}.jpg`;
    const title = mp.resolved ? (mp.title || '') : (mp.wikiText || `#${mp.beatmapId}`);
    const artist = mp.resolved ? (mp.artist || '') : '';
    const creator = mp.resolved ? (mp.creator || '') : '';
    const meta = [];
    if (typeof mp.stars === 'number') meta.push(`${mp.stars.toFixed(2)}★`);
    if (mp.version && !slot) meta.push(escHtml(mp.version)); // the strip has room for stars and BPM only
    if (typeof mp.bpm === 'number') meta.push(`${Math.round(mp.bpm)} BPM`);
    const openUrl = `https://osu.ppy.sh/beatmapsets/${setId}#${mappoolModeApi(mp.mode)}/${mp.beatmapId}`;
    return `
    <div class="osu-card${mp.isTiebreaker ? ' mappool-tb' : ''}" onclick="window.open('${openUrl}','_blank')">
        <div class="osu-card-bg" style="background-image:url('${cover}')"></div>
        <div class="osu-card-overlay"></div>
        <button class="card-add-btn${inCollection ? ' in-collection' : ''}" ${inCollection ? 'disabled' : `onclick="addMappoolCardToCollection(${setId}, event)"`} title="${inCollection ? t('farm_in_collection') : t('farm_add_btn_title')}">${icon(inCollection ? 'check' : 'plus')}</button>
        <button class="osu-copy-btn" onclick="copyBeatmapId(${setId}, event)" title="${t('mappools_copy_id')}">${icon('copy')}</button>
        <button class="osu-download-btn" onclick="downloadBeatmapset(${setId}, event)" title="${t('osu_download_btn_title')}">${icon('download')}</button>
        <button class="osu-play-btn" onclick="playOsuPreview(${setId}, event)" title="${t('mappools_preview')}">${playBtnIcon()}</button>
        ${slot ? `<span class="mappool-slot">${escHtml(slot)}</span>` : ''}
        <div class="osu-card-info">
            <div class="osu-card-title">${escHtml(title)}</div>
            <div class="osu-card-artist">${escHtml(artist)}</div>
            <div class="osu-card-mapper">${creator ? t('mapped_by', { n: escHtml(creator) }) : ''}</div>
            <div class="catalog-card-meta">${meta.length ? `<span>${meta.join(' · ')}</span>` : ''}</div>
        </div>
    </div>`;
}

function mappoolMapCount(d) {
    let n = 0;
    for (const r of (d.rounds || [])) for (const b of r.brackets) n += b.maps.length;
    return n;
}

/* Summary strip: which edition is showing, how big it is, and the
   whole-event collect action. */
function renderMappoolSummary() {
    const box = document.getElementById('mappool-summary');
    const titleEl = document.getElementById('mappool-summary-title');
    const statsEl = document.getElementById('mappool-summary-stats');
    const addBtn = document.getElementById('mappool-add-event-btn');
    if (!box || !titleEl || !statsEl || !mappoolData) return;
    const d = mappoolData;
    const tr = MAPPOOL_TOURNEYS.find((x) => x.key === d.key && (x.variant || '') === (d.variant || ''));
    const ico = tr && typeof modeIconSvg === 'function' ? modeIconSvg(tr.mode) : '';
    titleEl.innerHTML = `${ico}<span>${escHtml(d.label)}</span>`;
    statsEl.textContent = t('mappools_stats', { r: (d.rounds || []).length, n: mappoolMapCount(d).toLocaleString() });
    if (addBtn) addBtn.disabled = !(d.rounds && d.rounds.length);
    box.hidden = false;
}

/* Sticky jump-bar over the round sections. */
/* One round shows at a time: the chips above are its tabs (a whole World Cup
   pool is seven rounds, too long a page to scroll through). */
let mappoolRoundShown = 0;
function renderMappoolRoundNav() {
    const el = document.getElementById('mappool-round-nav');
    if (!el || !mappoolData) return;
    el.setAttribute('role', 'tablist');
    el.innerHTML = (mappoolData.rounds || []).map((r, ri) =>
        `<button class="mappool-round-nav-chip${ri === mappoolRoundShown ? ' active' : ''}" role="tab" aria-selected="${ri === mappoolRoundShown}" onclick="scrollToMappoolRound(${ri})">${escHtml(r.name)}</button>`
    ).join('');
}

function scrollToMappoolRound(ri) {
    mappoolRoundShown = ri;
    document.querySelectorAll('#mappool-rounds .mappool-round').forEach((el, i) => { el.hidden = i !== ri; });
    renderMappoolRoundNav();
}

function renderMappool() {
    const roundsEl = document.getElementById('mappool-rounds');
    const navEl = document.getElementById('mappool-round-nav');
    if (!roundsEl || !mappoolData) return;
    const d = mappoolData;

    renderMappoolSummary();

    if (!d.rounds || !d.rounds.length) {
        roundsEl.innerHTML = `<p class="osu-empty">${t('mappools_empty')}</p>`;
        if (navEl) navEl.innerHTML = '';
        return;
    }

    const collected = new Set(OSU_MODES.flatMap((m) => (getOsuCollection()[m] || []).map((s) => s.beatmapset_id)));
    const dl = icon('download');
    const sc = icon('play', { filled: true });

    roundsEl.innerHTML = d.rounds.map((r, ri) => {
        const links = [];
        if (r.mappackUrl) links.push(`<a class="mappool-round-link" href="${escHtml(r.mappackUrl)}" target="_blank" rel="noopener" title="${t('mappools_mappack')}" aria-label="${t('mappools_mappack')}">${dl}</a>`);
        if (r.showcaseUrl) links.push(`<a class="mappool-round-link" href="${escHtml(r.showcaseUrl)}" target="_blank" rel="noopener" title="${t('mappools_showcase')}" aria-label="${t('mappools_showcase')}">${sc}</a>`);
        // each mod's maps in one box, edged in the mod's colour; the boxes flow in columns
        const brackets = r.brackets.map((b) => {
            const mb = MOD_BADGE[b.label] || MOD_BADGE[String(b.label).trim().toUpperCase()];
            const ab = mb ? mb.ab : (b.maps.some((x) => x.isTiebreaker) ? 'TB' : '');
            const cards = b.maps.map((mp, i) => renderMappoolCard(mp, collected.has(mp.setId), `${ab || String(b.label).trim().slice(0, 3).toUpperCase()}${b.maps.length > 1 ? i + 1 : ''}`)).join('');
            return `<div class="mappool-bracket mappool-bracket--${mb ? mb.slug : 'tb'}">${mappoolBracketHead(b.label)}<div class="osu-collection mappool-list">${cards}</div></div>`;
        }).join('');
        return `
        <div class="mappool-round" id="mappool-round-${ri}"${ri === mappoolRoundShown ? '' : ' hidden'}>
            <div class="mappool-round-head">
                <h3>${escHtml(r.name)}</h3>
                ${links.length ? `<div class="mappool-round-links">${links.join('')}</div>` : ''}
                <button class="mappool-round-add" onclick="addMappoolRoundToCollection(${ri})">${t('mappools_round_add_btn')}</button>
            </div>
            <div class="mappool-brackets">${brackets}</div>
        </div>`;
    }).join('');

    renderMappoolRoundNav();
}

function renderMappoolCoverage() {
    const el = document.getElementById('mappool-coverage');
    if (!el || !mappoolIndex) return;
    const c = mappoolIndex.coverage;
    if (!c || !mappoolIndex.lastRunAt) {
        el.textContent = t('catalog_coverage_pending');
        return;
    }
    el.textContent = t('mappools_coverage', {
        e: c.editions || 0,
        n: (c.maps || 0).toLocaleString(),
        t: new Date(mappoolIndex.lastRunAt).toLocaleDateString(),
    });
}

/* ── add-to-collection ── */
function mappoolRoundSetIds(ri) {
    const r = mappoolData && mappoolData.rounds && mappoolData.rounds[ri];
    if (!r) return [];
    return [...new Set(r.brackets.flatMap((b) => b.maps.map((m) => m.setId)).filter(Boolean))];
}
function mappoolEventSetIds() {
    if (!mappoolData) return [];
    return [...new Set(mappoolData.rounds.flatMap((r) => r.brackets.flatMap((b) => b.maps.map((m) => m.setId))).filter(Boolean))];
}

async function addMappoolCardToCollection(setId, event) {
    await addSetFromCardButton(setId, event);
    renderMappool();
}

async function addMappoolRoundToCollection(ri) {
    const r = mappoolData && mappoolData.rounds && mappoolData.rounds[ri];
    if (!r) return;
    await mappoolImport(`${mappoolData.label} · ${r.name}`, mappoolRoundSetIds(ri));
}

async function addMappoolEventToCollection() {
    if (!mappoolData) return;
    await mappoolImport(mappoolData.label, mappoolEventSetIds());
}

async function mappoolImport(label, ids) {
    if (!ids.length) { alert(t('mappools_empty')); return; }
    if (!confirm(t('mappools_add_confirm', { name: label, n: ids.length }))) return;
    const named = [{ name: label, entries: ids.map((id) => ({ setId: id })) }];
    try {
        const report = await applyImportedCollections(named, (msg) => {
            if (typeof showShareToast === 'function') showShareToast(msg);
        });
        showShareToast(t('mappools_add_done', { name: label, n: report.addedSets, cat: report.touchedCats }));
    } catch (e) {
        console.error('Mappool import failed:', e);
        alert(t('mappools_load_fail'));
    }
    renderMappool();
}

/* Called from refreshDynamicContent() on a site-language switch — the
   tourney tabs / edition strip / summary / cards are built in JS. */
function refreshMappoolsLocalized() {
    if (typeof refreshCommunityMappoolsLocalized === 'function') refreshCommunityMappoolsLocalized();
    if (!mappoolsLoaded) return;
    renderMappoolTourneyTabs();
    renderMappoolEditionStrip();
    renderMappoolCoverage();
    if (mappoolData) renderMappool();
}
