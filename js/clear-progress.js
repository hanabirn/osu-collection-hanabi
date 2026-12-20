/* ===== 通關進度 (collection clear progress) and each difficulty's grade =====
   For the signed-in player: how much of the collection, and of each
   category and mode, is passed, full-combo'd and S or better.

   Counted per DIFFICULTY (owner 2026-12-20; before, each set by its hardest
   one), with one get_scores lookup each. A big collection is thousands of
   difficulties, so the scan runs 4 at a time in the background, can be
   stopped, and resumes; results are kept in this browser
   (osu_clear_cache_v2, keyed by beatmap id). Collection cards show the
   grade beside each difficulty's dot; the beatmap window's difficulty
   buttons show grade and accuracy. The cards on screen that were never
   checked are looked up on their own (a page is at most a few dozen).

   Keeping it current without rescanning: a score only changes when the
   player plays, so on sign-in (and when the window opens) the site reads
   their recent plays (last 24 h, 50 per mode) and top 100 per mode, 8
   requests in all, and updates the difficulties they were on
   (syncClearRecent). The full recheck is only a 30-day safety net. */

const CLEAR_CACHE_KEY = 'osu_clear_cache_v2';
const CLEAR_CACHE_V1 = 'osu_clear_cache_v1'; // per set, hardest difficulty (until 2026-12-20)
const CLEAR_SYNC_KEY = 'osu_clear_synced_at';
const CLEAR_RECHECK_MS = { none: 30 * 864e5, played: 30 * 864e5 }; // safety net; recent-play sync does the rest
const CLEAR_S_PLUS = new Set(['S', 'SH', 'X', 'XH']);
const CLEAR_RANK_ORDER = ['F', 'D', 'C', 'B', 'A', 'S', 'SH', 'X', 'XH'];
let clearScan = null; // { stop: bool, done, total } while scanning
let clearSyncing = null; // the running syncClearRecent() promise

/* A cache entry from an osu! score (get_scores / recent / best rows):
   r grade, fc, a accuracy %, c max combo, m mods, t when checked. */
function clearEntryFromScore(s, mode) {
    return {
        r: s.rank || 'F',
        fc: String(s.perfect) === '1',
        a: Number(calcOsuAccuracy(s, mode)) || 0,
        c: parseInt(s.maxcombo) || 0,
        m: parseInt(s.enabled_mods ?? s.mods) || 0,
        t: Date.now(),
    };
}
// is b a better play to keep than a? (grade first, then accuracy)
function clearBetter(b, a) {
    if (!a || !a.r) return !!(b && b.r);
    const d = CLEAR_RANK_ORDER.indexOf(b.r) - CLEAR_RANK_ORDER.indexOf(a.r);
    return d > 0 || (d === 0 && (b.a || 0) > (a.a || 0));
}
// keep the better play, and remember a full combo from either
function clearMerge(cur, next) {
    if (!cur) return next;
    const keep = clearBetter(next, cur) ? { ...next } : { ...cur, t: Date.now() };
    keep.fc = !!(cur.fc || next.fc);
    return keep;
}

/* Update the cache from the player's recent plays and top 100 (per mode). Throttled to once per 10 minutes. */
async function syncClearRecent(force = false) {
    const user = getLoggedInOsuUser();
    if (!user) return 0;
    if (clearSyncing) return clearSyncing;
    const last = Number(localStorage.getItem(CLEAR_SYNC_KEY)) || 0;
    if (!force && Date.now() - last < 10 * 60e3) return 0;
    clearSyncing = (async () => {
        const collected = new Set(clearTargets().map((x) => String(x.beatmapId)));
        const cache = getClearCache();
        let changed = 0;
        const lists = await Promise.all([0, 1, 2, 3].flatMap((m) => [
            osuFetch(`recent=${encodeURIComponent(user.id)}&m=${m}&limit=50`).then((l) => [m, l]).catch(() => [m, null]),
            osuFetch(`best=${encodeURIComponent(user.id)}&m=${m}&limit=100`).then((l) => [m, l]).catch(() => [m, null]),
        ]));
        for (const [m, list] of lists) {
            for (const s of Array.isArray(list) ? list : []) {
                const id = String(s.beatmap_id);
                if (!collected.has(id) || !s.rank || s.rank === 'F') continue;
                const next = clearMerge(cache[id], clearEntryFromScore(s, m));
                if (JSON.stringify({ ...next, t: 0 }) !== JSON.stringify({ ...cache[id], t: 0 })) { cache[id] = next; changed++; }
            }
        }
        if (changed) saveClearCache(cache);
        if (lists.some(([, l]) => Array.isArray(l))) localStorage.setItem(CLEAR_SYNC_KEY, String(Date.now()));
        applyCachedPlayStatus();
        return changed;
    })();
    try { return await clearSyncing; } finally { clearSyncing = null; }
}

// On sign-in / page load, quietly bring the stored grades up to date.
window.addEventListener('load', () => setTimeout(() => {
    if (getLoggedInOsuUser() && Object.keys(getClearCache()).length) syncClearRecent();
}, 4000));

let clearCacheMem = null;
function getClearCache() {
    if (clearCacheMem) return clearCacheMem;
    try { clearCacheMem = JSON.parse(localStorage.getItem(CLEAR_CACHE_KEY)) || null; } catch { clearCacheMem = null; }
    if (!clearCacheMem) {
        // carry the old per-set grades over to each set's hardest difficulty
        clearCacheMem = {};
        try {
            const old = JSON.parse(localStorage.getItem(CLEAR_CACHE_V1) || 'null');
            if (old) {
                const hardest = new Map();
                for (const x of clearTargets()) {
                    const h = hardest.get(x.setId);
                    if (!h || x.stars > h.stars) hardest.set(x.setId, x);
                }
                for (const [setId, e] of Object.entries(old)) {
                    const h = hardest.get(Number(setId));
                    if (h && e) clearCacheMem[h.beatmapId] = { r: e.r || '', fc: !!e.fc, t: e.t || 0 };
                }
                saveClearCache(clearCacheMem);
            }
        } catch { /* start empty */ }
        try { localStorage.removeItem(CLEAR_CACHE_V1); } catch { /* ignore */ }
    }
    return clearCacheMem;
}
function saveClearCache(c) {
    clearCacheMem = c;
    try { localStorage.setItem(CLEAR_CACHE_KEY, JSON.stringify(c)); } catch { /* full: keep going */ }
}

/* Every difficulty of every collected set once, with its mode index. */
function clearTargets() {
    const col = getOsuCollection();
    const seen = new Set();
    const out = [];
    OSU_MODES.forEach((m, mi) => {
        for (const set of col[m] || []) {
            if (seen.has(set.beatmapset_id)) continue;
            seen.add(set.beatmapset_id);
            for (const b of set.beatmaps || []) {
                const mode = b.mode_int != null && OSU_MODE_NAMES[b.mode_int] ? Number(b.mode_int) : mi;
                out.push({ setId: set.beatmapset_id, beatmapId: Number(b.beatmap_id), mode, stars: b.difficulty_rating || 0 });
            }
        }
    });
    return out;
}

function clearIsFresh(entry) {
    if (!entry) return false;
    if (entry.r === 'X' || entry.r === 'XH') return true;
    return Date.now() - entry.t < (entry.r ? CLEAR_RECHECK_MS.played : CLEAR_RECHECK_MS.none);
}

const CLEAR_RANK_NAME = { XH: 'SS', X: 'SS', SH: 'S', S: 'S', A: 'A', B: 'B', C: 'C', D: 'D', F: 'F' };
function clearGradeImg(r, cls) {
    return OSU_RANK_ICON.has(r) ? `<img class="${cls}" src="assets/osu-resources/ranks/${r}.png" alt="${CLEAR_RANK_NAME[r] || r}">` : '';
}
// "S · 98.12% · FC" for a tooltip or a button
function clearEntryText(e) {
    if (!e) return '';
    if (!e.r) return t('play_status_unplayed');
    return [CLEAR_RANK_NAME[e.r] || e.r, e.a ? `${e.a.toFixed(2)}%` : '', e.fc ? 'FC' : (e.c ? `${e.c.toLocaleString()}x` : '')].filter(Boolean).join(' · ');
}

/* The grade beside one difficulty's dot on a card. */
function setDiffGrade(item, entry) {
    if (!item) return;
    item.querySelector('.osu-diff-grade')?.remove();
    const dot = item.querySelector('.mode-diff-icon');
    if (dot && dot.dataset.baseTitle == null) dot.dataset.baseTitle = dot.title || '';
    item.classList.toggle('is-unplayed', !!entry && !entry.r);
    if (entry && entry.r) item.insertAdjacentHTML('beforeend', clearGradeImg(entry.r, 'osu-diff-grade'));
    if (dot) dot.title = entry ? `${dot.dataset.baseTitle} — ${clearEntryText(entry)}` : dot.dataset.baseTitle;
    item.closest('.osu-card-diff-row')?.classList.add('has-grades');
}

function applyCachedPlayStatus() {
    if (!getLoggedInOsuUser()) return;
    const cache = getClearCache();
    document.querySelectorAll('.osu-diff-item[data-bid]').forEach((el) => {
        const e = cache[el.dataset.bid];
        if (e) setDiffGrade(el, e);
    });
    document.querySelectorAll('.bm-diff[data-beatmap-id]').forEach((b) => setDrawerDiffGrade(b, cache[b.dataset.beatmapId]));
}

/* The beatmap window's difficulty buttons (js/beatmap-drawer.js): grade and accuracy, owner 2026-12-20 option C. */
function setDrawerDiffGrade(btn, entry) {
    if (!btn) return;
    btn.querySelector('.bm-diff-grade')?.remove();
    if (!entry || !getLoggedInOsuUser()) return;
    btn.insertAdjacentHTML('beforeend', entry.r
        ? `<span class="bm-diff-grade">${clearGradeImg(entry.r, 'bm-diff-grade-img')}<small>${escHtml([entry.a ? `${entry.a.toFixed(2)}%` : '', entry.fc ? 'FC' : ''].filter(Boolean).join(' · '))}</small></span>`
        : `<span class="bm-diff-grade is-unplayed"><small>${escHtml(t('play_status_unplayed'))}</small></span>`);
}
// 我的成績 in the beatmap window looked one difficulty up: keep it, if it's in the collection
function clearRecordScore(beatmapId, score, mode) {
    if (!getLoggedInOsuUser() || !clearTargets().some((x) => x.beatmapId === Number(beatmapId))) return;
    const cache = getClearCache();
    const cur = cache[beatmapId];
    const next = score && score.rank && score.rank !== 'F' ? clearEntryFromScore(score, mode) : { r: '', fc: false, t: Date.now() };
    // the website's best replaces what we had (unless it is a local clear the site doesn't know yet)
    cache[beatmapId] = cur && cur.local && clearBetter(cur, next) ? { ...cur, t: Date.now() } : next;
    saveClearCache(cache);
    applyCachedPlayStatus();
}

/* Look up the difficulties on screen that were never checked (a page of cards, a few dozen at most). */
let clearFilling = false;
async function clearFillVisible() {
    const user = getLoggedInOsuUser();
    if (!user || clearFilling || clearScan) return;
    const cache = getClearCache();
    const modeOf = new Map(clearTargets().map((x) => [String(x.beatmapId), x.mode]));
    const todo = [...new Set([...document.querySelectorAll('#osu-collection .osu-diff-item[data-bid]')].map((el) => el.dataset.bid))]
        .filter((id) => !cache[id] && modeOf.has(id)).slice(0, 80);
    if (!todo.length) return;
    clearFilling = true;
    let i = 0;
    const worker = async () => {
        while (i < todo.length) {
            const id = todo[i++];
            const mode = modeOf.get(id);
            try {
                const res = await osuFetch(`scoreBeatmap=${id}&scoreUser=${encodeURIComponent(user.id)}&m=${mode}`);
                const s = Array.isArray(res) ? res[0] : null;
                cache[id] = s ? clearEntryFromScore(s, mode) : { r: '', fc: false, t: Date.now() };
                document.querySelectorAll(`.osu-diff-item[data-bid="${id}"]`).forEach((el) => setDiffGrade(el, cache[id]));
            } catch { return; } // rate-limited or offline: the next render tries again
        }
    };
    try { await Promise.all([worker(), worker(), worker()]); } finally {
        saveClearCache(cache);
        clearFilling = false;
    }
}

// Cards get their cached grades on every collection render, then the unchecked ones on screen are looked up.
if (typeof renderOsuCollection === 'function') {
    const renderOsuCollectionBase = renderOsuCollection;
    // eslint-disable-next-line no-func-assign
    renderOsuCollection = function (...args) {
        const r = renderOsuCollectionBase.apply(this, args);
        applyCachedPlayStatus();
        clearTimeout(renderOsuCollection.fillTimer);
        renderOsuCollection.fillTimer = setTimeout(clearFillVisible, 600);
        return r;
    };
}

async function scanClearProgress(opts = {}) {
    const user = getLoggedInOsuUser();
    if (!user || clearScan) return;
    const cache = getClearCache();
    const todo = clearTargets().filter((x) => (opts.full ? true : opts.onlyNew ? !cache[x.beatmapId] : !clearIsFresh(cache[x.beatmapId])));
    if (!todo.length) { renderClearProgress(); return; }
    clearScan = { stop: false, done: 0, total: todo.length };
    renderClearProgress();
    let i = 0;
    let sinceSave = 0;
    const worker = async () => {
        while (!clearScan.stop && i < todo.length) {
            const x = todo[i++];
            try {
                const res = await osuFetch(`scoreBeatmap=${x.beatmapId}&scoreUser=${encodeURIComponent(user.id)}&m=${x.mode}`);
                const s = Array.isArray(res) ? res[0] : null;
                const next = s ? clearEntryFromScore(s, x.mode) : { r: '', fc: false, t: Date.now() };
                const cur = cache[x.beatmapId];
                cache[x.beatmapId] = cur && cur.local && clearBetter(cur, next) ? { ...cur, t: Date.now() } : next;
                document.querySelectorAll(`.osu-diff-item[data-bid="${x.beatmapId}"]`).forEach((el) => setDiffGrade(el, cache[x.beatmapId]));
            } catch {
                await new Promise((r) => setTimeout(r, 1500)); // back off, try it next scan
            }
            clearScan.done++;
            if (++sinceSave >= 40) { saveClearCache(cache); sinceSave = 0; renderClearProgress(); }
        }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    saveClearCache(cache);
    try { localStorage.setItem('osu_clear_scanned_at', String(Date.now())); } catch { /* ignore */ }
    clearScan = null;
    renderClearProgress();
}

function stopClearScan() {
    if (clearScan) clearScan.stop = true;
}

/* passed / FC / S+ over a list of difficulty (beatmap) ids, from the cache. */
function clearTally(setIds, cache) {
    const tally = { total: setIds.length, checked: 0, passed: 0, fc: 0, s: 0 };
    for (const id of setIds) {
        const e = cache[id];
        if (!e) continue;
        tally.checked++;
        if (e.r && e.r !== 'F') {
            tally.passed++;
            if (e.fc) tally.fc++;
            if (CLEAR_S_PLUS.has(e.r)) tally.s++;
        }
    }
    return tally;
}

function clearRowHtml(label, tally, strong) {
    const pct = (n) => (tally.total ? (n / tally.total) * 100 : 0);
    const cell = (n) => `<b>${n.toLocaleString()}</b><small>${tally.total ? Math.round(pct(n)) : 0}%</small>`;
    return `<div class="cp-row${strong ? ' is-total' : ''}">
        <span class="cp-name">${escHtml(label)}<small>${escHtml(t('cp_diffs', { n: tally.total.toLocaleString() }))}</small></span>
        <span class="cp-bar" aria-hidden="true">
            <i class="is-passed" style="width:${pct(tally.passed).toFixed(1)}%"></i>
            <i class="is-s" style="width:${pct(tally.s).toFixed(1)}%"></i>
            <i class="is-fc" style="width:${pct(tally.fc).toFixed(1)}%"></i>
        </span>
        <span class="cp-num">${cell(tally.passed)}</span>
        <span class="cp-num">${cell(tally.s)}</span>
        <span class="cp-num">${cell(tally.fc)}</span>
    </div>`;
}

/* The whole collection and each game mode as a card: the bar, then the three
   counts under their own labels. */
function clearCardHtml(label, tally, strong) {
    const pct = (n) => (tally.total ? (n / tally.total) * 100 : 0);
    const cell = (key, n) => `<span class="cp-num"><small class="cp-num-k">${key}</small><b>${n.toLocaleString()}</b><small>${tally.total ? Math.round(pct(n)) : 0}%</small></span>`;
    return `<div class="cp-card${strong ? ' is-total' : ''}">
        <span class="cp-name">${escHtml(label)}<small>${escHtml(t('cp_diffs', { n: tally.total.toLocaleString() }))}</small></span>
        <span class="cp-bar" aria-hidden="true">
            <i class="is-passed" style="width:${pct(tally.passed).toFixed(1)}%"></i>
            <i class="is-s" style="width:${pct(tally.s).toFixed(1)}%"></i>
            <i class="is-fc" style="width:${pct(tally.fc).toFixed(1)}%"></i>
        </span>
        ${cell(escHtml(t('cp_passed')), tally.passed)}${cell(escHtml(t('cp_s')), tally.s)}${cell('FC', tally.fc)}
    </div>`;
}

function renderClearProgress() {
    const body = document.getElementById('cp-body');
    if (!body) return;
    const user = getLoggedInOsuUser();
    if (!user) {
        body.innerHTML = `<p class="cp-note">${escHtml(t('cp_need_login'))}</p>
            <a class="btn" href="/.netlify/functions/osu-login">${escHtml(t('osu_login_btn'))}</a>`;
        return;
    }
    const cache = getClearCache();
    const targets = clearTargets();
    if (!targets.length) {
        body.innerHTML = `<p class="cp-note">${escHtml(t('stats_dashboard_empty'))}</p>`;
        return;
    }
    const allIds = targets.map((x) => x.beatmapId);
    const all = clearTally(allIds, cache);
    const stale = targets.filter((x) => !clearIsFresh(cache[x.beatmapId])).length;
    const modeRows = OSU_MODES
        .map((m, mi) => [OSU_MODE_LABELS[mi] || m, targets.filter((x) => x.mode === mi).map((x) => x.beatmapId)])
        .filter(([, ids]) => ids.length)
        .map(([label, ids]) => clearCardHtml(label, clearTally(ids, cache)));
    const diffsOf = (setIds) => { const s = new Set(setIds.map(Number)); return targets.filter((x) => s.has(Number(x.setId))).map((x) => x.beatmapId); };
    const catRows = getOsuCategories()
        .map((c) => [c.name, diffsOf(getCategoryMemberIds(c.id))])
        .filter(([, ids]) => ids.length)
        .map(([name, ids]) => clearRowHtml(name, clearTally(ids, cache)));
    // the folders' table runs in two columns, so each column gets the heading
    const catHead = `<div class="cp-row cp-head"><span></span><span></span><span class="cp-num">${escHtml(t('cp_passed'))}</span><span class="cp-num">${escHtml(t('cp_s'))}</span><span class="cp-num">FC</span></div>`;
    const at = Number(localStorage.getItem('osu_clear_scanned_at')) || 0;
    const synced = Number(localStorage.getItem(CLEAR_SYNC_KEY)) || 0;
    const fmt = (ms) => new Date(ms).toLocaleString(siteLang === 'zh' ? 'zh-TW' : (siteLang || undefined), { dateStyle: 'medium', timeStyle: 'short' });
    const gap = all.checked && synced && Date.now() - synced > 864e5;
    const scanning = !!clearScan;
    const status = scanning
        ? t('cp_scanning', { n: clearScan.done.toLocaleString(), t: clearScan.total.toLocaleString() })
        : (stale ? t('cp_stale', { n: stale.toLocaleString() }) : t('cp_up_to_date'));

    body.innerHTML = `
        <div class="cp-controls">
            <span class="cp-status">${escHtml(status)}${at && !scanning ? ` · ${escHtml(t('cp_last', { d: fmt(at) }))}` : ''}${synced && !scanning ? `<br>${escHtml(t('cp_synced', { d: fmt(synced) }))}` : ''}</span>
            <span class="cp-buttons">${scanning
                ? `<button type="button" class="btn btn-ghost" onclick="stopClearScan()">${escHtml(t('cp_stop'))}</button>`
                : `${all.checked ? `<button type="button" class="btn btn-ghost" onclick="scanClearProgress({ full: true })" title="${escHtml(t('cp_full_title'))}">${escHtml(t('cp_full'))}</button>` : ''}
                   <button type="button" class="btn" onclick="scanClearProgress()" ${stale ? '' : 'disabled'}>${escHtml(t(all.checked ? 'cp_continue' : 'cp_scan'))}</button>`}</span>
        </div>
        ${gap && !scanning ? `<p class="cp-warn">${escHtml(t('cp_sync_gap'))}</p>` : ''}
        ${scanning ? `<div class="cp-scanbar"><i style="width:${clearScan.total ? (clearScan.done / clearScan.total) * 100 : 0}%"></i></div>` : ''}
        <div class="cp-cards">${clearCardHtml(t('cp_total'), all, true)}${modeRows.join('')}</div>
        ${catRows.length ? `<div class="cp-cats-h"><span>${escHtml(t('cp_categories'))}</span><span class="cp-legend"><i class="is-passed"></i>${escHtml(t('cp_passed'))}<i class="is-s"></i>${escHtml(t('cp_s'))}<i class="is-fc"></i>FC</span></div>
        <div class="cp-table cp-cats">${catHead}${catHead}${catRows.join('')}</div>` : ''}
        <p class="cp-note">${escHtml(t('cp_basis', { n: all.checked.toLocaleString(), t: all.total.toLocaleString() }))}</p>`;
}

function openClearProgressModal() {
    let m = document.getElementById('cp-modal');
    if (!m) {
        m = document.createElement('div');
        m.id = 'cp-modal';
        m.className = 'cp-modal';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.setAttribute('aria-labelledby', 'cp-title');
        m.innerHTML = `<div class="cp-scrim" onclick="closeClearProgressModal()"></div>
            <div class="cp-panel">
                <div class="cp-top"><h2 id="cp-title">${escHtml(t('col_clear'))}</h2>
                    <button type="button" class="cp-close" onclick="closeClearProgressModal()" aria-label="${escHtml(t('close_label'))}">${icon('x')}</button></div>
                <div id="cp-body"></div>
            </div>`;
        document.body.appendChild(m);
    }
    m.hidden = false;
    document.getElementById('cp-title').textContent = t('col_clear');
    renderClearProgress();
    m.querySelector('.cp-close').focus();
    // Bring it up to date: recent plays first, then any sets added since.
    if (getLoggedInOsuUser() && Object.keys(getClearCache()).length) {
        syncClearRecent().then(() => {
            renderClearProgress();
            const cache = getClearCache();
            if (clearTargets().some((x) => !cache[x.beatmapId])) scanClearProgress({ onlyNew: true });
        });
    }
}

function closeClearProgressModal() {
    const m = document.getElementById('cp-modal');
    if (m) m.hidden = true;
}

document.addEventListener('keydown', (e) => {
    const m = document.getElementById('cp-modal');
    if (e.key === 'Escape' && m && !m.hidden) closeClearProgressModal();
});
