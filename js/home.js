/* ===== 首頁 (index.html #page-home) =====
   The landing page, after osu-web's signed-in home: a greeting with what
   changed, the tracked players, maps matching your smart categories, and
   the latest tournaments and osu! news. Everything here reuses data the
   site already has (collection, PP history, tracked players, the catalog,
   the news and wyBin endpoints); this file only lays it out.

   The "new maps" row needs the ~2 MB catalog, so it appears only for a
   visitor with a smart (dynamic) category, and only loads once the row is
   on screen. Without one, the 熱門新曲 row below already covers new songs. */

let homeLoaded = false;

function ensureHomeLoaded() {
    renderHomeHero();
    renderHomeTracked();
    renderHomeApp();
    renderHomeEvent();
    if (homeLoaded) return;
    homeLoaded = true;
    loadHomeNews();
    loadHomeTournaments();
    setupHomeNewMaps();
}

function homeCollectionSets() {
    const col = getOsuCollection();
    const seen = new Set();
    return OSU_MODES.flatMap((m) => col[m] || []).filter((s) => !seen.has(s.beatmapset_id) && seen.add(s.beatmapset_id));
}

function renderHomeHero() {
    const el = document.getElementById('home-hero');
    if (!el) return;
    const user = typeof getLoggedInOsuUser === 'function' ? getLoggedInOsuUser() : null;
    const sets = homeCollectionSets();
    const cats = typeof getOsuCategories === 'function' ? getOsuCategories().length : 0;

    let ppLine = '';
    if (user && user.id && typeof getPpHistory === 'function') {
        const history = getPpHistory(ppHistoryKeyFor(user.id));
        if (history.length) {
            const latest = history[history.length - 1];
            const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
            const base = [...history].reverse().find((h) => h.date <= weekAgo);
            const d = base ? Math.round(latest.pp - base.pp) : 0;
            ppLine = `<span>${escHtml(t('home_pp_total', { pp: Math.round(latest.pp).toLocaleString() }))}</span>`
                + (d ? ` · <span class="${d > 0 ? 'home-up' : 'home-down'}">${escHtml(t('home_pp_week', { d: (d > 0 ? '+' : '') + d.toLocaleString() }))}</span>` : '');
        }
    }

    const avatar = user && user.id
        ? `<img class="home-hero-avatar" src="${osuAvatarUrl(user.id)}" alt="" onerror="this.style.visibility='hidden';">`
        : ''; // a guest has no avatar: no empty placeholder square
    const hello = user && user.id
        ? t('home_hello', { name: user.username || ('#' + user.id) })
        : t('home_hello_guest');
    const summary = sets.length ? t('home_summary', { n: sets.length.toLocaleString(), c: cats }) : t('home_summary_empty');
    const cta = user && user.id
        ? `<button type="button" class="btn" onclick="switchTab('collection')">${escHtml(t(sets.length ? 'home_continue' : 'home_start'))}</button>`
        : `<a class="btn" href="/.netlify/functions/osu-login">${escHtml(t('osu_login_btn'))}</a>`;

    el.innerHTML = `${avatar}
        <div class="home-hero-text">
            <p class="home-hello">${escHtml(hello)}</p>
            <p class="home-summary">${escHtml(summary)}</p>
            ${ppLine ? `<p class="home-pp">${ppLine}</p>` : ''}
        </div>
        ${cta}`;
}

function renderHomeTracked() {
    const el = document.getElementById('home-tracked');
    if (!el) return;
    const list = typeof getTrackedPlayers === 'function' ? getTrackedPlayers() : [];
    if (!list.length) {
        el.innerHTML = `<p class="home-empty">${escHtml(t('tracked_players_empty'))}</p>`;
        return;
    }
    el.innerHTML = list.slice(0, 5).map((p) => `
        <button type="button" class="home-list-row" onclick="switchTab('lookup');loadVisitorProfileById('${String(p.id).replace(/\D/g, '')}', false)">
            <img class="home-list-av" src="${osuAvatarUrl(p.id)}" alt="" onerror="this.style.visibility='hidden';">
            <span class="home-list-main">${escHtml(p.username || ('#' + p.id))}</span>
            <span class="home-list-side">${Math.round(p.lastPp || 0).toLocaleString()}pp</span>
        </button>`).join('');
}

async function loadHomeNews() {
    const el = document.getElementById('home-news');
    if (!el) return;
    const render = (items) => {
        el.innerHTML = items.length
            ? items.slice(0, 3).map((n) => `
                <a class="home-list-row" href="${OSU_NEWS_PAGE_BASE}${encodeURIComponent(n.slug || '')}" target="_blank" rel="noopener noreferrer">
                    <span class="home-list-main">${escHtml(n.title || '')}</span>
                    <span class="home-list-side">${escHtml((n.published_at || '').slice(0, 10))}</span>
                </a>`).join('')
            : `<p class="home-empty">${escHtml(t('updates_load_fail'))}</p>`;
    };
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(OSU_NEWS_CACHE_KEY) || 'null'); } catch { cached = null; }
    if (Array.isArray(cached) && cached.length) render(cached);
    else el.innerHTML = `<p class="home-empty">${escHtml(t('updates_loading'))}</p>`;
    try {
        const res = await fetch(OSU_NEWS_FUNCTION_URL);
        if (!res.ok) throw new Error('bad response');
        const items = ((await res.json()).news_posts || []).slice(0, 20);
        try { localStorage.setItem(OSU_NEWS_CACHE_KEY, JSON.stringify(items)); } catch { /* full */ }
        render(items);
    } catch {
        if (!cached) render([]);
    }
}

async function loadHomeTournaments() {
    const el = document.getElementById('home-tournaments');
    if (!el) return;
    const render = (raw) => {
        const items = (raw || []).map(normalizeWybinTournament).slice(0, 4);
        el.innerHTML = items.length
            ? items.map((it) => `
                <a class="home-list-row" href="${escHtml(it.url)}" target="_blank" rel="noopener noreferrer">
                    <span class="home-list-main">${escHtml(it.title)}</span>
                    <span class="home-list-side">${it.meta || escHtml(it.date)}</span>
                </a>`).join('')
            : `<p class="home-empty">${escHtml(t('updates_load_fail'))}</p>`;
    };
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(WYBIN_TOURNAMENTS_CACHE_KEY) || 'null'); } catch { cached = null; }
    if (Array.isArray(cached) && cached.length) render(cached);
    else el.innerHTML = `<p class="home-empty">${escHtml(t('updates_loading'))}</p>`;
    try {
        const res = await fetch(WYBIN_TOURNAMENTS_FUNCTION_URL);
        if (!res.ok) throw new Error('bad response');
        const items = (await res.json()).items || [];
        try { localStorage.setItem(WYBIN_TOURNAMENTS_CACHE_KEY, JSON.stringify(items)); } catch { /* full */ }
        render(items);
    } catch {
        if (!cached) render([]);
    }
}

/* Newest ranked maps matching the visitor's first smart category: the same
   query the category's own refresh runs (js/osu.js refreshSmartCategory). */
function setupHomeNewMaps() {
    const box = document.getElementById('home-new');
    if (!box || typeof getSmartCategories !== 'function' || typeof catalogFetchLocal !== 'function') return;
    const smart = Object.entries(getSmartCategories()).find(([, meta]) => meta && meta.facet);
    if (!smart) return;
    const [catId, meta] = smart;
    const cat = (getOsuCategories() || []).find((c) => c.id === catId);
    const label = (cat && cat.name) || meta.label || '';
    box.hidden = false;
    document.getElementById('home-new-title').textContent = t('home_new_for_cat', { label });
    document.getElementById('home-new-sub').textContent = t('home_new_sub');
    const grid = document.getElementById('home-new-maps');
    grid.innerHTML = `<p class="home-empty">${escHtml(t('gallery_loading'))}</p>`;

    const load = async () => {
        try {
            const params = new URLSearchParams({ sort: 'ranked_desc', page: '0', pageSize: '6' });
            params.set(meta.facet.type, meta.facet.value);
            if (meta.mode) params.set('mode', String(meta.mode));
            const data = await catalogFetchLocal(params);
            const have = new Set(homeCollectionSets().map((s) => s.beatmapset_id));
            const items = (data.items || []).slice(0, 6);
            grid.innerHTML = items.length
                ? items.map((item) => catalogCardHtml(item, have)).join('')
                : `<p class="home-empty">${escHtml(t('catalog_empty'))}</p>`;
        } catch {
            grid.innerHTML = `<p class="home-empty">${escHtml(t('updates_load_fail'))}</p>`;
        }
    };
    if (typeof IntersectionObserver !== 'function') { load(); return; }
    const io = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: '200px' });
    io.observe(box);
}

/* Language switch (js/main.js refreshDynamicContent): redraw the parts of
   首頁 built from t() strings. News and tournament rows are the sources'
   own titles, so they stay as they are. */
function refreshHomeLocalized() {
    if (!homeLoaded) return;
    renderHomeHero();
    renderHomeTracked();
    renderHomeApp();
    renderHomeEvent();
    const box = document.getElementById('home-new');
    if (box && !box.hidden) {
        const smart = Object.entries(getSmartCategories()).find(([, meta]) => meta && meta.facet);
        if (smart) {
            const cat = (getOsuCategories() || []).find((c) => c.id === smart[0]);
            document.getElementById('home-new-title').textContent = t('home_new_for_cat', { label: (cat && cat.name) || smart[1].label || '' });
            document.getElementById('home-new-sub').textContent = t('home_new_sub');
        }
    }
}

/* The desktop app's download strip (owner 2026-12-13, layout B): under the hero, closable (remembered).
   Not inside the app itself, not on phones; on a Mac / Linux computer it says the app is Windows-only.
   The link always serves the newest release (the installer keeps one name, see desktop/package.json). */
const HOME_APP_URL = 'https://github.com/hanabirn/osu-collection-hanabi/releases/latest/download/Hanabi-Setup.exe';
const HOME_APP_HIDE_KEY = 'home_app_hidden';
function renderHomeApp() {
    const box = document.getElementById('home-app');
    if (!box) return;
    let hidden = false;
    try { hidden = localStorage.getItem(HOME_APP_HIDE_KEY) === '1'; } catch { /* private mode */ }
    const ua = navigator.userAgent || '';
    const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
    if (hidden || window.osuDesktop || phone) { box.hidden = true; box.innerHTML = ''; return; }
    const windows = /Windows/i.test(ua);
    const win = '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M0 2.3 6.5 1.4v6.2H0zM7.3 1.3 16 0v7.6H7.3zM0 8.4h6.5v6.2L0 13.7zM7.3 8.4H16V16l-8.7-1.2z"/></svg>';
    box.innerHTML = `<div class="home-app-ic" aria-hidden="true">🎆</div>
      <div class="home-app-tx"><b>${escHtml(t('home_app_title'))}</b>
        <div class="home-app-fe">${['home_app_f1', 'home_app_f2', 'home_app_f3'].map((k) => `<i>${escHtml(t(k))}</i>`).join('')}</div>
        ${windows ? `<small class="home-app-warn">ⓘ ${escHtml(t('home_app_warn'))}</small>` : ''}</div>
      <div class="home-app-go">${windows
        ? `<a class="home-app-btn" href="${HOME_APP_URL}" rel="noopener">${win}${escHtml(t('home_app_dl'))}</a><small>${escHtml(t('home_app_req'))}</small>`
        : `<small class="home-app-only">${win} ${escHtml(t('home_app_win_only'))}</small>`}</div>
      <button type="button" class="home-app-x" title="${escHtml(t('home_app_hide'))}" aria-label="${escHtml(t('home_app_hide'))}">✕</button>`;
    box.querySelector('.home-app-x').onclick = () => {
        try { localStorage.setItem(HOME_APP_HIDE_KEY, '1'); } catch { /* private mode */ }
        box.hidden = true;
    };
    box.hidden = false;
}

/* The server event's sign-up banner (owner 2026-12-17, layout A): top of 首頁 while sign-up is open, with a
   countdown; closable per season. The nav's 活動 item gets a 報名中 badge for the same time (layout B).
   Times come from the event's own data (event-results: start, roundDays; sign-up ends with round 1). */
const HOME_EVENT_HIDE_KEY = 'home_event_hidden';
let homeEventData = null;
let homeEventLoading = null;
let homeEventTimer = null;
function homeEventInfo() {
    if (homeEventData || homeEventLoading) return homeEventLoading;
    homeEventLoading = fetch('/.netlify/functions/event-results?mode=osu&group=A')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
            if (d && d.start && d.roundDays && !d.test) {
                const n = parseInt(String(d.season || '').replace(/\D/g, ''), 10) || 1;
                homeEventData = { season: String(d.season || 's' + n), n, rounds: d.rounds || 7, days: d.roundDays, end: d.start + d.roundDays * 864e5 - 1 };
            }
            homeEventLoading = null;
            renderHomeEvent();
        })
        .catch(() => { homeEventLoading = null; });
    return homeEventLoading;
}
function homeEventOpen() { return !!homeEventData && Date.now() <= homeEventData.end; }
function homeEventGo(view) {
    try { sessionStorage.setItem('hanabi-event-place', JSON.stringify({ view })); } catch { /* private mode */ }
    switchTab('event');
}
function renderHomeEvent() {
    const nav = document.querySelector('#site-nav .site-nav-event');
    if (!homeEventData) { homeEventInfo(); return; }
    const open = homeEventOpen();
    if (nav) {
        nav.querySelector('.site-nav-badge')?.remove();
        if (open) nav.insertAdjacentHTML('beforeend', `<i class="site-nav-badge">${escHtml(t('nav_event_open'))}</i>`);
    }
    const box = document.getElementById('home-event');
    if (!box) return;
    let hidden = false;
    try { hidden = localStorage.getItem(HOME_EVENT_HIDE_KEY) === homeEventData.season; } catch { /* private mode */ }
    clearInterval(homeEventTimer);
    if (!open || hidden) { box.hidden = true; box.innerHTML = ''; return; }
    const E = homeEventData;
    const left = () => {
        const s = Math.max(0, Math.floor((E.end - Date.now()) / 1000));
        return t('home_event_cd', { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60) });
    };
    const e = new Date(E.end + 1);
    const p2 = (x) => String(x).padStart(2, '0');
    const date = `${e.getUTCMonth() + 1}/${e.getUTCDate() - (e.getUTCHours() || e.getUTCMinutes() ? 0 : 1)} ${e.getUTCHours() || e.getUTCMinutes() ? p2(e.getUTCHours()) + ':' + p2(e.getUTCMinutes()) : '23:59'} UTC`;
    box.innerHTML = `<div class="home-event-ic" aria-hidden="true">🏁</div>
      <div class="home-event-tx"><b>${escHtml(t('home_event_title', { n: E.n }))}<small>${escHtml(t('home_event_free'))}</small></b>
        <span>${escHtml(t('home_event_sub', { rounds: E.rounds, days: E.days }))}</span></div>
      <div class="home-event-cd"><b>${escHtml(left())}</b><small>${escHtml(t('home_event_ends', { date }))}</small></div>
      <div class="home-event-go"><button type="button" class="home-event-btn">${escHtml(t('home_event_join'))}</button>
        <button type="button" class="home-event-btn ghost">${escHtml(t('home_event_info'))}</button></div>
      <button type="button" class="home-app-x home-event-x" title="${escHtml(t('home_event_hide'))}" aria-label="${escHtml(t('home_event_hide'))}">✕</button>`;
    const [join, info] = box.querySelectorAll('.home-event-btn');
    join.onclick = () => homeEventGo('info');
    info.onclick = () => homeEventGo('info');
    box.querySelector('.home-event-x').onclick = () => {
        try { localStorage.setItem(HOME_EVENT_HIDE_KEY, E.season); } catch { /* private mode */ }
        box.hidden = true;
        clearInterval(homeEventTimer);
    };
    homeEventTimer = setInterval(() => {
        if (!homeEventOpen()) { renderHomeEvent(); return; }
        const b = box.querySelector('.home-event-cd b');
        if (b) b.textContent = left();
    }, 30000);
    box.hidden = false;
}
