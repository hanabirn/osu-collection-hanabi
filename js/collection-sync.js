/* ===== 收藏雲端同步 =====
   Signed in with osu!, the collection — every mode's maps, favourites,
   categories and their maps, notes, 動態分類, pinned categories — is kept against the account
   (netlify/functions/collection-sync.js), so another device or browser gets
   it by signing in, no JSON backup needed.

   - Any change to those (the save functions in js/osu.js are wrapped here)
     marks this device "changed" and is uploaded a few seconds later.
   - On load: the cloud copy is fetched. Unchanged here and newer there → it
     replaces this device's. Changed on both sides → the two are merged (maps,
     favourites, categories and their maps all kept from both) and uploaded.
   - First time on a device that already has its own collection while the
     account has one too: the visitor picks merge / use the cloud's / use
     this device's.
   - If the visitor has published to 收藏廣場, every upload also replaces
     that gallery copy (server side), so it never needs 更新收藏 by hand.
   - The server refuses an upload made from an out-of-date copy (409); the
     page merges with what it sends back and tries again.
   State in localStorage osu_sync_v1: { user, rev, dirty, at }. */
const SYNC_KEY = 'osu_sync_v1';
const SYNC_URL = '/.netlify/functions/collection-sync';
const SYNC_DELAY = 4000;
let syncTimer = null;
let syncBusy = false;
let syncApplying = false;   // writing the cloud copy locally: not a change of ours

const syncState = () => { try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch { return {}; } };
const setSyncState = (patch) => { const s = { ...syncState(), ...patch }; localStorage.setItem(SYNC_KEY, JSON.stringify(s)); return s; };
const syncUser = () => { const u = typeof getLoggedInOsuUser === 'function' ? getLoggedInOsuUser() : null; return u && u.id && u.token ? u : null; };

function syncSnapshot() {
    return {
        collection: getOsuCollection(), favorites: getOsuFavorites(),
        categories: getOsuCategories(), categoryMembers: getOsuCategoryMembers(),
        notes: getOsuSetNotes(), smartCategories: getSmartCategories(),
        pins: typeof getCategoryPins === 'function' ? getCategoryPins() : [],
    };
}
const syncCount = (d) => OSU_MODES.reduce((n, m) => n + ((d && d.collection && d.collection[m]) || []).length, 0);

function syncApply(d) {
    syncApplying = true;
    try {
        saveOsuCollection(d.collection);
        saveOsuFavorites(d.favorites || []);
        saveOsuCategories(d.categories || []);
        saveOsuCategoryMembers(d.categoryMembers || {});
        saveOsuSetNotes(d.notes || {});
        saveSmartCategories(d.smartCategories || {});
        if (typeof saveCategoryPins === 'function') saveCategoryPins(d.pins || []);
    } finally { syncApplying = false; }
    if (typeof renderOsuCollection === 'function') renderOsuCollection();
}

/* Categories with the same name are one category. Each device mints its own random id
   for a category (addOsuCategoryFromModal), so the same category made or imported on two
   devices has two ids; merging by id alone kept both, and every category showed twice
   (the user hit this pressing 同步雲端). The first of each name keeps its id and place;
   the others' maps join it, and their pin and 動態分類 settings move to it.
   d: a snapshot ({ categories, categoryMembers, pins, smartCategories }); returns
   { data, merged } with data a new object (d is not changed). */
function collapseSameNameCategories(d) {
    const keepOf = new Map(); // name -> kept id
    const moved = new Map(); // dropped id -> kept id
    const categories = [];
    for (const c of d.categories || []) {
        if (!c) continue;
        const name = String(c.name || '').trim();
        const kept = keepOf.get(name);
        if (kept && kept !== c.id) { moved.set(c.id, kept); continue; }
        if (!kept) keepOf.set(name, c.id);
        categories.push(c);
    }
    if (!moved.size) return { data: d, merged: 0 };
    const members = {};
    for (const [id, ids] of Object.entries(d.categoryMembers || {})) {
        const to = moved.get(id) || id;
        members[to] = [...new Set([...(members[to] || []), ...(ids || []).map(Number)])];
    }
    const smart = { ...(d.smartCategories || {}) };
    for (const [from, to] of moved) {
        if (smart[from] && !smart[to]) smart[to] = smart[from];
        delete smart[from];
    }
    const pins = [...new Set((d.pins || []).map((id) => String(moved.get(String(id)) || id)))];
    return { data: { ...d, categories, categoryMembers: members, smartCategories: smart, pins }, merged: moved.size };
}

// both sides kept: union of maps per mode (this device's copy of a set wins),
// favourites, categories (by id, then by name) and each category's maps; this device's notes win
function syncMerge(a, b) {
    const out = { collection: {}, favorites: [], categories: [], categoryMembers: {}, notes: {}, smartCategories: {}, pins: [] };
    for (const m of OSU_MODES) {
        const seen = new Set();
        out.collection[m] = [];
        for (const s of [...(a.collection[m] || []), ...((b.collection && b.collection[m]) || [])]) {
            if (!s || seen.has(s.beatmapset_id)) continue;
            seen.add(s.beatmapset_id);
            out.collection[m].push(s);
        }
    }
    out.favorites = [...new Set([...(a.favorites || []), ...(b.favorites || [])].map(Number))];
    const cats = new Map();
    for (const c of [...(a.categories || []), ...(b.categories || [])]) if (c && !cats.has(c.id)) cats.set(c.id, c);
    out.categories = [...cats.values()];
    for (const c of out.categories) {
        const ids = [...((a.categoryMembers || {})[c.id] || []), ...((b.categoryMembers || {})[c.id] || [])].map(Number);
        if (ids.length) out.categoryMembers[c.id] = [...new Set(ids)];
    }
    out.notes = { ...(b.notes || {}), ...(a.notes || {}) };
    out.smartCategories = { ...(b.smartCategories || {}), ...(a.smartCategories || {}) };
    out.pins = [...new Set([...(a.pins || []), ...(b.pins || [])].map(String))].filter((id) => cats.has(id));
    return collapseSameNameCategories(out).data;
}

async function syncFetch(method, body) {
    const u = syncUser();
    if (!u) return null;
    const res = await fetch(SYNC_URL, { method, headers: { Authorization: `Bearer ${u.token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
}

async function syncPush(data, baseRev) {
    for (let tries = 0; tries < 3; tries++) {
        const r = await syncFetch('PUT', { data, baseRev });
        if (!r) return false;
        if (r.status === 200) {
            setSyncState({ rev: r.json.rev, dirty: false, at: Date.now() });
            // the server also updated this visitor's copy in 收藏廣場
            if (r.json.published) {
                localStorage.setItem('osu_last_published_at', r.json.published);
                if (typeof updatePublishButtonLabel === 'function') updatePublishButtonLabel();
            }
            return true;
        }
        if (r.status === 409 && r.json.data) {
            // another device saved first: keep both, then send on top of theirs
            data = syncMerge(data, r.json.data);
            syncApply(data);
            baseRev = r.json.rev;
            continue;
        }
        throw new Error(`sync ${r.status}`);
    }
    return false;
}

/* the whole round: run on load, after signing in, and from the status button */
async function syncCollection({ quiet } = {}) {
    const u = syncUser();
    if (!u) { renderSyncStatus(); return; }
    if (syncBusy) return;
    syncBusy = true;
    renderSyncStatus('busy');
    try {
        let st = syncState();
        const r = await syncFetch('GET');
        if (!r) return;
        if (r.status === 401) { renderSyncStatus('relogin'); return; }
        let local = syncSnapshot();
        // a collection already doubled by the old merge (same name, two ids): put it right
        // here first; it then goes up like any other change
        const fixed = collapseSameNameCategories(local);
        if (fixed.merged) {
            local = fixed.data;
            saveOsuCategories(local.categories);
            saveOsuCategoryMembers(local.categoryMembers);
            saveSmartCategories(local.smartCategories);
            if (typeof saveCategoryPins === 'function') saveCategoryPins(local.pins);
            st = setSyncState({ dirty: true });
            if (typeof renderOsuCollection === 'function') renderOsuCollection();
        }
        // the cloud copy may be doubled too: tidied before it is used, and sent back up
        let cloudFixed = false;
        if (r.status === 200 && r.json && r.json.data) {
            const cf = collapseSameNameCategories(r.json.data);
            if (cf.merged) { r.json.data = cf.data; cloudFixed = true; }
        }
        if (r.status === 404) {
            // nothing in the cloud yet: this device's collection starts it
            setSyncState({ user: u.id });
            if (syncCount(local) || local.favorites.length || local.categories.length) await syncPush(local, 0);
            else setSyncState({ rev: 0, dirty: false, at: Date.now() });
        } else if (r.status === 200) {
            const cloud = r.json;
            if (String(st.user) !== String(u.id)) {
                // first time this account syncs on this device
                if (!syncCount(local)) { syncApply(cloud.data); setSyncState({ user: u.id, rev: cloud.rev, dirty: false, at: Date.now() }); if (cloudFixed) await syncPush(cloud.data, cloud.rev); }
                else { syncBusy = false; await askSyncChoice(local, cloud); return; }
            } else if (cloud.rev === st.rev) {
                if (st.dirty || cloudFixed) await syncPush(local, cloud.rev);
                else setSyncState({ at: Date.now() });
            } else if (!st.dirty) {
                syncApply(cloud.data);
                setSyncState({ rev: cloud.rev, at: Date.now() });
                if (cloudFixed) await syncPush(cloud.data, cloud.rev);
            } else {
                const merged = syncMerge(local, cloud.data);
                syncApply(merged);
                await syncPush(merged, cloud.rev);
            }
        } else throw new Error(`sync ${r.status}`);
        renderSyncStatus();
    } catch (e) {
        console.error('collection sync failed', e);
        renderSyncStatus('error');
        if (!quiet && typeof showShareToast === 'function') showShareToast(t('sync_fail'));
    } finally { syncBusy = false; }
}

function syncSoon() {
    if (syncApplying) return;
    const u = syncUser();
    if (!u) return;
    setSyncState({ dirty: true });
    renderSyncStatus('pending');
    clearTimeout(syncTimer);
    syncTimer = setTimeout(async () => {
        if (syncBusy) { syncSoon(); return; }
        const st = syncState();
        if (String(st.user) !== String(u.id)) { syncCollection({ quiet: true }); return; }
        // the cloud copy was taken in meanwhile (first sign-in on a fresh
        // browser): nothing of ours is left to send
        if (!st.dirty) { renderSyncStatus(); return; }
        syncBusy = true;
        renderSyncStatus('busy');
        try { await syncPush(syncSnapshot(), st.rev || 0); renderSyncStatus(); } catch (e) { console.error('collection sync failed', e); renderSyncStatus('error'); } finally { syncBusy = false; }
    }, SYNC_DELAY);
}

// both sides have a collection: the visitor decides, once per device
function askSyncChoice(local, cloud) {
    return new Promise((resolve) => {
        document.getElementById('sync-choice')?.remove();
        const d = document.createElement('div');
        d.id = 'sync-choice';
        d.className = 'sync-choice-overlay';
        d.innerHTML = `<div class="sync-choice" role="dialog" aria-modal="true" aria-labelledby="sync-choice-title">
            <h3 id="sync-choice-title">☁ ${escHtml(t('sync_choice_title'))}</h3>
            <p>${escHtml(t('sync_choice_body', { cloud: syncCount(cloud.data), here: syncCount(local) }))}</p>
            <div class="sync-choice-btns">
                <button type="button" class="btn" data-pick="merge">${escHtml(t('sync_choice_merge'))}</button>
                <button type="button" class="btn btn-ghost" data-pick="cloud">${escHtml(t('sync_choice_cloud', { n: syncCount(cloud.data) }))}</button>
                <button type="button" class="btn btn-ghost" data-pick="here">${escHtml(t('sync_choice_here', { n: syncCount(local) }))}</button>
            </div></div>`;
        document.body.appendChild(d);
        d.addEventListener('click', async (e) => {
            const pick = e.target.closest('[data-pick]')?.dataset.pick;
            if (!pick) return;
            d.remove();
            const u = syncUser();
            setSyncState({ user: u && u.id });
            syncBusy = true;
            renderSyncStatus('busy');
            try {
                if (pick === 'cloud') { syncApply(cloud.data); setSyncState({ rev: cloud.rev, dirty: false, at: Date.now() }); }
                else if (pick === 'here') await syncPush(local, cloud.rev);
                else { const merged = syncMerge(local, cloud.data); syncApply(merged); await syncPush(merged, cloud.rev); }
                renderSyncStatus();
                if (typeof showShareToast === 'function') showShareToast(t('sync_done'));
            } catch (err) { console.error('collection sync failed', err); renderSyncStatus('error'); } finally { syncBusy = false; resolve(); }
        });
    });
}

/* the status next to the collection's add bar */
function renderSyncStatus(state) {
    const el = document.getElementById('osu-sync-status');
    if (!el) return;
    const u = syncUser();
    const st = syncState();
    let text, cls = '';
    if (!u) { text = t('sync_off'); cls = 'is-off'; }
    else if (state === 'busy') text = t('sync_busy');
    else if (state === 'pending' || st.dirty) text = t('sync_pending');
    else if (state === 'error') { text = t('sync_error'); cls = 'is-bad'; }
    else if (state === 'relogin') { text = t('sync_relogin'); cls = 'is-bad'; }
    else text = t('sync_ok', { t: st.at ? new Date(st.at).toLocaleTimeString(siteLang === 'en' ? 'en-GB' : siteLang, { hour: '2-digit', minute: '2-digit' }) : '—' });
    el.className = `osu-sync-status ${cls}`;
    el.innerHTML = `☁ <span>${escHtml(text)}</span>${u ? `<button type="button" onclick="syncCollection()" title="${escHtml(t('sync_now'))}" aria-label="${escHtml(t('sync_now'))}">↻</button>` : ''}`;
}

// every save of the collection's parts marks a change and schedules an upload
(function wrapCollectionSaves() {
    for (const name of ['saveOsuCollection', 'saveOsuFavorites', 'saveOsuCategories', 'saveOsuCategoryMembers', 'saveOsuSetNotes', 'saveSmartCategories', 'saveCategoryPins']) {
        const orig = window[name];
        if (typeof orig !== 'function') continue;
        window[name] = function (...args) { const r = orig.apply(this, args); syncSoon(); return r; };
    }
})();
document.addEventListener('DOMContentLoaded', () => setTimeout(() => syncCollection({ quiet: true }), 1500));
// a tab left open picks up another device's changes when it is looked at again
let syncLastLook = Date.now();
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - syncLastLook < 30000) return;
    syncLastLook = Date.now();
    syncCollection({ quiet: true });
});
