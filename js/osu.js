/* ===== Small helpers ported from the main site's js/quiz.js (osu.js's only
   two external dependencies there) — inlined here since this site doesn't
   load quiz.js. ===== */
function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function showShareToast(msg) {
    let toast = document.getElementById('share-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'share-toast';
        document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.className = 'share-toast show';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function() { toast.className = 'share-toast'; }, 2500);
}

/* A toast with an 復原 button, for actions that happen at once instead of
   asking first. Its own element rather than #share-toast, so a routine
   confirmation fired meanwhile can't replace the button (same reasoning
   as #site-update-toast in js/pwa.js). A newer undo replaces an older one. */
function showUndoToast(msg, onUndo) {
    let toast = document.getElementById('undo-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'undo-toast';
        toast.setAttribute('role', 'status');
        document.body.appendChild(toast);
    }
    const hide = () => { clearTimeout(toast._timer); toast.className = 'share-toast undo-toast'; };
    toast.innerHTML = `<span>${escHtml(msg)}</span><button type="button" class="undo-toast-btn">${escHtml(t('osu_undo'))}</button>`;
    toast.querySelector('button').onclick = () => { hide(); onUndo(); };
    toast.className = 'share-toast undo-toast show';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(hide, 6000);
}

/* Builds the numbered-button portion of a pagination bar, collapsing long
   runs into a "…" — used by this file, public-collections.js and
   farm-maps.js, all of which can page into the hundreds/thousands and would
   otherwise render one button per page. Keeps first/last page plus a small
   window around the current page always reachable. onClickForPage(i) returns
   the onclick JS for page i (each caller wires it to its own page-load fn). */
function buildPaginationPageButtons(currentPage, totalPages, onClickForPage) {
    const windowSize = 2;
    const pageSet = new Set([0, totalPages - 1]);
    for (let i = currentPage - windowSize; i <= currentPage + windowSize; i++) {
        if (i >= 0 && i < totalPages) pageSet.add(i);
    }
    const sorted = [...pageSet].sort((a, b) => a - b);

    let html = '';
    let prev = null;
    sorted.forEach(i => {
        if (prev !== null && i - prev > 1) {
            html += `<span class="osu-page-ellipsis">…</span>`;
        }
        html += `<button class="osu-page-btn ${i === currentPage ? 'active' : ''}" onclick="${onClickForPage(i)}">${i + 1}</button>`;
        prev = i;
    });
    return html;
}

/* ===== osu! Collection ===== */
const OSU_MODES = ['standard', 'taiko', 'catch', 'mania'];
const OSU_MODE_NAMES = { 0: 'standard', 1: 'taiko', 2: 'catch', 3: 'mania' };
const OSU_MODE_LABELS = ['Standard', 'Taiko', 'Catch', 'Mania'];
// This site's frontend mode keys differ from osu!'s own API/URL mode strings
// (see also FARM_MODE_TO_API in js/farm-maps.js, same mapping).
const OSU_API_MODE = { standard: 'osu', taiko: 'taiko', catch: 'fruits', mania: 'mania' };

// osu! API v2 LanguageEnum id -> flag emoji + i18n key (see
// netlify/functions/osu-beatmapset.js). Names resolve through t() so the
// card badge follows the site UI language; the API's own English name is
// the fallback when a locale is missing the key.
const OSU_LANGUAGES = {
    1:  { flag: '🌐', key: 'lang_unspecified' },
    2:  { flag: '🇬🇧', key: 'lang_english' },
    3:  { flag: '🇯🇵', key: 'lang_japanese' },
    4:  { flag: '🇨🇳', key: 'lang_chinese' },
    5:  { flag: '🎵', key: 'lang_instrumental' },
    6:  { flag: '🇰🇷', key: 'lang_korean' },
    7:  { flag: '🇫🇷', key: 'lang_french' },
    8:  { flag: '🇩🇪', key: 'lang_german' },
    9:  { flag: '🇸🇪', key: 'lang_swedish' },
    10: { flag: '🇪🇸', key: 'lang_spanish' },
    11: { flag: '🇮🇹', key: 'lang_italian' },
    12: { flag: '🇷🇺', key: 'lang_russian' },
    13: { flag: '🇵🇱', key: 'lang_polish' },
    14: { flag: '🏳️', key: 'lang_other' },
};
/* A language's flag as an image: Windows has no flag emoji (it shows "JP",
   "CN" letters instead). flagcdn.com, same as player flags elsewhere.
   Languages without a country get an icon (music note / globe). */
const OSU_LANG_CC = { 2: 'gb', 3: 'jp', 4: 'cn', 6: 'kr', 7: 'fr', 8: 'de', 9: 'se', 10: 'es', 11: 'it', 12: 'ru', 13: 'pl' };
function osuLangFlagHtml(langId, cls = 'lang-flag') {
    const cc = OSU_LANG_CC[langId];
    if (cc) return `<img class="${cls}" src="https://flagcdn.com/${cc}.svg" alt="" loading="lazy" onerror="this.remove()">`;
    return `<span class="${cls} ${cls}--icon">${icon(Number(langId) === 5 ? 'music' : 'globe')}</span>`;
}
function osuLangEntry(set) { return set && set.language ? OSU_LANGUAGES[set.language.id] : null; }
function osuLangFlag(set) { const e = osuLangEntry(set); return e ? e.flag : '🌐'; }
function osuLangName(set) {
    const e = osuLangEntry(set);
    if (e) return t(e.key);
    return (set && set.language && set.language.name) || '';
}

/* osu! API v2 genre ids (osu.ppy.sh/docs — Genre). 8 is unused. */
const OSU_GENRES = {
    1: 'genre_unspecified', 2: 'genre_video_game', 3: 'genre_anime', 4: 'genre_rock',
    5: 'genre_pop', 6: 'genre_other', 7: 'genre_novelty', 9: 'genre_hiphop',
    10: 'genre_electronic', 11: 'genre_metal', 12: 'genre_classical', 13: 'genre_folk', 14: 'genre_jazz',
};
function osuGenreName(set) {
    const g = set && set.genre;
    if (!g) return '';
    return OSU_GENRES[g.id] ? t(OSU_GENRES[g.id]) : (g.name || '');
}

/* Collapses an osu! Artist string to its lead artist for the artist filter:
   "Camellia feat. Nanahira" and "ClariS (CV: ...)" both key on the part
   before the qualifier. Deliberately conservative — only strips a trailing
   feat./ft./featuring or (CV: ...), never inner separators like "&", ",",
   or "vs." (a mashup stays its own entry). */
function primaryArtist(artist) {
    let a = (artist || '').trim();
    if (!a) return '';
    a = a.replace(/\s*\((?:CV|cv)[:：][^)]*\)\s*$/, '');
    a = a.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, '');
    return a.trim();
}

/* Every artist a set should be findable under: the lead artist (as above)
   plus any name credited after a feat./ft./featuring, split on the safe
   separators only (",", "&", "×", " x "). Deduped. "vs." mashups and
   "(CV: ...)" are still left whole by primaryArtist() — this only expands
   the feat. tail. */
function artistKeys(artist) {
    const raw = (artist || '').trim();
    if (!raw) return [];
    const keys = new Set();
    const lead = primaryArtist(raw);
    if (lead) keys.add(lead);
    const m = raw.match(/\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i);
    if (m) {
        const tail = m[1].replace(/\s*\([^)]*\)\s*$/, '');   // drop a trailing "(...)" on the chunk
        for (const part of tail.split(/\s*[,&×]\s*|\s+x\s+/i)) {
            const p = part.trim();
            if (p) keys.add(p);
        }
    }
    return [...keys];
}

const MODE_ICON_PATHS = {
    standard: '<circle cx="50" cy="50" r="41"/><circle cx="50" cy="50" r="22" fill="currentColor" stroke="none"/>',
    taiko: '<circle cx="50" cy="50" r="41"/><circle cx="50" cy="50" r="29"/><line x1="50" y1="21" x2="50" y2="79"/>',
    catch: '<circle cx="50" cy="50" r="41"/><circle cx="50" cy="38" r="7" fill="currentColor" stroke="none"/><circle cx="38" cy="60" r="5.5" fill="currentColor" stroke="none"/><circle cx="62" cy="60" r="5.5" fill="currentColor" stroke="none"/>',
    mania: '<circle cx="50" cy="50" r="41"/><rect x="31" y="39" width="8" height="22" rx="4" fill="currentColor" stroke="none"/><rect x="42" y="31" width="8" height="38" rx="4" fill="currentColor" stroke="none"/><rect x="53" y="31" width="8" height="38" rx="4" fill="currentColor" stroke="none"/><rect x="64" y="39" width="8" height="22" rx="4" fill="currentColor" stroke="none"/>'
};
function modeIconSvg(mode, color) {
    const path = MODE_ICON_PATHS[mode];
    if (!path) return '';
    const style = color ? ` style="color:${color}"` : '';
    return `<svg class="mode-icon-inline"${style} viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="6">${path}</svg>`;
}

/* Star-rating colour scale matching osu!'s own beatmap pages (light blue for
   low SR, shifting through green/yellow/red/purple up to near-black for very
   high SR). Stops taken from osu-web's difficulty colour table. */
const STAR_COLOR_STOPS = [
    [0.1, [79, 192, 255]],
    [1.25, [79, 192, 255]],
    [2.0, [79, 255, 213]],
    [2.5, [124, 255, 79]],
    [3.3, [246, 240, 92]],
    [4.2, [255, 128, 104]],
    [4.9, [255, 78, 111]],
    [5.8, [198, 69, 184]],
    [6.7, [101, 99, 222]],
    [7.7, [24, 21, 142]],
    [9.0, [0, 0, 0]],
];
/* osu!'s own colour table runs all the way to near-black at the high-SR end,
   which reads fine on their white beatmap pages but disappears against this
   site's dark card backgrounds. Lift any colour below a minimum luminance by
   mixing it toward white by just enough to hit that floor exactly (mixing is
   linear in each channel, so this ratio is exact, not approximate) — keeps
   the hue direction (still reads as "the dark end") while staying visible. */
function liftForContrast(rgb, minLum = 92) {
    const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    if (lum >= minLum) return rgb;
    const r = (minLum - lum) / (255 - lum);
    return rgb.map(v => v + (255 - v) * r);
}
function starRatingColor(stars) {
    stars = Number(stars) || 0;
    const stops = STAR_COLOR_STOPS;
    if (stars <= 0) return '#888';
    if (stars <= stops[0][0]) return rgbHex(liftForContrast(stops[0][1]));
    for (let i = 1; i < stops.length; i++) {
        if (stars <= stops[i][0]) {
            const [s0, c0] = stops[i - 1];
            const [s1, c1] = stops[i];
            const t = (stars - s0) / (s1 - s0);
            return rgbHex(liftForContrast(c0.map((v, idx) => v + (c1[idx] - v) * t)));
        }
    }
    return rgbHex(liftForContrast(stops[stops.length - 1][1]));
}
function rgbHex(rgb) {
    return '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

/* A star rating as osu!'s beatmap pages show it: a badge in the difficulty's
   own colour (osu!'s table, not lifted: the badge carries its own contrast),
   dark text up to 6.5★ and bright yellow above, where the badge turns deep
   purple to black; the star is the ⭐ emoji. size: 'lg' for headings. */
function starRawColor(stars) {
    stars = Number(stars) || 0;
    const stops = STAR_COLOR_STOPS;
    if (stars <= stops[0][0]) return rgbHex(stops[0][1]);
    for (let i = 1; i < stops.length; i++) {
        if (stars <= stops[i][0]) {
            const [s0, c0] = stops[i - 1];
            const [s1, c1] = stops[i];
            const k = (stars - s0) / (s1 - s0);
            return rgbHex(c0.map((v, idx) => v + (c1[idx] - v) * k));
        }
    }
    return rgbHex(stops[stops.length - 1][1]);
}
function starBadge(stars, size = '') {
    const sr = Number(stars) || 0;
    const fg = sr >= 6.5 ? '#ffd966' : 'rgba(0, 0, 0, 0.78)';
    return `<span class="sr-badge${size ? ` is-${size}` : ''}" style="--sr-bg:${starRawColor(sr)};--sr-fg:${fg}"><span class="sr-badge-star" aria-hidden="true">⭐</span>${sr.toFixed(2)}</span>`;
}

/* Mode icon tinted by star rating, with a native hover tooltip showing the
   exact SR (and optional difficulty name) — mirrors osu!'s own beatmap page.
   Pass `url` to make the icon itself jump straight to that difficulty on
   osu! (stopping the click from also bubbling to the card's own onclick). */
function modeDiffIcon(mode, stars, label, url) {
    const color = starRatingColor(stars);
    const starsStr = (Number(stars) || 0).toFixed(2);
    // nbsp between the value and the star so "5.23 ⭐" never wraps apart.
    const titleText = label ? `${label} ${starsStr} ⭐` : `${starsStr} ⭐`;
    const clickAttr = url ? ` onclick="event.stopPropagation();window.open('${url}','_blank')" style="cursor:pointer"` : '';
    return `<span class="mode-diff-icon" title="${escHtml(titleText)}"${clickAttr}>${modeIconSvg(mode, color)}</span>`;
}
let osuCurrentTab = 'standard';
let osuCurrentAudio = null;
// Persisted across visits so a returning visitor doesn't have to re-lower a
// loud default every time — read once at load, written on every slider move.
const OSU_VOLUME_KEY = 'osu_preview_volume';
let osuVolume = (() => {
    // 2026-12-15 the slider became squared (osuVolumeCurve): a position saved before moves to its square
    // root once, so the visitor hears the same loudness as before
    try {
        if (!localStorage.getItem('osu_volume_curve2')) {
            const old = parseFloat(localStorage.getItem(OSU_VOLUME_KEY));
            if (old >= 0 && old <= 1) localStorage.setItem(OSU_VOLUME_KEY, String(Math.round(Math.sqrt(old) * 100) / 100));
            localStorage.setItem('osu_volume_curve2', '1');
        }
    } catch { /* storage blocked */ }
    const saved = parseFloat(localStorage.getItem(OSU_VOLUME_KEY));
    return saved >= 0 && saved <= 1 ? saved : 0.5;
})();
// Ears hear loudness on a log scale: a slider that sets the volume straight (half way = half the
// amplitude, only -6 dB) still sounds loud in its middle. Squaring it puts the middle at -12 dB,
// about where a system / headphone volume knob has its middle (owner 2026-12-15). Every sound
// slider on the site uses this (replay player, intro; bgm.js uses the cube).
function osuVolumeCurve(v) { v = Math.max(0, Math.min(1, Number(v) || 0)); return v * v; }
// #osu-volume itself only exists once #osu-mini-player is first built
// (ensureOsuMiniPlayer() in playOsuPreview()), where its initial value is
// set inline from osuVolume directly — nothing to sync at load time here.

// Phones/tablets: the hardware volume keys change the system media volume,
// which a page can neither read nor be notified of, so an in-page slider
// only drifts out of step with them — and iOS ignores
// HTMLMediaElement.volume altogether. There previews play at full volume,
// the keys are the one control, and the slider row is hidden
// (css/osu.css). Without this a volume saved low on the slider earlier
// would stay stuck low with no way to raise it.
const OSU_TOUCH_VOLUME = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
function osuPlaybackVolume() {
    return OSU_TOUCH_VOLUME ? 1 : osuVolumeCurve(osuVolume);
}
let osuPage = 0;
let osuSortMode = 'default';
let osuSearchQuery = '';
let osuLangFilter = 'all';     // 'all' | 'unknown' | '<language id>'
let osuGenreFilter = 'all';    // 'all' | 'unknown' | '<genre id>'
let osuSourceFilter = 'all';   // 'all' | 'none' | '<source string>'
let osuArtistFilter = 'all';   // 'all' | '<primary artist string>'
// 12 fills 4, 3 or 2 columns evenly (the grid drops columns as the page narrows).
const OSU_PAGE_SIZE = 12;
// Populated by renderOsuCollection() on every render — the current page's
// sets, one representative (hardest-visible-difficulty) beatmap id + mode
// each, for checkCollectionPlayedStatus() to check against. See its own
// comment at the assignment site for why it's per-set, not per-difficulty.
let osuPageCheckTargets = [];
// The current tab+search+filter's full set list (every page, pre-pagination)
// — batchDownloadCollectionView() downloads this, not just the visible page.
let osuCurrentViewSets = [];

function osuAvatarUrl(userId) {
    return `/.netlify/functions/osu-avatar?id=${userId}`;
}

function filterOsuCollection(query) {
    osuSearchQuery = query.trim();
    osuPage = 0;
    renderOsuCollection();
}

/* Scrolls a card into view and pulses an outline on it so the eye lands
   on it — used when jumping to one specific map (global search). */
function flashOsuCard(card) {
    if (!card) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    card.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    card.classList.remove('osu-card-flash');
    void card.offsetWidth; // restart the animation if it's already running
    card.classList.add('osu-card-flash');
    clearTimeout(card._flashTimer);
    card._flashTimer = setTimeout(() => card.classList.remove('osu-card-flash'), 2000);
}

/* Opens the collection on the page holding one set: its own mode tab, with
   the search box cleared. Filters are only reset when they hide the set,
   and 全部歌曲 is the last resort. Returns false if the set isn't there. */
function jumpToOsuSet(setId) {
    const col = getOsuCollection();
    const home = OSU_MODES.find(m => col[m].some(s => s.beatmapset_id === setId));
    if (!home) return false;
    if (typeof switchTab === 'function') switchTab('collection');
    const input = document.getElementById('osu-search-input');
    if (input) input.value = '';
    osuSearchQuery = '';
    const showTab = mode => {
        clearAllOsuTabActive();
        document.querySelector(`#osu-collection-tabs [data-mode="${mode}"]`)?.classList.add('active');
        osuCurrentTab = mode;
        osuPage = 0;
        renderOsuCollection();
    };
    const indexInView = () => osuCurrentViewSets.findIndex(s => s.beatmapset_id === setId);
    showTab(home);
    if (indexInView() < 0) {
        osuModeFilter = osuLangFilter = osuGenreFilter = osuSourceFilter = osuArtistFilter = 'all';
        renderOsuCollection();
    }
    if (indexInView() < 0) showTab('all');
    const idx = indexInView();
    if (idx < 0) return false;
    const page = Math.floor(idx / osuPageSize());
    if (page !== osuPage) { osuPage = page; renderOsuCollection(); }
    flashOsuCard(document.querySelector(`#osu-collection [data-set-id="${setId}"]`));
    return true;
}

function switchOsuSort(mode) {
    osuSortMode = mode;
    osuPage = 0;
    renderOsuCollection();
}

/* 顯示方式 (cards / cover wall) and 分組 (none / by artist), remembered per
   browser. The wall shows small square covers, so it pages 40 at a time. */
const OSU_VIEW_KEY = 'osu_collection_view';
const OSU_GROUP_KEY = 'osu_collection_group';
const OSU_WALL_PAGE_SIZE = 40;
function readOsuPref(key, allowed) {
    try {
        const v = localStorage.getItem(key);
        return allowed.includes(v) ? v : allowed[0];
    } catch { return allowed[0]; }
}
let osuViewMode = readOsuPref(OSU_VIEW_KEY, ['cards', 'wall']);
let osuGroupMode = readOsuPref(OSU_GROUP_KEY, ['none', 'artist']);
/* Card view: the grid fits as many columns as the width allows (css/osu.css
   #osu-collection), so a page is 3 rows of however many that is, and never
   fewer than OSU_PAGE_SIZE: 12 on a 4-column page, 18 on a wide screen's 6. */
const OSU_PAGE_ROWS = 3;
let osuGridCols = 0;
function osuGridColumns() {
    const el = document.getElementById('osu-collection');
    if (!el || !el.offsetParent || el.classList.contains('osu-collection--wall')) return osuGridCols || 4;
    const n = getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
    return n > 0 ? n : 4;
}
function osuPageSize() {
    if (osuViewMode === 'wall') return OSU_WALL_PAGE_SIZE;
    osuGridCols = osuGridColumns();
    return Math.max(OSU_PAGE_SIZE, osuGridCols * OSU_PAGE_ROWS);
}
/* Re-page when the column count changes (window resized, or the list was
   first drawn while its tab was hidden), keeping the first card on screen. */
function watchOsuGridColumns() {
    const el = document.getElementById('osu-collection');
    if (!el || typeof ResizeObserver !== 'function') return;
    new ResizeObserver(() => {
        if (osuViewMode === 'wall' || !el.offsetParent) return;
        const prevCols = osuGridCols;
        const cols = osuGridColumns();
        if (!prevCols || cols === prevCols) return;
        const firstIndex = osuPage * Math.max(OSU_PAGE_SIZE, prevCols * OSU_PAGE_ROWS);
        osuPage = Math.floor(firstIndex / Math.max(OSU_PAGE_SIZE, cols * OSU_PAGE_ROWS));
        renderOsuCollection();
    }).observe(el);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchOsuGridColumns);
else watchOsuGridColumns();
function switchOsuView(mode) {
    osuViewMode = mode === 'wall' ? 'wall' : 'cards';
    try { localStorage.setItem(OSU_VIEW_KEY, osuViewMode); } catch {}
    osuPage = 0;
    renderOsuCollection();
}
function switchOsuGroup(mode) {
    osuGroupMode = mode === 'artist' ? 'artist' : 'none';
    try { localStorage.setItem(OSU_GROUP_KEY, osuGroupMode); } catch {}
    osuPage = 0;
    renderOsuCollection();
}

/* Groups by lead artist (feat./CV parts dropped, case-insensitive), biggest
   group first, then by name; the current sort order is kept inside each
   group. Artists with a single song share one 其他歌手 group at the end
   (otherwise most of a big collection is one-tile rows), and so does an
   unknown artist. Each set gets __groupKey/__groupLabel/__groupSize for the
   headers. */
const OSU_GROUP_OTHERS = '\u0000others';
function groupOsuSetsByArtist(sets) {
    const groups = new Map();
    for (const s of sets) {
        const lead = primaryArtist(s.artist);
        const key = lead.toLowerCase();
        if (!groups.has(key)) groups.set(key, { label: lead, sets: [] });
        groups.get(key).sets.push(s);
    }
    const named = [];
    const others = [];
    for (const [key, g] of groups) {
        if (key && g.sets.length > 1) named.push([key, g]);
        else others.push(...g.sets);
    }
    named.sort(([, a], [, b]) => (b.sets.length - a.sets.length) || a.label.localeCompare(b.label));
    if (others.length) named.push([OSU_GROUP_OTHERS, { label: t('osu_group_others'), sets: others }]);
    return named.flatMap(([key, g]) => g.sets.map(s => ({ ...s, __groupKey: key, __groupLabel: g.label, __groupSize: g.sets.length })));
}

/* 最愛 / 全部歌曲 / a category mix every mode: 模式 picks one (a set counts if it
   has a difficulty in that mode). Hidden on the mode tabs themselves. */
let osuModeFilter = 'all';
function switchOsuModeFilter(v) {
    osuModeFilter = v;
    osuPage = 0;
    renderOsuCollection();
}
function osuSetHasMode(s, m) {
    return (s.beatmaps || []).some(b => (OSU_MODE_NAMES[b.mode_int] || s.__mode) === m);
}
function renderOsuModeFilterOptions(sets) {
    const sel = document.getElementById('osu-mode-filter');
    if (!sel) return;
    const show = !OSU_MODES.includes(osuCurrentTab);
    sel.style.display = show ? '' : 'none';
    if (!show) return;
    const label = { standard: 'osu!', taiko: 'Taiko', catch: 'Catch', mania: 'Mania' };
    const counts = Object.fromEntries(OSU_MODES.map(m => [m, sets.filter(s => osuSetHasMode(s, m)).length]));
    if (osuModeFilter !== 'all' && !counts[osuModeFilter]) osuModeFilter = 'all';
    sel.innerHTML = `<option value="all">${escHtml(t('catalog_mode_all'))}</option>`
        + OSU_MODES.filter(m => counts[m]).map(m => `<option value="${m}">${label[m]} (${counts[m]})</option>`).join('');
    sel.value = osuModeFilter;
}

function switchOsuLangFilter(v) {
    osuLangFilter = v;
    osuPage = 0;
    renderOsuCollection();
}

function switchOsuGenreFilter(v) {
    osuGenreFilter = v;
    osuPage = 0;
    renderOsuCollection();
}

function switchOsuSourceFilter(v) {
    osuSourceFilter = v;
    osuPage = 0;
    renderOsuCollection();
}

function switchOsuArtistFilter(v) {
    osuArtistFilter = v;
    osuPage = 0;
    renderOsuCollection();
}

/* Rebuilds #osu-lang-filter's options from the languages present in `sets`
   (+ "all", + "unlabeled" if any set has no language yet), keeping the
   current selection. Called from renderOsuCollection() so it also
   re-localizes on a language switch (refreshDynamicContent -> renderOsuCollection). */
function renderOsuLangFilterOptions(sets) {
    const sel = document.getElementById('osu-lang-filter');
    if (!sel) return;
    const ids = new Set();
    let hasUnknown = false;
    for (const s of sets) {
        if (s.language && s.language.id) ids.add(s.language.id);
        else hasUnknown = true;
    }
    const ordered = [...ids].sort((a, b) => a - b);
    let html = `<option value="all">${t('osu_lang_filter_all')}</option>`;
    for (const id of ordered) {
        const e = OSU_LANGUAGES[id];
        const name = e ? t(e.key) : String(id);
        const flag = e ? e.flag : '🌐';
        html += `<option value="${id}">${flag} ${escHtml(name)}</option>`;
    }
    if (hasUnknown) html += `<option value="unknown">🌐 ${t('lang_unknown')}</option>`;
    if (osuLangFilter !== 'all' && osuLangFilter !== 'unknown' && !ids.has(Number(osuLangFilter))) {
        osuLangFilter = 'all';   // selected language no longer present (tab switch / removal)
    }
    sel.innerHTML = html;
    sel.value = osuLangFilter;
}

/* Same idea as the language filter but for API v2 genre (a fixed enum).
   Hidden entirely when the current tab's sets don't span at least two
   genres — nothing to choose between. */
function renderOsuGenreFilterOptions(sets) {
    const sel = document.getElementById('osu-genre-filter');
    if (!sel) return;
    const ids = new Set();
    let hasUnknown = false;
    for (const s of sets) {
        if (s.genre && s.genre.id) ids.add(s.genre.id);
        else hasUnknown = true;
    }
    if (ids.size + (hasUnknown ? 1 : 0) < 2) {
        sel.style.display = 'none';
        osuGenreFilter = 'all';   // no visible control — don't leave a hidden filter applied
        return;
    }
    sel.style.display = '';
    let html = `<option value="all">${t('osu_genre_filter_all')}</option>`;
    for (const id of [...ids].sort((a, b) => a - b)) {
        const name = OSU_GENRES[id] ? t(OSU_GENRES[id]) : String(id);
        html += `<option value="${id}">${escHtml(name)}</option>`;
    }
    if (hasUnknown) html += `<option value="unknown">${t('lang_unknown')}</option>`;
    if (osuGenreFilter !== 'all' && osuGenreFilter !== 'unknown' && !ids.has(Number(osuGenreFilter))) {
        osuGenreFilter = 'all';
    }
    sel.innerHTML = html;
    sel.value = osuGenreFilter;
}

/* Source is free text with a long tail, so unlike language/genre this list
   is built from whatever's actually in the collection: one option per
   source carrying >=2 maps (rarer ones fold into "all"), most-common first,
   plus "(no source)". Hidden when there's nothing worth filtering by. */
function renderOsuSourceFilterOptions(sets) {
    const sel = document.getElementById('osu-source-filter');
    if (!sel) return;
    const counts = new Map();
    let hasNone = false;
    for (const s of sets) {
        const src = (s.source || '').trim();
        if (src) counts.set(src, (counts.get(src) || 0) + 1);
        else hasNone = true;
    }
    const shown = [...counts.entries()]
        .filter(([, n]) => n >= 2)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (shown.length + (hasNone ? 1 : 0) < 2) {
        sel.style.display = 'none';
        osuSourceFilter = 'all';
        return;
    }
    sel.style.display = '';
    // If a filtered-on source has since dropped below the >=2 cutoff, keep
    // it as an option anyway so the active filter still has a matching row.
    if (osuSourceFilter !== 'all' && osuSourceFilter !== 'none'
        && counts.has(osuSourceFilter) && !shown.some(([s]) => s === osuSourceFilter)) {
        shown.push([osuSourceFilter, counts.get(osuSourceFilter)]);
    }
    let html = `<option value="all">${t('osu_source_filter_all')}</option>`;
    for (const [src, n] of shown) html += `<option value="${escHtml(src)}">${escHtml(src)} (${n})</option>`;
    if (hasNone) html += `<option value="none">${t('osu_source_filter_none')}</option>`;
    if (osuSourceFilter !== 'all' && osuSourceFilter !== 'none' && !counts.has(osuSourceFilter)) {
        osuSourceFilter = 'all';
    }
    sel.innerHTML = html;
    sel.value = osuSourceFilter;
}

/* Same build-from-the-collection approach as source, keyed on artistKeys()
   so a set counts under its lead artist AND every feat. name. No "(none)"
   bucket — an osu! set essentially always has an artist. Hidden when fewer
   than two names have >=2 maps. */
function renderOsuArtistFilterOptions(sets) {
    const sel = document.getElementById('osu-artist-filter');
    if (!sel) return;
    const counts = new Map();
    for (const s of sets) {
        for (const a of artistKeys(s.artist)) counts.set(a, (counts.get(a) || 0) + 1);
    }
    const shown = [...counts.entries()]
        .filter(([, n]) => n >= 2)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (shown.length < 2) {
        sel.style.display = 'none';
        osuArtistFilter = 'all';
        return;
    }
    sel.style.display = '';
    if (osuArtistFilter !== 'all' && counts.has(osuArtistFilter)
        && !shown.some(([a]) => a === osuArtistFilter)) {
        shown.push([osuArtistFilter, counts.get(osuArtistFilter)]);
    }
    let html = `<option value="all">${t('osu_artist_filter_all')}</option>`;
    for (const [a, n] of shown) html += `<option value="${escHtml(a)}">${escHtml(a)} (${n})</option>`;
    if (osuArtistFilter !== 'all' && !counts.has(osuArtistFilter)) osuArtistFilter = 'all';
    sel.innerHTML = html;
    sel.value = osuArtistFilter;
}

/* Pulls a set's language, genre + source from API v2 (see
   netlify/functions/osu-beatmapset.js). Never throws — a null result just
   means the fields stay unset and the next backfill pass retries. */
async function fetchOsuSetMeta(setId) {
    try {
        const r = await fetch(`/.netlify/functions/osu-beatmapset?id=${setId}`);
        if (!r.ok) return null;
        const d = await r.json();
        return { language: d.language || null, genre: d.genre || null, source: (d.source || '').trim() };
    } catch {
        return null;
    }
}

// Guards backfillOsuLanguages() against overlapping itself or a manual
// refreshAllOsuSets().
let osuMetaBackfillRunning = false;

/* Fills in `language`/`genre`/`source` for collection sets saved before
   this feature existed. Runs a capped, gently-paced batch on page load (see
   js/main.js init) so a large collection tops up over a few visits rather
   than firing hundreds of API calls at once. New adds and "Refresh all"
   fetch the meta inline, so this only ever has old data to catch up on. */
/* Set ids in the collection still missing language/source metadata — the
   scan backfillOsuLanguages() uses, exposed so the Catalog completion panel
   can show "還有 N 個" and decide whether a burst is worth it. */
function osuMetaPendingCount() {
    const col = getOsuCollection();
    const seen = new Set();
    let n = 0;
    for (const mode of OSU_MODES) {
        for (const s of col[mode]) {
            if ((s.language && s.source !== undefined) || seen.has(s.beatmapset_id)) continue;
            seen.add(s.beatmapset_id);
            n++;
        }
    }
    return n;
}

async function backfillOsuLanguages(opts) {
    if (osuMetaBackfillRunning) return false;
    const { max = 24, chunk = 4, pauseMs = 800, onProgress } = opts || {};
    const col = getOsuCollection();
    const seen = new Set();
    const pending = [];
    for (const mode of OSU_MODES) {
        for (const s of col[mode]) {
            // `source` is the newest of the three fields — a set with a
            // language but no `source` key was backfilled before source
            // existed, so it still needs one more pass.
            if ((s.language && s.source !== undefined) || seen.has(s.beatmapset_id)) continue;
            seen.add(s.beatmapset_id);
            pending.push(s.beatmapset_id);
        }
    }
    if (pending.length === 0) return 0;

    osuMetaBackfillRunning = true;
    const batch = pending.slice(0, max);
    try {
        for (let i = 0; i < batch.length; i += chunk) {
            const ids = batch.slice(i, i + chunk);
            const metas = await Promise.all(ids.map(id =>
                fetchOsuSetMeta(id).then(m => ({ id, m }))
            ));
            const fresh = getOsuCollection();
            let changed = false;
            for (const { id, m } of metas) {
                if (!m) continue;
                for (const mode of OSU_MODES) {
                    const set = fresh[mode].find(s => s.beatmapset_id === id);
                    if (set) { set.language = m.language; set.genre = m.genre; set.source = m.source; changed = true; }
                }
            }
            if (changed) saveOsuCollection(fresh);
            if (onProgress) onProgress(Math.min(i + chunk, batch.length), batch.length);
            if (i + chunk < batch.length) await new Promise(res => setTimeout(res, pauseMs));
        }
        renderOsuCollection();
    } finally {
        osuMetaBackfillRunning = false;
    }
    return batch.length;
}

function osuSetMaxRating(set) {
    return Math.max(...set.beatmaps.map(b => b.difficulty_rating));
}

function sortOsuSets(sets) {
    if (osuSortMode === 'my-rating-desc') {
        // Unrated sets keep their order after the rated ones (sort is stable).
        const notes = getOsuSetNotes();
        const r = s => (notes[s.beatmapset_id] ? notes[s.beatmapset_id].rating : 0);
        return [...sets].sort((a, b) => r(b) - r(a));
    }
    if (osuSortMode === 'rating-desc') return [...sets].sort((a, b) => osuSetMaxRating(b) - osuSetMaxRating(a));
    if (osuSortMode === 'rating-asc') return [...sets].sort((a, b) => osuSetMaxRating(a) - osuSetMaxRating(b));
    return sets;
}

async function sha256(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}

/* The collection password (2026-12) is gone: import/export moved behind osu!
   sign-in, so there was nothing left for it to guard. A hash set earlier is
   dropped so nobody is asked for a password they can no longer change. */
try { localStorage.removeItem('osu_password_hash'); } catch {}
async function verifyOsuPassword() { return true; }

function copyBeatmapId(setId, event) {
    event.stopPropagation();
    // Read it now: currentTarget is null by the time the clipboard resolves.
    const btn = event.currentTarget;
    navigator.clipboard.writeText(String(setId)).then(() => {
        btn.classList.add('copied');
        btn.innerHTML = icon('check');
        setTimeout(() => { btn.classList.remove('copied'); btn.innerHTML = icon('copy'); }, 1200);
    });
}

/* Direct beatmapset download via hinai (mirror.hinamizawa.ai), an open-source
   no-login mirror — osu.ppy.sh's own download requires an account/supporter.
   no_video keeps the .osz small; ?redirect=true has it 307 to the fastest
   working mirror host so the browser just follows it and saves the file. */
function downloadBeatmapset(setId, event) {
    event.stopPropagation();
    // in the desktop app: fetched here so the app hands it to osu! (stable's Songs and / or lazer; desktop/main.js), not opened in the browser
    if (window.osuDesktop) {
        const col = typeof getOsuCollection === 'function' ? getOsuCollection() : {};
        const set = Object.values(col).flat().find(s => s && s.beatmapset_id === setId);
        const name = set ? `${set.artist} - ${set.title}`.replace(/[\\/:*?"<>|]/g, '_').slice(0, 150) : String(setId);
        const toast = (m) => { if (typeof showShareToast === 'function') showShareToast(m); };
        fetchBeatmapsetBlob(setId, name).then(() => {
            toast(desktopDlHint());
            // it is in osu! now (osu!.db only lists it once osu! rewrites it): count it as downloaded at once
            if (typeof loadLocalDbIds === 'function') loadLocalDbIds().add(Number(setId));
            if (typeof refreshEventPage === 'function') refreshEventPage();
        }, () => toast(t('batch_dl_done_errors', { done: 1, failed: 1 })));
        return;
    }
    window.open(`https://mirror.hinamizawa.ai/d/${setId}?no_video=true&redirect=true`, '_blank');
    if (typeof markSiteDownloaded === 'function') markSiteDownloaded(setId);
}

/* Same mirror as downloadBeatmapset(), but fetched as a blob and saved via a
   named <a download> instead of window.open — used by the batch downloader
   below so files land with a readable name and errors/429s can be caught
   instead of silently opening a blocked popup. mirror.hinamizawa.ai sends
   Access-Control-Allow-Origin: * through its whole redirect chain (verified
   against osu.direct and the final S3 host), so this fetch works cross-origin
   with no server-side proxy. */
async function fetchBeatmapsetBlob(setId, filenameBase, retriesLeft = 2) {
    const res = await fetch(`https://mirror.hinamizawa.ai/d/${setId}?no_video=true&redirect=true`);
    if (res.status === 429 && retriesLeft > 0) {
        const wait = Math.min(parseInt(res.headers.get('retry-after') || '3', 10), 15);
        await new Promise(r => setTimeout(r, wait * 1000));
        return fetchBeatmapsetBlob(setId, filenameBase, retriesLeft - 1);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    // in the desktop app the file goes straight to osu! (desktop/main.js), named the way osu! names
    // its own downloads, so the app can tell which set it is before osu! imports it
    a.download = `${window.osuDesktop ? `${setId} ` : ''}${filenameBase}.osz`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    if (typeof markSiteDownloaded === 'function') markSiteDownloaded(setId);
}

// desktop app: where the downloaded maps went (osu!stable's Songs, osu!lazer or both; js/desktop-lazer.js)
const desktopDlHint = () => t(window.osuDesktopTarget === 'lazer' ? 'dl_hint_lazer' : window.osuDesktopTarget === 'both' ? 'dl_hint_both' : 'batch_dl_app_hint');

let osuBatchDownloadActive = false;

let osuBatchDownloadPaused = false;
// Set while paused to the resolver of the in-loop wait promise, so the same
// button's "resume" click can wake the loop back up.
let osuBatchDownloadResumeResolve = null;

/* Downloads every .osz set currently visible in the collection grid — same
   tab + search + filters the user is looking at (osuCurrentViewSets, set by
   renderOsuCollection() before pagination so this covers every page, not
   just the one on screen). Sequential on purpose: osu.direct's own mirror
   caps bursts at 10 req/2s and 120/min, and each file already takes a couple
   seconds to fetch, so one-at-a-time naturally stays under that without extra
   throttling logic — a 429 still gets one retry via fetchBeatmapsetBlob().

   The same button drives all three states (start / pause / resume) — while
   a run is active this function is re-entered by the button's own onclick,
   so it toggles the pause flag instead of starting a second run. Pausing
   only holds the loop *between* files (checked before each fetch starts),
   it never aborts a file that's already downloading. */
async function batchDownloadCollectionView() {
    if (osuBatchDownloadActive) { toggleOsuBatchDownloadPause(); return; }
    const status = document.getElementById('osu-batch-dl-status');
    const sets = osuCurrentViewSets || [];
    if (!sets.length) {
        if (status) { status.innerText = t('batch_dl_empty'); status.style.color = '#ff5252'; }
        return;
    }
    if (!confirm(t('batch_dl_confirm', { n: sets.length }))) return;
    await runOsuBatchDownload(sets, document.getElementById('osu-batch-dl-btn'), 'batch_dl_done');
}

/* Sets in the current view that the visitor's osu!.db doesn't have yet
   (see js/local-db-match.js). Empty until an osu!.db has been scanned,
   since without one there is no way to tell what's missing. */
function osuMissingViewSets() {
    if (typeof loadLocalDbIds !== 'function' || loadLocalDbIds().size === 0) return [];
    return (osuCurrentViewSets || []).filter(s => !isLocalDbMatched(s.beatmapset_id));
}

/* The "only what I don't have" variant: same run, same pause/resume, but
   skips every set osu!.db already lists. */
async function batchDownloadMissingSets() {
    if (osuBatchDownloadActive) { toggleOsuBatchDownloadPause(); return; }
    const status = document.getElementById('osu-batch-dl-status');
    const sets = osuMissingViewSets();
    if (!sets.length) {
        if (status) { status.innerText = t('batch_dl_missing_none'); status.style.color = '#34d399'; }
        return;
    }
    const skipped = (osuCurrentViewSets || []).length - sets.length;
    if (!confirm(t('batch_dl_missing_confirm', { n: sets.length, skipped }))) return;
    await runOsuBatchDownload(sets, document.getElementById('osu-batch-dl-missing-btn'), 'batch_dl_missing_done');
}

/* Shown only once an osu!.db has been scanned, labelled with how many sets
   in the current view it would fetch. Called from renderOsuCollection(), so
   it follows tab/filter changes, a fresh osu!.db and a language switch. */
function updateOsuBatchMissingButton() {
    const btn = document.getElementById('osu-batch-dl-missing-btn');
    if (!btn) return;
    const scanned = typeof loadLocalDbIds === 'function' && loadLocalDbIds().size > 0;
    btn.style.display = scanned ? '' : 'none';
    if (scanned && btn !== osuBatchDownloadBtn) btn.textContent = t('batch_dl_missing_btn', { n: osuMissingViewSets().length });
}

let osuBatchDownloadBtn = null; // the button whose run is in progress

function toggleOsuBatchDownloadPause() {
    const btn = osuBatchDownloadBtn;
    osuBatchDownloadPaused = !osuBatchDownloadPaused;
    if (osuBatchDownloadPaused) {
        if (btn) btn.textContent = t('batch_dl_resume_btn');
    } else {
        if (btn) btn.textContent = t('batch_dl_pause_btn');
        if (osuBatchDownloadResumeResolve) { osuBatchDownloadResumeResolve(); osuBatchDownloadResumeResolve = null; }
    }
}

async function runOsuBatchDownload(sets, btn, doneKey) {
    const status = document.getElementById('osu-batch-dl-status');
    osuBatchDownloadActive = true;
    osuBatchDownloadPaused = false;
    osuBatchDownloadBtn = btn;
    const originalLabel = btn ? btn.textContent : '';
    if (btn) btn.textContent = t('batch_dl_pause_btn');
    // The other batch button would only pause this run, so it sits out.
    const others = ['osu-batch-dl-btn', 'osu-batch-dl-missing-btn']
        .map(id => document.getElementById(id)).filter(b => b && b !== btn);
    others.forEach(b => { b.disabled = true; });

    // desktop app: osu! gets all the new maps together when the run ends, not one by one
    window.osuDesktop?.holdImports?.(true);
    let done = 0, failed = 0;
    for (const set of sets) {
        if (osuBatchDownloadPaused) {
            if (status) { status.innerText = t('batch_dl_paused', { done, total: sets.length }); status.style.color = '#f5a623'; }
            await new Promise(resolve => { osuBatchDownloadResumeResolve = resolve; });
        }
        if (status) { status.innerText = t('batch_dl_progress', { done, total: sets.length }); status.style.color = '#c8a2e0'; }
        const name = `${set.artist} - ${set.title}`.replace(/[\\/:*?"<>|]/g, '_').slice(0, 150);
        try {
            await fetchBeatmapsetBlob(set.beatmapset_id, name);
        } catch (e) {
            failed++;
        }
        done++;
    }
    if (status) {
        status.innerText = (failed ? t('batch_dl_done_errors', { done, failed }) : t(doneKey, { done })) + (window.osuDesktop ? ` ${desktopDlHint()}` : '');
        status.style.color = failed ? '#ff5252' : '#34d399';
    }
    window.osuDesktop?.holdImports?.(false);
    if (btn) btn.textContent = originalLabel;
    others.forEach(b => { b.disabled = false; });
    osuBatchDownloadActive = false;
    osuBatchDownloadPaused = false;
    osuBatchDownloadBtn = null;
    updateOsuBatchMissingButton();
}

/* Copy one set's hardest difficulty as a `!mp map <beatmapId> <mode>` line
   for an osu! multiplayer lobby (you host — paste one per round). Wired to
   the small ⚔ button on every collection card. */
function copyMpMap(setId, event) {
    if (event) event.stopPropagation();
    const col = getOsuCollection();
    let set = null;
    for (const m of OSU_MODES) {
        const f = (col[m] || []).find(s => s.beatmapset_id === setId);
        if (f) { set = f; break; }
    }
    if (!set) return;
    const diffs = (set.beatmaps || []).filter(b => b.beatmap_id);
    if (!diffs.length) return;
    const hardest = diffs.slice().sort((a, b) => (a.difficulty_rating || 0) - (b.difficulty_rating || 0)).pop();
    const mode = Number.isInteger(hardest.mode_int) ? hardest.mode_int
        : (Number.isInteger(set.mode) ? set.mode : 0);
    const line = `!mp map ${parseInt(hardest.beatmap_id, 10)} ${mode}`;
    const toast = (msg) => { if (typeof showShareToast === 'function') showShareToast(msg); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(line).then(() => toast(t('mplist_mp_copied')), () => toast(line));
    } else {
        toast(line);
    }
}

// The original local-download detector asked for a *folder* handle (File
// System Access API) to osu! stable's Songs directory — Chrome hard-blocks
// that everywhere under %AppData%, which is exactly where the default
// install puts Songs, so it only ever worked for a custom-path minority.
// Replaced with js/local-db-match.js: a plain single-file upload of osu!
// stable's own "osu!.db" cache (same %AppData% folder, but a single-file
// pick isn't subject to the directory-grant block), parsed client-side for
// beatmapset ids. See isLocalDbMatched() in js/local-db-match.js / [[local-download-scan-2026-09]].

function osuSetVolume(val) {
    osuVolume = parseFloat(val);
    localStorage.setItem(OSU_VOLUME_KEY, String(osuVolume));
    if (osuCurrentAudio && !osuCurrentAudio.ended) osuCurrentAudio.volume = osuPlaybackVolume();
}

/* Markup for every .osu-play-btn/.games-card-btn: a static play icon, plus
   a hidden-until-.playing 12-bar equalizer (catch-tracker's own preview
   button — catch-tracker/js/common.js previewButton() / catch-tracker/css/
   style.css .icon-eq — ported here to match it exactly). Pure CSS
   transform(scaleY) animation, NOT driven by real audio analysis: plain
   <audio> playback needs no CORS at all (that's only a Web Audio API/
   AnalyserNode requirement), so this is a decorative simulated equalizer
   with zero backend involvement, same as catch-tracker's rationale for
   dropping the real analyser. */
const OSU_PLAY_BARS_COUNT = 12;
function playBtnIcon() {
    return `${icon('play', { filled: true })}<span class="osu-play-bars">${'<i></i>'.repeat(OSU_PLAY_BARS_COUNT)}</span>`;
}

/* Each bar's animation-duration/-delay is a multiple of --beat-s (set
   inline on the <button> via osuPreviewBeatStyle() below), so the whole
   equalizer's bounce rate tracks the specific map's tempo instead of
   pulsing at a fixed rate regardless of BPM — identical formula to
   catch-tracker's previewButton(), including the exaggerated >1 exponent
   (a plain 60/bpm reads as barely different card-to-card) and the clamp
   (this catalog's BPM outliers go up to ~350+, which unclamped would push
   the exponent into an uncomfortably fast flicker). */
const OSU_PREVIEW_REFERENCE_BPM = 150, OSU_PREVIEW_BEAT_EXPONENT = 1.5;
const OSU_PREVIEW_MIN_BEAT_S = 0.12, OSU_PREVIEW_MAX_BEAT_S = 0.9;
function osuPreviewBeatSeconds(bpm) {
    return bpm && bpm > 0
        ? Math.min(OSU_PREVIEW_MAX_BEAT_S, Math.max(OSU_PREVIEW_MIN_BEAT_S, 0.4 * Math.pow(OSU_PREVIEW_REFERENCE_BPM / bpm, OSU_PREVIEW_BEAT_EXPONENT)))
        : 0.4;
}
// Ready-to-splice `style="--beat-s:…s"` attribute for a play-button <button>
// tag. bpm may be null/undefined (falls back to the 0.4s reference beat).
function osuPreviewBeatStyle(bpm) {
    return ` style="--beat-s:${osuPreviewBeatSeconds(bpm).toFixed(4)}s"`;
}

function playOsuPreview(setId, event) {
    event.stopPropagation();

    if (osuCurrentAudio && !osuCurrentAudio.ended) {
        osuCurrentAudio.pause();
        document.querySelectorAll('.osu-play-btn.playing, .games-card-btn.playing').forEach(b => b.classList.remove('playing'));
        if (osuCurrentAudio._setId === setId) { osuCurrentAudio = null; hideOsuMiniPlayer(); return; }
    }

    // Straight at b.ppy.sh, no CORS proxy — a plain <audio> element (no
    // Web Audio graph reading its samples) needs no CORS headers at all.
    const audio = new Audio(`https://b.ppy.sh/preview/${setId}.mp3`);
    audio._setId = setId;
    audio.volume = osuPlaybackVolume();
    audio.loop = osuPreviewLoop;
    osuCurrentAudio = audio;

    const btn = event.currentTarget;
    btn.classList.add('playing');
    audio.play().catch(() => {});
    showOsuMiniPlayer(osuPreviewItemFromButton(btn, setId));
    audio.addEventListener('timeupdate', updateOsuMiniPlayerProgress);
    audio.addEventListener('loadedmetadata', updateOsuMiniPlayerProgress);
    audio.addEventListener('play', updateOsuMiniPlayerPlayState);
    audio.addEventListener('pause', updateOsuMiniPlayerPlayState);

    audio.onended = () => {
        btn.classList.remove('playing');
        osuCurrentAudio = null;
        hideOsuMiniPlayer();
    };
    audio.onerror = () => {
        btn.classList.remove('playing');
        osuCurrentAudio = null;
        hideOsuMiniPlayer();
    };
}

/* ===== Floating mini-player =====
   Ported from catch-tracker's own bottom-right mini-player (catch-tracker/
   js/common.js ensureMiniPlayer()/showMiniPlayer()) — appears once any
   preview starts: cover/title/artist, play/pause, seek+time, loop, and the
   preview-volume slider (moved in from the old always-on #volume-fab,
   removed 2026-09-13 — see osuSetVolume()). A real transport surface,
   separate from the decorative per-card equalizer above. */
let osuPreviewLoop = false;

// Best-effort title/artist/cover for the mini-player, scraped from the
// clicked button's own card rather than threading it through every one of
// playOsuPreview's 8 call sites (Catalog/Farm/mini-games/gallery/…) — the
// cover URL alone is always derivable from setId, so that part never fails.
function osuPreviewItemFromButton(btn, setId) {
    // the beatmap window (js/beatmap-drawer.js) is a card too: its header has the title and artist
    const card = btn.closest('.osu-card, .osu-wall-tile, .gallery-detail-item, .gq-card, .bm-head, .ev-map') || btn.parentElement;
    let title = '', artist = '';
    if (card) {
        const titleEl = card.querySelector('.osu-card-title, .osu-wall-tile-title, .gallery-detail-item-title, .map-title, .bm-title, .ev-t');
        const artistEl = card.querySelector('.osu-card-artist, .osu-wall-tile-artist, .map-artist, .bm-artist, .ev-artist');
        if (titleEl) title = titleEl.textContent.trim();
        if (artistEl) artist = artistEl.textContent.trim();
    }
    return { title, artist, cover: `https://assets.ppy.sh/beatmaps/${setId}/covers/card.jpg` };
}

function ensureOsuMiniPlayer() {
    if (document.getElementById('osu-mini-player')) return;
    const el = document.createElement('div');
    el.id = 'osu-mini-player';
    el.className = 'osu-mini-player';
    el.hidden = true;
    el.innerHTML = `
        <div class="osu-mini-player-top">
            <img class="osu-mini-player-cover" id="osu-mini-player-cover" alt="">
            <div class="osu-mini-player-info">
                <div class="osu-mini-player-title" id="osu-mini-player-title"></div>
                <div class="osu-mini-player-artist" id="osu-mini-player-artist"></div>
            </div>
            <button type="button" class="osu-mini-player-icon-btn" id="osu-mini-player-loop" title="${escHtml(t('mini_player_loop'))}">${icon('repeat')}</button>
            <button type="button" class="osu-mini-player-icon-btn" id="osu-mini-player-close" title="${escHtml(t('mini_player_close'))}">${icon('x')}</button>
        </div>
        <div class="osu-mini-player-controls">
            <button type="button" class="osu-mini-player-playpause" id="osu-mini-player-playpause" title="${escHtml(t('mini_player_playpause'))}">${icon('pause', { filled: true })}</button>
            <input type="range" id="osu-mini-player-seek" min="0" max="1" step="0.001">
            <span class="osu-mini-player-time" id="osu-mini-player-time">0:00 / 0:00</span>
        </div>
        <div class="osu-mini-player-volume-row">
            <span class="osu-mini-player-icon-btn osu-mini-player-volume-icon">${icon('volume2')}</span>
            <input type="range" id="osu-volume" min="0" max="1" step="0.05" value="${osuVolume}" oninput="osuSetVolume(this.value)" data-i18n-title="volume_fab_title" title="調整預覽音量" aria-label="調整預覽音量">
        </div>`;
    document.body.appendChild(el);

    document.getElementById('osu-mini-player-close').addEventListener('click', () => {
        if (osuCurrentAudio) {
            osuCurrentAudio.pause();
            osuCurrentAudio = null;
        }
        document.querySelectorAll('.osu-play-btn.playing, .games-card-btn.playing').forEach(b => b.classList.remove('playing'));
        hideOsuMiniPlayer();
    });
    document.getElementById('osu-mini-player-playpause').addEventListener('click', () => {
        if (!osuCurrentAudio) return;
        if (osuCurrentAudio.paused) osuCurrentAudio.play().catch(() => {});
        else osuCurrentAudio.pause();
    });
    document.getElementById('osu-mini-player-loop').addEventListener('click', () => {
        osuPreviewLoop = !osuPreviewLoop;
        if (osuCurrentAudio) osuCurrentAudio.loop = osuPreviewLoop;
        document.getElementById('osu-mini-player-loop').classList.toggle('active', osuPreviewLoop);
    });
    document.getElementById('osu-mini-player-seek').addEventListener('input', (e) => {
        if (osuCurrentAudio && osuCurrentAudio.duration) osuCurrentAudio.currentTime = parseFloat(e.target.value) * osuCurrentAudio.duration;
    });
}

function fmtOsuPreviewTime(s) {
    if (!Number.isFinite(s) || s < 0) return '0:00';
    return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function updateOsuMiniPlayerPlayState() {
    const btn = document.getElementById('osu-mini-player-playpause');
    if (!btn || !osuCurrentAudio) return;
    btn.innerHTML = icon(osuCurrentAudio.paused ? 'play' : 'pause', { filled: true });
}

function updateOsuMiniPlayerProgress() {
    if (!osuCurrentAudio) return;
    const seek = document.getElementById('osu-mini-player-seek');
    const time = document.getElementById('osu-mini-player-time');
    if (!seek || !time) return;
    const duration = osuCurrentAudio.duration || 0;
    const current = osuCurrentAudio.currentTime || 0;
    if (document.activeElement !== seek) seek.value = duration ? String(current / duration) : '0';
    time.textContent = `${fmtOsuPreviewTime(current)} / ${fmtOsuPreviewTime(duration)}`;
}

function showOsuMiniPlayer(item) {
    ensureOsuMiniPlayer();
    document.getElementById('osu-mini-player').hidden = false;
    document.getElementById('osu-mini-player-cover').src = item.cover || '';
    document.getElementById('osu-mini-player-title').textContent = item.title || '';
    document.getElementById('osu-mini-player-artist').textContent = item.artist || '';
    document.getElementById('osu-mini-player-seek').value = '0';
    document.getElementById('osu-mini-player-time').textContent = '0:00 / 0:00';
    document.getElementById('osu-mini-player-loop').classList.toggle('active', osuPreviewLoop);
    updateOsuMiniPlayerPlayState();
}

function hideOsuMiniPlayer() {
    const el = document.getElementById('osu-mini-player');
    if (el) el.hidden = true;
}

function getOsuFavorites() {
    try { return JSON.parse(localStorage.getItem('osu_favorites')) || []; }
    catch { return []; }
}

function saveOsuFavorites(favs) {
    localStorage.setItem('osu_favorites', JSON.stringify(favs));
}

function isOsuFavorited(setId) {
    return getOsuFavorites().includes(setId);
}

async function toggleOsuFavorite(setId, event) {
    event.stopPropagation();
    if (!await verifyOsuPassword()) return;
    const favs = getOsuFavorites();
    const idx = favs.indexOf(setId);
    if (idx >= 0) favs.splice(idx, 1);
    else favs.push(setId);
    saveOsuFavorites(favs);
    renderOsuCollection();
}

/* ===== Custom collection categories =====
   Generalizes the single "Favorites" tag into user-defined named tags,
   many-to-many with beatmaps. Carried along by the JSON export/import
   (exportOsuCollection/importOsuCollection) and by shareOsuCollectionLink/
   checkImportFromHash (see mergeIncomingCategories) so a category survives
   a move to another device either way — but still deliberately excluded
   from the public gallery publish (js/public-collections.js), since a
   category is personal organization, not something worth exposing as
   public metadata about a published collection. */
/* Locale-aware sort so categories display in a sensible order regardless
   of what script their names happen to be in: 'ja' collation gives real
   alphabetical order for Latin names, gojuon (あいうえお) order for kana,
   and falls back to code-point order for kanji/hanzi (no single "correct"
   order exists there without per-character reading data, so this is
   intentionally just "consistent", not linguistically meaningful). */
function sortCategoriesByName(cats) {
    return [...cats].sort((a, b) => a.name.localeCompare(b.name, 'ja'));
}

function getOsuCategories() {
    try { return sortCategoriesByName(JSON.parse(localStorage.getItem('osu_categories')) || []); }
    catch { return []; }
}

function saveOsuCategories(cats) {
    localStorage.setItem('osu_categories', JSON.stringify(cats));
}

function getOsuCategoryMembers() {
    try { return JSON.parse(localStorage.getItem('osu_category_members')) || {}; }
    catch { return {}; }
}

function saveOsuCategoryMembers(members) {
    localStorage.setItem('osu_category_members', JSON.stringify(members));
}

function getCategoryMemberIds(categoryId) {
    return getOsuCategoryMembers()[categoryId] || [];
}

/* Refreshes the modal's list too when the mutating action was triggered
   from inside it (openCategoryManageModal), so rename/delete stay in sync
   with the modal view without every caller needing to remember to do it. */
function refreshCategoryManageModalIfOpen() {
    const modal = document.getElementById('category-manage-modal');
    if (modal && modal.style.display !== 'none') renderCategoryManageList();
}

async function renameOsuCategory(categoryId, event) {
    if (event) event.stopPropagation();
    if (!await verifyOsuPassword()) return;
    const cats = getOsuCategories();
    const cat = cats.find(c => c.id === categoryId);
    if (!cat) return;
    const name = prompt(t('osu_category_rename_prompt'), cat.name);
    if (!name || !name.trim()) return;
    cat.name = name.trim();
    saveOsuCategories(cats);
    refreshCategoryManageModalIfOpen();
    renderOsuCollection();
}

async function deleteOsuCategory(categoryId, event) {
    if (event) event.stopPropagation();
    if (!await verifyOsuPassword()) return;
    if (!confirm(t('osu_category_delete_confirm'))) return;
    saveOsuCategories(getOsuCategories().filter(c => c.id !== categoryId));
    const members = getOsuCategoryMembers();
    delete members[categoryId];
    saveOsuCategoryMembers(members);
    removeSmartCategory(categoryId);
    if (osuCurrentTab === categoryId) osuCurrentTab = 'standard';
    refreshCategoryManageModalIfOpen();
    renderOsuCollection();
}

/* ===== Smart (dynamic) categories =====
   A category built from a Catalog facet (catalogCreateCollectionFromFacet)
   can remember that facet so newly-ranked sets matching it get pulled in
   later with one click, instead of the category being a frozen snapshot —
   the "static vs live" gap vs osu!Collector's fixed collections. Purely
   client-side: { [catId]: { facet:{type,value}, mode:'<int>'|'', label,
   lastSyncAt, lastCount } } in localStorage; refresh re-runs the same
   catalog query the create button used (catalogFetchLocal in catalog.js). */
function getSmartCategories() {
    try { return JSON.parse(localStorage.getItem('osu_smart_categories')) || {}; }
    catch { return {}; }
}
function saveSmartCategories(map) {
    try { localStorage.setItem('osu_smart_categories', JSON.stringify(map)); } catch (e) {}
}
function getSmartCategory(catId) { return getSmartCategories()[catId] || null; }
function setSmartCategory(catId, data) {
    const map = getSmartCategories();
    map[catId] = { ...(map[catId] || {}), ...data };
    saveSmartCategories(map);
}
function removeSmartCategory(catId) {
    const map = getSmartCategories();
    if (map[catId]) { delete map[catId]; saveSmartCategories(map); }
}

/* Banner shown at the top of a smart category's grid: what facet drives it,
   when it last synced, and a one-click refresh. */
function smartCategoryBannerHtml() {
    if (OSU_MODES.includes(osuCurrentTab) || osuCurrentTab === 'favorites' || osuCurrentTab === 'all') return '';
    const meta = getSmartCategory(osuCurrentTab);
    if (!meta || !meta.facet) return '';
    const when = meta.lastSyncAt ? new Date(meta.lastSyncAt).toLocaleDateString() : '—';
    return `<div class="smart-cat-banner">
        <span class="smart-cat-label">${icon('refreshCw')}<span>${t('smart_cat_badge')} · ${escHtml(meta.label || '')}</span></span>
        <span class="smart-cat-when">${t('smart_cat_last_sync', { d: when })}</span>
        <button class="btn btn-sm" id="smart-cat-refresh-btn" onclick="refreshSmartCategory('${osuCurrentTab}')">${t('smart_cat_refresh_btn')}</button>
        <button class="smart-cat-detach" onclick="detachSmartCategory('${osuCurrentTab}')" title="${t('smart_cat_detach')}">${icon('x')}</button>
    </div>`;
}

function detachSmartCategory(catId) {
    if (!confirm(t('smart_cat_detach_confirm'))) return;
    removeSmartCategory(catId);
    renderOsuCollection();
}

/* Re-run the stored facet query and merge any set ids the category doesn't
   already have. Reuses applyImportedCollections (fetches each new set, files
   it under the same-named category). */
async function refreshSmartCategory(catId) {
    const meta = getSmartCategory(catId);
    if (!meta || !meta.facet) return;
    const cat = getOsuCategories().find(c => c.id === catId);
    if (!cat) return;
    const btn = document.getElementById('smart-cat-refresh-btn');
    const setBtn = (txt, dis) => { if (btn) { btn.textContent = txt; btn.disabled = !!dis; } };

    const params = new URLSearchParams({ limit: '300', sort: 'ranked_desc' });
    params.set(meta.facet.type, meta.facet.value);
    if (meta.mode) params.set('mode', String(meta.mode));

    try {
        setBtn(t('gallery_loading'), true);
        const data = await catalogFetchLocal(params);
        const ids = (data.items || []).map(x => x.id).filter(Boolean);
        const have = new Set(getCategoryMemberIds(catId));
        const fresh = ids.filter(id => !have.has(id));

        if (fresh.length === 0) {
            setSmartCategory(catId, { lastSyncAt: new Date().toISOString(), lastCount: ids.length });
            if (typeof showShareToast === 'function') showShareToast(t('smart_cat_no_new'));
            renderOsuCollection();
            return;
        }
        const report = await applyImportedCollections(
            [{ name: cat.name, entries: fresh.map(id => ({ setId: id })) }],
            (msg) => setBtn(msg, true),
        );
        setSmartCategory(catId, { lastSyncAt: new Date().toISOString(), lastCount: ids.length });
        if (typeof showShareToast === 'function') showShareToast(t('smart_cat_synced', { n: report.addedSets }));
    } catch (e) {
        console.error('Smart category refresh failed:', e);
        if (typeof showShareToast === 'function') showShareToast(t('catalog_load_fail'));
    } finally {
        renderOsuCollection();
    }
}

/* ===== The left column (layout A2): modes and categories =====
   Each mode shows how many sets it has. The categories are a list with a
   colour, a name and the number of sets; a search box narrows it, it sorts
   by the visitor's own order, name or size, and 📌 pins a category to the
   top (osu_category_pins, synced with the collection). Clicking one reuses
   switchOsuTab(), which toggles .active and re-renders. Add, rename and
   delete live in the ⚙ manage modal. */
const OSU_CAT_PINS_KEY = 'osu_category_pins';
const OSU_CAT_SORT_KEY = 'osu_category_sort';
function getCategoryPins() {
    try { const v = JSON.parse(localStorage.getItem(OSU_CAT_PINS_KEY)); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
}
function saveCategoryPins(ids) { localStorage.setItem(OSU_CAT_PINS_KEY, JSON.stringify([...new Set(ids.map(String))])); }
function toggleCategoryPin(catId, event) {
    if (event) { event.stopPropagation(); event.preventDefault(); }
    const pins = getCategoryPins();
    saveCategoryPins(pins.includes(catId) ? pins.filter((x) => x !== catId) : [...pins, catId]);
    renderOsuCategoryTabsRow();
}
function setCategorySort(sort) {
    try { localStorage.setItem(OSU_CAT_SORT_KEY, sort); } catch {}
    renderOsuCategoryTabsRow();
}
// a steady colour per category, from its id
function categoryHue(id) {
    let h = 0;
    for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return h;
}
function renderOsuCategoryTabsRow() {
    const row = document.getElementById('osu-category-tabs-row');
    if (!row) return;
    if (typeof updateCollectionFilterCount === 'function') updateCollectionFilterCount();
    const col = getOsuCollection();
    const inMode = {};
    const all = new Set();
    // a mode counts every set with a difficulty in it, wherever the set is
    // filed (as the mode's list does, renderOsuCollection)
    const modeSets = Object.fromEntries(OSU_MODES.map((m) => [m, new Set()]));
    for (const home of OSU_MODES) {
        for (const x of col[home] || []) {
            all.add(x.beatmapset_id);
            for (const bm of x.beatmaps || []) { const m = OSU_MODE_NAMES[bm.mode_int] || home; if (modeSets[m]) modeSets[m].add(x.beatmapset_id); }
            if (!(x.beatmaps || []).length) modeSets[home].add(x.beatmapset_id);
        }
    }
    for (const m of OSU_MODES) inMode[m] = modeSets[m].size;
    // the counts on the mode buttons
    const favs = new Set(getOsuFavorites().map(Number));
    const modeN = { ...inMode, all: all.size, favorites: [...all].filter((id) => favs.has(Number(id))).length };
    document.querySelectorAll('#osu-collection-tabs .col-mode-n').forEach((el) => { el.textContent = (modeN[el.dataset.countMode] || 0).toLocaleString(); });

    const members = getOsuCategoryMembers();
    const sort = (() => { try { return localStorage.getItem(OSU_CAT_SORT_KEY) || 'order'; } catch { return 'order'; } })();
    document.querySelectorAll('#col-cat-sort button').forEach((x) => x.classList.toggle('is-on', x.dataset.sort === sort));
    const q = (document.getElementById('col-cat-search')?.value || '').trim().toLowerCase();
    const cats = getOsuCategories().map((c, i) => ({ ...c, i, n: (members[c.id] || []).filter((id) => all.has(Number(id)) || all.has(id)).length }));
    const search = document.getElementById('col-cat-search');
    if (search) search.placeholder = t('col_cat_search', { n: cats.length });
    const list = cats.filter((c) => !q || c.name.toLowerCase().includes(q));
    const by = sort === 'name' ? (x, y) => x.name.localeCompare(y.name, siteLang)
        : sort === 'count' ? (x, y) => y.n - x.n || x.i - y.i
            : (x, y) => x.i - y.i;
    const pins = new Set(getCategoryPins());
    const item = (c) => {
        const pinned = pins.has(String(c.id));
        return `<button class="osu-tab col-cat${c.id === osuCurrentTab ? ' active' : ''}${pinned ? ' is-pinned' : ''}" data-mode="${escHtml(c.id)}" title="${escHtml(c.name)}" onclick="switchOsuTab(this.dataset.mode, this)">
            <i class="col-cat-dot" style="--h:${categoryHue(c.id)}"></i><span class="col-cat-name">${escHtml(c.name)}</span><span class="col-cat-n">${c.n.toLocaleString()}</span>
            <span class="col-cat-pin" role="button" tabindex="0" title="${escHtml(t(pinned ? 'col_cat_unpin' : 'col_cat_pin'))}" aria-label="${escHtml(t(pinned ? 'col_cat_unpin' : 'col_cat_pin'))}" data-cat="${escHtml(c.id)}" onclick="toggleCategoryPin(this.dataset.cat, event)" onkeydown="if(event.key==='Enter'||event.key===' ')toggleCategoryPin(this.dataset.cat, event)">📌</span></button>`;
    };
    const top = list.filter((c) => pins.has(String(c.id))).sort(by);
    const rest = list.filter((c) => !pins.has(String(c.id))).sort(by);
    if (!cats.length) { row.innerHTML = `<p class="col-cat-empty">${escHtml(t('col_cat_none'))}</p>`; return; }
    row.innerHTML = (top.length ? `<div class="col-cat-sub">📌 ${escHtml(t('col_cat_pinned'))}</div>${top.map(item).join('')}<div class="col-cat-sub">${escHtml(t('col_cat_all'))}</div>` : '')
        + (rest.length || top.length ? rest.map(item).join('') : `<p class="col-cat-empty">—</p>`);
}

/* The filters behind 篩選 ▾ : the ones in use as chips beside it, each
   with ✕ to clear it; the popover closes on a click outside or Escape. */
function renderCollectionFilterChips() {
    const box = document.getElementById('col-filter-chips');
    if (!box) return;
    const ids = ['osu-mode-filter', 'osu-lang-filter', 'osu-genre-filter', 'osu-source-filter', 'osu-artist-filter', 'osu-rating-filter', 'osu-dl-filter'];
    box.innerHTML = ids.map((id) => {
        const el = document.getElementById(id);
        if (!el || el.style.display === 'none' || !el.value || el.value === 'all') return '';
        const opt = el.options[el.selectedIndex];
        // flag / mode / download icon drawn as an image (js/icon-select.js), not an emoji
        const label = typeof iselText === 'function' ? iselText(opt) : (opt ? opt.text : el.value);
        const ic = typeof iselIcon === 'function' ? iselIcon(el.dataset.isel, el.value) : '';
        return `<button type="button" class="col-filter-chip" data-for="${id}" onclick="clearCollectionFilter(this.dataset.for)" title="✕">${ic ? `<span class="isel-ic">${ic}</span>` : ''}${escHtml(label)} <span aria-hidden="true">✕</span></button>`;
    }).join('');
}
function clearCollectionFilter(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.value = 'all';
    el.dispatchEvent(new Event('change', { bubbles: true }));
}
document.addEventListener('click', (e) => {
    const row = document.querySelector('.collection-panel-row--filters.is-open');
    if (row && !e.target.closest('.col-filter-wrap')) { row.classList.remove('is-open'); row.querySelector('.col-filter-toggle')?.setAttribute('aria-expanded', 'false'); }
});
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const row = document.querySelector('.collection-panel-row--filters.is-open');
    if (row) { row.classList.remove('is-open'); row.querySelector('.col-filter-toggle')?.setAttribute('aria-expanded', 'false'); }
});

/* ===== Category manage modal (⚙ button next to the select dropdown) =====
   Add/rename/delete all live here — reuses the .pp-calc-modal-* shell
   (see gallery-detail-modal for the other user of that pattern). */
function openCategoryManageModal() {
    const modal = document.getElementById('category-manage-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    renderCategoryManageList();
}

function closeCategoryManageModal() {
    const modal = document.getElementById('category-manage-modal');
    if (modal) modal.style.display = 'none';
}

function renderCategoryManageList() {
    const listEl = document.getElementById('osu-category-manage-list');
    if (!listEl) return;
    const cats = getOsuCategories();
    listEl.innerHTML = cats.length === 0
        ? `<p class="osu-empty">${t('osu_category_picker_empty')}</p>`
        : cats.map(c => `
            <div class="osu-category-manage-item">
                <span class="osu-category-manage-name">${escHtml(c.name)}</span>
                <span class="osu-category-manage-actions">
                    <button class="osu-cat-rename" data-cat-id="${escHtml(c.id)}" onclick="renameOsuCategory(this.dataset.catId, event)" title="${t('osu_category_rename_title')}">${icon('pencil')}</button>
                    <button class="osu-cat-delete" data-cat-id="${escHtml(c.id)}" onclick="deleteOsuCategory(this.dataset.catId, event)" title="${t('osu_category_delete_title')}">${icon('trash2')}</button>
                </span>
            </div>`).join('');
}

async function addOsuCategoryFromModal() {
    if (!await verifyOsuPassword()) return;
    const input = document.getElementById('osu-category-manage-input');
    const name = input.value.trim();
    if (!name) return;
    const cats = getOsuCategories();
    cats.push({ id: crypto.randomUUID(), name });
    saveOsuCategories(cats);
    input.value = '';
    renderCategoryManageList();
    renderOsuCollection();
}

/* ===== Per-card category assignment popover =====
   A single document.body-level singleton (same lazy-singleton pattern as
   #share-toast, see showShareToast() above) rather than a per-card popover,
   because .osu-card has overflow:hidden (load-bearing for the cover-image
   hover-zoom) which would clip anything absolutely-positioned inside it,
   and renderOsuCollection() replaces #osu-collection's innerHTML on every
   re-render (including the one triggered by ticking a checkbox), which
   would destroy a popover embedded in a card mid-interaction. */
function ensureCategoryPickerEl() {
    let el = document.getElementById('osu-category-picker');
    if (!el) {
        el = document.createElement('div');
        el.id = 'osu-category-picker';
        el.className = 'osu-category-picker';
        document.body.appendChild(el);
    }
    return el;
}

let osuCategoryPickerSetId = null;

function toggleCategoryPicker(setId, event) {
    event.stopPropagation();
    const el = ensureCategoryPickerEl();
    if (osuCategoryPickerSetId === setId && el.classList.contains('open')) {
        closeCategoryPicker();
        return;
    }
    osuCategoryPickerSetId = setId;
    renderCategoryPickerContent(setId);
    // .osu-category-picker is position:fixed, so getBoundingClientRect()'s
    // viewport-relative coordinates are exactly what's needed here — adding
    // window.scrollY/scrollX (which is correct for position:absolute) double-
    // counts the scroll offset and drifts the popover away from the button
    // the further down the page you've scrolled.
    const r = event.currentTarget.getBoundingClientRect();
    el.style.top = `${r.bottom + 6}px`;
    el.style.left = `${Math.min(r.left, window.innerWidth - 220)}px`;
    el.classList.add('open');
    document.addEventListener('click', onCategoryPickerOutsideClick);
    document.addEventListener('keydown', onCategoryPickerEscape);
}

function closeCategoryPicker() {
    const el = document.getElementById('osu-category-picker');
    if (el) el.classList.remove('open');
    osuCategoryPickerSetId = null;
    document.removeEventListener('click', onCategoryPickerOutsideClick);
    document.removeEventListener('keydown', onCategoryPickerEscape);
}

function onCategoryPickerOutsideClick(e) {
    if (!e.target.closest('#osu-category-picker') && !e.target.closest('.osu-category-btn')) closeCategoryPicker();
}

function onCategoryPickerEscape(e) {
    if (e.key === 'Escape') closeCategoryPicker();
}

function renderCategoryPickerContent(setId) {
    const el = document.getElementById('osu-category-picker');
    const cats = getOsuCategories();
    if (cats.length === 0) {
        el.innerHTML = `<div class="osu-category-picker-empty">${t('osu_category_picker_empty')}</div>`;
        return;
    }
    const members = getOsuCategoryMembers();
    el.innerHTML = `<div class="osu-category-picker-title">${t('osu_category_picker_title')}</div>` +
        cats.map(c => `
        <label class="osu-category-picker-item">
            <input type="checkbox" ${(members[c.id] || []).includes(setId) ? 'checked' : ''} data-cat-id="${escHtml(c.id)}" onchange="toggleCategoryMembership(this.dataset.catId, ${setId})">
            <span>${escHtml(c.name)}</span>
        </label>`).join('');
}

async function toggleCategoryMembership(categoryId, setId) {
    if (!await verifyOsuPassword()) { renderCategoryPickerContent(setId); return; }
    const members = getOsuCategoryMembers();
    const arr = members[categoryId] || (members[categoryId] = []);
    const idx = arr.indexOf(setId);
    if (idx >= 0) arr.splice(idx, 1); else arr.push(setId);
    saveOsuCategoryMembers(members);
    renderCategoryPickerContent(setId);
    renderOsuCollection();
}

function getOsuCollection() {
    try {
        return JSON.parse(localStorage.getItem('osu_collection')) || { standard: [], taiko: [], catch: [], mania: [] };
    } catch { return { standard: [], taiko: [], catch: [], mania: [] }; }
}

function saveOsuCollection(col) {
    localStorage.setItem('osu_collection', JSON.stringify(col));
}

/* The old whole-header cover carousel + the ambient particle/glow layer
   were removed in the 2026 visual redesign (docs/visual-redesign-spec.md
   §6.5/§7). The collection page's framed hero (updateCollectionHeroV2) is
   the only place cover art appears now. */

// Bumped whenever the exported shape changes in a way that matters for
// import-time compatibility decisions — not enforced as a hard gate (older
// exports with no schemaVersion at all are still accepted, see importOsuCollection),
// just carried along so a future incompatible format has something to check.
// v2: sets carry optional `language`/`genre` (osu! API v2). Purely additive —
// v1 exports import fine and get backfilled on later visits.
const OSU_EXPORT_SCHEMA_VERSION = 2;

function exportOsuCollection() {
    const data = {
        schemaVersion: OSU_EXPORT_SCHEMA_VERSION,
        collection: getOsuCollection(),
        favorites: getOsuFavorites(),
        categories: getOsuCategories(),
        categoryMembers: getOsuCategoryMembers(),
        notes: osuNotesForCollection(getOsuCollection()),
        exportedAt: new Date().toISOString()
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `osu-collection-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showShareToast(t('osu_export_done'));
}

/* Drops any categoryMembers entries that reference a category id not present
   in `categories`, or a beatmapset id not present in `collection` — an
   import built by hand, from an older export, or from a partially-edited
   file could otherwise leave orphaned references that the category picker/
   tabs would silently choke on. De-dupes category ids too, keeping the
   first occurrence (a hand-edited file is the realistic way to end up with
   duplicates; a normal export never does). */
function sanitizeImportedCategoryData(collection, categories, categoryMembers) {
    const validSetIds = new Set(OSU_MODES.flatMap(m => (collection[m] || []).map(s => s.beatmapset_id)));
    const seenIds = new Set();
    const cleanCategories = [];
    const cleanMembers = {};
    for (const c of categories) {
        if (!c || typeof c.id !== 'string' || typeof c.name !== 'string') continue;
        if (seenIds.has(c.id)) continue;
        seenIds.add(c.id);
        // The id is rendered into HTML attributes, and a backup file can come
        // from anyone: anything but a plain token gets a fresh id. Its members
        // are still read under the original id below.
        const id = /^[A-Za-z0-9_-]{1,64}$/.test(c.id) ? c.id : crypto.randomUUID();
        cleanCategories.push({ id, name: c.name });
        const ids = Array.isArray(categoryMembers[c.id]) ? categoryMembers[c.id] : [];
        // ids as numbers or text: the collection keeps numbers
        const filtered = [...new Set(ids.map(Number))].filter(setId => validSetIds.has(setId));
        if (filtered.length) cleanMembers[id] = filtered;
    }
    return { categories: cleanCategories, categoryMembers: cleanMembers };
}

async function importOsuCollection(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (!await verifyOsuPassword()) { event.target.value = ''; return; }

    let data;
    try {
        const text = await file.text();
        data = JSON.parse(text);
    } catch (e) {
        console.error('Import failed (not valid JSON):', e);
        alert(t('osu_import_fail_json'));
        event.target.value = '';
        return;
    }
    if (!data || typeof data !== 'object' || !data.collection || !OSU_MODES.every(m => Array.isArray(data.collection[m]))) {
        console.error('Import failed (missing/invalid collection field)');
        alert(t('osu_import_fail_format'));
        event.target.value = '';
        return;
    }

    try {
        // A backup file can come from anyone; keep only well-formed sets.
        for (const m of OSU_MODES) data.collection[m] = data.collection[m].map(sanitizeIncomingOsuSet).filter(Boolean);
        saveOsuCollection(data.collection);
        // ids as numbers or as text (older saves and hand-edited backups have "123"): both count
        if (Array.isArray(data.favorites)) saveOsuFavorites([...new Set(data.favorites.map(Number).filter(id => Number.isInteger(id) && id > 0))]);

        const rawCategories = Array.isArray(data.categories) ? data.categories : [];
        const rawMembers = (data.categoryMembers && typeof data.categoryMembers === 'object' && !Array.isArray(data.categoryMembers))
            ? data.categoryMembers : {};
        const { categories, categoryMembers } = sanitizeImportedCategoryData(data.collection, rawCategories, rawMembers);
        saveOsuCategories(categories);
        saveOsuCategoryMembers(categoryMembers);
        // Backups from before notes existed have no field: keep the current ones.
        if (data.notes) saveOsuSetNotes({ ...getOsuSetNotes(), ...sanitizeOsuNotes(data.notes) });

        renderOsuCollection();
        showShareToast(t('osu_import_done'));
    } catch (e) {
        console.error('Import failed while applying data:', e);
        alert(t('osu_import_fail'));
    } finally {
        event.target.value = '';
    }
}

/* ===== Collection diff — compare an old exportOsuCollection() JSON backup
   against the current collection =====
   Purely a read: never touches localStorage, so unlike importOsuCollection
   this doesn't need verifyOsuPassword(). Reuses the same export file shape
   (same validation as importOsuCollection) so any backup a user already has
   from the "下載收藏成 JSON 備份檔" button works as-is. */
function diffOsuCollections(oldCol, newCol) {
    const result = { added: [], removed: [] };
    for (const mode of OSU_MODES) {
        const oldIds = new Set((oldCol[mode] || []).map(s => s.beatmapset_id));
        const newIds = new Set((newCol[mode] || []).map(s => s.beatmapset_id));
        (newCol[mode] || []).forEach(s => { if (!oldIds.has(s.beatmapset_id)) result.added.push(s); });
        (oldCol[mode] || []).forEach(s => { if (!newIds.has(s.beatmapset_id)) result.removed.push(s); });
    }
    return result;
}

function collectionCompareRowHtml(set, sign) {
    return `<div class="collection-compare-row ${sign > 0 ? 'added' : 'removed'}">
        <span class="collection-compare-sign">${sign > 0 ? '+' : '−'}</span>
        <span class="collection-compare-title">${escHtml(set.title || ('#' + set.beatmapset_id))}</span>
        <span class="collection-compare-artist">${escHtml(set.artist || '')}</span>
    </div>`;
}

function renderCollectionCompareResult(diff) {
    const body = document.getElementById('collection-compare-body');
    if (!body) return;
    if (diff.added.length === 0 && diff.removed.length === 0) {
        body.innerHTML = `<p class="osu-empty">${t('collection_compare_no_diff')}</p>`;
        return;
    }
    body.innerHTML = `
        <div class="collection-compare-summary">
            <span class="collection-compare-added-count">+${diff.added.length}</span>
            <span class="collection-compare-removed-count">−${diff.removed.length}</span>
        </div>
        <div class="collection-compare-list">
            ${diff.added.map(s => collectionCompareRowHtml(s, 1)).join('')}
            ${diff.removed.map(s => collectionCompareRowHtml(s, -1)).join('')}
        </div>`;
}

async function compareOsuCollectionFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    const body = document.getElementById('collection-compare-body');
    document.getElementById('collection-compare-modal').style.display = 'flex';
    body.innerHTML = `<p class="osu-empty">${t('gallery_loading')}</p>`;

    let data;
    try {
        const text = await file.text();
        data = JSON.parse(text);
    } catch (e) {
        body.innerHTML = `<p class="osu-empty">${t('osu_import_fail_json')}</p>`;
        event.target.value = '';
        return;
    }
    if (!data || typeof data !== 'object' || !data.collection || !OSU_MODES.every(m => Array.isArray(data.collection[m]))) {
        body.innerHTML = `<p class="osu-empty">${t('osu_import_fail_format')}</p>`;
        event.target.value = '';
        return;
    }

    const diff = diffOsuCollections(data.collection, getOsuCollection());
    renderCollectionCompareResult(diff);
    event.target.value = '';
}

function closeCollectionCompareModal() {
    document.getElementById('collection-compare-modal').style.display = 'none';
}

/* ===== Export to osu!'s own collection.db =====
   Binary format per ppy's "Legacy database file structure" docs (also used
   by community tools like osu-db and osu!collection exporter): int32
   version, int32 collection count, then per collection an osu!-string name
   + int32 beatmap count + that many osu!-string MD5 hashes. The "osu!
   string" encoding (0x00 for empty, else 0x0b + ULEB128 byte-length + UTF-8
   bytes) is the same one used across osu!'s other binary formats (replays,
   osu!.db), not something specific to collections.
   The site's own collection only stores the trimmed API fields it actually
   renders (js/osu.js addOsuBeatmap) — never the file MD5 collection.db
   needs to identify a specific difficulty — so that has to be fetched
   per-beatmap at export time via the same get_beatmaps proxy used
   elsewhere, chunked to avoid firing hundreds of requests at once. */
function writeUleb128(bytes, value) {
    do {
        let byte = value & 0x7f;
        value >>>= 7;
        if (value !== 0) byte |= 0x80;
        bytes.push(byte);
    } while (value !== 0);
}

function writeOsuDbString(bytes, str) {
    if (!str) { bytes.push(0x00); return; }
    const utf8 = Array.from(new TextEncoder().encode(str));
    bytes.push(0x0b);
    writeUleb128(bytes, utf8.length);
    bytes.push(...utf8);
}

function writeInt32LE(bytes, value) {
    bytes.push(value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >>> 24) & 0xff);
}

function buildCollectionDb(collectionsMap) {
    const bytes = [];
    writeInt32LE(bytes, 20220301); // just needs to look like a recent client version
    writeInt32LE(bytes, collectionsMap.size);
    for (const [name, hashSet] of collectionsMap) {
        writeOsuDbString(bytes, name);
        writeInt32LE(bytes, hashSet.size);
        for (const md5 of hashSet) writeOsuDbString(bytes, md5);
    }
    return new Uint8Array(bytes);
}

function readUleb128(view, offset) {
    let result = 0, shift = 0, pos = offset;
    for (;;) {
        const byte = view.getUint8(pos++);
        result |= (byte & 0x7f) << shift;
        if ((byte & 0x80) === 0) break;
        shift += 7;
    }
    return { value: result, next: pos };
}

function readOsuDbString(view, offset) {
    const marker = view.getUint8(offset);
    if (marker === 0x00) return { value: '', next: offset + 1 };
    const { value: len, next } = readUleb128(view, offset + 1);
    const bytes = new Uint8Array(view.buffer, view.byteOffset + next, len);
    return { value: new TextDecoder('utf-8').decode(bytes), next: next + len };
}

function parseCollectionDb(buffer) {
    const view = new DataView(buffer);
    let offset = 4; // skip version
    const count = view.getInt32(offset, true); offset += 4;
    const collections = new Map();
    for (let i = 0; i < count; i++) {
        const nameRes = readOsuDbString(view, offset); offset = nameRes.next;
        const beatmapCount = view.getInt32(offset, true); offset += 4;
        const hashes = new Set();
        for (let j = 0; j < beatmapCount; j++) {
            const hashRes = readOsuDbString(view, offset); offset = hashRes.next;
            if (hashRes.value) hashes.add(hashRes.value);
        }
        collections.set(nameRes.value, hashes);
    }
    return collections;
}

function openCollectionDbModal() {
    const status = document.getElementById('collection-db-status');
    status.innerText = '';
    status.style.color = '';
    document.getElementById('collection-db-merge-input').value = '';
    document.getElementById('collection-io-import-input').value = '';
    document.getElementById('collection-db-modal').style.display = 'flex';
}
function closeCollectionDbModal() {
    document.getElementById('collection-db-modal').style.display = 'none';
}

/* Which in-game collection each set goes into: one per category (by name), 「最愛」, or one with everything when
   there are neither. { buckets: Map name -> Set<setId>, setById }. Also used by the desktop app's sync
   (js/desktop-collections.js). */
function osuCollectionBuckets() {
    const col = getOsuCollection();
    const allSets = OSU_MODES.flatMap(m => col[m]);
    const setById = new Map(allSets.map(s => [s.beatmapset_id, s]));
    const buckets = new Map();
    const addBucket = (name, beatmapsetIds) => {
        if (!name) return;
        if (!buckets.has(name)) buckets.set(name, new Set());
        const bucket = buckets.get(name);
        beatmapsetIds.forEach(setId => { if (setById.has(setId)) bucket.add(setId); });
    };
    getOsuCategories().forEach(c => {
        const members = getOsuCategoryMembers()[c.id] || [];
        if (members.length) addBucket(c.name, members);
    });
    const favorites = getOsuFavorites();
    if (favorites.length) addBucket(t('osu_fav'), favorites);
    if (buckets.size === 0 && allSets.length) addBucket(t('collection_db_all_name'), allSets.map(s => s.beatmapset_id));
    return { buckets, setById };
}

async function exportOsuCollectionDb() {
    const status = document.getElementById('collection-db-status');
    const col = getOsuCollection();
    const allSets = OSU_MODES.flatMap(m => col[m]);
    if (allSets.length === 0) {
        status.innerText = t('collection_db_empty');
        status.style.color = '#ff5252';
        return;
    }

    // Decide which sets go into which in-game collection first, so only
    // those sets need their MD5s looked up — not the whole library.
    const { buckets, setById } = osuCollectionBuckets();

    // One s= lookup returns every difficulty of a set with its file_md5,
    // so this is one request per set rather than one per difficulty.
    const neededSetIds = [...new Set([...buckets.values()].flatMap(b => [...b]))];
    const md5Map = {};
    let failedSets = 0;
    const CHUNK = 6;

    status.style.color = '#c8a2e0';
    for (let i = 0; i < neededSetIds.length; i += CHUNK) {
        status.innerText = t('collection_db_fetching', { done: i, total: neededSetIds.length });
        const chunk = neededSetIds.slice(i, i + CHUNK);
        const results = await Promise.all(chunk.map(id => osuFetch(`s=${id}`).catch(() => null)));
        results.forEach(r => {
            if (r === null) { failedSets++; return; }
            r.forEach(bm => { if (bm.file_md5) md5Map[bm.beatmap_id] = bm.file_md5; });
        });
    }

    const generated = new Map();
    for (const [name, setIds] of buckets) {
        const hashes = new Set();
        setIds.forEach(setId => {
            setById.get(setId).beatmaps.forEach(b => {
                if (md5Map[b.beatmap_id]) hashes.add(md5Map[b.beatmap_id]);
            });
        });
        generated.set(name, hashes);
    }

    let finalMap = generated;
    const mergeFile = document.getElementById('collection-db-merge-input').files[0];
    if (mergeFile) {
        try {
            const existing = parseCollectionDb(await mergeFile.arrayBuffer());
            for (const [name, hashes] of generated) existing.set(name, hashes);
            finalMap = existing;
        } catch (e) {
            console.error('Failed to parse uploaded collection.db, exporting without merge:', e);
        }
    }

    const bytes = buildCollectionDb(finalMap);
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'collection.db';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    // Say so when lookups failed: those sets are missing from the file.
    status.innerText = failedSets ? t('collection_db_done_partial', { n: failedSets }) : t('collection_db_done');
    status.style.color = failedSets ? '#f59e0b' : '#34d399';
}

/* ===== .osdb (Collection Manager / osu!Stats format) =====
   Piotrekol's Collection Manager format. Unlike collection.db it stores the
   beatmap + beatmapset ids (plus metadata), so Collection Manager can match
   it in-game *without* the per-difficulty MD5 that collection.db needs — and
   it's the usual way whole collections get shared. Field order below is from
   Collection Manager's OsdbCollectionHandler, "o!dm8" (full) variant.

   NOTE: .osdb strings are plain .NET BinaryWriter strings — a 7-bit
   (ULEB128) byte length then UTF-8, 0x00 for an empty string — NOT the
   0x0b-prefixed "osu! string" writeOsuDbString() uses. From o!dm7 on,
   everything after the leading version string is gzipped (fflate). */
const OSDB_VERSIONS = { 'o!dm': 1, 'o!dm2': 2, 'o!dm3': 3, 'o!dm4': 4, 'o!dm5': 5, 'o!dm6': 6, 'o!dm7': 7, 'o!dm8': 8, 'o!dm7min': 1007, 'o!dm8min': 1008 };
const OSDB_WRITE_VERSION = 'o!dm8';

function writeNetString(bytes, str) {
    const utf8 = str ? new TextEncoder().encode(str) : new Uint8Array(0);
    writeUleb128(bytes, utf8.length);
    for (let i = 0; i < utf8.length; i++) bytes.push(utf8[i]);
}
function readNetString(view, offset) {
    const { value: len, next } = readUleb128(view, offset);
    const bytes = new Uint8Array(view.buffer, view.byteOffset + next, len);
    return { value: new TextDecoder('utf-8').decode(bytes), next: next + len };
}
function writeFloat64LE(bytes, value) {
    const u8 = new Uint8Array(8);
    new DataView(u8.buffer).setFloat64(0, value, true);
    for (let i = 0; i < 8; i++) bytes.push(u8[i]);
}
function triggerBytesDownload(bytes, filename) {
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* collections: [{ name, onlineId?, beatmaps: [{ mapId, mapSetId, artist, title, diff, md5, mode, stars }] }] */
function buildOsdb(collections, editor) {
    const p = [];
    writeNetString(p, OSDB_WRITE_VERSION);
    writeFloat64LE(p, Date.now() / 86400000 + 25569); // OLE Automation date (days since 1899-12-30)
    writeNetString(p, editor || 'osu! collection');
    writeInt32LE(p, collections.length);
    for (const c of collections) {
        writeNetString(p, c.name || '');
        writeInt32LE(p, Number.isInteger(c.onlineId) ? c.onlineId : -1);
        const maps = c.beatmaps || [];
        writeInt32LE(p, maps.length);
        for (const m of maps) {
            writeInt32LE(p, m.mapId || 0);
            writeInt32LE(p, m.mapSetId || 0);
            writeNetString(p, m.artist || '');
            writeNetString(p, m.title || '');
            writeNetString(p, m.diff || '');
            writeNetString(p, m.md5 || '');
            writeNetString(p, '');               // user comment
            p.push((m.mode || 0) & 0xff);        // play mode
            writeFloat64LE(p, m.stars || 0);     // star rating
        }
        writeInt32LE(p, 0);                      // hash-only beatmap count
    }
    writeNetString(p, 'By Piotrekol');

    const gz = fflate.gzipSync(new Uint8Array(p));
    const head = [];
    writeNetString(head, OSDB_WRITE_VERSION);    // uncompressed leading version string
    const out = new Uint8Array(head.length + gz.length);
    out.set(head, 0);
    out.set(gz, head.length);
    return out;
}

/* -> [{ name, beatmaps: [{ mapId, mapSetId, mode }] }] (metadata/md5 are read past but dropped) */
function parseOsdb(buffer) {
    let view = new DataView(buffer);
    const head = readNetString(view, 0);
    const versionString = head.value;
    const fileVersion = OSDB_VERSIONS[versionString];
    if (!fileVersion) throw new Error('OSDB_BAD_VERSION:' + versionString);

    let cur;
    if (fileVersion >= 7) {
        const inflated = fflate.gunzipSync(new Uint8Array(buffer, head.next));
        view = new DataView(inflated.buffer, inflated.byteOffset, inflated.byteLength);
        cur = readNetString(view, 0).next;      // skip inner version string
    } else {
        cur = head.next;
    }

    const isMin = versionString.endsWith('min');
    const isFull = !isMin;
    cur += 8;                                    // save date (f64)
    cur = readNetString(view, cur).next;         // editor
    const count = view.getInt32(cur, true); cur += 4;

    const collections = [];
    for (let i = 0; i < count; i++) {
        const nameRes = readNetString(view, cur); cur = nameRes.next;
        if (fileVersion >= 7) cur += 4;          // online id
        const nBeatmaps = view.getInt32(cur, true); cur += 4;
        const beatmaps = [];
        for (let j = 0; j < nBeatmaps; j++) {
            const mapId = view.getInt32(cur, true); cur += 4;
            let mapSetId = 0;
            if (fileVersion >= 2) { mapSetId = view.getInt32(cur, true); cur += 4; }
            if (!isMin) {
                cur = readNetString(view, cur).next; // artist
                cur = readNetString(view, cur).next; // title
                cur = readNetString(view, cur).next; // diff
            }
            cur = readNetString(view, cur).next;     // md5
            if (fileVersion >= 4) cur = readNetString(view, cur).next; // user comment
            let mode = 0;
            if (fileVersion >= 8 || (fileVersion >= 5 && isFull)) { mode = view.getUint8(cur); cur += 1; }
            if (fileVersion >= 8 || (fileVersion >= 6 && isFull)) cur += 8; // star rating (f64)
            beatmaps.push({ mapId, mapSetId, mode });
        }
        if (fileVersion >= 3) {
            const nHashes = view.getInt32(cur, true); cur += 4;
            for (let j = 0; j < nHashes; j++) cur = readNetString(view, cur).next;
        }
        collections.push({ name: nameRes.value, beatmaps });
    }
    return collections;
}

/* Export the collection as an .osdb (Collection Manager / osu!Stats). Unlike
   the collection.db export this needs no network calls — .osdb carries the
   ids the site already has. One .osdb collection per category (+ Favorites),
   or a single "osu!收藏" collection if there are no categories. */
async function exportOsuOsdb() {
    const status = document.getElementById('collection-db-status');
    const col = getOsuCollection();
    const allSets = OSU_MODES.flatMap(m => col[m]);
    if (allSets.length === 0) {
        if (status) { status.innerText = t('collection_db_empty'); status.style.color = '#ff5252'; }
        return;
    }
    const setById = new Map(allSets.map(s => [s.beatmapset_id, s]));

    const osdbCollections = [];
    const addColl = (name, setIds, catId) => {
        const beatmaps = [];
        setIds.forEach(id => {
            const set = setById.get(id);
            if (!set) return;
            const all = set.beatmaps || [];
            all.forEach(b => {
                beatmaps.push({
                    mapId: b.beatmap_id || 0,
                    mapSetId: set.beatmapset_id,
                    artist: set.artist || '',
                    title: set.title || '',
                    diff: b.version || '',
                    md5: '',
                    mode: Number.isInteger(b.mode_int) ? b.mode_int : (set.mode || 0),
                    stars: b.difficulty_rating || 0,
                });
            });
        });
        if (beatmaps.length) osdbCollections.push({ name, beatmaps });
    };

    const members = getOsuCategoryMembers();
    getOsuCategories().forEach(c => { if ((members[c.id] || []).length) addColl(c.name, members[c.id], c.id); });
    const favorites = getOsuFavorites();
    if (favorites.length) addColl(t('osu_fav'), favorites);
    if (osdbCollections.length === 0) addColl(t('collection_db_all_name'), allSets.map(s => s.beatmapset_id));

    const editor = (getLoggedInOsuUser && getLoggedInOsuUser() && getLoggedInOsuUser().username) || 'osu! collection';
    try { if (typeof fflate === 'undefined') await ensureFflate(); }
    catch (e) { if (status) { status.innerText = t('cdn_lib_fail'); status.style.color = '#ff5252'; } return; }
    triggerBytesDownload(buildOsdb(osdbCollections, editor), 'osu!collection.osdb');
    if (status) { status.innerText = t('collection_io_osdb_done'); status.style.color = '#34d399'; }
}

/* Import an in-game collection.db OR a shared/osu!Stats .osdb onto the site.
   Never destructive — only adds sets you don't already have, and merges into
   a same-named category (creating it if missing). collection.db entries are
   MD5 hashes so they need a lookup pass (h=<md5> via the osu proxy); .osdb
   carries beatmapset ids directly and skips straight to the set fetch. */
async function importOsuGameCollection(event) {
    const fileInput = event.target;
    const file = fileInput.files[0];
    if (!file) return;
    if (!await verifyOsuPassword()) { fileInput.value = ''; return; }

    const status = document.getElementById('collection-db-status');
    const setStatus = (msg, color) => { if (status) { status.innerText = msg; status.style.color = color || '#c8a2e0'; } };

    try {
        const buffer = await file.arrayBuffer();
        const magic = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(6, buffer.byteLength)));
        const isOsdb = magic.startsWith('o!dm') || file.name.toLowerCase().endsWith('.osdb');

        let named = [];      // [{ name, entries: [{ setId, mode }] }]
        let unresolved = 0;

        if (isOsdb) {
            try { if (typeof fflate === 'undefined') await ensureFflate(); }
            catch (e) { setStatus(t('cdn_lib_fail'), '#ff5252'); fileInput.value = ''; return; }
            let parsed;
            try {
                parsed = parseOsdb(buffer);
            } catch (e) {
                if (String(e.message).startsWith('OSDB_BAD_VERSION')) { setStatus(t('collection_io_osdb_unsupported'), '#ff5252'); fileInput.value = ''; return; }
                throw e;
            }
            named = parsed.map(c => ({
                name: c.name,
                entries: c.beatmaps.filter(b => b.mapSetId > 0).map(b => ({ setId: b.mapSetId, mode: b.mode })),
            }));
        } else {
            let dbMap;
            try { dbMap = parseCollectionDb(buffer); }
            catch (e) { setStatus(t('collection_io_bad_file'), '#ff5252'); fileInput.value = ''; return; }

            const allHashes = [...new Set([...dbMap.values()].flatMap(s => [...s]))];
            const hashToSet = {};
            const HCHUNK = 10;
            for (let i = 0; i < allHashes.length; i += HCHUNK) {
                setStatus(t('collection_db_fetching', { done: i, total: allHashes.length }));
                const chunk = allHashes.slice(i, i + HCHUNK);
                const results = await Promise.all(chunk.map(h => osuFetch(`h=${h}`).catch(() => null)));
                results.forEach((r, idx) => {
                    const bm = r && r[0];
                    if (bm && bm.beatmapset_id) hashToSet[chunk[idx]] = { setId: parseInt(bm.beatmapset_id), mode: parseInt(bm.mode) };
                });
            }
            named = [...dbMap.entries()].map(([name, hashes]) => {
                const entries = [];
                hashes.forEach(h => { if (hashToSet[h]) entries.push(hashToSet[h]); else unresolved++; });
                return { name, entries };
            });
        }

        const report = await applyImportedCollections(named, msg => setStatus(msg));
        report.unresolved += unresolved;
        const doneMsg = t('collection_io_import_done', { sets: report.addedSets, cats: report.touchedCats, missed: report.unresolved });
        setStatus(doneMsg, '#34d399');
        if (typeof showShareToast === 'function') showShareToast(doneMsg);
    } catch (e) {
        console.error('Game collection import failed:', e);
        setStatus(t('collection_io_bad_file'), '#ff5252');
    } finally {
        fileInput.value = '';
    }
}

/* Shared tail of every "bring a list of collections in" flow (game file
   import, osu! profile import): given [{ name, entries: [{ setId }] }], fetch
   each set the collection doesn't already have (via the v1 s= proxy, chunked)
   into the standard setInfo shape, then merge each source list into a
   same-named category — creating it if missing, never overwriting. Returns
   { addedSets, touchedCats, unresolved }. onProgress(msg) is optional. */
async function applyImportedCollections(named, onProgress) {
    const report = { addedSets: 0, touchedCats: 0, unresolved: 0 };
    const col = getOsuCollection();
    const haveSetIds = new Set(OSU_MODES.flatMap(m => col[m].map(s => s.beatmapset_id)));
    const wantedSetIds = [...new Set(named.flatMap(c => c.entries.map(e => e.setId)))].filter(id => !haveSetIds.has(id));

    const SCHUNK = 6;
    for (let i = 0; i < wantedSetIds.length; i += SCHUNK) {
        if (onProgress) onProgress(t('collection_io_importing', { done: i, total: wantedSetIds.length }));
        const chunk = wantedSetIds.slice(i, i + SCHUNK);
        const results = await Promise.all(chunk.map(id => osuFetch(`s=${id}`).catch(() => null)));
        for (const beatmaps of results) {
            if (!beatmaps || beatmaps.length === 0) { report.unresolved++; continue; }
            const modeNum = parseInt(beatmaps[0].mode);
            const modeKey = OSU_MODE_NAMES[modeNum];
            const setId = parseInt(beatmaps[0].beatmapset_id);
            if (!modeKey || haveSetIds.has(setId)) continue;
            const setInfo = {
                beatmapset_id: setId,
                title: beatmaps[0].title,
                artist: beatmaps[0].artist,
                creator: beatmaps[0].creator,
                mode: modeNum,
                addedAt: new Date().toISOString(),
                beatmaps: beatmaps.map(b => ({
                    beatmap_id: parseInt(b.beatmap_id),
                    version: b.version,
                    difficulty_rating: parseFloat(b.difficultyrating),
                    hit_length: parseInt(b.hit_length),
                    total_length: parseInt(b.total_length),
                    bpm: parseFloat(b.bpm),
                    key_count: parseFloat(b.diff_size),
                    mode_int: parseInt(b.mode),
                })).sort((a, b) => a.difficulty_rating - b.difficulty_rating),
            };
            const meta = await fetchOsuSetMeta(setId).catch(() => null);
            if (meta) { setInfo.language = meta.language; setInfo.genre = meta.genre; setInfo.source = meta.source; }
            col[modeKey].push(setInfo);
            haveSetIds.add(setId);
            report.addedSets++;
        }
        saveOsuCollection(col);
    }

    const cats = getOsuCategories();
    const catMembers = getOsuCategoryMembers();
    const validSetIds = new Set(OSU_MODES.flatMap(m => col[m].map(s => s.beatmapset_id)));
    for (const c of named) {
        const name = (c.name || '').trim();
        const ids = [...new Set(c.entries.map(e => e.setId))].filter(id => validSetIds.has(id));
        if (!name || ids.length === 0) continue;
        let cat = cats.find(x => x.name === name);
        if (!cat) { cat = { id: crypto.randomUUID(), name }; cats.push(cat); }
        catMembers[cat.id] = [...new Set([...(catMembers[cat.id] || []), ...ids])];
        report.touchedCats++;
    }
    saveOsuCategories(cats);
    saveOsuCategoryMembers(catMembers);

    renderOsuCollection();
    return report;
}

/* Page through a logged-in visitor's osu! profile beatmapsets (favourite or
   most_played) via the v2 proxy, newest/most-played first, capped. */
async function fetchOsuProfileBeatmapsets(userId, type, cap) {
    const out = [];
    const PAGE = Math.min(100, cap);
    for (let offset = 0; out.length < cap; offset += PAGE) {
        let batch;
        try {
            const r = await fetch(`/.netlify/functions/osu-user-beatmapsets?id=${userId}&type=${type}&limit=${PAGE}&offset=${offset}`);
            if (!r.ok) break;
            batch = await r.json();
        } catch { break; }
        if (!Array.isArray(batch) || batch.length === 0) break;
        for (const x of batch) { if (x && x.beatmapset_id) out.push(parseInt(x.beatmapset_id)); }
        if (batch.length < PAGE) break;
    }
    return [...new Set(out)].slice(0, cap);
}

/* Seed the collection from the logged-in visitor's osu! profile — all their
   favourite beatmapsets + their top 50 most-played — into "Favourites" and
   "Most played" categories. Offered once on first login when the collection
   is empty (checkOsuLoginFromUrl), and available any time from the toolbar
   button. Non-destructive, same as every other import. */
async function importFromOsuProfile() {
    if (!await verifyOsuPassword()) return;
    const user = getLoggedInOsuUser();
    if (!user || !user.id) { showShareToast(t('osu_profile_need_login')); return; }

    showShareToast(t('osu_profile_importing', { done: 0, total: '…' }));
    let favIds, mpIds;
    try {
        favIds = await fetchOsuProfileBeatmapsets(user.id, 'favourite', 300);
        mpIds = await fetchOsuProfileBeatmapsets(user.id, 'most_played', 50);
    } catch (e) {
        console.error('osu! profile beatmapset fetch failed:', e);
        showShareToast(t('osu_profile_import_fail'));
        return;
    }

    const named = [];
    if (favIds.length) named.push({ name: t('osu_profile_cat_favourites'), entries: favIds.map(id => ({ setId: id })) });
    if (mpIds.length) named.push({ name: t('osu_profile_cat_mostplayed'), entries: mpIds.map(id => ({ setId: id })) });
    if (named.length === 0) { showShareToast(t('osu_profile_import_empty')); return; }

    const report = await applyImportedCollections(named, msg => showShareToast(msg));
    showShareToast(t('collection_io_import_done', { sets: report.addedSets, cats: report.touchedCats, missed: report.unresolved }));
}

/* ===== Collection tools modal — generate categories from your osu! account,
   and a health check for the collection ===== */
/* <details class="modal-howto"> in the deeper modals (.db export, ✨ tools):
   expanded by default, but remembers per-modal if the visitor collapses it
   so it doesn't nag on every open. */
function wireModalHowto() {
    document.querySelectorAll('.modal-howto[data-howto-key]').forEach(el => {
        const key = 'howto_open_' + el.dataset.howtoKey;
        let stored;
        try { stored = localStorage.getItem(key); } catch { stored = null; }
        el.open = stored !== '0';
        el.addEventListener('toggle', () => {
            try { localStorage.setItem(key, el.open ? '1' : '0'); } catch { /* private mode */ }
        });
    });
}

function openCollectionToolsModal() {
    const gs = document.getElementById('ctools-gen-status');
    gs.innerText = ''; gs.style.color = '';
    document.getElementById('ctools-health-results').innerHTML = '';
    document.getElementById('ctools-mapper-input').value = '';
    document.getElementById('collection-tools-modal').style.display = 'flex';
}
function closeCollectionToolsModal() {
    document.getElementById('collection-tools-modal').style.display = 'none';
}

/* type: 'favourite' | 'most_played' | 'best' | 'recent' — turns a slice of
   the logged-in visitor's osu! account into one merged category, reusing
   applyImportedCollections (so nothing already collected is touched). */
async function generateCollectionFor(type) {
    if (!await verifyOsuPassword()) return;
    const user = getLoggedInOsuUser();
    const status = document.getElementById('ctools-gen-status');
    const setS = (m, c) => { status.innerText = m; status.style.color = c || '#c8a2e0'; };
    if (!user || !user.id) { setS(t('osu_profile_need_login'), '#ff5252'); return; }

    setS(t('osu_profile_importing', { done: 0, total: '…' }));
    let setIds = [];
    let name = '';
    try {
        if (type === 'favourite') {
            setIds = await fetchOsuProfileBeatmapsets(user.id, 'favourite', 300);
            name = t('osu_profile_cat_favourites');
        } else if (type === 'most_played') {
            setIds = await fetchOsuProfileBeatmapsets(user.id, 'most_played', 50);
            name = t('osu_profile_cat_mostplayed');
        } else if (type === 'best' || type === 'recent') {
            const plays = await osuFetch(`${type}=${user.id}&limit=${type === 'best' ? 100 : 50}`);
            const bmIds = [...new Set((plays || []).map(p => p.beatmap_id).filter(Boolean))];
            const sids = new Set();
            const CH = 10;
            for (let i = 0; i < bmIds.length; i += CH) {
                setS(t('osu_profile_importing', { done: i, total: bmIds.length }));
                const chunk = bmIds.slice(i, i + CH);
                const rs = await Promise.all(chunk.map(id => osuFetch(`b=${id}`).catch(() => null)));
                rs.forEach(r => { const b = r && r[0]; if (b && b.beatmapset_id) sids.add(parseInt(b.beatmapset_id)); });
            }
            setIds = [...sids];
            name = type === 'best' ? t('ctools_cat_best') : t('ctools_cat_recent');
        }
    } catch (e) {
        console.error('generateCollectionFor failed:', e);
        setS(t('osu_profile_import_fail'), '#ff5252');
        return;
    }
    if (!setIds.length) { setS(t('osu_profile_import_empty'), '#f59e0b'); return; }

    const report = await applyImportedCollections([{ name, entries: setIds.map(id => ({ setId: id })) }], m => setS(m));
    setS(t('collection_io_import_done', { sets: report.addedSets, cats: report.touchedCats, missed: report.unresolved }), '#34d399');
}

/* All of a mapper's ranked/approved/loved sets (graveyard/pending skipped),
   capped, into a "Mapper: <name>" category. */
async function generateCollectionFromMapper() {
    if (!await verifyOsuPassword()) return;
    const status = document.getElementById('ctools-gen-status');
    const setS = (m, c) => { status.innerText = m; status.style.color = c || '#c8a2e0'; };
    const raw = document.getElementById('ctools-mapper-input').value.trim();
    if (!raw) return;

    setS(t('osu_profile_importing', { done: 0, total: '…' }));
    let rows;
    try {
        const isId = /^\d+$/.test(raw);
        rows = await osuFetch(`mapper=${encodeURIComponent(raw)}${isId ? '' : '&mapper_type=string'}`);
    } catch (e) {
        console.error('mapper lookup failed:', e);
        setS(t('osu_profile_import_fail'), '#ff5252');
        return;
    }
    if (!Array.isArray(rows) || rows.length === 0) { setS(t('ctools_mapper_none'), '#f59e0b'); return; }

    const RANKED = new Set(['1', '2', '4']); // ranked / approved / loved
    const setIds = [...new Set(rows.filter(r => RANKED.has(String(r.approved))).map(r => parseInt(r.beatmapset_id)))].slice(0, 80);
    if (!setIds.length) { setS(t('ctools_mapper_none'), '#f59e0b'); return; }

    const creator = rows[0].creator || raw;
    const report = await applyImportedCollections(
        [{ name: t('ctools_cat_mapper', { name: creator }), entries: setIds.map(id => ({ setId: id })) }],
        m => setS(m),
    );
    setS(t('collection_io_import_done', { sets: report.addedSets, cats: report.touchedCats, missed: report.unresolved }), '#34d399');
}

/* ===== 「為你更新」digest =====
   A compact strip at the top of the collection page so a returning visitor
   lands on "something happened", not the same static grid. Aggregates data
   that already exists — PP history, the notification store, practice-set
   progress. Renders nothing (no empty "nothing new" box) when there's
   nothing to say; a soft feature-discovery prompt when logged out. */
const DIGEST_LAST_VISIT_KEY = 'osu_last_visit_at';
const DIGEST_PP_CHECK_KEY = 'osu_digest_pp_checked_at';
const DIGEST_PROMPT_DISMISSED_KEY = 'osu_digest_prompt_dismissed';
const DIGEST_PP_CHECK_MS = 6 * 60 * 60 * 1000;

/* Jumps to the collection tab pre-filtered by a title/artist string. Takes
   the query URI-encoded (with `'` additionally escaped to %27, since
   encodeURIComponent alone doesn't touch it — see chatEncodeForOnclick in
   js/chat.js for the same fix) rather than embedding raw beatmap text
   straight into an inline onclick="" attribute, because titles can contain
   quotes that would otherwise break the attribute or need fragile escaping. */
function jumpToCollectionSearch(encodedQuery) {
    const query = decodeURIComponent(encodedQuery);
    switchTab('collection');
    const input = document.getElementById('osu-search-input');
    if (input) input.value = query;
    filterOsuCollection(query);
}

/* "On this day" — surfaces a set added on this exact month/day in a past
   year, using the addedAt timestamps already saved per-set (same field the
   growth chart in the stats dashboard reads). Picks the oldest matching
   anniversary (most years back) when more than one set qualifies, since
   that's the more nostalgic one. Returns null (no row) on any day with no
   match — there's no sensible "closest" fallback for a feature that's
   specifically about the actual date. */
function digestOnThisDayRow() {
    const col = getOsuCollection();
    const seen = new Set();
    const allSets = OSU_MODES.flatMap(m => col[m]).filter(s => {
        if (!s.addedAt || seen.has(s.beatmapset_id)) return false;
        seen.add(s.beatmapset_id);
        return true;
    });
    const today = new Date();
    const mmdd = `${today.getMonth()}-${today.getDate()}`;
    const matches = allSets
        .map(s => ({ s, added: new Date(s.addedAt) }))
        .filter(({ added }) => added.getFullYear() !== today.getFullYear() && `${added.getMonth()}-${added.getDate()}` === mmdd)
        .sort((a, b) => a.added - b.added);
    if (!matches.length) return null;

    const { s: set, added } = matches[0];
    const years = today.getFullYear() - added.getFullYear();
    const query = set.title || set.artist || '';
    return {
        icon: 'calendar',
        text: t('digest_on_this_day', { years, title: query }),
        action: `jumpToCollectionSearch('${encodeURIComponent(query).replace(/'/g, '%27')}')`,
    };
}

function dismissDigestPrompt() {
    try { localStorage.setItem(DIGEST_PROMPT_DISMISSED_KEY, '1'); } catch {}
    const el = document.getElementById('collection-digest');
    if (el) el.innerHTML = '';
}

async function renderCollectionDigest() {
    const el = document.getElementById('collection-digest');
    if (!el) return;
    const nowIso = new Date().toISOString();
    const lastVisit = (() => { try { return localStorage.getItem(DIGEST_LAST_VISIT_KEY); } catch { return null; } })();
    const stamp = () => { try { localStorage.setItem(DIGEST_LAST_VISIT_KEY, nowIso); } catch {} };

    const user = getLoggedInOsuUser();
    if (!user || !user.id) {
        // The empty-collection state already leads with a login CTA (hero +
        // the grid button). This prompt is for the *returning* logged-out
        // visitor who has a collection — "you're missing the personalised
        // stuff" — so only show it once there's a collection to speak of.
        const emptyCol = OSU_MODES.every(m => getOsuCollection()[m].length === 0);
        let dismissed; try { dismissed = localStorage.getItem(DIGEST_PROMPT_DISMISSED_KEY) === '1'; } catch { dismissed = false; }
        el.innerHTML = (dismissed || emptyCol) ? '' : `<div class="digest-strip digest-prompt">
            <span>${escHtml(t('digest_logged_out'))}</span>
            <a class="digest-cta" href="/.netlify/functions/osu-login">${escHtml(t('osu_login_btn'))}</a>
            <button class="digest-dismiss" onclick="dismissDigestPrompt()" aria-label="dismiss">${icon('x', { size: '0.85em' })}</button>
        </div>`;
        stamp();
        return;
    }

    const rows = [];

    // PP since last visit — refresh at most every 6h, otherwise use cache
    let history = getPpHistory(ppHistoryKeyFor(user.id));
    const ppStale = !history.length ||
        (Date.now() - (parseInt((() => { try { return localStorage.getItem(DIGEST_PP_CHECK_KEY); } catch { return 0; } })(), 10) || 0) > DIGEST_PP_CHECK_MS);
    if (ppStale && typeof fetchPlayerTotalPpAndHistory === 'function') {
        try {
            const res = await fetchPlayerTotalPpAndHistory(user.id, false);
            if (res) {
                history = res.history || getPpHistory(ppHistoryKeyFor(user.id));
                try { localStorage.setItem(DIGEST_PP_CHECK_KEY, String(Date.now())); } catch {}
            }
        } catch { /* keep cache */ }
    }
    if (lastVisit && history.length >= 2) {
        const cutoff = lastVisit.slice(0, 10);
        const base = [...history].reverse().find(h => h.date <= cutoff) || history[0];
        const latest = history[history.length - 1];
        const d = latest.pp - base.pp;
        if (d !== 0 && base.date !== latest.date) {
            rows.push({
                icon: 'trendingUp',
                text: t('digest_pp', { d: (d > 0 ? '+' : '') + d.toLocaleString(), from: formatPpChartDate(base.date) }),
                action: "switchTab('lookup')",
            });
        }
    }

    // improvement streak — consecutive most-recent days where pp went up
    if (history.length >= 3) {
        let streak = 0;
        for (let i = history.length - 1; i > 0; i--) {
            if (history[i].pp > history[i - 1].pp) streak++;
            else break;
        }
        if (streak >= 2) rows.push({ icon: 'trendingUp', text: t('digest_streak', { n: streak }), action: "switchTab('lookup')" });
    }

    // personal PP goal progress (target lives in the PP panel's #pp-goal-target)
    let goalHtml = '';
    const curPp = history.length ? history[history.length - 1].pp : null;
    const goalTarget = parseFloat((document.getElementById('pp-goal-target') || {}).value);
    if (curPp != null && Number.isFinite(goalTarget) && goalTarget > 0) {
        if (curPp >= goalTarget) {
            goalHtml = `<div class="digest-strip digest-goal"><span>${escHtml(t('digest_goal_done', { target: Math.round(goalTarget).toLocaleString() }))}</span></div>`;
        } else {
            const pct = Math.max(2, Math.min(99, Math.round(curPp / goalTarget * 100)));
            goalHtml = `<div class="digest-strip digest-goal" role="button" tabindex="0" onclick="switchTab('lookup')">
                <span>${escHtml(t('digest_goal', { target: Math.round(goalTarget).toLocaleString(), remaining: Math.round(goalTarget - curPp).toLocaleString(), pct }))}</span>
                <span class="digest-goal-bar"><span style="width:${pct}%"></span></span>
            </div>`;
        }
    }

    // notifications since last visit
    if (lastVisit && typeof getNotifications === 'function') {
        const fresh = getNotifications().filter(n => n.createdAt && n.createdAt > lastVisit);
        if (fresh.length) rows.push({ icon: 'bell', text: t('digest_notifs', { n: fresh.length }), action: 'toggleNotifDropdown(true)' });
    }


    // "on this day" anniversary
    try {
        const otd = digestOnThisDayRow();
        if (otd) rows.push(otd);
    } catch { /* skip */ }

    stamp();

    // One-time welcome after first login — confirms self-tracking is on and,
    // if the collection is still empty, offers the one-tap profile import.
    let welcomed; try { welcomed = localStorage.getItem('osu_welcomed') === '1'; } catch { welcomed = true; }
    let welcomeHtml = '';
    if (!welcomed) {
        try { localStorage.setItem('osu_welcomed', '1'); } catch {}
        const emptyCol = OSU_MODES.every(m => getOsuCollection()[m].length === 0);
        welcomeHtml = `<div class="digest-strip digest-welcome">
            <span>${escHtml(t('digest_welcome', { name: user.username || ('#' + user.id) }))}</span>
            ${emptyCol ? `<button class="digest-cta" onclick="importFromOsuProfile()">${escHtml(t('digest_welcome_import'))}</button>` : ''}
            <button class="digest-dismiss" onclick="document.querySelector('.digest-welcome').remove()" aria-label="dismiss">${icon('x', { size: '0.85em' })}</button>
        </div>`;
    }

    if (!welcomeHtml && !goalHtml && !rows.length) { el.innerHTML = ''; return; }
    el.innerHTML = welcomeHtml + goalHtml + (rows.length ? `<div class="digest-strip">
        <span class="digest-label">${escHtml(t('digest_title'))}</span>
        ${rows.map(r => `<span class="digest-item" role="button" tabindex="0" onclick="${r.action}" onkeydown="if(event.key==='Enter'){${r.action}}">${icon(r.icon, { extraClass: 'icon-label-gap' })}${escHtml(r.text)}</span>`).join('')}
    </div>` : '');
}

/* Remove several sets at once, cleaning their category memberships too
   (removeOsuSet only touches the mode arrays). */
async function removeOsuSetsByIds(ids) {
    if (!ids.length || !await verifyOsuPassword()) return;
    const drop = new Set(ids);
    const col = getOsuCollection();
    OSU_MODES.forEach(m => { col[m] = col[m].filter(s => !drop.has(s.beatmapset_id)); });
    saveOsuCollection(col);
    const members = getOsuCategoryMembers();
    for (const k of Object.keys(members)) members[k] = (members[k] || []).filter(id => !drop.has(id));
    saveOsuCategoryMembers(members);
    saveOsuFavorites(getOsuFavorites().filter(id => !drop.has(id)));
    renderOsuCollection();
}

/* Keep the first occurrence of each beatmapset_id (scanning standard→mania),
   drop the rest. */
async function dedupeOsuCollection() {
    if (!await verifyOsuPassword()) return;
    const col = getOsuCollection();
    const seen = new Set();
    let removed = 0;
    for (const m of OSU_MODES) {
        col[m] = col[m].filter(s => {
            if (seen.has(s.beatmapset_id)) { removed++; return false; }
            seen.add(s.beatmapset_id);
            return true;
        });
    }
    saveOsuCollection(col);
    renderOsuCollection();
    const status = document.getElementById('ctools-gen-status');
    if (status) { status.innerText = t('ctools_dedupe_done', { n: removed }); status.style.color = '#34d399'; }
    runCollectionHealthCheck();
}

/* Scans the collection: duplicate set ids (client-side), then a bounded
   re-fetch pass flagging sets that no longer exist on osu!, are no longer
   ranked/approved/loved, or whose difficulty count has changed. */
async function runCollectionHealthCheck() {
    if (!await verifyOsuPassword()) return;
    const out = document.getElementById('ctools-health-results');
    const col = getOsuCollection();
    const allSets = OSU_MODES.flatMap(m => col[m]);
    if (!allSets.length) { out.innerHTML = `<p class="status">${escHtml(t('collection_db_empty'))}</p>`; return; }

    const seen = new Set();
    const dupIds = new Set();
    for (const s of allSets) {
        if (seen.has(s.beatmapset_id)) dupIds.add(s.beatmapset_id);
        else seen.add(s.beatmapset_id);
    }
    const storedById = new Map(allSets.map(s => [s.beatmapset_id, s]));
    const ids = [...seen];

    out.innerHTML = `<p class="status" style="color:#c8a2e0" id="ctools-health-progress"></p>`;
    const prog = document.getElementById('ctools-health-progress');
    const dead = [], nonRanked = [], diffChanged = [], failed = [];
    const CH = 6;
    for (let i = 0; i < ids.length; i += CH) {
        if (prog) prog.textContent = t('ctools_health_scanning', { done: i, total: ids.length });
        const chunk = ids.slice(i, i + CH);
        const rs = await Promise.all(chunk.map(id => osuFetch(`s=${id}`).catch(() => null)));
        rs.forEach((r, k) => {
            const id = chunk[k];
            const stored = storedById.get(id);
            // null = the lookup itself failed (rate limit, timeout). Only an
            // empty answer means osu! no longer has the set; counting a
            // failure as deleted would offer to remove a map that's fine.
            if (r === null) { failed.push(id); return; }
            if (r.length === 0) { dead.push(id); return; }
            if (!['1', '2', '4'].includes(String(r[0].approved))) nonRanked.push(id);
            if (stored && stored.beatmaps && r.length !== stored.beatmaps.length) diffChanged.push(id);
        });
    }

    const dupArr = [...dupIds];
    const rows = [];
    const line = (labelKey, arr, action) => {
        if (!arr.length) return;
        rows.push(`<div class="ctools-health-row">
            <span>${escHtml(t(labelKey, { n: arr.length }))}</span>
            ${action || ''}
        </div>`);
    };
    line('ctools_health_dupes', dupArr,
        dupArr.length ? `<button class="btn btn-sm" onclick="dedupeOsuCollection()">${escHtml(t('ctools_health_dedupe_btn'))}</button>` : '');
    line('ctools_health_dead', dead,
        dead.length ? `<button class="btn btn-sm" onclick="removeOsuSetsByIds([${dead.join(',')}]).then(runCollectionHealthCheck)">${escHtml(t('ctools_health_remove_btn'))}</button>` : '');
    line('ctools_health_diffchanged', diffChanged,
        diffChanged.length ? `<button class="btn btn-sm" onclick="refreshAllOsuSets().then(runCollectionHealthCheck)">${escHtml(t('ctools_health_refresh_btn'))}</button>` : '');
    line('ctools_health_nonranked', nonRanked, '');
    line('ctools_health_failed', failed, '');

    out.innerHTML = rows.length
        ? rows.join('')
        : `<p class="status" style="color:#34d399">${escHtml(t('ctools_health_ok'))}</p>`;
}

/* ===== Shareable collection link =====
   Encodes the collection as gzip+base64url into a URL hash fragment (never
   sent to any server, so there's no size limit imposed by a backend) —
   anyone who opens the link gets prompted to merge those beatmaps into
   their own collection, skipping ones they already have. */
function base64UrlEncode(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    const binary = atob(str);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

async function compressToBase64Url(obj) {
    const stream = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = await new Response(stream).arrayBuffer();
    return base64UrlEncode(new Uint8Array(buf));
}

async function decompressFromBase64Url(encoded) {
    const stream = new Blob([base64UrlDecode(encoded)]).stream().pipeThrough(new DecompressionStream('gzip'));
    const text = await new Response(stream).text();
    return JSON.parse(text);
}

async function shareOsuCollectionLink() {
    const col = getOsuCollection();
    const totalSets = OSU_MODES.reduce((sum, m) => sum + col[m].length, 0);
    if (totalSets === 0) {
        showShareToast(t('osu_share_link_empty'));
        return;
    }
    try {
        // Categories/categoryMembers ride along too now (previously
        // share-link-only synced the raw collection, so a beatmap crossing
        // devices this way would silently lose which category/tab it was
        // filed under — the JSON file export/import already carried these,
        // this just brings the share-link path to parity with it).
        const encoded = await compressToBase64Url({
            collection: col,
            categories: getOsuCategories(),
            categoryMembers: getOsuCategoryMembers(),
            notes: osuNotesForCollection(col),
        });
        const url = `${location.origin}${location.pathname}#import=${encoded}`;
        await navigator.clipboard.writeText(url);
        showShareToast(t('osu_share_link_done'));
    } catch (e) {
        console.error('Share link generation failed:', e);
        showShareToast(t('osu_share_link_fail'));
    }
}

/* Merges an incoming collection (from a share link or, later, a public
   gallery download) into the visitor's own — never overwrites, only adds
   beatmapsets they don't already have. Returns how many were added. */
/* Rebuilds a set that came from someone else (a 收藏廣場 collection, a
   share link, a JSON file, a friend comparison) with only the fields this
   site uses, each of the right type. The publish endpoint checks little
   more than the set id, and ids end up inside onclick handlers, so a
   crafted collection could otherwise carry markup or script into the
   importer's page. Returns null for a set without a usable id. */
function sanitizeIncomingOsuSet(set) {
    if (!set || typeof set !== 'object') return null;
    const posInt = v => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
    const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
    const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
    const id = posInt(set.beatmapset_id);
    if (!id) return null;
    const meta = v => (v && typeof v === 'object' && posInt(v.id) != null ? { id: posInt(v.id), name: str(v.name, 60) } : null);
    const beatmaps = (Array.isArray(set.beatmaps) ? set.beatmaps : [])
        .map(b => (b && typeof b === 'object' ? {
            beatmap_id: posInt(b.beatmap_id),
            version: str(b.version, 200),
            difficulty_rating: num(b.difficulty_rating),
            hit_length: num(b.hit_length),
            total_length: num(b.total_length),
            bpm: num(b.bpm),
            key_count: num(b.key_count),
            mode_int: [0, 1, 2, 3].includes(Number(b.mode_int)) ? Number(b.mode_int) : undefined,
        } : null))
        .filter(b => b && b.beatmap_id);
    if (!beatmaps.length) return null;
    const out = {
        beatmapset_id: id,
        title: str(set.title),
        artist: str(set.artist),
        creator: str(set.creator, 100),
        mode: [0, 1, 2, 3].includes(Number(set.mode)) ? Number(set.mode) : 0,
        addedAt: typeof set.addedAt === 'string' && !isNaN(Date.parse(set.addedAt)) ? set.addedAt : new Date().toISOString(),
        beatmaps,
    };
    const language = meta(set.language);
    const genre = meta(set.genre);
    if (language) out.language = language;
    if (genre) out.genre = genre;
    if (typeof set.source === 'string') out.source = str(set.source);
    return out;
}

function mergeIncomingCollection(incoming) {
    const col = getOsuCollection();
    let added = 0;
    for (const mode of OSU_MODES) {
        const existingIds = new Set(col[mode].map(s => s.beatmapset_id));
        for (const raw of (incoming[mode] || [])) {
            const set = sanitizeIncomingOsuSet(raw);
            if (!set) continue;
            if (!existingIds.has(set.beatmapset_id)) {
                col[mode].push(set);
                existingIds.add(set.beatmapset_id);
                added++;
            }
        }
    }
    saveOsuCollection(col);
    return added;
}

/* Merges incoming categories into the visitor's own, matching by name
   (category ids are per-device crypto.randomUUID()s — see
   addOsuCategoryFromModal — so two devices' categories never share an id
   even when they're "the same" category by the user's own reckoning,
   making name the only sensible merge key). A name match reuses the local
   id and unions its members; an unmatched incoming category is created
   locally with a fresh id. Members are filtered to beatmapset ids that
   actually exist in the (already-merged) local collection, same defensive
   reasoning as sanitizeImportedCategoryData for the file-import path. */
function mergeIncomingCategories(incomingCategories, incomingCategoryMembers) {
    if (!Array.isArray(incomingCategories) || incomingCategories.length === 0) return 0;
    const col = getOsuCollection();
    const validSetIds = new Set(OSU_MODES.flatMap(m => col[m].map(s => s.beatmapset_id)));

    const localCategories = getOsuCategories();
    const localMembers = getOsuCategoryMembers();
    const nameToLocalId = new Map(localCategories.map(c => [c.name, c.id]));
    let touched = 0;

    for (const inCat of incomingCategories) {
        if (!inCat || typeof inCat.id !== 'string' || typeof inCat.name !== 'string') continue;
        let localId = nameToLocalId.get(inCat.name);
        if (!localId) {
            localId = crypto.randomUUID();
            localCategories.push({ id: localId, name: inCat.name });
            nameToLocalId.set(inCat.name, localId);
        }
        const incomingIds = (incomingCategoryMembers && Array.isArray(incomingCategoryMembers[inCat.id]))
            ? incomingCategoryMembers[inCat.id] : [];
        const merged = new Set(localMembers[localId] || []);
        for (const id of incomingIds) if (validSetIds.has(id)) merged.add(id);
        if (merged.size) { localMembers[localId] = [...merged]; touched++; }
    }

    saveOsuCategories(localCategories);
    saveOsuCategoryMembers(localMembers);
    return touched;
}

async function checkImportFromHash() {
    const hash = location.hash;
    if (!hash.startsWith('#import=')) return;
    const encoded = hash.slice('#import='.length);
    history.replaceState(null, '', location.pathname + location.search);

    try {
        const data = await decompressFromBase64Url(encoded);
        if (!data.collection || !OSU_MODES.every(m => Array.isArray(data.collection[m]))) throw new Error('invalid format');

        const incomingCount = OSU_MODES.reduce((sum, m) => sum + data.collection[m].length, 0);
        if (!confirm(t('osu_share_link_import_confirm', { n: incomingCount }))) return;

        const added = mergeIncomingCollection(data.collection);
        // Older share links (generated before categories were included)
        // simply won't have this field — mergeIncomingCategories no-ops on
        // an empty/missing array, so this stays backward compatible.
        mergeIncomingCategories(data.categories, data.categoryMembers);
        // Merge like the collection: a note this device already has wins.
        if (data.notes) saveOsuSetNotes({ ...sanitizeOsuNotes(data.notes), ...getOsuSetNotes() });
        renderOsuCollection();
        showShareToast(t('osu_share_link_imported', { n: added }));
    } catch (e) {
        console.error('Import from link failed:', e);
        showShareToast(t('osu_share_link_import_fail'));
    }
}

function parseOsuInput(input) {
    const urlMatch = input.match(/osu\.ppy\.sh\/(beatmapsets?|beatmaps?|s|b)\/(\d+)/);
    if (urlMatch) return { type: 'url', id: urlMatch[2], isSet: /^(beatmapsets?|s)$/.test(urlMatch[1]) };
    if (/^\d+$/.test(input.trim())) return { type: 'id', id: input.trim(), isSet: false };
    return null;
}

/* osu! often refuses for a moment when many requests arrive together (HTTP 429,
   answered by our function as 500), so a failure on the server side, or a
   dropped connection, is tried once more after a short wait; a timeout or a
   4xx is not. */
async function osuFetch(params, timeoutMs = 12000) {
    try {
        return await osuFetchOnce(params, timeoutMs);
    } catch (e) {
        if (e && e.noRetry) throw e;
        await new Promise((r) => setTimeout(r, 900 + Math.random() * 600));
        return osuFetchOnce(params, timeoutMs);
    }
}
async function osuFetchOnce(params, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res, text;
    try {
        res = await fetch(`/.netlify/functions/osu?${params}`, { signal: controller.signal });
        // Inside the timeout too: a body that stalls after the headers
        // arrive would otherwise hang the caller forever.
        text = await res.text();
    } catch (e) {
        if (e.name === 'AbortError') throw Object.assign(new Error(`請求逾時（${timeoutMs / 1000}秒）`), { noRetry: true });
        throw e;
    } finally {
        clearTimeout(timer);
    }
    let data;
    try { data = JSON.parse(text); }
    catch { throw new Error(`Function 回傳非 JSON (HTTP ${res.status}): ${text.substring(0, 200)}`); }
    // The function answers any upstream failure (osu!'s 429 included) with
    // HTTP 500 and {error}. Returning that object would let callers read it
    // as "no results" — 0 pp for a mode, no plays, a deleted map — so it
    // throws like any other failure and each caller's catch handles it.
    if (!res.ok) throw Object.assign(new Error((data && data.error) || `HTTP ${res.status}`), { noRetry: res.status < 500 });
    return data;
}

/* A bare number that is a set id of one song and a difficulty id of another:
   show both under the input as two buttons, each adds its own set. */
function showOsuIdChoice(status, setBm, mapBm) {
    const opt = (bm, label, extra) => {
        const sid = parseInt(bm.beatmapset_id);
        return `<button type="button" class="osu-id-pick" onclick="addOsuBeatmap(${sid}, { isSet: true })">
            <img src="https://assets.ppy.sh/beatmaps/${sid}/covers/list@2x.jpg" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
            <span class="osu-id-pick-txt"><b>${escHtml(bm.artist)} - ${escHtml(bm.title)}</b>
            <small>${escHtml(label)}${extra ? ' · ' + escHtml(extra) : ''}</small></span></button>`;
    };
    status.style.color = '#f59e0b';
    status.innerHTML = `<div class="osu-id-choice"><div class="osu-id-choice-q">${escHtml(t('osu_id_ambiguous'))}</div>
        ${opt(setBm, t('osu_id_as_set'), '')}${opt(mapBm, t('osu_id_as_map'), `[${mapBm.version}]`)}</div>`;
}

/* opts.isSet: explicitId is a beatmapset id (cards in the catalog, mappools,
   trending, chat). A bare number is otherwise tried as a beatmap
   (difficulty) id first, and a set id that happens to also be some other
   map's difficulty id added that other song. */
async function addOsuBeatmap(explicitId, opts = {}) {
    if (!await verifyOsuPassword()) return;
    const input = document.getElementById('osuInput');
    const status = document.getElementById('osu-status');
    const raw = explicitId !== undefined ? String(explicitId).trim() : input.value.trim();
    if (!raw) return;

    const parsed = opts.isSet
        ? (/^\d+$/.test(raw) ? { type: 'id', id: raw, isSet: true } : null)
        : parseOsuInput(raw);
    if (!parsed) {
        status.innerText = t('osu_input_error');
        status.style.color = '#ff5252';
        return;
    }

    status.innerText = t('osu_searching');
    status.style.color = '#c8a2e0';

    try {
        let beatmaps = [];

        if (parsed.isSet) {
            beatmaps = await osuFetch(`s=${parsed.id}`);
        } else if (parsed.type === 'url') {
            // .../beatmaps/<difficulty id> or /b/<id>
            const byMap = await osuFetch(`b=${parsed.id}`);
            if (byMap.length > 0) beatmaps = await osuFetch(`s=${byMap[0].beatmapset_id}`);
        } else {
            // A bare number can be a set id (the number in a beatmapsets/ link,
            // what visitors usually paste) or a difficulty id, and the same
            // number is often both, for two different songs. Look up both; if
            // they are different songs, let the visitor pick.
            const [bySet, byMap] = await Promise.all([
                osuFetch(`s=${parsed.id}`).catch(() => []),
                osuFetch(`b=${parsed.id}`).catch(() => []),
            ]);
            const mapSetId = byMap.length > 0 ? parseInt(byMap[0].beatmapset_id) : 0;
            if (bySet.length > 0 && mapSetId && mapSetId !== parseInt(bySet[0].beatmapset_id)) {
                showOsuIdChoice(status, bySet[0], byMap[0]);
                return;
            }
            if (bySet.length > 0) beatmaps = bySet;
            else if (mapSetId) beatmaps = await osuFetch(`s=${mapSetId}`);
        }

        if (beatmaps.length === 0) {
            status.innerText = t('osu_not_found');
            status.style.color = '#ff5252';
            return;
        }

        const modeNum = parseInt(beatmaps[0].mode);
        const modeKey = OSU_MODE_NAMES[modeNum];
        const col = getOsuCollection();

        const alreadyExists = col[modeKey].some(s => s.beatmapset_id === parseInt(beatmaps[0].beatmapset_id));
        if (alreadyExists) {
            const msg = t('osu_already_exists', { n: `${beatmaps[0].artist} - ${beatmaps[0].title}` });
            status.innerText = msg;
            status.style.color = '#f59e0b';
            if (explicitId !== undefined && typeof showShareToast === 'function') showShareToast(msg);
            return;
        }

        const setInfo = {
            beatmapset_id: parseInt(beatmaps[0].beatmapset_id),
            title: beatmaps[0].title,
            artist: beatmaps[0].artist,
            creator: beatmaps[0].creator,
            mode: modeNum,
            addedAt: new Date().toISOString(),
            beatmaps: beatmaps.map(b => ({
                beatmap_id: parseInt(b.beatmap_id),
                version: b.version,
                difficulty_rating: parseFloat(b.difficultyrating),
                hit_length: parseInt(b.hit_length),
                total_length: parseInt(b.total_length),
                bpm: parseFloat(b.bpm),
                key_count: parseFloat(b.diff_size),
                mode_int: parseInt(b.mode)
            })).sort((a, b) => a.difficulty_rating - b.difficulty_rating)
        };

        // Language/genre come from API v2 (the v1 fetch above only has a
        // coarse language_id) — non-blocking-ish: one extra ~300ms call,
        // and the add still succeeds if it fails (backfill will retry).
        const meta = await fetchOsuSetMeta(setInfo.beatmapset_id);
        if (meta) { setInfo.language = meta.language; setInfo.genre = meta.genre; setInfo.source = meta.source; }

        col[modeKey].unshift(setInfo);
        saveOsuCollection(col);

        status.innerText = t('osu_added', { n: `${setInfo.artist} - ${setInfo.title}`, m: OSU_MODE_LABELS[modeNum], k: setInfo.beatmaps.length });
        status.style.color = '#34d399';
        if (explicitId === undefined) input.value = '';
        else if (typeof showShareToast === 'function') showShareToast(t('osu_added', { n: `${setInfo.artist} - ${setInfo.title}`, m: OSU_MODE_LABELS[modeNum], k: setInfo.beatmaps.length }));

        osuCurrentTab = modeKey;
        osuPage = 0;
        clearAllOsuTabActive();
        const targetTab = document.querySelector(`#osu-collection-tabs [data-mode="${modeKey}"]`);
        if (targetTab) targetTab.classList.add('active');
        renderOsuCollection();
    } catch (e) {
        console.error('osu! fetch error:', e);
        status.innerText = `連線失敗: ${e.message}`;
        status.style.color = '#ff5252';
        // Card ＋ buttons call this from other tabs, where #osu-status is out of sight.
        if (explicitId !== undefined && typeof showShareToast === 'function') showShareToast(status.innerText);
    }
}

/* ＋ on catalog / mappool / trending cards. The lookup takes a few API calls,
   so the button is locked meanwhile — otherwise a second click starts a
   second add. Callers re-render their cards afterwards. */
async function addSetFromCardButton(setId, event) {
    if (event) event.stopPropagation();
    const btn = event && event.currentTarget;
    if (btn) {
        if (btn.classList.contains('adding')) return;
        btn.classList.add('adding');
        btn.disabled = true;
    }
    try {
        await addOsuBeatmap(String(setId), { isSet: true });
    } finally {
        if (btn) {
            btn.classList.remove('adding');
            btn.disabled = false;
        }
    }
}

/* .osu-collection-tabs (Favorites/modes) and #osu-category-tabs-row (custom
   categories) are two separate rows but only one tab across both should
   ever be active at once — this clears both before applying the new one. */
function clearAllOsuTabActive() {
    document.getElementById('osu-collection-tabs')?.querySelectorAll('.osu-tab').forEach(t => t.classList.remove('active'));
    document.getElementById('osu-category-tabs-row')?.querySelectorAll('.osu-tab').forEach(t => t.classList.remove('active'));
}

function switchOsuTab(mode, btn) {
    clearAllOsuTabActive();
    btn.classList.add('active');
    osuCurrentTab = mode;
    osuPage = 0;
    renderOsuCollection();
}

/* The card's ✕ removes at once and offers 復原 for a few seconds. Removal
   goes through removeOsuSetsByIds so the set also leaves favourites and
   every category; the undo puts it back at the same places in each,
   rather than restoring a snapshot that would also revert anything else
   changed in the meantime. */
async function removeOsuSet(setId) {
    if (!await verifyOsuPassword()) return;
    const col = getOsuCollection();
    const spots = [];
    OSU_MODES.forEach(m => col[m].forEach((s, i) => { if (s.beatmapset_id === setId) spots.push({ mode: m, index: i, set: s }); }));
    if (!spots.length) return;
    const favIndex = getOsuFavorites().indexOf(setId);
    const members = getOsuCategoryMembers();
    const catSpots = Object.keys(members)
        .map(catId => ({ catId, index: (members[catId] || []).indexOf(setId) }))
        .filter(c => c.index >= 0);

    await removeOsuSetsByIds([setId]);

    const { artist, title } = spots[0].set;
    showUndoToast(t('osu_deleted', { n: `${artist} - ${title}` }), () => {
        const nowCol = getOsuCollection();
        spots.forEach(({ mode, index, set }) => {
            const list = nowCol[mode];
            if (!list.some(s => s.beatmapset_id === setId)) list.splice(Math.min(index, list.length), 0, set);
        });
        saveOsuCollection(nowCol);
        if (favIndex >= 0) {
            const favs = getOsuFavorites();
            if (!favs.includes(setId)) { favs.splice(Math.min(favIndex, favs.length), 0, setId); saveOsuFavorites(favs); }
        }
        if (catSpots.length) {
            const liveCats = new Set(getOsuCategories().map(c => c.id));
            const nowMembers = getOsuCategoryMembers();
            catSpots.forEach(({ catId, index }) => {
                if (!liveCats.has(catId)) return; // category deleted since
                const ids = nowMembers[catId] || (nowMembers[catId] = []);
                if (!ids.includes(setId)) ids.splice(Math.min(index, ids.length), 0, setId);
            });
            saveOsuCategoryMembers(nowMembers);
        }
        renderOsuCollection();
    });
}

async function refreshAllOsuSets() {
    if (!await verifyOsuPassword()) return;
    const btn = document.querySelector('.osu-refresh-all');
    const status = document.getElementById('osu-status');
    btn.classList.add('spinning');
    status.innerText = t('osu_refreshing');
    status.style.color = '#c8a2e0';

    const col = getOsuCollection();
    const allIds = [...new Set(OSU_MODES.flatMap(mode => col[mode].map(s => s.beatmapset_id)))];
    const REFRESH_CONCURRENCY = 6;
    osuMetaBackfillRunning = true;   // keep the page-load backfill out of the way

    try {
        for (let i = 0; i < allIds.length; i += REFRESH_CONCURRENCY) {
            const batch = allIds.slice(i, i + REFRESH_CONCURRENCY);
            const results = await Promise.all(batch.map(setId =>
                Promise.all([
                    osuFetch(`s=${setId}`).catch(() => []),
                    fetchOsuSetMeta(setId),
                ]).then(([beatmaps, meta]) => ({ setId, beatmaps, meta }))
            ));
            for (const { setId, beatmaps, meta } of results) {
                for (const mode of OSU_MODES) {
                    const idx = col[mode].findIndex(s => s.beatmapset_id === setId);
                    if (idx < 0) continue;
                    if (beatmaps.length > 0) {
                        col[mode][idx].beatmaps = beatmaps.map(b => ({
                            beatmap_id: parseInt(b.beatmap_id),
                            version: b.version,
                            difficulty_rating: parseFloat(b.difficultyrating),
                            hit_length: parseInt(b.hit_length),
                            total_length: parseInt(b.total_length),
                            bpm: parseFloat(b.bpm),
                            key_count: parseFloat(b.diff_size),
                            mode_int: parseInt(b.mode)
                        })).sort((a, b) => a.difficulty_rating - b.difficulty_rating);
                    }
                    if (meta) { col[mode][idx].language = meta.language; col[mode][idx].genre = meta.genre; col[mode][idx].source = meta.source; }
                    break;
                }
            }
        }
        saveOsuCollection(col);
        renderOsuCollection();
        status.innerText = t('osu_refresh_done', { n: allIds.length });
        status.style.color = '#34d399';
    } catch (e) {
        console.error('Refresh all failed:', e);
        status.innerText = t('osu_refresh_fail');
        status.style.color = '#ff5252';
    } finally {
        btn.classList.remove('spinning');
        osuMetaBackfillRunning = false;
    }
}

/* ===== Collection overview stats (total sets / favorites / star range) —
   purely derived from localStorage, no API calls needed. ===== */
/* ===== Difficulty spread =====
   An osu!Collector-style bar chart: how many difficulties fall in each
   whole-star band, 1★ (anything under 2★) up to 10★ (10★ and above). Used by
   the collection stats panel, the gallery detail modal, and gallery cards
   (whose counts collections-publish.js stores as `diffSpread`). */
function computeDiffSpread(sets) {
    const counts = new Array(10).fill(0);
    for (const s of sets || []) {
        for (const b of (s && s.beatmaps) || []) {
            const r = Number(b.difficulty_rating);
            if (!(r > 0)) continue;
            counts[Math.min(10, Math.max(1, Math.floor(r))) - 1]++;
        }
    }
    return counts;
}

function renderDiffSpread(counts, { compact = false } = {}) {
    if (!Array.isArray(counts) || counts.length !== 10) return '';
    const nums = counts.map(n => Math.max(0, Number(n) || 0));
    const max = Math.max(...nums);
    if (!max) return '';
    const label = `${t('diff_spread_title')}: ` + nums.map((n, i) => `${i + 1}★ ${n}`).join(', ');
    const bars = nums.map((n, i) => {
        const h = n ? Math.max(4, Math.round((n / max) * 100)) : 0;
        return `<span class="diff-spread-col" title="${i + 1}★ · ${n}">
            <span class="diff-spread-track"><span class="diff-spread-bar" style="height:${h}%;background:${starRatingColor(i + 1.5)}"></span></span>
            ${compact ? '' : `<span class="diff-spread-tick">${i + 1}</span>`}
        </span>`;
    }).join('');
    return `<div class="diff-spread${compact ? ' diff-spread--compact' : ''}" role="img" aria-label="${escHtml(label)}">${bars}</div>`;
}

function renderOsuStats() {
    const el = document.getElementById('osu-stats-panel');
    if (!el) return;
    const col = getOsuCollection();
    const seen = new Set();
    const allSets = OSU_MODES.flatMap(m => col[m]).filter(s => {
        if (seen.has(s.beatmapset_id)) return false;
        seen.add(s.beatmapset_id);
        return true;
    });

    if (allSets.length === 0) {
        el.style.display = 'none';
        return;
    }
    el.style.display = '';

    const allRatings = allSets.flatMap(s => s.beatmaps.map(b => b.difficulty_rating)).filter(r => r > 0);
    const avgRating = allRatings.length ? allRatings.reduce((a, b) => a + b, 0) / allRatings.length : 0;
    const maxRating = allRatings.length ? Math.max(...allRatings) : 0;
    const favCount = getOsuFavorites().filter(id => allSets.some(s => s.beatmapset_id === id)).length;

    el.innerHTML = `
        <div class="osu-stat">
            <div class="osu-stat-value">${allSets.length}</div>
            <div class="osu-stat-label">${t('osu_stats_total')}</div>
        </div>
        <div class="osu-stat">
            <div class="osu-stat-value">${favCount}</div>
            <div class="osu-stat-label">${t('osu_fav')}</div>
        </div>
        <div class="osu-stat">
            <div class="osu-stat-value">${avgRating.toFixed(2)}⭐</div>
            <div class="osu-stat-label">${t('osu_stats_avg_rating')}</div>
        </div>
        <div class="osu-stat">
            <div class="osu-stat-value">${maxRating.toFixed(2)}⭐</div>
            <div class="osu-stat-label">${t('osu_stats_max_rating')}</div>
        </div>
        <div class="osu-stat osu-stat-spread">
            ${renderDiffSpread(computeDiffSpread(allSets))}
            <div class="osu-stat-label">${t('diff_spread_title')}</div>
        </div>
    `;
    applyAddCardCoverBackdrop(allSets);
}

/* ===== Cover behind the collection's control panel =====
   osu-web's search panel sits on a heavily dimmed beatmap cover. Same idea
   here, with a cover from the visitor's own collection: picked once per
   page load so it doesn't change under them on every re-render. */
let addCardCoverSetId = null;
function applyAddCardCoverBackdrop(allSets) {
    const card = document.querySelector('#page-collection .collection-panel');
    if (!card) return;
    if (!allSets.length) {
        card.classList.remove('has-cover-backdrop');
        card.style.removeProperty('--panel-cover');
        addCardCoverSetId = null;
        return;
    }
    if (!allSets.some(s => s.beatmapset_id === addCardCoverSetId)) {
        addCardCoverSetId = allSets[Math.floor(Math.random() * allSets.length)].beatmapset_id;
    }
    const id = Number(addCardCoverSetId);
    if (!Number.isInteger(id) || id <= 0) return;
    card.style.setProperty('--panel-cover', `url("https://assets.ppy.sh/beatmaps/${id}/covers/cover.jpg")`);
    card.classList.add('has-cover-backdrop');
}

/* 收藏統計儀表板: js/stats-dashboard.js (achievements removed 2026-12-10). */

/* ===== Today's featured beatmap: a deterministic daily pick from the whole
   collection (all modes combined), so today's pick is the same across tabs/
   reloads but changes once a day — same pattern as the pjsekai/wuwa sibling
   sites' "featured character of the day". ===== */
function renderFeaturedBeatmap() {
    const el = document.getElementById('featured-beatmap-banner');
    if (!el) return;
    const col = getOsuCollection();
    const seen = new Set();
    const allSets = OSU_MODES.flatMap(m => col[m].map(s => ({ ...s, __mode: m }))).filter(s => {
        if (seen.has(s.beatmapset_id)) return false;
        seen.add(s.beatmapset_id);
        return true;
    });

    if (allSets.length === 0) {
        el.style.display = 'none';
        return;
    }

    const dayIndex = Math.floor(Date.now() / 86400000) % allSets.length;
    const set = allSets[dayIndex];
    const coverUrl = `https://assets.ppy.sh/beatmaps/${set.beatmapset_id}/covers/cover.jpg`;

    el.style.display = 'flex';
    el.onclick = () => window.open(`https://osu.ppy.sh/beatmapsets/${set.beatmapset_id}`, '_blank');
    el.innerHTML = `
        <div class="featured-beatmap-bg" style="background-image:url('${coverUrl}')"></div>
        <div class="featured-beatmap-overlay"></div>
        <button class="osu-play-btn featured-beatmap-play" onclick="playOsuPreview(${set.beatmapset_id}, event)" title="${t('mappools_preview')}" aria-label="${t('mappools_preview')}">${playBtnIcon()}</button>
        <div class="featured-beatmap-info">
            <div class="featured-beatmap-label">${t('featured_beatmap_label')}</div>
            <div class="featured-beatmap-title">${modeIconSvg(set.__mode)} ${escHtml(set.title)}</div>
            <div class="featured-beatmap-artist">${escHtml(set.artist)} · ${t('mapped_by', { n: escHtml(set.creator) })}</div>
        </div>
    `;
}

/* ===== Landing hero (empty-collection state) =====
   A first-time visitor with nothing collected lands on an empty grid — this
   panel above it pitches what the site does and shows a couple of live
   numbers. Hidden the moment the collection has anything in it. */
let collectionHeroInit = false;

function updateCollectionHeroVisibility() {
    const hero = document.getElementById('collection-hero');
    if (!hero) return;
    const col = getOsuCollection();
    const empty = OSU_MODES.every(m => col[m].length === 0);
    hero.hidden = !empty;
    if (empty && !collectionHeroInit) initCollectionHero();
}

function initCollectionHero() {
    collectionHeroInit = true;
    const cta = document.getElementById('collection-hero-cta');
    if (cta) cta.hidden = !!getLoggedInOsuUser();

    const statsEl = document.getElementById('collection-hero-stats');
    if (!statsEl) return;
    Promise.allSettled([
        // The published-collection count is tiny while the gallery is young
        // and reads as "nobody uses this" — lead instead with the ranked
        // catalog the crawler has actually indexed (tens of thousands of sets).
        // ?meta=1 answers from R2 metadata — just the count, not the ~2 MB
        // index the catalog tab downloads.
        fetch('/.netlify/functions/catalog-data?meta=1').then(r => (r.ok ? r.json() : null)),
        fetch('/.netlify/functions/site-likes').then(r => (r.ok ? r.json() : null)),
    ]).then(([a, b]) => {
        const computed = a.status === 'fulfilled' && a.value && typeof a.value.total === 'number'
            ? a.value.total : null;
        const likes = b.status === 'fulfilled' && b.value && typeof b.value.likes === 'number' ? b.value.likes : null;
        const parts = [];
        if (computed != null && computed > 1000) {
            parts.push(t('hero_stat_farm', { n: (Math.floor(computed / 1000) * 1000).toLocaleString() }));
        }
        if (likes != null) parts.push(t('hero_stat_likes', { n: likes.toLocaleString() }));
        statsEl.textContent = parts.join('   ·   ');
    });
}

/* Redesign: framed cover-art hero at the top of the collection page
   (docs/visual-redesign-spec.md §7.4). Two stacked layers cross-fade
   through the visitor's own covers — but only on a real pointer with
   motion allowed, and only while on-screen + tab visible (the old
   full-page carousel was killed for heating phones; this one is a small
   contained element, opacity-only, and pauses aggressively). Touch /
   reduced-motion / single cover -> one static cover. */
const heroCover = { urls: [], idx: 0, timer: null, io: null };

function heroCoverAllowed() {
    return heroCover.urls.length > 1
        && window.matchMedia('(hover: hover)').matches
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function stopHeroCover() {
    clearTimeout(heroCover.timer);
    heroCover.timer = null;
    if (heroCover.io) { heroCover.io.disconnect(); heroCover.io = null; }
}

function heroCoverTick(layers) {
    heroCover.timer = setTimeout(() => {
        const curI = layers[0].classList.contains('active') ? 0 : 1;
        const nxtI = curI ? 0 : 1;
        heroCover.idx = (heroCover.idx + 1) % heroCover.urls.length;
        const url = heroCover.urls[heroCover.idx];
        const pre = new Image();
        pre.onload = () => {
            layers[nxtI].style.backgroundImage = `url("${url}")`;
            layers[nxtI].classList.add('active');
            layers[curI].classList.remove('active');
        };
        pre.src = url;
        heroCoverTick(layers);
    }, 7000);
}

function heroOnScreen(el) {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
}

function armHeroCover(hero, layers) {
    if (heroCover.io) return;   // already armed
    heroCover.io = new IntersectionObserver(es => {
        const onScreen = es[es.length - 1].isIntersecting && !document.hidden;
        if (onScreen) { if (!heroCover.timer) heroCoverTick(layers); }
        else { clearTimeout(heroCover.timer); heroCover.timer = null; }
    }, { threshold: 0.1 });
    heroCover.io.observe(hero);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { clearTimeout(heroCover.timer); heroCover.timer = null; }
        else if (!heroCover.timer && heroOnScreen(hero)) heroCoverTick(layers);
    });
    // IO's first callback can miss a display:none -> block transition, so
    // start it here if the hero is already visible.
    if (!heroCover.timer && heroOnScreen(hero) && !document.hidden) heroCoverTick(layers);
}

function updateCollectionHeroV2() {
    const hero = document.getElementById('collection-hero-v2');
    if (!hero) return;
    const col = getOsuCollection();
    const seen = new Set();
    const sets = OSU_MODES.flatMap(m => col[m]).filter(s => !seen.has(s.beatmapset_id) && seen.add(s.beatmapset_id));
    const cats = typeof getOsuCategories === 'function' ? getOsuCategories().length : 0;
    const statEl = document.getElementById('collection-hero-v2-stat');
    if (statEl) statEl.textContent = sets.length ? t('hero_v2_stat', { n: sets.length.toLocaleString(), c: cats }) : '';

    const layers = hero.querySelectorAll('.hero-cover');
    if (!sets.length) {
        // Empty collection: the #collection-hero pitch box is the hero
        // instead (updateCollectionHeroVisibility shows it) — don't stack a
        // second one.
        hero.hidden = true;
        hero.classList.remove('has-cover');
        stopHeroCover();
        heroCover.urls = [];
        layers.forEach(l => { l.style.backgroundImage = ''; l.classList.remove('active'); });
        return;
    }
    hero.hidden = false;
    hero.classList.add('has-cover');

    if (heroCover.urls.length !== sets.length) {
        const ids = sets.map(s => s.beatmapset_id);
        for (let i = ids.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [ids[i], ids[j]] = [ids[j], ids[i]]; }
        heroCover.urls = ids.map(id => `https://assets.ppy.sh/beatmaps/${id}/covers/cover@2x.jpg`);
        heroCover.idx = 0;
        stopHeroCover();
        if (layers[0]) {
            layers[0].style.backgroundImage = `url("${heroCover.urls[0]}")`;
            layers[0].classList.add('active');
            if (layers[1]) layers[1].classList.remove('active');
        }
    }
    if (heroCoverAllowed()) armHeroCover(hero, layers);
}

/* ===== 筆記與評分 — a private 1-5 star rating and note per set =====
   Kept under its own key rather than on the set objects, so publishing a
   collection to 收藏廣場 never carries them. JSON export/import and the
   own-device share link do. Removing a set leaves its entry behind, so
   adding the song back brings the note back. */
const OSU_NOTES_KEY = 'osu_set_notes';
const OSU_NOTE_MAX = 500;
function getOsuSetNotes() {
    try {
        const v = JSON.parse(localStorage.getItem(OSU_NOTES_KEY));
        return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch { return {}; }
}
function saveOsuSetNotes(notes) {
    localStorage.setItem(OSU_NOTES_KEY, JSON.stringify(notes));
}
/* Normalises one entry (from storage, an import or the editor); null when
   there's nothing worth keeping. */
function cleanOsuNoteEntry(e) {
    if (!e || typeof e !== 'object') return null;
    const r = Math.round(Number(e.rating));
    const rating = r >= 1 && r <= 5 ? r : 0;
    const note = typeof e.note === 'string' ? e.note.trim().slice(0, OSU_NOTE_MAX) : '';
    if (!rating && !note) return null;
    return { rating, note, updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString() };
}
function sanitizeOsuNotes(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (const [id, e] of Object.entries(raw)) {
        if (!/^\d+$/.test(id)) continue;
        const clean = cleanOsuNoteEntry(e);
        if (clean) out[id] = clean;
    }
    return out;
}
/* Notes for the sets currently in the collection — what export/share carry. */
function osuNotesForCollection(col) {
    const ids = new Set(OSU_MODES.flatMap(m => (col[m] || []).map(s => String(s.beatmapset_id))));
    const notes = getOsuSetNotes();
    return Object.fromEntries(Object.entries(notes).filter(([id]) => ids.has(id)));
}

function osuStarsText(rating) {
    return '★'.repeat(rating) + '☆'.repeat(5 - rating);
}
/* Bottom-right pill on a card: ★n and/or a pencil when there's a note; the
   note itself is the tooltip. Opens the editor. */
function osuNoteBadgeHtml(setId, entry) {
    if (!entry) return '';
    const tip = [entry.rating ? osuStarsText(entry.rating) : '', entry.note].filter(Boolean).join('\n');
    return `<button class="osu-note-badge" onclick="openOsuNoteModal(${setId}, event)" data-tip="${escHtml(tip)}" aria-label="${escHtml(t('osu_note_btn_title'))}">${entry.rating ? `${icon('star', { filled: true })}<span>${entry.rating}</span>` : ''}${entry.note ? icon('pencil') : ''}</button>`;
}

let osuNoteEditingId = null;
let osuNoteDraftRating = 0;
function renderOsuNoteStars() {
    const wrap = document.getElementById('osu-note-stars');
    if (!wrap) return;
    wrap.setAttribute('aria-label', t('osu_note_rating_label'));
    wrap.innerHTML = [1, 2, 3, 4, 5].map(n => {
        const on = n <= osuNoteDraftRating;
        const label = t('osu_note_star_label', { n });
        return `<button type="button" class="osu-note-star${on ? ' on' : ''}" role="radio" aria-checked="${n === osuNoteDraftRating}" aria-label="${escHtml(label)}" title="${escHtml(label)}" onclick="setOsuNoteDraftRating(${n})">${icon('star', { filled: on })}</button>`;
    }).join('');
}
/* Clicking the current rating again clears it. */
function setOsuNoteDraftRating(n) {
    osuNoteDraftRating = osuNoteDraftRating === n ? 0 : n;
    renderOsuNoteStars();
}
function updateOsuNoteCount() {
    const ta = document.getElementById('osu-note-text');
    const el = document.getElementById('osu-note-count');
    if (ta && el) el.textContent = `${ta.value.length} / ${OSU_NOTE_MAX}`;
}
function openOsuNoteModal(setId, event) {
    if (event) event.stopPropagation();
    const col = getOsuCollection();
    const set = OSU_MODES.flatMap(m => col[m]).find(s => s.beatmapset_id === setId);
    const modal = document.getElementById('osu-note-modal');
    if (!set || !modal) return;
    const entry = getOsuSetNotes()[setId] || null;
    osuNoteEditingId = setId;
    osuNoteDraftRating = entry ? entry.rating : 0;
    document.getElementById('osu-note-song').textContent = `${set.artist} - ${set.title}`;
    const ta = document.getElementById('osu-note-text');
    ta.value = entry ? entry.note : '';
    renderOsuNoteStars();
    updateOsuNoteCount();
    modal.style.display = 'flex';
    ta.focus();
}
function closeOsuNoteModal() {
    const modal = document.getElementById('osu-note-modal');
    if (modal) modal.style.display = 'none';
    osuNoteEditingId = null;
}
/* Stores (or, for an empty entry, removes) the edited set's entry. */
async function writeOsuNote(entry) {
    const setId = osuNoteEditingId;
    if (setId == null || !await verifyOsuPassword()) return;
    const notes = getOsuSetNotes();
    const clean = cleanOsuNoteEntry(entry);
    if (clean) notes[setId] = clean;
    else delete notes[setId];
    saveOsuSetNotes(notes);
    closeOsuNoteModal();
    renderOsuCollection();
    showShareToast(t(clean ? 'osu_note_saved' : 'osu_note_cleared'));
}
function saveOsuNoteFromModal() {
    const note = document.getElementById('osu-note-text').value;
    return writeOsuNote({ rating: osuNoteDraftRating, note, updatedAt: new Date().toISOString() });
}
function clearOsuNoteFromModal() {
    return writeOsuNote(null);
}

/* 評分 filter: 'all' | '5' | '4' | '3' | '2' (at least n) | 'rated' |
   'unrated' | 'noted'. The select only shows once some set in view has an
   entry. */
let osuRatingFilter = 'all';
/* 下載狀態: once an osu!.db is known (uploaded, or read by the desktop app), which sets are on this computer.
   未下載 is the list of collection maps still to download. */
let osuDlFilter = 'all';
function switchOsuDlFilter(v) {
    osuDlFilter = v;
    osuPage = 0;
    renderOsuCollection();
}
function renderOsuDlFilterOptions(sets) {
    const sel = document.getElementById('osu-dl-filter');
    if (!sel) return;
    const known = typeof loadLocalDbIds === 'function' && loadLocalDbIds().size > 0;
    sel.style.display = known || osuDlFilter !== 'all' ? '' : 'none';
    if (!known) return;
    const have = sets.filter(s => isLocalDbMatched(s.beatmapset_id)).length;
    const opts = [['all', t('osu_dl_filter_all')], ['have', t('osu_dl_filter_have', { n: have })], ['missing', t('osu_dl_filter_missing', { n: sets.length - have })]];
    sel.innerHTML = opts.map(([v, label]) => `<option value="${v}">${escHtml(label)}</option>`).join('');
    sel.value = osuDlFilter;
}
function switchOsuRatingFilter(v) {
    osuRatingFilter = v;
    osuPage = 0;
    renderOsuCollection();
}
function renderOsuRatingFilterOptions(sets, notes) {
    const sel = document.getElementById('osu-rating-filter');
    if (!sel) return;
    const any = sets.some(s => notes[s.beatmapset_id]);
    sel.style.display = any || osuRatingFilter !== 'all' ? '' : 'none';
    const opts = [
        ['all', t('osu_rating_filter_all')],
        ['5', '★5'],
        ...[4, 3, 2].map(n => [String(n), t('osu_rating_filter_atleast', { n })]),
        ['rated', t('osu_rating_filter_rated')],
        ['unrated', t('osu_rating_filter_unrated')],
        ['noted', t('osu_rating_filter_noted')],
    ];
    sel.innerHTML = opts.map(([v, label]) => `<option value="${v}">${escHtml(label)}</option>`).join('');
    sel.value = osuRatingFilter;
}
function osuRatingFilterMatch(entry) {
    const rating = entry ? entry.rating : 0;
    switch (osuRatingFilter) {
        case 'all': return true;
        case 'rated': return rating > 0;
        case 'unrated': return rating === 0;
        case 'noted': return !!(entry && entry.note);
        default: return rating >= Number(osuRatingFilter);
    }
}

/* One cover-wall tile: osu!'s square list@2x cover; title/artist and the
   preview button show on hover (always on touch screens, see css). The
   card view's other actions stay in the card view. */
function osuWallTileHtml(set, isFav, hardestDiff, noteEntry) {
    const id = set.beatmapset_id;
    const label = `${set.artist} - ${set.title}`;
    return `
        <div class="osu-wall-tile" data-set-id="${id}" onclick="window.open('https://osu.ppy.sh/beatmapsets/${id}','_blank')" title="${escHtml(label)}">
            <img class="osu-wall-tile-cover" src="https://assets.ppy.sh/beatmaps/${id}/covers/list@2x.jpg" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">
            ${isFav ? `<span class="osu-wall-tile-fav" aria-hidden="true">${icon('heart', { filled: true })}</span>` : ''}
            ${noteEntry && noteEntry.rating ? `<span class="osu-wall-tile-rating">${icon('star', { filled: true })}${noteEntry.rating}</span>` : ''}
            <button class="osu-play-btn" onclick="playOsuPreview(${id}, event)" title="${t('mappools_preview')}" aria-label="${t('mappools_preview')}"${osuPreviewBeatStyle(hardestDiff.bpm)}>${playBtnIcon()}</button>
            <div class="osu-wall-tile-info">
                <div class="osu-wall-tile-title">${escHtml(set.title)}</div>
                <div class="osu-wall-tile-artist">${escHtml(set.artist)}</div>
            </div>
        </div>`;
}

/* First visit (whole collection empty): the page hides the tools that need
   songs (css: .collection-is-empty [data-needs-sets]) and the 熱門新曲 row is
   moved into the empty grid as the place to pick a first song. It always
   goes back to its own spot first, since the grid's innerHTML is replaced
   on every render and would take the row with it. */
let trendingHome = null;
function placeTrendingRow(slot) {
    const row = document.getElementById('trending-row');
    if (!row) return;
    if (!trendingHome) trendingHome = { parent: row.parentElement, next: row.nextElementSibling };
    if (slot) slot.appendChild(row);
    else if (row.parentElement !== trendingHome.parent) trendingHome.parent.insertBefore(row, trendingHome.next);
}

function renderOsuCollection() {
    const container = document.getElementById('osu-collection');
    const paginationEl = document.getElementById('osu-pagination');
    if (!container || !paginationEl) return;
    placeTrendingRow(null);
    const collectionEmpty = OSU_MODES.every(m => (getOsuCollection()[m] || []).length === 0);
    document.getElementById('page-collection')?.classList.toggle('collection-is-empty', collectionEmpty);
    const viewSel = document.getElementById('osu-view-select');
    if (viewSel) viewSel.value = osuViewMode;
    const groupSel = document.getElementById('osu-group-select');
    if (groupSel) groupSel.value = osuGroupMode;
    updateCollectionHeroVisibility();
    updateCollectionHeroV2();
    renderOsuStats();
    renderFeaturedBeatmap();
    renderOsuCategoryTabsRow();
    const col = getOsuCollection();
    let sets;

    if (osuCurrentTab === 'all') {
        // Every set across all four mode arrays, deduped — one flat list so
        // you don't have to click through Standard/Taiko/Catch/Mania to see
        // the whole collection. Difficulties aren't filtered by mode here.
        const seen = new Set();
        sets = OSU_MODES.flatMap(m => col[m].map(s => ({ ...s, __mode: m })))
            .filter(s => !seen.has(s.beatmapset_id) && seen.add(s.beatmapset_id));
    } else if (!OSU_MODES.includes(osuCurrentTab)) {
        const memberIds = osuCurrentTab === 'favorites' ? getOsuFavorites() : getCategoryMemberIds(osuCurrentTab);
        const allSets = OSU_MODES.flatMap(m => col[m].map(s => ({ ...s, __mode: m })));
        const seen = new Set();
        sets = allSets.filter(s => {
            if (memberIds.includes(s.beatmapset_id) && !seen.has(s.beatmapset_id)) {
                seen.add(s.beatmapset_id);
                return true;
            }
            return false;
        });
    }
    if (!OSU_MODES.includes(osuCurrentTab)) {
        // Each mode array is newest-first on its own, but flattening them puts
        // every Standard set ahead of every Taiko one, so a new Taiko map landed
        // far down 全部歌曲. Order by addedAt across modes instead (sets saved
        // before addedAt existed keep their order, after the dated ones).
        sets = sets.map((s, i) => [s, i])
            .sort((a, b) => (b[0].addedAt || '').localeCompare(a[0].addedAt || '') || a[1] - b[1])
            .map(p => p[0]);
    } else {
        // A set is stored under exactly one mode array (whichever the API
        // reported for its first difficulty at add-time), but a crossover
        // set can still have individual difficulties in *other* modes — so
        // a mode tab must search every array for sets with a matching diff,
        // not just the array the set happens to be filed under. The current
        // tab's own array goes first so its natural newest-added-first order
        // (unshift on add) isn't pushed down by other arrays' entries ahead
        // of it — those only matter here as a fallback for crossover sets.
        const seen = new Set();
        const orderedModes = [osuCurrentTab, ...OSU_MODES.filter(m => m !== osuCurrentTab)];
        const allSets = orderedModes.flatMap(m => col[m].map(s => ({ ...s, __homeMode: m })));
        sets = allSets.filter(s => {
            if (seen.has(s.beatmapset_id)) return false;
            const hasTabMode = s.beatmaps.some(b => (OSU_MODE_NAMES[b.mode_int] || s.__homeMode) === osuCurrentTab);
            if (!hasTabMode) return false;
            seen.add(s.beatmapset_id);
            return true;
        }).map(s => ({ ...s, __mode: osuCurrentTab }));
    }

    const notes = getOsuSetNotes();
    if (osuSearchQuery) {
        // Capital I and small l look the same in most fonts ("XIchedelic" read
        // as "Xlchedelic"), so they count as one letter. Romanized / unicode
        // titles and the source are searched too.
        const fold = v => String(v || '').toLowerCase().replace(/l/g, 'i');
        const q = fold(osuSearchQuery);
        sets = sets.filter(s =>
            [s.title, s.artist, s.creator, s.title_unicode, s.artist_unicode, s.source]
                .some(v => v && fold(v).includes(q)) ||
            (notes[s.beatmapset_id] && fold(notes[s.beatmapset_id].note).includes(q))
        );
    }

    // Filter dropdowns track whatever's actually in this tab's sets; build
    // all three from the same snapshot before any of them narrows `sets`, so
    // each dropdown still lists every option regardless of the others.
    renderOsuModeFilterOptions(sets);
    if (osuModeFilter !== 'all' && !OSU_MODES.includes(osuCurrentTab)) {
        sets = sets.filter(s => osuSetHasMode(s, osuModeFilter));
    }
    renderOsuLangFilterOptions(sets);
    renderOsuGenreFilterOptions(sets);
    renderOsuSourceFilterOptions(sets);
    renderOsuArtistFilterOptions(sets);
    renderOsuRatingFilterOptions(sets, notes);
    renderOsuDlFilterOptions(sets);
    // the chips beside 篩選 use these options' text (now in the current language)
    if (typeof updateCollectionFilterCount === 'function') updateCollectionFilterCount();
    if (osuLangFilter === 'unknown') {
        sets = sets.filter(s => !s.language);
    } else if (osuLangFilter !== 'all') {
        sets = sets.filter(s => s.language && String(s.language.id) === osuLangFilter);
    }
    if (osuGenreFilter === 'unknown') {
        sets = sets.filter(s => !s.genre);
    } else if (osuGenreFilter !== 'all') {
        sets = sets.filter(s => s.genre && String(s.genre.id) === osuGenreFilter);
    }
    if (osuSourceFilter === 'none') {
        sets = sets.filter(s => !(s.source || '').trim());
    } else if (osuSourceFilter !== 'all') {
        sets = sets.filter(s => (s.source || '').trim() === osuSourceFilter);
    }
    if (osuArtistFilter !== 'all') {
        sets = sets.filter(s => artistKeys(s.artist).includes(osuArtistFilter));
    }
    if (osuRatingFilter !== 'all') {
        sets = sets.filter(s => osuRatingFilterMatch(notes[s.beatmapset_id]));
    }
    if (osuDlFilter !== 'all' && typeof isLocalDbMatched === 'function' && loadLocalDbIds().size > 0) {
        sets = sets.filter(s => isLocalDbMatched(s.beatmapset_id) === (osuDlFilter === 'have'));
    }

    sets = sortOsuSets(sets);
    if (osuGroupMode === 'artist') sets = groupOsuSetsByArtist(sets);
    osuCurrentViewSets = sets;
    updateOsuBatchMissingButton();

    if (collectionEmpty) {
        container.innerHTML = `
            <div class="osu-empty osu-start">
                <div class="osu-start-title">${escHtml(t('start_title'))}</div>
                <p class="osu-start-desc">${escHtml(t('start_desc'))}</p>
                <div class="osu-start-slot"></div>
                <p class="osu-empty-sub">${escHtml(t('start_paste_hint'))}</p>
                <p class="osu-empty-sub">${escHtml(t('osu_empty_banner_hint'))}</p>
            </div>`;
        setOsuPagination('', 0);
        placeTrendingRow(container.querySelector('.osu-start-slot'));
        if (typeof loadTrendingSongs === 'function') loadTrendingSongs();
        return;
    }

    if (sets.length === 0) {
        const msg = osuSearchQuery
            ? t('osu_search_empty')
            : osuCurrentTab === 'favorites'
                ? `${t('osu_empty_fav')}<br><span>${t('osu_empty_fav_hint')}</span>`
                : (osuCurrentTab !== 'all' && !OSU_MODES.includes(osuCurrentTab))
                    ? t('osu_empty_category')
                    : `${t('osu_empty_collection')}<br><span>${t('osu_empty_hint')}</span><br><span class="osu-empty-sub">${t('osu_empty_banner_hint')}</span>`;
        container.innerHTML = smartCategoryBannerHtml() + `<div class="osu-empty">${msg}</div>`;
        setOsuPagination('', 0);
        return;
    }

    // Set the view class first: osuPageSize() counts the grid's columns, and
    // the wall's narrow columns must not be counted as card columns.
    const wall = osuViewMode === 'wall';
    container.classList.toggle('osu-collection--wall', wall);
    const pageSize = osuPageSize();
    const totalPages = Math.ceil(sets.length / pageSize);
    if (osuPage >= totalPages) osuPage = totalPages - 1;
    if (osuPage < 0) osuPage = 0;
    const pageSets = sets.slice(osuPage * pageSize, (osuPage + 1) * pageSize);

    // Repopulated on every render so "checkCollectionPlayedStatus()" (the
    // 已遊玩 button) always checks exactly the sets currently on screen —
    // representative of each set by its hardest visible difficulty, so the
    // check stays bounded to one API call per card instead of one per
    // difficulty (a set can have a dozen).
    osuPageCheckTargets = [];

    container.innerHTML = pageSets.map((set, i) => {
        // Group header before the first set of each artist (repeated at the
        // top of a page that continues a group).
        const header = osuGroupMode === 'artist' && (i === 0 || pageSets[i - 1].__groupKey !== set.__groupKey)
            ? `<div class="osu-group-header"><span class="osu-group-header-name">${escHtml(set.__groupLabel)}</span><span class="osu-group-header-count">${set.__groupSize}</span></div>`
            : '';
        const coverUrl = `https://assets.ppy.sh/beatmaps/${set.beatmapset_id}/covers/card.jpg`;
        const isFav = isOsuFavorited(set.beatmapset_id);
        const isLocalDl = typeof isLocalDbMatched === 'function' && isLocalDbMatched(set.beatmapset_id);
        // A beatmapset can mix rulesets (e.g. a taiko+mania crossover set) —
        // each difficulty may belong to a different mode than the set's own
        // collection category, so prefer each beatmap's own mode_int (added
        // via refresh) over set.__mode, falling back for un-refreshed data.
        const diffMode = (b) => OSU_MODE_NAMES[b.mode_int] || set.__mode;
        // On a mode tab (Standard/Taiko/Catch/Mania), only show this set's
        // difficulties that actually belong to that mode — a crossover set
        // shows its mania diffs under Mania and its taiko diffs under Taiko,
        // not all of them mixed together everywhere it's listed.
        const tabBeatmaps = OSU_MODES.includes(osuCurrentTab) ? set.beatmaps.filter(b => diffMode(b) === osuCurrentTab) : set.beatmaps;
        const diffBeatmaps = tabBeatmaps.length > 0 ? tabBeatmaps : set.beatmaps;
        const starsMin = Math.min(...diffBeatmaps.map(b => b.difficulty_rating));
        const starsMax = Math.max(...diffBeatmaps.map(b => b.difficulty_rating));
        const hardestDiff = diffBeatmaps.find(b => b.difficulty_rating === starsMax) || diffBeatmaps[diffBeatmaps.length - 1];
        const diffUrl = (beatmapId, mode) => `https://osu.ppy.sh/beatmapsets/${set.beatmapset_id}#${OSU_API_MODE[mode] || 'osu'}/${beatmapId}`;
        // Mania beatmapsets often mix key counts (4K/7K/etc, from CS) across
        // difficulties of the same set — surface that in the hover label.
        const diffLabel = (b) => (diffMode(b) === 'mania' && b.key_count) ? `${b.version} [${Math.round(b.key_count)}K]` : b.version;
        const diffIconsRow = `<div class="osu-card-diff-row">${diffBeatmaps.map(b => modeDiffIcon(diffMode(b), b.difficulty_rating, diffLabel(b), diffUrl(b.beatmap_id, diffMode(b)))).join('')}</div>`;
        osuPageCheckTargets.push({ setId: set.beatmapset_id, beatmapId: hardestDiff.beatmap_id, mode: OSU_MODES.indexOf(diffMode(hardestDiff)) });
        // Language badge (API v2, via backfill / add / refresh). A set that
        // hasn't been backfilled yet shows 🌐 未標記 until it fills in.
        const langLabel = osuLangName(set) || t('lang_unknown');
        const langBadge = `<span class="osu-lang-badge" data-tip="${escHtml(langLabel)}">${osuLangFlagHtml(set.language ? set.language.id : 1, 'osu-lang-flag')}${escHtml(langLabel)}</span>`;
        const noteEntry = notes[set.beatmapset_id] || null;
        if (wall) return header + osuWallTileHtml(set, isFav, hardestDiff, noteEntry);
        return header + `
        <div class="osu-card" data-set-id="${set.beatmapset_id}" onclick="openBeatmapDrawer(${Number(set.beatmapset_id)})">
            <div class="osu-card-bg" style="background-image:url('${coverUrl}')"></div>
            <div class="osu-card-overlay"></div>
            <button class="osu-play-btn" onclick="playOsuPreview(${set.beatmapset_id}, event)" title="${t('mappools_preview')}" aria-label="${t('mappools_preview')}"${osuPreviewBeatStyle(hardestDiff.bpm)}>${playBtnIcon()}</button>
            <div class="osu-card-actions">
                <button class="osu-fav-btn ${isFav ? 'active' : ''}" onclick="toggleOsuFavorite(${set.beatmapset_id}, event)" title="${isFav ? t('osu_unfav_btn_title') : t('osu_fav_btn_title')}" aria-label="${isFav ? t('osu_unfav_btn_title') : t('osu_fav_btn_title')}">${icon('heart', { filled: isFav })}</button>
                <button class="osu-category-btn" onclick="toggleCategoryPicker(${set.beatmapset_id}, event)" title="${t('osu_category_btn_title')}" aria-label="${t('osu_category_btn_title')}">${icon('tag')}</button>
                <button class="osu-note-btn${noteEntry ? ' active' : ''}" onclick="openOsuNoteModal(${set.beatmapset_id}, event)" title="${t('osu_note_btn_title')}" aria-label="${t('osu_note_btn_title')}">${icon('star', { filled: !!(noteEntry && noteEntry.rating) })}</button>
                <button class="osu-ppcalc-btn" onclick="openPpCalcModal(${set.beatmapset_id}, event)" title="${t('pp_calc_btn_title')}" aria-label="${t('pp_calc_btn_title')}">${icon('barChart3')}</button>
                <span class="osu-card-actions-sep" aria-hidden="true"></span>
                <button class="osu-copy-btn" onclick="copyBeatmapId(${set.beatmapset_id}, event)" title="${t('mappools_copy_id')}" aria-label="${t('mappools_copy_id')}">${icon('copy')}</button>
                <button class="osu-mp-btn" onclick="copyMpMap(${set.beatmapset_id}, event)" title="${t('mplist_mp_hint')}" aria-label="${t('mplist_mp_hint')}">${icon('swords')}</button>
                <button class="osu-download-btn ${isLocalDl ? 'db-matched' : ''}" onclick="downloadBeatmapset(${set.beatmapset_id}, event)" title="${isLocalDl ? t('local_db_matched_title') : t('osu_download_btn_title')}" aria-label="${isLocalDl ? t('local_db_matched_title') : t('osu_download_btn_title')}">${icon('download')}</button>
                <span class="osu-card-actions-sep" aria-hidden="true"></span>
                <button class="osu-delete-btn" onclick="event.stopPropagation();removeOsuSet(${set.beatmapset_id})" title="${t('osu_delete_btn_title')}" aria-label="${t('osu_delete_btn_title')}">${icon('x')}</button>
            </div>
            <div class="osu-card-lang-corner">${osuNoteBadgeHtml(set.beatmapset_id, noteEntry)}${langBadge}</div>
            <div class="osu-card-mode-badge"><span class="mode-diff-icon" title="${escHtml((starsMin === starsMax ? `${starsMax.toFixed(2)} ⭐` : `${starsMin.toFixed(2)}~${starsMax.toFixed(2)} ⭐`) + (diffMode(hardestDiff) === 'mania' && hardestDiff.key_count ? ` [${Math.round(hardestDiff.key_count)}K]` : ''))}" onclick="event.stopPropagation();window.open('${diffUrl(hardestDiff.beatmap_id, diffMode(hardestDiff))}','_blank')" style="cursor:pointer">${modeIconSvg(diffMode(hardestDiff), starRatingColor(starsMax))}</span></div>
            <div class="osu-play-status" id="play-status-${set.beatmapset_id}" style="display:none;"></div>
            <div class="osu-card-info">
                <div class="osu-card-title">${escHtml(set.title)}</div>
                ${diffIconsRow}
                <div class="osu-card-artist">${escHtml(set.artist)}</div>
                <div class="osu-card-mapper">${t('mapped_by', { n: escHtml(set.creator) })}</div>
            </div>
        </div>`;
    }).join('');

    const smartBanner = smartCategoryBannerHtml();
    if (smartBanner) container.insertAdjacentHTML('afterbegin', smartBanner);

    if (totalPages <= 1) {
        setOsuPagination('', sets.length);
    } else {
        let pages = '';
        pages += `<button class="osu-page-btn" onclick="osuPage=0;renderOsuCollection()" ${osuPage===0?'disabled':''}>«</button>`;
        pages += `<button class="osu-page-btn" onclick="osuPage=Math.max(0,osuPage-1);renderOsuCollection()" ${osuPage===0?'disabled':''}>‹</button>`;
        pages += buildPaginationPageButtons(osuPage, totalPages, (i) => `osuPage=${i};renderOsuCollection()`);
        pages += `<button class="osu-page-btn" onclick="osuPage=Math.min(${totalPages-1},osuPage+1);renderOsuCollection()" ${osuPage>=totalPages-1?'disabled':''}>›</button>`;
        pages += `<button class="osu-page-btn" onclick="osuPage=${totalPages-1};renderOsuCollection()" ${osuPage>=totalPages-1?'disabled':''}>»</button>`;
        setOsuPagination(pages, sets.length);
    }
}

/* The pager is drawn twice, above and below the grid (layout A), and the
   list head shows how many sets the current tab/filters match. */
function setOsuPagination(html, count) {
    const bottom = document.getElementById('osu-pagination');
    const top = document.getElementById('osu-pagination-top');
    if (bottom) bottom.innerHTML = html;
    if (top) top.innerHTML = html;
    const countEl = document.getElementById('osu-list-count');
    if (countEl) countEl.textContent = count ? t('list_count', { n: count.toLocaleString() }) : '';
}

/* 工具 menu (a <details> in the collection panel): close it on a click
   outside, on Escape, or once one of its tools has been picked. */
document.addEventListener('click', (e) => {
    document.querySelectorAll('details.collection-tools[open]').forEach((d) => {
        if (!d.contains(e.target) || e.target.closest('.collection-tools-menu button')) d.open = false;
    });
});
document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('details.collection-tools[open]').forEach((d) => {
        d.open = false;
        d.querySelector('summary')?.focus();
    });
});

/* ===== 收藏 vs 已遊玩比對 — cross-references the current page's collected
   sets against the logged-in osu! account's actual scores, via get_scores'
   own `u` filter (added as netlify/functions/osu.js's `scoreBeatmap`
   branch). Bounded to one score lookup per *set* (its hardest visible
   difficulty, from osuPageCheckTargets — see renderOsuCollection()) rather
   than per difficulty, and only for the visible page, rather than the
   whole collection, so a click here stays a handful of parallel requests
   instead of potentially hundreds. ===== */
async function checkCollectionPlayedStatus() {
    const user = getLoggedInOsuUser();
    const btn = document.getElementById('osu-check-played-btn');
    if (!user || osuPageCheckTargets.length === 0) return;

    if (btn) { btn.disabled = true; btn.classList.add('checking'); }
    try {
        await Promise.all(osuPageCheckTargets.map(async ({ setId, beatmapId, mode }) => {
            const el = document.getElementById(`play-status-${setId}`);
            if (!el || mode < 0) return;
            try {
                const scores = await osuFetch(`scoreBeatmap=${beatmapId}&scoreUser=${user.id}&m=${mode}`);
                const score = Array.isArray(scores) ? scores[0] : null;
                if (!score) {
                    el.className = 'osu-play-status unplayed';
                    el.title = t('play_status_unplayed_title');
                    el.textContent = '–';
                } else {
                    const rankClass = OSU_RANK_CLASS[score.rank] || 'f';
                    const isFc = (parseInt(score.countmiss) || 0) === 0;
                    el.className = `osu-play-status rank-${rankClass}`;
                    el.title = t(isFc ? 'play_status_fc_title' : 'play_status_played_title', { rank: score.rank || '?' });
                    el.textContent = score.rank || '?';
                }
                el.style.display = 'flex';
                // Reserves room in .osu-card-info's left padding so the badge
                // doesn't sit on top of the title/artist text below it — only
                // applied once a card is actually checked, so cards nobody's
                // checked yet keep their original (un-padded) layout.
                el.closest('.osu-card')?.classList.add('has-play-status');
            } catch (e) {
                console.error('Played-status check failed for beatmap', beatmapId, e);
            }
        }));
    } finally {
        if (btn) { btn.disabled = false; btn.classList.remove('checking'); }
    }
}

const COUNTRY_NAMES = {
    TW: 'Taiwan', JP: 'Japan', KR: 'South Korea', US: 'United States',
    CN: 'China', HK: 'Hong Kong', RU: 'Russia', FR: 'France',
    DE: 'Germany', GB: 'United Kingdom', BR: 'Brazil', PH: 'Philippines',
    ID: 'Indonesia', TH: 'Thailand', PL: 'Poland', AU: 'Australia',
    CA: 'Canada', MX: 'Mexico', AR: 'Argentina', CL: 'Chile',
};

function calcOsuAccuracy(r, mode) {
    // the score's own accuracy when osu! gives it (API v2, netlify/functions/osu.js): right for lazer scores too
    if (typeof r.accuracy === 'number' && r.accuracy >= 0 && r.accuracy <= 1) return (r.accuracy * 100).toFixed(2);
    const c300 = parseInt(r.count300) || 0;
    const c100 = parseInt(r.count100) || 0;
    const c50 = parseInt(r.count50) || 0;
    const cmiss = parseInt(r.countmiss) || 0;
    const cgeki = parseInt(r.countgeki) || 0;
    const ckatu = parseInt(r.countkatu) || 0;
    let acc = 0;
    if (mode === 1) {
        const total = c300 + c100 + cmiss;
        acc = total > 0 ? (c300 + c100 * 0.5) / total : 0;
    } else if (mode === 2) {
        const total = c300 + c100 + c50 + cmiss + ckatu;
        acc = total > 0 ? (c300 + c100 + c50) / total : 0;
    } else if (mode === 3) {
        const total = cgeki + c300 + ckatu + c100 + c50 + cmiss;
        // with ScoreV2 a MAX counts 305 out of 305 (osu! wiki, Accuracy)
        const top = (parseInt(r.enabled_mods ?? r.mods) || 0) & (1 << 29) ? 305 : 300;
        acc = total > 0 ? (cgeki * top + c300 * 300 + ckatu * 200 + c100 * 100 + c50 * 50) / (total * top) : 0;
    } else {
        const total = c300 + c100 + c50 + cmiss;
        acc = total > 0 ? (c300 * 300 + c100 * 100 + c50 * 50) / (total * 300) : 0;
    }
    return (acc * 100).toFixed(2);
}

const OSU_RANK_CLASS = { XH: 'ss', X: 'ss', SH: 's', S: 's', A: 'a', B: 'b', C: 'c', D: 'd', F: 'f' };
/* A play's grade as osu!stable's own rank letter (ppy/osu-resources, CC BY-NC, credited on 資源; small copies in
   assets/osu-resources/ranks), owner 2026-12-11: instead of a letter on a coloured square. F has no picture in
   stable, so it keeps the letter. */
const OSU_RANK_ICON = new Set(['XH', 'X', 'SH', 'S', 'A', 'B', 'C', 'D']);
function osuRankIcon(rank, rankClass) {
    if (OSU_RANK_ICON.has(rank)) return `<span class="osu-recent-rank is-icon" title="${rank === 'X' ? 'SS' : rank === 'XH' ? 'SS (Silver)' : rank === 'SH' ? 'S (Silver)' : rank}"><img src="assets/osu-resources/ranks/${rank}.png" alt="${rank}" width="22" height="26"></span>`;
    return `<span class="osu-recent-rank rank-${rankClass}">${escHtml(rank || '—')}</span>`;
}

function decodeOsuMods(bitmask) {
    bitmask = parseInt(bitmask) || 0;
    if (!bitmask) return [];
    const hasNC = !!(bitmask & 512);
    const hasPF = !!(bitmask & 16384);
    const table = [
        [1, 'NF'], [2, 'EZ'], [8, 'HD'], [16, 'HR'],
        [32, hasPF ? null : 'SD'], [64, hasNC ? null : 'DT'],
        [128, 'RX'], [256, 'HT'], [512, 'NC'], [1024, 'FL'],
        [4096, 'SO'], [8192, 'AP'], [16384, 'PF']
    ];
    return table.filter(([bit, name]) => name && (bitmask & bit)).map(([, name]) => name);
}

/* Handles both "最近遊玩" (get_user_recent) and "最佳成績" (get_user_best) —
   same response shape from the v1 API (score objects keyed by beatmap_id),
   the only real difference is which endpoint/limit to use and that best-play
   entries carry a `pp` field worth showing. See switchVisitorPlaysType(). */
/* Shimmering stand-ins for .osu-recent-item rows, shown in the list
   container while its fetch is in flight (see renderOsuPlaysList below). */
function playsListSkeletonHTML(count) {
    return Array.from({ length: count }, () => '<div class="osu-recent-item skeleton" aria-hidden="true"></div>').join('');
}

/* One .osu-recent-item card's markup — pulled out of renderOsuPlaysList so
   the two-player Top Play comparison (loadPpCompareTopPlays below) can
   build the exact same card for each side without duplicating this. */
/* A score row's background: the sharp 2x cover in the shape it is shown
   at. Cards (4:1.4) use card@2x (800x280, same shape); the PP 查詢
   dashboard's wide, short rows use slimcover@2x (1920x360). CSS picks the
   variable, so the browser only downloads the one on screen. */
function osuPlayCoverStyle(bm) {
    if (!bm || !bm.beatmapset_id) return '';
    const base = `https://assets.ppy.sh/beatmaps/${encodeURIComponent(bm.beatmapset_id)}/covers`;
    return `--cover-card:url('${base}/card@2x.jpg');--cover-slim:url('${base}/slimcover@2x.jpg')`;
}

function osuPlayItemHtml(r, mode, bm, type) {
    const title = bm ? `${bm.title} [${bm.version}]` : `Beatmap #${r.beatmap_id}`;
    const acc = calcOsuAccuracy(r, mode);
    const rankClass = OSU_RANK_CLASS[r.rank] || 'f';
    const mods = decodeOsuMods(r.enabled_mods);
    const modsStr = mods.length > 0 ? ' · ' + mods.join(',') : '';
    const d = new Date(String(r.date).replace(' ', 'T') + 'Z');
    const dateStr = isNaN(d) ? '' : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const ppStr = type === 'best' && r.pp != null ? `${Math.round(parseFloat(r.pp)).toLocaleString()}pp · ` : '';
    // rosu-pp-js (the FC-simulation backend) doesn't factor NF/SO
    // into difficulty/pp at all, so they're dropped from the mods
    // string sent to it.
    const fcMods = mods.filter(m => m !== 'NF' && m !== 'SO').join('');
    return `<a class="osu-recent-item" href="https://osu.ppy.sh/b/${r.beatmap_id}" target="_blank" rel="noopener noreferrer">
        <div class="osu-recent-bg" style="${osuPlayCoverStyle(bm)}"></div>
        <div class="osu-recent-overlay"></div>
        ${osuRankIcon(r.rank, rankClass)}
        <div class="osu-recent-info">
            <div class="osu-recent-song">${escHtml(title)}</div>
            <div class="osu-recent-meta">${ppStr}${acc}% · ${r.maxcombo}x${modsStr} · ${dateStr}</div>
            <button class="fc-sim-btn" onclick="toggleFcSim(event, ${r.beatmap_id}, '${fcMods}')" title="${escHtml(t('fc_sim_btn_title'))}">${icon('trendingUp')}<span>${t('fc_sim_btn')}</span></button>
        </div>
    </a>`;
}

/* Shared by renderOsuPlaysList (single-player recent/best list) and
   loadPpCompareTopPlays (two-player Top10 comparison, see comparePlayers
   below): fetch `best`/`recent` scores for one user+mode, batch-fetch the
   beatmap details each score references, and return the rendered card
   list HTML — '' on no scores or any failure, never throws, so a caller
   comparing two players never has one side's failure take down the other. */
async function fetchOsuPlaysHtml(userId, mode, type, limit) {
    try {
        const query = type === 'best' ? `best=${userId}&limit=${limit}&m=${mode}` : `recent=${userId}&limit=${limit}&m=${mode}`;
        const plays = await osuFetch(query);
        if (!plays || plays.length === 0) return '';
        const beatmapIds = [...new Set(plays.map(r => r.beatmap_id))];
        const beatmapResults = await Promise.all(beatmapIds.map(id => osuFetch(`b=${id}`).catch(() => null)));
        const beatmapMap = {};
        beatmapIds.forEach((id, i) => {
            const bm = beatmapResults[i] && beatmapResults[i][0];
            if (bm) beatmapMap[id] = bm;
        });
        return plays.map(r => osuPlayItemHtml(r, mode, beatmapMap[r.beatmap_id], type)).join('');
    } catch (e) {
        console.error('Plays list fetch failed:', e);
        return null; // failed, unlike '' (no plays)
    }
}

// a failed load, with a button that runs it again
function loadFailRetryHtml(onclick) {
    return `<p class="osu-empty load-fail">${escHtml(t('load_fail_osu'))} <button type="button" class="load-retry-btn" onclick="${onclick}">${escHtml(t('retry_btn'))}</button></p>`;
}

const playsListReq = {};
async function renderOsuPlaysList(userId, mode, type, listId, wrapId) {
    const container = document.getElementById(listId);
    const wrap = document.getElementById(wrapId);
    if (!container || !wrap) return;
    // switching modes quickly: only the last request may fill the list
    const req = (playsListReq[listId] || 0) + 1;
    playsListReq[listId] = req;
    container.innerHTML = playsListSkeletonHTML(type === 'best' ? 5 : 3);
    wrap.style.display = 'block';
    const html = await fetchOsuPlaysHtml(userId, mode, type, type === 'best' ? 10 : 5);
    if (playsListReq[listId] !== req) return;
    if (html === null) {
        const args = [userId, mode, type, listId, wrapId].map((x) => JSON.stringify(x).replace(/"/g, '&quot;')).join(',');
        container.innerHTML = loadFailRetryHtml(`renderOsuPlaysList(${args})`);
        wrap.style.display = 'block';
        return;
    }
    // An empty recent/best list (e.g. no plays in the last 24h) used to hide
    // this whole wrap — which also contains the goal/medals/grade-history
    // tabs, making them unreachable whenever the *default* recent tab
    // happened to be empty. Show an empty state inside the list instead so
    // the tab bar and the other tabs stay reachable.
    container.innerHTML = html || `<p class="osu-empty">${t(type === 'best' ? 'osu_plays_empty_best' : 'osu_plays_empty_recent')}</p>`;
    wrap.style.display = 'block';
}

/* ===== "PP if FC" simulator — a single document.body-level popover (same
   lazy-singleton pattern as #osu-category-picker above: .osu-recent-item
   has overflow:hidden for its aspect-ratio background image, which would
   clip an inline result panel, and the list's innerHTML gets replaced
   wholesale on every re-render). Lazy-loaded per click rather than for
   every row up front, since each calculation downloads the raw .osu file
   server-side; results are cached in memory per beatmap+mods pair since
   the same map can appear more than once across the recent/best lists. ===== */
function ensureFcSimPopoverEl() {
    let el = document.getElementById('fc-sim-popover');
    if (!el) {
        el = document.createElement('div');
        el.id = 'fc-sim-popover';
        el.className = 'fc-sim-popover';
        document.body.appendChild(el);
    }
    return el;
}

let fcSimPopoverKey = null;
const fcSimCache = {};

async function toggleFcSim(event, beatmapId, mods) {
    // The row itself is an <a> to the beatmap page — without these, this
    // click would both open the popover AND navigate away.
    event.preventDefault();
    event.stopPropagation();
    const key = `${beatmapId}:${mods}`;
    const el = ensureFcSimPopoverEl();
    if (fcSimPopoverKey === key && el.classList.contains('open')) {
        closeFcSimPopover();
        return;
    }
    fcSimPopoverKey = key;
    const r = event.currentTarget.getBoundingClientRect();
    el.style.top = `${r.bottom + 6}px`;
    el.style.left = `${Math.min(r.left, window.innerWidth - 200)}px`;
    el.classList.add('open');
    document.addEventListener('click', onFcSimPopoverOutsideClick);
    document.addEventListener('keydown', onFcSimPopoverEscape);

    if (fcSimCache[key]) { el.innerHTML = fcSimCache[key]; return; }
    el.innerHTML = `<div class="fc-sim-loading">${t('fc_sim_loading')}</div>`;
    try {
        const res = await fetch(`/.netlify/functions/osu-pp?id=${beatmapId}&mods=${encodeURIComponent(mods)}`);
        const data = await res.json();
        if (!res.ok || data.error || !data.pp) throw new Error(data.error || 'bad response');
        const html = `<div class="fc-sim-title">${t('fc_sim_popover_title')}</div>` + Object.entries(data.pp)
            .sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]))
            .map(([acc, pp]) => `<div class="fc-sim-row"><span>${parseFloat(acc)}%</span><b>${Math.round(pp).toLocaleString()}pp</b></div>`)
            .join('');
        fcSimCache[key] = html;
        if (fcSimPopoverKey === key) el.innerHTML = html;
    } catch (e) {
        console.error('FC simulation failed:', e);
        if (fcSimPopoverKey === key) el.innerHTML = `<div class="fc-sim-error">${t('fc_sim_error')}</div>`;
    }
}
function closeFcSimPopover() {
    const el = document.getElementById('fc-sim-popover');
    if (el) el.classList.remove('open');
    fcSimPopoverKey = null;
    document.removeEventListener('click', onFcSimPopoverOutsideClick);
    document.removeEventListener('keydown', onFcSimPopoverEscape);
}
function onFcSimPopoverOutsideClick(e) {
    if (!e.target.closest('#fc-sim-popover') && !e.target.closest('.fc-sim-btn')) closeFcSimPopover();
}
function onFcSimPopoverEscape(e) {
    if (e.key === 'Escape') closeFcSimPopover();
}

/* ===== PP growth trend: daily localStorage snapshots of total PP, rendered
   as a small SVG line chart. There's no historical PP endpoint on the osu!
   v1 API, so this alone only accumulates data from whenever a visitor first
   loads the site forward. To backfill actual past progress, fetchOsuTrackHistory()
   below pulls per-mode history from the osu!Track API (github.com/Ameobea/osutrack-api,
   proxied through netlify/functions/osu-pp-history.js) and merges it in. ===== */
const OSU_PP_HISTORY_MAX_DAYS = 90;

/* Each looked-up/logged-in visitor gets their own PP history bucket in
   localStorage, keyed by osu! user id, so the functions below all take the
   storage key as a parameter (see loadVisitorProfileById). */
function ppHistoryKeyFor(userId) {
    return `osu_pp_history_${userId}`;
}

function getPpHistory(key) {
    try { return JSON.parse(localStorage.getItem(key)) || []; }
    catch { return []; }
}

function savePpHistory(history, key) {
    localStorage.setItem(key, JSON.stringify(history));
}

function recordPpSnapshot(totalPP, key) {
    const today = new Date().toISOString().slice(0, 10);
    const value = Math.round(totalPP);
    const history = getPpHistory(key);
    const last = history[history.length - 1];
    if (last && last.date === today && last.pp === value) return;
    if (last && last.date === today) history[history.length - 1] = { date: today, pp: value };
    else history.push({ date: today, pp: value });
    savePpHistory(history.length > OSU_PP_HISTORY_MAX_DAYS ? history.slice(-OSU_PP_HISTORY_MAX_DAYS) : history, key);
}

function formatPpChartDate(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    return `${d.getMonth() + 1}/${d.getDate()}`;
}

/* Reads theme colors fresh each render/redraw since Chart.js bakes them
   into canvas pixels rather than resolving CSS var() live like the old SVG
   version did — see the theme-toggle listener below renderPpHistoryChart. */
function ppChartColors() {
    const css = getComputedStyle(document.documentElement);
    const pick = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    return {
        accent: pick('--accent-pink', '#f472b6'),
        grid: pick('--border-light', 'rgba(255,255,255,0.15)'),
        label: pick('--text-label', 'rgba(255,255,255,0.6)'),
        text: pick('--text', '#fff'),
        tooltipBg: pick('--bg-card', 'rgba(25,15,45,0.95)'),
    };
}

/* Fetches per-mode stats_history from osu!Track for the given user and
   collapses it to one daily total-PP point per day: each mode's history is
   bucketed to its last value per calendar day, then summed across modes with
   forward-fill (a mode with no update that day keeps its last known value)
   so a day only shown for e.g. taiko still counts the visitor's standard pp. */
async function fetchOsuTrackHistory(userId) {
    const perMode = await Promise.all([0, 1, 2, 3].map(async mode => {
        try {
            const res = await fetch(`/.netlify/functions/osu-pp-history?user=${userId}&mode=${mode}`);
            if (!res.ok) return new Map();
            const data = await res.json();
            const entries = (Array.isArray(data) ? data : [])
                .filter(e => e.pp_raw != null && e.timestamp)
                .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
            const byDay = new Map();
            for (const e of entries) byDay.set(e.timestamp.slice(0, 10), parseFloat(e.pp_raw));
            return byDay;
        } catch { return new Map(); }
    }));

    const allDates = [...new Set(perMode.flatMap(m => [...m.keys()]))].sort();
    const lastKnown = [null, null, null, null];
    const totals = [];
    for (const date of allDates) {
        let sum = 0, hasAny = false;
        for (let i = 0; i < 4; i++) {
            if (perMode[i].has(date)) lastKnown[i] = perMode[i].get(date);
            if (lastKnown[i] != null) { sum += lastKnown[i]; hasAny = true; }
        }
        if (hasAny) totals.push({ date, pp: Math.round(sum) });
    }
    return totals;
}

function mergePpHistory(remote, local) {
    const byDate = new Map(remote.map(p => [p.date, p.pp]));
    for (const p of local) byDate.set(p.date, p.pp);
    return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, pp]) => ({ date, pp }));
}

/* Single shared Chart.js instance — only one pp-history panel (the visitor
   lookup card) is ever on screen at a time, so each render destroys the
   previous chart before creating the next rather than tracking one per
   panelId. */
let ppHistoryChart = null;
let ppHistoryChartArgs = null;

async function renderPpHistoryChart(historyOverride, key, panelId) {
    const el = document.getElementById(panelId);
    if (!el) return;
    if (typeof Chart === 'undefined') { try { await ensureCharts(); } catch (e) { return; } }
    const history = historyOverride || getPpHistory(key);

    if (ppHistoryChart) { ppHistoryChart.destroy(); ppHistoryChart = null; }

    if (history.length < 2) {
        ppHistoryChartArgs = null;
        el.innerHTML = `
            <div class="trend-chart-label">${t('pp_history_title')}</div>
            <p class="osu-empty">${t('pp_history_empty')}</p>
        `;
        return;
    }

    ppHistoryChartArgs = [historyOverride, key, panelId];
    el.innerHTML = `
        <div class="trend-chart-label">${t('pp_history_title')}</div>
        <div class="trend-chart-wrap"><canvas></canvas></div>
    `;
    const canvas = el.querySelector('canvas');
    const colors = ppChartColors();

    ppHistoryChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels: history.map(p => formatPpChartDate(p.date)),
            datasets: [{
                data: history.map(p => p.pp),
                borderColor: colors.accent,
                backgroundColor: colors.accent + '2a',
                pointBackgroundColor: colors.accent,
                pointBorderColor: colors.accent,
                pointRadius: 2.5,
                pointHoverRadius: 5,
                borderWidth: 2,
                tension: 0.25,
                fill: true,
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { intersect: false, mode: 'index' },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: colors.tooltipBg,
                    titleColor: colors.text,
                    bodyColor: colors.accent,
                    borderColor: colors.grid,
                    borderWidth: 1,
                    padding: 8,
                    displayColors: false,
                    callbacks: { label: ctx => `${ctx.parsed.y.toLocaleString()}pp` },
                },
            },
            scales: {
                x: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.label, font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
                },
                y: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.label, font: { size: 10 }, callback: v => v.toLocaleString() },
                },
            },
        },
    });
}

/* ===== Two-player PP comparison — reuses the exact same history sources as
   the single-player panel above (local daily snapshots + osu!Track via
   osu-pp-history.js), just fetched for two ids and rendered as two Chart.js
   datasets sharing a merged date axis instead of one. No new backend. ===== */
async function fetchPlayerTotalPpAndHistory(input, isUsername) {
    const param = isUsername ? `u=${encodeURIComponent(input)}&type=string` : `u=${input}`;
    const results = await Promise.all([0, 1, 2, 3].map(m => osuFetch(`${param}&m=${m}`)));
    const modeData = results.map(r => (r && r.length > 0) ? r[0] : null);
    const u = modeData[0];
    if (!u) return null;

    const totalPP = modeData.reduce((sum, m) => sum + (m && m.pp_raw != null ? parseFloat(m.pp_raw) : 0), 0);
    const key = ppHistoryKeyFor(u.user_id);
    if (totalPP > 0) recordPpSnapshot(totalPP, key);
    const remote = await fetchOsuTrackHistory(u.user_id);
    const history = mergePpHistory(remote, getPpHistory(key));
    const modes = modeData.map((m) => (m && m.pp_raw != null ? parseFloat(m.pp_raw) : 0));
    return { id: u.user_id, username: u.username, country: u.country, totalPP, modes, history };
}

/* flagcdn.com serves flags keyed by lowercase ISO 3166-1 alpha-2 — exactly
   what osu!'s `country` field already is, no lookup table needed. */
function flagUrl(countryCode) {
    return countryCode ? `https://flagcdn.com/24x18/${countryCode.toLowerCase()}.png` : '';
}

function renderPpCompareSide(elId, player) {
    const el = document.getElementById(elId);
    if (!el) return;
    const flag = flagUrl(player.country);
    el.innerHTML = `
        <div class="avatar-with-flag">
            <img class="osu-avatar pp-compare-avatar" src="${osuAvatarUrl(player.id)}" alt="" onerror="this.style.visibility='hidden';">
            ${flag ? `<img class="avatar-flag-badge" src="${flag}" alt="" onerror="this.style.display='none';">` : ''}
        </div>
        <div class="pp-compare-side-name">${escHtml(player.username)}</div>
        <div class="pp-compare-side-pp">${Math.round(player.totalPP).toLocaleString()}pp</div>
    `;
}

/* 雙人對比 face-off: each mode's pp as two bars growing from the middle,
   the higher side lit. */
function renderPpCompareModes(a, b) {
    const box = document.getElementById('pp-compare-modes');
    if (!box) return;
    const fmt = (n) => (n ? Math.round(n).toLocaleString() : '—');
    box.innerHTML = OSU_MODE_LABELS.map((label, i) => {
        const pa = (a.modes && a.modes[i]) || 0;
        const pb = (b.modes && b.modes[i]) || 0;
        const max = Math.max(pa, pb, 1);
        return `<div class="pcm-row">
            <span class="pcm-val${pa > pb ? ' is-win' : ''}">${fmt(pa)}</span>
            <span class="pcm-bar is-a"><i style="width:${((pa / max) * 100).toFixed(1)}%"></i></span>
            <span class="pcm-mode">${modeIconSvg(OSU_MODES[i])}${escHtml(label)}</span>
            <span class="pcm-bar is-b"><i style="width:${((pb / max) * 100).toFixed(1)}%"></i></span>
            <span class="pcm-val${pb > pa ? ' is-win' : ''}">${fmt(pb)}</span>
        </div>`;
    }).join('');
}

let ppCompareChart = null;
let ppCompareChartArgs = null;

async function renderPpCompareChart(playerA, playerB, panelId) {
    const el = document.getElementById(panelId);
    if (!el) return;
    if (typeof Chart === 'undefined') { try { await ensureCharts(); } catch (e) { return; } }
    if (ppCompareChart) { ppCompareChart.destroy(); ppCompareChart = null; }

    const dates = [...new Set([...playerA.history.map(p => p.date), ...playerB.history.map(p => p.date)])].sort();
    if (dates.length < 2) {
        ppCompareChartArgs = null;
        el.innerHTML = `
            <div class="trend-chart-label">${t('pp_history_title')}</div>
            <p class="osu-empty">${t('pp_history_empty')}</p>
        `;
        return;
    }

    ppCompareChartArgs = [playerA, playerB, panelId];
    el.innerHTML = `
        <div class="trend-chart-label">${t('pp_history_title')}</div>
        <div class="trend-chart-wrap"><canvas></canvas></div>
    `;
    const canvas = el.querySelector('canvas');
    const colors = ppChartColors();
    const purple = '#4ea3ff'; // player B: blue, like the rest of 雙人對比
    const seriesFor = (history) => {
        const byDate = new Map(history.map(p => [p.date, p.pp]));
        return dates.map(d => byDate.has(d) ? byDate.get(d) : null);
    };

    ppCompareChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels: dates.map(formatPpChartDate),
            datasets: [
                {
                    label: playerA.username, data: seriesFor(playerA.history),
                    borderColor: colors.accent, backgroundColor: colors.accent + '2a',
                    pointBackgroundColor: colors.accent, pointBorderColor: colors.accent,
                    pointRadius: 2.5, pointHoverRadius: 5, borderWidth: 2, tension: 0.25, fill: false, spanGaps: true,
                },
                {
                    label: playerB.username, data: seriesFor(playerB.history),
                    borderColor: purple, backgroundColor: purple + '2a',
                    pointBackgroundColor: purple, pointBorderColor: purple,
                    pointRadius: 2.5, pointHoverRadius: 5, borderWidth: 2, tension: 0.25, fill: false, spanGaps: true,
                },
            ],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { intersect: false, mode: 'index' },
            plugins: {
                legend: { display: true, labels: { color: colors.text, font: { size: 11 }, boxWidth: 12 } },
                tooltip: {
                    backgroundColor: colors.tooltipBg,
                    titleColor: colors.text,
                    borderColor: colors.grid,
                    borderWidth: 1,
                    padding: 8,
                    callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y != null ? ctx.parsed.y.toLocaleString() : '—'}pp` },
                },
            },
            scales: {
                x: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.label, font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
                },
                y: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.label, font: { size: 10 }, callback: v => v.toLocaleString() },
                },
            },
        },
    });
}

/* ===== Tracked-players "PP race" chart — same merged-date-axis approach as
   renderPpCompareChart() above, generalized from 2 fixed sides to however
   many players openTrackedLeaderboard() fetched. Colors cycle through a
   fixed palette (covers the pink/purple accents used everywhere else on
   the site first) and fall back to evenly-spaced HSL hues past that, so an
   arbitrarily long tracked-players list still gets visually distinct
   lines instead of repeating or clashing colors. ===== */
let ppRaceChart = null;
let ppRaceChartArgs = null;

function ppRaceColor(i, accent, purple) {
    const palette = [accent, purple, '#34d399', '#fbbf24', '#60a5fa', '#f87171', '#f472b6', '#94a3b8'];
    if (i < palette.length) return palette[i];
    return `hsl(${(i * 47) % 360}, 70%, 60%)`;
}

async function renderPpRaceChart(players, panelId) {
    const el = document.getElementById(panelId);
    if (!el) return;
    if (typeof Chart === 'undefined') { try { await ensureCharts(); } catch (e) { return; } }
    if (ppRaceChart) { ppRaceChart.destroy(); ppRaceChart = null; }

    const dates = [...new Set(players.flatMap(p => p.history.map(h => h.date)))].sort();
    if (dates.length < 2) {
        ppRaceChartArgs = null;
        el.innerHTML = `
            <div class="trend-chart-label">${t('pp_race_title')}</div>
            <p class="osu-empty">${t('pp_history_empty')}</p>
        `;
        return;
    }

    ppRaceChartArgs = [players, panelId];
    el.innerHTML = `
        <div class="trend-chart-label">${t('pp_race_title')}</div>
        <div class="trend-chart-wrap"><canvas></canvas></div>
    `;
    const canvas = el.querySelector('canvas');
    const colors = ppChartColors();
    const purple = getComputedStyle(document.documentElement).getPropertyValue('--accent-purple').trim() || '#a855f7';
    const seriesFor = (history) => {
        const byDate = new Map(history.map(p => [p.date, p.pp]));
        return dates.map(d => byDate.has(d) ? byDate.get(d) : null);
    };

    ppRaceChart = new Chart(canvas, {
        type: 'line',
        data: {
            labels: dates.map(formatPpChartDate),
            datasets: players.map((p, i) => {
                const c = ppRaceColor(i, colors.accent, purple);
                return {
                    label: p.username, data: seriesFor(p.history),
                    borderColor: c, backgroundColor: c + '2a',
                    pointBackgroundColor: c, pointBorderColor: c,
                    pointRadius: 2, pointHoverRadius: 4, borderWidth: 2, tension: 0.25, fill: false, spanGaps: true,
                };
            }),
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { intersect: false, mode: 'index' },
            plugins: {
                legend: { display: true, labels: { color: colors.text, font: { size: 11 }, boxWidth: 12 } },
                tooltip: {
                    backgroundColor: colors.tooltipBg,
                    titleColor: colors.text,
                    borderColor: colors.grid,
                    borderWidth: 1,
                    padding: 8,
                    callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y != null ? ctx.parsed.y.toLocaleString() : '—'}pp` },
                },
            },
            scales: {
                x: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.label, font: { size: 10 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
                },
                y: {
                    grid: { color: colors.grid },
                    ticks: { color: colors.label, font: { size: 10 }, callback: v => v.toLocaleString() },
                },
            },
        },
    });
}

/* Hides any previously-shown compare result so a blank player field never
   leaves stale comparison data on screen (mirrors clearVisitorLookupResult). */
function clearPpCompareResult() {
    const status = document.getElementById('pp-compare-status');
    const result = document.getElementById('pp-compare-result');
    const skeleton = document.getElementById('pp-compare-skeleton');
    if (status) status.innerText = '';
    if (result) result.style.display = 'none';
    if (skeleton) skeleton.style.display = 'none';
    ppCompareTopPlaysData = null;
    const topplaysWrap = document.getElementById('pp-compare-topplays');
    if (topplaysWrap) topplaysWrap.style.display = 'none';
}

function onPpCompareInputChange() {
    const inputA = document.getElementById('pp-compare-input-a').value.trim();
    const inputB = document.getElementById('pp-compare-input-b').value.trim();
    if (!inputA || !inputB) clearPpCompareResult();
}

/* 個人查詢 / 雙人對比 live in one card as two modes now (was two competing
   cards). Pure show/hide — each mode keeps its own element ids and JS. */
function switchLookupMode(mode, btn) {
    const single = document.getElementById('lookup-mode-single');
    const compare = document.getElementById('lookup-mode-compare');
    if (!single || !compare) return;
    const toCompare = mode === 'compare';
    single.hidden = toCompare;
    compare.hidden = !toCompare;
    // The inputs for each mode live in the sidebar (layout X+Y), apart from
    // the results they fill, so swap those too.
    document.querySelectorAll('[data-lookup-pane]').forEach((pane) => {
        pane.hidden = pane.dataset.lookupPane !== (toCompare ? 'compare' : 'single');
    });
    const btns = btn && btn.parentElement ? btn.parentElement.querySelectorAll('.lookup-mode-btn') : [];
    btns.forEach(b => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    const focus = document.querySelector(`[data-lookup-pane="${toCompare ? 'compare' : 'single'}"] input`);
    if (focus) focus.focus();
}

async function comparePlayers() {
    const inputA = document.getElementById('pp-compare-input-a').value.trim();
    const inputB = document.getElementById('pp-compare-input-b').value.trim();
    const status = document.getElementById('pp-compare-status');
    const result = document.getElementById('pp-compare-result');
    const skeleton = document.getElementById('pp-compare-skeleton');
    if (!inputA || !inputB) { clearPpCompareResult(); return; }
    if (!status || !result) return;
    hideLookupIntro();

    status.innerText = '';
    if (skeleton) skeleton.style.display = '';
    result.style.display = 'none';

    try {
        const [a, b] = await Promise.all([
            fetchPlayerTotalPpAndHistory(inputA, !/^\d+$/.test(inputA)),
            fetchPlayerTotalPpAndHistory(inputB, !/^\d+$/.test(inputB)),
        ]);
        if (skeleton) skeleton.style.display = 'none';
        if (!a || !b) { status.innerText = t('osu_not_found') || 'Not found'; status.style.color = '#ff5252'; return; }

        status.innerText = '';
        renderPpCompareSide('pp-compare-side-a', a);
        renderPpCompareSide('pp-compare-side-b', b);
        renderPpCompareModes(a, b);
        renderPpCompareChart(a, b, 'pp-compare-chart-panel');
        result.style.display = 'block';
        loadPpCompareTopPlays(a.id, b.id);
        if (typeof loadCompareRadar === 'function') loadCompareRadar(a, b, 0);
    } catch (e) {
        console.error('PP compare failed:', e);
        if (skeleton) skeleton.style.display = 'none';
        status.innerText = t('osu_profile_import_fail');
        status.style.color = '#ff5252';
    }
}

/* ===== Two-player Top Play comparison =====
   All 4 modes × both players (8 osuFetch('best=...') calls, each with its
   own beatmap-detail batch — see fetchOsuPlaysHtml) are fetched together
   up front rather than per-tab-click, so switching modes afterward is
   instant and a slow mode for one player doesn't block the others from
   appearing. Keyed by mode name (not the numeric index fetchOsuPlaysHtml
   itself needs) so switchPpCompareTopPlaysMode can just look results up by
   the same 'standard'/'taiko'/'catch'/'mania' ids the mode tabs use. */
let ppCompareTopPlaysData = null;
let ppCompareTopPlaysMode = 'standard';
let ppCompareTopPlaysRequestKey = null;

async function loadPpCompareTopPlays(idA, idB) {
    const wrap = document.getElementById('pp-compare-topplays');
    const listA = document.getElementById('pp-compare-topplays-a');
    const listB = document.getElementById('pp-compare-topplays-b');
    if (!wrap || !listA || !listB) return;

    ppCompareTopPlaysData = null;
    ppCompareTopPlaysMode = 'standard';
    document.querySelectorAll('#pp-compare-topplays-tabs .osu-mode-tab').forEach((btn, i) => btn.classList.toggle('active', i === 0));
    wrap.style.display = 'block';
    listA.innerHTML = playsListSkeletonHTML(5);
    listB.innerHTML = playsListSkeletonHTML(5);

    // Snapshot which pair this fetch is for — if the visitor re-compares a
    // different pair before this resolves, the stale response just gets
    // dropped instead of clobbering the newer one's list.
    const requestKey = `${idA}:${idB}`;
    ppCompareTopPlaysRequestKey = requestKey;

    const perMode = await Promise.all(OSU_MODES.map((mode, i) => Promise.all([
        fetchOsuPlaysHtml(idA, i, 'best', 10),
        fetchOsuPlaysHtml(idB, i, 'best', 10),
    ])));
    if (ppCompareTopPlaysRequestKey !== requestKey) return;

    ppCompareTopPlaysData = {};
    OSU_MODES.forEach((mode, i) => { ppCompareTopPlaysData[mode] = { a: perMode[i][0], b: perMode[i][1] }; });
    renderPpCompareTopPlays();
}

function switchPpCompareTopPlaysMode(mode, el) {
    ppCompareTopPlaysMode = mode;
    document.querySelectorAll('#pp-compare-topplays-tabs .osu-mode-tab').forEach(btn => btn.classList.remove('active'));
    if (el) el.classList.add('active');
    renderPpCompareTopPlays();
}

function renderPpCompareTopPlays() {
    if (!ppCompareTopPlaysData) return;
    const data = ppCompareTopPlaysData[ppCompareTopPlaysMode];
    const listA = document.getElementById('pp-compare-topplays-a');
    const listB = document.getElementById('pp-compare-topplays-b');
    const emptyHtml = `<div class="osu-empty">${t('pp_compare_topplays_empty')}</div>`;
    if (listA) listA.innerHTML = data.a || emptyHtml;
    if (listB) listB.innerHTML = data.b || emptyHtml;
}

/* Re-render with fresh colors on theme toggle so the chart doesn't keep
   its old-theme palette baked into the canvas (unlike the previous SVG
   version, which resolved CSS var() live and needed no such hook). */
(function () {
    const themeBtn = document.getElementById('theme-toggle');
    if (!themeBtn) return;
    themeBtn.addEventListener('click', () => setTimeout(() => {
        if (ppHistoryChartArgs) renderPpHistoryChart(...ppHistoryChartArgs);
        if (ppCompareChartArgs) renderPpCompareChart(...ppCompareChartArgs);
        if (ppRaceChartArgs) renderPpRaceChart(...ppRaceChartArgs);
    }, 0));
})();

/* ===== Visitor Profile Lookup ===== */
let visitorLookupUserId = null;
let visitorLookupUsername = '';
let visitorLookupCountry = '';
let visitorLookupTotalPp = 0;
let visitorPlaysType = 'recent';
let visitorModeData = [];
let visitorCurrentMode = 0;

/* ===== 依實力推薦 =====
   After osu!track / osu!skills: take the stars of this player's 10 best
   plays in the current mode (the same get_user_best + get_beatmaps calls the
   最佳成績 list makes), use the 25th–75th percentile widened by 0.2★, and
   list the newest catalog maps in that range that aren't in your
   collection or among those plays. Needs the ~2 MB catalog, so it only
   loads once the card is on screen. */
let skillRecsObserver = null;
/* the picks' one-line note, kept as a key so a language switch can re-say it */
function setRecsSub(el, key, params) { el.dataset.i18nKey = key; el.dataset.i18nParams = JSON.stringify(params || {}); el.textContent = t(key, params); }
function refreshRecsSub() { const el = document.getElementById('lookup-recs-sub'); if (el && el.dataset.i18nKey) el.textContent = t(el.dataset.i18nKey, JSON.parse(el.dataset.i18nParams || '{}')); }
let skillRecsReq = 0;
/* 依實力推薦, three rows (owner 2026-12-11): each level keeps its pool of maps, 換一批 shows the next ones */
let skillRecsState = null;
/* why a map is suggested: one of the best scores' mappers, then their genre, then their language */
function recsWhy(it, like) {
    if (like.creators.has(String(it.creator || '').toLowerCase())) return { key: 'recs_why_mapper', n: it.creator, w: 3 };
    if (like.genre && it.genre_id === like.genre) return { key: 'recs_why_genre', w: 1 };
    if (like.language && it.language_id === like.language) return { key: 'recs_why_lang', w: 1 };
    return null;
}
const RECS_PER_ROW = 4;
function recsPick(lv) {
    // maps not shown yet, those with a reason first, a little shuffled; when all were shown, start over
    let left = lv.pool.filter((x) => !lv.shown.has(x.it.id));
    if (left.length < RECS_PER_ROW) { lv.shown.clear(); left = lv.pool.slice(); }
    const pick = left.map((x) => ({ x, r: (x.why ? x.why.w : 0) + Math.random() * 1.5 })).sort((a, b) => b.r - a.r).slice(0, RECS_PER_ROW).map((y) => y.x);
    pick.forEach((x) => lv.shown.add(x.it.id));
    lv.now = pick;
}
function renderSkillRecs(onlyIdx) {
    const list = document.getElementById('lookup-recs-list');
    const st = skillRecsState;
    if (!list || !st) return;
    st.levels.forEach((lv, i) => { if (onlyIdx == null || onlyIdx === i) recsPick(lv); });
    const card = (x) => {
        const html = catalogCardHtml(x.it, st.skip);
        if (!x.why) return html;
        const why = `<span class="recs-why" title="${escHtml(t(x.why.key, { n: x.why.n || '' }))}">${escHtml(t(x.why.key, { n: x.why.n || '' }))}</span>`;
        return html.replace('<div class="osu-card-info">', why + '<div class="osu-card-info">');
    };
    list.innerHTML = st.levels.map((lv, i) => `<section class="recs-row is-${lv.key.slice(5)}">
        <div class="recs-row-h"><b>${escHtml(t(lv.key))}</b><span class="recs-range">${lv.lo.toFixed(1)}–${lv.hi.toFixed(1)}★</span>
            ${lv.pool.length > RECS_PER_ROW ? `<button type="button" class="recs-more" onclick="renderSkillRecs(${i})">${icon('refreshCw')}${escHtml(t('recs_more'))}</button>` : ''}</div>
        <div class="recs-cards osu-collection">${lv.now.length ? lv.now.map(card).join('') : `<p class="home-empty">${escHtml(t('recs_row_empty'))}</p>`}</div>
    </section>`).join('');
}
function loadSkillRecommendations(userId, mode) {
    const box = document.getElementById('lookup-recs');
    const list = document.getElementById('lookup-recs-list');
    const sub = document.getElementById('lookup-recs-sub');
    if (!box || !list || typeof catalogFetchLocal !== 'function') return;
    box.hidden = false;
    setRecsSub(sub, 'recs_loading');
    list.innerHTML = '';
    if (skillRecsObserver) skillRecsObserver.disconnect();
    const req = ++skillRecsReq;
    const run = async () => {
        const stale = () => req !== skillRecsReq;
        try {
            const plays = await osuFetch(`best=${userId}&limit=10&m=${mode}`);
            if (stale()) return;
            if (!plays || !plays.length) { setRecsSub(sub, 'recs_none_plays'); return; }
            const ids = [...new Set(plays.map((p) => p.beatmap_id))];
            const maps = (await Promise.all(ids.map((id) => osuFetch(`b=${id}`).catch(() => null)))).map((r) => r && r[0]).filter(Boolean);
            const stars = maps.map((m) => parseFloat(m.difficultyrating)).filter((x) => x > 0).sort((a, b) => a - b);
            if (!stars.length) { setRecsSub(sub, 'recs_none_plays'); return; }
            const q = (p) => stars[Math.min(stars.length - 1, Math.floor(p * (stars.length - 1)))];
            const lo = Math.max(0, q(0.25) - 0.2);
            const hi = q(0.75) + 0.2;
            const skip = new Set(OSU_MODES.flatMap((m) => (getOsuCollection()[m] || []).map((x) => x.beatmapset_id)));
            maps.forEach((m) => skip.add(Number(m.beatmapset_id)));
            // what the best scores have in common: their mappers, and their most common genre and language
            const top = (key) => { const n = new Map(); for (const m of maps) { const v = Number(m[key]); if (v > 0) n.set(v, (n.get(v) || 0) + 1); } let best = 0, k = null; for (const [v, c] of n) if (c > best) { best = c; k = v; } return best >= 2 ? k : null; };
            const like = { creators: new Set(maps.map((m) => String(m.creator || '').toLowerCase()).filter(Boolean)), genre: top('genre_id'), language: top('language_id') };
            // three levels (owner 2026-12-11, option A): right at the level, a warm-up below it, a step above it
            const levels = [
                { key: 'recs_fit', lo, hi },
                { key: 'recs_warm', lo: Math.max(0, lo - 1.0), hi: Math.max(0.1, lo - 0.05) },
                { key: 'recs_push', lo: hi + 0.05, hi: hi + 0.8 },
            ];
            const taken = new Set();
            for (const lv of levels) {
                const pool = [];
                for (let page = 0; page < 4; page++) {
                    const params = new URLSearchParams({ sort: 'ranked_desc', page: String(page), pageSize: '50', mode: String(mode), starMin: lv.lo.toFixed(2), starMax: lv.hi.toFixed(2) });
                    const data = await catalogFetchLocal(params);
                    // a set whose hardest difficulty is far above the row belongs to a harder row
                    for (const it of data.items || []) if (!skip.has(it.id) && !taken.has(it.id) && !(it.star_max > lv.hi + 0.6)) { pool.push(it); taken.add(it.id); }
                    if ((data.items || []).length < 50) break;
                }
                if (stale()) return;
                lv.pool = pool.map((it) => ({ it, why: recsWhy(it, like) }));
                lv.shown = new Set();
            }
            skillRecsState = { levels, skip };
            setRecsSub(sub, 'recs_sub3', { lo: lo.toFixed(1), hi: hi.toFixed(1) });
            renderSkillRecs();
        } catch (e) {
            if (stale()) return;
            console.error('Skill recommendations failed:', e);
            setRecsSub(sub, 'load_fail_osu');
            list.innerHTML = loadFailRetryHtml(`loadSkillRecommendations(${JSON.stringify(userId)}, ${mode})`.replace(/"/g, '&quot;'));
        }
    };
    if (typeof IntersectionObserver !== 'function') { run(); return; }
    skillRecsObserver = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { skillRecsObserver.disconnect(); run(); }
    }, { rootMargin: '200px' });
    skillRecsObserver.observe(box);
}

function switchVisitorRecentMode(mode, el) {
    document.querySelectorAll('#visitor-recent-mode-tabs .osu-mode-tab').forEach(t => t.classList.remove('active'));
    if (el) el.classList.add('active');
    document.querySelectorAll('#visitor-modes-grid .visitor-mode-mini').forEach((b) => {
        const on = Number(b.dataset.mode) === mode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', String(on));
    });
    visitorCurrentMode = mode;
    if (!visitorLookupUserId) return;
    loadSkillRecommendations(visitorLookupUserId, mode);
    if (typeof loadSkillRadar === 'function') loadSkillRadar(visitorLookupUserId, mode);
    if (visitorPlaysType === 'goal') renderPpGoalPlannerUI();
    else if (visitorPlaysType === 'gradehistory') ensureGradeHistoryLoaded();
    else if (visitorPlaysType === 'medals' || visitorPlaysType === 'recs') { /* not per mode / already reloaded above */ }
    else renderOsuPlaysList(visitorLookupUserId, mode, visitorPlaysType, 'visitor-recent-list', 'visitor-recent-plays');
}

function switchVisitorPlaysType(type, el) {
    visitorPlaysType = type;
    document.querySelectorAll('.osu-plays-type-tabs .osu-tab').forEach(t => t.classList.remove('active'));
    el.classList.add('active');
    const listEl = document.getElementById('visitor-recent-list');
    const goalEl = document.getElementById('pp-goal-planner');
    const medalsEl = document.getElementById('medals-gallery');
    const gradeHistoryEl = document.getElementById('grade-history-panel');
    listEl.style.display = type === 'recent' || type === 'best' ? '' : 'none';
    goalEl.style.display = type === 'goal' ? '' : 'none';
    medalsEl.style.display = type === 'medals' ? '' : 'none';
    gradeHistoryEl.style.display = type === 'gradehistory' ? '' : 'none';
    // 依實力推薦 is a tab of its own in the dashboard's right column.
    document.getElementById('lookup-recs')?.classList.toggle('is-tab-hidden', type !== 'recs');
    if (type === 'recs') return;
    if (type === 'goal') {
        renderPpGoalPlannerUI();
    } else if (type === 'medals') {
        ensureMedalsGalleryLoaded();
    } else if (type === 'gradehistory') {
        ensureGradeHistoryLoaded();
    } else if (visitorLookupUserId) {
        renderOsuPlaysList(visitorLookupUserId, visitorCurrentMode, type, 'visitor-recent-list', 'visitor-recent-plays');
    }
}

/* ===== Medal gallery — cross-references osekai.net's public medal database
   (name/icon/description/rarity, keyed by the same achievement id osu!'s
   own API uses) against the looked-up player's earned achievement ids, since
   osu!'s API only ever exposes bare ids (see osu-user-achievements.js and
   osekai-medals.js's header comments for why). The medal list itself is
   the same for everyone and rarely changes, so it's fetched once per page
   load and cached in osekaiMedalsPromise; only the "which ids does this
   player have" half changes per lookup. */
let osekaiMedalsPromise = null;
let allOsekaiMedals = [];
let visitorMedalIds = new Set();
let medalsLoadedForUserId = null;
let medalsFilterState = 'all';
let medalsSearchQuery = '';

function fetchOsekaiMedals() {
    if (!osekaiMedalsPromise) {
        osekaiMedalsPromise = fetch('/.netlify/functions/osekai-medals')
            .then(res => { if (!res.ok) throw new Error('bad response'); return res.json(); })
            .then(data => data.medals || [])
            .catch(e => { osekaiMedalsPromise = null; throw e; });
    }
    return osekaiMedalsPromise;
}

async function ensureMedalsGalleryLoaded() {
    const el = document.getElementById('medals-gallery');
    if (!el) return;
    if (!visitorLookupUserId) {
        el.innerHTML = `<p class="osu-empty">${t('medals_need_lookup')}</p>`;
        return;
    }
    if (medalsLoadedForUserId === visitorLookupUserId && allOsekaiMedals.length) {
        renderMedalsGallery();
        return;
    }
    el.innerHTML = `<p class="osu-empty">${t('medals_loading')}</p>`;
    try {
        const [medals, achRes] = await Promise.all([
            fetchOsekaiMedals(),
            fetch(`/.netlify/functions/osu-user-achievements?id=${visitorLookupUserId}`),
        ]);
        // A failed lookup is not "no medals": showing 0/352 and caching it
        // for this player until reload would misreport them.
        if (!achRes.ok) throw new Error(`osu-user-achievements HTTP ${achRes.status}`);
        const achData = await achRes.json();
        allOsekaiMedals = medals;
        visitorMedalIds = new Set(achData.achievements || []);
        medalsLoadedForUserId = visitorLookupUserId;
        renderMedalsGallery();
    } catch (e) {
        console.error('Medal gallery load failed:', e);
        el.innerHTML = `<p class="osu-empty">${t('medals_load_fail')}</p>`;
    }
}

function renderMedalsGallery() {
    const el = document.getElementById('medals-gallery');
    if (!el) return;
    medalsFilterState = 'all';
    medalsSearchQuery = '';
    const earnedCount = allOsekaiMedals.filter(m => visitorMedalIds.has(m.id)).length;
    el.innerHTML = `
        <div class="medals-gallery-header">
            <span class="medals-earned-count">${t('medals_earned_label', { n: earnedCount, total: allOsekaiMedals.length })}</span>
            <input type="text" class="medals-search-input guestbook-input" autocomplete="off" data-i18n-placeholder="medals_search_placeholder" placeholder="${t('medals_search_placeholder')}" oninput="medalsSearchGallery(this.value)">
        </div>
        <div class="osu-mode-tabs medals-filter-tabs">
            <button class="osu-tab active" onclick="medalsFilterGallery('all', this)">${t('medals_filter_all')}</button>
            <button class="osu-tab" onclick="medalsFilterGallery('earned', this)">${t('medals_filter_earned')}</button>
            <button class="osu-tab" onclick="medalsFilterGallery('missing', this)">${t('medals_filter_missing')}</button>
        </div>
        <div class="medals-grid" id="medals-grid"></div>
    `;
    renderMedalsList();
}

function medalsFilterGallery(filter, el) {
    medalsFilterState = filter;
    document.querySelectorAll('#medals-gallery .medals-filter-tabs .osu-tab').forEach(b => b.classList.remove('active'));
    if (el) el.classList.add('active');
    renderMedalsList();
}

function medalsSearchGallery(value) {
    medalsSearchQuery = value.trim().toLowerCase();
    renderMedalsList();
}

function renderMedalsList() {
    const grid = document.getElementById('medals-grid');
    if (!grid) return;

    let list = allOsekaiMedals;
    if (medalsFilterState === 'earned') list = list.filter(m => visitorMedalIds.has(m.id));
    else if (medalsFilterState === 'missing') list = list.filter(m => !visitorMedalIds.has(m.id));
    if (medalsSearchQuery) list = list.filter(m => (m.name || '').toLowerCase().includes(medalsSearchQuery));

    if (list.length === 0) {
        grid.innerHTML = `<p class="osu-empty">${t('medals_empty')}</p>`;
        return;
    }

    // Grouped by osekai's own category field so related medals (e.g. all
    // "Beatmap Spotlights") sit together instead of one flat alphabetical wall.
    const groups = new Map();
    for (const m of list) {
        const g = m.grouping || '';
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(m);
    }

    grid.innerHTML = [...groups.entries()].map(([group, medals]) => `
        <div class="medals-group">
            ${group ? `<div class="medals-group-title">${escapeHtmlOsu(group)}</div>` : ''}
            <div class="medals-group-grid">
                ${medals.map(m => {
                    const earned = visitorMedalIds.has(m.id);
                    return `
                    <div class="medal-item${earned ? ' earned' : ' missing'}" title="${escapeHtmlOsu(m.description || '')}">
                        <img class="medal-icon" src="${m.icon}" alt="${escapeHtmlOsu(m.name || '')}" loading="lazy" onerror="this.style.visibility='hidden'">
                        <div class="medal-name">${escapeHtmlOsu(m.name || '')}</div>
                        ${m.rarity != null ? `<div class="medal-rarity">${t('medals_rarity', { p: m.rarity.toFixed(1) })}</div>` : ''}
                    </div>`;
                }).join('')}
            </div>
        </div>
    `).join('');
}

/* ===== Grade history — "show me every score I've gotten, grouped by rank"
   (SS/S/A/B/C/D), a feature request that's structurally impossible to answer
   from osu!'s own API (v1/v2 only ever expose best-100-by-pp and last-50-
   recent, never a full history). osu!Track (the same service behind
   osu!stats) has been polling most active players' hiscores for years and
   keeps every one it ever recorded, so netlify/functions/osu-score-history.js
   proxies its /hiscores endpoint instead. Coverage still isn't complete —
   see the header comment there — hence the caveat line in the empty/loaded
   states below. ===== */
let gradeHistoryRaw = [];
let gradeHistoryLoadedKey = null;
let gradeHistoryFilter = 'all';

const GRADE_HISTORY_GROUPS = {
    ss: r => r.rank === 'X' || r.rank === 'XH',
    s: r => r.rank === 'S' || r.rank === 'SH',
    a: r => r.rank === 'A',
    b: r => r.rank === 'B',
    c: r => r.rank === 'C',
    d: r => r.rank === 'D',
};

async function ensureGradeHistoryLoaded() {
    const el = document.getElementById('grade-history-panel');
    if (!el) return;
    if (!visitorLookupUserId) { el.innerHTML = `<p class="osu-empty">${t('grade_history_need_lookup')}</p>`; return; }
    const key = `${visitorLookupUserId}:${visitorCurrentMode}`;
    if (gradeHistoryLoadedKey === key) { renderGradeHistoryGallery(); return; }
    el.innerHTML = `<p class="osu-empty">${t('grade_history_loading')}</p>`;
    try {
        const res = await fetch(`/.netlify/functions/osu-score-history?user=${visitorLookupUserId}&mode=${visitorCurrentMode}`);
        const data = res.ok ? await res.json() : [];
        gradeHistoryRaw = Array.isArray(data) ? data : [];
        gradeHistoryLoadedKey = key;
        renderGradeHistoryGallery();
    } catch (e) {
        console.error('Grade history load failed:', e);
        el.innerHTML = `<p class="osu-empty">${t('grade_history_load_fail')}</p>`;
    }
}

function gradeHistoryFilterGallery(filter, el) {
    gradeHistoryFilter = filter;
    document.querySelectorAll('#grade-history-panel .grade-history-filter-tabs .osu-tab').forEach(b => b.classList.remove('active'));
    if (el) el.classList.add('active');
    renderGradeHistoryList();
}

function renderGradeHistoryGallery() {
    const el = document.getElementById('grade-history-panel');
    if (!el) return;
    const counts = { ss: 0, s: 0, a: 0, b: 0, c: 0, d: 0 };
    for (const r of gradeHistoryRaw) {
        for (const g in GRADE_HISTORY_GROUPS) if (GRADE_HISTORY_GROUPS[g](r)) counts[g]++;
    }
    if (gradeHistoryRaw.length === 0) {
        el.innerHTML = `
            <div class="grade-history-note">${t('grade_history_note')}</div>
            <p class="osu-empty">${t('grade_history_empty')}</p>`;
        return;
    }
    gradeHistoryFilter = 'all';
    el.innerHTML = `
        <div class="grade-history-note">${t('grade_history_note')}</div>
        <div class="osu-mode-tabs grade-history-filter-tabs">
            <button class="osu-tab active" onclick="gradeHistoryFilterGallery('all', this)">${t('grade_history_filter_all')} (${gradeHistoryRaw.length})</button>
            <button class="osu-tab" onclick="gradeHistoryFilterGallery('ss', this)">SS (${counts.ss})</button>
            <button class="osu-tab" onclick="gradeHistoryFilterGallery('s', this)">S (${counts.s})</button>
            <button class="osu-tab" onclick="gradeHistoryFilterGallery('a', this)">A (${counts.a})</button>
            <button class="osu-tab" onclick="gradeHistoryFilterGallery('b', this)">B (${counts.b})</button>
            <button class="osu-tab" onclick="gradeHistoryFilterGallery('c', this)">C (${counts.c})</button>
            <button class="osu-tab" onclick="gradeHistoryFilterGallery('d', this)">D (${counts.d})</button>
        </div>
        <div class="osu-recent-list" id="grade-history-list"></div>`;
    renderGradeHistoryList();
}

const GRADE_HISTORY_MAX_SHOWN = 200;

async function renderGradeHistoryList() {
    const listEl = document.getElementById('grade-history-list');
    if (!listEl) return;
    const filtered = gradeHistoryFilter === 'all' ? gradeHistoryRaw : gradeHistoryRaw.filter(GRADE_HISTORY_GROUPS[gradeHistoryFilter]);
    if (!filtered.length) { listEl.innerHTML = `<p class="osu-empty">${t('grade_history_filter_empty')}</p>`; return; }
    const sorted = [...filtered].sort((a, b) => new Date(b.score_time) - new Date(a.score_time));
    const capped = sorted.slice(0, GRADE_HISTORY_MAX_SHOWN);
    listEl.innerHTML = playsListSkeletonHTML(Math.min(capped.length, 5));
    const beatmapIds = [...new Set(capped.map(r => r.beatmap_id))];
    const beatmapResults = await Promise.all(beatmapIds.map(id => osuFetch(`b=${id}`).catch(() => null)));
    const beatmapMap = {};
    beatmapIds.forEach((id, i) => {
        const bm = beatmapResults[i] && beatmapResults[i][0];
        if (bm) beatmapMap[id] = bm;
    });
    const truncNote = sorted.length > GRADE_HISTORY_MAX_SHOWN
        ? `<div class="grade-history-truncated">${t('grade_history_truncated', { n: GRADE_HISTORY_MAX_SHOWN, total: sorted.length })}</div>` : '';
    listEl.innerHTML = capped.map(r => gradeHistoryItemHtml(r, beatmapMap[r.beatmap_id])).join('') + truncNote;
}

function gradeHistoryItemHtml(r, bm) {
    const title = bm ? `${bm.title} [${bm.version}]` : `Beatmap #${r.beatmap_id}`;
    const rankClass = OSU_RANK_CLASS[r.rank] || 'f';
    const mods = decodeOsuMods(r.mods);
    const modsStr = mods.length > 0 ? ' · ' + mods.join(',') : '';
    const d = new Date(r.score_time);
    const dateStr = isNaN(d) ? '' : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    const ppStr = r.pp != null ? `${Math.round(parseFloat(r.pp)).toLocaleString()}pp · ` : '';
    return `<a class="osu-recent-item" href="https://osu.ppy.sh/b/${r.beatmap_id}" target="_blank" rel="noopener noreferrer">
        <div class="osu-recent-bg" style="${osuPlayCoverStyle(bm)}"></div>
        <div class="osu-recent-overlay"></div>
        ${osuRankIcon(r.rank, rankClass)}
        <div class="osu-recent-info">
            <div class="osu-recent-song">${escHtml(title)}</div>
            <div class="osu-recent-meta">${ppStr}${Number(r.score || 0).toLocaleString()}${modsStr} · ${dateStr}</div>
        </div>
    </a>`;
}

/* ===== PP goal planner — "what pp does one new play need to reach a target
   total on this mode?" Reuses the same get_user_best endpoint as the Top
   Plays tab (fetched separately here at limit=100, osu!'s actual weighted-
   scoring window, vs. the tab's lighter limit=10 for browsing). The weighted
   formula (pp * 0.95^rank) is public (osu! wiki, "Performance points/
   Weighting system"); "bonus pp" (score-count based, ~400pp max) isn't
   reverse-engineered from its real formula — instead it's derived as
   actualTotalPP - weightedTop100Sum using data already on screen, which is
   exact rather than an approximation. */
function weightedPpSum(sortedDescPp) {
    return sortedDescPp.reduce((sum, pp, i) => sum + pp * Math.pow(0.95, i), 0);
}

function ppNeededForTarget(sortedDescPp, bonusPp, targetTotal) {
    let lo = 0, hi = 2000;
    for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        const merged = [...sortedDescPp, mid].sort((a, b) => b - a).slice(0, 100);
        if (weightedPpSum(merged) + bonusPp < targetTotal) lo = mid; else hi = mid;
    }
    return hi;
}

function renderPpGoalPlannerUI() {
    const el = document.getElementById('pp-goal-planner');
    if (!el) return;
    const modeData = visitorModeData[visitorCurrentMode];
    const currentPp = modeData && modeData.pp_raw != null ? Math.round(parseFloat(modeData.pp_raw)) : 0;
    el.innerHTML = `
        <p class="pp-goal-hint">${t('pp_goal_hint', { current: currentPp.toLocaleString(), mode: OSU_MODE_LABELS[visitorCurrentMode] })}</p>
        <div class="pp-goal-input-row">
            <input type="number" id="pp-goal-target" min="0" step="1" data-i18n-placeholder="pp_goal_placeholder" placeholder="${escHtml(t('pp_goal_placeholder'))}">
            <button class="btn" onclick="calculatePpGoal()">${t('pp_goal_btn')}</button>
        </div>
        <div id="pp-goal-status" class="status"></div>
        <div id="pp-goal-result" class="pp-goal-result" style="display:none;"></div>
    `;
}

async function calculatePpGoal() {
    const target = parseFloat(document.getElementById('pp-goal-target').value);
    const status = document.getElementById('pp-goal-status');
    const resultEl = document.getElementById('pp-goal-result');
    resultEl.style.display = 'none';

    if (!Number.isFinite(target) || target <= 0) {
        status.innerText = t('pp_goal_invalid');
        status.style.color = '#ff5252';
        return;
    }

    status.innerText = t('osu_searching');
    status.style.color = '#f9a8d4';

    try {
        const top100 = await osuFetch(`best=${visitorLookupUserId}&limit=100&m=${visitorCurrentMode}`);
        const ppList = (top100 || []).map(s => parseFloat(s.pp)).filter(n => Number.isFinite(n)).sort((a, b) => b - a);
        const modeData = visitorModeData[visitorCurrentMode];
        const actualTotal = modeData && modeData.pp_raw != null ? parseFloat(modeData.pp_raw) : 0;
        const bonusPp = Math.max(0, actualTotal - weightedPpSum(ppList));

        status.innerText = '';
        if (actualTotal >= target) {
            resultEl.innerHTML = `<p class="pp-goal-achieved">${t('pp_goal_achieved')}</p>`;
        } else {
            const needed = ppNeededForTarget(ppList, bonusPp, target);
            resultEl.innerHTML = `
                <div class="osu-stat"><div class="osu-stat-value">${Math.round(needed).toLocaleString()}pp</div><div class="osu-stat-label">${t('pp_goal_result_label')}</div></div>
            `;
        }
        resultEl.style.display = 'block';
    } catch (e) {
        console.error('PP goal calc failed:', e);
        status.innerText = `${t('pp_calc_error')}${e.message ? ' (' + e.message + ')' : ''}`;
        status.style.color = '#ff5252';
    }
}

/* PP 查詢's empty state (index.html #lookup-intro): runs one of its examples. */
function lookupExample(a, b) {
    if (b) {
        const btn = document.querySelectorAll('.lookup-mode-btn')[1];
        switchLookupMode('compare', btn);
        document.getElementById('pp-compare-input-a').value = a;
        document.getElementById('pp-compare-input-b').value = b;
        comparePlayers();
        return;
    }
    const btn = document.querySelectorAll('.lookup-mode-btn')[0];
    switchLookupMode('single', btn);
    const input = document.getElementById('visitor-lookup-input');
    loadVisitorProfileById(a, false).then(() => {
        // show the name, not the id the example passed
        const name = document.getElementById('visitor-result-name');
        if (input && name && name.innerText.trim()) input.value = name.innerText.trim();
    });
}

function hideLookupIntro() {
    const intro = document.getElementById('lookup-intro');
    if (intro) intro.hidden = true;
}

async function loadVisitorProfileById(input, isUsername) {
    hideLookupIntro();
    const status = document.getElementById('visitor-lookup-status');
    const result = document.getElementById('visitor-lookup-result');
    const skeleton = document.getElementById('visitor-lookup-skeleton');
    status.innerText = '';
    if (skeleton) skeleton.style.display = '';
    result.style.display = 'none';

    const param = isUsername ? `u=${encodeURIComponent(input)}&type=string` : `u=${input}`;

    try {
        const results = await Promise.all([0,1,2,3].map(m => osuFetch(`${param}&m=${m}`)));
        if (skeleton) skeleton.style.display = 'none';
        const modeData = results.map(r => (r && r.length > 0) ? r[0] : null);
        visitorModeData = modeData;
        visitorCurrentMode = 0;
        const u = modeData[0];
        if (!u) { status.innerText = t('osu_not_found') || 'Not found'; status.style.color = '#ff5252'; return; }

        status.innerText = '';
        document.getElementById('visitor-avatar').src = osuAvatarUrl(u.user_id);
        /* The banner shows the player's osu! profile cover, as osu!'s own profile does; until it
           arrives (or if it can't be had) the backdrop is the avatar, blurred (css/osu.css
           .lookup-banner-top). The cover comes from the v2 user (osu-user-achievements.js). */
        const lookupBanner = document.getElementById('visitor-lookup-banner');
        if (lookupBanner) {
            lookupBanner.style.setProperty('--banner-img', `url("${osuAvatarUrl(u.user_id)}")`);
            lookupBanner.style.removeProperty('--banner-cover');
            lookupBanner.classList.remove('has-cover');
            const coverFor = String(u.user_id);
            fetch(`/.netlify/functions/osu-user-achievements?id=${encodeURIComponent(coverFor)}`)
                .then(r => (r.ok ? r.json() : null))
                .then(d => {
                    if (!d || !d.cover || !visitorModeData || !visitorModeData[0] || String(visitorModeData[0].user_id) !== coverFor) return;
                    lookupBanner.style.setProperty('--banner-cover', `url("${String(d.cover).replace(/["\\\s]/g, '')}")`);
                    lookupBanner.classList.add('has-cover');
                })
                .catch(() => {});
        }
        document.getElementById('visitor-result-name').textContent = u.username;
        document.getElementById('visitor-result-country').textContent = COUNTRY_NAMES[u.country] || u.country;
        const flagEl = document.getElementById('visitor-flag');
        if (u.country) {
            flagEl.src = flagUrl(u.country);
            flagEl.alt = COUNTRY_NAMES[u.country] || u.country;
            flagEl.style.display = '';
        } else {
            flagEl.style.display = 'none';
        }

        const grid = document.getElementById('visitor-modes-grid');
        // The four mode boxes double as the mode tabs (one-glance dashboard).
        grid.innerHTML = modeData.map((m, i) => {
            const label = `${modeIconSvg(OSU_MODES[i])} ${OSU_MODE_LABELS[i]}`;
            const pp = !m || m.pp_raw == null ? '—' : Math.round(parseFloat(m.pp_raw)).toLocaleString();
            return `<button type="button" class="visitor-mode-mini${i === 0 ? ' is-active' : ''}" data-mode="${i}" aria-pressed="${i === 0}" onclick="switchVisitorRecentMode(${i}, document.querySelector('#visitor-recent-mode-tabs .osu-mode-tab[data-mode=&quot;${i}&quot;]'))"><span class="visitor-mode-name">${label}</span><span class="visitor-mode-pp">${pp}</span></button>`;
        }).join('');

        const totalPP = modeData.reduce((sum, m) => sum + (m && m.pp_raw != null ? parseFloat(m.pp_raw) : 0), 0);
        document.getElementById('visitor-total-pp-value').textContent = Math.round(totalPP).toLocaleString();
        result.style.display = 'block';

        visitorLookupUserId = u.user_id;
        visitorLookupUsername = u.username;
        visitorLookupCountry = u.country;
        visitorLookupTotalPp = totalPP;
        renderTrackButtonState();
        document.querySelectorAll('#visitor-recent-mode-tabs .osu-mode-tab').forEach(t => t.classList.remove('active'));
        document.querySelector('#visitor-recent-mode-tabs .osu-mode-tab[data-mode="0"]').classList.add('active');
        visitorPlaysType = 'best';
        document.querySelectorAll('.osu-plays-type-tabs .osu-tab').forEach((t, i) => t.classList.toggle('active', i === 0));
        document.getElementById('visitor-recent-list').style.display = '';
        document.getElementById('pp-goal-planner').style.display = 'none';
        renderOsuPlaysList(u.user_id, 0, 'best', 'visitor-recent-list', 'visitor-recent-plays');
        loadSkillRecommendations(u.user_id, 0);
        if (typeof loadSkillRadar === 'function') loadSkillRadar(u.user_id, 0);

        if (totalPP > 0) {
            const key = ppHistoryKeyFor(u.user_id);
            recordPpSnapshot(totalPP, key);
            renderPpHistoryChart(null, key, 'visitor-pp-history-panel');
            fetchOsuTrackHistory(u.user_id).then(remote => {
                if (remote.length) renderPpHistoryChart(mergePpHistory(remote, getPpHistory(key)), key, 'visitor-pp-history-panel');
            });
        }
    } catch (e) {
        console.error('Visitor lookup failed:', e);
        if (skeleton) skeleton.style.display = 'none';
        status.innerText = t('osu_profile_import_fail');
        status.style.color = '#ff5252';
    }
}

async function lookupVisitorProfile() {
    const input = document.getElementById('visitor-lookup-input').value.trim();
    if (!input) { clearVisitorLookupResult(); return; }
    loadVisitorProfileById(input, !/^\d+$/.test(input));
}

/* Hides any previously-shown lookup result and status message so a blank
   search box never displays stale player data. */
function clearVisitorLookupResult() {
    const status = document.getElementById('visitor-lookup-status');
    const result = document.getElementById('visitor-lookup-result');
    const skeleton = document.getElementById('visitor-lookup-skeleton');
    if (status) { status.innerText = ''; }
    if (result) result.style.display = 'none';
    if (skeleton) skeleton.style.display = 'none';
}

function onVisitorLookupInputChange() {
    if (!document.getElementById('visitor-lookup-input').value.trim()) clearVisitorLookupResult();
}

/* ===== Tracked players — lightweight "watch this player's PP" list, purely
   localStorage-backed (no login required, unlike the public-collections
   like/publish flow). js/notifications.js periodically re-fetches each
   tracked player's total PP and diffs it against the `lastPp` stored here
   to decide whether to surface a notification; this file only owns the
   list itself and the lookup-page UI for managing it. ===== */
const TRACKED_PLAYERS_KEY = 'osu_tracked_players';

function getTrackedPlayers() {
    try { return JSON.parse(localStorage.getItem(TRACKED_PLAYERS_KEY)) || []; }
    catch { return []; }
}

function saveTrackedPlayers(list) {
    localStorage.setItem(TRACKED_PLAYERS_KEY, JSON.stringify(list));
}

function isPlayerTracked(id) {
    return getTrackedPlayers().some(p => String(p.id) === String(id));
}

async function toggleTrackVisitorPlayer() {
    if (!visitorLookupUserId) return;
    const list = getTrackedPlayers();
    const idx = list.findIndex(p => String(p.id) === String(visitorLookupUserId));
    if (idx >= 0) {
        list.splice(idx, 1);
        showShareToast(t('untrack_done'));
    } else {
        const entry = { id: visitorLookupUserId, username: visitorLookupUsername || `#${visitorLookupUserId}`, country: visitorLookupCountry, lastPp: visitorLookupTotalPp || 0 };
        // Seed the achievement baseline the same way lastPp above is already
        // seeded from a real value — otherwise the first periodic check
        // (js/notifications.js's checkTrackedPlayers()) would
        // have to establish it anyway, but silently, one check cycle later.
        // Best-effort: if this fails, just leave the field unset so that
        // later check still recognizes it needs to baseline first rather
        // than treating "no field" as "zero achievements known".
        try {
            const res = await fetch(`/.netlify/functions/osu-user-achievements?id=${visitorLookupUserId}`);
            if (res.ok) entry.knownAchievementIds = (await res.json()).achievements || [];
        } catch (e) { /* left unset, notifications.js will baseline it later */ }
        list.push(entry);
        showShareToast(t('track_done'));
    }
    saveTrackedPlayers(list);
    renderTrackButtonState();
    renderTrackedPlayersList();
    if (typeof syncPushPlayers === 'function') syncPushPlayers();
}

/* Add a player to the tracked list without going through the lookup panel
   (toggleTrackVisitorPlayer needs visitorLookupUserId set). Used to
   auto-track the logged-in visitor themselves on first login. */
async function trackPlayerById(id, username, country, pp) {
    if (!id || isPlayerTracked(id)) return false;
    const entry = { id: String(id), username: username || `#${id}`, country: country || null, lastPp: pp || 0 };
    try {
        const res = await fetch(`/.netlify/functions/osu-user-achievements?id=${id}`);
        if (res.ok) entry.knownAchievementIds = (await res.json()).achievements || [];
    } catch { /* notifications.js baselines it on the first check instead */ }
    const list = getTrackedPlayers();
    list.push(entry);
    saveTrackedPlayers(list);
    if (typeof renderTrackedPlayersList === 'function') renderTrackedPlayersList();
    if (typeof syncPushPlayers === 'function') syncPushPlayers();
    return true;
}

const SELF_TRACK_DONE_KEY = 'osu_self_track_done';

/* First time we see a logged-in visitor: track themselves so PP-change
   notifications actually fire (the notification system's whole point), and
   seed today's PP snapshot for the digest. Silent — surfaced in the digest
   welcome line, undoable from the tracked-players panel. The flag means a
   visitor who deliberately untracks themselves isn't re-added every load. */
async function maybeAutoTrackSelf() {
    const user = getLoggedInOsuUser();
    if (!user || !user.id) return;
    let done; try { done = localStorage.getItem(SELF_TRACK_DONE_KEY) === '1'; } catch { done = false; }
    if (done || isPlayerTracked(user.id)) { try { localStorage.setItem(SELF_TRACK_DONE_KEY, '1'); } catch {} return; }
    try {
        const res = typeof fetchPlayerTotalPpAndHistory === 'function'
            ? await fetchPlayerTotalPpAndHistory(user.id, false) : null;
        if (res) await trackPlayerById(res.id, res.username, res.country, res.totalPP);
        else await trackPlayerById(user.id, user.username, null, 0);
    } catch {
        await trackPlayerById(user.id, user.username, null, 0);
    }
    try { localStorage.setItem(SELF_TRACK_DONE_KEY, '1'); } catch {}
}

function untrackPlayerById(id) {
    saveTrackedPlayers(getTrackedPlayers().filter(p => String(p.id) !== String(id)));
    if (String(visitorLookupUserId) === String(id)) renderTrackButtonState();
    renderTrackedPlayersList();
    if (typeof syncPushPlayers === 'function') syncPushPlayers();
}

function renderTrackButtonState() {
    const btn = document.getElementById('visitor-track-btn');
    if (!btn) return;
    if (!visitorLookupUserId) { btn.style.display = 'none'; return; }
    btn.style.display = '';
    const tracked = isPlayerTracked(visitorLookupUserId);
    btn.textContent = tracked ? t('untrack_player_btn') : t('track_player_btn');
    btn.classList.toggle('tracked', tracked);
}

function renderTrackedPlayersList() {
    const panel = document.getElementById('tracked-players-panel');
    if (!panel) return;
    const list = getTrackedPlayers();
    if (list.length === 0) {
        panel.innerHTML = `<div class="tracked-players-empty">${t('tracked_players_empty')}</div>`;
        return;
    }
    const leaderboardBtn = list.length >= 2
        ? `<button class="tracked-leaderboard-btn" onclick="openTrackedLeaderboard()">${icon('trophy', { extraClass: 'icon-label-gap' })}${t('leaderboard_btn')}</button>` : '';
    panel.innerHTML = `
        <div class="tracked-players-title">${t('tracked_players_title')}${leaderboardBtn}</div>
        <div class="tracked-players-list">${list.map(p => `
            <div class="tracked-player-card" onclick="loadVisitorProfileById('${p.id}', false)">
                <div class="avatar-with-flag">
                    <img class="tracked-player-avatar" src="${osuAvatarUrl(p.id)}" alt="" onerror="this.style.visibility='hidden';">
                    ${p.country ? `<img class="avatar-flag-badge" src="${flagUrl(p.country)}" alt="" onerror="this.style.display='none';">` : ''}
                </div>
                <span class="tracked-player-name">${escapeHtmlOsu(p.username || ('#' + p.id))}</span>
                <span class="tracked-player-pp">${Math.round(p.lastPp || 0).toLocaleString()}pp</span>
                <button class="tracked-player-remove" onclick="event.stopPropagation();untrackPlayerById('${p.id}')" title="${t('untrack_player_btn')}">${icon('x')}</button>
            </div>`).join('')}
        </div>`;
}

/* ===== Tracked-players leaderboard — reuses fetchPlayerTotalPpAndHistory()
   (built for the two-player compare chart) across every tracked player in
   parallel rather than adding a separate fetch path. ===== */
async function openTrackedLeaderboard() {
    const players = getTrackedPlayers();
    if (players.length === 0) return;
    const listEl = document.getElementById('leaderboard-list');
    listEl.innerHTML = `<p class="osu-empty">${t('osu_searching')}</p>`;
    document.getElementById('leaderboard-modal').style.display = 'flex';

    try {
        const results = await Promise.all(players.map(p => fetchPlayerTotalPpAndHistory(String(p.id), false).catch(() => null)));
        const ranked = results.filter(Boolean).sort((a, b) => b.totalPP - a.totalPP);
        if (ranked.length === 0) {
            listEl.innerHTML = `<p class="osu-empty">${t('pp_calc_error')}</p>`;
            return;
        }
        listEl.innerHTML = ranked.map((p, i) => `
            <div class="leaderboard-row" onclick="closeTrackedLeaderboard();loadVisitorProfileById('${p.id}', false)">
                <span class="leaderboard-rank">#${i + 1}</span>
                <div class="avatar-with-flag">
                    <img class="leaderboard-avatar" src="${osuAvatarUrl(p.id)}" alt="" onerror="this.style.visibility='hidden';">
                    ${p.country ? `<img class="avatar-flag-badge" src="${flagUrl(p.country)}" alt="" onerror="this.style.display='none';">` : ''}
                </div>
                <span class="leaderboard-name">${escHtml(p.username)}</span>
                <span class="leaderboard-pp">${Math.round(p.totalPP).toLocaleString()}pp</span>
            </div>
        `).join('');
        renderPpRaceChart(ranked, 'tracked-leaderboard-chart');
    } catch (e) {
        console.error('Leaderboard load failed:', e);
        listEl.innerHTML = `<p class="osu-empty">${t('pp_calc_error')}</p>`;
    }
}
function closeTrackedLeaderboard() {
    document.getElementById('leaderboard-modal').style.display = 'none';
}

/* ===== osu! OAuth login =====
   netlify/functions/osu-login.js + osu-callback.js run the authorization-code
   flow and redirect back here with ?osu_login=<id>&osu_login_name=<name> (or
   ?osu_login_error=1 on failure) — the access token itself is never handed to
   the client or stored anywhere, since the id is all loadVisitorProfileById()
   needs to personalize the Lookup tab the same way a manual search does. */
const OSU_LOGIN_STORAGE_KEY = 'osu_logged_in_user';

/* 互關好友 ids from the last login (osu-callback.js), for the top-50 marks.
   null = never fetched (an older login without friends.read). */
const OSU_MUTUALS_KEY = 'osu_mutual_friends_v1';
function getOsuMutuals() {
    const me = getLoggedInOsuUser();
    try {
        const v = JSON.parse(localStorage.getItem(OSU_MUTUALS_KEY));
        if (!v || !me || Number(v.user) !== Number(me.id)) return null;
        return new Set(v.ids || []);
    } catch { return null; }
}

function getLoggedInOsuUser() {
    try { return JSON.parse(localStorage.getItem(OSU_LOGIN_STORAGE_KEY)); }
    catch { return null; }
}

function logoutOsuUser() {
    localStorage.removeItem(OSU_LOGIN_STORAGE_KEY);
    applyLoggedInOsuUser();
}

function applyLoggedInOsuUser() {
    // signed in (or out): bring the collection in line with the account's cloud copy
    if (typeof syncCollection === 'function') setTimeout(() => syncCollection({ quiet: true }), 0);
    const user = getLoggedInOsuUser();
    const loginBtn = document.getElementById('osu-login-btn');
    const pill = document.getElementById('osu-logged-in-pill');
    if (!loginBtn || !pill) return;

    loginBtn.style.display = user ? 'none' : '';
    pill.style.display = user ? '' : 'none';
    if (typeof queueFitSiteHeader === 'function') queueFitSiteHeader();
    const profileImportBtn = document.getElementById('osu-import-profile-btn');
    if (profileImportBtn) profileImportBtn.style.display = user ? '' : 'none';
    const heroCta = document.getElementById('collection-hero-cta');
    if (heroCta) heroCta.hidden = !!user;
    if (typeof renderCloudSkinsList === 'function') renderCloudSkinsList();
    if (typeof refreshSiteLike === 'function') refreshSiteLike();
    if (typeof updateChatLoginUI === 'function') updateChatLoginUI();
    if (typeof updateDmLoginUI === 'function') updateDmLoginUI();
    if (!user) return;

    document.getElementById('osu-logged-in-name').textContent = user.username || `#${user.id}`;
    if (typeof queueFitSiteHeader === 'function') queueFitSiteHeader();
    document.getElementById('osu-logged-in-avatar').src = osuAvatarUrl(user.id);

    const input = document.getElementById('visitor-lookup-input');
    if (input) input.value = user.id;
    loadVisitorProfileById(user.id, false);
    // Maps queued from the Discord bot (js/discord-inbox.js).
    if (typeof checkDiscordInbox === 'function') setTimeout(checkDiscordInbox, 1500);
}

function checkOsuLoginFromUrl() {
    const params = new URLSearchParams(location.search);
    /* osu-callback.js hands the result back in the fragment, which never
       reaches a server, a Referer or the service worker's cache. The query
       form is still read so a login started before that change completes. */
    const hashParams = new URLSearchParams(location.hash.startsWith('#osu_login') ? location.hash.slice(1) : '');
    const fromHash = hashParams.has('osu_login');
    const src = fromHash ? hashParams : params;
    const id = src.get('osu_login');
    const loginFailed = params.get('osu_login_error');

    if (id) {
        localStorage.setItem(OSU_LOGIN_STORAGE_KEY, JSON.stringify({
            id,
            username: src.get('osu_login_name') || '',
            token: src.get('osu_login_token') || null,
        }));
        if (src.has('osu_mutuals')) {
            const ids = String(src.get('osu_mutuals') || '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0);
            try { localStorage.setItem(OSU_MUTUALS_KEY, JSON.stringify({ user: Number(id), ids, at: Date.now() })); } catch { /* storage full: no marks */ }
        }
    }
    if (id || loginFailed) {
        params.delete('osu_login');
        params.delete('osu_login_name');
        params.delete('osu_login_token');
        params.delete('osu_mutuals');
        params.delete('osu_login_error');
        const qs = params.toString();
        history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : '') + (fromHash ? '' : location.hash));
        if (loginFailed) showShareToast(t('osu_login_fail'));
    }

    applyLoggedInOsuUser();

    // Track yourself once, so PP-change notifications work from session one.
    if (getLoggedInOsuUser()) setTimeout(() => { if (typeof maybeAutoTrackSelf === 'function') maybeAutoTrackSelf(); }, 1500);

    // First successful login on this device: if the collection is still empty,
    // offer to seed it from the visitor's own osu! profile (favourites +
    // most-played). Asked once — the toolbar button covers it after that.
    if (id && !localStorage.getItem('osu_profile_import_prompted')) {
        localStorage.setItem('osu_profile_import_prompted', '1');
        const col = getOsuCollection();
        if (OSU_MODES.every(m => col[m].length === 0)) {
            setTimeout(() => { if (confirm(t('osu_profile_import_confirm'))) importFromOsuProfile(); }, 500);
        }
    }
}

/* Signed proof of identity for the currently logged-in osu! user (see
   netlify/functions/_auth-token.js) — null for visitors who logged in before
   this existed, until they log in again. Only needed for actions that write
   public data under the visitor's name (collections-publish/unpublish). */
function getOsuAuthToken() {
    const user = getLoggedInOsuUser();
    return user && user.token ? user.token : null;
}

/* The signed auth token (netlify/functions/_auth-token.js) has a 30-day TTL,
   but the display login state (osu_logged_in_user) never expires — so a
   long-lived visitor still looks "logged in" while publish/unpublish 401.
   Decode the exp client-side so those flows can offer a re-login instead of
   a dead-end error. Malformed / missing -> treat as expired. */
function isOsuAuthTokenExpired() {
    const tok = getOsuAuthToken();
    if (!tok || tok.indexOf('.') < 0) return true;
    try {
        const b64 = tok.slice(0, tok.indexOf('.')).replace(/-/g, '+').replace(/_/g, '/');
        const payload = JSON.parse(atob(b64));
        return !payload.exp || Date.now() > payload.exp;
    } catch { return true; }
}

function osuReloginPrompt() {
    if (confirm(t('publish_relogin_prompt'))) {
        window.location.href = '/.netlify/functions/osu-login';
    }
}

/* ===== PP calculator + strain graph =====
   Recomputes stars/PP for arbitrary mods/accuracy and renders a difficulty-
   over-time curve, via the osu-pp function (rosu-pp-js parsing the raw .osu
   file server-side — the v1 API used elsewhere in this file has no mod-aware
   recalculation or strain data). */
function findOsuSetById(setId) {
    const col = getOsuCollection();
    for (const mode of OSU_MODES) {
        const found = col[mode].find(s => s.beatmapset_id === setId);
        if (found) return found;
    }
    return null;
}

const PP_MOD_GROUPS = {
    DT: ['DT', 'NC', 'HT'], NC: ['DT', 'NC', 'HT'], HT: ['DT', 'NC', 'HT'],
    EZ: ['EZ', 'HR'], HR: ['EZ', 'HR'],
    SD: ['SD', 'PF'], PF: ['SD', 'PF'],
};
const PP_MOD_LIST = ['EZ', 'HR', 'HD', 'HT', 'DT', 'NC', 'FL', 'SD', 'PF', 'NF'];

let ppCalcState = null;

function openPpCalcModal(setId, event) {
    if (event) event.stopPropagation();
    const set = findOsuSetById(setId);
    if (!set || !set.beatmaps.length) return;

    const hardest = set.beatmaps[set.beatmaps.length - 1];
    ppCalcState = { setId, beatmapId: hardest.beatmap_id, mods: new Set() };

    document.getElementById('pp-calc-title').textContent = `${set.artist} - ${set.title}`;
    document.getElementById('pp-calc-diff-select').innerHTML = set.beatmaps.map(b =>
        `<option value="${b.beatmap_id}" ${b.beatmap_id === hardest.beatmap_id ? 'selected' : ''}>${escHtml(b.version)} (${b.difficulty_rating.toFixed(2)}★)</option>`
    ).join('');

    document.getElementById('pp-calc-acc').value = 100;
    document.getElementById('pp-calc-combo').value = '';
    document.getElementById('pp-calc-miss').value = 0;
    document.getElementById('pp-calc-status').innerText = '';
    document.getElementById('pp-calc-result').style.display = 'none';
    document.getElementById('pp-calc-graph-wrap').style.display = 'none';
    document.getElementById('pp-calc-radar-wrap').style.display = 'none';
    document.getElementById('pp-calc-combo-label').style.display = 'none';
    renderPpCalcMods();

    document.getElementById('pp-calc-modal').style.display = 'flex';
}

function closePpCalcModal() {
    document.getElementById('pp-calc-modal').style.display = 'none';
}

function selectPpCalcDiff(beatmapIdStr) {
    if (!ppCalcState) return;
    ppCalcState.beatmapId = parseInt(beatmapIdStr);
    document.getElementById('pp-calc-status').innerText = '';
    document.getElementById('pp-calc-result').style.display = 'none';
    document.getElementById('pp-calc-graph-wrap').style.display = 'none';
    document.getElementById('pp-calc-radar-wrap').style.display = 'none';
    document.getElementById('pp-calc-combo-label').style.display = 'none';
}

function togglePpCalcMod(mod) {
    if (!ppCalcState) return;
    const group = PP_MOD_GROUPS[mod];
    if (ppCalcState.mods.has(mod)) {
        ppCalcState.mods.delete(mod);
    } else {
        if (group) group.forEach(m => ppCalcState.mods.delete(m));
        ppCalcState.mods.add(mod);
    }
    renderPpCalcMods();
    document.getElementById('pp-calc-result').style.display = 'none';
    document.getElementById('pp-calc-graph-wrap').style.display = 'none';
    document.getElementById('pp-calc-radar-wrap').style.display = 'none';
    document.getElementById('pp-calc-combo-label').style.display = 'none';
}

function renderPpCalcMods() {
    document.getElementById('pp-calc-mods-row').innerHTML = PP_MOD_LIST.map(mod =>
        `<button type="button" class="pp-calc-mod-chip ${ppCalcState.mods.has(mod) ? 'active' : ''}" onclick="togglePpCalcMod('${mod}')">${mod}</button>`
    ).join('');
}

async function osuPpFetch(beatmapId, mods, accList, combo, misses, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const params = new URLSearchParams({ id: beatmapId, mods, acc: accList.join(',') });
    if (combo !== undefined) params.set('combo', combo);
    if (misses !== undefined) params.set('misses', misses);
    let res;
    try {
        res = await fetch(`/.netlify/functions/osu-pp?${params.toString()}`, { signal: controller.signal });
    } catch (e) {
        if (e.name === 'AbortError') throw new Error(`${timeoutMs / 1000}s timeout`);
        throw e;
    } finally {
        clearTimeout(timer);
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
    return data;
}

async function runPpCalc() {
    if (!ppCalcState) return;
    const acc = parseFloat(document.getElementById('pp-calc-acc').value);
    const comboRaw = document.getElementById('pp-calc-combo').value.trim();
    const missRaw = document.getElementById('pp-calc-miss').value.trim();
    const status = document.getElementById('pp-calc-status');
    document.getElementById('pp-calc-result').style.display = 'none';
    document.getElementById('pp-calc-graph-wrap').style.display = 'none';
    document.getElementById('pp-calc-radar-wrap').style.display = 'none';
    document.getElementById('pp-calc-combo-label').style.display = 'none';

    if (!Number.isFinite(acc) || acc < 0 || acc > 100) {
        status.innerText = t('pp_calc_acc_invalid');
        status.style.color = '#ff5252';
        return;
    }
    const combo = comboRaw === '' ? undefined : parseInt(comboRaw, 10);
    const misses = missRaw === '' ? 0 : parseInt(missRaw, 10);
    if ((combo !== undefined && (!Number.isInteger(combo) || combo < 0)) || !Number.isInteger(misses) || misses < 0) {
        status.innerText = t('pp_calc_combo_invalid');
        status.style.color = '#ff5252';
        return;
    }

    status.innerText = t('pp_calc_calculating');
    status.style.color = '#c8a2e0';

    const accList = [...new Set([acc, 95, 98, 100])].sort((a, b) => a - b);
    const modsStr = [...ppCalcState.mods].join('');

    try {
        const data = await osuPpFetch(ppCalcState.beatmapId, modsStr, accList, combo, misses);
        status.innerText = '';
        renderPpCalcResult(data, combo, misses);
    } catch (e) {
        console.error('PP calc failed:', e);
        status.innerText = `${t('pp_calc_error')}${e.message ? ' (' + e.message + ')' : ''}`;
        status.style.color = '#ff5252';
    }
}

function strainChartSvg(values, sectionLengthMs) {
    const width = 600, height = 140;
    const padL = 6, padR = 6, padT = 10, padB = 20;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;
    const n = values.length;
    const maxV = Math.max(1, ...values);

    const xPos = i => padL + (n <= 1 ? 0 : (i / (n - 1)) * innerW);
    const yPos = v => padT + innerH - (v / maxV) * innerH;

    const pts = values.map((v, i) => `${xPos(i)},${yPos(v)}`).join(' ');
    const areaPts = `${padL},${padT + innerH} ${pts} ${padL + innerW},${padT + innerH}`;

    const totalSec = Math.round((n * sectionLengthMs) / 1000);
    const fmtTime = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

    const baseline = `<line x1="${padL}" y1="${padT + innerH}" x2="${padL + innerW}" y2="${padT + innerH}" class="trend-chart-grid" />`;
    const xLabels = `<text x="${padL}" y="${height - 4}" text-anchor="start" class="trend-chart-axis-label">0:00</text>
        <text x="${padL + innerW}" y="${height - 4}" text-anchor="end" class="trend-chart-axis-label">${fmtTime(totalSec)}</text>`;

    return `<svg viewBox="0 0 ${width} ${height}" class="strain-chart-svg" preserveAspectRatio="none">
        <polygon points="${areaPts}" class="strain-chart-fill" />
        <polyline points="${pts}" class="strain-chart-line" />
        ${baseline}${xLabels}
    </svg>`;
}

/* Five-axis radar/spider chart (AR/OD/CS/HP + ★) — same hand-rolled-SVG
   approach as strainChartSvg/hitErrorChartSvg above rather than pulling in
   a charting library for one shape. AR/OD/CS/HP are normalized against 11
   (the practical ceiling once HR/mod stacking pushes a stat past its
   nominal 0-10 range) and ★ against 10 (a generous top-difficulty
   reference) — an axis maxing out at the outer ring just means "at or
   past that reference", which is expected and fine for a handful of
   extreme maps rather than something the chart needs to accommodate
   exactly. */
function difficultyRadarSvg(attrs, stars) {
    const width = 260, height = 250;
    const cx = width / 2, cy = height / 2 - 4;
    const R = 82;
    const axes = [
        { label: 'AR', value: attrs.ar, max: 11 },
        { label: 'OD', value: attrs.od, max: 11 },
        { label: 'CS', value: attrs.cs, max: 11 },
        { label: 'HP', value: attrs.hp, max: 11 },
        { label: '★', value: stars, max: 10 },
    ];
    const n = axes.length;
    const angleFor = i => -Math.PI / 2 + (i / n) * Math.PI * 2;
    const pointFor = (i, frac) => [
        (cx + Math.cos(angleFor(i)) * R * frac).toFixed(2),
        (cy + Math.sin(angleFor(i)) * R * frac).toFixed(2),
    ];

    const rings = [0.25, 0.5, 0.75, 1].map(frac =>
        `<polygon points="${axes.map((_, i) => pointFor(i, frac).join(',')).join(' ')}" class="radar-ring" />`
    ).join('');
    const axisLines = axes.map((_, i) => {
        const [x, y] = pointFor(i, 1);
        return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" class="radar-axis-line" />`;
    }).join('');
    const valuePts = axes.map((ax, i) => pointFor(i, Math.max(0, Math.min(1, ax.value / ax.max))).join(',')).join(' ');
    const labels = axes.map((ax, i) => {
        const [x, y] = pointFor(i, 1.24);
        return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" class="radar-axis-label">${ax.label} ${ax.value.toFixed(1)}</text>`;
    }).join('');

    return `<svg viewBox="0 0 ${width} ${height}" class="difficulty-radar-svg">
        ${rings}${axisLines}
        <polygon points="${valuePts}" class="radar-value-fill" />
        ${labels}
    </svg>`;
}

function renderPpCalcResult(data, combo, misses) {
    const resultEl = document.getElementById('pp-calc-result');
    const comboLabel = document.getElementById('pp-calc-combo-label');
    if (comboLabel) {
        const comboStr = combo !== undefined ? `${Math.min(combo, data.maxCombo).toLocaleString()}x/${data.maxCombo.toLocaleString()}x` : t('pp_calc_combo_full', { max: data.maxCombo.toLocaleString() });
        const missStr = misses ? t('pp_calc_combo_misses', { n: misses }) : '';
        comboLabel.textContent = `${comboStr}${missStr}`;
        comboLabel.style.display = '';
    }

    const boxes = [`<div class="osu-stat"><div class="osu-stat-value">${data.stars.toFixed(2)}⭐</div><div class="osu-stat-label">${t('pp_calc_stars_label')}</div></div>`];
    Object.keys(data.pp).map(Number).sort((a, b) => a - b).forEach(acc => {
        boxes.push(`<div class="osu-stat"><div class="osu-stat-value">${Math.round(data.pp[acc])}pp</div><div class="osu-stat-label">${acc}%</div></div>`);
    });
    resultEl.innerHTML = boxes.join('');
    resultEl.style.display = 'grid';

    const graphWrap = document.getElementById('pp-calc-graph-wrap');
    if (data.strains && data.strains.values && data.strains.values.length) {
        graphWrap.innerHTML = `<div class="pp-calc-section-label">${t('pp_calc_strain_title')}</div>
            <div class="trend-chart-wrap">${strainChartSvg(data.strains.values, data.strains.sectionLength)}</div>`;
    } else {
        graphWrap.innerHTML = `<p class="osu-empty">${t('pp_calc_strain_unsupported')}</p>`;
    }
    graphWrap.style.display = 'block';

    const radarWrap = document.getElementById('pp-calc-radar-wrap');
    if (radarWrap && data.attrs) {
        radarWrap.innerHTML = `<div class="pp-calc-section-label">${t('pp_calc_radar_title')}</div>
            <div class="difficulty-radar-wrap">${difficultyRadarSvg(data.attrs, data.stars)}</div>`;
        radarWrap.style.display = 'block';
    }
}

/* ===== Shareable PNG cards =====
   Builds a themed card off-screen as real DOM/CSS (see .share-card in
   css/osu.css), rasterizes it with html-to-image, then downloads it as a
   PNG. Using real DOM instead of hand-rolled canvas drawing means the card
   markup can be restyled with plain CSS. Colors are fixed rather than
   theme-token-driven so an exported image looks the same regardless of the
   viewer's dark/light mode. */
function buildStatTile(value, label) {
    const tile = document.createElement('div');
    tile.className = 'osu-stat';
    const v = document.createElement('div');
    v.className = 'osu-stat-value';
    v.textContent = value;
    const l = document.createElement('div');
    l.className = 'osu-stat-label';
    l.textContent = label;
    tile.append(v, l);
    return tile;
}

function buildShareCard({ title, avatarUrl, name, sub, stats }) {
    const card = document.createElement('div');
    card.className = 'share-card';

    if (title) {
        const titleEl = document.createElement('div');
        titleEl.className = 'share-card-title';
        titleEl.textContent = title;
        card.appendChild(titleEl);
    }

    if (name) {
        const header = document.createElement('div');
        header.className = 'share-card-header';
        if (avatarUrl) {
            const img = document.createElement('img');
            img.className = 'share-card-avatar';
            img.src = avatarUrl;
            header.appendChild(img);
        }
        const info = document.createElement('div');
        const nameEl = document.createElement('div');
        nameEl.className = 'share-card-name';
        nameEl.textContent = name;
        info.appendChild(nameEl);
        if (sub) {
            const subEl = document.createElement('div');
            subEl.className = 'share-card-sub';
            subEl.textContent = sub;
            info.appendChild(subEl);
        }
        header.appendChild(info);
        card.appendChild(header);
    }

    const grid = document.createElement('div');
    grid.className = 'share-card-stats';
    stats.forEach(([label, value]) => grid.appendChild(buildStatTile(value, label)));
    card.appendChild(grid);

    const footer = document.createElement('div');
    footer.className = 'share-card-footer';
    footer.textContent = location.host;
    card.appendChild(footer);

    return card;
}

async function downloadShareCardPng(card, filename, doneMsg, failMsg) {
    document.body.appendChild(card);
    try {
        if (typeof htmlToImage === 'undefined') await ensureHtmlToImage();
        const dataUrl = await htmlToImage.toPng(card, { pixelRatio: 2, cacheBust: true });
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = filename;
        a.click();
        showShareToast(doneMsg);
    } catch (e) {
        console.error('Share card generation failed:', e);
        showShareToast(failMsg);
    } finally {
        card.remove();
    }
}

/* ===== 戰績卡 (owner 2026-12-13: layout B) =====
   產生戰績卡 opens a dialog first: the card (the player on the left, their 5 best scores with grade icons on the
   right), a mode switch, 複製圖片 / 下載 and ✕. Before, the card was put on the page for the seconds html-to-image
   took, half off-screen with no way to close it. Covers and the avatar come through the site's own osu-cover /
   osu-avatar (assets.ppy.sh sends no CORS headers, so a saved card would lose them); the grade icons are stable's
   default skin (assets/osu-resources, CC BY-NC 4.0). */
const STC_GRADE_IMG = { XH: 'XH', X: 'X', SH: 'SH', S: 'S', A: 'A', B: 'B', C: 'C', D: 'D' };
const STC_MODE_KEY = ['standard', 'taiko', 'catch', 'mania'];
const STC_MODE_NAME = ['osu!', 'Taiko', 'Catch', 'Mania'];
let stcReq = 0;

function stcGrade(rank) {
    const k = STC_GRADE_IMG[rank];
    return k ? `<img class="stc-grade" src="assets/osu-resources/skin-legacy/ranking-${k}@2x.png" alt="${escHtml(rank)}">` : '';
}
function stcCardHtml(u, mode, plays) {
    const n = (x) => (x != null && x !== '' ? Math.round(parseFloat(x)).toLocaleString('en-US') : '—');
    const hours = Math.round((parseInt(u.total_seconds_played, 10) || 0) / 3600);
    const ss = (parseInt(u.count_rank_ss, 10) || 0) + (parseInt(u.count_rank_ssh, 10) || 0);
    const sx = (parseInt(u.count_rank_s, 10) || 0) + (parseInt(u.count_rank_sh, 10) || 0);
    const a = parseInt(u.count_rank_a, 10) || 0;
    const pp = parseFloat(u.pp_raw) || 0;
    const rows = plays === null ? Array.from({ length: 5 }, () => '<div class="stc-play skel"></div>').join('')
        : !plays.length ? `<div class="stc-none">${escHtml(t('stc_no_plays'))}</div>`
        : plays.map((p, i) => {
            const bm = p.bm;
            const mods = decodeOsuMods(p.enabled_mods);
            return `<div class="stc-play"><div class="stc-cv" ${p.cover ? `style="background-image:linear-gradient(90deg, rgba(10, 8, 12, .84), rgba(10, 8, 12, .62)), url('${p.cover}')"` : ''}></div>
              <div class="stc-n">${i + 1}</div>${stcGrade(p.rank)}
              <div class="stc-t"><b>${escHtml(bm ? bm.title : `#${p.beatmap_id}`)}</b><span>${bm ? `[${escHtml(bm.version)}] · ` : ''}${calcOsuAccuracy(p, mode)}% · ${escHtml(String(p.maxcombo))}x</span></div>
              <div class="stc-mods">${mods.map((m) => `<i>${escHtml(m)}</i>`).join('')}</div>
              <div class="stc-pp">${n(p.pp)}<small>pp</small></div></div>`;
        }).join('');
    return `<div class="stc" id="stc-card">
      <div class="stc-l">
        <img class="stc-av" src="${osuAvatarUrl(u.user_id)}" alt="">
        <div class="stc-name">${escHtml(u.username)}</div>
        <div class="stc-sub">${u.country ? `<img class="stc-flag" src="${flagUrl(u.country)}" alt="">` : ''}<span>${escHtml(COUNTRY_NAMES[u.country] || u.country || '')}</span>
          <span class="stc-mode"><img src="assets/icons/mode-${STC_MODE_KEY[mode]}.svg" alt="">${STC_MODE_NAME[mode]}</span></div>
        <div class="stc-ppbig">${pp ? pp.toLocaleString('en-US', { maximumFractionDigits: 0 }) : '—'}<small>pp</small></div>
        <div class="stc-ranks"><div>${u.pp_rank ? '#' + n(u.pp_rank) : '—'}<span>${escHtml(t('osu_stat_global'))}</span></div>
          <div>${u.pp_country_rank ? '#' + n(u.pp_country_rank) : '—'}<span>${escHtml(t('stc_country_rank'))}</span></div></div>
        <div class="stc-grades">${[['X', 'SS', ss], ['S', 'S', sx], ['A', 'A', a]].map(([g, l, c]) => `<span class="stc-g">${stcGrade(g)}<em>${l}</em><b>${c.toLocaleString('en-US')}</b></span>`).join('')}</div>
        <div class="stc-mini">
          <div>${escHtml(t('osu_stat_accuracy'))} <b>${u.accuracy != null ? parseFloat(u.accuracy).toFixed(2) + '%' : '—'}</b></div>
          <div>${escHtml(t('games_stat_plays'))} <b>${n(u.playcount)}</b></div>
          <div>${escHtml(t('stc_playtime'))} <b>${hours.toLocaleString('en-US')} h</b></div>
          <div>${escHtml(t('stc_level'))} <b>${Math.floor(parseFloat(u.level) || 0)}</b></div></div>
      </div>
      <div class="stc-r"><div class="stc-rh"><span>🏅 ${escHtml(t('osu_top_title'))}</span><span>${STC_MODE_NAME[mode]} · Top 5</span></div>${rows}</div>
      <div class="stc-foot">${escHtml(location.host)} · Hanabi</div>
    </div>`;
}
function stcFit() {
    const body = document.querySelector('#stc-overlay .stc-body');
    if (!body) return;
    const k = Math.min(1, (window.innerWidth - 64) / 1200, (window.innerHeight - 150) / 630);
    body.style.setProperty('--k', String(Math.max(0.25, k)));
}
function closeStatsCard() {
    stcReq++;
    const o = document.getElementById('stc-overlay');
    if (o) o.remove();
    document.removeEventListener('keydown', stcEsc);
    window.removeEventListener('resize', stcFit);
}
function stcEsc(e) { if (e.key === 'Escape') closeStatsCard(); }
async function stcDataUrl(url) {
    try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const blob = await res.blob();
        return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(null); r.readAsDataURL(blob); });
    } catch { return null; }
}
async function stcRender(mode) {
    const o = document.getElementById('stc-overlay');
    const u = visitorModeData && visitorModeData[mode];
    if (!o) return;
    o.dataset.mode = mode;
    o.querySelectorAll('[data-stcm]').forEach((b) => b.classList.toggle('on', Number(b.dataset.stcm) === mode));
    const box = o.querySelector('.stc-box');
    if (!u) { box.innerHTML = `<div class="stc-none">${escHtml(t('stc_no_plays'))}</div>`; return; }
    box.innerHTML = stcCardHtml(u, mode, null);
    const req = ++stcReq;
    let plays = [];
    try {
        plays = (await osuFetch(`best=${u.user_id}&limit=5&m=${mode}`)) || [];
        const maps = await Promise.all(plays.map((p) => osuFetch(`b=${p.beatmap_id}`).catch(() => null)));
        plays = plays.map((p, i) => ({ ...p, bm: maps[i] && maps[i][0] }));
        // each cover as a data: URL. html-to-image caches images by their address without the query, so five
        // osu-cover?id=… covers all came out as the first one in the saved picture
        const covers = await Promise.all(plays.map((p) => (p.bm && p.bm.beatmapset_id ? stcDataUrl(`/.netlify/functions/osu-cover?id=${encodeURIComponent(p.bm.beatmapset_id)}`) : null)));
        plays = plays.map((p, i) => ({ ...p, cover: covers[i] }));
    } catch { plays = []; }
    if (req !== stcReq) return;
    box.innerHTML = stcCardHtml(u, mode, plays);
}
async function stcImage() {
    const card = document.getElementById('stc-card');
    if (!card) return null;
    if (typeof htmlToImage === 'undefined') await ensureHtmlToImage();
    return htmlToImage.toBlob(card, { pixelRatio: 2, cacheBust: true });
}
async function stcAct(kind) {
    const o = document.getElementById('stc-overlay');
    const msg = o && o.querySelector('.stc-msg');
    const btns = o ? o.querySelectorAll('.stc-act') : [];
    btns.forEach((b) => { b.disabled = true; });
    if (msg) msg.textContent = t('stc_making');
    try {
        const blob = await stcImage();
        if (!blob) throw new Error('no card');
        const u = visitorModeData[Number(o.dataset.mode)] || {};
        if (kind === 'copy') {
            if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw Object.assign(new Error('copy'), { copy: true });
            try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); } catch (e) { throw Object.assign(e, { copy: true }); }
            if (msg) msg.textContent = t('stc_copied');
        } else {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `osu-stats-${u.username || 'player'}-${STC_MODE_NAME[Number(o.dataset.mode)]}.png`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 10000);
            if (msg) msg.textContent = t('stats_card_done');
        }
    } catch (e) {
        console.error('stats card', e);
        if (msg) msg.textContent = e && e.copy ? t('stc_copy_fail') : t('stats_card_fail');
    } finally { btns.forEach((b) => { b.disabled = false; }); }
}
function downloadVisitorStatsCard() {
    if (!visitorModeData || !visitorModeData[visitorCurrentMode]) return;
    closeStatsCard();
    const o = document.createElement('div');
    o.id = 'stc-overlay';
    o.className = 'stc-overlay';
    o.innerHTML = `<div class="stc-dlg" role="dialog" aria-modal="true">
        <div class="stc-head"><b>📸 ${escHtml(t('stats_card_btn'))}</b>
          <div class="stc-seg">${STC_MODE_NAME.map((nm, m) => (visitorModeData[m] ? `<button data-stcm="${m}"><img src="assets/icons/mode-${STC_MODE_KEY[m]}.svg" alt="">${nm}</button>` : '')).join('')}</div>
          <button class="stc-x" title="${escHtml(t('close_label'))}" aria-label="${escHtml(t('close_label'))}">✕</button></div>
        <div class="stc-body"><div class="stc-box"></div></div>
        <div class="stc-foot2"><span class="stc-msg"></span><button class="btn stc-act" data-stca="copy">${escHtml(t('stc_copy'))}</button><button class="btn pink stc-act" data-stca="dl">${escHtml(t('stc_download'))}</button></div>
      </div>`;
    o.addEventListener('click', (e) => {
        if (e.target === o || e.target.closest('.stc-x')) return closeStatsCard();
        const m = e.target.closest('[data-stcm]'); if (m) return stcRender(Number(m.dataset.stcm));
        const a = e.target.closest('[data-stca]'); if (a) stcAct(a.dataset.stca);
    });
    document.body.appendChild(o);
    document.addEventListener('keydown', stcEsc);
    window.addEventListener('resize', stcFit);
    stcFit();
    stcRender(visitorCurrentMode);
}

/* ===== Shareable collection card =====
   Same off-screen html-to-image approach as the PP stats card above, but
   summarizing the local Beatmap collection instead of an osu! profile —
   purely derived from localStorage, no API calls needed. */
async function downloadCollectionShareCard() {
    const col = getOsuCollection();
    const seen = new Set();
    const allSets = OSU_MODES.flatMap(m => col[m]).filter(s => {
        if (seen.has(s.beatmapset_id)) return false;
        seen.add(s.beatmapset_id);
        return true;
    });
    if (allSets.length === 0) {
        showShareToast(t('osu_share_link_empty'));
        return;
    }

    const allRatings = allSets.flatMap(s => s.beatmaps.map(b => b.difficulty_rating)).filter(r => r > 0);
    const avgRating = allRatings.length ? allRatings.reduce((a, b) => a + b, 0) / allRatings.length : 0;
    const maxRating = allRatings.length ? Math.max(...allRatings) : 0;
    const favCount = getOsuFavorites().filter(id => allSets.some(s => s.beatmapset_id === id)).length;

    const card = buildShareCard({
        title: t('collection_card_title'),
        stats: [
            [t('osu_stats_total'), allSets.length],
            [t('osu_fav'), favCount],
            [t('osu_stats_avg_rating'), avgRating.toFixed(2) + '⭐'],
            [t('osu_stats_max_rating'), maxRating.toFixed(2) + '⭐'],
        ],
    });
    await downloadShareCardPng(card, `osu-collection-${Date.now()}.png`, t('collection_card_done'), t('collection_card_fail'));
}
