/* ===== Maintenance banner =====
   Manual on/off switch for a site-wide "we're mid-change" notice — flip
   MAINTENANCE_BANNER_ENABLED to true and redeploy to show it, flip back to
   false when done. A visitor who closes it won't see it again (tracked in
   localStorage, not sessionStorage — the point is not re-nagging them on
   their next visit, not just for the rest of this tab). The key has a
   version suffix so a *new* maintenance notice later can reset everyone's
   dismissal just by bumping it, without needing new code elsewhere. */
const MAINTENANCE_BANNER_ENABLED = false;
const MAINTENANCE_BANNER_DISMISSED_KEY = 'maintenance_banner_dismissed_v1';

function initMaintenanceBanner() {
    if (!MAINTENANCE_BANNER_ENABLED) return;
    if (localStorage.getItem(MAINTENANCE_BANNER_DISMISSED_KEY) === '1') return;
    const banner = document.getElementById('maintenance-banner');
    if (banner) banner.style.display = 'flex';
}

function dismissMaintenanceBanner() {
    localStorage.setItem(MAINTENANCE_BANNER_DISMISSED_KEY, '1');
    const banner = document.getElementById('maintenance-banner');
    if (banner) banner.style.display = 'none';
}

/* ===== Sections =====
   Sixteen pages grouped into five sections plus 更多, after osu-web: the
   slim header picks a section, the section band under it picks a page.
   A sub-tab with `choices` covers two pages that do the same job (世界盃 /
   社群 pools, skin screenshots / my skins); the band shows a switch between
   them. Pages keep their own ids, so switchTab() and every deep link work
   as before. */
const SITE_SECTIONS = [
    { id: 'home', label: 'nav_home', tabs: [{ tab: 'home', label: 'nav_home' }] },
    // 統計 and 工具 open things rather than pages: an `action` runs instead of switching.
    { id: 'collection', label: 'nav_collection', tabs: [
        { tab: 'collection', label: 'nav_my_collection' },
        { action: 'openStatsDashboardModal()', label: 'col_stats' },
        { action: 'openClearProgressModal()', label: 'col_clear' },
        { action: 'openCollectionToolsMenu()', label: 'col_tools' },
    ] },
    { id: 'explore', label: 'nav_explore', tabs: [
        { tab: 'catalog', label: 'nav_catalog' },
        { tab: 'map-types', label: 'nav_map_types' },
        { tab: 'public-collections', label: 'nav_public_collections' },
        { tab: 'mappools', label: 'nav_pools', choices: [['mappools', 'nav_pools_wc'], ['cmpool', 'nav_pools_community']] },
        { tab: 'skin-screenshots', label: 'nav_skins', choices: [['skin-screenshots', 'nav_skin_screenshots'], ['skins', 'nav_my_skins']] },
    ] },
    { id: 'player', label: 'nav_player', tabs: [{ tab: 'lookup', label: 'nav_lookup' }, { tab: 'tournaments', label: 'nav_tournaments' }, { tab: 'mp', label: 'nav_mp' }] },
    { id: 'replay', label: 'nav_replay_section', tabs: [{ tab: 'replay', label: 'nav_replay' }] },
    // the server event has its own place in the bar (owner 2026-12-17: under 社群 nobody found it); js/home.js badges it
    { id: 'event', label: 'nav_event_section', tabs: [{ tab: 'event', label: 'nav_event' }] },
    // its own place too (owner 2026-12-27)
    { id: 'gacha', label: 'nav_gacha_section', tabs: [{ tab: 'gacha', label: 'nav_gacha' }] },
    // 私訊 lives inside the chat page's sidebar now (switchTab maps 'dm' to 'chat').
    { id: 'community', label: 'nav_community', tabs: [{ tab: 'chat', label: 'nav_chat' }, { tab: 'servers', label: 'nav_servers' }] },
    { id: 'more', label: 'nav_more', tabs: [
        { tab: 'howto', label: 'nav_howto' }, { tab: 'updates', label: 'nav_updates' }, { tab: 'changelog', label: 'nav_changelog' },
        { tab: 'resources', label: 'nav_resources' },
        { tab: 'bbcode', label: 'nav_bbcode' }, { tab: 'feedback', label: 'nav_feedback' },
    ] },
];
const lastTabInSection = {};
let currentSiteTab = null;
/* Labels come from t(), so a language switch redraws the band (js/i18n.js applyLang). */
function refreshSectionBand() { if (currentSiteTab) renderSectionBand(currentSiteTab); buildNavDropdowns(); }

function sectionOfTab(tab) {
    for (const sec of SITE_SECTIONS) {
        for (const st of sec.tabs) {
            if (st.tab && (st.tab === tab || (st.choices && st.choices.some(([c]) => c === tab)))) return { sec, st };
        }
    }
    return { sec: SITE_SECTIONS[0], st: SITE_SECTIONS[0].tabs[0] };
}

/* The top menu's dropdowns (as on osu.ppy.sh): hovering or focusing a section
   opens its pages under it — from SITE_SECTIONS, so they match the band — with
   sub-choices indented and actions (統計, 工具…) run in place. Rebuilt on a
   language switch (refreshSectionBand). Phones use the ☰ drawer instead. */
function buildNavDropdowns() {
    document.querySelectorAll('#site-nav .site-nav-sec').forEach((btn) => {
        const sec = SITE_SECTIONS.find((x) => x.id === btn.dataset.section);
        let wrap = btn.parentElement.classList.contains('site-nav-item') ? btn.parentElement : null;
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.className = 'site-nav-item';
            btn.replaceWith(wrap);
            wrap.appendChild(btn);
        }
        wrap.querySelector('.site-nav-drop')?.remove();
        if (!sec || sec.tabs.length < 2) return;
        const items = [];
        for (const tb of sec.tabs) {
            if (tb.action) items.push(`<button type="button" role="menuitem" onclick="${tb.action}; closeNavDropdowns()">${escHtml(t(tb.label))}</button>`);
            else {
                items.push(`<button type="button" role="menuitem" onclick="switchTab('${tb.tab}'); closeNavDropdowns()">${escHtml(t(tb.label))}</button>`);
                for (const [tab, label] of tb.choices || []) items.push(`<button type="button" role="menuitem" class="is-sub" onclick="switchTab('${tab}'); closeNavDropdowns()">${escHtml(t(label))}</button>`);
            }
        }
        const drop = document.createElement('div');
        drop.className = 'site-nav-drop';
        drop.setAttribute('role', 'menu');
        drop.innerHTML = items.join('');
        wrap.appendChild(drop);
    });
    if (typeof renderHomeEvent === 'function') renderHomeEvent(); // the 活動 item's 報名中 badge (js/home.js)
}
// after a pick: the pointer is still over the menu, so close it until it leaves
function closeNavDropdowns() {
    document.querySelectorAll('#site-nav .site-nav-item').forEach((w) => {
        w.classList.add('is-closed');
        w.addEventListener('mouseleave', () => w.classList.remove('is-closed'), { once: true });
    });
    if (document.activeElement && document.activeElement.closest('#site-nav')) document.activeElement.blur();
}

function goSection(id) {
    const sec = SITE_SECTIONS.find((s) => s.id === id) || SITE_SECTIONS[0];
    switchTab(lastTabInSection[id] || sec.tabs.find((x) => x.tab).tab);
}

/* 首頁, not signed in: what the site is, in one line, and the three things
   most people come for. Lives in the band's empty space above the title
   (the band is tall on 首頁 for the banner). Signed-in visitors already
   know the site and see their own banner instead. */
function renderHomeIntro(onHome) {
    const band = document.getElementById('section-band');
    const inner = band && band.querySelector('.section-band-in');
    if (!inner) return;
    const user = typeof getLoggedInOsuUser === 'function' ? getLoggedInOsuUser() : null;
    const show = onHome && !(user && user.id);
    band.classList.toggle('has-intro', show);
    let el = document.getElementById('home-intro');
    if (!show) { if (el) el.remove(); return; }
    if (!el) {
        el = document.createElement('div');
        el.id = 'home-intro';
        el.className = 'home-intro';
        inner.insertBefore(el, inner.firstChild);
    }
    el.innerHTML = `<p class="home-intro-title">${escHtml(t('home_intro_title'))}</p>
        <p class="home-intro-sub">${escHtml(t('home_intro_sub'))}</p>
        <div class="home-intro-actions">
            <button type="button" class="btn" onclick="switchTab('collection')">${escHtml(t('home_intro_collect'))}</button>
            <button type="button" class="btn btn-ghost" onclick="switchTab('lookup')">${escHtml(t('home_intro_pp'))}</button>
            <button type="button" class="btn btn-ghost" onclick="switchTab('catalog')">${escHtml(t('home_intro_maps'))}</button>
        </div>`;
}

/* 使用手冊: one group at a time. The choice is an attribute on the
   container, so it survives the language switch replacing the manual's
   HTML (data-i18n sets innerHTML only). */
function showHowtoGroup(group) {
    const manual = document.querySelector('#page-howto .howto-manual');
    if (!manual) return;
    // 影片教學 is its own view (js/howto-video.js); the text groups share the manual
    const video = group === 'howto-video';
    const box = document.getElementById('howto-video');
    manual.hidden = video;
    if (box) box.hidden = !video;
    if (video && typeof ensureHowtoVideos === 'function') ensureHowtoVideos();
    else document.getElementById('hv-video')?.pause();
    if (!video) manual.dataset.group = group;
    document.querySelectorAll('#page-howto .howto-jumpnav [data-group]').forEach((b) => {
        const on = b.dataset.group === group;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', String(on));
    });
    const search = document.getElementById('howto-search');
    if (search && search.value) { search.value = ''; filterHowto(''); }
}

/* Search across every group: rows (.howto-feat) and page entries
   (.howto-tab) that don't mention the words are hidden; while searching,
   all groups show so a match in another group isn't missed. */
function filterHowto(query) {
    const manual = document.querySelector('#page-howto .howto-manual');
    if (!manual) return;
    const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    manual.classList.toggle('is-searching', words.length > 0);
    // Latin words match from the start of a word ("pp" finds "PP", not "App");
    // CJK text has no word breaks, so it matches anywhere.
    const tests = words.map((w) => (/^[a-z0-9]+$/.test(w) ? new RegExp(`(^|[^a-z0-9])${w}`) : null));
    const has = (text, i) => (tests[i] ? tests[i].test(text) : text.includes(words[i]));
    const hit = (el) => { const s = el.textContent.toLowerCase(); return words.every((w, i) => has(s, i)); };
    let any = false;
    manual.querySelectorAll('.howto-group').forEach((group) => {
        let groupHit = false;
        group.querySelectorAll('.howto-feat').forEach((row) => {
            const show = !words.length || hit(row);
            row.hidden = !show;
            if (show) groupHit = true;
        });
        group.querySelectorAll('.howto-tab').forEach((tab) => {
            // a matching entry title/description shows the whole entry;
            // otherwise only its matching rows (set above) show
            const head = [...tab.querySelectorAll('.howto-tab-title, .howto-tab-desc')].map((e) => e.textContent.toLowerCase()).join(' ');
            const headHit = words.length > 0 && words.every((w, i) => has(head, i));
            const rows = [...tab.querySelectorAll('.howto-feat')];
            if (headHit) rows.forEach((r) => { r.hidden = false; });
            const show = !words.length || headHit || rows.some((r) => !r.hidden);
            tab.hidden = !show;
            if (show) groupHit = true;
        });
        group.hidden = words.length > 0 && !groupHit;
        if (groupHit) any = true;
    });
    const empty = document.getElementById('howto-search-empty');
    if (empty) empty.hidden = !words.length || any;
}

function renderSectionBand(tab) {
    const { sec, st } = sectionOfTab(tab);
    currentSiteTab = tab;
    lastTabInSection[sec.id] = tab;
    document.documentElement.dataset.siteSection = sec.id;
    document.querySelectorAll('#site-nav .site-nav-sec').forEach((b) => {
        const on = b.dataset.section === sec.id;
        b.classList.toggle('active', on);
        if (on) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    });
    const title = document.getElementById('section-band-title');
    const tabs = document.getElementById('section-band-tabs');
    const extra = document.getElementById('section-band-extra');
    if (!title || !tabs || !extra) return;
    title.textContent = t(sec.label);
    tabs.innerHTML = sec.tabs.length > 1
        ? sec.tabs.map((x) => {
            const on = x === st;
            const run = x.action || `switchTab('${x.tab}')`;
            return `<button type="button" class="section-band-tab${on ? ' active' : ''}"${on ? ' aria-current="page"' : ''} onclick="${run}">${escHtml(t(x.label))}</button>`;
        }).join('')
        : '';
    // 收藏's numbers and difficulty spread sit in the band (#osu-stats-panel is
    // moved, not copied, so renderOsuStats() keeps updating it); park the
    // panel in its hero again before the band is redrawn for another section.
    const stats = document.getElementById('osu-stats-panel');
    const statsHome = document.getElementById('collection-hero-v2');
    if (stats && statsHome && stats.parentElement === extra) statsHome.appendChild(stats);
    extra.innerHTML = st.choices
        ? `<div class="section-band-choice" role="group" aria-label="${escHtml(t(st.label))}">${st.choices.map(([c, label]) =>
            `<button type="button"${c === tab ? ' class="active" aria-pressed="true"' : ' aria-pressed="false"'} onclick="switchTab('${c}')">${escHtml(t(label))}</button>`).join('')}</div>`
        : '';
    if (sec.id === 'collection' && stats) extra.appendChild(stats);
    renderHomeIntro(sec.id === 'home');
    // the header is as wide as this page (--page-max differs by page): fit the links again
    if (typeof queueFitSiteHeader === 'function') queueFitSiteHeader();
    if (typeof updateBandRotator === 'function') updateBandRotator(sec.id);
}

/* ===== 社群 ===== */
/* The bot's invite link (Discord Developer Portal > the app > OAuth2 >
   URL Generator, scope bot + applications.commands). Empty: the button stays
   hidden rather than pointing somewhere wrong. */
// View Channels + Send Messages + Embed Links + Read Message History (1024+2048+16384+65536);
// /collect-channel reads history, /follow and the gallery post embeds.
const DISCORD_BOT_INVITE_URL = 'https://discord.com/oauth2/authorize?client_id=1546350631881801758&permissions=84992&scope=bot+applications.commands';
/* The header row has to hold the section links in every language (German
   or Spanish labels run half again as wide as Chinese). When the links
   don't fit, give way one step at a time: drop the subtitle, hide the wordmark, tighten the
   links, and finally fold them into the ☰ drawer. Re-run on resize, on a
   language switch and when the login pill changes. */
const HEADER_FIT_STEPS = ['fit-nosub', 'fit-notitle', 'fit-tight', 'fit-nonav'];
function fitSiteHeader() {
    const header = document.querySelector('.site-header');
    const nav = document.getElementById('site-nav');
    if (!header || !nav) return;
    header.classList.remove(...HEADER_FIT_STEPS);
    if (getComputedStyle(nav).display === 'none') return; // phone layout: links already in ☰
    const over = () => nav.scrollWidth > nav.clientWidth + 1;
    for (const step of HEADER_FIT_STEPS) {
        if (!over()) return;
        header.classList.add(step);
    }
}
/* 讚 / 使用手冊 / 分享 / 支持本站: in the middle of the band (of the free part when the tabs reach that far), on 首頁 / 收藏 at its right end;
   icons only when the words don't fit in the row. */
function fitBandSocial() {
    const el = document.getElementById('site-social');
    if (!el || !el.parentElement) return;
    el.classList.remove('is-icons', 'is-mid');
    const shown = [...el.parentElement.children].filter((x) => x === el || (x.offsetWidth && getComputedStyle(x).position !== 'absolute'));
    const i = shown.indexOf(el), before = shown[i - 1];
    if (!before) return;
    const crowded = () => {
        const me = el.getBoundingClientRect();
        // phone: it lies on the title's row
        if (getComputedStyle(el).position === 'absolute') return me.left < shown[0].getBoundingClientRect().right + 12;
        return [el, ...shown.slice(i + 1)].some((x) => x.getBoundingClientRect().top >= before.getBoundingClientRect().bottom - 2);
    };
    if (crowded()) {
        el.classList.add('is-icons');
        if (crowded() && getComputedStyle(el).position !== 'absolute') { el.classList.remove('is-icons'); return; } // a second row either way: keep the words
    }
    if (getComputedStyle(el).position === 'absolute' || ['home', 'collection'].includes(document.documentElement.dataset.siteSection)) return;
    const band = el.parentElement.getBoundingClientRect(), gap = parseFloat(getComputedStyle(el.parentElement).columnGap) || 0;
    const mid = band.left + band.width / 2 - el.offsetWidth / 2 - before.getBoundingClientRect().right - gap;
    el.style.setProperty('--mid', mid < 0 ? 'auto' : `${Math.floor(mid)}px`); // long tabs: the middle of what they leave
    el.classList.add('is-mid');
}
let fitSiteHeaderQueued = false;
function queueFitSiteHeader() {
    if (fitSiteHeaderQueued) return;
    fitSiteHeaderQueued = true;
    setTimeout(() => { fitSiteHeaderQueued = false; fitSiteHeader(); fitBandSocial(); }, 0);
}
window.addEventListener('resize', queueFitSiteHeader);
// Labels change width when a web font or a locale's glyphs finish loading.
if (document.fonts) {
    if (document.fonts.ready) document.fonts.ready.then(queueFitSiteHeader);
    if (document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', queueFitSiteHeader);
}

/* The bot is still being tested and only runs in our own server, so the card
   invites people there rather than offering the bot for theirs. */
const OUR_DISCORD_SERVER = 'https://discord.gg/vVuGsm5YZF';
function setupDiscordInvite() {
    const a = document.getElementById('discord-invite-btn');
    if (!a) return;
    a.href = OUR_DISCORD_SERVER;
    // the join form first (Discord name, osu! profile, country: for roles), then the invite
    a.onclick = (e) => (typeof openServerJoin === 'function' ? openServerJoin(e) : true);
    a.hidden = false;
}
function focusDiscordCard() {
    const card = document.getElementById('community-discord');
    if (!card) return;
    card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    card.classList.add('flash');
    setTimeout(() => card.classList.remove('flash'), 1200);
}
/* 「# 聊天室」 in the sidebar: leave any open private thread for the public room. */
function openPublicChat() {
    if (typeof dmView !== 'undefined' && dmView === 'thread' && typeof closeDmThread === 'function') closeDmThread();
    document.getElementById('chat-input')?.focus();
}

/* 收藏 on a phone: 篩選 folds the seven filter menus behind one button
   (css/base.css .collection-panel-row--filters), with a count of the ones
   that are set, so the first screen shows maps rather than menus. */
function toggleCollectionFilters(btn) {
    const row = btn.closest('.collection-panel-row--filters');
    const open = !row.classList.contains('is-open');
    row.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', String(open));
}
function updateCollectionFilterCount() {
    const el = document.getElementById('col-filter-count');
    if (!el) return;
    const ids = ['osu-mode-filter', 'osu-lang-filter', 'osu-genre-filter', 'osu-source-filter', 'osu-artist-filter', 'osu-rating-filter', 'osu-dl-filter'];
    const n = ids.filter((id) => { const s = document.getElementById(id); return s && s.style.display !== 'none' && s.value && s.value !== 'all'; }).length;
    el.textContent = String(n);
    el.hidden = !n;
    if (typeof renderCollectionFilterChips === 'function') renderCollectionFilterChips();
}
document.addEventListener('change', (e) => { if (e.target.closest && e.target.closest('#collection-filters')) updateCollectionFilterCount(); });

/* 首頁 熱門新曲: ‹ › page the row sideways (its scrollbar is hidden) */
function scrollTrending(dir) {
    const g = document.getElementById('trending-grid');
    if (g) g.scrollBy({ left: dir * g.clientWidth, behavior: 'smooth' });
}

/* 工具 in the 收藏 band: open the collection panel's tools menu. */
function openCollectionToolsMenu() {
    const d = document.querySelector('details.collection-tools');
    if (!d) return;
    // After this click has finished bubbling: the menu closes on clicks outside it.
    setTimeout(() => {
        d.open = true;
        d.querySelector('summary')?.focus();
        d.scrollIntoView({ block: 'nearest' });
    }, 0);
}

/* ===== Tab switching ===== */
function switchTab(tab, el) {
    // 私訊 was its own page; its list and threads now sit in 社群's chat page.
    if (tab === 'dm') tab = 'chat';
    document.querySelectorAll('.site-page').forEach(p => p.style.display = 'none');
    const page = document.getElementById('page-' + tab);
    // remembered for this browser tab, so a reload (or 更新網站) comes back here
    try { sessionStorage.setItem('lastSiteTab', tab); } catch { /* private mode */ }
    page.style.display = 'block';
    // Force a reflow so removing+re-adding the class restarts the CSS
    // animation even when switching back to a tab that already has it.
    page.classList.remove('page-fade-in');
    void page.offsetWidth;
    page.classList.add('page-fade-in');
    document.querySelectorAll('.site-nav-btn').forEach(b => b.classList.remove('active'));
    // Drawer (phone nav): highlight this page's button however the tab was
    // switched (header, band, explore card, deep link, ...).
    document.querySelectorAll('.site-nav-btn').forEach((b) => {
        if ((b.getAttribute('onclick') || '').includes(`switchTab('${tab}'`)) b.classList.add('active');
    });
    if (el && el.classList.contains('site-nav-btn')) el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    // Header section + band of sub-tabs.
    renderSectionBand(tab);
    // Section hue (css/theme.css [data-section]): each area tints the shell
    // its own colour, the way osu-web does per section.
    document.documentElement.dataset.section = tab;
    if (tab === 'home' && typeof ensureHomeLoaded === 'function') ensureHomeLoaded();
    if (tab === 'skins' && typeof renderSkinsList === 'function') renderSkinsList();
    if (tab === 'skins' && typeof renderCloudSkinsList === 'function') renderCloudSkinsList();
    if (tab === 'updates') ensureUpdatesLoaded();
    if (tab === 'tournaments') ensureTournamentsLoaded();
    if (tab === 'replay' && typeof ensureReplayHub === 'function') ensureReplayHub();
    if (tab === 'collection') updateCollectionFilterCount();
    if (tab === 'servers' && typeof ensureServersPage === 'function') ensureServersPage();
    if (tab === 'event' && typeof ensureEventPage === 'function') ensureEventPage();
    if (tab === 'feedback') { renderFeedbackRecent(); if (typeof ensureFeedbackPage === 'function') ensureFeedbackPage(); }
    if (tab === 'public-collections') ensurePublicCollectionsLoaded();
    if (tab === 'catalog') ensureCatalogLoaded();
    if (tab === 'map-types' && typeof ensureMapTypesLoaded === 'function') ensureMapTypesLoaded();
    if (tab === 'gacha') ensureGachaPage();
    if (tab === 'mappools' && typeof ensureMappoolsLoaded === 'function') ensureMappoolsLoaded();
    if (tab === 'cmpool' && typeof ensureCmpoolLoaded === 'function') ensureCmpoolLoaded();
    if (tab === 'skin-screenshots') ensureSkinScreenshotsLoaded();
    // Chat polls on a timer only while its own tab is visible — started/
    // stopped here on every tab switch (not just the lazy first-load other
    // ensureXLoaded() calls do) since leaving and returning to the tab
    // should resume polling, not just load once per session.
    if (tab === 'chat' && typeof ensureChatLoaded === 'function') ensureChatLoaded();
    if (tab !== 'chat' && typeof stopChatPolling === 'function') stopChatPolling();
    // Same start/stop-on-tab-switch reasoning as chat above — dm.js decides
    // internally whether that means polling the conversation list or an
    // open thread.
    if (tab === 'chat' && typeof ensureDmLoaded === 'function') ensureDmLoaded();
    if (tab !== 'chat' && typeof stopDmPolling === 'function') stopDmPolling();
    // Tab buttons now live in the slide-in drawer — picking one should also
    // dismiss it.
    if (typeof closeNavDrawer === 'function') closeNavDrawer();
}

/* ===== ☰ Navigation drawer =====
   The 12 tab buttons moved out of the old horizontal .site-nav bar into a
   right-side slide-in drawer (#nav-drawer + #nav-drawer-scrim in
   index.html, styling in css/base.css). Open/close mirror the language
   dropdown's outside-click / Escape pattern below; the panel starts
   [hidden] (display:none) and the .open class drives the CSS transform
   transition, so the class add has to land a frame after `hidden` is
   cleared or there's nothing to animate from. On close we wait for the
   slide-out transition before re-hiding (with a timeout backstop for
   prefers-reduced-motion, where the transition is suppressed and
   `transitionend` never fires). */
function openNavDrawer() {
    const drawer = document.getElementById('nav-drawer');
    const scrim = document.getElementById('nav-drawer-scrim');
    const btn = document.getElementById('nav-menu-btn');
    if (!drawer || !scrim) return;
    drawer.hidden = false;
    scrim.hidden = false;
    requestAnimationFrame(() => {
        drawer.classList.add('open');
        scrim.classList.add('open');
    });
    if (btn) btn.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onNavDrawerEscape);
    drawer.querySelector('.site-nav-btn')?.focus();
}
function closeNavDrawer() {
    const drawer = document.getElementById('nav-drawer');
    const scrim = document.getElementById('nav-drawer-scrim');
    const btn = document.getElementById('nav-menu-btn');
    if (!drawer || !scrim || drawer.hidden) return;
    drawer.classList.remove('open');
    scrim.classList.remove('open');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onNavDrawerEscape);
    let done = false;
    const hide = () => {
        if (done) return;
        done = true;
        drawer.hidden = true;
        scrim.hidden = true;
        drawer.removeEventListener('transitionend', hide);
    };
    drawer.addEventListener('transitionend', hide);
    setTimeout(hide, 400);
    if (btn) btn.focus();
}
function onNavDrawerEscape(e) {
    if (e.key === 'Escape') closeNavDrawer();
}

/* ===== 🌐 Language Dropdown ===== */
function toggleLangMenu(forceOpen) {
    const wrap = document.getElementById('lang-globe');
    const btn = document.getElementById('lang-globe-btn');
    const header = document.querySelector('.site-header');
    if (!wrap || !btn) return;
    const open = typeof forceOpen === 'boolean' ? forceOpen : !wrap.classList.contains('open');
    wrap.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (header) header.classList.toggle('lang-menu-open', open);
    if (open) {
        document.addEventListener('click', onLangMenuOutsideClick);
        document.addEventListener('keydown', onLangMenuEscape);
    } else {
        document.removeEventListener('click', onLangMenuOutsideClick);
        document.removeEventListener('keydown', onLangMenuEscape);
    }
}
function onLangMenuOutsideClick(e) {
    if (!e.target.closest('#lang-globe')) toggleLangMenu(false);
}
function onLangMenuEscape(e) {
    if (e.key === 'Escape') toggleLangMenu(false);
}

/* ===== ✉️ Contact info dropdown ===== (same open/outside-click/Escape
   pattern as the language dropdown above) */
function toggleContactMenu(forceOpen) {
    const wrap = document.getElementById('contact-info');
    const btn = document.getElementById('contact-info-btn');
    const header = document.querySelector('.site-header');
    if (!wrap || !btn) return;
    const open = typeof forceOpen === 'boolean' ? forceOpen : !wrap.classList.contains('open');
    wrap.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    if (header) header.classList.toggle('contact-menu-open', open);
    if (open) {
        document.addEventListener('click', onContactMenuOutsideClick);
        document.addEventListener('keydown', onContactMenuEscape);
    } else {
        document.removeEventListener('click', onContactMenuOutsideClick);
        document.removeEventListener('keydown', onContactMenuEscape);
    }
}
function onContactMenuOutsideClick(e) {
    if (!e.target.closest('#contact-info')) toggleContactMenu(false);
}
function onContactMenuEscape(e) {
    if (e.key === 'Escape') toggleContactMenu(false);
}

/* ===== 更新紀錄 =====
   Content is the manually maintained SITE_CHANGELOG list in
   js/site-changelog-data.js. Items are { lang: text }; plain strings are
   shown as-is. */
function changelogItemText(item) {
    if (typeof item === 'string') return item;
    return item[siteLang] || item.en || item.zh || '';
}
/* 建議&改進: the latest releases beside the form, so a visitor sees what has
   changed (and what may already have been asked for). */
function renderFeedbackRecent() {
    const list = document.getElementById('feedback-recent-list');
    if (!list || typeof SITE_CHANGELOG === 'undefined') return;
    const rows = [];
    for (const entry of SITE_CHANGELOG) {
        for (const item of entry.items) { if (rows.length < 6) rows.push({ date: entry.date, text: changelogItemText(item) }); }
        if (rows.length >= 6) break;
    }
    list.innerHTML = rows.map((r) => `<li><time datetime="${escHtml(r.date)}">${escHtml(r.date.slice(5).replace('-', '/'))}</time><span>${escHtml(r.text)}</span></li>`).join('');
}

/* 更新紀錄 page: one row per release, the date on the left and what
   changed on the right, newest first (the newest is marked). */
function renderChangelogPage() {
    const list = document.getElementById('changelog-timeline');
    if (!list) return;
    const entries = typeof SITE_CHANGELOG !== 'undefined' ? SITE_CHANGELOG : [];
    if (!entries.length) {
        list.innerHTML = `<li class="changelog-empty">${escHtml(t('site_changelog_title'))}</li>`;
        return;
    }
    list.innerHTML = entries.map((entry, i) => `
        <li class="changelog-release${i === 0 ? ' is-latest' : ''}">
            <div class="changelog-release-date"><time datetime="${escHtml(entry.date)}">${escHtml(entry.date)}</time>${i === 0 ? `<span class="changelog-latest">${escHtml(t('changelog_latest'))}</span>` : ''}${entry.kind === 'bot' ? '<span class="changelog-kind-bot">Discord bot</span>' : ''}</div>
            <ul class="changelog-release-list">
                ${entry.items.map(item => `<li>${escHtml(changelogItemText(item))}</li>`).join('')}
            </ul>
        </li>`).join('');
}

/* ===== Re-render already-rendered dynamic content after a language switch =====
   The collection grid bakes t()-driven strings (mapped_by, empty-state text)
   into its innerHTML at render time, so a language switch needs a re-render
   to pick up the new strings — same reasoning as the main site's
   refreshDynamicContent() for quiz content. */
function refreshDynamicContent() {
    renderOsuCollection();
    if (visitorLookupUserId) renderPpHistoryChart(null, ppHistoryKeyFor(visitorLookupUserId), 'visitor-pp-history-panel');
    if (typeof renderSkinsList === 'function') renderSkinsList();
    if (typeof renderPublicCollectionsList === 'function') renderPublicCollectionsList();
    if (typeof refreshEventPage === 'function') refreshEventPage();
    if (typeof updatePublishButtonLabel === 'function') updatePublishButtonLabel();
    if (typeof renderTrackButtonState === 'function') renderTrackButtonState();
    if (typeof renderTrackedPlayersList === 'function') renderTrackedPlayersList();
    if (typeof renderResourcesList === 'function') renderResourcesList();
    renderFeedbackRecent();
    if (typeof renderNotificationBell === 'function') renderNotificationBell();
    if (typeof renderFarmMapsList === 'function') renderFarmMapsList();
    if (typeof refreshCatalogLocalized === 'function') refreshCatalogLocalized();
    if (typeof refreshMapTypesLocalized === 'function') refreshMapTypesLocalized();
    if (typeof refreshMappoolsLocalized === 'function') refreshMappoolsLocalized();
    if (typeof refreshGamesLocalized === 'function') refreshGamesLocalized();
    if (typeof refreshTrendingLocalized === 'function') refreshTrendingLocalized();
    if (typeof renderChangelogPage === 'function') renderChangelogPage();
    if (typeof refreshHomeLocalized === 'function') refreshHomeLocalized();
    // pages drawn from script whose labels come from t(): 皮膚廣場, Discord 伺服器, 我的建議
    if (typeof renderSkinScreenshotsFilterTabs === 'function') renderSkinScreenshotsFilterTabs();
    if (typeof skinScreenshotsLoaded !== 'undefined' && skinScreenshotsLoaded && typeof renderSkinScreenshotsList === 'function') renderSkinScreenshotsList();
    if (typeof srvData !== 'undefined' && srvData && typeof renderServersPage === 'function') renderServersPage();
    if (typeof renderFeedbackMine === 'function') renderFeedbackMine();
    // PP 查詢: the skill radar(s), and the play rows' FC button
    if (typeof refreshSkillRadarLocalized === 'function') refreshSkillRadarLocalized();
    if (typeof refreshRecsSub === 'function') refreshRecsSub();
    if (typeof refreshSscGenStatus === 'function') refreshSscGenStatus();
    // the beatmap window's tabs and 節奏型
    document.querySelectorAll('#bm-side .bm-tab').forEach((b) => { b.textContent = t(b.dataset.tab === 'curve' ? 'sc_strain' : 'bm_patterns'); });
    if (typeof renderBmPatterns === 'function') renderBmPatterns();
    if (typeof renderSyncStatus === 'function') renderSyncStatus();
    // the 'new version' card's lines and link, if it's up
    if (typeof fillSiteUpdateCard === 'function' && !document.getElementById('site-update-bar')?.hidden) fillSiteUpdateCard();
    if (typeof renderMpMatch === 'function' && document.querySelector('#mp-result .mp-head')) renderMpMatch();
    // 影片教學: titles and steps in the new language
    if (typeof renderHowtoVideo === 'function' && document.getElementById('hv-video')) renderHowtoVideo();
    document.querySelectorAll('.fc-sim-btn').forEach((b) => { b.title = t('fc_sim_btn_title'); const sp = b.querySelector('span'); if (sp) sp.textContent = t('fc_sim_btn'); });
}

/* ===== Keyboard shortcuts =====
   `/` or Ctrl/Cmd+K opens the global search (js/global-search.js) from
   anywhere, like GitHub/Slack/Notion's own search shortcut — a plain
   document-level keydown listener, since there's nothing else on the page
   competing for either binding. Ignored while typing in any input/
   textarea/select/contenteditable (so `/` still types a literal slash in,
   say, a chat message or the collection search box) and while a modal is
   already open (its own Escape handler already owns the keyboard then). */
function onGlobalShortcutKeydown(e) {
    const isSlash = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
    const isCtrlK = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.altKey;
    // L = own language ⇄ English (js/i18n.js). By e.code too: on a Russian or Bopomofo layout the key types another letter
    const isL = (e.key.toLowerCase() === 'l' || e.code === 'KeyL') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.repeat && !e.isComposing;
    if (!isSlash && !isCtrlK && !isL) return;

    const target = e.target;
    const tag = target && target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable)) return;
    if (document.querySelector('.pp-calc-modal-overlay[style*="flex"]')) return;
    if (isL) {
        // not over the replay player or the year story: they are drawn once, in the language they opened in
        if (e.defaultPrevented || document.querySelector('.rp-overlay, #yw')) return;
        toggleQuickLang();
        return;
    }

    e.preventDefault();
    if (typeof openGlobalSearch === 'function') openGlobalSearch();
}

/* Escape closes an open .pp-calc-modal-overlay dialog by clicking its own
   ✕, so each dialog's close function runs (and resets whatever it resets)
   exactly as it would from the button. The global search overlay has its
   own Escape handler in js/global-search.js and is left to it. With two
   dialogs stacked, only the later one in the DOM (the one on top) closes. */
function onModalEscapeKeydown(e) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const open = [...document.querySelectorAll('.pp-calc-modal-overlay')]
        .filter(m => m.id !== 'global-search-modal' && m.style.display === 'flex');
    const close = open.length ? open[open.length - 1].querySelector('.pp-calc-close') : null;
    if (!close) return;
    e.preventDefault();
    close.click();
}

/* ===== Keyboard access for clickable cards =====
   Several card templates (beatmap cards on 收藏 / 曲庫 / 圖池, gallery
   cards and tags, tracked players, per-difficulty icons) are <div>/<span>
   with an onclick, which Tab never reaches. Rather than rewrite each
   template, every such element that appears gets tabindex, a role and a
   short name, and Enter (Space too, for buttons) clicks it. Cards that open
   an osu! page are links; the rest act in place, so they are buttons. */
const CLICKABLE_CARDS = [
    // A card that opens osu.ppy.sh is a link; one that opens the details drawer acts in place.
    { sel: '.osu-card[onclick]', role: (el) => ((el.getAttribute('onclick') || '').includes('window.open') ? 'link' : 'button'), name: (el) => [el.querySelector('.osu-card-title'), el.querySelector('.osu-card-artist')].map((n) => n && n.textContent.trim()).filter(Boolean).join(' - ') },
    { sel: '.mode-diff-icon[onclick]', role: 'link', name: (el) => el.getAttribute('title') || '' },
    { sel: '.public-collection-card[onclick]', role: 'button', name: (el) => (el.querySelector('.pcc-name')?.textContent || '').trim() },
    { sel: '.pcc-tag[onclick]', role: 'button', name: (el) => el.textContent.trim() },
    { sel: '.tracked-player-card[onclick]', role: 'button', name: (el) => el.textContent.trim().split(/\s+/)[0] || '' },
];
const CLICKABLE_SEL = CLICKABLE_CARDS.map((c) => c.sel).join(',');
function makeCardsFocusable(root) {
    if (!root || root.nodeType !== 1) return;
    const found = root.matches(CLICKABLE_SEL) ? [root] : [];
    found.push(...root.querySelectorAll(CLICKABLE_SEL));
    for (const el of found) {
        if (el.hasAttribute('tabindex')) continue;
        const spec = CLICKABLE_CARDS.find((c) => el.matches(c.sel));
        el.tabIndex = 0;
        el.setAttribute('role', typeof spec.role === 'function' ? spec.role(el) : spec.role);
        const name = spec.name(el);
        if (name && !el.hasAttribute('aria-label')) el.setAttribute('aria-label', name);
    }
}
document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (!(el instanceof Element) || !el.matches(CLICKABLE_SEL)) return;
    const isButton = el.getAttribute('role') === 'button';
    if (e.key === 'Enter' || (isButton && e.key === ' ')) {
        e.preventDefault();
        el.click();
    }
});
new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach(makeCardsFocusable);
}).observe(document.documentElement, { childList: true, subtree: true });

/* ===== File pickers =====
   A visible <input type="file"> renders the browser's own "Choose File / No
   file chosen", in the browser's language and unstyled. Each one gets the
   site's button (a <label> for it) and a line naming the chosen file; the
   input itself stays, visually hidden but focusable, so its onchange and
   keyboard use are unchanged. Inputs the page already hides (opened from
   another button) are left alone. */
function styleFilePickers() {
    document.querySelectorAll('input[type="file"]').forEach((input) => {
        if (input.hidden || input.style.display === 'none' || input.dataset.picker || !input.id) return;
        input.dataset.picker = '1';
        input.classList.add('file-native');
        const label = document.createElement('label');
        label.htmlFor = input.id;
        label.className = 'btn file-pick-btn';
        // Say what the input takes, so two pickers on one form don't read alike.
        const accept = (input.accept || '').toLowerCase();
        const key = accept.startsWith('image/') ? 'file_pick_image' : accept === '.osk' ? 'file_pick_osk' : accept === '.db' ? 'file_pick_db' : 'file_pick_btn';
        label.dataset.i18n = key;
        label.textContent = t(key);
        const name = document.createElement('span');
        name.className = 'file-pick-name';
        name.setAttribute('aria-live', 'polite');
        const update = () => {
            const n = input.files ? input.files.length : 0;
            name.textContent = n === 0 ? t('file_pick_none') : n === 1 ? input.files[0].name : t('file_pick_many', { n });
            // Only the empty state is a fixed string, so only it follows a language switch.
            if (n === 0) name.dataset.i18n = 'file_pick_none';
            else delete name.dataset.i18n;
        };
        input.addEventListener('change', update);
        update();
        input.after(label, name);
    });
}

/* ===== 回到頂端 =====
   For the long pages (賽事 ~4500px, 更新內容, 手冊, 圖池): a button in the
   bottom-left corner (bottom-right is the preview player's, bottom-centre
   the update toast's) that appears once you're 1.5 screens down. Back at
   the top, focus moves to the current tab in the top nav, so a keyboard
   user lands somewhere sensible rather than on a button that just vanished. */
/* Footer links (更新內容, 使用手冊) open a page from the bottom of another:
   start the new page at its top, not at the old scroll position. */
function openPageFromFooter(tab) {
    switchTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
}

function initBackToTop() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'back-to-top';
    btn.hidden = true;
    btn.dataset.i18nAria = 'back_to_top';
    btn.dataset.i18nTitle = 'back_to_top';
    btn.setAttribute('aria-label', t('back_to_top'));
    btn.title = t('back_to_top');
    btn.innerHTML = icon('chevronsUp');
    btn.addEventListener('click', () => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
        // The current sub-tab in the section band, else the section in the header.
        const page = [...document.querySelectorAll('.site-page')].find((p) => p.style.display !== 'none');
        const target = document.querySelector('#section-band-tabs .section-band-tab.active, #site-nav .site-nav-sec.active') || page?.querySelector('h2');
        if (target) {
            if (!target.matches('button, a, [tabindex]')) target.tabIndex = -1;
            target.focus({ preventScroll: true });
        }
    });
    document.body.appendChild(btn);
    let queued = false;
    window.addEventListener('scroll', () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
            btn.hidden = window.scrollY < window.innerHeight * 1.5;
            queued = false;
        });
    }, { passive: true });
}

/* ===== Init ===== */
document.addEventListener('DOMContentLoaded', () => {
    makeCardsFocusable(document.body);
    buildNavDropdowns();
    // Band for whichever page is showing on load (deep links switch again later).
    const firstPage = [...document.querySelectorAll('.site-page')].find((p) => p.style.display !== 'none');
    if (firstPage) renderSectionBand(firstPage.id.replace(/^page-/, ''));
    styleFilePickers();
    setupDiscordInvite();
    initBackToTop();
    document.addEventListener('keydown', onGlobalShortcutKeydown);
    document.addEventListener('keydown', onModalEscapeKeydown);
    if (typeof renderStaticIcons === 'function') renderStaticIcons();
    if (typeof wireModalHowto === 'function') wireModalHowto();
    if (typeof renderChangelogPage === 'function') renderChangelogPage();
    applyLang(siteLang);
    initMaintenanceBanner();
    // Top up language/genre for collection sets saved before that feature —
    // capped + paced inside; delayed so it yields to first paint.
    setTimeout(() => { if (typeof backfillOsuLanguages === 'function') backfillOsuLanguages(); }, 3000);
    checkImportFromHash();
    checkOsuLoginFromUrl();
    if (typeof checkGalleryDeepLink === 'function') checkGalleryDeepLink();
    if (typeof checkCmpoolDeepLink === 'function') checkCmpoolDeepLink();
    if (typeof checkGamesDeepLink === 'function') checkGamesDeepLink();
    // After a reload (or the 更新網站 button) come back to the page this browser tab
    // was on, unless a link already chose one. A fresh visit still starts at 首頁.
    try {
        const last = sessionStorage.getItem('lastSiteTab');
        const shown = [...document.querySelectorAll('.site-page')].find((p) => p.style.display !== 'none');
        const onHome = !shown || shown.id === 'page-home';
        if (last && last !== 'home' && onHome && !location.search && document.getElementById('page-' + last)) switchTab(last);
    } catch { /* private mode */ }
    // 首頁 is the landing page: fill it once sign-in state is known (above).
    if (typeof ensureHomeLoaded === 'function' && document.getElementById('page-home')?.style.display !== 'none') ensureHomeLoaded();
    if (typeof renderTrackedPlayersList === 'function') renderTrackedPlayersList();
    if (typeof initNotifications === 'function') initNotifications();
    // "為你更新" digest — runs after notifications so it can count what just
    // landed; its own network calls are gated (PP at most every 6h).
    setTimeout(() => { if (typeof renderCollectionDigest === 'function') renderCollectionDigest(); }, 1200);
    // 熱門新曲 — a discovery nice-to-have, yields to everything above it.
    setTimeout(() => { if (typeof loadTrendingSongs === 'function') loadTrendingSongs(); }, 1500);
});
